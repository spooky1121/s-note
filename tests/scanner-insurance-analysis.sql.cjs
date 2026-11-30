'use strict';
// Isolated PostgreSQL with synthetic scanner/account/car metadata only.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{randomUUID,createHash}=require('node:crypto');
const Dealer=require('./dealer-scanner-import.sql.cjs');
const {COMPANY,FOREIGN,OWNER,ADMIN,ACCOUNTANT,profile,ready}=Dealer;
const FILE='20261130114350_scanner_performance_insurance_analysis.sql',SQL=fs.readFileSync(path.join(__dirname,'../supabase/migrations',FILE),'utf8');
const INSURANCE='performance-insurance',LABEL='성능기록부 보험확인서';
const denied=(fn,codes=['42501'])=>assert.rejects(fn,error=>codes.includes(error.code));
const classification=(patch={})=>({documentType:INSURANCE,label:LABEL,rotation:0,orientation:'landscape',needsReview:false,...patch});
const confirmed=(plate='123가4567',patch={})=>classification({plate,plateNeedsReview:false,plateStatus:'ready',...patch});
async function createInsuranceFixture(){
 const f=await Dealer.createImportFixture();
 const snapshot=()=>f.value("select jsonb_build_object('functions',(select jsonb_object_agg(n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')',jsonb_build_object('definition',pg_get_functiondef(p.oid),'acl',p.proacl,'owner',p.proowner))from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','snote_private','snote_scanner_private','snote_office_private','snote_operator_private','snote_scanner_vehicle_private') and not(n.nspname='snote_scanner_private' and p.proname in('analysis_value','analysis_action','analysis_wire_value','transfer_item','link_action'))),'schemaAcl',(select jsonb_object_agg(nspname,nspacl::text)from pg_namespace where nspname in('snote_scanner_private','snote_scanner_vehicle_private','snote_office_private')),'policies',(select jsonb_agg(to_jsonb(p)order by schemaname,tablename,policyname)from pg_policies p where schemaname in('storage','snote_scanner_private','snote_scanner_vehicle_private')),'buckets',(select jsonb_agg(to_jsonb(b)order by id)from storage.buckets b))");
 const before=await snapshot(),transferBefore=await f.value("select prosrc from pg_proc where oid='snote_scanner_private.transfer_item(snote_scanner_private.scans)'::regprocedure"),linkBefore=await f.value("select prosrc from pg_proc where oid='snote_scanner_private.link_action(uuid,uuid,uuid,text,jsonb)'::regprocedure");
 const aclBefore=await f.value("select jsonb_object_agg(proname,jsonb_build_object('acl',proacl::text,'arguments',pg_get_function_identity_arguments(oid),'securityDefiner',prosecdef,'settings',proconfig))from pg_proc where oid in('snote_scanner_private.analysis_value(snote_scanner_private.analyses)'::regprocedure,'snote_scanner_private.analysis_action(uuid,uuid,uuid,text,jsonb)'::regprocedure,'snote_scanner_private.transfer_item(snote_scanner_private.scans)'::regprocedure,'snote_scanner_private.link_action(uuid,uuid,uuid,text,jsonb)'::regprocedure)");
 await f.db.exec(SQL);
 const analysis=(action,payload={},...args)=>f.legacyAnalysis(action,{format:'v2282',...payload},...args);
 const insuranceScan=async(value=confirmed(),patch={})=>{const row=await ready(f,profile(patch));const answer=await analysis('save',{id:row.o.id,revision:1,sha256:row.p.sha256,analysis:value});return {...row,analysis:answer.analysis};};
 return {...f,analysis,analysis2282:analysis,insuranceScan,insuranceBefore:before,insuranceSnapshot:snapshot,insuranceTransferBefore:transferBefore,insuranceLinkBefore:linkBefore,insuranceAclBefore:aclBefore};
}
const source=row=>({id:row.o.id,revision:1,sha256:row.p.sha256});
async function main(){const f=await createInsuranceFixture(),{db,value,analysis,insuranceScan,cars}=f,checks=[];let first;
 const test=async(name,fn)=>{try{await fn();checks.push({name,passed:true});console.log('PASS '+name);}catch(error){checks.push({name,passed:false,code:error.code,message:error.message});console.error('FAIL '+name,{code:error.code,message:error.message,where:error.where,stack:error.stack});}};
 try{
 await test('the frozen dealer migration stays intact and insurance changes only its narrow analysis/DTO boundaries',async()=>{
  assert.equal(createHash('sha256').update(fs.readFileSync(path.join(__dirname,'../supabase/migrations/20261130090826_dealer_scanner_document_import.sql'))).digest('hex'),'45b2ff38be8ec28958d127a0ab86210dd2445aefca9feaa3c903282ae1d5d0cd');
  assert.deepEqual(await f.insuranceSnapshot(),f.insuranceBefore);
  const acl=await value("select jsonb_object_agg(proname,jsonb_build_object('acl',proacl::text,'arguments',pg_get_function_identity_arguments(oid),'securityDefiner',prosecdef,'settings',proconfig))from pg_proc where oid in('snote_scanner_private.analysis_value(snote_scanner_private.analyses)'::regprocedure,'snote_scanner_private.analysis_action(uuid,uuid,uuid,text,jsonb)'::regprocedure,'snote_scanner_private.transfer_item(snote_scanner_private.scans)'::regprocedure,'snote_scanner_private.link_action(uuid,uuid,uuid,text,jsonb)'::regprocedure)");assert.deepEqual(acl,f.insuranceAclBefore);
  const current=await value("select prosrc from pg_proc where oid='snote_scanner_private.transfer_item(snote_scanner_private.scans)'::regprocedure"),start=current.indexOf(" if dtype='performance-insurance' then"),end=current.indexOf(' end if;',start)+9;assert(start>=0&&end>start);assert.equal(current.slice(0,start)+current.slice(end),f.insuranceTransferBefore);
  const guarded=await value("select prosrc from pg_proc where oid='snote_scanner_private.link_action(uuid,uuid,uuid,text,jsonb)'::regprocedure"),guardStart=guarded.indexOf('\n -- Canonical insurance metadata has no vehicle slot.'),guardEnd=guarded.indexOf('\n if p_action=\'prepare\' then',guardStart);assert(guardStart>=0&&guardEnd>guardStart);assert.equal(guarded.slice(0,guardStart)+guarded.slice(guardEnd),f.insuranceLinkBefore);
  for(const role of['anon','authenticated','service_role'])assert.equal(await value('select has_function_privilege($1,$2,$3)',[role,'snote_scanner_private.analysis_wire_value(snote_scanner_private.analyses,text)','EXECUTE']),false);
 });
 await test('ready insurance persists valid modern/regional plates with no derived filename and keeps immutable inbox ACK bytes/names',async()=>{
  for(const plate of['123가4567','12가3456','서울2나1234','서울52가1234','서울123가1234']){const row=await insuranceScan(confirmed(plate));assert.equal(row.analysis.documentType,INSURANCE);assert.equal(row.analysis.label,LABEL);assert.equal(row.analysis.plate,plate);assert.equal(row.analysis.plateNeedsReview,false);assert.equal(row.analysis.plateStatus,'ready');assert.equal(row.analysis.filename,null);assert.deepEqual((await f.act('status',{requestId:row.p.requestId})).item,row.result.item);assert.equal(row.result.item.filename,row.p.filename);first=row;}
 });
 await test('analysis saves serialize before source locks using the existing company lock while get/list remain read-only',async()=>{
  const body=await value("select prosrc from pg_proc where oid='snote_scanner_private.analysis_action(uuid,uuid,uuid,text,jsonb)'::regprocedure"),lock=body.indexOf("if p_action='save' then perform snote_private.recycle_lock(p_company);end if;");assert(lock>body.indexOf("if sid='00000000-0000-0000-0000-000000000000'"));assert(lock<body.indexOf('select * into s from snote_scanner_private.scans'));assert(lock<body.indexOf("perform pg_advisory_xact_lock(hashtextextended('snote-scanner-analysis:'"));assert.equal(body.split('snote_private.recycle_lock(p_company)').length-1,1);
  const held=()=>value("select count(*)::int from pg_locks where locktype='advisory' and pid=pg_backend_pid() and granted");
  await db.exec('begin');try{await analysis('get',source(first));await analysis('list',{ids:[first.o.id]});assert.equal(await held(),0);}finally{await db.exec('rollback');}
  const row=await ready(f);await db.exec('begin');try{await analysis('save',{...source(row),analysis:confirmed()});assert.equal(await held(),2);}finally{await db.exec('rollback');}
  assert.equal((await analysis('get',source(row))).analysis,null);
 });
 await test('insurance classification defaults to review and review/error never retain a candidate plate or rename an original',async()=>{
  const defaulted=await insuranceScan(classification());assert.equal(defaulted.analysis.plateStatus,'review');assert.equal(defaulted.analysis.plate,null);assert.equal(defaulted.analysis.plateNeedsReview,true);assert.equal(defaulted.analysis.filename,null);
  for(const plateStatus of['review','error']){const row=await insuranceScan(classification({plate:null,plateNeedsReview:true,plateStatus,orientation:'unknown',needsReview:true}));assert.equal(row.analysis.plateStatus,plateStatus);assert.equal(row.analysis.plate,null);assert.equal(row.analysis.filename,null);}
 });
 await test('insurance has exactly three states and ready requires certain classification, known orientation, valid plate and no filename',async()=>{
  const row=await insuranceScan(),before=(await analysis('get',source(row))).analysis;
  for(const patch of[{plateStatus:'pending',plate:null,plateNeedsReview:true},{plateStatus:'not-applicable',plate:null,plateNeedsReview:false},{plateStatus:'ready',plate:null},{plateNeedsReview:true},{plate:'123X4567'},{plate:'123 가4567'},{filename:'insurance.png'},{needsReview:true},{orientation:'unknown'},{label:'성능기록부 보험확인'},{rawText:'forbidden OCR body'}])await denied(()=>analysis('save',{...source(row),analysis:confirmed('123가4567',patch)}),['22023']);
  assert.deepEqual((await analysis('get',source(row))).analysis,before);
  for(const patch of["plate_status='pending'","filename='forbidden.png'","needs_review=true","orientation='unknown'"])await denied(()=>db.query('update snote_scanner_private.analyses set '+patch+' where scan_id=$1',[row.o.id]),['23514']);
 });
 await test('conflicting confirmed insurance readings enter review while classification retries preserve consistent known data',async()=>{
  const row=await insuranceScan();const retry=await analysis('save',{...source(row),analysis:classification()});assert.equal(retry.analysis.plate,'123가4567');assert.equal(retry.analysis.plateStatus,'ready');
  const conflict=await analysis('save',{...source(row),analysis:confirmed('88나9999')});assert.equal(conflict.analysis.plateStatus,'review');assert.equal(conflict.analysis.plate,null);assert.equal(conflict.analysis.filename,null);
  const uncertain=await insuranceScan();const updated=await analysis('save',{...source(uncertain),analysis:classification({needsReview:true,orientation:'unknown'})});assert.equal(updated.analysis.plateStatus,'review');assert.equal(updated.analysis.plate,null);
 });
 await test('v2280 and unversioned insurance reads project conservative unclassified DTOs without changing canonical database data',async()=>{
  const before=await value('select to_jsonb(a)from snote_scanner_private.analyses a where scan_id=$1',[first.o.id]);
  for(const format of['v2280',undefined]){const params={...source(first),...(format?{format}:{})},answer=(await f.legacyAnalysis('get',params)).analysis;assert.deepEqual(answer,{documentType:'unclassified',label:'미분류',rotation:0,orientation:'landscape',needsReview:true,plate:null,plateNeedsReview:false,plateStatus:'not-applicable',filename:null});const list=(await f.legacyAnalysis('list',{ids:[first.o.id],...(format?{format}:{})})).analyses;assert.deepEqual(list[first.o.id],answer);}
  assert.deepEqual(await value('select to_jsonb(a)from snote_scanner_private.analyses a where scan_id=$1',[first.o.id]),before);assert.equal((await analysis('get',source(first))).analysis.documentType,INSURANCE);
  for(const format of['v2280',undefined])await denied(()=>f.legacyAnalysis('save',{...source(first),analysis:confirmed(),...(format?{format}:{})}),['22023']);
 });
 await test('old worker and cached four-kind saves cannot replace current insurance without explicit modern reclassification',async()=>{
  const row=await insuranceScan(),before=await value('select to_jsonb(a)from snote_scanner_private.analyses a where scan_id=$1',[row.o.id]);
  const kinds=[['registration','자동차 등록증'],['performance-1','자동차 성능지 1장'],['performance-2','자동차 성능지 2장'],['unclassified','미분류']];
  for(const [documentType,label]of kinds)for(const format of[undefined,'v2280','v2282']){const incoming={documentType,label,rotation:0,orientation:'landscape',needsReview:false};if(documentType==='registration'||documentType==='performance-1')Object.assign(incoming,{plate:'123가4567',plateNeedsReview:false,plateStatus:'ready'});const result=await f.legacyAnalysis('save',{...source(row),analysis:incoming,...(format?{format}:{})});assert.equal(result.analysis.documentType,format==='v2282'?INSURANCE:'unclassified');assert.deepEqual(await value('select to_jsonb(a)from snote_scanner_private.analyses a where scan_id=$1',[row.o.id]),before);}
  const changed=await analysis('save',{...source(row),reclassify:true,analysis:{documentType:'unclassified',label:'미분류',rotation:0,orientation:'landscape',needsReview:true}});assert.equal(changed.analysis.documentType,'unclassified');assert.equal((await analysis('get',source(row))).analysis.documentType,'unclassified');
 });
 await test('reclassify is a strict explicit v2282-save-only flag and cannot be smuggled through read or legacy calls',async()=>{
  for(const reclassify of[false,null,'true',1,{}])await denied(()=>analysis('save',{...source(first),analysis:confirmed(first.analysis.plate),reclassify}),['22023']);
  for(const format of[undefined,'v2280'])await denied(()=>f.legacyAnalysis('save',{...source(first),analysis:classification(),reclassify:true,...(format?{format}:{})}),['22023']);
  await denied(()=>analysis('get',{...source(first),reclassify:true}),['22023']);await denied(()=>analysis('list',{ids:[first.o.id],reclassify:true}),['22023']);
  for(const format of[null,'v2281','v2283',2282,true,{}])await denied(()=>f.legacyAnalysis('get',{...source(first),format}),['22023']);
 });
 await test('the existing four kinds keep their v2280, v2282 and legacy wire policies and canonical document names',async()=>{
  for(const documentType of['registration','performance-1','performance-2','unclassified']){const row=await f.importedScan(documentType,'123가4567'),current=(await analysis('get',source(row))).analysis,old=(await f.legacyAnalysis('get',source(row))).analysis,v2280=(await f.legacyAnalysis('get',{...source(row),format:'v2280'})).analysis;assert.equal(current.documentType,documentType);assert.deepEqual(current,v2280);if(documentType==='registration'){assert.match(current.filename,/^자동차등록증/);assert.match(old.filename,/^스캔-/);}else if(documentType==='performance-1'){assert.match(current.filename,/^성능기록부 1장/);assert.equal(old.plateStatus,'not-applicable');}else{assert.equal(current.plateStatus,'not-applicable');assert.equal(current.filename,null);}}
 });
 await test('insurance never exposes a forward or dealer document slot even when the vehicle plate is an exact match',async()=>{
  await cars([{id:'target',plate:'123가4567'}]);const row=await insuranceScan();const item=(await f.transfer('list',{items:[{id:row.o.id,revision:1}]})).items[0];assert.deepEqual(item,{id:row.o.id,revision:1,documentType:'unclassified',group:null,plate:null,dealerName:null,status:'not-applicable',targetOwnerId:null,carId:null});
  const candidates=await f.importList();assert(!candidates.candidates.some(candidate=>candidate.id===row.o.id));await denied(()=>f.importPrepare({...row,documentType:'registration',plate:'123가4567'}),['40001']);
  await denied(()=>f.transfer('prepare',{id:row.o.id,revision:1,requestId:randomUUID(),targetOwnerId:OWNER,carId:'target',documentType:'registration',plate:'123가4567'}),['40001']);
  const legacy=await f.importedScan('performance-2','123가4567');assert((await f.importList()).candidates.some(candidate=>candidate.id===legacy.o.id));await analysis('save',{...source(legacy),analysis:confirmed()});assert(!(await f.importList()).candidates.some(candidate=>candidate.id===legacy.o.id));await denied(()=>f.importPrepare(legacy),['40001']);
 });
 await test('current insurance blocks cached legacy draft preparation and reclassification during copy blocks finish',async()=>{
  await cars([{id:'legacy-guard',plate:'34나5678'}]);const row=await insuranceScan(confirmed('34나5678'));
  const payload={draftId:row.p.requestId,sha256:row.p.sha256,mimeType:row.p.mimeType,size:row.p.size,width:row.p.width,height:row.p.height,documentType:'performance-2',plate:'34나5678',filename:row.p.filename};
  for(const sha256 of[row.p.sha256,'b'.repeat(64)])await denied(()=>f.link('prepare',{...payload,sha256}),['40001']);assert.equal(await value('select count(*)::int from snote_scanner_private.vehicle_links where draft_id=$1',[row.p.requestId]),0);
  const changing=await f.importedScan('performance-2','34나5678');assert.equal(changing.receipt.status,'prepared');await f.copy(changing.receipt.plan);await analysis('save',{...source(changing),analysis:confirmed('34나5678')});
  await denied(()=>f.link('finish',{draftId:changing.p.requestId,sha256:changing.p.sha256}),['40001']);await denied(async()=>f.link('prepare',(await db.query('select source from snote_scanner_private.vehicle_links where draft_id=$1',[changing.p.requestId])).rows[0].source),['40001']);assert.equal(await value("select count(*)::int from public.zc_media where car_id='legacy-guard'"),0);
  const stale=await insuranceScan(confirmed('34나5678'));await db.query('update snote_scanner_private.analyses set source_sha256=$1 where scan_id=$2',['c'.repeat(64),stale.o.id]);const stalePayload={...payload,draftId:stale.p.requestId};assert.equal((await f.link('prepare',stalePayload)).status,'prepared');await db.query('update snote_scanner_private.analyses set source_sha256=$1 where scan_id=$2',[stale.p.sha256,stale.o.id]);await denied(()=>f.link('prepare',stalePayload),['40001']);
 });
 await test('insurance reclassification never removes vehicle media already attached before that classification',async()=>{
  await cars([{id:'previously-linked',plate:'56다7890'}]);const row=await f.importedScan('performance-2','56다7890');assert.equal(row.receipt.status,'prepared');await f.copy(row.receipt.plan);assert.equal((await f.link('finish',{draftId:row.p.requestId,sha256:row.p.sha256})).status,'linked');
  const before=await value('select jsonb_agg(to_jsonb(m)order by id)from public.zc_media m');await analysis('save',{...source(row),analysis:confirmed('56다7890')});await denied(()=>f.link('finish',{draftId:row.p.requestId,sha256:row.p.sha256}),['40001']);assert.deepEqual(await value('select jsonb_agg(to_jsonb(m)order by id)from public.zc_media m'),before);assert.equal((await f.link('status',{draftId:row.p.requestId,sha256:row.p.sha256})).status,'linked');
 });
 await test('office role, live session, company and immutable source revision/hash remain required for insurance metadata',async()=>{
  await denied(()=>analysis('get',source(first),OWNER));await denied(()=>analysis('get',source(first),ACCOUNTANT,FOREIGN));await denied(()=>analysis('get',source(first),ACCOUNTANT,COMPANY,{session:randomUUID()}));
  for(const patch of[{id:randomUUID()},{revision:2},{sha256:'b'.repeat(64)}])await denied(()=>analysis('get',{...source(first),...patch}),['40001']);
  const session=f.sessions.get(ACCOUNTANT);await db.query("update auth.sessions set not_after=clock_timestamp()-interval'1 minute' where id=$1",[session]);await denied(()=>analysis('get',source(first)));await db.query('update auth.sessions set not_after=null where id=$1',[session]);
  const row=await insuranceScan();await f.act('delete',{id:row.o.id,expectedRevision:1,requestId:randomUUID()});await denied(()=>analysis('get',source(row)),['40001']);assert.deepEqual((await analysis('list',{ids:[row.o.id]})).analyses,{});
 });
 await test('reapplying the insurance migration preserves every existing scan, upload ACK, analysis and transfer/import receipt',async()=>{
  const snapshot=()=>value("select jsonb_build_object('scans',(select jsonb_agg(to_jsonb(x)order by id)from snote_scanner_private.scans x),'requests',(select jsonb_agg(to_jsonb(x)order by id)from snote_scanner_private.requests x),'analyses',(select jsonb_agg(to_jsonb(x)order by scan_id)from snote_scanner_private.analyses x),'officeTransfers',(select jsonb_agg(to_jsonb(x)order by id)from snote_scanner_private.transfer_requests x),'dealerImports',(select jsonb_agg(to_jsonb(x)order by id)from snote_scanner_vehicle_private.imports x),'media',(select jsonb_agg(to_jsonb(x)order by id)from public.zc_media x))");const before=await snapshot();await db.exec(SQL);assert.deepEqual(await snapshot(),before);assert.deepEqual(await f.insuranceSnapshot(),f.insuranceBefore);
 });
 const failed=checks.filter(check=>!check.passed).length,result={ok:failed===0,passed:checks.length-failed,failed,checks,migration:FILE,sha256:createHash('sha256').update(SQL).digest('hex'),frozenDealerMigrationSha256:'45b2ff38be8ec28958d127a0ab86210dd2445aefca9feaa3c903282ae1d5d0cd',hostedReads:0,hostedWrites:0};
 const out=process.env.SNOTE_INSURANCE_SQL_RESULT||'/workspace/work/scanner-insurance-v2282/sql-results.json';fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({passed:result.passed,failed,sha256:result.sha256}));if(failed)process.exitCode=1;
 }finally{await db.close();}
}
if(require.main===module)main().catch(error=>{console.error({message:error.message,code:error.code,where:error.where,stack:error.stack});process.exitCode=1;});
module.exports={...Dealer,createInsuranceFixture,FILE,SQL};
