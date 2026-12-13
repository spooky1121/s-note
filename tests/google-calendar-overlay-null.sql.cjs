'use strict';
// The unmodified production engine/repository and scheduler store consume real
// isolated PostgreSQL. All Google responses, actors and credentials are fake.
// NODE_PATH=/workspace/work/deps/node_modules node tests/google-calendar-overlay-null.sql.cjs
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {randomUUID,createHash}=require('node:crypto');
const {createSchedulerFixture,COMPANY,FOREIGN,OWNER,ADMIN}=require('./dealer-schedule.sql.cjs');
const Store=require('../assets/dealer-scheduler-store.js');
const ROOT=path.join(__dirname,'..'),FILE='20261213024642_calendar_overlay_null_normalization.sql';
const sql=fs.readFileSync(path.join(ROOT,'supabase/migrations',FILE),'utf8');
const sha=value=>createHash('sha256').update(value).digest('hex');
let db,sessions,today,connection,google,model,engine,repository,config,repo,passed=0;
const providerCalls=[],remotes=new Map();
const q=(query,args=[])=>db.query(query,args);
const val=async(query,args=[])=>Object.values((await q(query,args)).rows[0])[0];
async function as(role,actor,fn){
 await db.exec('reset role');
 await q("select set_config('request.jwt.claim.sub',$1,false)",[actor]);
 await q("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({role,sub:actor,session_id:sessions.get(actor)})]);
 await db.exec('set role '+role);try{return await fn();}finally{await db.exec('reset role');}
}
const rpc=(action,payload={})=>as('service_role',OWNER,()=>val('select public.snote_google_calendar_worker_v1($1,$2)',[action,JSON.stringify(payload)]));
const list=(actor=OWNER,company=COMPANY)=>as('authenticated',actor,()=>val('select public.snote_schedule_list_v3($1,$2)',[company,today.slice(0,7)]));
const save=(actor,title)=>as('authenticated',actor,()=>val('select public.snote_schedule_save_v3($1,$2,0)',[COMPANY,JSON.stringify({id:randomUUID(),title,notes:'Synthetic private memo',eventDate:today,endDate:today,time:null,completed:false,recurrence:'none',extended:{version:1,location:'Synthetic private place'}})]));
async function sourceFingerprint(){
 return val("select jsonb_build_object('events',md5(coalesce((select jsonb_agg(to_jsonb(e) order by id) from snote_schedule_private.events e),'[]')::text),'details',md5(coalesce((select jsonb_agg(to_jsonb(d) order by event_id) from snote_google_calendar_private.event_details d),'[]')::text),'datasets',md5(coalesce((select jsonb_agg(to_jsonb(d) order by company_id,owner_id,dataset) from public.zc_datasets d),'[]')::text),'customers',md5(coalesce((select jsonb_agg(to_jsonb(c) order by company_id,owner_id,car_id) from public.zc_customers c),'[]')::text))");
}
async function refresh(actor=OWNER){
 const raw=await list(actor),context={key:'real-sql-overlay:'+actor,companyId:COMPANY,actorId:actor,role:actor===ADMIN?'admin':'dealer',ready:true};
 const store=Store.create({bridge:{schemaVersion:3,context:()=>context,current:()=>true,listMonth:async()=>raw},now:()=>Date.parse(today+'T03:00:00Z')});
 try{const result=await store.refresh({month:today.slice(0,7)});return{raw,result,snapshot:store.snapshot()};}finally{store.destroy();}
}
async function queue(){
 assert.equal(await val('select lease_token is null from snote_google_calendar_private.sync_queue where connection_id=$1',[connection.id]),true);
 await q("update snote_google_calendar_private.sync_queue set pending=true,due_at=clock_timestamp()-interval'1 second' where connection_id=$1",[connection.id]);
}
async function lease(){
 await queue();const job=(await rpc('claim_jobs',{limit:1})).jobs[0];assert(job);
 return{job,call:(action,payload={})=>rpc(action,{connectionId:connection.id,generation:1,leaseToken:job.leaseToken,...payload}),release:()=>rpc('release_job',{connectionId:connection.id,generation:1,leaseToken:job.leaseToken,queueVersion:job.queueVersion})};
}
async function run(){
 await queue();return engine.runGoogleCalendarWorker({repo,config,fetchImpl:async(url,init)=>{
  const u=new URL(url);providerCalls.push({method:init.method,path:u.pathname});
  if(u.pathname.endsWith('/events')&&init.method==='GET')return Response.json({items:[],nextSyncToken:'synthetic-incremental'});
  if(u.pathname.endsWith('/events')&&init.method==='POST'){
   const body=JSON.parse(init.body);assert(!remotes.has(body.id),'replays must not insert an already created event');
   const remote={...body,id:body.id,etag:'"synthetic-'+body.id+'"',updated:'2026-12-13T00:00:00Z'};remotes.set(body.id,remote);return Response.json(remote);
  }
  throw Error('Unexpected synthetic provider operation '+init.method+' '+u.pathname);
 }});
}
async function setCars(count){
 await val("select set_config('snote.recycle_internal','1',false)");
 try{await q("insert into public.zc_datasets(company_id,owner_id,dataset,payload) values($1,$2,'cars',$3) on conflict(company_id,dataset,owner_id) do update set payload=excluded.payload",[COMPANY,OWNER,JSON.stringify(Array.from({length:count},(_,i)=>({id:'overlay-source-'+i,model:'Synthetic model '+i,purchaseAt:today}))) ]);}finally{await val("select set_config('snote.recycle_internal','',false)");}
}
async function test(name,fn){await fn();passed++;console.log('PASS',name);}
async function main(){
 ({db,sessions}=await createSchedulerFixture());
 [google,model,engine,repository]=await Promise.all([import('../functions/_shared/google-calendar-google.mjs'),import('../functions/_shared/google-calendar-model.mjs'),import('../functions/_shared/google-calendar-engine.mjs'),import('../functions/_shared/google-calendar-repository.mjs')]);
 try{
  for(const name of ['20261126105413_accountant_personal_schedule.sql','20261126151240_personal_schedule_period_recurrence.sql','20261208162944_google_calendar_integration.sql'])await db.exec(fs.readFileSync(path.join(ROOT,'supabase/migrations',name),'utf8'));
  await db.exec(`create schema realtime;create table realtime.messages(extension text,topic text,payload jsonb);alter table realtime.messages enable row level security;grant usage on schema realtime to authenticated;grant select on realtime.messages to authenticated;create function realtime.topic() returns text language sql stable as $$select current_setting('test.realtime_topic',true)$$;create function realtime.send(payload jsonb,event text,topic text,private boolean) returns void language plpgsql as $$begin return;end$$;`);
  await db.exec(fs.readFileSync(path.join(ROOT,'supabase/migrations/20261212162049_calendar_private_live_revision.sql'),'utf8'));
  today=await val("select to_char(clock_timestamp() at time zone 'Asia/Seoul','YYYY-MM-DD')");
  const ownerEvent=(await save(OWNER,'Synthetic original owner schedule')).event,peerEvent=(await save(ADMIN,'Synthetic private peer schedule')).event;
  await setCars(1);
  const oldList=await val("select pg_get_functiondef('snote_google_calendar_private.list_v3(uuid,text)'::regprocedure)"),oldListAcl=await val("select proacl::text from pg_proc where oid='snote_google_calendar_private.list_v3(uuid,text)'::regprocedure");
  const originalEvents=(await sourceFingerprint());
  const baseline=await refresh();assert.equal(baseline.snapshot.items.length,1);assert.equal(baseline.result.ok,true);
  connection={id:randomUUID(),companyId:COMPANY,ownerId:OWNER,generation:1,calendarKey:randomUUID()};
  const encryptionKey=google.randomToken(),cipher=await google.encryptJSON({accessToken:'synthetic-access',refreshToken:'synthetic-refresh'},encryptionKey,google.credentialAAD(connection));
  await q("insert into snote_google_calendar_private.connections(id,company_id,owner_id,generation,google_sub,google_email,calendar_key,calendar_id,enabled,status,tokens_cipher,access_expires_at,topics) values($1,$2,$3,1,'synthetic-sub','synthetic@example.invalid',$4,'synthetic-calendar',true,'connected',$5,'2099-01-01',array['car_purchase'])",[connection.id,COMPANY,OWNER,connection.calendarKey,JSON.stringify(cipher)]);
  await q("insert into snote_google_calendar_private.account_calendars(connection_id,google_sub,calendar_key,calendar_id) values($1,'synthetic-sub',$2,'synthetic-calendar')",[connection.id,connection.calendarKey]);
  await q('insert into snote_google_calendar_private.sync_queue(connection_id) values($1)',[connection.id]);
  await q("insert into snote_google_calendar_private.sync_state(connection_id,sync_token,full_resync,next_poll_at) values($1,'synthetic-incremental',false,'2099-01-01')",[connection.id]);
  await q("insert into snote_google_calendar_private.webhook_channels(channel_id,connection_id,generation,token_hash,resource_id,expires_at,active) values($1,$2,1,$3,'synthetic-resource','2099-01-01',true)",[randomUUID(),connection.id,'c'.repeat(64)]);
  config={encryptionKey,clientId:'synthetic.apps.googleusercontent.com',clientSecret:'synthetic-client-secret',publicOrigin:'https://s-note.kr'};
  repo=repository.createCalendarRepository({url:'https://synthetic.supabase.co',publicKey:'synthetic-public-key',serviceKey:'synthetic-service-key',fetchImpl:async(url,init)=>{assert.equal(new URL(url).pathname,'/rest/v1/rpc/snote_google_calendar_worker_v1');const body=JSON.parse(init.body);try{return Response.json(await rpc(body.p_action,body.p_payload));}catch(error){return Response.json({code:error.code,message:error.message},{status:400});}}});
  await test('actual production first worker acknowledgement reproduces blank UI without deleting any original source',async()=>{
   const before=await sourceFingerprint(),result=await run();assert.equal(result.completed,1);assert.equal(result.sent,1);assert.equal(result.failed,0);
   const broken=await refresh();assert.equal(broken.raw.events.length,1);assert.equal(broken.raw.businessOverlays.length,1);assert.deepEqual(broken.raw.businessOverlays[0].event,null);assert.equal(broken.raw.businessOverlays[0].deleted,false);assert.equal(broken.result.error.code,'SCHEDULE_ACK_INVALID');assert.equal(broken.snapshot.items.length,0);
   assert.equal(await val("select count(*)::int from snote_google_calendar_private.event_mappings where calendar_override='null'::jsonb"),1);assert.deepEqual(await sourceFingerprint(),before);
  });
  let realMapping,deletedMapping,personalMapping,nonOverrideMetadata;
  await test('legacy repair retains actual object/deleted overlays and every mapping/source field except absent override representation',async()=>{
   const l=await lease();
   personalMapping=(await l.call('upsert_mapping',{sourceKey:'personal:'+ownerEvent.id,kind:'personal',eventId:ownerEvent.id,googleEventId:'synthetic-personal',status:'synced',expectedVersion:0,calendarOverride:null})).mapping;
   const canonical=await model.googleEventToCanonical({id:'synthetic-real-override',summary:'Synthetic real calendar override',start:{date:today},end:{date:model.addCalendarDays(today,1)},reminders:{useDefault:false,overrides:[]}});
   realMapping=(await l.call('upsert_mapping',{sourceKey:'car_purchase:genuine-override',kind:'business',googleEventId:'synthetic-real-override',status:'synced',expectedVersion:0})).mapping;
   realMapping=(await l.call('import_event',{googleEventId:realMapping.googleEventId,expectedMappingVersion:realMapping.version,canonical,remoteSnapshot:{summary:'Synthetic real calendar override'}})).mapping;
   deletedMapping=(await l.call('upsert_mapping',{sourceKey:'car_purchase:genuine-deletion',kind:'business',googleEventId:'synthetic-real-deletion',status:'synced',expectedVersion:0})).mapping;
   deletedMapping=(await l.call('import_event',{googleEventId:deletedMapping.googleEventId,expectedMappingVersion:deletedMapping.version,deleted:true,canonical:{event:null,extended:{version:1,source:'google'},hash:null,deleted:true},remoteSnapshot:{deleted:true}})).mapping;
   await l.release();
   const before=await sourceFingerprint(),rows=(await q('select to_jsonb(m) as row from snote_google_calendar_private.event_mappings m order by id')).rows.map(x=>x.row);nonOverrideMetadata=rows.map(({calendar_override,...rest})=>rest);
   await db.exec(sql);
   assert.equal(await val("select count(*)::int from snote_google_calendar_private.event_mappings where calendar_override='null'::jsonb"),0);
   const after=(await q('select to_jsonb(m) as row from snote_google_calendar_private.event_mappings m order by id')).rows.map(x=>x.row);assert.deepEqual(after.map(({calendar_override,...rest})=>rest),nonOverrideMetadata);
   for(const id of [realMapping.id,deletedMapping.id])assert.deepEqual(after.find(x=>x.id===id),rows.find(x=>x.id===id));
   assert.deepEqual(await sourceFingerprint(),before);assert.deepEqual(await sourceFingerprint(),originalEvents);
   const restored=await refresh();assert.equal(restored.result.ok,true);assert.equal(restored.snapshot.items.length,1);assert.equal(restored.snapshot.items[0].id,ownerEvent.id);assert.equal(restored.snapshot.businessOverlays.length,2);
  });
  await test('future first worker INSERT and subsequent no-op replay remain valid in the real SQL-to-store flow',async()=>{
   await setCars(2);const before=await sourceFingerprint(),posts=providerCalls.filter(x=>x.method==='POST').length;
   const result=await run();assert.equal(result.completed,1);assert.equal(result.sent,1);assert.equal(result.failed,0);assert.equal(providerCalls.filter(x=>x.method==='POST').length,posts+1);
   assert.equal(await val("select count(*)::int from snote_google_calendar_private.event_mappings where calendar_override='null'::jsonb"),0);
   const output=await refresh();assert.equal(output.result.ok,true);assert.equal(output.snapshot.items[0].id,ownerEvent.id);assert.deepEqual(await sourceFingerprint(),before);
   const maps=await val('select jsonb_agg(to_jsonb(m) order by id) from snote_google_calendar_private.event_mappings m');
   assert.equal((await run()).completed,1);assert.equal(providerCalls.filter(x=>x.method==='POST').length,posts+1);assert.deepEqual(await val('select jsonb_agg(to_jsonb(m) order by id) from snote_google_calendar_private.event_mappings m'),maps);assert.deepEqual(await sourceFingerprint(),before);
  });
  await test('SQL NULL, JSON null and omitted overrides normalize on INSERT/UPDATE without bypassing mapping CAS',async()=>{
   const before=await sourceFingerprint(),l=await lease();
   let m=(await l.call('upsert_mapping',{sourceKey:'car_purchase:future-null-update',kind:'business',googleEventId:'synthetic-future',status:'synced',expectedVersion:0,calendarOverride:null})).mapping;
   assert.equal(await val('select calendar_override is null from snote_google_calendar_private.event_mappings where id=$1',[m.id]),true);
   const first=m.version;m=(await l.call('upsert_mapping',{...m,expectedVersion:first,calendarOverride:null})).mapping;assert.equal(m.version,first+1);
   await assert.rejects(()=>l.call('upsert_mapping',{...m,expectedVersion:first,calendarOverride:null}),e=>e.code==='40001');
   await q("update snote_google_calendar_private.event_mappings set calendar_override='null'::jsonb where id=$1",[m.id]);assert.equal(await val('select calendar_override is null from snote_google_calendar_private.event_mappings where id=$1',[m.id]),true);assert.equal(await val('select version from snote_google_calendar_private.event_mappings where id=$1',[m.id]),m.version);
   await q('update snote_google_calendar_private.event_mappings set calendar_override=null where id=$1',[m.id]);
   const omitted=(await l.call('upsert_mapping',{sourceKey:'car_purchase:omitted-null',kind:'business',googleEventId:'synthetic-omitted',status:'synced',expectedVersion:0})).mapping;assert.equal(omitted.calendarOverride,null);
   await l.release();assert.equal((await refresh()).result.ok,true);assert.deepEqual(await sourceFingerprint(),before);
  });
  await test('genuine malformed object overlays still fail strict validation instead of being silently removed',async()=>{
   const l=await lease(),bad=(await l.call('upsert_mapping',{sourceKey:'car_purchase:malformed-object',kind:'business',googleEventId:'synthetic-malformed',status:'synced',expectedVersion:0,calendarOverride:{deleted:false,event:null}})).mapping;
   const output=await refresh();assert(output.raw.businessOverlays.some(x=>x.sourceKey===bad.sourceKey));assert.equal(output.result.error.code,'SCHEDULE_ACK_INVALID');
   await q('delete from snote_google_calendar_private.event_mappings where id=$1',[bad.id]);await l.release();assert.equal((await refresh()).result.ok,true);
  });
  await test('owner/company isolation and existing RPC permissions remain strict with a closed invoker trigger',async()=>{
   const before=await sourceFingerprint(),peer=await refresh(ADMIN);assert.equal(peer.result.ok,true);assert.deepEqual(peer.snapshot.items.map(x=>x.id),[peerEvent.id]);assert.deepEqual(peer.snapshot.businessOverlays,[]);
   await assert.rejects(()=>list(OWNER,FOREIGN),e=>e.code==='42501');
   for(const role of ['anon','authenticated','service_role'])assert.equal(await val('select has_function_privilege($1,$2,$3)',[role,'snote_google_calendar_private.normalize_calendar_override()','EXECUTE']),false);
   const fn=(await q("select prosecdef,proconfig from pg_proc where oid='snote_google_calendar_private.normalize_calendar_override()'::regprocedure")).rows[0];assert.equal(fn.prosecdef,false);assert(fn.proconfig.includes('search_path=""'));
   const l=await lease();await assert.rejects(()=>l.call('upsert_mapping',{sourceKey:'personal:'+peerEvent.id,kind:'personal',eventId:peerEvent.id,googleEventId:'synthetic-forged',expectedVersion:0,calendarOverride:null}),e=>e.code==='42501');await l.release();
   assert.deepEqual(await sourceFingerprint(),before);
  });
  await test('migration replay is idempotent and exact original list/ACL rollback retains all canonicalized data',async()=>{
   const before=await sourceFingerprint(),maps=await val('select jsonb_agg(to_jsonb(m) order by id) from snote_google_calendar_private.event_mappings m');
   await db.exec(sql);assert.deepEqual(await sourceFingerprint(),before);assert.deepEqual(await val('select jsonb_agg(to_jsonb(m) order by id) from snote_google_calendar_private.event_mappings m'),maps);assert.equal((await refresh()).result.ok,true);
   const rollback="begin;\ndrop trigger if exists snote_google_calendar_normalize_override on snote_google_calendar_private.event_mappings;\ndrop function if exists snote_google_calendar_private.normalize_calendar_override();\n"+oldList.trimEnd()+";\nnotify pgrst,'reload schema';\ncommit;\n";
   const target=path.join(process.env.SNOTE_OVERLAY_NULL_OUT||'/workspace/work/calendar-missing-v2356/data','rollback-overlay-null.sql');fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,rollback);
   await db.exec(rollback);assert.equal(await val("select pg_get_functiondef('snote_google_calendar_private.list_v3(uuid,text)'::regprocedure)"),oldList);assert.equal(await val("select proacl::text from pg_proc where oid='snote_google_calendar_private.list_v3(uuid,text)'::regprocedure"),oldListAcl);assert.deepEqual(await sourceFingerprint(),before);assert.deepEqual(await val('select jsonb_agg(to_jsonb(m) order by id) from snote_google_calendar_private.event_mappings m'),maps);assert.equal((await refresh()).result.ok,true);await db.exec(sql);
  });
  console.log(JSON.stringify({passed,failed:0,syntheticOnly:true,actualProviderCalls:0,hostedReads:0,hostedWrites:0,migration:FILE,migrationSHA256:sha(sql),engineSHA256:sha(fs.readFileSync(path.join(ROOT,'functions/_shared/google-calendar-engine.mjs'))),firstAckProductionPath:true,finalSourceFingerprint:await sourceFingerprint()}));
 }finally{await db.close();}
}
module.exports={main};if(require.main===module)main().catch(error=>{console.error(error);process.exitCode=1;});
