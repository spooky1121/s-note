'use strict';
// Real split application, Bravi builder/adapter and Chromium. The four-row
// native catalog, ordinary login and dataset ACKs are synthetic; all HTTP is
// intercepted. This is runtime coverage, not evidence of a complete API export.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const {chromium}=require('./encar/node_modules/playwright');
const {backend,boot,deferred,started,constants}=require('./normal-login.browser.cjs');
const ROOT=path.resolve(__dirname,'..'),OUT=process.env.SNOTE_BRAVI_RUNTIME_ARTIFACT_DIR||path.join(os.tmpdir(),'snote-bravi-runtime-v2339');
fs.mkdirSync(OUT,{recursive:true});
const OTHER='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',ALIAS='cld_'+constants.USER.replaceAll('-','').slice(0,18);
const IDENTITY=['model','make','group','generation','grade','subgrade','taxonomyCatalogRef'];
const CODES=['manufacturer_code','model_group_code','model_code','badge_group_code','badge_code','badge_detail_code'];
const native=(extra={})=>({manufacturer_code:'5',manufacturer_value:'현대',manufacturer_eng_name:'Hyundai Motor',model_group_code:'100',model_group_value:'그랜저',model_group_eng_name:'Grandeur',model_code:'1000',model_value:'더 뉴 그랜저 IG',model_eng_name:'The New Grandeur IG',badge_group_code:'2000',badge_group_value:'가솔린 2.5',badge_group_eng_name:'Gasoline 2.5',badge_code:'3000',badge_value:'프리미엄',badge_eng_name:'Premium',badge_detail_code:'4000',badge_detail_value:'스페셜',badge_detail_eng_name:'Special',listing_count:0,provider_extension:{original:'English source metadata'},...extra});
const input=[native(),native({badge_code:'3001'}),native({badge_group_code:'2001',badge_group_value:'가솔린 3.0',badge_code:null,badge_value:null,badge_detail_code:null,badge_detail_value:null}),native({manufacturer_code:'20',manufacturer_value:'BMW',manufacturer_eng_name:'BMW',model_group_code:'200',model_group_value:'5시리즈',model_code:'2000',model_value:'5시리즈 (G30)'})];
const inputPath=path.join(OUT,'synthetic-native-input.json'),catalogPath=path.join(OUT,'synthetic-vehicle-catalog.json'),manifestPath=path.join(OUT,'synthetic-vehicle-catalog.manifest.json');
fs.writeFileSync(inputPath,JSON.stringify(input));
const build=spawnSync('python3',[path.join(ROOT,'scripts/build-bravi-vehicle-catalog.py'),inputPath,'--expected-total',String(input.length),'--output',catalogPath,'--manifest-output',manifestPath],{encoding:'utf8'});
assert.equal(build.status,0,build.stderr||build.stdout);
const RAW=fs.readFileSync(catalogPath,'utf8'),MANIFEST_RAW=fs.readFileSync(manifestPath,'utf8'),CATALOG=JSON.parse(RAW),MANIFEST=JSON.parse(MANIFEST_RAW);
const metadata={dataset_version:CATALOG.catalogVersion,manifest_sha256:MANIFEST.sha256,entry_count:input.length};
const legacyCar={id:'synthetic-car',moneyUnit:'KRW',ownerId:ALIAS,model:'기존 차량명 원문 유지',make:'이전 제조사',group:'이전 모델',generation:'이전 세대',grade:'이전 등급',subgrade:'이전 세부등급',taxonomyCatalogRef:{datasetVersion:'research-old',researchId:'research-old-reference',savedSourceConditions:{original:'untouched'}},plate:'12가3456',year:2020,km:'10,000',buy:1000000,sell:2000000,status:'판매중'};
const copy=value=>structuredClone(value);
const oldPending='snote-company-taxonomy-pending:research-20261107-v1:'+constants.COMPANY+':'+constants.USER;

