'use strict';
// Run the real index vehicle-date bridge with synthetic authenticated contexts.
// Personal scheduler isolation is covered by accountant-schedule.sql.cjs.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=require('./source-page.cjs').readSourcePage(require.resolve('../index.html'));
const start=html.indexOf('window.snote206VehicleCalendarLoaded=()=>{'),end=html.indexOf('window.snoteMountWorkspaceMenus=',start);
assert(start>=0&&end>start,'The actual vehicle calendar bridge must be available');
const source=html.slice(start,end),USER='11111111-1111-4111-8111-111111111111',PEER='22222222-2222-4222-8222-222222222222';
const COMPANY='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',FOREIGN='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const alias=id=>'cld_'+id.replaceAll('-','').slice(0,18),plain=value=>JSON.parse(JSON.stringify(value));
function fixture(role='accountant'){
 const own={id:'own',ownerId:alias(USER),companyId:COMPANY,model:'Synthetic own car',plate:'00가0001',purchaseAt:'2026-11-01',soldAt:'2026-11-26',status:'판매완료'};
 for(const key of ['buy','sell','inventoryLoan','incomeSettlement','customer','notes'])Object.defineProperty(own,key,{get(){throw Error('Vehicle dates must not read '+key);}});
 const rows=[own,{...own,id:'peer',ownerId:alias(PEER)},{...own,id:'foreign',companyId:FOREIGN},{...own,id:'conflicting-source'}];
 const member={user_id:USER,company_id:COMPANY,active:true,role},actor={key:'verified-personal-calendar',role,actorId:USER,companyId:COMPANY,ready:true},scope={key:'verified-vehicle-scope',ownerAlias:alias(USER),role,companyId:COMPANY,userId:USER,ready:true,canRead:role==='admin'||role==='accountant'};
 const box={window:{snoteCompanyPurchaseBridge:{current:()=>true,carAllowed(car){const source=box.S.carScopes.get(car),owner=[USER,PEER].find(id=>alias(id)===car.ownerId);return !!source&&source.ownerId===owner&&source.companyId===COMPANY&&source.carId===car.id&&source.epoch===box.snote220CatalogEpoch;}},snoteCompanyPurchaseIsReady:()=>true},S:{client:{synthetic:true},user:{id:USER},company:{id:COMPANY},members:[member],carScopes:new WeakMap()},currentUser:{username:alias(USER),role},route:'dashboard',snoteWorkspaceSalesReady:true,snote220CatalogEpoch:1,snote206VehicleCalendarLoadedScope:null,cars:rows,ownerAlias:alias,snote205SchedulerContext:()=>actor,snotePurchaseContext:()=>scope};
 box.S.carScopes.set(rows[0],{companyId:COMPANY,ownerId:USER,carId:'own',epoch:1});box.S.carScopes.set(rows[1],{companyId:COMPANY,ownerId:PEER,carId:'peer',epoch:1});
 box.S.carScopes.set(rows[3],{companyId:COMPANY,ownerId:PEER,carId:'conflicting-source',epoch:1});
 vm.createContext(box);vm.runInContext(source,box);box.window.snote206VehicleCalendarLoaded();
 return {box,actor,scope,member,bridge:box.window.snoteDealerVehicleCalendarBridge};
}
test('accountants never receive dealer vehicle dates, even if company contract metadata is fully authorized and loaded',()=>{
 const f=fixture();for(const row of f.box.cars.slice(0,2)){row.status='계약중';row.contractAt='2026-11-28';}
 assert.equal(f.bridge.snapshot(),null);assert.equal(f.box.snote206VehicleCalendarLoadedScope,null);
 for(const car of f.box.cars)Object.defineProperty(car,'status',{get(){throw Error('Accountant calendar must not inspect company vehicle rows');}});
 f.box.snotePurchaseContext=()=>{throw Error('Accountant calendar does not depend on company vehicle context');};
 assert.equal(f.bridge.snapshot(),null);assert.equal(f.bridge.current('former-company-contract-calendar'),false);
});
test('accountants remain independent of company hydration and never inspect the aggregated vehicle array',()=>{
 const f=fixture();f.box.window.snoteCompanyPurchaseIsReady=()=>false;Object.defineProperty(f.box,'cars',{get(){throw Error('Company rows must not enter an accountant personal calendar');}});
 assert.equal(f.bridge.snapshot(),null);assert.equal(f.bridge.current('old-key'),false);
});
test('a dealer-to-accountant role change cannot reuse loaded vehicle dates or the previous projection key',()=>{
 const f=fixture('dealer'),before=f.bridge.snapshot();assert(before&&before.rows.length===1);
 f.member.role=f.actor.role=f.scope.role=f.box.currentUser.role='accountant';f.scope.canRead=true;
 Object.defineProperty(f.box,'cars',{get(){throw Error('Old dealer rows must stay inaccessible after role change');}});
 assert.equal(f.bridge.snapshot(),null);assert.equal(f.bridge.current(before.key),false);
});
for(const role of ['dealer','admin'])test(role+' retains their own readonly vehicle dates without company-wide or financial projection',()=>{
 const f=fixture(role),snapshot=f.bridge.snapshot();assert.equal(snapshot.loading,false);assert.equal(f.bridge.current(snapshot.key),true);
 assert.deepEqual(plain(snapshot.rows),[{id:'own',model:'Synthetic own car',plate:'00가0001',purchaseAt:'2026-11-01',soldAt:'2026-11-26',contractAt:'',status:'판매완료'}]);
});
test('route, actor, client, company and epoch replacements reject the former date projection',()=>{
 for(const mutate of [f=>{f.box.route='acctInfo';},f=>{f.box.currentUser={...f.box.currentUser};},f=>{f.box.S.client={synthetic:'replacement'};},f=>{f.box.S.company={id:FOREIGN};f.actor.companyId=FOREIGN;f.member.company_id=FOREIGN;f.scope.key='verified-foreign-vehicle-scope';},f=>{f.box.snote220CatalogEpoch++;}]){
  const f=fixture('dealer'),before=f.bridge.snapshot();mutate(f);assert.equal(f.bridge.snapshot(),null);assert.equal(f.bridge.current(before.key),false);
 }
});
test('unverified vehicle hydration publishes no rows and cannot become a current calendar',()=>{
 for(const mutate of [f=>{f.box.snoteWorkspaceSalesReady=false;},f=>{f.scope.ready=false;}]){const f=fixture('dealer');mutate(f);const snapshot=f.bridge.snapshot();assert.equal(snapshot.loading,true);assert.deepEqual(plain(snapshot.rows),[]);assert.equal(f.bridge.current(snapshot.key),false);}
 const f=fixture('dealer');f.box.snote205SchedulerContext=()=>null;assert.equal(f.bridge.snapshot(),null);
});

