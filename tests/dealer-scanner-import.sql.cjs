'use strict';
// Isolated PostgreSQL and synthetic scanner metadata only. No hosted data,
// provider calls, image bytes or physical devices are read or written.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{randomUUID,createHash}=require('node:crypto');
const Transfer=require('./scanner-document-transfer.sql.cjs');
const {COMPANY,FOREIGN,OWNER,ADMIN,ACCOUNTANT,profile,ready}=Transfer;
const {OP,OUTSIDER,INACTIVE}=require('./dealer-schedule.sql.cjs');
const FILE='20261130090826_dealer_scanner_document_import.sql',SQL=fs.readFileSync(path.join(__dirname,'../supabase/migrations',FILE),'utf8');
const labels={registration:'자동차 등록증','performance-1':'자동차 성능지 1장','performance-2':'자동차 성능지 2장',unclassified:'미분류'};
const groups={registration:'registration','performance-1':'inspection1','performance-2':'inspection2'};
const denied=(fn,codes=['42501'])=>assert.rejects(fn,error=>codes.includes(error.code));
async function createImportFixture(){
 const f=await Transfer.createTransferFixture();
 const snapshot=()=>f.value("select jsonb_build_object('functions',(select jsonb_object_agg(n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')',jsonb_build_object('definition',pg_get_functiondef(p.oid),'acl',p.proacl,'owner',p.proowner))from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','snote_private','snote_scanner_private','snote_office_private','snote_operator_private') and not(n.nspname='snote_scanner_private' and p.proname='transfer_item') and p.proname not in('snote_scanner_vehicle_context','snote_scanner_vehicle_import_v1')),'schemas',(select jsonb_object_agg(nspname,nspacl::text)from pg_namespace where nspname in('snote_scanner_private','snote_office_private')),'storagePolicies',(select jsonb_agg(to_jsonb(p)order by policyname)from pg_policies p where schemaname='storage'),'buckets',(select jsonb_agg(to_jsonb(b)order by id)from storage.buckets b))");
 const before=await snapshot();const transferItemBefore=await f.value("select jsonb_build_object('source',prosrc,'acl',proacl::text,'security_definer',prosecdef,'settings',proconfig,'arguments',pg_get_function_identity_arguments(oid))from pg_proc where oid='snote_scanner_private.transfer_item(snote_scanner_private.scans)'::regprocedure");await f.db.exec(SQL);
 const importContext=(actor=OWNER,company=COMPANY,opts={})=>f.as(opts.role||'authenticated',actor,opts.session===undefined?f.sessions.get(actor):opts.session,()=>f.value('select public.snote_scanner_vehicle_context($1)',[company]),opts.claims);
 const importAction=(action,payload={},actor=OWNER,company=COMPANY,opts={})=>f.as(opts.role||'service_role',null,null,()=>f.value('select public.snote_scanner_vehicle_import_v1($1,$2,$3,$4,$5)',[actor,opts.session===undefined?f.sessions.get(actor):opts.session,company,action,JSON.stringify(payload)]),opts.claims);
 const importedScan=async(type='registration',plate='123가4567',patch={})=>{
  if(type!=='performance-2')return f.saved(type,plate,patch);
  const p=profile(patch),receipt=await f.link('prepare',{draftId:p.requestId,sha256:p.sha256,mimeType:p.mimeType,size:p.size,width:p.width,height:p.height,documentType:type,plate,filename:p.filename});
  const o=await f.act('prepare',p);await f.db.query("insert into storage.objects(bucket_id,name,metadata) values('snote-scanner-inbox',$1,$2)",[o.path,JSON.stringify({mimetype:p.mimeType,size:p.size})]);await f.act('verify',{requestId:p.requestId});const result=await f.act('publish',{requestId:p.requestId});
  await f.analysis('save',{id:o.id,revision:1,sha256:p.sha256,analysis:{documentType:type,label:labels[type],rotation:0,orientation:'landscape',needsReview:false}});
  return {p,o,result,documentType:type,plate,receipt};
 };
 const importList=(carId='target',plate='123가4567',...args)=>importAction('list',{carId,plate},...args);
 const importPrepare=(row,patch={},...args)=>importAction('prepare',{requestId:randomUUID(),carId:'target',plate:row.plate,id:row.o.id,revision:1,documentType:row.documentType,group:groups[row.documentType],...patch},...args);
 return {...f,importContext,importAction,importedScan,importList,importPrepare,importBefore:before,importSnapshot:snapshot,transferItemBefore};
}
async function main(){const f=await createImportFixture(),{db,value,cars,copy,importContext,importAction,importedScan,importList,importPrepare}=f,checks=[];let registration,front,back,plan;
 const test=async(name,fn)=>{try{await fn();checks.push({name,passed:true});console.log('PASS '+name);}catch(error){checks.push({name,passed:false,code:error.code,message:error.message});console.error('FAIL '+name,{code:error.code,message:error.message,where:error.where,stack:error.stack});}};
 try{
 await test('new import objects and one office evidence branch preserve all other function ACLs/bodies, scanner permissions and Storage policies',async()=>{
  assert.deepEqual(await f.importSnapshot(),f.importBefore);
  const changed=await value("select jsonb_build_object('source',prosrc,'acl',proacl::text,'security_definer',prosecdef,'settings',proconfig,'arguments',pg_get_function_identity_arguments(oid))from pg_proc where oid='snote_scanner_private.transfer_item(snote_scanner_private.scans)'::regprocedure");
  assert.deepEqual({...changed,source:null},{...f.transferItemBefore,source:null});const begin=changed.source.indexOf('   ) or exists(\n    select 1 from snote_scanner_vehicle_private.imports i'),end=changed.source.indexOf('   ) into linked;',begin);assert(begin>=0&&end>begin);assert.equal(changed.source.slice(0,begin)+changed.source.slice(end),f.transferItemBefore.source);assert.equal(await value("select relrowsecurity from pg_class where oid='snote_scanner_vehicle_private.imports'::regclass"),true);
  for(const role of['anon','authenticated','service_role'])for(const perm of['SELECT','INSERT','UPDATE','DELETE'])assert.equal(await value('select has_table_privilege($1,$2,$3)',[role,'snote_scanner_vehicle_private.imports',perm]),false);
  assert.equal(await value("select has_schema_privilege('authenticated','snote_scanner_private','USAGE')"),false);
  for(const name of['snote_scanner_vehicle_context(uuid)','snote_scanner_vehicle_import_v1(uuid,uuid,uuid,text,jsonb)'])assert.equal(await value('select prosecdef from pg_proc where oid=$1::regprocedure',['public.'+name]),false);
  assert.equal(await value("select public from storage.buckets where id='snote-scanner-inbox'"),false);
 });
 await test('authenticated context is exact-session dealer only and reveals no scanner records or paths',async()=>{
  const context=await importContext();assert.deepEqual(context,{ok:true,companyId:COMPANY,actorId:OWNER,sessionId:f.sessions.get(OWNER)});
  for(const role of['anon','service_role'])await denied(()=>importContext(OWNER,COMPANY,{role}));
  for(const actor of[ADMIN,ACCOUNTANT,OP,OUTSIDER,INACTIVE])await denied(()=>importContext(actor));
  await denied(()=>importContext(OWNER,FOREIGN));await denied(()=>importContext(OWNER,COMPANY,{session:randomUUID()}));await denied(()=>importContext(OWNER,COMPANY,{claims:{role:'authenticated',is_anonymous:true}}));
 });
 await test('service action rechecks dealer authority and does not grant old inbox/list/read or office access',async()=>{
  for(const role of['anon','authenticated'])await denied(()=>importAction('cleanup_claim',{},OWNER,COMPANY,{role}));
  for(const actor of[ADMIN,ACCOUNTANT,OP,OUTSIDER,INACTIVE])await denied(()=>importAction('cleanup_claim',{},actor));
  await denied(()=>importAction('cleanup_claim',{},OWNER,FOREIGN));await denied(()=>importAction('cleanup_claim',{},OWNER,COMPANY,{session:randomUUID()}));await denied(()=>importAction('cleanup_claim',{},OWNER,COMPANY,{claims:{role:'authenticated'}}));
  await denied(()=>f.act('list',{cursor:null},OWNER));await denied(()=>f.analysis('list',{ids:[]},OWNER));assert.deepEqual((await importAction('cleanup_claim')).files,[]);
 });
 await test('only a full-UUID own canonical vehicle with a unique company plate and car ID can scope a candidate lookup',async()=>{
  await cars([{id:'peer',plate:'12가3456'}],ADMIN);await denied(()=>importList('peer','12가3456'),['40001']);
  await cars([{id:'target',plate:'１２３ 가-４５６７'}]);await cars([{id:'other',plate:'123가4567'}],ADMIN);await denied(()=>importList(),['40001']);
  await cars([{id:'target',plate:'88나9999'}],ADMIN);await denied(()=>importList(),['40001']);await cars([],ADMIN);
  assert.equal((await importList()).ownerId,OWNER);await denied(()=>importList('target','12가3456'),['40001']);
  for(const payload of[{carId:'target',plate:'123 가4567'},{carId:'../x',plate:'123가4567',ownerId:ADMIN},{carId:'',plate:'123가4567'}])await denied(()=>importAction('list',payload),['22023']);
  for(const carId of['.','..']){await cars([{id:carId,plate:'123가4567'}]);await denied(()=>importList(carId),['22023']);}
  await cars([{id:'target',plate:'123가4567'}]);
 });
 await test('three confirmed same-plate source types produce only bounded candidate metadata and list performs no writes',async()=>{
  await cars([]);registration=await importedScan();front=await importedScan('performance-1');back=await importedScan('performance-2');assert.equal(back.receipt.reason,'not-found');
  await cars([{id:'target',plate:'１２３ 가-４５６７'}]);const before=await value("select jsonb_build_object('imports',(select count(*)from snote_scanner_vehicle_private.imports),'media',(select count(*)from public.zc_media),'objects',(select count(*)from storage.objects))");
  const result=await importList();assert.deepEqual(Object.keys(result).sort(),['ok','companyId','ownerId','carId','plate','candidates','existingGroups','truncated'].sort());assert.equal(result.ownerId,OWNER);assert.deepEqual(result.existingGroups,[]);assert.equal(result.truncated,false);assert.deepEqual(result.candidates.map(row=>row.group),['registration','inspection1','inspection2']);
  for(const row of result.candidates){assert.deepEqual(Object.keys(row).sort(),['id','revision','documentType','group','plate','filename','mimeType','size','createdAt'].sort());assert.equal(row.plate,'123가4567');assert.equal(row.mimeType,'image/png');assert.match(row.filename,/^(자동차등록증|성능기록부 [12]장)123가4567\(스캔\d{4}-\d{2}-\d{2}\)\.png$/);}
  for(const word of['path','sha256','proof','uploader','dealer','rawText'])assert(!JSON.stringify(result.candidates).includes(word));
  assert.deepEqual(await value("select jsonb_build_object('imports',(select count(*)from snote_scanner_vehicle_private.imports),'media',(select count(*)from public.zc_media),'objects',(select count(*)from storage.objects))"),before);
 });
 await test('explicit prepare binds displayed scan/type/group, actor/session and exact target without publishing media',async()=>{
  const requestId=randomUUID();plan=await importPrepare(registration,{requestId});assert.equal(plan.status,'prepared');assert.equal(plan.reason,null);assert.equal(plan.ownerId,OWNER);assert.equal(plan.plan.ownerId,OWNER);assert.equal(plan.plan.uploaderId,OWNER);assert.equal(plan.plan.group,'registration');assert.equal(plan.source.id,registration.o.id);assert.equal(plan.source.sha256,registration.p.sha256);assert.match(plan.source.path,/\/inbox\//);assert.match(plan.plan.path,new RegExp('^'+COMPANY+'/'+OWNER+'/target/[a-f0-9-]+\\.png$'));
  assert.deepEqual(Object.keys(plan).sort(),['ok','companyId','ownerId','carId','plate','requestId','id','revision','documentType','group','status','reason','duplicate','plan','source'].sort());assert.deepEqual(Object.keys(plan.source).sort(),['id','revision','path','sha256','mimeType','size','width','height','createdAt'].sort());assert.equal(await value('select count(*)::int from public.zc_media'),0);
  assert.equal(await value('select source_uploader_id from snote_scanner_vehicle_private.imports where id=$1',[requestId]),ACCOUNTANT);
  const again=await importPrepare(registration,{requestId});assert.equal(again.duplicate,true);assert.deepEqual(again.plan,plan.plan);
  for(const patch of[{id:randomUUID()},{revision:2},{carId:'peer'},{plate:'12가3456'},{documentType:'performance-1',group:'inspection1'}])await denied(()=>importPrepare(registration,{requestId:randomUUID(),...patch}),['40001']);
  for(const patch of[{group:'inspection1'},{documentType:'unclassified'},{revision:2147483648},{path:'forged'}])await denied(()=>importPrepare(registration,patch),['22023']);
  await denied(()=>importPrepare(registration,{requestId,carId:'peer'}),['40001']);
  const session=randomUUID();await db.query('insert into auth.sessions(id,user_id)values($1,$2)',[session,OWNER]);await denied(()=>importAction('status',{requestId},OWNER,COMPANY,{session}));
 });
 await test('source revalidation and private copy verification precede one atomic dealer-owned attachment and exact ACK recovery',async()=>{
  const before=await importAction('source',{requestId:plan.requestId});assert.deepEqual(before.source,plan.source);assert.equal(before.status,'prepared');
  await denied(()=>importAction('finish',{requestId:plan.requestId}),['40001']);await copy(plan.plan,{mimetype:'image/jpeg'});await denied(()=>importAction('finish',{requestId:plan.requestId}),['40001']);await copy(plan.plan,{size:69});await denied(()=>importAction('finish',{requestId:plan.requestId}),['40001']);await copy(plan.plan);
  const linked=await importAction('finish',{requestId:plan.requestId});assert.equal(linked.status,'linked');assert.equal(linked.duplicate,false);assert.equal((await importAction('finish',{requestId:plan.requestId})).duplicate,true);assert.equal((await importAction('status',{requestId:plan.requestId})).status,'linked');
  const media=(await db.query('select * from public.zc_media where id=$1',[plan.plan.mediaId])).rows[0];assert.equal(media.owner_id,OWNER);assert.equal(media.car_id,'target');assert.equal(media.meta.scannerSourceUploaderId,ACCOUNTANT);assert.equal(media.meta.scannerSourceId,registration.o.id);assert.equal(media.meta.scannerImportId,plan.requestId);assert.equal(media.original_name,plan.plan.filename);
  assert.equal(await value('select count(*)::int from public.zc_media'),1);assert.equal((await f.act('read',{id:registration.o.id,revision:1})).item.filename,registration.p.filename);
 });
 await test('office transmission ticks require the exact live dealer import, current analysis and every media audit field',async()=>{
  const office=async row=>(await f.transfer('list',{items:[{id:row.o.id,revision:1}]})).items[0];
  assert.equal((await office(registration)).status,'linked');const other=await importedScan();assert.equal((await office(other)).status,'existing');
  const media=(await db.query('select meta from public.zc_media where id=$1',[plan.plan.mediaId])).rows[0];
  for(const key of['scannerImportId','scannerSourceId','scannerSourceSha256','scannerDocumentType','scannerSourceUploaderId']){
   await db.query('update public.zc_media set meta=meta-$1 where id=$2',[key,plan.plan.mediaId]);assert.equal((await office(registration)).status,'existing');await db.query('update public.zc_media set meta=$1 where id=$2',[JSON.stringify(media.meta),plan.plan.mediaId]);
  }
  await f.analysis('save',{id:registration.o.id,revision:1,sha256:registration.p.sha256,analysis:{documentType:'registration',label:labels.registration,rotation:180,orientation:'landscape',needsReview:false,plate:registration.plate,plateNeedsReview:false,plateStatus:'ready'}});assert.equal((await office(registration)).status,'existing');
  await f.analysis('save',{id:registration.o.id,revision:1,sha256:registration.p.sha256,analysis:{documentType:'registration',label:labels.registration,rotation:0,orientation:'landscape',needsReview:false,plate:registration.plate,plateNeedsReview:false,plateStatus:'ready'}});assert.equal((await office(registration)).status,'linked');
  await cars([{id:'different-target',plate:'123가4567'}]);assert.equal((await office(registration)).status,'ready');await cars([{id:'target',plate:'123가4567'}]);assert.equal((await office(registration)).status,'linked');
 });
 await test('existing slots disappear from candidates and races skip without overwriting any original attachment',async()=>{
  const listed=await importList();assert.deepEqual(listed.existingGroups,['registration']);assert(!listed.candidates.some(row=>row.group==='registration'));
  const untouched=await value('select jsonb_agg(to_jsonb(m)order by id)from public.zc_media m'),skipped=await importPrepare(registration);assert.equal(skipped.status,'skipped');assert.equal(skipped.reason,'existing-document');assert.equal(skipped.plan,null);assert.deepEqual(await value('select jsonb_agg(to_jsonb(m)order by id)from public.zc_media m'),untouched);
  const one=await importPrepare(front),two=await importPrepare(front);await copy(one.plan);await copy(two.plan);assert.equal((await importAction('finish',{requestId:one.requestId})).status,'linked');const loser=await importAction('finish',{requestId:two.requestId});assert.equal(loser.status,'skipped');assert.equal(loser.reason,'existing-document');assert.equal(await value("select count(*)::int from public.zc_media where car_id='target' and group_name='inspection1'"),1);assert.equal((await f.transfer('list',{items:[{id:front.o.id,revision:1}]})).items[0].status,'linked');
 });
 await test('multiple source images are explicit candidates limited to five per empty slot and ordered deterministically',async()=>{
  await cars([{id:'bounded',plate:'88나9999'}]);const originals=[];for(let i=0;i<8;i++)originals.push(await importedScan('registration','88나9999'));
  const result=await importList('bounded','88나9999');assert.equal(result.candidates.length,5);assert.equal(result.truncated,true);assert(result.candidates.every(row=>row.group==='registration'));assert.deepEqual(result.candidates.map(row=>row.id),originals.slice(-5).reverse().map(row=>row.o.id));
  await cars([{id:'target',plate:'123가4567'}]);
 });
 await test('performance-two receipt matches every immutable source field and current classification, including missing-analysis recovery',async()=>{
  const candidate=async()=>{const result=await importList();return result.candidates.find(row=>row.id===back.o.id);};assert(await candidate());
  const current=(await db.query('select * from snote_scanner_private.vehicle_links where draft_id=$1',[back.p.requestId])).rows[0];
  for(const patch of[{width:2},{height:2},{size:69},{sha256:'b'.repeat(64)},{mimeType:'image/jpeg'},{documentType:'registration'},{filename:'changed.png'}]){await db.query('update snote_scanner_private.vehicle_links set source=source||$1 where draft_id=$2',[JSON.stringify(patch),back.p.requestId]);assert.equal(await candidate(),undefined);await db.query('update snote_scanner_private.vehicle_links set source=$1 where draft_id=$2',[JSON.stringify(current.source),back.p.requestId]);}
  await db.query("update snote_scanner_private.analyses set needs_review=true where scan_id=$1",[back.o.id]);assert.equal(await candidate(),undefined);await db.query('delete from snote_scanner_private.analyses where scan_id=$1',[back.o.id]);assert(await candidate());
  const p=await importPrepare(back);assert.equal(p.documentType,'performance-2');assert.equal(p.group,'inspection2');assert.match(p.plan.filename,/^성능기록부 2장/);await copy(p.plan);assert.equal((await importAction('finish',{requestId:p.requestId})).status,'linked');assert.equal((await f.transfer('list',{items:[{id:back.o.id,revision:1}]})).items[0].status,'not-applicable');
 });
 await test('changing source analysis or deleting the original after prepare blocks source, status and finish',async()=>{
  await cars([{id:'source-change',plate:'12가3456'}]);const row=await importedScan('performance-1','12가3456'),p=await importPrepare(row,{carId:'source-change'});await copy(p.plan);
  await f.analysis('save',{id:row.o.id,revision:1,sha256:row.p.sha256,analysis:{documentType:'performance-1',label:labels['performance-1'],rotation:180,orientation:'landscape',needsReview:false,plate:'12가3456',plateNeedsReview:false,plateStatus:'ready'}});
  for(const action of['source','status','finish'])await denied(()=>importAction(action,{requestId:p.requestId}),['40001']);
  const other=await importedScan('registration','12가3456'),q=await importPrepare(other,{carId:'source-change'});await copy(q.plan);await f.act('delete',{id:other.o.id,expectedRevision:1,requestId:randomUUID()});for(const action of['source','status','finish'])await denied(()=>importAction(action,{requestId:q.requestId}),['40001']);assert.equal(await value("select count(*)::int from public.zc_media where car_id='source-change'"),0);
 });
 await test('canonical owner, plate or company ambiguity changes after prepare never redirect an import to another vehicle',async()=>{
  await cars([{id:'moving',plate:'34나5678'}]);const row=await importedScan('registration','34나5678'),p=await importPrepare(row,{carId:'moving'});await copy(p.plan);
  await cars([{id:'moving',plate:'45다6789'}]);for(const action of['source','status','finish'])await denied(()=>importAction(action,{requestId:p.requestId}),['40001']);
  await cars([]);await cars([{id:'moving',plate:'34나5678'}],ADMIN);await denied(()=>importAction('finish',{requestId:p.requestId}),['40001']);await cars([],ADMIN);await cars([{id:'moving',plate:'34나5678'}]);await cars([{id:'peer',plate:'34나5678'}],ADMIN);await denied(()=>importAction('source',{requestId:p.requestId}),['40001']);await cars([],ADMIN);
 });
 await test('foreign/deleted/review/unconfirmed sources and stale scan revisions never become candidates or readable source paths',async()=>{
  await cars([{id:'filter',plate:'56다7890'}]);const row=await importedScan('registration','56다7890');await db.query('update snote_scanner_private.analyses set plate=null,plate_needs_review=true,plate_status=$1,filename=null where scan_id=$2',['review',row.o.id]);assert.equal((await importList('filter','56다7890')).candidates.length,0);await denied(()=>importPrepare(row,{carId:'filter'}),['40001']);
  const other=await importedScan('registration','56다7890');await db.query("update snote_scanner_private.scans set company_id=$1::uuid,file_path=replace(file_path,$2,($1::uuid)::text) where id=$3",[FOREIGN,COMPANY,other.o.id]);assert.equal((await importList('filter','56다7890')).candidates.length,0);await denied(()=>importPrepare(other,{carId:'filter'}),['40001']);await db.query("update snote_scanner_private.scans set company_id=$1::uuid,file_path=replace(file_path,$2,($1::uuid)::text) where id=$3",[COMPANY,FOREIGN,other.o.id]);await denied(()=>importPrepare(other,{carId:'filter',revision:2}),['40001']);
 });
 await test('a separately removed linked document never reports success or gets silently recreated from a prior request',async()=>{
  await cars([{id:'target',plate:'123가4567'}]);await db.query('delete from public.zc_media where id=$1',[plan.plan.mediaId]);for(const action of['prepare','source','status','finish']){if(action==='prepare')await denied(()=>importPrepare(registration,{requestId:plan.requestId}),['40001']);else await denied(()=>importAction(action,{requestId:plan.requestId}),['40001']);}assert.equal(await value('select count(*)::int from public.zc_media where id=$1',[plan.plan.mediaId]),0);assert.equal((await f.transfer('list',{items:[{id:registration.o.id,revision:1}]})).items[0].status,'ready');
 });
 await test('live session, user, membership and company state are rechecked after a valid prepared source exists',async()=>{
  await cars([{id:'revoke',plate:'78라9012'}]);const row=await importedScan('registration','78라9012'),p=await importPrepare(row,{carId:'revoke'});await copy(p.plan);
  await db.query('update public.zc_members set active=false where user_id=$1',[OWNER]);await denied(()=>importAction('finish',{requestId:p.requestId}));await denied(()=>importContext());await db.query('update public.zc_members set active=true where user_id=$1',[OWNER]);
  await db.query("update auth.sessions set not_after=clock_timestamp()-interval'1 minute' where id=$1",[f.sessions.get(OWNER)]);await denied(()=>importAction('source',{requestId:p.requestId}));await db.query('update auth.sessions set not_after=null where id=$1',[f.sessions.get(OWNER)]);
  await db.query("update auth.users set banned_until=clock_timestamp()+interval'1 day' where id=$1",[OWNER]);await denied(()=>importContext());await db.query('update auth.users set banned_until=null where id=$1',[OWNER]);
  await db.query('insert into snote_operator_private.company_state(company_id,archived) values($1,true)',[COMPANY]);await denied(()=>importAction('finish',{requestId:p.requestId}));await db.query('delete from snote_operator_private.company_state where company_id=$1',[COMPANY]);
 });
 await test('bounded pending plans retain exact retries and expiry permits a fresh explicitly confirmed request',async()=>{
  await cars([{id:'limit',plate:'90마1234'}]);const row=await importedScan('registration','90마1234'),requests=[];
  for(let i=0;i<21;i++){try{requests.push(await importPrepare(row,{carId:'limit'}));}catch(error){if(error.code==='54000')break;throw error;}}assert(requests.length>0&&requests.length<=20);await denied(()=>importPrepare(row,{carId:'limit'}),['54000']);assert.equal((await importAction('status',{requestId:requests[0].requestId})).status,'prepared');
  await db.query("update snote_scanner_vehicle_private.imports set expires_at=clock_timestamp()-interval'1 minute' where status='prepared'");await denied(()=>importAction('finish',{requestId:requests[0].requestId}),['40001']);assert.equal((await importPrepare(row,{carId:'limit'})).status,'prepared');
 });
 await test('cleanup leases at most five own orphan copies and excludes live or archived media with token-safe acknowledgements',async()=>{
  const archived=(await db.query("select * from snote_scanner_vehicle_private.imports where actor_id=$1 and status='prepared' and file_path is not null and expires_at<clock_timestamp() order by id limit 1",[OWNER])).rows[0];assert(archived);
  const entry=randomUUID();await db.query("insert into snote_private.recycle_bin(id,company_id,owner_id,car_id,kind,source_id,snapshot,deleted_by,request_id,request_hash)values($1,$2,$3,'archived-synthetic','media','synthetic','{}',$3,$4,'synthetic')",[entry,COMPANY,OWNER,randomUUID()]);await db.query('insert into snote_private.recycle_files(entry_id,company_id,file_path)values($1,$2,$3)',[entry,COMPANY,archived.file_path]);
  await db.query("update public.zc_members set role='dealer' where user_id=$1",[ADMIN]);assert.deepEqual((await importAction('cleanup_claim',{},ADMIN)).files,[]);await db.query("update public.zc_members set role='admin' where user_id=$1",[ADMIN]);
  const claimed=await importAction('cleanup_claim');assert.equal(claimed.files.length,5);assert(!claimed.files.some(file=>file.path===archived.file_path));for(const file of claimed.files){assert.equal(await value('select count(*)::int from public.zc_media where file_path=$1',[file.path]),0);assert.equal(await value('select actor_id from snote_scanner_vehicle_private.imports where id=$1',[file.requestId]),OWNER);}
  const file=claimed.files[0];await importAction('cleanup_finish',{requestId:file.requestId,token:randomUUID(),success:true});assert.equal(await value('select cleaned_at is null from snote_scanner_vehicle_private.imports where id=$1',[file.requestId]),true);await importAction('cleanup_finish',{requestId:file.requestId,token:file.token,success:true});assert.equal(await value('select cleaned_at is not null from snote_scanner_vehicle_private.imports where id=$1',[file.requestId]),true);
 });
 await test('migration reapplication preserves original scans, analysis/office evidence, imports, media and every pre-existing function ACL',async()=>{
  const snapshot=()=>value("select jsonb_build_object('imports',(select jsonb_agg(to_jsonb(x)order by id)from snote_scanner_vehicle_private.imports x),'media',(select jsonb_agg(to_jsonb(x)order by id)from public.zc_media x),'scans',(select jsonb_agg(to_jsonb(x)order by id)from snote_scanner_private.scans x),'analyses',(select jsonb_agg(to_jsonb(x)order by scan_id)from snote_scanner_private.analyses x),'links',(select jsonb_agg(to_jsonb(x)order by draft_id)from snote_scanner_private.vehicle_links x))");const before=await snapshot();await db.exec(SQL);assert.deepEqual(await snapshot(),before);assert.deepEqual(await f.importSnapshot(),f.importBefore);
 });
 const failed=checks.filter(check=>!check.passed).length,result={ok:failed===0,passed:checks.length-failed,failed,checks,migration:FILE,sha256:createHash('sha256').update(SQL).digest('hex'),hostedReads:0,hostedWrites:0};
 const out=process.env.SNOTE_DEALER_IMPORT_SQL_RESULT||'/workspace/work/dealer-scanner-import-v2281/sql-results.json';fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({passed:result.passed,failed,sha256:result.sha256}));if(failed)process.exitCode=1;
 }finally{await db.close();}
}
if(require.main===module)main().catch(error=>{console.error({message:error.message,code:error.code,where:error.where,stack:error.stack});process.exitCode=1;});
module.exports={...Transfer,createImportFixture,FILE,SQL};
