'use strict';
// Applied pre-v2302 scanner migrations plus this narrow migration only.
// Isolated PostgreSQL; all accounts, OCR metadata and objects are synthetic.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const Base=require('./scanner-document-transfer.sql.cjs');
const {COMPANY,FOREIGN,ACCOUNTANT,OWNER}=Base;
const FILE='20261205125728_scanner_performance_second_page_plate.sql';
const sql=()=>fs.readFileSync(path.join(__dirname,'../supabase/migrations',FILE),'utf8');
const metadata=(plate='123가4567',patch={})=>({documentType:'performance-2',label:'자동차 성능지 2장',rotation:0,orientation:'portrait',needsReview:false,plate,plateNeedsReview:!plate,plateStatus:plate?'ready':'review',...patch});
const denied=(operation,codes=['22023'])=>assert.rejects(operation,error=>codes.includes(error.code));
async function createPage2Fixture(){
 const f=await Base.createTransferFixture();await f.db.exec(sql());
 const modern=(action,payload={},...rest)=>f.legacyAnalysis(action,{...payload,format:'v2302'},...rest);
 return{...f,modern};
}
async function run(){
 const f=await Base.createTransferFixture(),{db,value,saved}=f,checks=[];
 const check=async(name,operation)=>{await operation();checks.push({name,passed:true});console.log('PASS '+name);};
 const modern=(action,payload={},...rest)=>f.legacyAnalysis(action,{...payload,format:'v2302'},...rest);
 const source=row=>({id:row.o.id,revision:1,sha256:row.p.sha256});
 const day=row=>new Date(Date.parse(row.result.item.createdAt)+9*60*60*1000).toISOString().slice(0,10);
 const state=()=>value("select jsonb_build_object('scans',(select jsonb_agg(to_jsonb(s)order by id)from snote_scanner_private.scans s),'analyses',(select jsonb_agg(to_jsonb(a)order by scan_id)from snote_scanner_private.analyses a),'objects',(select jsonb_agg(to_jsonb(o)order by name)from storage.objects o),'links',(select count(*) from snote_scanner_private.vehicle_links),'transfers',(select count(*) from snote_scanner_private.transfer_requests))");
 const signatures=()=>value("select jsonb_object_agg(p.proname||'('||pg_get_function_identity_arguments(p.oid)||')',jsonb_build_object('acl',p.proacl,'securityDefiner',p.prosecdef,'config',p.proconfig)) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='snote_scanner_private' and p.proname in('analysis_action','analysis_response','analysis_value','document_filename')");
 try{
  const old=await saved('performance-2',null),first=await saved('performance-1','88나9999'),before=await state(),permissions=await signatures();
  await db.exec(sql());
  await check('new migration preserves existing scans, page-two legacy metadata, stored objects, links and private grants',async()=>{
   assert.deepEqual(await state(),before);assert.deepEqual(await signatures(),permissions);
   assert.equal((await modern('get',source(old))).analysis.plateStatus,'not-applicable');
   assert.equal((await f.analysis('get',source(first))).analysis.plate,'88나9999');
   for(const role of['anon','authenticated','service_role'])for(const operation of['SELECT','INSERT','UPDATE','DELETE'])assert.equal(await value('select has_table_privilege($1,$2,$3)',[role,'snote_scanner_private.analyses',operation]),false);
  });
  let page;
  await check('page-two plate and canonical Seoul/MIME filename survive save, independent get and list without changing original upload ACK',async()=>{
   page=await saved('performance-2',null);const originalAck=(await f.act('status',{requestId:page.p.requestId})).item;
   const a=(await modern('save',{...source(page),analysis:metadata()})).analysis;
   assert.equal(a.plate,'123가4567');assert.equal(a.plateStatus,'ready');assert.equal(a.filename,'성능기록부 2장123가4567(스캔'+day(page)+').png');
   assert.deepEqual((await modern('get',source(page))).analysis,a);assert.deepEqual((await modern('list',{ids:[page.o.id]})).analyses[page.o.id],a);
   assert.deepEqual((await f.act('status',{requestId:page.p.requestId})).item,originalAck);
  });
  await check('old v2280 and unversioned callers receive legacy page-two metadata without altering stored plate',async()=>{
   const raw=(await modern('get',source(page))).analysis;
   for(const read of[f.analysis,f.legacyAnalysis]){
    const a=(await read('get',source(page))).analysis;
    assert.equal(a.plate,null);assert.equal(a.plateNeedsReview,false);assert.equal(a.plateStatus,'not-applicable');assert.equal(a.filename,null);
    assert.deepEqual((await read('list',{ids:[page.o.id]})).analyses[page.o.id],a);
   }
   assert.deepEqual((await modern('get',source(page))).analysis,raw);
  });
  await check('legacy classification-only or not-applicable writes cannot erase a confirmed page-two plate',async()=>{
   const before=(await modern('get',source(page))).analysis;
   const basic={documentType:'performance-2',label:'자동차 성능지 2장',rotation:0,orientation:'portrait',needsReview:false};
   for(const read of[f.analysis,f.legacyAnalysis])for(const analysis of[basic,{...basic,plate:null,plateNeedsReview:false,plateStatus:'not-applicable',filename:null}]){
    const legacy=(await read('save',{...source(page),analysis})).analysis;assert.equal(legacy.plateStatus,'not-applicable');
    assert.deepEqual((await modern('get',source(page))).analysis,before);
   }
  });
  await check('only v2302 may write numbered page-two metadata; malformed plates, filenames and non-numbered documents stay rejected',async()=>{
   await denied(()=>f.analysis('save',{...source(page),analysis:metadata()}));await denied(()=>f.legacyAnalysis('save',{...source(page),analysis:metadata()}));
   for(const analysis of[metadata('invalid'),metadata('123가4567',{filename:'arbitrary.jpg'}),metadata('123가4567',{plateNeedsReview:true}),metadata(null,{plateNeedsReview:false}),metadata(null,{plateStatus:'not-applicable',plateNeedsReview:false}),metadata('123가4567',{documentType:'unclassified',label:'미분류'}),metadata(null,{documentType:'registration',label:'자동차 등록증',plateStatus:'not-applicable',plateNeedsReview:false})])await denied(()=>modern('save',{...source(page),analysis}));
   for(const format of[null,'v2301','v2303',2302,{},true])await denied(()=>f.legacyAnalysis('get',{...source(page),format}));
  });
  await check('a conflicting confirmed plate for the same immutable page becomes review instead of silently replacing the first plate',async()=>{
   const conflict=(await modern('save',{...source(page),analysis:metadata('45나6789')})).analysis;
   assert.equal(conflict.plate,null);assert.equal(conflict.filename,null);assert.equal(conflict.plateNeedsReview,true);assert.equal(conflict.plateStatus,'review');
   assert.deepEqual((await modern('get',source(page))).analysis,conflict);
  });
  await check('new page-two classification without plate is review while legacy unnumbered classifications stay compatible',async()=>{
   const row=await saved('performance-2',null),basic={documentType:'performance-2',label:'자동차 성능지 2장',rotation:0,orientation:'portrait',needsReview:false};
   const a=(await modern('save',{...source(row),analysis:basic})).analysis;assert.equal(a.plateStatus,'review');assert.equal(a.plateNeedsReview,true);assert.equal(a.plate,null);
   const legacy=(await f.analysis('get',source(row))).analysis;assert.equal(legacy.plateStatus,'not-applicable');assert.equal(legacy.plateNeedsReview,false);
  });
  await check('actor, company, session, deleted-source and revision checks are unchanged',async()=>{
   await denied(()=>modern('get',source(page),ACCOUNTANT,FOREIGN),['42501','40001']);await denied(()=>modern('get',source(page),OWNER),['42501']);
   await denied(()=>modern('get',source(page),ACCOUNTANT,COMPANY,{session:randomUUID()}),['42501']);
   await denied(()=>modern('get',{...source(page),revision:2}),['40001']);await denied(()=>modern('get',{...source(page),sha256:'f'.repeat(64)}),['40001']);
   const row=await saved('performance-2',null);await f.act('delete',{id:row.o.id,expectedRevision:1,requestId:randomUUID()});await denied(()=>modern('get',source(row)),['40001']);
  });
  await check('page-two filenames preserve all supported MIME extensions and the Korean midnight boundary',async()=>{
   for(const[mimeType,extension]of[['image/jpeg','jpg'],['image/png','png'],['image/webp','webp']]){
    const row=await saved('performance-2',null,{mimeType});const a=(await modern('save',{...source(row),analysis:metadata('서울2나1234')})).analysis;
    assert.equal(a.filename,'성능기록부 2장서울2나1234(스캔'+day(row)+').'+extension);
    assert.equal(await value("select snote_scanner_private.document_filename(jsonb_populate_record(s,jsonb_build_object('created_at','2026-12-05T15:00:00Z')),'performance-2','서울2나1234') from snote_scanner_private.scans s where id=$1",[row.o.id]),'성능기록부 2장서울2나1234(스캔2026-12-06).'+extension);
   }
  });
  await check('migration repeat does not rewrite metadata, originals, vehicle links or existing function permissions',async()=>{
   const before=await state();await db.exec(sql());assert.deepEqual(await state(),before);assert.deepEqual(await signatures(),permissions);
  });
  const result={passed:checks.length,failed:0,migration:FILE,syntheticOnly:true,productionMutations:0,heldUnappliedMigrationsIncluded:false,checks};
  const out=process.env.SNOTE_PAGE2_SQL_RESULT||'/workspace/work/scanner-page2-v2302/sql-results.json';fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({passed:checks.length,failed:0,migration:FILE}));
 }finally{await db.close();}
}
if(require.main===module)run().catch(error=>{console.error({message:error.message,code:error.code,where:error.where,stack:error.stack});process.exitCode=1;});
module.exports={...Base,createPage2Fixture,FILE,SQL:sql};