test('dealer/admin reject mismatched actor IDs, companies, roles and stale purchase contexts before reading rows',()=>{
 for(const role of ['dealer','admin'])for(const mutate of [f=>{f.actor.actorId=PEER;},f=>{f.actor.companyId=FOREIGN;},f=>{f.actor.ready=false;},f=>{f.scope.userId=PEER;},f=>{f.scope.companyId=FOREIGN;},f=>{f.scope.role='accountant';},f=>{f.scope.key='';},f=>{f.box.window.snoteCompanyPurchaseBridge.current=()=>false;}]){
  const f=fixture(role),before=f.bridge.snapshot();mutate(f);Object.defineProperty(f.box,'cars',{get(){throw Error('Mismatched identities must not inspect vehicle rows');}});
  assert.equal(f.bridge.snapshot(),null);assert.equal(f.bridge.current(before.key),false);
 }
});
test('owner UUID, company, car ID and hydration epoch must all match; an ownerAlias alone is never authority',()=>{
 for(const role of ['dealer','admin']){
  const f=fixture(role),own=f.box.cars[0],cases=[null,{companyId:FOREIGN,ownerId:USER,carId:own.id,epoch:1},{companyId:COMPANY,ownerId:PEER,carId:own.id,epoch:1},{companyId:COMPANY,ownerId:USER,carId:'different-id',epoch:1},{companyId:COMPANY,ownerId:USER,carId:own.id,epoch:0}];
  for(const source of cases){if(source)f.box.S.carScopes.set(own,source);else f.box.S.carScopes.delete(own);assert.deepEqual(plain(f.bridge.snapshot().rows),[]);}
  const collision=USER.slice(0,24)+'999999999999';assert.match(collision,/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);assert.equal(alias(collision),alias(USER));assert.notEqual(collision,USER);
  f.box.S.carScopes.set(own,{companyId:COMPANY,ownerId:collision,carId:own.id,epoch:1});assert.deepEqual(plain(f.bridge.snapshot().rows),[]);
 }
});
test('company inventory permission never adds peer/shared contracts to a dealer or administrator personal calendar',()=>{
 for(const role of ['dealer','admin']){const f=fixture(role);for(const row of f.box.cars){row.status='계약중';row.contractAt='2026-11-28';}const before=JSON.stringify(f.box.cars),rows=f.bridge.snapshot().rows;
  assert.deepEqual(plain(rows.map(row=>[row.id,row.contractAt])),[['own','2026-11-28']]);assert.equal(JSON.stringify(f.box.cars),before);assert.equal(f.box.window.snoteCompanyPurchaseBridge.carAllowed(f.box.cars[1]),true,'Existing authorized company inventory remains readable');
 }
});
test('the actual cloud reader normalizes before WeakMap assignment and the core loader retains verified own-row identity',()=>{
 const readerStart=html.indexOf('function snoteReadCompanyOwnerCars(alias){'),readerEnd=html.indexOf('function snoteCompanyCarAllowed(',readerStart),coreStart=html.indexOf('function normalizedCars('),coreEnd=html.indexOf('// Only an existing unacknowledged detail write',coreStart);
 for(const role of ['dealer','admin']){
  const f=fixture(role),payload={id:'real-reader-own',ownerId:'FORGED_PAYLOAD_ALIAS',companyId:COMPANY,model:'Verified own payload',plate:'00가0002',purchaseAt:'2026-11-01',contractAt:'2026-11-28',status:'계약중'},peer={...payload,id:'real-reader-peer'};
  f.box.S.ready=true;f.box.S.revisions=new Map([['cars:'+USER,1],['cars:'+PEER,1]]);f.box.SnoteMoney={car:row=>({...row})};f.box.normalizeRepairItems=()=>[];f.box.snoteCompanyActor=()=>f.member;
  f.box.getOwnUuid=value=>[USER,PEER].find(id=>alias(id)===value)||null;f.box.parsePayload=JSON.parse;f.box.cloudKey=(dataset,owner)=>dataset+':'+owner;f.box.storageKey=(dataset,owner)=>dataset+':'+owner;
  f.box.localStorage={getItem:key=>JSON.stringify(key==='cars:'+alias(USER)?[payload]:[peer])};f.box.zc182OverlayFinance=()=>{};f.box.isFinanceManager=()=>role==='admin';f.box.isSnoteAdmin=()=>role==='admin';f.box.snote201CanUseLocal=()=>false;
  vm.runInContext(html.slice(readerStart,readerEnd),f.box);f.box.window.zc86Cloud={ready:true,readOwnerCars:f.box.snoteReadCompanyOwnerCars,membersAliases:()=>[alias(USER),alias(PEER)]};
  vm.runInContext(html.slice(coreStart,coreEnd),f.box);f.box.loadCarsForUser();
  assert.equal(f.box.cars.length,role==='admin'?2:1);assert.notEqual(f.box.cars[0],payload);assert.equal(f.box.cars[0].ownerId,alias(USER));assert.equal(f.box.S.carScopes.get(f.box.cars[0]).ownerId,USER);
  assert.deepEqual(plain(f.bridge.snapshot().rows.map(row=>row.id)),['real-reader-own']);
  f.box.S.revisions.clear();f.box.loadCarsForUser();assert.deepEqual(plain(f.bridge.snapshot().rows),[],'Unverified cached rows do not infer owner authority from alias');
 }
});
test('the actual scheduler identity changes projection keys on session/navigation changes and rejects logout',()=>{
 const from=html.indexOf('function snote205SchedulerContext(){'),until=html.indexOf('function snote205SchedulerAssert(',from);
 const f=fixture('dealer');Object.assign(f.box,{snoteIdleVerifiedSessions:new Map([[f.box.S.client,{sessionId:'synthetic-session-one'}]]),snoteNavigationSession:1,snote205SchedulerIdentity:null,snote205SchedulerEpoch:0,snote205SchedulerAuthInvalid:false,gate:{hidden:true}});f.box.S.ready=true;f.box.S.loading=false;
 vm.runInContext(html.slice(from,until),f.box);const first=f.bridge.snapshot();assert(first&&first.rows.length===1);
 f.box.snoteIdleVerifiedSessions.set(f.box.S.client,{sessionId:'synthetic-session-two'});const second=f.bridge.snapshot();assert.notEqual(second.key,first.key);assert.equal(f.bridge.current(first.key),false);
 f.box.snoteNavigationSession++;const third=f.bridge.snapshot();assert.notEqual(third.key,second.key);assert.equal(f.bridge.current(second.key),false);
 f.box.S.user=null;assert.equal(f.bridge.snapshot(),null);assert.equal(f.bridge.current(third.key),false);
});
