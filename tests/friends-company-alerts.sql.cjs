'use strict';
// Actual isolated PostgreSQL: synthetic people, company membership and messages only.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const base=require('./friends-messages.sql.cjs'),{A,B,C,D,E,CO,OTHER}=base;
const FILE='20261208143535_company_friends_message_notices.sql',SQL=fs.readFileSync(path.join(__dirname,'../supabase/migrations',FILE),'utf8');
async function fixture({beforeMigration=null}={}){
 const f=await base.fixture();await f.raw("alter table zc_members add column joined_at timestamptz default '2026-01-01T00:00:00Z'");
 if(beforeMigration)await beforeMigration(f);
 await f.raw('select 1');await f.db.exec(SQL);
 const callV2=async(action,args={})=>(await f.db.query('select public.snote_social_v2($1,$2,$3,$4,$5,$6,$7,$8,$9) value',[action,args.peer??null,args.pair??null,args.version??null,args.loginId??null,args.clientId??null,args.body??null,args.before??null,args.readTo??null])).rows[0].value;
 const ownV2=async(id,action,args={})=>{await f.actor(id);return callV2(action,args);};
 const notices=async(id,{cursor=null,baseline=false}={})=>{await f.actor(id);return(await f.db.query('select public.snote_social_notices_v1($1,$2) value',[cursor,baseline])).rows[0].value;};
 return{...f,callV2,ownV2,notices};
}
async function run(){
 const f=await fixture(),{db,raw,own,actor,call,ownV2,pairArgs,denied,notices}=f;let passed=0,autoPair,manualPair;
 const test=async(name,fn)=>{await fn();passed++;console.log('PASS '+name);};
 const send=(who,peer,body,clientId=randomUUID())=>ownV2(who,'send',{peer,body,clientId});
 try{
  await test('company contacts are computed without pair insertion and carry truthful flags/share capability',async()=>{
   const first=await ownV2(A,'snapshot'),again=await ownV2(A,'snapshot');assert.deepEqual(first,again);assert.equal(first.actorId,A);assert.equal(first.companyId,CO);assert.equal(first.friends.length,2);
   assert.deepEqual(first.friends.map(x=>x.id).sort(),[C,D]);assert(first.friends.every(x=>x.isCompanyFriend&&x.canRemove===false&&x.canReceiveVehicleShare&&x.pairId===null&&x.version===null&&Number.isFinite(Date.parse(x.createdAt))));assert(first.conversations.every(x=>x.pairId===null&&x.lastMessage===null&&x.unreadCount===0&&x.lastReadSeq==='0'));
   assert.equal((await raw('select count(*)::int n from snote_social_private.friendships')).rows[0].n,0);assert.equal((await own(A,'snapshot')).friends.length,0);assert.equal((await ownV2(B,'snapshot')).friends.length,0);
  });
  await test('same-company history lazily creates one pair; full bodies and idempotent writes remain intact',async()=>{
   const history=await ownV2(A,'history',{peer:C});autoPair=history.pairId;assert(history.items.length===0);assert.equal((await raw('select is_automatic,state from snote_social_private.friendships where id=$1',[autoPair])).rows[0].is_automatic,true);
   const id=randomUUID(),body='😀'.repeat(2000),sent=await send(A,C,body,id),replay=await send(A,C,body,id);assert.equal(sent.message.seq,'1');assert.equal(sent.message.body,body);assert(replay.alreadyProcessed);assert.equal(sent.message.id,replay.message.id);
   assert.equal((await ownV2(C,'history',{peer:A})).items[0].body,body);assert.equal((await own(A,'history',{peer:C})).items[0].body,body);
   const snap=await ownV2(A,'snapshot'),preview=snap.conversations.find(x=>x.friendId===C).lastMessage;assert.equal(preview.isPreview,true);assert.equal(Array.from(preview.body).length,120);assert.equal(preview.body.length,240);
   assert.equal((await own(A,'snapshot')).friends.length,0);assert.equal((await raw('select count(*)::int n from snote_social_private.notices')).rows[0].n,1);
  });
  await test('automatic coworkers cannot be removed in either endpoint and inactive users are never automatic',async()=>{
   const row=(await ownV2(A,'snapshot')).friends.find(x=>x.id===C);for(const fn of [own,ownV2])await assert.rejects(()=>fn(A,'remove',{peer:C,pair:autoPair,version:row.version}),e=>e.code==='22023'&&e.message==='COMPANY_FRIEND');
   assert.equal((await ownV2(A,'snapshot')).friends.some(x=>x.id===E),false);await raw('update zc_members set active=false where user_id=$1',[D]);assert.equal((await ownV2(A,'snapshot')).friends.some(x=>x.id===D),false);await denied(()=>ownV2(A,'history',{peer:D}));await raw('update zc_members set active=true where user_id=$1',[D]);
  });
  await test('manual pending consent survives company grouping and existing pair history does not auto-accept it',async()=>{
   const pending=await own(A,'request',{loginId:'delta@example.invalid'});const before=(await raw('select state,version,is_automatic from snote_social_private.friendships where id=$1',[pending.pairId])).rows[0];
   assert.equal((await own(A,'snapshot')).outgoing.length,1);assert.equal((await ownV2(A,'snapshot')).outgoing.length,0);assert.equal((await ownV2(D,'summary')).incomingCount,0);
   await ownV2(A,'history',{peer:D});await send(A,D,'co-worker pending state preserved');assert.deepEqual((await raw('select state,version,is_automatic from snote_social_private.friendships where id=$1',[pending.pairId])).rows[0],before);
   await raw('update zc_members set company_id=$1 where user_id=$2',[OTHER,D]);for(const fn of [own,ownV2])await denied(()=>fn(A,'history',{peer:D}));assert.equal((await ownV2(A,'snapshot')).outgoing[0].id,pending.pairId);
   await ownV2(D,'accept',pairArgs(pending));assert.equal((await ownV2(A,'snapshot')).friends.find(x=>x.id===D).isCompanyFriend,false);
  });
  await test('cross-company manual acceptance persists through grouping and later membership changes',async()=>{
   const pending=await ownV2(A,'request',{loginId:'beta@example.invalid'});manualPair=await ownV2(B,'accept',pairArgs(pending));await send(A,B,'manual history');assert.equal((await ownV2(A,'snapshot')).friends.find(x=>x.id===B).canReceiveVehicleShare,false);
   await raw('update zc_members set company_id=$1 where user_id=$2',[CO,B]);let row=(await ownV2(A,'snapshot')).friends.find(x=>x.id===B);assert(row.isCompanyFriend&&!row.canRemove);assert.equal((await raw('select is_automatic from snote_social_private.friendships where id=$1',[manualPair.pairId])).rows[0].is_automatic,false);
   await raw('update zc_members set company_id=$1 where user_id=$2',[OTHER,B]);row=(await ownV2(A,'snapshot')).friends.find(x=>x.id===B);assert(!row.isCompanyFriend&&row.canRemove);assert.equal((await ownV2(B,'history',{peer:A})).items[0].body,'manual history');assert((await own(A,'snapshot')).friends.every(x=>typeof x.pairId==='string'&&Number.isInteger(x.version)));
  });
  await test('company-only pairs stop authorizing former coworkers through both v1 and v2 until explicit acceptance',async()=>{
   await raw('update zc_members set company_id=$1 where user_id=$2',[OTHER,C]);for(const fn of [own,ownV2])for(const action of ['history','send','read'])await denied(()=>fn(A,action,{peer:C,...(action==='send'?{clientId:randomUUID(),body:'former coworker denied'}:{}),...(action==='read'?{readTo:'0'}:{})}));
   assert.equal((await ownV2(A,'snapshot')).friends.some(x=>x.id===C),false);assert.equal((await own(A,'snapshot')).friends.some(x=>x.id===C),false);
   const pending=await ownV2(A,'request',{loginId:'charlie@example.invalid'});assert.equal(pending.state,'pending');assert.equal((await raw('select is_automatic from snote_social_private.friendships where id=$1',[autoPair])).rows[0].is_automatic,false);await ownV2(C,'accept',pairArgs(pending));assert.equal((await ownV2(C,'history',{peer:A})).items[0].seq,'1');
  });
  await test('notice baseline skips old unread while subsequent metadata includes no message text or peer login',async()=>{
   const baseline=await notices(B,{baseline:true});assert.equal(baseline.items.length,0);assert(baseline.cursor);assert(!baseline.hasMore);const sent=await send(A,B,'NOTICE_BODY_MUST_NOT_ESCAPE');const next=await notices(B,{cursor:baseline.cursor});assert.equal(next.items.length,1);assert.equal(next.items[0].messageId,sent.message.id);assert.equal(next.items[0].senderId,A);assert.equal(next.items[0].seq,'2');assert.equal(next.items[0].senderName,'USER_1');assert.equal(next.actorId,B);assert.equal(next.companyId,OTHER);assert(!JSON.stringify(next).includes('NOTICE_BODY_MUST_NOT_ESCAPE'));assert(!JSON.stringify(next).includes('alpha@'));
   assert.deepEqual(Object.keys(next.items[0]).sort(),['createdAt','id','messageId','senderId','senderName','seq']);assert.deepEqual((await notices(B,{cursor:next.cursor})).items,[]);
   await assert.rejects(()=>notices(A,{cursor:next.cursor}),e=>e.code==='22023'&&e.message==='INVALID_CURSOR');await denied(()=>notices(E));await actor(A);await denied(()=>db.query('select * from snote_social_private.notices'));
  });
  await test('notice pages cover multiple senders exactly once and continue with an opaque per-user cursor',async()=>{
   const baseline=await notices(B,{baseline:true});for(let i=0;i<55;i++)await send(A,B,'A page '+i);for(let i=0;i<10;i++)await send(C,B,'C page '+i);
   const first=await notices(B,{cursor:baseline.cursor});assert.equal(first.items.length,50);assert(first.hasMore&&first.cursor!==baseline.cursor);const second=await notices(B,{cursor:first.cursor});assert.equal(second.items.length,15);assert(!second.hasMore);assert.equal(new Set([...first.items,...second.items].map(x=>x.id)).size,65);assert.deepEqual([...new Set([...first.items,...second.items].map(x=>x.senderId))].sort(),[A,C]);
   const retry=await notices(B,{cursor:first.cursor});assert.deepEqual(retry,second);assert.equal((await notices(B,{baseline:true})).cursor,second.cursor);
  });
  await test('removed peers are filtered while cursor advances, so old notices do not replay on re-friending',async()=>{
   const baseline=await notices(B,{baseline:true});const hidden=await send(A,B,'hidden after remove');await send(C,B,'still current coworker');const current=(await ownV2(A,'snapshot')).friends.find(x=>x.id===B);await ownV2(A,'remove',{peer:B,pair:current.pairId,version:current.version});
   const page=await notices(B,{cursor:baseline.cursor});assert.equal(page.items.length,1);assert.equal(page.items[0].senderId,C);assert(!page.items.some(x=>x.messageId===hidden.message.id));assert(page.cursor!==baseline.cursor);
   const pending=await ownV2(B,'request',{loginId:'alpha@example.invalid'});await ownV2(A,'accept',pairArgs(pending));assert.equal((await notices(B,{cursor:page.cursor})).items.length,0);await send(A,B,'new after renewed consent');assert.equal((await notices(B,{cursor:page.cursor})).items.length,1);
  });
  await test('messages already read on another device are skipped while their raw notice cursor still advances',async()=>{
   const g=await fixture();try{const baseline=await g.notices(C,{baseline:true});assert.equal(baseline.cursor,null);const sent=await g.ownV2(A,'send',{peer:C,clientId:randomUUID(),body:'READ_BEFORE_WAKE'});await g.ownV2(C,'read',{peer:A,readTo:sent.message.seq});const seen=await g.notices(C,{cursor:baseline.cursor});assert.equal(seen.items.length,0);assert(seen.cursor);assert(!seen.hasMore);await g.ownV2(A,'send',{peer:C,clientId:randomUUID(),body:'NEXT_UNREAD'});assert.equal((await g.notices(C,{cursor:seen.cursor})).items.length,1);}finally{await g.db.close();}
  });
  await test('a pre-feature message is not backfilled into notices and migration preserves original history',async()=>{
   let old;const g=await fixture({beforeMigration:async g=>{const pending=await g.own(A,'request',{loginId:'beta@example.invalid'});await g.own(B,'accept',g.pairArgs(pending));old=await g.own(A,'send',{peer:B,clientId:randomUUID(),body:'PRE_FEATURE_OLD_UNREAD'});}});try{const baseline=await g.notices(B,{baseline:true});assert.equal(baseline.cursor,null);assert.equal(baseline.items.length,0);assert.equal((await g.ownV2(B,'history',{peer:A})).items[0].id,old.message.id);assert.equal((await g.notices(B)).items.length,0);}finally{await g.db.close();}
  });
  await test('new endpoints/helpers remain authenticated, private and indexed without adding public realtime payloads',async()=>{
   await actor(null,'anon');await denied(()=>call('summary'));await denied(()=>db.query("select public.snote_social_v2('summary')"));await denied(()=>db.query('select public.snote_social_notices_v1()'));await actor(A);await denied(()=>db.query('select snote_social_private.same_company($1,$2)',[A,B]));await denied(()=>db.query("select nextval('snote_social_private.notices_position_seq')"));
   const missing=(await raw("select c.conname from pg_constraint c join pg_class t on t.oid=c.conrelid join pg_namespace n on n.oid=t.relnamespace where c.contype='f' and n.nspname='snote_social_private' and not exists(select 1 from pg_index i where i.indrelid=c.conrelid and i.indisvalid and i.indisready and i.indpred is null and (select array_agg(a order by ord) from unnest(i.indkey::smallint[]) with ordinality x(a,ord) where ord<=cardinality(c.conkey))=c.conkey)")).rows;assert.deepEqual(missing,[]);
   assert.deepEqual((await raw("select tablename from pg_publication_tables where pubname='supabase_realtime' order by tablename")).rows.map(x=>x.tablename),['existing_realtime','snote_social_wake']);
   const meta=(await raw("select n.nspname,p.proname,p.prosecdef,has_function_privilege('anon',p.oid,'execute') anon from pg_proc p join pg_namespace n on n.oid=p.pronamespace where (n.nspname='public' and p.proname in('snote_social_v1','snote_social_v2','snote_social_notices_v1'))")).rows;assert(meta.every(x=>!x.prosecdef&&!x.anon));
  });
  await test('post-lock membership changes still fail before storing a message or notice',async()=>{
   const original=(await raw("select pg_get_functiondef('snote_social_private.lock_users(uuid,uuid)'::regprocedure) body")).rows[0].body;
   await raw(`create or replace function snote_social_private.lock_users(p_first uuid,p_second uuid) returns void language plpgsql volatile security definer set search_path='' as $$begin update public.zc_members set company_id='${OTHER}' where user_id=p_first;end$$`);
   await assert.rejects(()=>send(A,B,'NO_STALE_COMPANY_WRITE'),e=>e.code==='42501'&&e.message==='SOCIAL_FORBIDDEN');await raw(original);
  });
  await test('200 manual friends plus automatic coworkers preserve v1 bounds and remain visible in v2',async()=>{
   const g=await fixture();try{
    const peers=Array.from({length:200},()=>({id:randomUUID(),email:randomUUID()+'@manual.invalid'}));await g.raw('insert into auth.users(id,email,email_confirmed_at) select id,email,now() from jsonb_to_recordset($1::jsonb) r(id uuid,email text)',[JSON.stringify(peers)]);
    await g.raw("insert into zc_members(user_id,company_id,role,display_name,active) select id,$2,'dealer','MANUAL_FRIEND',true from jsonb_to_recordset($1::jsonb) r(id uuid)",[JSON.stringify(peers),OTHER]);await g.raw("insert into snote_social_private.friendships(user_low,user_high,requested_by,state) select least($2::uuid,id),greatest($2::uuid,id),$2,'accepted' from jsonb_to_recordset($1::jsonb) r(id uuid)",[JSON.stringify(peers),A]);
    const old=await g.own(A,'snapshot'),now=await g.ownV2(A,'snapshot');assert.equal(old.friends.length,200);assert(old.friends.every(x=>x.pairId&&Number.isInteger(x.version)));assert.equal(now.friends.length,202);assert.equal(now.friends.filter(x=>x.isCompanyFriend).length,2);assert.equal(now.conversations.length,202);await g.ownV2(A,'send',{peer:C,clientId:randomUUID(),body:'automatic contact beyond manual cap'});assert.equal((await g.own(A,'snapshot')).friends.length,200);
   }finally{await g.db.close();}
  });
  await test('snapshot and notice reads cannot return an ACK for a company that changed during projection',async()=>{
   const g=await fixture();try{
    const original=(await g.raw("select pg_get_functiondef('snote_social_private.profile_v2(uuid)'::regprocedure) body")).rows[0].body;
    await g.raw(original.replace('FUNCTION snote_social_private.profile_v2(', 'FUNCTION snote_social_private.test_profile_v2('));
    await g.raw(`create or replace function snote_social_private.profile_v2(p_user uuid) returns jsonb language plpgsql volatile security definer set search_path='' as $$begin update public.zc_members set company_id='${OTHER}' where user_id='${A}';return snote_social_private.test_profile_v2(p_user);end$$`);
    await assert.rejects(()=>g.ownV2(A,'snapshot'),e=>e.code==='42501'&&e.message==='SOCIAL_FORBIDDEN');assert.equal((await g.raw('select company_id from zc_members where user_id=$1',[A])).rows[0].company_id,CO);await g.raw(original);
    await g.ownV2(C,'send',{peer:A,clientId:randomUUID(),body:'notice read race'});
    const effective=(await g.raw("select pg_get_functiondef('snote_social_private.effective_friend(uuid,uuid)'::regprocedure) body")).rows[0].body;
    await g.raw(`create or replace function snote_social_private.effective_friend(p_first uuid,p_second uuid) returns boolean language plpgsql volatile security definer set search_path='' as $$begin update public.zc_members set company_id='${OTHER}' where user_id=p_first;return true;end$$`);
    await assert.rejects(()=>g.notices(A),e=>e.code==='42501'&&e.message==='SOCIAL_FORBIDDEN');assert.equal((await g.raw('select company_id from zc_members where user_id=$1',[A])).rows[0].company_id,CO);await g.raw(effective);
   }finally{await g.db.close();}
  });
  console.log(JSON.stringify({passed,failed:0,migration:FILE,syntheticOnly:true}));
 }finally{await db.close();}
}
if(require.main===module)run().catch(error=>{console.error(error.stack);process.exitCode=1;});
module.exports={fixture,FILE,SQL,A,B,C,D,E,CO,OTHER};
