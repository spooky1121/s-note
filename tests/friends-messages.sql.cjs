'use strict';
// Isolated PostgreSQL/PGlite; every account, friendship and message is synthetic.
// NODE_PATH=/workspace/work/deps/node_modules node tests/friends-messages.sql.cjs
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');
const FILE='20261208134610_friends_messages.sql',SQL=fs.readFileSync(path.join(__dirname,'../supabase/migrations',FILE),'utf8');
const PEER_FILE='20261208134956_friends_peer_unavailable.sql',PEER_SQL=fs.readFileSync(path.join(__dirname,'../supabase/migrations',PEER_FILE),'utf8');
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',C='33333333-3333-4333-8333-333333333333',D='44444444-4444-4444-8444-444444444444',E='55555555-5555-4555-8555-555555555555';
const CO='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',OTHER='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
async function fixture(){
 const db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create role service_role;
 create schema auth;grant usage on schema auth to authenticated,anon,service_role;
 create table auth.users(id uuid primary key,email text unique,email_confirmed_at timestamptz,deleted_at timestamptz,banned_until timestamptz,is_anonymous boolean default false);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
 grant execute on function auth.uid(),auth.jwt() to authenticated,anon,service_role;
 create table public.zc_members(user_id uuid primary key references auth.users(id),company_id uuid,role text,display_name text,active boolean);
 create table public.existing_realtime(id integer primary key);alter table public.existing_realtime enable row level security;
 create publication supabase_realtime;alter publication supabase_realtime add table public.existing_realtime;`);
 for(const [id,email,role,company,active]of [[A,'alpha@example.invalid','dealer',CO,true],[B,'beta@example.invalid','accountant',OTHER,true],[C,'charlie@example.invalid','admin',CO,true],[D,'delta@example.invalid','dealer',CO,true],[E,'inactive@example.invalid','dealer',CO,false]]){
  await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,email]);
  await db.query('insert into public.zc_members values($1,$2,$3,$4,$5)',[id,company,role,'USER_'+id.slice(0,1),active]);
 }
 await db.exec(SQL);
 await db.exec(PEER_SQL);
 const raw=async(sql,args=[])=>{await db.exec('reset role');return db.query(sql,args);};
 const actor=async(id=A,role='authenticated',claims={})=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[id||'',JSON.stringify({sub:id,role,is_anonymous:false,...claims})]);await db.exec('set role '+role);};
 const call=async(action,args={})=>(await db.query('select public.snote_social_v1($1,$2,$3,$4,$5,$6,$7,$8,$9) value',[action,args.peer??null,args.pair??null,args.version??null,args.loginId??null,args.clientId??null,args.body??null,args.before??null,args.readTo??null])).rows[0].value;
 const own=async(id,action,args={})=>{await actor(id);return call(action,args);};
 const pairArgs=row=>({pair:row.pairId,version:row.version});
 const denied=(fn,codes=['42501'])=>assert.rejects(fn,e=>codes.includes(e.code));
 return{db,raw,actor,call,own,pairArgs,denied};
}
async function run(){
 const f=await fixture(),{db,raw,actor,call,own,pairArgs,denied}=f;let passed=0,pending,accepted,firstMessage;
 const test=async(name,fn)=>{await fn();passed++;console.log('PASS '+name);};
 try{
  await test('only the public invoker wrapper and checked private entry are callable; all data tables retain RLS',async()=>{
   const meta=(await raw("select n.nspname,p.proname,p.prosecdef,p.proconfig,has_function_privilege('anon',p.oid,'execute') anon,has_function_privilege('authenticated',p.oid,'execute') auth from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='snote_social_private' or (n.nspname='public' and p.proname='snote_social_v1')")).rows;
   assert(meta.every(x=>!x.anon));assert.equal(meta.find(x=>x.proname==='snote_social_v1').prosecdef,false);
   assert(meta.filter(x=>x.auth).every(x=>['snote_social_v1','api','can_receive'].includes(x.proname)));assert(meta.every(x=>x.proconfig.includes('search_path=""')));
   const tables=(await raw("select c.relname,c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='r' and (n.nspname='snote_social_private' or c.relname='snote_social_wake')")).rows;assert.equal(tables.length,5);assert(tables.every(x=>x.relrowsecurity));
   assert.deepEqual((await raw("select tablename from pg_publication_tables where pubname='supabase_realtime' order by tablename")).rows.map(x=>x.tablename),['existing_realtime','snote_social_wake']);
   const missing=(await raw("select c.conname from pg_constraint c join pg_class t on t.oid=c.conrelid join pg_namespace n on n.oid=t.relnamespace where c.contype='f' and (n.nspname='snote_social_private' or t.relname='snote_social_wake') and not exists(select 1 from pg_index i where i.indrelid=c.conrelid and i.indisvalid and i.indisready and i.indpred is null and (select array_agg(a order by ord) from unnest(i.indkey::smallint[]) with ordinality x(a,ord) where ord<=cardinality(c.conkey))=c.conkey)")).rows;assert.deepEqual(missing,[],'Every new foreign key has a valid leading index');
  });
  await test('anonymous/inactive/unconfirmed/banned/nonmember/user-metadata claims cannot enter social RPC',async()=>{
   await actor(null,'anon');await denied(()=>call('summary'));await actor(A,'authenticated',{role:'anon'});await denied(()=>call('summary'));
   await actor(A,'authenticated',{is_anonymous:true});await denied(()=>call('summary'));await actor(E,'authenticated',{user_metadata:{role:'admin'}});await denied(()=>call('summary'));
   for(const clause of ["email_confirmed_at=null","banned_until=now()+interval '1 hour'","deleted_at=now()","is_anonymous=true"]){await raw('update auth.users set '+clause+' where id=$1',[D]);await actor(D);await denied(()=>call('snapshot'));await raw('update auth.users set email_confirmed_at=now(),banned_until=null,deleted_at=null,is_anonymous=false where id=$1',[D]);}
   await raw('update zc_members set active=false where user_id=$1',[D]);await actor(D);await denied(()=>call('summary'));await raw('update zc_members set active=true where user_id=$1',[D]);
  });
  await test('summary is count-only and wake metadata is self-only with no client writes',async()=>{
   const summary=await own(A,'summary');assert.deepEqual(summary,{actorId:A,companyId:CO,incomingCount:0,unreadCount:0});await own(B,'summary');
   await actor(A);const wake=(await db.query('select * from public.snote_social_wake')).rows;assert.equal(wake.length,1);assert.equal(wake[0].user_id,A);assert.deepEqual(Object.keys(wake[0]).sort(),['revision','updated_at','user_id']);
   await denied(()=>db.query('insert into public.snote_social_wake(user_id) values($1)',[C]));await denied(()=>db.query('update public.snote_social_wake set revision=8'));await denied(()=>db.query('delete from public.snote_social_wake'));
   for(const table of ['friendships','messages','reads','rate_windows'])await denied(()=>db.query('select * from snote_social_private.'+table));
   await denied(()=>db.query('select snote_social_private.profile($1)',[B]));await denied(()=>db.query('select snote_social_private.touch($1,$2)',[A,B]));
  });
  await test('exact case-insensitive login ID creates a single consent-bound request across companies and roles',async()=>{
   pending=await own(A,'request',{loginId:'  BETA@example.invalid  '});assert.equal(pending.state,'pending');assert.equal(pending.version,1);assert.equal(pending.actorId,A);assert.equal(pending.companyId,CO);assert.equal(pending.alreadyProcessed,false);
   const replay=await own(A,'request',{loginId:'beta@example.invalid'});assert.deepEqual({...replay,alreadyProcessed:false},pending);assert.equal(replay.alreadyProcessed,true);
   const out=await own(A,'snapshot'),inc=await own(B,'snapshot');assert.equal(out.outgoing[0].id,pending.pairId);assert.equal(inc.incoming[0].peer.id,A);assert.equal(inc.incomingCount,1);assert.equal(out.self.loginId,'alpha@example.invalid');assert.equal(out.friends.length,0);
   assert.equal((await raw('select count(*)::int n from snote_social_private.friendships')).rows[0].n,1);
   for(const id of [A,B])for(const action of ['history','send','read'])await denied(()=>own(id,action,{peer:id===A?B:A,...(action==='send'?{clientId:randomUUID(),body:'PENDING_SECRET'}:{}),...(action==='read'?{readTo:'0'}:{})}));
  });
  await test('self, partial IDs, inactive and unknown IDs do not create friendship or expose a user directory',async()=>{
   for(const [loginId,code]of [['alpha@example.invalid','22023'],['beta','22023'],['%@example.invalid','22023'],['inactive@example.invalid','22023'],['missing@example.invalid','22023']])await denied(()=>own(A,'request',{loginId}),[code]);
   await denied(()=>own(A,'summary',{loginId:'beta@example.invalid'}),['22023']);await denied(()=>own(A,'request',{loginId:'beta@example.invalid',peer:B}),['22023']);
   assert.equal((await raw('select count(*)::int n from snote_social_private.friendships')).rows[0].n,1);
  });
  await test('only the recipient can accept/decline; request version and participant checks reject stale/forged replies',async()=>{
   await denied(()=>own(A,'accept',pairArgs(pending)));await denied(()=>own(C,'accept',pairArgs(pending)));await denied(()=>own(B,'cancel',pairArgs(pending)));
   await denied(()=>own(B,'accept',{...pairArgs(pending),version:20}),['40001']);await denied(()=>own(B,'accept',{...pairArgs(pending),version:2147483647}),['40001']);await denied(()=>own(B,'accept',{...pairArgs(pending),pair:randomUUID()}));
   accepted=await own(B,'accept',pairArgs(pending));assert.equal(accepted.state,'accepted');assert.equal(accepted.version,2);assert.equal((await own(B,'accept',pairArgs(pending))).alreadyProcessed,true);
   for(const id of [A,B]){const view=await own(id,'snapshot');assert.equal(view.friends.length,1);assert.equal(view.incoming.length,0);assert.equal(view.outgoing.length,0);assert.equal(view.conversations[0].lastMessage,null);}
  });
  await test('message sends use exact participant-bound idempotency and per-pair string sequence',async()=>{
   const clientId=randomUUID();firstMessage=await own(A,'send',{peer:B,clientId,body:'hello\r\n<script>alert(1)</script>'});assert.equal(firstMessage.message.seq,'1');assert.equal(firstMessage.message.senderId,A);assert.equal(firstMessage.message.body,'hello\n<script>alert(1)</script>');assert.equal(firstMessage.alreadyProcessed,false);
   const replay=await own(A,'send',{peer:B,clientId,body:'hello\n<script>alert(1)</script>'});assert.equal(replay.alreadyProcessed,true);assert.deepEqual(replay.message,firstMessage.message);
   await denied(()=>own(A,'send',{peer:B,clientId,body:'changed'}),['22023']);await denied(()=>own(C,'history',{peer:B}));await denied(()=>own(C,'send',{peer:B,clientId:randomUUID(),body:'UNAUTHORIZED'}));
   assert.equal((await own(A,'summary')).unreadCount,0);assert.equal((await own(B,'summary')).unreadCount,1);
  });
  await test('read cursors never go backwards or past messages, and history reads do not silently mark read',async()=>{
   const history=await own(B,'history',{peer:A});assert.equal(history.items.length,1);assert.equal(history.items[0].id,firstMessage.message.id);assert.equal(history.lastReadSeq,'0');assert.equal((await own(B,'summary')).unreadCount,1);
   assert.equal((await own(B,'read',{peer:A,readTo:'0'})).lastReadSeq,'0');await denied(()=>own(B,'read',{peer:A,readTo:'2'}),['22023']);assert.equal((await own(B,'read',{peer:A,readTo:'1'})).lastReadSeq,'1');assert.equal((await own(B,'read',{peer:A,readTo:'0'})).lastReadSeq,'1');assert.equal((await own(B,'summary')).unreadCount,0);
   const after=await own(B,'snapshot');assert.equal(after.conversations[0].lastReadSeq,'1');assert.equal(after.conversations[0].unreadCount,0);
  });
  await test('text validation supports line breaks and Unicode while rejecting blank, controls and excessive UTF-16 units',async()=>{
   for(const body of ['', ' \n\t ', 'a\u0001b','x'.repeat(4001),'😀'.repeat(2001)])await denied(()=>own(A,'send',{peer:B,clientId:randomUUID(),body}),['22023']);
   assert.equal((await own(B,'send',{peer:A,clientId:randomUUID(),body:'😀'.repeat(2000)})).message.seq,'2');assert.equal((await own(A,'send',{peer:B,clientId:randomUUID(),body:'x'.repeat(4000)})).message.seq,'3');
   await denied(()=>own(A,'send',{peer:B,body:'missing UUID'}),['22023']);
  });
  await test('pagination returns the latest 50 in chronological order with an exclusive, lossless older cursor',async()=>{
   for(let i=4;i<=57;i++)await own(A,'send',{peer:B,clientId:randomUUID(),body:'page '+i});
   const latest=await own(B,'history',{peer:A});assert.equal(latest.items.length,50);assert.equal(latest.items[0].seq,'8');assert.equal(latest.items.at(-1).seq,'57');assert.equal(latest.hasMore,true);assert.equal(latest.nextBefore,'8');
   const older=await own(B,'history',{peer:A,before:latest.nextBefore});assert.deepEqual(older.items.map(x=>x.seq),['1','2','3','4','5','6','7']);assert.equal(older.hasMore,false);assert.equal(older.nextBefore,null);assert.equal(new Set([...older.items,...latest.items].map(x=>x.id)).size,57);
   for(const before of ['0','-1','9007199254740992'])await denied(()=>own(B,'history',{peer:A,before}),['22023']);assert.equal((await own(B,'history',{peer:A,before:'1'})).items.length,0);
  });
  await test('removal is mutual, hides history and sending, and re-friending requires a fresh accepted version',async()=>{
   const removed=await own(A,'remove',{peer:B,...pairArgs(accepted)});assert.equal(removed.state,'removed');assert.equal((await own(A,'remove',{peer:B,...pairArgs(accepted)})).alreadyProcessed,true);
   for(const who of [A,B]){const view=await own(who,'snapshot');assert.equal(view.friends.length,0);assert.equal(view.conversations.length,0);assert.equal(view.unreadCount,0);await denied(()=>own(who,'history',{peer:who===A?B:A}));}
   await denied(()=>own(A,'send',{peer:B,clientId:randomUUID(),body:'REMOVED'}));await denied(()=>own(B,'read',{peer:A,readTo:'1'}));
   pending=await own(A,'request',{loginId:'beta@example.invalid'});assert.equal(pending.pairId,accepted.pairId);assert(pending.version>removed.version);await denied(()=>own(B,'accept',pairArgs(accepted)),['40001']);
   accepted=await own(B,'accept',pairArgs(pending));assert.equal((await own(B,'history',{peer:A})).items.at(-1).seq,'57');assert.equal((await own(B,'history',{peer:A})).lastReadSeq,'1');
  });
  await test('cancel/decline are idempotent and reciprocal exact-ID requests express mutual consent without duplicates',async()=>{
   const ac=await own(A,'request',{loginId:'charlie@example.invalid'});await denied(()=>own(C,'cancel',pairArgs(ac)));const canceled=await own(A,'cancel',pairArgs(ac));assert.equal(canceled.state,'removed');assert.equal((await own(A,'cancel',pairArgs(ac))).alreadyProcessed,true);
   const again=await own(C,'request',{loginId:'alpha@example.invalid'});await denied(()=>own(A,'accept',pairArgs(ac)),['40001']);const declined=await own(A,'decline',pairArgs(again));assert.equal(declined.state,'removed');assert.equal((await own(A,'decline',pairArgs(again))).alreadyProcessed,true);
   await own(A,'request',{loginId:'charlie@example.invalid'});const reciprocal=await own(C,'request',{loginId:'alpha@example.invalid'});assert.equal(reciprocal.state,'accepted');assert.equal((await own(A,'snapshot')).friends.length,2);
   const reused=(await raw('select client_id from snote_social_private.messages where sender_id=$1 limit 1',[A])).rows[0].client_id;await denied(()=>own(A,'send',{peer:C,clientId:reused,body:'same ID other pair'}),['22023']);
  });
  await test('inactive friends cannot expose profiles, history, sends or wake metadata to a stale authenticated session',async()=>{
   await raw("update zc_members set active=false where user_id=$1",[B]);assert.equal((await own(A,'snapshot')).friends.some(x=>x.id===B),false);await denied(()=>own(A,'history',{peer:B}));await denied(()=>own(A,'send',{peer:B,clientId:randomUUID(),body:'disabled'}));await actor(B);assert.equal((await db.query('select * from public.snote_social_wake')).rows.length,0);await denied(()=>call('summary'));await raw('update zc_members set active=true where user_id=$1',[B]);
  });
  await test('rate limits and participant cardinality guard new writes while exact send replay remains recoverable',async()=>{
   await raw("insert into snote_social_private.rate_windows(user_id,kind,opened_at,used) values($1,'send',clock_timestamp(),120) on conflict(user_id,kind) do update set opened_at=excluded.opened_at,used=excluded.used",[A]);
   await denied(()=>own(A,'send',{peer:B,clientId:randomUUID(),body:'too fast'}),['P0001']);assert.equal((await own(A,'send',{peer:B,clientId:(await raw('select client_id from snote_social_private.messages where id=$1',[firstMessage.message.id])).rows[0].client_id,body:firstMessage.message.body})).alreadyProcessed,true);
   await raw("update snote_social_private.rate_windows set opened_at=now()-interval '2 minutes' where user_id=$1 and kind='send'",[A]);assert.equal((await own(A,'send',{peer:B,clientId:randomUUID(),body:'new window'})).message.seq,'58');
   await raw("insert into snote_social_private.rate_windows(user_id,kind,opened_at,used) values($1,'request',clock_timestamp(),30) on conflict(user_id,kind) do update set opened_at=excluded.opened_at,used=excluded.used",[A]);await denied(()=>own(A,'request',{loginId:'delta@example.invalid'}),['P0001']);
   await raw("update snote_social_private.rate_windows set opened_at=now()-interval '2 hours' where user_id=$1 and kind='request'",[A]);assert.equal((await own(A,'request',{loginId:'delta@example.invalid'})).state,'pending');
  });
  await test('server membership is rechecked after serialization locks before any message is stored',async()=>{
   const original=(await raw("select pg_get_functiondef('snote_social_private.lock_users(uuid,uuid)'::regprocedure) as body")).rows[0].body;
   await raw(`create or replace function snote_social_private.lock_users(p_first uuid,p_second uuid) returns void language plpgsql volatile security definer set search_path='' as $$begin update public.zc_members set active=false where user_id=p_first;end$$`);
   const before=(await raw('select count(*)::int n from snote_social_private.messages')).rows[0].n;
   await denied(()=>own(A,'send',{peer:B,clientId:randomUUID(),body:'AFTER_LOCK_FORBIDDEN'}));assert.equal((await raw('select count(*)::int n from snote_social_private.messages')).rows[0].n,before);await raw(original);
  });
  await test('company changes during a lock cannot return an ACK attributed to the previous company',async()=>{
   const original=(await raw("select pg_get_functiondef('snote_social_private.lock_users(uuid,uuid)'::regprocedure) as body")).rows[0].body;
   await raw(`create or replace function snote_social_private.lock_users(p_first uuid,p_second uuid) returns void language plpgsql volatile security definer set search_path='' as $$begin update public.zc_members set company_id='${OTHER}'::uuid where user_id=p_first;end$$`);
   await denied(()=>own(A,'send',{peer:B,clientId:randomUUID(),body:'OLD_COMPANY_ACK'}));assert.equal((await raw('select company_id from zc_members where user_id=$1',[A])).rows[0].company_id,CO);await raw(original);
  });
  await test('both actor and recipient active relationship limits are checked, with no partial relationship insertion',async()=>{
   const target=randomUUID(),peers=Array.from({length:200},()=>({id:randomUUID(),email:randomUUID()+'@limit.invalid'})),ids=[target,...peers.map(x=>x.id)],rows=[{id:target,email:'limit-target@example.invalid'},...peers];
   await raw('insert into auth.users(id,email,email_confirmed_at) select r.id,r.email,now() from jsonb_to_recordset($1::jsonb) as r(id uuid,email text)',[JSON.stringify(rows)]);
   await raw("insert into zc_members(user_id,company_id,role,display_name,active) select r.id,$2,'dealer','LIMIT_USER',true from jsonb_to_recordset($1::jsonb) as r(id uuid)",[JSON.stringify(rows),CO]);
   await raw("insert into snote_social_private.friendships(user_low,user_high,requested_by,state) select least($2::uuid,r.id),greatest($2::uuid,r.id),$2::uuid,'accepted' from jsonb_to_recordset($1::jsonb) as r(id uuid)",[JSON.stringify(peers),target]);
   const count=(await raw('select count(*)::int n from snote_social_private.friendships')).rows[0].n;
   await denied(()=>own(A,'request',{loginId:'limit-target@example.invalid'}),['P0001']);await denied(()=>own(target,'request',{loginId:'alpha@example.invalid'}),['P0001']);assert.equal((await raw('select count(*)::int n from snote_social_private.friendships')).rows[0].n,count);
   await raw('update zc_members set active=false where user_id=$1',[peers[0].id]);await denied(()=>own(target,'request',{loginId:'alpha@example.invalid'}),['P0001']);await raw('update zc_members set active=true where user_id=$1',[peers[0].id]);assert.equal((await own(target,'snapshot')).friends.length,200);
   await raw('delete from public.zc_members where user_id=any($1::uuid[])',[ids]);await raw('delete from auth.users where id=any($1::uuid[])',[ids]);
  });
  await test('ambiguous case-folded login identities are rejected instead of selecting an arbitrary account',async()=>{
   const duplicate=randomUUID();await raw("insert into auth.users(id,email,email_confirmed_at) values($1,'BETA@example.invalid',now())",[duplicate]);await raw("insert into zc_members values($1,$2,'dealer','DUPLICATE_LOGIN',true)",[duplicate,CO]);
   await denied(()=>own(D,'request',{loginId:'beta@example.invalid'}),['22023']);await raw('delete from zc_members where user_id=$1',[duplicate]);await raw('delete from auth.users where id=$1',[duplicate]);
  });
  await test('unknown actions and unexpected mutation fields fail without message or relationship writes',async()=>{
   for(const [action,args]of [['anything',{}],['send',{peer:B,clientId:randomUUID(),body:'x',readTo:'0'}],['read',{peer:B,readTo:'1',body:'x'}],['history',{peer:B,clientId:randomUUID()}],['snapshot',{peer:B}]])await denied(()=>own(A,action,args),['22023']);
   const summary=await own(C,'summary');assert.equal(summary.actorId,C);assert.equal(summary.companyId,CO);assert.equal(summary.unreadCount,0);
  });
  await test('cold reciprocal requests create both wake rows only after ordered user locks',async()=>{
   await raw('delete from public.snote_social_wake where user_id=any($1::uuid[])',[[C,D]]);
   const first=await own(C,'request',{loginId:'delta@example.invalid'});assert.equal(first.state,'pending');const cold=(await raw('select user_id,revision::text revision from public.snote_social_wake where user_id=any($1::uuid[]) order by user_id',[[C,D]])).rows;assert.deepEqual(cold,[{user_id:C,revision:'1'},{user_id:D,revision:'1'}]);
   const accepted=await own(D,'request',{loginId:'charlie@example.invalid'});assert.equal(accepted.state,'accepted');assert.equal(accepted.pairId,first.pairId);assert.equal(accepted.version,2);
   const api=(await raw("select pg_get_functiondef('snote_social_private.api(text,uuid,uuid,integer,text,uuid,text,bigint,bigint)'::regprocedure) body")).rows[0].body;
   const summary=api.indexOf("if p_action in('summary','snapshot')"),initialWake=api.indexOf('insert into public.snote_social_wake');assert(summary>=0&&initialWake>summary,'Initial wake insertion belongs only to the read branch');assert.equal(api.match(/insert into public\.snote_social_wake/g).length,1);
  });
  await test('peer/request races are NOT_FRIEND while only actor scope loss is SOCIAL_FORBIDDEN',async()=>{
   const g=await fixture();try{
    const incoming=await g.own(B,'request',{loginId:'alpha@example.invalid'});await g.raw('update zc_members set active=false where user_id=$1',[B]);
    await assert.rejects(()=>g.own(A,'accept',g.pairArgs(incoming)),e=>e.code==='42501'&&e.message==='NOT_FRIEND');assert.equal((await g.own(A,'summary')).actorId,A);
    await g.raw('update zc_members set active=true where user_id=$1',[B]);await g.own(B,'cancel',g.pairArgs(incoming));const reverse=await g.own(A,'request',{loginId:'beta@example.invalid'});
    await assert.rejects(()=>g.own(A,'accept',g.pairArgs(incoming)),e=>e.code==='42501'&&e.message==='NOT_FRIEND');assert.equal((await g.own(A,'summary')).actorId,A);
    await assert.rejects(()=>g.own(A,'accept',{pair:randomUUID(),version:1}),e=>e.code==='42501'&&e.message==='NOT_FRIEND');await assert.rejects(()=>g.own(C,'accept',g.pairArgs(reverse)),e=>e.code==='42501'&&e.message==='NOT_FRIEND');
    await g.raw('update zc_members set active=false where user_id=$1',[A]);await assert.rejects(()=>g.own(A,'summary'),e=>e.code==='42501'&&e.message==='SOCIAL_FORBIDDEN');
   }finally{await g.db.close();}
  });
  console.log(JSON.stringify({passed,failed:0,migration:FILE,syntheticOnly:true}));
 }finally{await db.close();}
}
if(require.main===module)run().catch(e=>{console.error(e.stack);process.exitCode=1;});
module.exports={fixture,SQL,FILE,PEER_SQL,PEER_FILE,A,B,C,D,E,CO,OTHER};