async function seedCaches(p,{blocked=false}={}){
 return p.evaluate(async({oldPending,blocked})=>{
  const specs=[
   ['zerocar-office-v13-taxonomy','entries','key',{key:'legacy-fixture',value:'old classification'}],
   ['snote-research-20261107-custom-taxonomy','entries','key',{key:'research-fixture',value:'old custom classification'}],
   ['snote-bravi-20261210-custom-taxonomy','entries','key',{key:'new-manual-sentinel',value:'preserve new manual data'}],
   ['s-note-office-v12-accounts','users','username',{username:'private-account-sentinel',value:'preserve local account'}],
   ['s-note-office-v172-customers','customers','id',{id:'private-customer-sentinel',value:'preserve local customer'}],
   ['s-note-office-v12-files','media','id',{id:'private-photo-sentinel',value:'preserve local photo'}],
   ['snote-login-autofill','credentials',null,{value:'preserve opaque login record'}]
  ];
  for(const[name,store,keyPath,value]of specs){
   const db=await new Promise((resolve,reject)=>{const req=indexedDB.open(name);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(store))req.result.createObjectStore(store,keyPath?{keyPath}:undefined);};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
   await new Promise((resolve,reject)=>{const tx=db.transaction(store,'readwrite');if(keyPath)tx.objectStore(store).put(value);else tx.objectStore(store).put(value,'private-login-sentinel');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
   if(blocked&&name==='zerocar-office-v13-taxonomy')window.__braviBlockedLegacyDb=db;else db.close();
  }
  localStorage.setItem(oldPending,'old pending classification');
  localStorage.setItem('snote-company-taxonomy-pending:bravi-20261210-v1:preserve','new pending sentinel');
  localStorage.setItem('snote-company-taxonomy-pending:research-20261107-v1:not-a-uuid:not-a-uuid','near-match sentinel');
  localStorage.setItem('snote-v2339-accounting-sentinel','private accounting sentinel');
  window.__braviPreservedCarKey=carsStoreKey(currentUser.username);window.__braviPreservedCarBytes=localStorage.getItem(window.__braviPreservedCarKey);
 },{oldPending,blocked});
}
async function inspectCaches(p){
 return p.evaluate(async oldPending=>{
  const names=(await indexedDB.databases()).map(row=>row.name),records={};
  for(const[name,store,key]of[['snote-bravi-20261210-custom-taxonomy','entries','new-manual-sentinel'],['s-note-office-v12-accounts','users','private-account-sentinel'],['s-note-office-v172-customers','customers','private-customer-sentinel'],['s-note-office-v12-files','media','private-photo-sentinel'],['snote-login-autofill','credentials','private-login-sentinel']]){
   if(!names.includes(name)){records[name]=null;continue;}
   const db=await new Promise((resolve,reject)=>{const req=indexedDB.open(name);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
   records[name]=await new Promise((resolve,reject)=>{const req=db.transaction(store).objectStore(store).get(key);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});db.close();
  }
  return{oldDatabases:names.filter(name=>['zerocar-office-v13-taxonomy','snote-research-20261107-custom-taxonomy'].includes(name)).sort(),oldPending:localStorage.getItem(oldPending),protected:{records,newPending:localStorage.getItem('snote-company-taxonomy-pending:bravi-20261210-v1:preserve'),nearMatch:localStorage.getItem('snote-company-taxonomy-pending:research-20261107-v1:not-a-uuid:not-a-uuid'),accounting:localStorage.getItem('snote-v2339-accounting-sentinel'),cars:localStorage.getItem(window.__braviPreservedCarKey)}};
 },oldPending);
}

async function begin(browser,label,{holdManifest=null,holdCatalog=null}={}){
 const state=backend(),read=state.from,rpc=state.rpc;state.cars=[copy(legacyCar)];state.revision=0;state.writes=[];state.manifestResponses=[];
 state.from=async(label,input)=>{
  if(input.table!=='zc_datasets')return read(label,input);
  const rows=[{company_id:constants.COMPANY,dataset:'cars',owner_id:constants.USER,payload:copy(state.cars),revision:state.revision},{company_id:constants.COMPANY,dataset:'covers',owner_id:constants.USER,payload:{},revision:0}].filter(row=>Object.entries(input.filters||{}).every(([key,value])=>Array.isArray(value)?value.includes(row[key]):row[key]===value));
  return{data:input.single?(rows[0]||null):rows,error:null};
 };
 state.rpc=async(label,input)=>{
  const ordinary=rpc(label,input);
  if(input.name==='snote_vehicle_catalog_manifest'){
   assert.deepEqual(input.args,{});if(holdManifest){holdManifest.started.resolve();await holdManifest.release.promise;}
   state.manifestResponses.push(copy(metadata));return{data:copy(metadata),error:null};
  }
  assert(!/snote_research_vehicle_catalog_list|snote_vehicle_taxonomy_list/.test(input.name),'Opening must never read the former catalogs');
  if(input.name==='snote_company_purchase_rows')return{data:{companyId:constants.COMPANY,datasets:[{dataset:'cars',ownerId:constants.USER,payload:copy(state.cars),revision:state.revision},{dataset:'covers',ownerId:constants.USER,payload:{},revision:0}],owners:[{id:constants.USER,name:'가상 딜러',active:true,memberExists:true}]},error:null};
  if(input.name==='zc_write_dataset'){
   assert.equal(input.args.p_dataset,'cars');assert.equal(input.args.p_company,constants.COMPANY);assert.equal(input.args.p_owner,constants.USER);assert.equal(input.args.p_expected,state.revision);
   state.cars=copy(input.args.p_payload);state.writes.push(copy(input.args));return{data:++state.revision,error:null};
  }
  return ordinary;
 };
 const f=await boot(browser,state,label),p=f.page;let catalogRequests=0,manifestRequests=0;
 await p.route('**/assets/vehicle-catalog.json*',async route=>{catalogRequests++;if(holdCatalog){holdCatalog.started.resolve();await holdCatalog.release.promise;}return route.fulfill({contentType:'application/json',body:RAW});});
 await p.route('**/assets/vehicle-catalog.manifest.json*',route=>{manifestRequests++;return route.fulfill({contentType:'application/json',body:MANIFEST_RAW});});
 await f.login();await f.ready();await p.waitForFunction(()=>!__normalState.busy);
 return{f,p,state,requests:()=>({catalog:catalogRequests,manifest:manifestRequests})};
}
async function openAdd(p){await p.evaluate(()=>Promise.race([Promise.resolve(openAdd()),new Promise((_,reject)=>setTimeout(()=>reject(Error('Registration catalog opening did not settle')),5000))]));await p.locator('#overlay.open').waitFor();await p.evaluate(()=>snote220RefreshTaxonomy());}
async function choose(p,id){
 const row=CATALOG.records.find(row=>row.id===id);
 for(const [field,value]of[['make',row.manufacturer_value],['group',row.model_group_value],['generation',row.model_value]])await p.locator('#new-'+field).selectOption(value);
 await p.locator('#new-grade').selectOption(id);return row;
}
async function register(p,state,id,index){
 await openAdd(p);const source=await choose(p,id),plate='91가'+String(index).padStart(4,'0');
 await p.locator('#new-plate').fill(plate);await p.locator('#new-year').fill('2025');await p.locator('#new-km').fill('1000');await p.locator('#new-purchase-date').fill('2026-11-01');
 await p.locator('#purchase-registration-next').click();await p.locator('#new-buy').fill('1000000');await p.locator('#new-sell').fill('1500000');await p.locator('#purchase-registration-next').click();
 const preview=await p.locator('#new-visual-preview').textContent();assert(!/bravi-[a-f0-9]{24}/.test(preview));
 await p.locator('#overlay [type=submit]').click();await p.locator('#overlay.open').waitFor({state:'hidden'});await p.locator('#snote-purchase-registration-success').waitFor({state:'visible'});await p.locator('#snote-purchase-registration-success').waitFor({state:'hidden'});
 const saved=state.cars.find(car=>car.plate===plate);assert(saved,'A synthetic server ACK must contain the registered vehicle');
 assert.equal(saved.taxonomyCatalogRef.researchId,id);assert.equal(saved.taxonomyCatalogRef.datasetVersion,CATALOG.catalogVersion);
 for(const code of CODES)assert.equal(saved.taxonomyCatalogRef[code],source[code]);
 assert.deepEqual(saved.taxonomyCatalogRef.sourceRecord,Object.fromEntries(Object.entries(source).filter(([key])=>!['id','researchId'].includes(key))),'All original native labels, English names and extension fields must persist');
 return saved;
}

(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'}),results=[];
 try{
  {
   const {f,p,state,requests}=await begin(browser,'new-only');try{
    assert.equal(await p.evaluate(()=>!!window.SnoteVehicleCatalog),false);assert.deepEqual(requests(),{catalog:0,manifest:0});assert(!state.rpcCalls.some(row=>/catalog|vehicle_taxonomy/.test(row.name)));
    const initial=await p.evaluate(()=>performance.getEntriesByType('resource').map(row=>new URL(row.name).pathname));assert(!initial.some(url=>/vehicle-catalog|vehicle-taxonomy-(ui|store)/.test(url)));
    await seedCaches(p);const cachesBefore=await inspectCaches(p);
    await p.evaluate(()=>{const old={id:'private-legacy',make:'이전 제조사',group:'이전 모델',model:'이전 세대',grade:'이전 등급'};vehicleTaxonomy=[old];window.snoteVehicleTaxonomyRows=()=>[old];});
    await openAdd(p);
    const cachesAfter=await inspectCaches(p);assert.deepEqual(cachesAfter.oldDatabases,[]);assert.equal(cachesAfter.oldPending,null);assert.deepEqual(cachesAfter.protected,cachesBefore.protected,'Taxonomy cleanup must preserve vehicle/account/customer/photo/login/accounting/new manual bytes');
    assert.equal(await p.evaluate(()=>domesticTaxonomy().length),input.length);assert.equal(await p.evaluate(()=>domesticTaxonomy().every(row=>row.id.startsWith('bravi-'))),true);
    assert.equal(await p.locator('#new-make option[value="이전 제조사"]').count(),0);assert.equal(await p.evaluate(()=>!!window.snoteLoadVehicleTaxonomy),false);
    const pair=CATALOG.records.filter(row=>row.badge_code==='3000'||row.badge_code==='3001').filter(row=>row.manufacturer_code==='5');assert.equal(pair.length,2);
    await choose(p,pair[0].id);const options=await p.locator('#new-grade option').evaluateAll(rows=>rows.map(row=>({value:row.value,text:row.textContent})));
    const a=options.find(row=>row.value===pair[0].id),b=options.find(row=>row.value===pair[1].id);assert(a&&b);for(const option of[a,b]){assert.match(option.text,/가솔린 2\.5/);assert.match(option.text,/프리미엄/);assert.match(option.text,/스페셜/);assert(!/bravi-[a-f0-9]{24}|3000|3001/.test(option.text));}
    await p.evaluate(()=>closeAdd());
    const before=copy(state.cars[0]);await p.evaluate(()=>openVehicle('synthetic-car'));await p.locator('#vehicle-overlay.open').waitFor();assert.deepEqual(await p.evaluate(()=>Object.fromEntries(['model','make','group','generation','grade','subgrade','taxonomyCatalogRef'].map(key=>[key,getDetailModel()[key]]))),Object.fromEntries(IDENTITY.map(key=>[key,before[key]])));
    await p.locator('#detail-sell').fill('2345678');await p.locator('#design-vehicle-primary[data-action="save"]').click();await p.locator('#vehicle-overlay.open').waitFor({state:'hidden'});
    const savedLegacy=await p.evaluate(raw=>SnoteMoney.car(raw),state.cars[0]);for(const key of IDENTITY)assert.deepEqual(savedLegacy[key],before[key],'Price-only save changed '+key);assert.equal(savedLegacy.sell,2345678);
    const first=await register(p,state,pair[0].id,1001),second=await register(p,state,pair[1].id,1002);assert.notEqual(first.taxonomyCatalogRef.researchId,second.taxonomyCatalogRef.researchId);assert.equal(first.grade,second.grade);
    const metadataCalls=state.rpcCalls.filter(row=>row.name==='snote_vehicle_catalog_manifest');assert.equal(metadataCalls.length,1,'Successful scope metadata checks must coalesce');assert.deepEqual(Object.keys(state.manifestResponses[0]).sort(),['dataset_version','entry_count','manifest_sha256']);assert.deepEqual(requests(),{catalog:1,manifest:1});
    assert(!state.rpcCalls.some(row=>/taxonomy_upsert/.test(row.name)));results.push('lazy normal login; Bravi-only choices; duplicate labels retain IDs; original refs survive price-only ACK; native codes/English fields survive two registration ACKs');
   }finally{await f.finish();}
  }
  {
   const {f,p}=await begin(browser,'invalid-manifest');try{
    await seedCaches(p);const before=await inspectCaches(p);
    await p.route('**/assets/vehicle-catalog.manifest.json*',route=>route.fulfill({status:404,contentType:'application/json',body:'{}'}));
    assert.equal(await p.evaluate(()=>snote2184EnsureCatalog().then(()=>false,()=>true)),true);
    assert.deepEqual(await inspectCaches(p),before,'Missing/invalid Bravi manifest must never trigger old taxonomy cleanup');assert.equal(await p.evaluate(()=>snote2339TaxonomyCleanupDone),false);results.push('failed Bravi validation leaves old taxonomy and all private cache bytes intact');
   }finally{await f.finish();}
  }
  {
   const {f,p}=await begin(browser,'blocked-cleanup');try{
    await seedCaches(p,{blocked:true});await openAdd(p);assert.equal(await p.evaluate(()=>snote2339TaxonomyCleanupDone),false,'A blocked old database deletion must not mark cleanup complete');
    await p.evaluate(()=>{closeAdd();__braviBlockedLegacyDb.close();__braviBlockedLegacyDb=null;});await p.waitForFunction(async()=>!(await indexedDB.databases()).some(db=>db.name==='zerocar-office-v13-taxonomy'));await openAdd(p);
    assert.equal(await p.evaluate(()=>snote2339TaxonomyCleanupDone),true);assert.deepEqual((await inspectCaches(p)).oldDatabases,[]);await p.evaluate(()=>closeAdd());results.push('blocked old cache deletion keeps registration usable and retries successfully on the next open');
   }finally{await p.evaluate(()=>window.__braviBlockedLegacyDb?.close()).catch(()=>{});await f.finish();}
  }
  for(const stop of['close','route','company']){
   const hold={started:deferred(),release:deferred()},{f,p,state}=await begin(browser,'late-json-'+stop,{holdCatalog:hold});try{
    await p.evaluate(()=>{navigate('buy');window.__braviColdOpen=openAdd();});await started(hold.started,'Bravi JSON');
    if(stop==='close')await p.evaluate(()=>closeAdd());if(stop==='route')await p.evaluate(()=>navigate('settings'));if(stop==='company')await p.evaluate(other=>{const s=__normalState;s.company={id:other,name:'다른 합성 상사'};s.members=s.members.map(row=>({...row,company_id:other}));},OTHER);
    hold.release.resolve();assert.equal(await p.evaluate(()=>__braviColdOpen),false);assert.equal(await p.locator('#overlay').evaluate(el=>el.classList.contains('open')),false);assert(!state.rpcCalls.some(row=>row.name==='snote_vehicle_catalog_manifest'));
    assert.equal(await p.evaluate(()=>domesticTaxonomy().length),input.length);results.push('delayed JSON cannot reopen registration or start metadata after '+stop);
   }finally{hold.release.resolve();await f.finish();}
  }
  {
   const hold={started:deferred(),release:deferred()},{f,p,state}=await begin(browser,'late-metadata',{holdManifest:hold});try{
    await p.evaluate(()=>{window.__braviMetadata=snote220RefreshTaxonomy();});await started(hold.started,'metadata RPC');
    await p.evaluate(other=>{const s=__normalState;s.company={id:other,name:'다른 합성 상사'};s.members=s.members.map(row=>({...row,company_id:other}));},OTHER);
    hold.release.resolve();assert.equal(await p.evaluate(()=>__braviMetadata),undefined);assert.equal(await p.locator('#overlay').evaluate(el=>el.classList.contains('open')),false);assert.equal(state.manifestResponses.length,1);
    assert.equal(await p.evaluate(()=>domesticTaxonomy().every(row=>row.id.startsWith('bravi-'))),true);
    await p.evaluate(company=>{const s=__normalState;s.company={id:company,name:'원래 합성 상사'};s.members=s.members.map(row=>({...row,company_id:company}));},constants.COMPANY);await p.evaluate(()=>snote220RefreshTaxonomy());assert.equal(state.manifestResponses.length,2,'A stale metadata response must not populate the verified scope cache');results.push('late metadata is rejected by the company context fence and cannot populate the verified cache');
   }finally{hold.release.resolve();await f.finish();}
  }
  fs.writeFileSync(path.join(OUT,'receipt.json'),JSON.stringify({ok:true,syntheticOnly:true,completeApiExportVerified:false,productionRequests:0,syntheticRows:input.length,results},null,2)+'\n');for(const result of results)console.log('PASS '+result);
 }finally{await browser.close();}
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
