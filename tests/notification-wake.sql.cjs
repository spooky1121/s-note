'use strict';
// Isolated PostgreSQL. Only synthetic users, messages and auth claims.
// NODE_PATH=/workspace/work/deps/node_modules node tests/notification-wake.sql.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { randomUUID } = require('node:crypto');
const { createSupportFixture } = require('./support-chat.sql.cjs');
const { OP, OP_SESSION } = require('./operator-core.sql.cjs');
const { COMPANY, OWNER, ADMIN, ACCOUNTANT, OUTSIDER, FOREIGN } = require('./recycle-bin-db.cjs');
const sql = name => fs.readFileSync(path.join(__dirname,'../supabase/migrations',name+'.sql'),'utf8');
const migration = sql('20261230152852_notification_wake_and_unread_priority');
async function createWakeFixture() {
  const db = await createSupportFixture(), sessions = new Map();
  const query = async (statement,args=[]) => (await db.query(statement,args)).rows;
  const scalar = async (statement,args) => Object.values((await query(statement,args))[0])[0];
  const denied = (fn,code='42501') => assert.rejects(fn,err=>err.code===code);
  const unread = (user=ACCOUNTANT,company=COMPANY) => scalar('select public.snote_support_unread($1,$2)',[company,user]);
  const notes = (action='list',ids=[]) => scalar('select public.snote_vehicle_notifications($1,$2)',[action,ids]);
  const signals = () => query('select user_id,revision::int from public.snote_notification_wake order by user_id');
  async function as(user,role='authenticated',anonymous=false) {
    await db.exec('reset role');
    const claims={sub:user,session_id:sessions.get(user),role,is_anonymous:anonymous};
    await query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[user,JSON.stringify(claims)]);
    await db.exec('set role '+role);
  }
  async function revision(user,expected) {
    await db.exec('reset role');
    assert.equal(await scalar('select coalesce((select revision from public.snote_notification_wake where user_id=$1),0)::int',[user]),expected);
  }
  const insertVehicles = (user,n=1) => query(`insert into snote_private.vehicle_notifications
      (company_id,owner_id,car_id,recipient_id,actor_id,car_label,changes,money_unit,created_at)
      select $1,$2,'synthetic-'||i,$2,$3,'test','[]'::jsonb,'KRW',now()-i*interval '1 minute'
      from generate_series(1,$4::int) i returning id`,[COMPANY,user,OUTSIDER,n]);
  try {
    for (const file of ['20261107041621_vehicle_share_acceptance','20261107111123_shared_vehicle_work_memo','20261109020649_vehicle_share_permissions','20261121132251_received_vehicle_share_leave']) {
      await db.exec(sql(file));
    }
    await db.exec('create publication supabase_realtime');
    await db.exec(sql('20261208134610_friends_messages'));
    await query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[OP,'operator@example.invalid']);
    await query("insert into snote_operator_private.operators(user_id,active,reason) values($1,true,'test')",[OP]);
    for (const user of [OP,OWNER,ACCOUNTANT,ADMIN,OUTSIDER]) {
      const session = user===OP ? OP_SESSION : randomUUID();
      sessions.set(user,session);
      await query('insert into auth.sessions(id,user_id) values($1,$2)',[session,user]);
    }
    return {db,as,query,scalar,denied,unread,notes,signals,revision,insertVehicles,sessions};
  } catch(e) { await db.close();throw e; }
}
module.exports={createWakeFixture,migration};
async function run() {
  const {db,as,query,scalar,denied,unread,notes,signals,revision,insertVehicles,sessions}=await createWakeFixture();
  try {
    const api = () => query(`select oid,proowner,proacl::text,prosecdef from pg_proc
       where oid in ('public.snote_vehicle_notifications(text,uuid[])'::regprocedure,
                     'snote_private.vehicle_notifications(text,uuid[])'::regprocedure) order by oid`);
    const initialApi=await api();
    await insertVehicles(OWNER);
    await db.exec("update snote_private.vehicle_notifications set created_at=now()-interval '91 days'");
    await db.exec(migration);
    assert.deepEqual(await signals(),[]);
    assert.deepEqual(await api(),initialApi);
    assert.deepEqual(await query("select schemaname,tablename from pg_publication_tables where pubname='supabase_realtime' order by tablename"),[
      {schemaname:'public',tablename:'snote_notification_wake'},{schemaname:'public',tablename:'snote_social_wake'}
    ]);
    assert.deepEqual((await query("select column_name from information_schema.columns where table_schema='public' and table_name='snote_notification_wake' order by ordinal_position")).map(r=>r.column_name),['user_id','revision','updated_at']);
    assert.equal(await scalar("select relrowsecurity from pg_class where oid='public.snote_notification_wake'::regclass"),true);
    console.log('PASS only three opaque columns, original RPC authority, prior rows and publication membership retained');

    const first = await insertVehicles(OWNER,101);
    await revision(OWNER,1);
    await revision(OUTSIDER,0);
    await as(OWNER);
    const page = await notes();
    assert.equal(page.unread,101);
    assert.equal(page.items.length,100);
    assert.equal(page.items[0].id,first[0].id);
    assert.equal(page.items.at(-1).id,first[99].id);
    await denied(()=>notes('read',first.map(r=>r.id)),'22023');
    const shown=page.items.map(r=>r.id);
    assert.equal((await notes('read',shown)).unread,1);
    assert.equal((await notes('read',shown)).unread,1);
    assert.deepEqual(await signals(),[{user_id:OWNER,revision:2}]);
    const second = await notes();
    assert.equal(second.items[0].id,first[100].id);
    assert.equal(second.items.filter(r=>!r.readAt).length,1);
    assert.equal((await notes('read',[second.items[0].id])).unread,0);
    assert.equal((await notes('summary')).unread,0);
    await revision(OWNER,3);
    await query('update snote_private.vehicle_notifications set read_at=null where id=$1',[shown[0]]);
    await revision(OWNER,4);
    await as(ADMIN);
    assert.equal((await notes('read',[shown[0]])).unread,0);
    await revision(OWNER,4);
    await query('delete from snote_private.vehicle_notifications where id=$1',[shown[0]]);
    await revision(OWNER,5);
    console.log('PASS 101 rows drain in two openings, 90-day scope, no-op/foreign reads silent, one update per batch, re-open and delete');

    await db.exec('begin');
    await insertVehicles(ADMIN);
    await db.exec('rollback');
    await revision(ADMIN,0);
    await insertVehicles(ADMIN);
    await as(ADMIN);
    assert.deepEqual(await signals(),[{user_id:ADMIN,revision:1}]);
    await denied(()=>query("update public.snote_notification_wake set revision=9"));
    await denied(()=>query("delete from public.snote_notification_wake"));
    await denied(()=>query("insert into public.snote_notification_wake(user_id) values($1)",[OUTSIDER]));
    await denied(()=>query("select snote_private.notification_wake_touch(array[$1::uuid])",[OUTSIDER]));
    await as(ADMIN,'authenticated',true);
    assert.deepEqual(await signals(),[]);
    await as(ADMIN,'anon');
    await denied(signals);
    await as(OUTSIDER);
    assert.deepEqual(await signals(),[]);
    await db.exec('reset role');
    await query('update public.zc_members set active=false where user_id=$1',[ADMIN]);
    await as(ADMIN);
    assert.deepEqual(await signals(),[]);
    console.log('PASS transaction rollback and RLS for anonymous, inactive, foreign and own accounts, no direct writes');

    await db.exec('reset role');
    const car='signal-car';
    await query("insert into public.zc_datasets(company_id,dataset,owner_id,payload) values($1,'cars',$2,$3)",[COMPANY,OWNER,JSON.stringify([{id:car,model:'Test'}])]);
    const grant=()=>scalar("select public.snote_vehicle_share_v2('grant',$1,$2,$3,$4,$5,p_permission=>'read')",[COMPANY,OWNER,car,OUTSIDER+'@example.invalid',OUTSIDER]);
    const revoke=()=>scalar("select public.snote_vehicle_share_v2('revoke',$1,$2,$3,p_target=>$4)",[COMPANY,OWNER,car,OUTSIDER]);
    const respond=(invite,accept)=>scalar('select public.snote_vehicle_share_reply($1,$2,$3)',[invite.invitationId,invite.version,accept]);
    await as(OWNER);
    await grant();
    await as(OUTSIDER);
    assert.equal((await notes()).unread,1);
    await denied(revoke);
    await revision(OUTSIDER,1);
    await as(OWNER);
    await revoke();
    await revoke();
    await revision(OUTSIDER,2);
    await as(OUTSIDER);
    assert.deepEqual(await notes(),{unread:0,items:[]});
    await as(OWNER);
    const declined=await grant();
    await as(OUTSIDER);
    await respond(declined,false);
    assert.equal((await respond(declined,false)).alreadyProcessed,true);
    assert.equal((await notes()).unread,0);
    await revision(OUTSIDER,4);
    await as(OWNER);
    await revoke();
    const invited=await grant();
    await as(OUTSIDER);
    const accepted=await respond(invited,true);
    await revision(OUTSIDER,7);
    await query(`insert into snote_private.vehicle_notifications(company_id,owner_id,car_id,recipient_id,actor_id,car_label,changes,money_unit,event_type,share_invitation_id)
      values($1,$2,$3,$4,$2,'test','[]'::jsonb,'KRW','changed',$5)`,[COMPANY,OWNER,car,OUTSIDER,accepted.invitationId]);
    await as(OUTSIDER);
    assert.equal((await notes()).unread,1);
    const leave=()=>scalar('select public.snote_vehicle_share_leave($1,$2,$3,$4,$5,$6)',[COMPANY,OWNER,car,FOREIGN,accepted.invitationId,accepted.version]);
    await leave();
    assert.equal((await leave()).alreadyProcessed,true);
    assert.equal((await notes()).unread,0);
    await revision(OUTSIDER,9);
    await revision(OWNER,5);
    console.log('PASS revoke, decline, accept and leave affect only the recipient once, unauthorized revoke rejected');

    assert.equal(await scalar("select prosecdef from pg_proc where oid='public.snote_support_unread(uuid,uuid)'::regprocedure"),false);
    assert.equal(await scalar("select prosecdef from pg_proc where oid='snote_support_private.user_unread(uuid,uuid)'::regprocedure"),true);
    for (const role of ['anon','service_role']) {
      await as(ACCOUNTANT,role);
      await denied(()=>unread());
    }
    await as(ADMIN);
    await denied(()=>unread(ADMIN));
    await as(ACCOUNTANT);
    await denied(()=>notes('summary'));
    await denied(()=>unread(OWNER));
    await denied(()=>unread(ACCOUNTANT,FOREIGN));
    await denied(()=>unread(null,null));
    assert.deepEqual(await unread(),{unreadCount:0});
    await db.exec('reset role');
    assert.equal(await scalar('select count(*)::int from snote_support_private.conversations'),0);
    await query("update auth.sessions set not_after=now()-interval '1 minute' where id=$1",[sessions.get(ACCOUNTANT)]);
    await as(ACCOUNTANT);
    await denied(()=>unread());
    await db.exec('reset role');
    await query('update auth.sessions set not_after=null where id=$1',[sessions.get(ACCOUNTANT)]);
    console.log('PASS count-only support RPC verifies user, company, membership, session and role without opening a conversation');

    await as(ACCOUNTANT);
    const sent=await scalar('select public.snote_support_send($1,$2,$3,$4)',[COMPANY,ACCOUNTANT,'synthetic',randomUUID()]);
    const readQuestion=()=>scalar('select public.snote_operator_support_read($1,$2)',[sent.conversation.id,[sent.message.id]]);
    await denied(readQuestion);
    await revision(ACCOUNTANT,0);
    await as(OP);
    assert.equal((await readQuestion()).readCount,1);
    assert.equal((await readQuestion()).readCount,0);
    await revision(ACCOUNTANT,1);
    await as(ACCOUNTANT);
    assert.deepEqual(await unread(),{unreadCount:0});
    const history=await scalar('select public.snote_support_messages($1,$2,50,null)',[COMPANY,ACCOUNTANT]);
    assert.ok(history.messages[0].readAt);
    console.log('PASS operator receipt refreshes the sender’s status once without affecting the unread count');
    await as(OP);
    const reply=()=>scalar('select public.snote_operator_support_reply($1,$2,$3)',[sent.conversation.id,'synthetic',randomUUID()]);
    const a=await reply(),b=await reply();
    await revision(ACCOUNTANT,3);
    await revision(OP,0);
    await as(ACCOUNTANT);
    assert.deepEqual(await signals(),[{user_id:ACCOUNTANT,revision:3}]);
    assert.deepEqual(await unread(),{unreadCount:2});
    await as(OWNER);
    await denied(()=>unread());
    assert.deepEqual(await unread(OWNER),{unreadCount:0});
    await as(ACCOUNTANT);
    const read=ids=>scalar('select public.snote_support_read($1,$2,$3)',[COMPANY,ACCOUNTANT,ids]);
    assert.equal((await read([a.message.id])).unreadCount,1);
    assert.equal((await read([a.message.id])).readCount,0);
    assert.deepEqual(await unread(),{unreadCount:1});
    assert.equal((await read([b.message.id])).unreadCount,0);
    assert.deepEqual(await unread(),{unreadCount:0});
    await revision(ACCOUNTANT,5);
    await query('delete from snote_support_private.messages where conversation_id=$1',[sent.conversation.id]);
    await revision(ACCOUNTANT,6);
    await revision(OWNER,5);
    assert.equal(await scalar('select count(*)::int from public.snote_social_wake'),0);
    console.log('PASS genuine support reply and exact read RPCs signal only the recipient, no operator or social wake');

    const before=await signals();
    await db.exec(migration);
    assert.deepEqual(await signals(),before);
    assert.deepEqual(await api(),initialApi);
    await insertVehicles(OWNER);
    await revision(OWNER,6);
    console.log('PASS reapplication preserves signals and RPC permissions with one trigger per operation');
  } finally { await db.close(); }
}
if(require.main===module)run().catch(error=>{console.error(error.message,error.where,error.stack?.slice(0,900));process.exitCode=1;});
