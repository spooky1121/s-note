'use strict';
// Execute the shipped cloud projection/navigation block with isolated identities.
// Source rows, metadata and all UI navigation are synthetic; no backend exists.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {JSDOM}=require('./encar/node_modules/jsdom'),priorities=require('../assets/home-priorities.js');
const ROOT=path.resolve(__dirname,'..'),cloud=fs.readFileSync(path.join(ROOT,'snote-app-cloud.js'),'utf8'),core=fs.readFileSync(path.join(ROOT,'snote-app-core.js'),'utf8');
function between(source,start,end){const first=source.indexOf(start),last=source.indexOf(end,first);assert(first>=0&&last>first,start);return source.slice(first,last);}
const end="window.addEventListener('snote:route-changed',snote262RenderTaskFilter);",first=cloud.indexOf('function snote262WorkIdentity(){'),last=cloud.indexOf(end,first);assert(first>=0&&last>first);
const source=cloud.slice(first,last+end.length),income=between(core,'function snote135IncomeComplete(car){','function snote221IncomeButton('),date=between(core,'function snotePurchaseDateSortKey(value){','/* Reconcile list projections');
const plain=value=>JSON.parse(JSON.stringify(value)),car=(patch={})=>({id:'car-A',ownerId:'dealer-A',model:'가상 차량',plate:'123가4567',status:'판매중',purchaseAt:'2026-08-01',...patch});
function deferred(){let resolve;const promise=new Promise(done=>resolve=done);return{promise,resolve};}
function fixture(t,{role='dealer',rows=[car()],navigation=null}={}){
 const dom=new JSDOM('<!doctype html><main id="list-screen"><input id="list-search" value="원래 검색"><select id="list-filter"><option selected>전체</option><option>계약중</option></select><input id="sales-month" value="2026-10"><input id="list-sort" value="purchase-desc"><input id="list-page" value="3"></main><section id="alt-screen"></section>'),document=dom.window.document;t.after(()=>dom.window.close());
 const events=new Map(),calls={navigation:[],open:[],render:0,alternate:0,requests:0,writes:0};
 const dashboard={key:'dashboard-key',loading:false,locked:false},purchase={key:'company-A/session-A',ready:true,role},state={companyReady:true};
 const forbidden=()=>{calls.requests++;throw Error('Priority projections must not request backend data');};
 const carScopes=new WeakMap();for(const row of rows)carScopes.set(row,{companyId:'company-A',ownerId:row.ownerId,carId:String(row.id),epoch:11});
 class Clock extends Date{constructor(...args){super(...(args.length?args:['2026-11-29T03:00:00Z']));}static now(){return Date.parse('2026-11-29T03:00:00Z');}}
 const c={document,Date:Clock,Intl,currentUser:{username:role==='accountant'?'accountant-A':'dealer-A',role},route:'dashboard',cars:rows,S:{ready:true,loading:false,conflict:false,saving:false,queue:new Set(),company:{id:'company-A'},carScopes,client:{from:forbidden,rpc:()=>{calls.writes++;throw Error('Read-only priority flow must not write');}}},cloudPendingWrites:new Map(),snoteNavigationSession:1,snote220CatalogEpoch:11,snoteServerMediaEpoch:7,snote174VehicleDocumentSnapshot:null,SNOTE174_DOCUMENT_GROUPS:new Set(['registration','inspection1','inspection2']),SnoteHomePriorities:priorities,
  snoteCompanyPurchaseContext:()=>purchase,snoteCompanyPurchaseIsReady:()=>state.companyReady,snoteCompanyPurchaseBridge:{carAllowed:row=>row.allowed!==false},snoteHomeDashboardContext:()=>dashboard,byId:id=>document.getElementById(id),renderCars:()=>calls.render++,buildAlt:()=>calls.alternate++,openVehicle:id=>calls.open.push(id),fetch:forbidden,
  addEventListener:(name,handler)=>{if(!events.has(name))events.set(name,[]);events.get(name).push(handler);}};c.window=c;
 c.navigate=page=>{calls.navigation.push(page);const value=navigation?navigation(page,c):true,commit=ok=>{if(ok===true){c.route=page;c.snoteWorkPriorityFilter.navigationCommitted(page);}return ok;};return value&&typeof value.then==='function'?value.then(commit):commit(value);};
 vm.createContext(c);vm.runInContext(income+'\n'+date+'\n'+source,c);
 const snapshot=(patch={})=>{c.snote174VehicleDocumentSnapshot={complete:true,requestEpoch:7,current:()=>true,documentRows:[],...patch};return c.snote174VehicleDocumentSnapshot;};
 const projection=()=>c.snoteHomePrioritySources(dashboard),tasks=()=>priorities.project(projection()),task=kind=>tasks().find(value=>value.kind===kind),controls=()=>['list-search','list-filter','sales-month','list-sort','list-page'].map(id=>document.getElementById(id).value);
 return{c,document,dashboard,purchase,state,calls,snapshot,projection,tasks,task,controls,emit:name=>{for(const callback of events.get(name)||[])callback();},open:(kind,target)=>c.snoteOpenHomePriorityTask(kind,dashboard.key,target)};
}
test('readiness and authority failures remain unknown while a verified empty inventory is a real zero',t=>{
 const f=fixture(t,{rows:[]});assert.equal(f.task('contract-progress').count,0);assert.equal(f.task('long-inventory').count,0);assert.equal(f.task('customer-input').count,null);
 for(const change of [()=>f.purchase.ready=false,()=>f.c.S.loading=true,()=>f.c.S.ready=false,()=>f.dashboard.loading=true,()=>f.dashboard.locked=true,()=>f.purchase.role='accountant']){
  f.purchase.ready=true;f.purchase.role='dealer';f.c.S.ready=true;f.c.S.loading=false;f.dashboard.loading=false;f.dashboard.locked=false;change();assert.equal(f.task('contract-progress').count,null);assert.equal(f.task('long-inventory').count,null);
 }
 assert.equal(f.c.snoteHomePrioritySources({key:'stale-dashboard'}),null);f.c.currentUser=null;assert.equal(f.projection(),null);assert.equal(f.calls.requests,0);assert.equal(f.calls.writes,0);
});
test('dealer projection contains only owned minimal rows and never requests customer intake to fill an unavailable card',async t=>{
 const f=fixture(t,{rows:[car({status:'계약중',customerName:'private customer',customerPhone:'private phone',contractData:{secret:'private document'}}),car({id:'other',ownerId:'dealer-B',status:'계약중'})]});const projected=f.projection();assert.deepEqual(plain(projected.vehicles.rows).map(value=>value.id),['car-A']);assert(!JSON.stringify(projected).includes('private'));assert.equal(f.task('contract-progress').count,1);assert.equal(f.task('customer-input').state,'unavailable');assert.equal(f.task('customer-input').count,null);assert.equal(projected.customerInput.rows.length,0);await f.open('customer-input');assert.equal(f.calls.requests,0);assert.equal(f.calls.writes,0);
});
test('accountant company hydration is required and transfer completion is never inferred from unrelated flags',async t=>{
 const f=fixture(t,{role:'accountant',rows:[car({transferComplete:true,registrationDone:true,paid:true,reported:true}),car({id:'forbidden',allowed:false})]});f.snapshot({documentRows:['registration','inspection1','inspection2'].map(group=>({carId:'car-A',group}))});assert.equal(f.projection().vehicles.rows.length,1);assert.equal(f.task('transfer-registration').state,'unavailable');assert.equal(f.task('transfer-registration').count,null);assert.equal(f.task('missing-documents').count,0);f.state.companyReady=false;assert.equal(f.task('missing-documents').count,null);assert.equal(f.task('settlement-review').count,null);assert.equal(f.task('transfer-registration').count,null);assert.equal(await f.open('missing-documents'),true);assert.equal(f.calls.requests,0);assert.equal(f.calls.writes,0);
});
test('complete company document metadata recognizes accountant uploads separately from vehicle ownership',t=>{
 const vehicle=car({ownerId:'dealer-B'}),f=fixture(t,{role:'accountant',rows:[vehicle]});f.snapshot({documentRows:[{carId:vehicle.id,group:'registration',ownerId:'accountant-A'},{carId:vehicle.id,group:'inspection1',ownerId:'accountant-A'},{carId:'unrelated',group:'inspection2'}],groups:new Map([['accountant-A\u0000'+vehicle.id,['registration','inspection1']]])});
 assert.deepEqual(plain(f.c.snoteVehicleDocumentPresence(vehicle)),{registration:'present',inspection1:'present',inspection2:'missing'});assert.equal(f.task('missing-documents').count,1);assert.deepEqual(plain(f.task('missing-documents').items[0].missingGroups),['inspection2']);assert.equal(f.calls.requests,0);
});
test('partial or stale document metadata can prove an existing file but cannot fabricate a missing file or zero tasks',t=>{
 const vehicle=car(),f=fixture(t,{role:'accountant',rows:[vehicle]});f.snapshot({complete:false,documentRows:[{carId:vehicle.id,group:'registration'}]});assert.deepEqual(plain(f.c.snoteVehicleDocumentPresence(vehicle)),{registration:'present',inspection1:'unknown',inspection2:'unknown'});assert.equal(f.task('missing-documents').count,null);
 for(const patch of [{requestEpoch:6},{current:()=>false},{documentRows:null}]){f.snapshot({...patch});assert.deepEqual(plain(f.c.snoteVehicleDocumentPresence(vehicle)),{registration:'unknown',inspection1:'unknown',inspection2:'unknown'});assert.equal(f.task('missing-documents').count,null);}
 f.snapshot({documentRows:[]});assert.deepEqual(plain(f.c.snoteVehicleDocumentPresence(vehicle)),{registration:'missing',inspection1:'missing',inspection2:'missing'});assert.equal(f.task('missing-documents').count,1);f.c.cars=[];assert.equal(f.task('missing-documents').count,0);
});
test('duplicate vehicle IDs across authorized dealers remain unknown in complete and partial snapshots',t=>{
 const first=car(),second=car({ownerId:'dealer-B'}),f=fixture(t,{role:'accountant',rows:[first,second]});for(const complete of [true,false]){f.snapshot({complete,documentRows:[{carId:'car-A',group:'registration'}]});assert.equal(f.task('missing-documents').count,null);for(const vehicle of [first,second])assert.deepEqual(plain(f.c.snoteVehicleDocumentPresence(vehicle)),{registration:'unknown',inspection1:'unknown',inspection2:'unknown'});}
 const dealer=fixture(t,{rows:[first,second]});dealer.snapshot({documentRows:[{carId:'car-A',group:'registration'}]});assert.deepEqual(plain(dealer.c.snoteVehicleDocumentPresence(second)),{registration:'unknown',inspection1:'unknown',inspection2:'unknown'});
});
test('owned dealer and admin presence reject a same-ID current-company collision outside their owned projection',t=>{
 for(const role of ['dealer','admin'])for(const complete of [true,false]){
  const owned=car(),other=car({ownerId:'dealer-B',model:'다른 담당자의 같은 ID 차량'}),f=fixture(t,{role,rows:[owned,other]});
  f.snapshot({complete,documentRows:[{carId:other.id,group:'registration',ownerId:other.ownerId}]});
  assert.equal(f.projection().vehicles.rows.length,1,'An ambiguity check must not add another dealer to the owned projection');
  assert.deepEqual(plain(f.c.snoteVehicleDocumentPresence(owned)),{registration:'unknown',inspection1:'unknown',inspection2:'unknown'},role+':'+complete);
  assert.deepEqual(plain(f.c.snoteVehicleDocumentPresence(other)),{registration:'unknown',inspection1:'unknown',inspection2:'unknown'});
  assert.equal(f.calls.requests,0);assert.equal(f.calls.writes,0);
 }
});
test('foreign, stale, wrong-car and unscoped same-ID rows do not invalidate current owned document evidence',t=>{
 for(const complete of [true,false])for(const change of ['foreign-company','stale-epoch','wrong-car','unscoped']){
  const owned=car(),other=car({ownerId:'dealer-B'}),f=fixture(t,{role:'admin',rows:[owned,other]}),scope=f.c.S.carScopes.get(other);
  if(change==='unscoped')f.c.S.carScopes.delete(other);else f.c.S.carScopes.set(other,{...scope,...(change==='foreign-company'?{companyId:'company-B'}:change==='stale-epoch'?{epoch:10}:{carId:'different-car'})});
  f.snapshot({complete,documentRows:[{carId:owned.id,group:'registration',ownerId:owned.ownerId}]});
  assert.deepEqual(plain(f.c.snoteVehicleDocumentPresence(owned)),{registration:'present',inspection1:complete?'missing':'unknown',inspection2:complete?'missing':'unknown'},change+':'+complete);
  assert.equal(f.calls.requests,0);assert.equal(f.calls.writes,0);
 }
});
test('scope-aware collision checks preserve documents uploaded by accounting for a unique dealer-owned target',t=>{
 const owned=car({ownerId:'dealer-B'}),f=fixture(t,{role:'accountant',rows:[owned,car({id:'different-car',ownerId:'dealer-C'})]});
 f.snapshot({documentRows:[{carId:owned.id,group:'registration',ownerId:'accountant-A'},{carId:owned.id,group:'inspection1',ownerId:'accountant-A'},...['registration','inspection1','inspection2'].map(group=>({carId:'different-car',group,ownerId:'accountant-A'}))]});
 assert.deepEqual(plain(f.c.snoteVehicleDocumentPresence(owned)),{registration:'present',inspection1:'present',inspection2:'missing'});
 assert.equal(f.task('missing-documents').count,1);assert.deepEqual(plain(f.task('missing-documents').items).map(row=>[row.id,row.ownerId,row.missingGroups]),[[owned.id,'dealer-B',['inspection2']]]);
 assert.equal(f.calls.requests,0);assert.equal(f.calls.writes,0);
});
test('pending or conflicting local saves prevent an apparently settled accounting zero',t=>{
 const f=fixture(t,{role:'accountant',rows:[]});f.snapshot();assert.equal(f.task('missing-documents').count,0);assert.equal(f.task('settlement-review').count,0);
 for(const change of [()=>f.c.S.conflict=true,()=>f.c.S.saving=true,()=>f.c.S.queue.add('cars:dealer-A'),()=>f.c.cloudPendingWrites.set('write',{})]){f.c.S.conflict=false;f.c.S.saving=false;f.c.S.queue.clear();f.c.cloudPendingWrites.clear();change();assert.equal(f.task('missing-documents').count,null);assert.equal(f.task('settlement-review').count,null);}assert.equal(f.calls.writes,0);
});
function settlement(patch={}){return{type:'snote-income-settlement',version:1,templateVersion:'snote-income-20261102-v1',sourceVersion:'a'.repeat(64),writeId:'synthetic-write',updatedAt:'2026-11-28T03:00:00Z',document:{type:'snote-income-settlement',version:1,templateVersion:'snote-income-20261102-v1',cells:{}},...patch};}
test('settlement priority follows the existing saved form completeness and does not imply payment or tax completion',t=>{
 const complete=car({id:'complete',status:'판매완료',incomeSettlement:settlement(),paid:false,taxReported:false}),incomplete=car({id:'draft',status:'판매완료',incomeSettlement:settlement({document:{type:'snote-income-settlement',version:1,templateVersion:'snote-income-20261102-v1',cells:{H50:'미완료'}}}),paid:true,taxReported:true}),missing=car({id:'missing',status:'판매완료',paid:true,taxReported:true}),unsold=car({id:'unsold',incomeSettlement:null}),f=fixture(t,{role:'accountant',rows:[complete,incomplete,missing,unsold]});
 assert.equal(f.c.snote135IncomeComplete(complete),true);assert.equal(f.c.snote135IncomeComplete(incomplete),false);assert.equal(f.task('settlement-review').count,2);assert.deepEqual(plain(f.task('settlement-review').items).map(row=>row.id),['draft','missing']);assert.equal(f.task('settlement-review').label,'정산서 미작성·확인');assert(!JSON.stringify(f.task('settlement-review')).includes('paid'));assert.equal(f.calls.writes,0);
});
test('task filters are ephemeral composite identities and leave search status month sort and pagination untouched',async t=>{
 const contract=car({status:'계약중'}),other=car({id:'other'}),f=fixture(t,{rows:[contract,other]}),controls=f.controls();assert.equal(await f.open('contract-progress'),true);assert.equal(f.c.route,'buy');assert.deepEqual(f.controls(),controls);assert(f.c.snoteWorkPriorityFilter.fingerprint());assert.equal(f.c.snoteWorkPriorityFilter.matches(contract),true);assert.equal(f.c.snoteWorkPriorityFilter.matches(other),false);assert.equal(f.document.querySelector('#list-screen > .snote-workflow-filter').hidden,false);contract.status='판매완료';assert.equal(f.c.snoteWorkPriorityFilter.matches(contract),false);
 f.c.snoteWorkPriorityFilter.clear();assert.equal(f.c.snoteWorkPriorityFilter.fingerprint(),'');assert.equal(f.c.snoteWorkPriorityFilter.matches(other),true);assert.equal(f.document.querySelector('#list-screen > .snote-workflow-filter').hidden,true);assert.deepEqual(f.controls(),controls);assert.equal(f.calls.writes,0);
});
test('task navigation rejects stale keys and foreign targets and opens only the matched authorized vehicle',async t=>{
 const target=car({status:'계약중'}),f=fixture(t,{rows:[target,car({id:'other',ownerId:'dealer-B',status:'계약중'})]});assert.equal(await f.c.snoteOpenHomePriorityTask('contract-progress','other-dashboard'),false);assert.equal(await f.open('contract-progress',{id:'other',ownerId:'dealer-B'}),false);assert.deepEqual(f.calls.navigation,[]);assert.equal(await f.open('contract-progress',{id:target.id,ownerId:target.ownerId}),true);assert.deepEqual(f.calls.open,[target.id]);assert.equal(f.calls.requests,0);assert.equal(f.calls.writes,0);
});
test('failed navigation, a replaced actor, auth reset and later route commits retire ephemeral filters',async t=>{
 const f=fixture(t,{rows:[car({status:'계약중'})],navigation:()=>false});assert.equal(await f.open('contract-progress'),false);assert.equal(f.c.snoteWorkPriorityFilter.fingerprint(),'');
 const g=fixture(t,{rows:[car({status:'계약중'})]});assert(await g.open('contract-progress'));g.c.currentUser={...g.c.currentUser};assert.equal(g.c.snoteWorkPriorityFilter.fingerprint(),'');assert(await g.open('contract-progress'));g.emit('snote:auth-reset');assert.equal(g.c.snoteWorkPriorityFilter.fingerprint(),'');assert(await g.open('contract-progress'));g.c.snoteWorkPriorityFilter.navigationCommitted('settings');assert.equal(g.c.snoteWorkPriorityFilter.fingerprint(),'');
});
test('a delayed navigation cannot apply an old filter after the verified scope changes',async t=>{
 const gate=deferred(),f=fixture(t,{rows:[car({status:'계약중'})],navigation:()=>gate.promise}),task=f.open('contract-progress');assert.equal(f.c.snoteWorkPriorityFilter.fingerprint(),'','Pending navigation is not an active filter');f.c.snoteNavigationSession++;gate.resolve(true);assert.equal(await task,false);assert.equal(f.c.snoteWorkPriorityFilter.fingerprint(),'');assert.deepEqual(f.calls.open,[]);assert.equal(f.calls.writes,0);
});
test('long inventory filters recheck live dates and sold status without persisting task records',async t=>{
 const old=car(),fresh=car({id:'fresh',purchaseAt:'2026-11-28'}),f=fixture(t,{rows:[old,fresh]});assert(await f.open('long-inventory'));assert.equal(f.c.snoteWorkPriorityFilter.matches(old),true);assert.equal(f.c.snoteWorkPriorityFilter.matches(fresh),false);old.purchaseAt='2026-11-28';assert.equal(f.c.snoteWorkPriorityFilter.matches(old),false);old.purchaseAt='2026-08-01';old.status='판매완료';assert.equal(f.c.snoteWorkPriorityFilter.matches(old),false);assert.equal(f.calls.requests,0);assert.equal(f.calls.writes,0);
});
