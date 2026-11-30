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
 box.S.ready=true;box.S.loading=false;box.S.companyOwners=new Map();box.S.members.push({user_id:PEER,company_id:COMPANY,active:true,role:'dealer'});box.S.revisions=new Map([['cars:'+USER,1],['cars:'+PEER,1]]);
 box.snote279VehicleCalendarCache=null;box.cloudKey=(dataset,owner)=>dataset+':'+owner;box.storageKey=(dataset,owner)=>dataset+':'+owner;
 box.snoteCompanyOwnerRows=()=>box.S.members.filter(row=>row.company_id===box.S.company?.id);box.snoteReadCompanyOwnerCars=()=>box.cars;
 box.localStorage={getItem:()=>JSON.stringify(rows)};box.snote205SchedulerContext=()=>box.S.ready?actor:null;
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
  for(const source of cases){if(source)f.box.S.carScopes.set(own,source);else f.box.S.carScopes.delete(own);f.box.window.snote206VehicleCalendarLoaded();assert.deepEqual(plain(f.bridge.snapshot().rows),[]);}
  const collision=USER.slice(0,24)+'999999999999';assert.match(collision,/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);assert.equal(alias(collision),alias(USER));assert.notEqual(collision,USER);
  f.box.S.carScopes.set(own,{companyId:COMPANY,ownerId:collision,carId:own.id,epoch:1});f.box.window.snote206VehicleCalendarLoaded();assert.deepEqual(plain(f.bridge.snapshot().rows),[]);
 }
});
test('company inventory permission never adds peer/shared contracts to a dealer or administrator personal calendar',()=>{
 for(const role of ['dealer','admin']){const f=fixture(role);for(const row of f.box.cars){row.status='계약중';row.contractAt='2026-11-28';}const before=JSON.stringify(f.box.cars),rows=f.bridge.snapshot().rows;
  assert.deepEqual(plain(rows.map(row=>[row.id,row.contractAt])),[['own','2026-11-28']]);assert.equal(JSON.stringify(f.box.cars),before);assert.equal(f.box.window.snoteCompanyPurchaseBridge.carAllowed(f.box.cars[1]),true,'Existing authorized company inventory remains readable');
 }
});
function loginOrderFixture(role='dealer'){
 const readerStart=html.indexOf('function snoteCompanyActor(){'),readerEnd=html.indexOf('function snoteCompanyCarAllowed(',readerStart),coreStart=html.indexOf('function normalizedCars('),coreEnd=html.indexOf('// Only an existing unacknowledged detail write',coreStart);
 const f=fixture(role),payload={ownerId:'FORGED_PAYLOAD_ALIAS',companyId:COMPANY,model:'Verified own payload',plate:'00가0002',purchaseAt:'2026-11-01',status:'계약중'},own=[{...payload,id:'reader-dated',contractAt:'2026-11-28'},{...payload,id:'reader-undated',contractAt:''},{...payload,id:'reader-sold',status:'판매완료',soldAt:'2026-11-26'}],peer=own.map(row=>({...row,model:'Peer private payload'}));
 const storage=new Map([['cars:'+alias(USER),JSON.stringify(own)],['cars:'+alias(PEER),JSON.stringify(peer)]]);let readerCalls=0;
 f.box.S.ready=false;f.box.SnoteMoney={car:row=>({...row})};f.box.normalizeRepairItems=()=>[];f.box.parsePayload=JSON.parse;
 f.box.localStorage={getItem:key=>storage.get(key)||null};f.box.carsStoreKey=owner=>'cars:'+owner;f.box.snote201ReadLocal=key=>f.box.localStorage.getItem(key);
 f.box.zc182OverlayFinance=()=>{};f.box.isFinanceManager=()=>role==='admin';f.box.isSnoteAdmin=()=>role==='admin';f.box.snote201CanUseLocal=()=>false;
 vm.runInContext(html.slice(readerStart,readerEnd),f.box);vm.runInContext("const getOwnUuid=owner=>snoteCompanyOwnerRows().find(m=>ownerAlias(m.user_id)===owner)?.user_id||null;",f.box);
 const original=f.box.snoteReadCompanyOwnerCars;f.box.snoteReadCompanyOwnerCars=owner=>{readerCalls++;return original(owner);};
 f.box.window.zc86Cloud={get ready(){return f.box.S.ready;},readOwnerCars:f.box.snoteReadCompanyOwnerCars,membersAliases:()=>f.box.snoteCompanyOwnerRows().map(member=>alias(member.user_id))};
 vm.runInContext(html.slice(coreStart,coreEnd),f.box);f.box.loadCarsForUser();
 return {...f,storage,own,peer,readerCalls:()=>readerCalls};
}
test('actual login and reload order builds unscoped global cars before ready, then projects three verified own cars without replacing globals',()=>{
 for(const role of ['dealer','admin']){
  const f=loginOrderFixture(role),globalRows=f.box.cars,before=JSON.stringify(globalRows);
  assert.equal(f.box.S.ready,false);assert.equal(globalRows.length,role==='admin'?6:3);assert.equal(f.box.S.carScopes.get(globalRows[0]),undefined);assert.equal(f.readerCalls(),0);assert.equal(f.bridge.snapshot(),null);
  f.box.S.ready=true;const rows=f.bridge.snapshot().rows;assert.deepEqual(plain(rows.map(row=>row.id)),f.own.map(row=>row.id));assert.equal(f.readerCalls(),1);
  assert.equal(f.box.cars,globalRows);assert.equal(JSON.stringify(globalRows),before);assert.equal(f.box.S.carScopes.get(globalRows[0]),undefined,'Calendar must not grant other business views ownership over initial global objects');
  assert.equal(rows[0].contractAt,'2026-11-28');assert.equal(rows[2].soldAt,'2026-11-26');assert(rows.every(row=>row.model!=='Peer private payload'));
  f.box.S.ready=false;f.box.loadCarsForUser();assert.equal(f.bridge.snapshot(),null);f.box.S.ready=true;assert.equal(f.bridge.snapshot().rows.length,3,'Reload follows the same false→local loader→true order');
 }
});
test('calendar cache reuses unchanged own dates and follows saved create/edit/delete raw values plus revision/session/epoch changes',()=>{
 const f=loginOrderFixture();f.box.S.ready=true;const initial=f.bridge.snapshot();assert.equal(f.readerCalls(),1);assert(Object.isFrozen(initial.rows));assert(initial.rows.every(Object.isFrozen));assert.equal(f.bridge.snapshot().rows,initial.rows);assert.equal(f.readerCalls(),1);
 const key='cars:'+alias(USER),added={...f.own[0],id:'newly-confirmed-car',purchaseAt:'2026-12-01',contractAt:'2026-12-02'};
 f.storage.set(key,JSON.stringify([...f.own,added]));f.box.S.revisions.set('cars:'+USER,2);assert.equal(f.bridge.snapshot().rows.at(-1).id,added.id);assert.equal(f.readerCalls(),2,'Confirmed new rows need no global WeakMap refresh');
 f.storage.set(key,JSON.stringify(f.own.map(row=>row.id==='reader-dated'?{...row,contractAt:'2026-12-03'}:row)));assert.equal(f.bridge.snapshot().rows[0].contractAt,'2026-12-03');assert.equal(f.readerCalls(),3,'A local persisted edit changes raw even before its next revision ACK');
 f.storage.set(key,JSON.stringify(f.own.slice(1)));assert.deepEqual(plain(f.bridge.snapshot().rows.map(row=>row.id)),['reader-undated','reader-sold']);assert.equal(f.readerCalls(),4,'Removing a saved row invalidates cached dates');
 f.box.S.revisions.set('cars:'+USER,3);f.bridge.snapshot();assert.equal(f.readerCalls(),5,'A server revision change invalidates even identical raw');
 f.actor.key='new-verified-session';f.bridge.snapshot();assert.equal(f.readerCalls(),6);assert.equal(f.bridge.current(initial.key),false);
 f.box.snote220CatalogEpoch++;f.box.window.snote206VehicleCalendarLoaded();f.bridge.snapshot();assert.equal(f.readerCalls(),7);
 f.box.S.revisions.delete('cars:'+USER);assert.deepEqual(plain(f.bridge.snapshot().rows),[]);assert.equal(f.readerCalls(),7,'No server dataset revision means no inferred cached ownership');
 f.box.S.revisions.set('cars:'+USER,4);assert.equal(f.bridge.snapshot().rows.length,2);assert.equal(f.readerCalls(),8,'The first/newly acknowledged own dataset becomes visible after revision exists');
});
test('actual reader alias collisions fail closed before peer cache is read or its inferred UUID can be projected',()=>{
 const collision=USER.slice(0,24)+'999999999999';assert.equal(alias(collision),alias(USER));
 for(const role of ['dealer','admin']){const f=loginOrderFixture(role);f.box.S.ready=true;const before=f.bridge.snapshot(),calls=f.readerCalls();f.box.S.members.push({user_id:collision,company_id:COMPANY,active:true,role:'dealer'});f.box.S.revisions.set('cars:'+collision,1);f.storage.set('cars:'+alias(USER),JSON.stringify(f.peer));
  let reads=0;f.box.localStorage.getItem=()=>{reads++;return JSON.stringify(f.peer);};assert.equal(f.bridge.snapshot(),null);assert.equal(f.bridge.current(before.key),false);assert.equal(f.readerCalls(),calls);assert.equal(reads,0,'Ambiguous UUID alias must be rejected before selecting either owner dataset');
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

test('actual confirmVehicle ACK makes directly inserted new cars visible, including the first own server dataset',async()=>{
 const contextFrom=html.indexOf('function snote220CatalogError('),contextTo=html.indexOf('function snote220InvalidateCatalog(',contextFrom),confirmFrom=html.indexOf('async function snote220ConfirmVehicle('),confirmTo=html.indexOf('window.snoteVehicleTaxonomyBridge=',confirmFrom);
 for(const role of ['dealer','admin'])for(const firstDataset of [false,true]){
  const f=loginOrderFixture(role);f.box.S.ready=true;const key='cars:'+alias(USER);if(firstDataset){f.storage.set(key,'[]');f.box.cars=[];f.box.S.revisions.delete('cars:'+USER);}f.bridge.snapshot();
  const newCar={...f.own[0],id:'new-registration-'+role,ownerId:alias(USER),purchaseAt:'2026-12-01',contractAt:'2026-12-02'};
  f.box.cars.unshift(newCar);const records=firstDataset?[newCar]:[...f.own,newCar];f.storage.set(key,JSON.stringify(records));assert.equal(f.box.S.carScopes.get(newCar),undefined);
  let flushes=0;f.box.flush=async()=>{flushes++;f.box.S.revisions.set('cars:'+USER,firstDataset?1:2);return {ok:true};};
  f.box.S.client.from=table=>{assert.equal(table,'zc_datasets');const filters=[];const query={select(field){assert.equal(field,'payload');return this;},eq(field,value){filters.push([field,value]);return this;},async maybeSingle(){assert.deepEqual(filters,[['company_id',COMPANY],['owner_id',USER],['dataset','cars']]);return {data:{payload:JSON.parse(f.storage.get(key))},error:null};}};return query;};
  vm.runInContext(html.slice(contextFrom,contextTo)+html.slice(confirmFrom,confirmTo),f.box);assert.equal(await f.box.snote220ConfirmVehicle(f.box.snote220CatalogContext(),newCar.id),true);assert.equal(flushes,1);assert.equal(f.box.S.carScopes.get(newCar),undefined,'Original confirmation intentionally does not mutate global provenance');
  const projected=f.bridge.snapshot().rows.find(row=>row.id===newCar.id);assert(projected);assert.equal(projected.purchaseAt,'2026-12-01');assert.equal(projected.contractAt,'2026-12-02');
 }
});
