'use strict';
// Isolated real PostgreSQL; Auth, Realtime, Vault and pg_net are synthetic.
// NODE_PATH=/workspace/work/deps/node_modules node tests/calendar-live.sql.cjs
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {createSchedulerFixture,COMPANY,FOREIGN,OWNER,ADMIN,OUTSIDER,ACCOUNTANT}=require('./dealer-schedule.sql.cjs');
const ROOT=path.join(__dirname,'..'),FILE='20261212162049_calendar_private_live_revision.sql';
let db,sessions,passed=0;
const q=(sql,args=[])=>db.query(sql,args),val=async(sql,args=[])=>Object.values((await q(sql,args)).rows[0])[0];
async function as(actor,fn,{role='authenticated',session=sessions.get(actor)}={}){
 await db.exec('reset role');await q("select set_config('request.jwt.claim.sub',$1,false)",[actor||'']);
 await q("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({role,sub:actor,session_id:session})]);
 await db.exec('set role '+role);try{return await fn();}finally{await db.exec('reset role');}
}
const status=(actor=OWNER,company=COMPANY,options)=>as(actor,()=>val('select public.snote_schedule_live_status_v1($1)',[company]),options);
const topic=(actor=OWNER,company=COMPANY)=>'snote:schedule:'+company+':'+actor;
const can=(value,actor=OWNER,options)=>as(actor,()=>val('select snote_schedule_private.live_can_receive($1)',[value]),options);
const revision=async(actor=OWNER)=>BigInt((await status(actor)).revision);
const event=(extra={})=>({id:randomUUID(),title:'Synthetic live schedule',notes:'Private test memo',eventDate:'2026-12-08',endDate:'2026-12-08',recurrence:'none',time:'09:30',completed:false,...extra});
const save=(input,expected=0,actor=OWNER)=>as(actor,()=>val('select public.snote_schedule_save_v3($1,$2,$3)',[COMPANY,JSON.stringify(input),expected]));
const broadcasts=()=>q('select payload,event,topic,private from public.test_live_broadcasts order by id').then(r=>r.rows);
const count=()=>val('select count(*)::int from public.test_live_http');
async function test(name,fn){await fn();passed++;console.log('PASS',name);}
async function connection(owner=OWNER){
 const id=randomUUID(),key=randomUUID();
 await q("insert into snote_google_calendar_private.connections(id,company_id,owner_id,enabled,status,google_sub,tokens_cipher) values($1,$2,$3,true,'connected',$4,'{\"v\":1}')",[id,COMPANY,owner,'synthetic-'+owner]);
 await q('insert into snote_google_calendar_private.account_calendars(connection_id,google_sub,calendar_key,calendar_id) values($1,$2,$3,$4)',[id,'synthetic-'+owner,key,'synthetic-'+key]);
 await q('update snote_google_calendar_private.connections set calendar_key=$2,calendar_id=$3 where id=$1',[id,key,'synthetic-'+key]);
 return{id,key,owner};
}
async function main(){
 ({db,sessions}=await createSchedulerFixture());
 try{
  for(const name of ['20261126105413_accountant_personal_schedule.sql','20261126151240_personal_schedule_period_recurrence.sql','20261208162944_google_calendar_integration.sql'])await db.exec(fs.readFileSync(path.join(ROOT,'supabase/migrations',name),'utf8'));
  await db.exec(`
   create schema realtime;
   create table realtime.messages(extension text,topic text,payload jsonb);
   alter table realtime.messages enable row level security;
   grant usage on schema realtime to authenticated;
   grant select on realtime.messages to authenticated;
   create function realtime.topic() returns text language sql stable as $$select current_setting('test.realtime_topic',true)$$;
   create table public.test_live_broadcasts(id bigserial,payload jsonb,event text,topic text,private boolean);
   create function realtime.send(payload jsonb,event text,topic text,private boolean) returns void language sql as $$
    insert into public.test_live_broadcasts(payload,event,topic,private) values($1,$2,$3,$4)
   $$;
   create table public.test_live_http(id bigserial,url text,headers jsonb,body jsonb);
  `);
  const actorDef=await val("select pg_get_functiondef('snote_schedule_private.actor(uuid)'::regprocedure)");
  await db.exec(fs.readFileSync(path.join(ROOT,'supabase/migrations',FILE),'utf8'));
  await test('new revision storage stays private and existing exact session verifier stays unchanged',async()=>{
   assert.equal(await val("select pg_get_functiondef('snote_schedule_private.actor(uuid)'::regprocedure)"),actorDef);
   assert.equal(await val("select relrowsecurity from pg_class where oid='snote_schedule_private.live_revisions'::regclass"),true);
   for(const role of ['anon','authenticated','service_role'])for(const privilege of ['SELECT','INSERT','UPDATE','DELETE'])assert.equal(await val('select has_table_privilege($1,$2,$3)',[role,'snote_schedule_private.live_revisions',privilege]),false);
   for(const role of ['anon','service_role'])assert.equal(await val('select has_function_privilege($1,$2,$3)',[role,'public.snote_schedule_live_status_v1(uuid)','EXECUTE']),false);
   assert.deepEqual(await status(),{ok:true,companyId:COMPANY,ownerId:OWNER,revision:'0'});
   assert.equal(await val('select count(*)::int from snote_schedule_private.live_revisions'),0,'A status read must not initialize storage');
  });
  await test('private topic policy rejects peers, other companies, malformed topics and revoked sessions',async()=>{
   assert.equal(await can(topic()),true);assert.equal(await can(topic(ACCOUNTANT),ACCOUNTANT),true);
   for(const value of [topic(ADMIN),topic(OUTSIDER,FOREIGN),topic(OWNER,FOREIGN),topic()+':extra','snote:schedule:bad:'+OWNER,topic().toUpperCase(),null])assert.equal(await can(value),false);
   assert.equal(await can(topic(),OWNER,{session:sessions.get(ADMIN)}),false);
   const sid=sessions.get(OWNER);await q("update auth.sessions set not_after=clock_timestamp()-interval'1 second' where id=$1",[sid]);assert.equal(await can(topic()),false);await assert.rejects(()=>status(),e=>e.code==='42501');await q('update auth.sessions set not_after=null where id=$1',[sid]);
   await q('update public.zc_members set active=false where user_id=$1',[OWNER]);assert.equal(await can(topic()),false);await q('update public.zc_members set active=true where user_id=$1',[OWNER]);
   await q('insert into snote_operator_private.company_state(company_id,archived) values($1,true)',[COMPANY]);assert.equal(await can(topic()),false);await q('delete from snote_operator_private.company_state where company_id=$1',[COMPANY]);
   await db.exec("insert into realtime.messages values('broadcast','"+topic()+"','{}'),('broadcast','"+topic(ADMIN)+"','{}'),('presence','"+topic()+"','{}')");
   await q("select set_config('test.realtime_topic',$1,false)",[topic()]);assert.equal(await as(OWNER,()=>val('select count(*)::int from realtime.messages')),1);
   await q("select set_config('test.realtime_topic',$1,false)",[topic(ADMIN)]);assert.equal(await as(OWNER,()=>val('select count(*)::int from realtime.messages')),0);
   assert.equal(await val("select count(*)::int from pg_policy where polrelid='realtime.messages'::regclass and polcmd<>'r'"),0);
  });
  let original;
  await test('native rich writes coalesce event/detail changes into one private revision string and rollback atomically',async()=>{
   const before=await revision(),admin=await revision(ADMIN),seen=(await broadcasts()).length;
   original=(await save(event({extended:{version:1,location:'Synthetic private place'}}))).event;
   assert.equal(await revision(),before+1n);assert.equal(await revision(ADMIN),admin);
   const rows=(await broadcasts()).slice(seen).filter(x=>x.event==='changed');assert.equal(rows.length,1);assert.deepEqual(rows[0],{payload:{revision:String(before+1n)},event:'changed',topic:topic(),private:true});
   assert(!JSON.stringify(rows).includes(original.title));
   const beforeRollback=await revision(),countBefore=(await broadcasts()).length;
   await db.exec('begin');await q("update snote_schedule_private.events set title='Never committed',revision=revision+1 where id=$1",[original.id]);await db.exec('rollback');
   assert.equal(await revision(),beforeRollback);assert.equal((await broadcasts()).length,countBefore);
   const live=await as(OWNER,()=>val('select public.snote_schedule_list_v3($1,$2)',[COMPANY,'2026-12']));assert.equal(live.liveRevision,String(beforeRollback));assert(live.events.some(x=>x.id===original.id));
  });
  await test('list baseline is captured before projection, so an initial projection-time mutation remains detectable',async()=>{
   const definition=await val("select pg_get_functiondef('snote_google_calendar_private.list_v3(uuid,text)'::regprocedure)");
   const baseline=await revision();
   await db.exec(`create or replace function snote_google_calendar_private.list_v3(p_company uuid,p_month text)
    returns jsonb language plpgsql security definer set search_path='' as $$begin
     perform snote_schedule_private.live_touch(p_company,auth.uid());
     return snote_schedule_private.list_events_v2(p_company,p_month)||jsonb_build_object('schemaVersion',3);
    end$$`);
   try{const result=await as(OWNER,()=>val('select public.snote_schedule_list_v3($1,$2)',[COMPANY,'2026-12']));assert.equal(result.liveRevision,String(baseline));assert.equal(await revision(),baseline+1n);}finally{await db.exec(definition);}
  });
  const conn=await connection();
  await test('worker receipts/status update only empty metadata wakes; unchanged payload/timestamps never invalidate month rows',async()=>{
   const before=await revision(),seen=(await broadcasts()).length;
   await db.exec('begin');await q("update snote_google_calendar_private.connections set last_sync_at=clock_timestamp(),status='error',last_error_code='SYNTHETIC' where id=$1",[conn.id]);await q("update snote_google_calendar_private.connections set last_sync_at=clock_timestamp(),status='connected',last_error_code=null where id=$1",[conn.id]);await db.exec('commit');
   assert.equal(await revision(),before);assert.deepEqual((await broadcasts()).slice(seen),[{payload:{},event:'status',topic:topic(),private:true}]);
   const countBefore=(await broadcasts()).length;
   await q('update snote_google_calendar_private.connections set credential_version=credential_version+1,access_expires_at=clock_timestamp(),updated_at=clock_timestamp() where id=$1',[conn.id]);
   await q('update snote_schedule_private.events set updated_at=clock_timestamp() where id=$1',[original.id]);
   await q("update snote_google_calendar_private.event_details set details=jsonb_set(details,'{googleOriginal}','{\"etag\":\"receipt\",\"updated\":\"now\",\"sequence\":2}'),updated_at=clock_timestamp() where event_id=$1",[original.id]);
   const metadataBaseline=await revision();
   await q("update snote_google_calendar_private.event_details set details=jsonb_set(details,'{googleOriginal}','{\"etag\":\"receipt-2\",\"updated\":\"later\",\"sequence\":3}'),updated_at=clock_timestamp() where event_id=$1",[original.id]);
   assert.equal(await revision(),metadataBaseline);assert.equal((await broadcasts()).slice(countBefore).filter(x=>x.event==='status').length,0);
  });
  await test('instance payloads and completion change revision while repeat page receipts and no-op cache loads do not',async()=>{
   const range=randomUUID(),load=randomUUID(),payload={id:original.id,title:'Synthetic occurrence',extended:{googleOriginal:{etag:'one',summary:'Synthetic occurrence'}}};
   await q('insert into snote_google_calendar_private.instance_ranges(id,connection_id,calendar_key,event_id,google_master_id,range_start,range_end,load_token) values($1,$2,$3,$4,$5,$6,$7,$8)',[range,conn.id,conn.key,original.id,'synthetic-master','2026-12-01','2026-12-31',load]);
   const before=await revision();
   await q('insert into snote_google_calendar_private.instance_cache(connection_id,calendar_key,event_id,google_event_id,payload,actual_start,actual_end,seen_load) values($1,$2,$3,$4,$5,$6,$6,$7)',[conn.id,conn.key,original.id,'synthetic-instance',JSON.stringify(payload),'2026-12-08',load]);assert.equal(await revision(),before+1n);
   await q("update snote_google_calendar_private.instance_cache set etag='new',seen_load=gen_random_uuid(),updated_at=clock_timestamp(),payload=jsonb_set(payload,'{extended,googleOriginal,etag}','\"two\"') where connection_id=$1",[conn.id]);assert.equal(await revision(),before+1n);
   await q("update snote_google_calendar_private.instance_ranges set page_token='page2',updated_at=clock_timestamp() where id=$1",[range]);assert.equal(await revision(),before+1n);
   await q('update snote_google_calendar_private.instance_ranges set complete=true,updated_at=clock_timestamp() where id=$1',[range]);assert.equal(await revision(),before+2n);
   await q('update snote_google_calendar_private.instance_ranges set updated_at=clock_timestamp() where id=$1',[range]);assert.equal(await revision(),before+2n);
   // A new clean exception receipt is still locally projected until a complete
   // range covers that receipt; crossing that boundary changes the projection.
   await q("insert into snote_google_calendar_private.schedule_exceptions(event_id,occurrence_id,company_id,owner_id,original_date,actual_start,actual_end,payload,cancelled,revision) values($1,$2,$3,$4,'2026-12-08','2026-12-08','2026-12-08','{}',false,1)",[original.id,'google:synthetic-instance',COMPANY,OWNER]);
   await q("insert into snote_google_calendar_private.event_mappings(connection_id,calendar_key,generation,source_key,kind,event_id,local_revision,status) values($1,$2,1,$3,'exception',$4,1,'synced')",[conn.id,conn.key,'exception:'+original.id+':google:synthetic-instance',original.id]);
   const receiptBaseline=await revision();await q('update snote_google_calendar_private.instance_ranges set updated_at=clock_timestamp() where id=$1',[range]);assert.equal(await revision(),receiptBaseline+1n);
  });
  await test('actual business calendar overrides and account projection switches invalidate; mapping etag/status receipts do not',async()=>{
   const mapping=randomUUID(),before=await revision();
   await q("insert into snote_google_calendar_private.event_mappings(id,connection_id,calendar_key,generation,source_key,kind) values($1,$2,$3,1,'car_purchase:synthetic','business')",[mapping,conn.id,conn.key]);assert.equal(await revision(),before);
   await q("update snote_google_calendar_private.event_mappings set calendar_override='{\"event\":{\"title\":\"Private calendar override\"}}',version=version+1 where id=$1",[mapping]);assert.equal(await revision(),before+1n);
   await q("update snote_google_calendar_private.event_mappings set etag='receipt',status='synced',version=version+1,updated_at=clock_timestamp() where id=$1",[mapping]);assert.equal(await revision(),before+1n);
   await q('update snote_google_calendar_private.connections set calendar_key=null where id=$1',[conn.id]);assert.equal(await revision(),before+2n);await q('update snote_google_calendar_private.connections set calendar_key=$2 where id=$1',[conn.id,conn.key]);
  });
  await test('enqueue reuses configured Vault dispatch once per transaction, preserves backoff and prevents import/poll loops',async()=>{
   // Before Vault/pg_net exist, native writes have already succeeded above.
   await db.exec(`create schema vault;create schema net;
    create table vault.decrypted_secrets(name text,decrypted_secret text,created_at timestamptz default clock_timestamp());
    create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer) returns bigint language plpgsql as $$declare r bigint;begin
     insert into public.test_live_http(url,headers,body) values($1,$2,$3) returning id into r;return r;
    end$$;`);
   await q('insert into vault.decrypted_secrets(name,decrypted_secret) values($1,$2),($3,$4)',['snote_google_calendar_worker_url','https://rmlycycleuscfqywbihj.supabase.co/functions/v1/google-calendar-sync/worker','snote_google_calendar_worker_secret','synthetic-worker-secret-that-is-long-enough']);
   await q('update snote_google_calendar_private.sync_queue set pending=false,due_at=clock_timestamp(),leased_until=null,last_error_code=null where connection_id=$1',[conn.id]);
   const before=await count();await db.exec('begin');await q("update snote_schedule_private.events set title='Native change one',revision=revision+1 where id=$1",[original.id]);await q("update snote_schedule_private.events set title='Native change two',revision=revision+1 where id=$1",[original.id]);await db.exec('commit');assert.equal(await count(),before+1);
   await q("update snote_google_calendar_private.sync_queue set pending=true,last_error_code='GOOGLE_LIMIT',due_at=clock_timestamp()+interval'10 minutes' where connection_id=$1",[conn.id]);
   const due=await val('select due_at::text from snote_google_calendar_private.sync_queue where connection_id=$1',[conn.id]);await q("select snote_google_calendar_private.enqueue($1,'local')",[conn.id]);assert.equal(await count(),before+1);assert.equal(await val('select due_at::text from snote_google_calendar_private.sync_queue where connection_id=$1',[conn.id]),due);
   await q('update snote_google_calendar_private.sync_queue set due_at=clock_timestamp(),last_error_code=null,leased_until=clock_timestamp()+interval\'1 minute\' where connection_id=$1',[conn.id]);await q("select snote_google_calendar_private.enqueue($1,'local')",[conn.id]);assert.equal(await count(),before+1);
   await q('update snote_google_calendar_private.sync_queue set leased_until=null where connection_id=$1',[conn.id]);
   for(const reason of ['poll','webhook','manual','preferences','connect','conflict_resolution','recovered'])await q('select snote_google_calendar_private.enqueue($1,$2)',[conn.id,reason]);assert.equal(await count(),before+1,'Runtime-kicked actions must not schedule a second worker');
   const version=await val('select version::text from snote_google_calendar_private.sync_queue where connection_id=$1',[conn.id]),live=await revision();
   await db.exec('begin');await q("select set_config('snote.google_calendar_import','1',true)");await q("update snote_schedule_private.events set title='Imported Google change',revision=revision+1 where id=$1",[original.id]);await db.exec('commit');assert.equal(await revision(),live+1n);assert.equal(await count(),before+1);assert.equal(await val('select version::text from snote_google_calendar_private.sync_queue where connection_id=$1',[conn.id]),version);
   await db.exec('begin');await q("select snote_google_calendar_private.enqueue($1,'local')",[conn.id]);await db.exec('rollback');assert.equal(await count(),before+1,'Rolled-back writes must not dispatch');
  });
  await test('newer work racing an active lease dispatches once on successful release without retry/no-op loops',async()=>{
   const before=await count();
   const lease=async()=>q('update snote_google_calendar_private.sync_queue set lease_token=gen_random_uuid(),leased_until=clock_timestamp()+interval\'1 minute\',claimed_version=version,pending=true,due_at=clock_timestamp(),last_error_code=null where connection_id=$1',[conn.id]);
   const finish=async(pending=true,delay=false,error=null)=>q('update snote_google_calendar_private.sync_queue set lease_token=null,leased_until=null,pending=$2,due_at=clock_timestamp()+case when $3 then interval\'30 seconds\' else interval\'0 seconds\' end,last_error_code=$4 where connection_id=$1',[conn.id,pending,delay,error]);
   await lease();await q("select snote_google_calendar_private.enqueue($1,'local')",[conn.id]);assert.equal(await count(),before,'A leased worker cannot claim the newer work yet');await finish();assert.equal(await count(),before+1);
   await lease();await finish(false);assert.equal(await count(),before+1,'An ordinary completed queue must not loop');
   await lease();await finish();assert.equal(await count(),before+1,'An unchanged claimed version must not loop');
   await lease();await q("select snote_google_calendar_private.enqueue($1,'poll')",[conn.id]);await finish();assert.equal(await count(),before+1,'Periodic polling must not dispatch a recursive worker');
   await lease();await q("select snote_google_calendar_private.enqueue($1,'webhook')",[conn.id]);await finish(true,true);assert.equal(await count(),before+1,'Deferred work retains its future due time');
   await lease();await q("select snote_google_calendar_private.enqueue($1,'local')",[conn.id]);await finish(true,false,'GOOGLE_LIMIT');assert.equal(await count(),before+1,'Errors retain their retry ownership');
  });
  await test('existing account cascade deletion cannot recreate revision rows or reject removal',async()=>{
   const actor=randomUUID(),id=randomUUID();await q('insert into auth.users(id,email,email_confirmed_at) values($1,$2,clock_timestamp())',[actor,actor+'@example.invalid']);
   await q("insert into snote_schedule_private.events(id,company_id,owner_id,title,event_date,revision) values($1,$2,$3,'Synthetic deleted account','2026-12-08',1)",[id,COMPANY,actor]);
   assert.equal(await val('select count(*)::int from snote_schedule_private.live_revisions where owner_id=$1',[actor]),1);
   await q('delete from auth.users where id=$1',[actor]);assert.equal(await val('select count(*)::int from snote_schedule_private.live_revisions where owner_id=$1',[actor]),0);
   const company=randomUUID();await q('insert into public.zc_companies(id) values($1)',[company]);
   await q("insert into snote_schedule_private.events(id,company_id,owner_id,title,event_date,revision) values($1,$2,$3,'Synthetic deleted company','2026-12-08',1)",[randomUUID(),company,OWNER]);
   await q('delete from public.zc_companies where id=$1',[company]);assert.equal(await val('select count(*)::int from snote_schedule_private.live_revisions where company_id=$1',[company]),0);
  });
  console.log(JSON.stringify({passed,failed:0,database:'isolated PostgreSQL',operatingReads:0,operatingWrites:0}));
 }finally{await db.close();}
}
module.exports={main};
if(require.main===module)main().catch(error=>{console.error(error);process.exitCode=1;});
