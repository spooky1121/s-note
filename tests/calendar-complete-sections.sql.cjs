'use strict';
// Actual private SQL + production paging helper/store. All identities and data
// are synthetic; no hosted database, Google credentials, or provider is used.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {randomUUID,createHash}=require('node:crypto');
const {createSchedulerFixture,COMPANY,FOREIGN,OWNER,ADMIN,OUTSIDER,ACCOUNTANT}=require('./dealer-schedule.sql.cjs');
const Store=require('../assets/dealer-scheduler-store.js'),Complete=require('../assets/calendar-complete.js');
const ROOT=path.join(__dirname,'..'),FILE='20261213035230_calendar_complete_sections.sql';
const OUT=process.env.SNOTE_COMPLETE_SQL_OUT||'/workspace/work/calendar-complete-v2357/audit';
let db,sessions,today,month,passed=0;const cases=[],timings=[];
const q=(s,a=[])=>db.query(s,a),val=async(s,a=[])=>Object.values((await q(s,a)).rows[0])[0];
const sha=s=>createHash('sha256').update(s).digest('hex');
async function as(actor,fn,{company=COMPANY,role='authenticated',session=sessions.get(actor)}={}){
 await db.exec('reset role');
 await q("select set_config('request.jwt.claim.sub',$1,false)",[actor]);
 await q("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({role,sub:actor,session_id:session})]);
 await db.exec('set role '+role);try{return await fn(company);}finally{await db.exec('reset role');}
}
const legacy=(actor=OWNER)=>as(actor,c=>val('select public.snote_schedule_list_v3($1,$2)',[c,month]));
const status=(actor=OWNER)=>as(actor,c=>val('select public.snote_schedule_live_status_v1($1)',[c]));
async function page(section,offset=0,revision=null,actor=OWNER,settings={}){
 const at=performance.now();
 const result=await as(actor,c=>val('select public.snote_schedule_section_v1($1,$2,$3,$4,$5)',[c,month,section,offset,revision]),settings);
 timings.push({section,offset,items:result.items.length,bytes:Buffer.byteLength(JSON.stringify(result.items)),milliseconds:Math.round(performance.now()-at)});
 assert(result.items.length<=256);assert(Buffer.byteLength(JSON.stringify(result.items))<=524288);
 assert(result.items.every(row=>!Object.keys(row).some(key=>key.startsWith('_section'))),'Private projection references must not enter the wire DTO');
 return result;
}
const context=actor=>({key:'complete-sql:'+actor,companyId:COMPANY,actorId:actor,role:actor===ADMIN?'admin':actor===ACCOUNTANT?'accountant':'dealer',ready:true});
async function read({base,forceOversize=false,actor=OWNER}={}){
 let baseCalls=0,sectionCalls=0,raw;const ctx=context(actor);
 const load=()=>Complete.read({context:ctx,month,model:Store.model,current:()=>true,
  loadBase:async()=>{baseCalls++;const value=base||await legacy(actor);if(forceOversize)throw Object.assign(Error('RESPONSE_TOO_LARGE'),{code:'RESPONSE_TOO_LARGE'});return value;},
  loadSection:(section,offset,revision)=>{sectionCalls++;return page(section,offset,revision,actor);},loadRevision:()=>status(actor)});
 const store=Store.create({bridge:{schemaVersion:3,pagedReads:true,context:()=>ctx,current:()=>true,listMonth:async()=>{raw=await load();return raw;}},now:()=>Date.parse(today+'T03:00:00Z')});
 try{const result=await store.refresh({month});return{raw,result,snapshot:store.snapshot(),baseCalls,sectionCalls};}finally{store.destroy();}
}
const sourceHash=()=>val("select jsonb_build_object('events',md5(coalesce((select jsonb_agg(to_jsonb(e) order by id) from snote_schedule_private.events e),'[]')::text),'details',md5(coalesce((select jsonb_agg(to_jsonb(d) order by event_id) from snote_google_calendar_private.event_details d),'[]')::text),'datasets',md5(coalesce((select jsonb_agg(to_jsonb(d) order by company_id,owner_id,dataset) from public.zc_datasets d),'[]')::text))");
async function test(name,fn){await fn();passed++;cases.push(name);console.log('PASS '+name);}
const event=(extra={})=>({id:randomUUID(),title:'Synthetic calendar event',notes:'',eventDate:today,endDate:today,time:null,completed:false,recurrence:'none',...extra});
const save=(e,revision=0,actor=OWNER)=>as(actor,c=>val('select public.snote_schedule_save_v3($1,$2,$3)',[c,JSON.stringify(e),revision]));
const arrayName={calendar:'events',today:'todayEvents',upcoming:'upcomingEvents',overdue:'overdueEvents',businessOverlays:'businessOverlays'};
const ordered=rows=>[...rows].sort((a,b)=>(a.occurrenceId||a.sourceKey).localeCompare(b.occurrenceId||b.sourceKey));
async function fullSection(section,revision){let offset=0,items=[];while(true){const next=await page(section,offset,revision);items.push(...next.items);if(!next.hasMore){assert.equal(items.length,next.total);return items;}assert(next.nextOffset>offset);offset=next.nextOffset;}}
async function clear(){await db.exec('reset role');await db.exec('delete from snote_google_calendar_private.connections;delete from snote_schedule_private.events;');}

async function main(){({db,sessions}=await createSchedulerFixture());try{
 for(const f of ['20261126105413_accountant_personal_schedule.sql','20261126151240_personal_schedule_period_recurrence.sql','20261208162944_google_calendar_integration.sql'])await db.exec(fs.readFileSync(path.join(ROOT,'supabase/migrations',f),'utf8'));
 await db.exec(`create schema realtime;create table realtime.messages(extension text,topic text,payload jsonb);alter table realtime.messages enable row level security;grant usage on schema realtime to authenticated;grant select on realtime.messages to authenticated;create function realtime.topic() returns text language sql stable as $$select current_setting('test.realtime_topic',true)$$;create function realtime.send(payload jsonb,event text,topic text,private boolean) returns void language plpgsql as $$begin return;end$$;`);
 for(const f of ['20261212162049_calendar_private_live_revision.sql','20261213024642_calendar_overlay_null_normalization.sql'])await db.exec(fs.readFileSync(path.join(ROOT,'supabase/migrations',f),'utf8'));
 today=await val("select to_char(clock_timestamp() at time zone 'Asia/Seoul','YYYY-MM-DD')");month=today.slice(0,7);
 const oldDefinitions=await val("select jsonb_object_agg(oid::text,jsonb_build_object('body',prosrc,'acl',proacl::text)) from pg_proc where oid in('snote_schedule_private.actor(uuid)'::regprocedure,'snote_google_calendar_private.worker_api(text,jsonb)'::regprocedure,'snote_google_calendar_private.list_v3(uuid,text)'::regprocedure,'public.snote_schedule_list_v3(uuid,text)'::regprocedure,'public.snote_schedule_list_v2(uuid,text)'::regprocedure)");
 const sql=fs.readFileSync(path.join(ROOT,'supabase/migrations',FILE),'utf8');await db.exec(sql);
 await test('new scoped section API preserves legacy definitions, closed tables and live session authority',async()=>{
  const after=await val("select jsonb_object_agg(oid::text,jsonb_build_object('body',prosrc,'acl',proacl::text)) from pg_proc where oid in('snote_schedule_private.actor(uuid)'::regprocedure,'snote_google_calendar_private.worker_api(text,jsonb)'::regprocedure,'snote_google_calendar_private.list_v3(uuid,text)'::regprocedure,'public.snote_schedule_list_v3(uuid,text)'::regprocedure,'public.snote_schedule_list_v2(uuid,text)'::regprocedure)");assert.deepEqual(after,oldDefinitions);
  for(const role of ['anon','service_role'])await assert.rejects(()=>page('calendar',0,null,OWNER,{role}),e=>e.code==='42501');
  await assert.rejects(()=>page('calendar',0,null,OWNER,{company:FOREIGN}),e=>e.code==='42501');
  await assert.rejects(()=>page('calendar',0,null,OWNER,{session:sessions.get(ADMIN)}),e=>e.code==='42501');
  for(const f of ['section_projection(uuid,text)','section_hydrate(uuid,uuid,jsonb)','section_ref(snote_schedule_private.events,date,date)'])for(const role of ['anon','authenticated','service_role'])assert.equal(await val("select has_function_privilege($1,$2,'EXECUTE')",[role,'snote_google_calendar_private.'+f]),false);
  assert.equal(await val("select prosecdef from pg_proc where oid='public.snote_schedule_section_v1(uuid,text,text,integer,text)'::regprocedure"),false);
 });
 await test('ordinary native calendar remains a single legacy read with identical period and recurrence rows',async()=>{
  const back=Store.model.businessDate(Date.parse(today+'T00:00:00Z')-7*86400000);
  for(const recurrence of ['none','daily','weekly','monthly','yearly'])await save(event({eventDate:back,endDate:back,recurrence}));
  await save(event({eventDate:back,endDate:today,time:'10:00',completed:true}));
  const before=await sourceHash(),raw=await legacy(),got=await read({base:raw});assert.equal(got.result.ok,true);assert.equal(got.baseCalls,1);assert.equal(got.sectionCalls,0);assert.equal(got.raw,raw);
  const revision=raw.liveRevision;for(const section of ['calendar','today','upcoming','overdue'])assert.deepEqual(ordered(await fullSection(section,revision)),ordered(raw[arrayName[section]]));
  assert.deepEqual(await sourceHash(),before);
 });
 await clear();
 await test('all 501 month events and 51 today events traverse SQL pages through production helper and strict store',async()=>{
  const other=today.slice(0,8)+(today.endsWith('01')?'02':'01');
  await q("insert into snote_schedule_private.events(id,company_id,owner_id,title,notes,event_date,end_date,completed,revision) select gen_random_uuid(),$1,$2,'Synthetic bulk event','',case when n<=51 then $3::date else $4::date end,case when n<=51 then $3::date else $4::date end,n>51,1 from generate_series(1,501) n",[COMPANY,OWNER,today,other]);
  await save(event({title:'Synthetic hidden peer'}),0,ADMIN);
  const original=(await q('select id from snote_schedule_private.events where company_id=$1 and owner_id=$2 order by id',[COMPANY,OWNER])).rows.map(x=>x.id),before=await sourceHash(),start=performance.now();
  const raw=await legacy();assert.equal(raw.events.length,500);assert.equal(raw.todayEvents.length,50);assert.equal(raw.counts.calendar,501);assert.equal(raw.counts.today,51);
  const firstTiming=timings.length,got=await read({base:raw});assert.equal(got.result.ok,true,JSON.stringify(got.result));assert.equal(got.raw.schemaVersion,4);assert.equal(got.raw.complete,true);assert.equal(got.snapshot.items.length,501);assert.equal(got.snapshot.agenda.today.length,51);assert.deepEqual(got.snapshot.items.map(x=>x.id).sort(),original);assert.deepEqual(got.raw.truncated,{calendar:false,today:false,upcoming:false,overdue:false});
  assert.equal(got.raw.dayCounts[today],51);assert.equal(got.raw.dayCounts[other],450);assert.equal(got.sectionCalls,3);assert.deepEqual(await sourceHash(),before);
  const rows=timings.slice(firstTiming);assert.deepEqual(rows.filter(x=>x.section==='calendar').map(x=>x.items),[256,245]);assert.equal(rows.find(x=>x.section==='today').items,51);
  console.log(JSON.stringify({case:'complete501and51',milliseconds:Math.round(performance.now()-start),legacy:1,pages:rows}));
 });
 await clear();
 await test('all 51 upcoming and overdue records load beyond the old side-card cap without changing source rows',async()=>{
  await q("insert into snote_schedule_private.events(id,company_id,owner_id,title,notes,event_date,end_date,completed,revision) select gen_random_uuid(),$1,$2,'Synthetic side event','',$3::date+case when n<=51 then 1 else -1 end,$3::date+case when n<=51 then 1 else -1 end,false,1 from generate_series(1,102) n",[COMPANY,OWNER,today]);
  const before=await sourceHash(),got=await read();assert.equal(got.result.ok,true);assert.equal(got.snapshot.agenda.upcoming.length,51);assert.equal(got.snapshot.agenda.overdue.length,51);assert.equal(new Set([...got.snapshot.agenda.upcoming,...got.snapshot.agenda.overdue].map(x=>x.id)).size,102);assert.deepEqual(await sourceHash(),before);
 });
 await test('snapshot changes and malformed cursors fail closed before a mixed collection can be published',async()=>{
  const revision=(await status()).revision;await save(event({title:'Synthetic revision change'}));await assert.rejects(()=>page('calendar',0,revision),e=>e.code==='40001'&&e.message==='SCHEDULE_SNAPSHOT_CHANGED');
  for(const args of [['invalid',0,null],['calendar',-1,null],['calendar',999999,null],['calendar',0,'01']])await assert.rejects(()=>page(...args),e=>e.code==='22023');
  const definition=await val("select pg_get_functiondef('snote_google_calendar_private.section_projection(uuid,text)'::regprocedure)");
  assert(definition.includes('return base||'));
  await db.exec(definition.replace('return base||',"perform snote_schedule_private.live_touch(p_company,a);return base||"));
  try{await assert.rejects(()=>page('calendar'),e=>e.code==='40001'&&e.message==='SCHEDULE_SNAPSHOT_CHANGED');}finally{await db.exec(definition);}
 });
 await clear();
 await test('moved and cancelled native occurrences keep exact legacy payloads and stable occurrence identities',async()=>{
  const back=Store.model.businessDate(Date.parse(today+'T00:00:00Z')-3*86400000),master=(await save(event({eventDate:back,endDate:back,recurrence:'daily'}))).event;
  const initial=await legacy(),row=initial.events.find(x=>x.id===master.id&&x.occurrenceStartDate===today);assert(row);
  const next=Store.model.businessDate(Date.parse(today+'T00:00:00Z')+86400000),payload={...Object.fromEntries(['id','title','notes','eventDate','endDate','time','completed','recurrence'].map(key=>[key,master[key]])),eventDate:next,endDate:next,recurrence:'none',extended:{version:1,location:'Synthetic moved place'}};
  const changed=await as(OWNER,c=>val('select public.snote_schedule_exception_v3($1,$2,$3,$4,$5,false)',[c,master.id,row.occurrenceId,JSON.stringify(payload),master.revision]));
  const second=initial.events.find(x=>x.id===master.id&&x.occurrenceStartDate===next);assert(second);
  await as(OWNER,c=>val('select public.snote_schedule_exception_v3($1,$2,$3,null,$4,true)',[c,master.id,second.occurrenceId,changed.event.revision]));
  const before=await sourceHash(),raw=await legacy(),items=await fullSection('calendar',raw.liveRevision);assert.deepEqual(ordered(items),ordered(raw.events));assert.equal(items.filter(x=>x.occurrenceId===row.occurrenceId).length,1);assert.equal(items.find(x=>x.occurrenceId===row.occurrenceId).occurrenceStartDate,next);assert(!items.some(x=>x.occurrenceId===second.occurrenceId));assert.deepEqual(await sourceHash(),before);
 });
 await clear();
 let connection,key;
 await test('Google cached occurrences and real business overlays retain exact payloads while synchronization is disabled',async()=>{
  connection=randomUUID();key=randomUUID();const id=randomUUID();
  await q("insert into snote_google_calendar_private.connections(id,company_id,owner_id,generation,google_sub,calendar_key,calendar_id,enabled,status) values($1,$2,$3,1,'synthetic-sub',$4,'synthetic-calendar',false,'disconnected')",[connection,COMPANY,OWNER,key]);
  await q("insert into snote_google_calendar_private.account_calendars(connection_id,google_sub,calendar_key,calendar_id) values($1,'synthetic-sub',$2,'synthetic-calendar')",[connection,key]);
  await q("insert into snote_schedule_private.events(id,company_id,owner_id,title,notes,event_date,end_date,revision) values($1,$2,$3,'Synthetic external master','',$4,$4,1)",[id,COMPANY,OWNER,today]);
  await q("insert into snote_google_calendar_private.event_details(event_id,company_id,owner_id,details,external_recurrence,origin) values($1,$2,$3,$4,true,'google')",[id,COMPANY,OWNER,JSON.stringify({...Store.model.defaultExtended(),source:'google',externalRecurrence:true,recurrenceRules:['RRULE:FREQ=DAILY']})]);
  const full=await val('select snote_google_calendar_private.event_value(e) from snote_schedule_private.events e where id=$1',[id]);
  for(let n=0;n<3;n++){const googleId='synthetic-instance-'+n,date=Store.model.businessDate(Date.parse(today+'T00:00:00Z')+n*86400000),payload={...full,seriesId:id,occurrenceId:'google:'+googleId,occurrenceStartDate:date,occurrenceEndDate:date,extended:{...full.extended,source:'google',externalRecurrence:true,googleEventId:googleId}};await q("insert into snote_google_calendar_private.instance_cache(connection_id,calendar_key,event_id,google_event_id,payload,actual_start,actual_end,seen_load) values($1,$2,$3,$4,$5,$6,$6,$7)",[connection,key,id,googleId,JSON.stringify(payload),date,randomUUID()]);}
  const override={deleted:false,event:{id:'synthetic-business-original',title:'Synthetic business override',notes:'',eventDate:today,endDate:today,time:null,completed:false,recurrence:'none',extended:{...Store.model.defaultExtended(),source:'business',calendarOnly:true}}};
  await q("insert into snote_google_calendar_private.event_mappings(connection_id,calendar_key,generation,source_key,kind,google_event_id,calendar_override) values($1,$2,1,'car_purchase:synthetic-business','business','synthetic-business',$3),($1,$2,1,'car_sale:synthetic-deleted','business','synthetic-deleted','{\"deleted\":true}')",[connection,key,JSON.stringify(override)]);
  const before=await sourceHash(),raw=await legacy();for(const section of ['calendar','today','upcoming','overdue','businessOverlays'])assert.deepEqual(ordered(await fullSection(section,raw.liveRevision)),ordered(raw[arrayName[section]]));
  const got=await read({base:raw});assert.equal(got.result.ok,true);assert.equal(got.snapshot.items.length,3);assert.equal(got.snapshot.businessOverlays.length,2);assert.deepEqual(await sourceHash(),before);
 });
 await clear();
 await test('a real oversized 1001-overlay base falls back to byte-bounded pages and retains every strict valid overlay',async()=>{
  connection=randomUUID();key=randomUUID();await q("insert into snote_google_calendar_private.connections(id,company_id,owner_id,generation,google_sub,calendar_key,calendar_id,enabled,status) values($1,$2,$3,1,'synthetic-bulk',$4,'synthetic-bulk-calendar',false,'disconnected')",[connection,COMPANY,OWNER,key]);
  await q("insert into snote_google_calendar_private.account_calendars(connection_id,google_sub,calendar_key,calendar_id) values($1,'synthetic-bulk',$2,'synthetic-bulk-calendar')",[connection,key]);
  const template={title:'Synthetic complete overlay',notes:'',eventDate:today,endDate:today,time:null,completed:false,recurrence:'none',extended:{...Store.model.defaultExtended(),source:'business',calendarOnly:true,notes:'x'.repeat(9000)}};
  await q("insert into snote_google_calendar_private.event_mappings(connection_id,calendar_key,generation,source_key,kind,google_event_id,calendar_override) select $1,$2,1,'car_purchase:bulk-'||n,'business','synthetic-bulk-'||n,jsonb_build_object('deleted',false,'event',$3::jsonb||jsonb_build_object('id','synthetic-business-'||n)) from generate_series(1,1001) n",[connection,key,JSON.stringify(template)]);
  const before=await sourceHash(),raw=await legacy(),bytes=Buffer.byteLength(JSON.stringify(raw));assert(bytes>8388608);
  const got=await read({base:raw,forceOversize:true});assert.equal(got.result.ok,true,JSON.stringify(got.result));assert.equal(got.raw.schemaVersion,4);assert.equal(got.snapshot.businessOverlays.length,1001);assert.equal(new Set(got.snapshot.businessOverlays.map(x=>x.sourceKey)).size,1001);assert(got.sectionCalls>5);assert.deepEqual(await sourceHash(),before);console.log(JSON.stringify({case:'complete1001overlays',baseBytes:bytes,pages:got.sectionCalls}));
 });
 await test('prepared rollback removes only new readers and leaves all sources, old APIs and null normalization intact',async()=>{
  const before=await sourceHash(),maps=await val('select md5(jsonb_agg(to_jsonb(m) order by id)::text) from snote_google_calendar_private.event_mappings m');
  await db.exec(fs.readFileSync(path.join(ROOT,'docs/sql/calendar-complete-sections-rollback.sql'),'utf8'));
  assert.equal(await val("select to_regprocedure('public.snote_schedule_section_v1(uuid,text,text,integer,text)') is null"),true);
  assert.equal(await val("select to_regprocedure('snote_google_calendar_private.normalize_calendar_override()') is not null"),true);
  assert.deepEqual(await sourceHash(),before);assert.equal(await val('select md5(jsonb_agg(to_jsonb(m) order by id)::text) from snote_google_calendar_private.event_mappings m'),maps);
  const after=await val("select jsonb_object_agg(oid::text,jsonb_build_object('body',prosrc,'acl',proacl::text)) from pg_proc where oid in('snote_schedule_private.actor(uuid)'::regprocedure,'snote_google_calendar_private.worker_api(text,jsonb)'::regprocedure,'snote_google_calendar_private.list_v3(uuid,text)'::regprocedure,'public.snote_schedule_list_v3(uuid,text)'::regprocedure,'public.snote_schedule_list_v2(uuid,text)'::regprocedure)");assert.deepEqual(after,oldDefinitions);
 });
 const receipt={passed,failed:0,cases,syntheticOnly:true,hostedReads:0,hostedWrites:0,migration:FILE,migrationSHA256:sha(sql),pageLimit:256,pageItemBytes:524288,timings};fs.mkdirSync(OUT,{recursive:true});fs.writeFileSync(path.join(OUT,'sql-verification-receipt.json'),JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify({passed,failed:0,migrationSHA256:sha(sql)}));
 }finally{await db?.close();}}
main().catch(e=>{console.error(e);process.exitCode=1;});
