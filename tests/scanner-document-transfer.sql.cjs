'use strict';
// Isolated PostgreSQL with synthetic scans, accounts, cars and storage metadata.
// No hosted data, OCR provider, image download or physical device is used.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{randomUUID,createHash}=require('node:crypto');
const Link=require('./scanner-draft-link.sql.cjs');
const {COMPANY,FOREIGN,OWNER,ADMIN,ACCOUNTANT,ready,profile}=Link;
const {OP,OUTSIDER,INACTIVE}=require('./dealer-schedule.sql.cjs');
const FILE='20261130081847_scanner_confirmed_document_transfer.sql',SQL=fs.readFileSync(path.join(__dirname,'../supabase/migrations',FILE),'utf8');
const denied=(fn,codes=['42501'])=>assert.rejects(fn,error=>codes.includes(error.code));
const labels={'registration':'자동차 등록증','performance-1':'자동차 성능지 1장','performance-2':'자동차 성능지 2장','unclassified':'미분류'};
const day=row=>new Date(Date.parse(row.result.item.createdAt)+9*60*60*1000).toISOString().slice(0,10);
async function createTransferFixture(){
 const f=await Link.createLinkFixture();
 const snapshot=()=>f.value("select jsonb_object_agg(n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')',jsonb_build_object('definition',pg_get_functiondef(p.oid),'acl',p.proacl,'owner',p.proowner)) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','snote_private','snote_scanner_private','snote_office_private','snote_operator_private') and p.proname not in('analysis_action','analysis_response','document_filename','transfer_item','transfer_action','snote_scanner_transfer_v1')");
 const before=await snapshot();await f.db.exec(SQL);
 const legacyAnalysis=f.analysis;f.analysis=(action,payload={},...args)=>legacyAnalysis(action,{...payload,format:'v2280'},...args);
 const transfer=(action,payload={},actor=ACCOUNTANT,company=COMPANY,opts={})=>f.as(opts.role||'service_role',null,null,()=>f.value('select public.snote_scanner_transfer_v1($1,$2,$3,$4,$5)',[actor,opts.session===undefined?f.sessions.get(actor):opts.session,company,action,JSON.stringify(payload)]),opts.claims);
 const saved=async(documentType='registration',plate='123가4567',patch={})=>{
  const p=profile(patch),o=await f.act('prepare',p);await f.db.query("insert into storage.objects(bucket_id,name,metadata) values('snote-scanner-inbox',$1,$2)",[o.path,JSON.stringify({mimetype:p.mimeType,size:p.size})]);await f.act('verify',{requestId:p.requestId});
  const result=await f.act('publish',{requestId:p.requestId});
  const analysis={documentType,label:labels[documentType],rotation:0,orientation:'landscape',needsReview:false};
  if(['registration','performance-1'].includes(documentType))Object.assign(analysis,{plate,plateNeedsReview:!plate,plateStatus:plate?'ready':'review'});
  await f.analysis('save',{id:o.id,revision:1,sha256:p.sha256,analysis});
  return {p,o,result,documentType,plate};
 };
 const list=async(...rows)=>(await transfer('list',{items:rows.map(row=>({id:row.o.id,revision:1}))})).items;
 const prepare=(row,patch={})=>transfer('prepare',{id:row.o.id,revision:1,requestId:randomUUID(),targetOwnerId:OWNER,carId:'target',documentType:row.documentType,plate:row.plate,...patch});
 return {...f,transfer,saved,list,prepare,transferBefore:before,transferSnapshot:snapshot,legacyAnalysis};
}
async function main(){const f=await createTransferFixture(),{db,value,transfer,saved,list,prepare,cars,copy}=f,checks=[];let initial,prepared;
 const test=async(name,fn)=>{try{await fn();checks.push({name,passed:true});console.log('PASS '+name);}catch(error){checks.push({name,passed:false,code:error.code,message:error.message});console.error('FAIL '+name,{code:error.code,message:error.message,where:error.where,stack:error.stack});}};
 try{
 await test('only analysis rules and new private transfer objects change; existing Auth/upload/link/ordinary vehicle ACLs remain intact',async()=>{
  assert.deepEqual(await f.transferSnapshot(),f.transferBefore);
  assert.equal(await value("select relrowsecurity from pg_class where oid='snote_scanner_private.transfer_requests'::regclass"),true);
  for(const role of['anon','authenticated','service_role'])for(const perm of['SELECT','INSERT','UPDATE','DELETE'])assert.equal(await value('select has_table_privilege($1,$2,$3)',[role,'snote_scanner_private.transfer_requests',perm]),false);
  for(const role of['anon','authenticated'])assert.equal(await value('select has_function_privilege($1,$2,$3)',[role,'public.snote_scanner_transfer_v1(uuid,uuid,uuid,text,jsonb)','EXECUTE']),false);
  assert.equal(await value("select prosecdef from pg_proc where oid='public.snote_scanner_transfer_v1(uuid,uuid,uuid,text,jsonb)'::regprocedure"),false);
  assert.equal(await value("select public from storage.buckets where id='snote-scanner-inbox'"),false);
 });
 await test('live service-only office authorization rejects dealers/operators/foreign/inactive actors, forged claims and sessions',async()=>{
  for(const role of['anon','authenticated'])await denied(()=>transfer('list',{items:[]},ACCOUNTANT,COMPANY,{role}));
  for(const actor of[OWNER,OP,OUTSIDER,INACTIVE])await denied(()=>transfer('list',{items:[]},actor));
  await denied(()=>transfer('list',{items:[]},ACCOUNTANT,FOREIGN));await denied(()=>transfer('list',{items:[]},ACCOUNTANT,COMPANY,{session:randomUUID()}));await denied(()=>transfer('list',{items:[]},ACCOUNTANT,COMPANY,{claims:{role:'authenticated'}}));
  assert.deepEqual((await transfer('list',{items:[]},ADMIN)).items,[]);
 });
 await test('registration and first performance page store confirmed plates and exact Seoul date/MIME filename while immutable inbox ACK remains unchanged',async()=>{
  for(const documentType of['registration','performance-1'])for(const mimeType of['image/jpeg','image/png','image/webp']){
   const row=await saved(documentType,'서울2나1234',{mimeType});const a=(await f.analysis('get',{id:row.o.id,revision:1,sha256:row.p.sha256})).analysis;
   assert.equal(a.filename,(documentType==='registration'?'자동차등록증':'성능기록부 1장')+'서울2나1234(스캔'+day(row)+').'+({'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[mimeType]));
   assert.equal(a.plateStatus,'ready');assert.equal((await f.act('status',{requestId:row.p.requestId})).item.filename,row.p.filename);
   assert.equal(await value("select snote_scanner_private.document_filename(jsonb_populate_record(s,jsonb_build_object('created_at','2026-11-28T15:30:00Z')),'registration','서울2나1234') from snote_scanner_private.scans s where id=$1",[row.o.id]),'자동차등록증서울2나1234(스캔2026-11-29).'+({'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[mimeType]));
  }
  const p=await saved('performance-1',null);let a=(await f.analysis('get',{id:p.o.id,revision:1,sha256:p.p.sha256})).analysis;assert.equal(a.plateStatus,'review');assert.equal(a.filename,null);
  await db.query("update snote_scanner_private.analyses set plate_needs_review=false,plate_status='not-applicable' where scan_id=$1",[p.o.id]);assert.equal((await f.analysis('get',{id:p.o.id,revision:1,sha256:p.p.sha256})).analysis.plateStatus,'not-applicable');
  for(const documentType of['performance-2','unclassified']){const row=await saved(documentType,null);a=(await f.analysis('get',{id:row.o.id,revision:1,sha256:row.p.sha256})).analysis;assert.equal(a.plateStatus,'not-applicable');assert.equal(a.filename,null);}
 });
 await test('old workers receive legacy list/get/save projections while v2280 sees canonical database metadata without changing originals',async()=>{
  const registration=await saved(),front=await saved('performance-1','88나9999');
  const snapshot=()=>value("select jsonb_build_object('scans',(select jsonb_agg(to_jsonb(x)order by id)from snote_scanner_private.scans x),'requests',(select jsonb_agg(to_jsonb(x)order by id)from snote_scanner_private.requests x),'analyses',(select jsonb_agg(to_jsonb(x)order by scan_id)from snote_scanner_private.analyses x))");
  const before=await snapshot(),regSource={id:registration.o.id,revision:1,sha256:registration.p.sha256},frontSource={id:front.o.id,revision:1,sha256:front.p.sha256};
  const legacyReg=(await f.legacyAnalysis('get',regSource)).analysis,modernReg=(await f.analysis('get',regSource)).analysis;
  assert.equal(legacyReg.filename,'스캔-'+day(registration).replaceAll('-','')+'자동차등록증123가4567.jpg');assert.equal(modernReg.filename,'자동차등록증123가4567(스캔'+day(registration)+').png');
  const legacyFront=(await f.legacyAnalysis('get',frontSource)).analysis,modernFront=(await f.analysis('get',frontSource)).analysis;
  assert.equal(legacyFront.plate,null);assert.equal(legacyFront.plateNeedsReview,false);assert.equal(legacyFront.plateStatus,'not-applicable');assert.equal(legacyFront.filename,null);assert.equal(modernFront.plate,'88나9999');assert.equal(modernFront.plateStatus,'ready');
  const legacyList=(await f.legacyAnalysis('list',{ids:[registration.o.id,front.o.id]})).analyses,modernList=(await f.analysis('list',{ids:[registration.o.id,front.o.id]})).analyses;
  assert.deepEqual(legacyList[registration.o.id],legacyReg);assert.deepEqual(legacyList[front.o.id],legacyFront);assert.deepEqual(modernList[registration.o.id],modernReg);assert.deepEqual(modernList[front.o.id],modernFront);assert.deepEqual(await snapshot(),before);
  const base={documentType:'registration',label:labels.registration,rotation:0,orientation:'landscape',needsReview:false};
  const oldSaved=await f.legacyAnalysis('save',{...regSource,analysis:{...base,plate:'123가4567',plateNeedsReview:false,plateStatus:'ready',filename:legacyReg.filename}});assert.equal(oldSaved.analysis.filename,legacyReg.filename);assert.equal((await f.analysis('get',regSource)).analysis.filename,modernReg.filename);
  const oldClass=await f.legacyAnalysis('save',{...frontSource,analysis:{...base,documentType:'performance-1',label:labels['performance-1']}});assert.equal(oldClass.analysis.plateStatus,'not-applicable');assert.equal((await f.analysis('get',frontSource)).analysis.plate,'88나9999');
  const row=await ready(f);const fresh={id:row.o.id,revision:1,sha256:row.p.sha256};
  const pending=await f.legacyAnalysis('save',{...fresh,analysis:{...base,documentType:'performance-1',label:labels['performance-1']}});assert.equal(pending.analysis.plateStatus,'not-applicable');assert.equal((await f.analysis('get',fresh)).analysis.plateStatus,'not-applicable');
  const upgraded=await f.analysis('save',{...fresh,analysis:{...base,documentType:'performance-1',label:labels['performance-1'],plate:'12가3456',plateNeedsReview:false,plateStatus:'ready'}});assert.equal(upgraded.analysis.plate,'12가3456');assert.equal(upgraded.analysis.plateStatus,'ready');
  for(const format of[null,'v2281',2280,{},true])await denied(()=>f.legacyAnalysis('get',{...regSource,format}),['22023']);
 });
 await test('candidate list is read-only and includes exact safe owner display and current plate/slot without images or proof paths',async()=>{
  await cars([{id:'target',plate:'１２３ 가-４５６７'}]);initial=await saved();const before=await value("select jsonb_build_object('links',(select count(*) from snote_scanner_private.vehicle_links),'transfers',(select count(*) from snote_scanner_private.transfer_requests),'media',(select count(*) from public.zc_media))");
  const [item]=await list(initial);assert.equal(item.status,'ready');assert.equal(item.targetOwnerId,OWNER);assert.equal(item.carId,'target');assert.equal(item.group,'registration');assert.equal(item.plate,'123가4567');assert.equal(typeof item.dealerName,'string');assert(item.dealerName.length>0);
  assert.deepEqual(Object.keys(item).sort(),['id','revision','documentType','group','plate','dealerName','status','targetOwnerId','carId'].sort());
  assert.deepEqual(await value("select jsonb_build_object('links',(select count(*) from snote_scanner_private.vehicle_links),'transfers',(select count(*) from snote_scanner_private.transfer_requests),'media',(select count(*) from public.zc_media))"),before);
  for(const word of['sha256','path','proof','filename','rawText'])assert(!JSON.stringify(item).includes(word));
 });
 await test('control-only dealer names use a bounded nonempty display fallback without modifying the member profile',async()=>{
  const original=await value('select display_name from public.zc_members where user_id=$1 and company_id=$2',[OWNER,COMPANY]);
  try{
   await db.query('update public.zc_members set display_name=chr(9)||chr(10) where user_id=$1 and company_id=$2',[OWNER,COMPANY]);
   const row=await saved();assert.equal((await list(row))[0].dealerName,'이전 직원');const p=await prepare(row);assert.equal(p.item.dealerName,'이전 직원');assert.equal(p.status,'prepared');
   assert.equal(await value('select display_name from public.zc_members where user_id=$1 and company_id=$2',[OWNER,COMPANY]),'\t\n');
  }finally{await db.query('update public.zc_members set display_name=$1 where user_id=$2 and company_id=$3',[original,OWNER,COMPANY]);}
 });
 await test('list bounds reject duplicates, unknown/deleted/foreign or stale scan revisions and extra fields',async()=>{
  for(const payload of[{items:[{id:initial.o.id,revision:2}]},{items:[{id:randomUUID(),revision:1}]},{items:[{id:initial.o.id,revision:1},{id:initial.o.id,revision:1}]}])await denied(()=>transfer('list',payload),payload.items.length===2?['22023']:['40001']);
  for(const payload of[{items:Array.from({length:31},()=>({id:randomUUID(),revision:1}))},{items:[],path:'forged'},{items:[{id:initial.o.id,revision:1,plate:'12가3456'}]},{items:[{id:initial.o.id,revision:2147483648}]}])await denied(()=>transfer('list',payload),['22023']);
  const row=await saved();await f.act('delete',{id:row.o.id,expectedRevision:1,requestId:randomUUID()});await denied(()=>list(row),['40001']);
  await db.query("update snote_scanner_private.scans set company_id=$1::uuid,file_path=replace(file_path,$2,($1::uuid)::text) where id=$3",[FOREIGN,COMPANY,initial.o.id]);await denied(()=>list(initial),['40001']);await db.query("update snote_scanner_private.scans set company_id=$1::uuid,file_path=replace(file_path,$2,($1::uuid)::text) where id=$3",[COMPANY,FOREIGN,initial.o.id]);
 });
 await test('explicit prepare binds displayed source type/plate/target and creates only one private plan with exact retry',async()=>{
  const requestId=randomUUID();prepared=await prepare(initial,{requestId});assert.equal(prepared.status,'prepared');assert.equal(prepared.item.status,'ready');assert.equal(prepared.requestId,requestId);assert.equal(prepared.source.id,initial.o.id);assert.equal(prepared.source.sha256,initial.p.sha256);assert.equal(prepared.plan.group,'registration');assert.equal(prepared.plan.filename,'자동차등록증123가4567(스캔'+day(initial)+').png');
  assert.equal(await value('select count(*)::int from public.zc_media'),0);const again=await prepare(initial,{requestId});assert.equal(again.duplicate,true);assert.deepEqual(again.plan,prepared.plan);
  for(const patch of[{documentType:'performance-1'},{plate:'88나9999'},{targetOwnerId:ADMIN},{carId:'changed'},{revision:2}])await denied(()=>prepare(initial,{requestId:randomUUID(),...patch}),['40001']);
  for(const patch of[{carId:'changed'},{documentType:'performance-1'}])await denied(()=>prepare(initial,{requestId,...patch}),['40001']);
  await denied(()=>transfer('status',{requestId},ADMIN));const sid=randomUUID();await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[sid,ACCOUNTANT]);await denied(()=>transfer('status',{requestId},ACCOUNTANT,COMPANY,{session:sid}));
 });
 await test('only verified private storage copy can finish; linked state is durable across office sessions and no duplicate media is created',async()=>{
  await denied(()=>transfer('finish',{requestId:prepared.requestId}),['40001']);await copy(prepared.plan,{size:69});await denied(()=>transfer('finish',{requestId:prepared.requestId}),['40001']);await copy(prepared.plan);
  const ack=await transfer('finish',{requestId:prepared.requestId});assert.equal(ack.status,'linked');assert.equal(ack.item.status,'linked');assert.equal(ack.duplicate,false);assert.equal((await transfer('finish',{requestId:prepared.requestId})).duplicate,true);assert.equal((await transfer('status',{requestId:prepared.requestId})).item.status,'linked');
  assert.equal(await value('select count(*)::int from public.zc_media'),1);assert.equal((await list(initial))[0].status,'linked');assert.equal((await transfer('list',{items:[{id:initial.o.id,revision:1}]},ADMIN)).items[0].status,'linked');
  const sid=randomUUID();await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[sid,ACCOUNTANT]);assert.equal((await transfer('list',{items:[{id:initial.o.id,revision:1}]},ACCOUNTANT,COMPANY,{session:sid})).items[0].status,'linked');
 });
 await test('pre-existing slot and two concurrent candidate confirmations preserve exactly one winner without overwriting',async()=>{
  const other=await saved();assert.equal((await list(other))[0].status,'existing');const r=await prepare(other);assert.equal(r.status,'skipped');assert.equal(r.item.status,'existing');assert.equal(r.plan,null);
  await cars([{id:'racing',plate:'88나9999'}]);const a=await saved('performance-1','88나9999'),b=await saved('performance-1','88나9999'),pa=await prepare(a,{carId:'racing'}),pb=await prepare(b,{carId:'racing'});await copy(pa.plan);await copy(pb.plan);
  assert.equal((await transfer('finish',{requestId:pa.requestId})).item.status,'linked');const loser=await transfer('finish',{requestId:pb.requestId});assert.equal(loser.status,'skipped');assert.equal(loser.item.status,'existing');assert.equal(await value("select count(*)::int from public.zc_media where car_id='racing' and group_name='inspection1'"),1);
 });
 await test('missing/ambiguous/shared/duplicate-ID targets and review/unclassified documents never choose an arbitrary vehicle',async()=>{
  const r=await saved('registration','12가3456');await cars([{id:'foreign-only',plate:'12가3456'}],OUTSIDER,FOREIGN);await cars([]);assert.equal((await list(r))[0].status,'unmatched');
  await cars([{id:'a',plate:'12가3456'},{id:'b',plate:'12가3456'}]);assert.equal((await list(r))[0].status,'ambiguous');
  await cars([{id:'same',plate:'12가3456'}]);await cars([{id:'same',plate:'88나9999'}],ADMIN);assert.equal((await list(r))[0].status,'ambiguous');await cars([],ADMIN);
  for(const [dtype,status]of[['registration','review'],['performance-1','review'],['performance-2','not-applicable'],['unclassified','not-applicable']]){const row=await saved(dtype,null);assert.equal((await list(row))[0].status,status);await denied(()=>prepare(row,{documentType:dtype,plate:'12가3456',carId:'same'}),dtype==='performance-2'||dtype==='unclassified'?['22023']:['40001']);}
 });
 await test('source analysis/type/plate or dealer target changes after confirmation fail closed before final linking',async()=>{
  await cars([{id:'moving',plate:'12가3456'}]);const row=await saved('registration','12가3456'),p=await prepare(row,{carId:'moving'});await copy(p.plan);
  await f.analysis('save',{id:row.o.id,revision:1,sha256:row.p.sha256,analysis:{documentType:'performance-1',label:labels['performance-1'],rotation:0,orientation:'landscape',needsReview:false,plate:'12가3456',plateNeedsReview:false,plateStatus:'ready'}});
  await denied(()=>transfer('finish',{requestId:p.requestId}),['40001']);assert.equal(await value("select count(*)::int from public.zc_media where car_id='moving'"),0);
  const same=await saved('registration','12가3456'),q=await prepare(same,{carId:'moving'});await copy(q.plan);await cars([]);await cars([{id:'moving',plate:'12가3456'}],ADMIN);await denied(()=>transfer('finish',{requestId:q.requestId}),['40001']);await cars([],ADMIN);
 });
 await test('performance-1 conflicting readings require review and deleting a prepared source prevents finalization',async()=>{
  await cars([{id:'review-front',plate:'90마1234'}]);const row=await saved('performance-1','90마1234'),p=await prepare(row,{carId:'review-front'});await copy(p.plan);
  const changed=await f.analysis('save',{id:row.o.id,revision:1,sha256:row.p.sha256,analysis:{documentType:'performance-1',label:labels['performance-1'],rotation:0,orientation:'landscape',needsReview:false,plate:'91바2345',plateNeedsReview:false,plateStatus:'ready'}});
  assert.equal(changed.analysis.plateStatus,'review');assert.equal(changed.analysis.plate,null);assert.equal(changed.analysis.filename,null);assert.equal((await list(row))[0].status,'review');await denied(()=>transfer('finish',{requestId:p.requestId}),['40001']);
  const other=await saved('performance-1','90마1234'),q=await prepare(other,{carId:'review-front'});await copy(q.plan);await f.act('delete',{id:other.o.id,expectedRevision:1,requestId:randomUUID()});await denied(()=>transfer('finish',{requestId:q.requestId}),['40001']);await denied(()=>transfer('status',{requestId:q.requestId}),['40001']);
  assert.equal(await value("select count(*)::int from public.zc_media where car_id='review-front'"),0);
 });
 await test('old linked evidence never restores or reports a separately removed vehicle document as transmitted',async()=>{
  await cars([{id:'target',plate:'123가4567'}]);assert.equal((await list(initial))[0].status,'linked');await db.query('delete from public.zc_media where id=$1',[prepared.plan.mediaId]);assert.equal((await list(initial))[0].status,'ready');await denied(()=>transfer('status',{requestId:prepared.requestId}),['40001']);await denied(()=>transfer('finish',{requestId:prepared.requestId}),['40001']);assert.equal(await value('select count(*)::int from public.zc_media where id=$1',[prepared.plan.mediaId]),0);
 });
 await test('legacy automatic link history counts as transmitted only when source and live private-media evidence match',async()=>{
  await cars([{id:'legacy',plate:'34나5678'}]);const row=await saved('registration','34나5678'),payload=Link.draftProfile({draftId:row.p.requestId,plate:'34나5678',sha256:row.p.sha256}),p=await f.link('prepare',payload);await copy(p.plan);await f.link('finish',Link.source(payload));assert.equal((await list(row))[0].status,'linked');
  await db.query("update public.zc_media set meta=meta-'scannerSourceSha256' where id=$1",[p.plan.mediaId]);assert.equal((await list(row))[0].status,'existing');
 });
 await test('pending transfer limit is bounded and existing acknowledged requests can still retry',async()=>{
  await cars([{id:'limit',plate:'56다7890'}]);const requests=[];
  for(let i=0;i<20;i++){const row=await saved('registration','56다7890');try{const p=await prepare(row,{carId:'limit'});requests.push(p);}catch(error){if(error.code==='54000')break;throw error;}}
  assert(requests.length>0&&requests.length<=20);const row=await saved('registration','56다7890');await denied(()=>prepare(row,{carId:'limit'}),['54000']);
  assert.equal((await transfer('status',{requestId:requests[0].requestId})).status,'prepared');
  await db.query("update snote_scanner_private.vehicle_links set expires_at=clock_timestamp()-interval'1 minute' where status='prepared'");
  assert.equal((await prepare(row,{carId:'limit'})).status,'prepared');
 });
 await test('revoked sessions and inactive company membership block finalization after a plan exists',async()=>{
  await cars([{id:'revoke',plate:'78라9012'}]);const row=await saved('registration','78라9012'),p=await prepare(row,{carId:'revoke'});await copy(p.plan);
  await db.query('update public.zc_members set active=false where user_id=$1',[ACCOUNTANT]);await denied(()=>transfer('finish',{requestId:p.requestId}));await db.query('update public.zc_members set active=true where user_id=$1',[ACCOUNTANT]);
  const session=f.sessions.get(ACCOUNTANT);await db.query('delete from auth.sessions where id=$1',[session]);await denied(()=>transfer('finish',{requestId:p.requestId}));await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[session,ACCOUNTANT]);
 });
 await test('migration reapplication preserves all existing source data, upload receipts, transfer evidence and unrelated function ACLs',async()=>{
  const snapshot=()=>value("select jsonb_build_object('scans',(select jsonb_agg(to_jsonb(x)order by id)from snote_scanner_private.scans x),'requests',(select jsonb_agg(to_jsonb(x)order by id)from snote_scanner_private.requests x),'analyses',(select jsonb_agg(to_jsonb(x)order by scan_id)from snote_scanner_private.analyses x),'transfers',(select jsonb_agg(to_jsonb(x)order by id)from snote_scanner_private.transfer_requests x),'links',(select jsonb_agg(to_jsonb(x)order by draft_id)from snote_scanner_private.vehicle_links x),'media',(select jsonb_agg(to_jsonb(x)order by id)from public.zc_media x))");
  const before=await snapshot();await db.exec(SQL);assert.deepEqual(await snapshot(),before);assert.deepEqual(await f.transferSnapshot(),f.transferBefore);
 });
 const failed=checks.filter(check=>!check.passed).length,result={ok:failed===0,passed:checks.length-failed,failed,checks,migration:FILE,sha256:createHash('sha256').update(SQL).digest('hex'),hostedReads:0,hostedWrites:0};
 const out=process.env.SNOTE_TRANSFER_SQL_RESULT||'/workspace/work/scanner-document-transfer-v2280/sql-results.json';fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({passed:result.passed,failed,sha256:result.sha256}));if(failed)process.exitCode=1;
 }finally{await db.close();}
}
if(require.main===module)main().catch(error=>{console.error({message:error.message,code:error.code,where:error.where,stack:error.stack});process.exitCode=1;});
module.exports={...Link,createTransferFixture,FILE,SQL};
