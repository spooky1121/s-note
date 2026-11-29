'use strict';
// Extract the actual bridge, Storage hook, flush and reload functions. The only
// server is an in-memory CAS fixture; no production account or network is used.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=require('../source-page.cjs').readSourcePage(path.resolve(__dirname,'../../index.html'));
function between(start,end){const at=html.indexOf(start);assert(at>=0,start);const stop=html.indexOf(end,at);assert(stop>at,end);return html.slice(at,stop);}
const bridge=between('// S-NOTE Encar vehicle link persistence bridge.','// End S-NOTE Encar vehicle link persistence bridge.');
const storage=between('const originalSet=Storage.prototype.setItem;','async function ensureConnection(');
const persist=between('function persistCars(ownerId=null){','function dealerLabel(');
const reset=between('let snote221IncomeEpoch=0;','function snote221IncomeContext(');
const reload=between('async function reload(){if(!S.ready)return;','status.addEventListener(\'click\',reload);');
const scrub=between('function scrub(o){','function cleanCustomer(');
const detailMoney=between('function readDetailMoney(value){','function detailMoneyField(');
const priceAcknowledge=between('function snoteVehicleAcknowledgePrice(','function snoteVehicleDiscardPending(');
const priceDiscard=between('function snoteVehicleDiscardPending(){','function snoteVehicleHasChanges(');
const inventoryStartBridge=between('// Per-vehicle inventory finance start:','// A settlement can update only its financial document;');
const inventoryStartMath=between('function snoteInventoryLendersFor(car){','function inventoryLoanOf(');
// Owner authorization is shared with company-purchase views. Execute the real
// helpers too, so this isolated bridge does not replace that policy with a stub.
const companyOwners=between('function snoteCompanyActor(){','function snoteCompanyOwnerLabel(');
const COMPANY='10000000-0000-4000-8000-000000000001',USER='20000000-0000-4000-8000-000000000001',OTHER='30000000-0000-4000-8000-000000000001';
const alias=id=>'cld_'+id.replaceAll('-','').slice(0,18),key=owner=>'cars:'+owner,store=owner=>'s-note-office-v12-cars-'+alias(owner);
const clone=value=>JSON.parse(JSON.stringify(value));
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return{promise,resolve};};
const record=(model='검증 차량')=>({version:1,plate:'12가3456',verifiedAt:new Date().toISOString(),listings:[{id:'43000001',model,sellerUrl:'https://fem.encar.com/cars/detail/43000001',trustedId:'43000002',trustedUrl:'https://fem.encar.com/cars/detail/43000002'}]});

function fixture({role='dealer',owner=USER,server:initial}={}){
 class MemoryStorage{constructor(){this.data=new Map();}getItem(k){return this.data.get(String(k))??null;}setItem(k,v){if(this.fail)throw Error('fixture quota');this.data.set(String(k),String(v));}removeItem(k){this.data.delete(String(k));}}
 const localStorage=new MemoryStorage(),calls=[],events=[],server=new Map(initial?clone(initial):[
  [key(USER),{revision:7,payload:[{id:'car-a',ownerId:alias(USER),plate:'12가3456',model:'검증 차량',buy:100,incomeSettlement:{privateCipher:'opaque',document:{cells:{H50:''}}}},{id:'car-sibling',ownerId:alias(USER),plate:'34나7890',buy:200}]}],
  [key(OTHER),{revision:4,payload:[{id:'car-other',ownerId:alias(OTHER),plate:'56다1234',buy:300}]}]
 ]);
 const members=[{user_id:USER,company_id:COMPANY,role,active:true},{user_id:OTHER,company_id:COMPANY,role:'dealer',active:true}];
 let gate=null,failNext=false,ackOverride=false,restores=0;
 const S={ready:true,loading:false,busy:false,user:{id:USER},company:{id:COMPANY},members,companyOwners:new Map(),client:null,revisions:new Map(),queue:new Set(),timer:null,saving:false,conflict:false};
 const overlay={open:true,classList:{contains(name){return name==='open'&&overlay.open;}}};
 const sellInput={value:'기존 입력',disabled:false,readOnly:false,events:[],dispatchEvent(event){this.events.push({type:event.type,bubbles:event.bubbles});return true;}};
 const storageOwner=k=>members.find(member=>store(member.user_id)===k)?.user_id;
 const context={S,Storage:MemoryStorage,localStorage,URL,snote224VehicleOpen:1,console:{error(){},warn(){}},setTimeout(){return 1;},clearTimeout(){},snoteOwnershipAllowed:()=>true,
  currentUser:{username:alias(USER),role},activeCarId:owner===USER?'car-a':'car-other',cars:[],ownerAlias:alias,
  byId:id=>id==='vehicle-overlay'?overlay:id==='detail-sell'?sellInput:null,Event,
  snoteVehicleSaveTask:null,snoteVehicleCloseTask:null,snoteVehicleUnconfirmedWrite:null,
  isAccountant(){return context.currentUser?.role==='accountant';},isSnoteAdmin(){return context.currentUser?.role==='admin';},
  cloudKey:(dataset,ownerId)=>dataset+':'+ownerId,storageKey:(dataset,ownerId)=>'s-note-office-v12-cars-'+ownerId,
  carsStoreKey:ownerId=>'s-note-office-v12-cars-'+(ownerId||context.currentUser?.username),
  toEntry:k=>{const ownerId=storageOwner(k);return ownerId?{ds:'cars',owner:ownerId}:null;},isShared:()=>false,
  parsePayload:value=>{try{return JSON.parse(value);}catch{return null;}},defaultBody:()=> '[]',showStatus(){},errMsg:error=>error.message,
  fail(error){events.push('failure');},alert(){},confirm:()=>true,
  snote216ResetMonthly(){},snote216InitMonthly(){},snote222ResetContractSession(){},
  loadCarsForUser(){context.cars=[...server.values()].flatMap(row=>clone(row.payload));},loadCovers(){},refreshMedia:async()=>{},buildStats(){},navigate(){},route:'buy',
  snote220RefreshTaxonomy:async()=>{},snoteLoadDealerRates:async()=>true,snoteRefreshSalesOverview(){},snoteStartAccessTracking(){},
  async restoreDatasets(){events.push('restore');restores++;context.snote221ResetIncome();for(const [rowKey,row]of server){const ownerId=rowKey.slice(5);localStorage.data.set(store(ownerId),JSON.stringify(row.payload));S.revisions.set(rowKey,row.revision);}},
  window:null};
 context.window=context;
 for(const[rowKey,row]of server){localStorage.data.set(store(rowKey.slice(5)),JSON.stringify(row.payload));S.revisions.set(rowKey,row.revision);}
 context.cars=role==='dealer'?clone(server.get(key(USER)).payload):[...server.values()].flatMap(row=>clone(row.payload));
 S.client={from(table){
  assert.equal(table,'zc_datasets');const filters={};return {select(){return this;},eq(name,value){filters[name]=value;return this;},async maybeSingle(){
   assert.equal(filters.company_id,COMPANY);assert.equal(filters.dataset,'cars');
   const row=server.get(key(filters.owner_id));return {data:row?{...clone(row),company_id:COMPANY,dataset:'cars',owner_id:filters.owner_id}:null,error:null};
  }};
 },async rpc(name,args){
  assert.equal(name,'zc_write_dataset');assert.equal(args.p_dataset,'cars');assert.equal(args.p_company,COMPANY);
  const call={...args,p_payload:clone(args.p_payload)};calls.push(call);events.push('rpc-start');
  const waiting=gate;gate=null;if(waiting){waiting.entered.resolve();await waiting.release.promise;}
  if(failNext){failNext=false;return{error:{message:'fixture write failed'}};}
  const row=server.get(key(args.p_owner));if(row.revision!==args.p_expected)return{error:{message:'CONFLICT'}};
  const revision=row.revision+1;server.set(key(args.p_owner),{revision,payload:clone(args.p_payload)});events.push('rpc-ack');
  return{data:ackOverride?'invalid-ack':revision,error:null};
 }};
 vm.createContext(context);vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../../assets/money.js'),'utf8'),context);vm.runInContext(companyOwners+detailMoney+scrub+persist+storage+bridge+reset+reload+'\nwindow.flushActual=flush;window.persistActual=persistCars;window.reloadActual=reload;',context);
 return{context,S,server,calls,events,localStorage,sellInput,bridge:context.snoteEncarLinksBridge,
  get restores(){return restores;},hold(){const entry={entered:deferred(),release:deferred()};gate=entry;return entry;},
  failNext(){failNext=true;},invalidAck(){ackOverride=true;},
  view(open){overlay.open=open;if(open)context.snote224VehicleOpen++;},reset(){context.snote221ResetIncome();},
  serverRecord(){return clone(server.get(key(owner)).payload.find(car=>car.id===context.activeCarId));}};
}

test('actual Storage hook and CAS flush persist only the selected metadata and restore it on another login',async()=>{
 const f=fixture(),before=clone(f.server.get(key(USER)).payload),data=record();
 assert.equal((await f.bridge.save(f.bridge.context('car-a'),data)).ok,true);
 assert.equal(f.calls.length,1);assert.equal(f.calls[0].p_owner,USER);assert.equal(f.calls[0].p_expected,7);
 const after=f.server.get(key(USER));assert.equal(after.revision,8);assert.deepEqual(after.payload[0],{...before[0],encarLinks:data});assert.deepEqual(after.payload[1],before[1]);
 const other=fixture({server:[...f.server]});assert.deepEqual(other.context.cars[0].encarLinks,data);
});

test('admin persists the actual owner dataset and preserves sibling and other-owner arrays',async()=>{
 const f=fixture({role:'admin',owner:OTHER}),own=clone(f.server.get(key(USER)));
 assert.equal((await f.bridge.save(f.bridge.context('car-other'),{...record(),plate:'56다1234'})).ok,true);
 assert.equal(f.calls[0].p_owner,OTHER);assert.equal(f.calls[0].p_payload.length,1);assert.deepEqual(f.server.get(key(USER)),own);
});

test('accountant can obtain a read context but cannot persist links; dealer cannot write another owner',async()=>{
 const f=fixture({role:'accountant',owner:OTHER}),base=f.bridge.context('car-other');assert.equal(base.canWrite,false);
 await assert.rejects(f.bridge.save(base,{...record(),plate:'56다1234'}),error=>error.code==='FORBIDDEN');assert.equal(f.calls.length,0);
 const dealer=fixture();dealer.context.activeCarId='car-other';dealer.context.cars.push({id:'car-other',ownerId:alias(OTHER),plate:'56다1234'});assert.equal(dealer.bridge.context('car-other'),null);
});

test('non-active owner, missing company and duplicate vehicle contexts are denied',()=>{
 for(const change of [f=>{f.S.members[0].active=false;},f=>{f.S.company=null;},f=>{f.context.cars.push(clone(f.context.cars[0]));}]){
  const f=fixture();change(f);assert.equal(f.bridge.context('car-a'),null);
 }
});

test('record validation rejects external links, mismatched plates, unknown fields and invalid timestamps',async()=>{
 const changes=[data=>{data.plate='34나7890';},data=>{data.listings[0].sellerUrl='https://evil.example/';},data=>{data.listings[0].trustedUrl='javascript:alert(1)';},data=>{data.listings[0].trustedId=null;},data=>{data.verifiedAt='invalid';},data=>{data.verifiedAt=new Date(Date.now()+120000).toISOString();},data=>{data.extra='PRIVATE';},data=>{data.listings[0].phone='PRIVATE';},data=>{data.listings=Array.from({length:13},()=>data.listings[0]);}];
 for(const change of changes){const f=fixture(),data=record();change(data);await assert.rejects(f.bridge.save(f.bridge.context('car-a'),data),error=>error.code==='INVALID_DATA');assert.equal(f.calls.length,0);assert.equal(f.context.cars[0].encarLinks,undefined);}
});

test('preflush failure leaves the previous link record and unrelated edits intact',async()=>{
 const f=fixture();f.context.cars[0].encarLinks=record('previous');f.context.cars[0].buy=123;f.context.persistActual();f.failNext();
 await assert.rejects(f.bridge.save(f.bridge.context('car-a'),record('new')),error=>error.code==='NETWORK');
 assert.equal(f.context.cars[0].encarLinks.listings[0].model,'previous');assert.equal(f.context.cars[0].buy,123);
});

test('failed metadata ACK remains retryable but is never a confirmed success',async()=>{
 const f=fixture(),data=record();f.failNext();await assert.rejects(f.bridge.save(f.bridge.context('car-a'),data),error=>error.code==='NETWORK');
 assert.equal(f.S.queue.size,1);assert.equal(f.serverRecord().encarLinks,undefined);
 assert.equal((await f.bridge.save(f.bridge.context('car-a'),data)).ok,true);assert.deepEqual(f.serverRecord().encarLinks,data);
});

test('an invalid RPC revision cannot become a saved acknowledgement',async()=>{
 const f=fixture();f.invalidAck();await assert.rejects(f.bridge.save(f.bridge.context('car-a'),record()),error=>error.code==='NETWORK');
});

test('local write failure rolls back only the selected metadata field',async()=>{
 const f=fixture(),previous=record('previous');f.context.cars[0].encarLinks=previous;f.localStorage.fail=true;
 await assert.rejects(f.bridge.save(f.bridge.context('car-a'),record('next')),error=>error.code==='NETWORK');assert.equal(f.context.cars[0].encarLinks,previous);assert.equal(f.calls.length,0);
});

test('a newer queued save supersedes its predecessor and only the latest field reaches the server',async()=>{
 const f=fixture(),base=f.bridge.context('car-a');const first=f.bridge.save(base,record('old')),second=f.bridge.save(base,record('new'));
 const values=await Promise.allSettled([first,second]);assert.equal(values[0].status,'rejected');assert.equal(values[1].status,'fulfilled');
 assert.equal(f.calls.length,1);assert.equal(f.serverRecord().encarLinks.listings[0].model,'new');
});

test('a newer save waits for an already-sent RPC and then persists the latest result',async()=>{
 const f=fixture(),base=f.bridge.context('car-a'),gate=f.hold();const first=f.bridge.save(base,record('old'));const caught=first.catch(error=>error);
 await gate.entered.promise;const second=f.bridge.save(base,record('new'));gate.release.resolve();
 assert.equal((await caught).code,'CONTEXT_CHANGED');assert.equal((await second).ok,true);assert.equal(f.calls.length,2);
 assert.equal(f.serverRecord().encarLinks.listings[0].model,'new');
});

test('company, identity, plate and view changes during preflush prevent the old result from being applied',async()=>{
 for(const change of [f=>{f.S.company={id:'40000000-0000-4000-8000-000000000001'};},f=>{f.context.currentUser={...f.context.currentUser};},f=>{f.context.cars[0].plate='34나7890';},f=>{f.view(false);f.view(true);},f=>f.reset()]){
  const f=fixture(),base=f.bridge.context('car-a');f.context.cars[0].buy=123;f.context.persistActual();const gate=f.hold();
  const pending=f.bridge.save(base,record()).catch(error=>error);await gate.entered.promise;change(f);gate.release.resolve();
  assert.equal((await pending).code,'CONTEXT_CHANGED');assert.equal(f.context.cars[0].encarLinks,undefined);
 }
});

test('actual reload drains an old RPC before restoring canonical payload and revision',async()=>{
 const f=fixture(),base=f.bridge.context('car-a'),gate=f.hold(),data=record();
 const save=f.bridge.save(base,data).catch(error=>error);await gate.entered.promise;
 const reload=f.context.reloadActual();await Promise.resolve();assert.equal(f.S.ready,false);assert.equal(f.restores,0);
 gate.release.resolve();await reload;assert.equal((await save).code,'CONTEXT_CHANGED');
 assert.equal(f.restores,1);assert(f.events.indexOf('rpc-ack')<f.events.indexOf('restore'));
 assert.equal(f.S.revisions.get(key(USER)),8);assert.deepEqual(f.context.cars[0].encarLinks,data);
 f.context.cars[0].buy=456;f.context.persistActual();assert.equal((await f.context.flushActual()).ok,true);
 assert.equal(f.calls.at(-1).p_expected,8);assert.deepEqual(f.serverRecord().encarLinks,data);assert.equal(f.serverRecord().buy,456);
});

test('vehicle save cancellation checks every pending dataset before accepting a later cars ACK',()=>{
 const discard=between('function snoteVehicleDiscardPending(){','function snoteVehicleHasChanges(');
 for(const queued of [null,'prestock:shared','finance:shared']){
  const f=fixture(),scope=f.bridge.context('car-a');let undos=0,acknowledged=0;
  f.S.revisions.set(key(USER),8);if(queued)f.S.queue.add(queued);
  f.context.snoteVehicleSameView=()=>true;
  f.context.snoteVehicleAcknowledgePending=()=>{acknowledged++;vm.runInContext('snoteVehicleUnconfirmedWrite=null',f.context);};
  f.context.toast=()=>assert.fail('The fixture rollback must succeed');
  f.context.undoFixture=()=>{undos++;return true;};
  f.context.pendingFixture={context:{id:'car-a',cloud:true,scopeKey:scope.key},revision:7};
  vm.runInContext('let snoteVehicleUnconfirmedWrite={...pendingFixture,undo:undoFixture};\n'+discard,f.context);
  assert.equal(f.context.snoteVehicleDiscardPending(),true);
  assert.equal(undos,queued?1:0,'A partially saved transaction must remain cancellable');
  assert.equal(acknowledged,queued?0:1,'Only a fully acknowledged transaction is a previous completed save');
 }
});

test('vehicle acknowledgement status is scoped to the current authenticated vehicle and contains no payload',()=>{
 const f=fixture(),state=f.context.snoteVehicleWriteState('car-a');
 assert.deepEqual(Object.keys(state).sort(),['key','pending','revision','saving']);
 assert.equal(state.revision,7);assert.equal(state.pending,false);
 assert.equal(f.context.snoteVehicleWriteState('car-sibling'),null);
 f.S.ready=false;assert.equal(f.context.snoteVehicleWriteState('car-a'),null);
});

test('navigation checks real vehicle changes even when OCR has not emitted an input event',()=>{
 const questions=[],context={window:{},document:{querySelectorAll:()=>[]},SNOTE_DRAFT_HOSTS:'fixture',snoteVehicleHasChanges:()=>true,confirm:message=>{questions.push(message);return false;}};
 vm.createContext(context);
 vm.runInContext(between('function snotePrepareRouteChange(){',"addEventListener('popstate',snoteRestoreNavigation);"),context);
 assert.equal(context.snotePrepareRouteChange(),false);
 assert.equal(questions.length,1);assert.match(questions[0],/저장하지 않고 화면을 이동/);
});

const pricedRecord=()=>{const data=record();Object.assign(data.listings[0],{priceWon:28200000,priceCheckedAt:data.verifiedAt,priceSource:'encar-api.com',priceStatus:'verified'});return data;};
test('price metadata remains integer KRW through actual persistence and reload without changing the planned sale price',async()=>{
 const f=fixture(),data=pricedRecord(),before=clone(f.server.get(key(USER)).payload);
 assert.equal((await f.bridge.save(f.bridge.context('car-a'),data)).ok,true);
 assert.deepEqual(f.serverRecord().encarLinks,data);assert.equal(f.serverRecord().encarLinks.listings[0].priceWon,28200000);
 assert.deepEqual(f.server.get(key(USER)).payload[1],before[1]);assert.equal(f.serverRecord().sell,undefined);
 const other=fixture({server:[...f.server]});assert.deepEqual(other.context.cars[0].encarLinks,data);
});
test('unavailable price metadata and old link-only records remain valid and cannot populate a price',async()=>{
 for(const unavailable of[false,true]){const f=fixture(),data=record();if(unavailable)Object.assign(data.listings[0],{priceWon:null,priceCheckedAt:null,priceSource:null,priceStatus:'unavailable'});
  const base=f.bridge.context('car-a');await f.bridge.save(base,data);assert.deepEqual(f.serverRecord().encarLinks,data);
  assert.throws(()=>f.bridge.applyPrice(base,data,'43000001'),error=>error.code==='INVALID_DATA');assert.equal(f.sellInput.events.length,0);
 }
});
test('invalid or inconsistent price metadata never reaches the database',async()=>{
 const changes=[...([0,-1,2.5,Infinity,Number.MAX_SAFE_INTEGER,1000000000001,'28200000'].map(value=>data=>{data.listings[0].priceWon=value;})),
  data=>{data.listings[0].priceSource='EUR';},data=>{data.listings[0].priceCheckedAt='2026-02-30';},data=>{data.listings[0].priceCheckedAt=new Date(Date.now()+120000).toISOString();},
  data=>{data.listings[0].priceStatus='unavailable';},data=>{delete data.listings[0].priceStatus;},data=>{data.listings[0].priceStatus='unknown';}];
 for(const change of changes){const f=fixture(),data=pricedRecord();change(data);await assert.rejects(f.bridge.save(f.bridge.context('car-a'),data),error=>error.code==='INVALID_DATA');assert.equal(f.calls.length,0);}
});
test('applying a confirmed price fills only the current price draft and preserves all stored vehicles',async()=>{
 const f=fixture(),base=f.bridge.context('car-a'),data=pricedRecord();await f.bridge.save(base,data);const snapshot=clone([...f.server]),cars=clone(f.context.cars),writes=f.calls.length;
 f.context.otherUnsavedDraft='보존할 다른 입력';
 const result=f.bridge.applyPrice(base,data,'43000001');assert.equal(result.ok,true);assert.equal(result.priceWon,28200000);assert.equal(result.saved,false);
 assert.equal(f.sellInput.value,'28,200,000');assert.deepEqual(f.sellInput.events,[{type:'input',bubbles:true}]);assert.equal(f.context.otherUnsavedDraft,'보존할 다른 입력');
 assert.equal(f.calls.length,writes);assert.deepEqual([...f.server],snapshot);assert.deepEqual(clone(f.context.cars),cars);
});
test('only the exact saved price and listing can be applied, including same-URL price changes',async()=>{
 const f=fixture(),base=f.bridge.context('car-a'),data=pricedRecord();await f.bridge.save(base,data);
 const changed=clone(data);changed.listings[0].priceWon++;
 assert.throws(()=>f.bridge.applyPrice(base,changed,'43000001'),error=>error.code==='CONTEXT_CHANGED');
 assert.throws(()=>f.bridge.applyPrice(base,data,'43000003'),error=>error.code==='INVALID_DATA');
 const payload=JSON.parse(f.localStorage.getItem(store(USER)));payload[0].encarLinks.listings[0].priceWon++;f.localStorage.data.set(store(USER),JSON.stringify(payload));
 assert.throws(()=>f.bridge.applyPrice(base,data,'43000001'),error=>error.code==='CONTEXT_CHANGED');assert.equal(f.sellInput.events.length,0);
});
test('price draft application refuses pending saves, conflicts, unavailable inputs and sold vehicles',async()=>{
 const changes=[f=>{f.S.saving=true;},f=>{f.S.conflict=true;},f=>{f.S.queue.add(key(USER));},f=>{f.context.snoteVehicleSaveTask={};},f=>{f.context.snoteVehicleCloseTask={};},f=>{f.context.snoteVehicleUnconfirmedWrite={};},f=>{f.sellInput.disabled=true;},f=>{f.sellInput.readOnly=true;},f=>{f.context.cars[0].status='판매완료';}];
 for(const change of changes){const f=fixture(),base=f.bridge.context('car-a'),data=pricedRecord();await f.bridge.save(base,data);change(f);assert.throws(()=>f.bridge.applyPrice(base,data,'43000001'));assert.equal(f.sellInput.events.length,0);}
});
test('price draft scope does not survive dealer, company, plate or drawer-session changes',async()=>{
 for(const change of[f=>{f.context.currentUser={...f.context.currentUser};},f=>{f.S.company={...f.S.company};},f=>{f.context.cars[0].plate='34나7890';},f=>{f.view(false);f.view(true);},f=>{f.reset();}]){
  const f=fixture(),base=f.bridge.context('car-a'),data=pricedRecord();await f.bridge.save(base,data);change(f);assert.throws(()=>f.bridge.applyPrice(base,data,'43000001'),error=>error.code==='CONTEXT_CHANGED');assert.equal(f.sellInput.events.length,0);
 }
});

const ocrCandidate=()=>({id:'price-1',display:'5,490만원',priceWon:54900000});
const ocrResponse=(candidates=[ocrCandidate()])=>({ok:true,purpose:'encar-price',engine:'google-vision',requiresConfirmation:true,candidates});
function ocrFixture(options={}){
 const f=fixture(options);Object.assign(f.context,{Blob,AbortController,TextDecoder,Uint8Array});
 const token='synthetic-local-ocr-session-token-12345';f.S.client.auth={getSession:async()=>({data:{session:{access_token:token,user:{id:USER}}},error:null})};
 const calls=[];f.context.fetch=async(url,init)=>{calls.push({url,init});return Response.json(ocrResponse());};
 return {...f,ocr:f.context.snoteEncarPriceOcrBridge,ocrCalls:calls,token,file:()=>new Blob([new Uint8Array([137,80,78,71,13,10,26,10])],{type:'image/png'})};
}
test('OCR uses the authenticated fixed endpoint and exposes candidates without changing any stored price or image',async()=>{
 const f=ocrFixture(),base=f.ocr.context(),before=clone([...f.server]),data=await f.ocr.read(base,f.file());
 assert.deepEqual(clone(data),ocrResponse());assert.equal(f.ocrCalls.length,1);const request=f.ocrCalls[0];
 assert.equal(request.url,'/api/ocr?purpose=encar-price');assert.equal(request.init.method,'POST');assert.equal(request.init.redirect,'error');assert.equal(request.init.cache,'no-store');
 assert.equal(request.init.headers.Authorization,'Bearer '+f.token);assert.equal(request.init.headers['Content-Type'],'image/png');assert(request.init.body instanceof Blob);assert.equal(request.init.referrerPolicy,'no-referrer');
 assert.equal(f.calls.length,0);assert.deepEqual([...f.server],before);assert.equal(f.sellInput.events.length,0);
});
test('OCR confirmed candidate fills only the sale draft and a modified or cleared candidate cannot be applied',async()=>{
 const f=ocrFixture(),base=f.ocr.context(),data=await f.ocr.read(base,f.file()),before=clone([...f.server]);
 const wrong={...data.candidates[0],priceWon:5490000};assert.throws(()=>f.ocr.apply(base,wrong),error=>error.code==='INVALID_DATA');
 const result=f.ocr.apply(base,data.candidates[0]);assert.equal(result.saved,false);assert.equal(f.sellInput.value,'54,900,000');assert.equal(f.sellInput.events.length,1);
 assert.deepEqual([...f.server],before);assert.equal(f.calls.length,0);f.ocr.clear(base);assert.throws(()=>f.ocr.apply(base,data.candidates[0]),error=>error.code==='INVALID_DATA');
});
test('OCR rejects a bad purpose, confirmation marker, price factor, ID or display before a draft can change',async()=>{
 const changes=[d=>{d.purpose='registration';},d=>{d.requiresConfirmation=false;},d=>{d.engine='unknown';},d=>{d.candidates[0].priceWon=5490000;},d=>{d.candidates[0].display='5,490';},d=>{d.candidates[0].id='price-0';},d=>{d.candidates.push({...d.candidates[0]});},d=>{d.candidates[0].priceWon=1000000000001;}];
 for(const change of changes){const f=ocrFixture(),data=ocrResponse();change(data);f.context.fetch=async()=>Response.json(data);const base=f.ocr.context();await assert.rejects(f.ocr.read(base,f.file()),error=>error.code==='INVALID_DATA');assert.throws(()=>f.ocr.apply(base,ocrCandidate()),error=>error.code==='INVALID_DATA');assert.equal(f.sellInput.events.length,0);}
});
test('OCR validates image type and length before any authenticated or billed request',async()=>{
 const f=ocrFixture(),base=f.ocr.context();let sessions=0;f.S.client.auth.getSession=async()=>{sessions++;};
 for(const file of[new Blob([],{type:'image/png'}),new Blob(['not an image'],{type:'text/plain'}),new Blob([new Uint8Array(6*1024*1024+1)],{type:'image/png'})])await assert.rejects(f.ocr.read(base,file),error=>error.code==='INVALID_IMAGE');
 assert.equal(sessions,0);assert.equal(f.ocrCalls.length,0);
});
test('OCR pins the session user and does not send another account token with an image',async()=>{
 const f=ocrFixture(),base=f.ocr.context();f.S.client.auth.getSession=async()=>({data:{session:{access_token:f.token,user:{id:OTHER}}},error:null});
 await assert.rejects(f.ocr.read(base,f.file()),error=>error.code==='AUTH_REQUIRED');assert.equal(f.ocrCalls.length,0);
});
test('OCR fixed errors do not return provider bodies or leak a candidate from a failed response',async()=>{
 for(const [status,code] of[[401,'AUTH_REQUIRED'],[403,'FORBIDDEN'],[429,'OCR_RATE_LIMITED'],[503,'SETUP_REQUIRED'],[502,'OCR_FAILED']]){
  const f=ocrFixture(),base=f.ocr.context();f.context.fetch=async()=>Response.json({error:'PRIVATE_PROVIDER_BODY'}, {status});
  await assert.rejects(f.ocr.read(base,f.file()),error=>error.code===code&&!error.message.includes('PRIVATE_PROVIDER_BODY'));assert.throws(()=>f.ocr.apply(base,ocrCandidate()));
 }
});
test('OCR rejects oversized responses and inconsistent or empty candidates without changing a draft',async()=>{
 const f=ocrFixture(),base=f.ocr.context();f.context.fetch=async()=>new Response('x'.repeat(65537));await assert.rejects(f.ocr.read(base,f.file()));assert.equal(f.sellInput.events.length,0);
 f.context.fetch=async()=>Response.json(ocrResponse([]));assert.equal((await f.ocr.read(base,f.file())).candidates.length,0);assert.throws(()=>f.ocr.apply(base,ocrCandidate()),error=>error.code==='INVALID_DATA');
});
test('clearing or replacing an in-flight OCR read prevents stale candidate acceptance',async()=>{
 const f=ocrFixture(),base=f.ocr.context(),entered=deferred(),release=deferred();f.context.fetch=async()=>{entered.resolve();return release.promise;};
 const pending=f.ocr.read(base,f.file()).catch(error=>error);await entered.promise;f.ocr.clear(base);release.resolve(Response.json(ocrResponse()));assert.equal((await pending).code,'OCR_CANCELLED');
 assert.throws(()=>f.ocr.apply(base,ocrCandidate()),error=>error.code==='INVALID_DATA');
 f.context.fetch=async()=>Response.json(ocrResponse());assert.equal((await f.ocr.read(base,f.file())).candidates[0].priceWon,54900000);
});
test('OCR scope changes during session lookup never start an image upload',async()=>{
 const f=ocrFixture(),base=f.ocr.context(),gate=deferred();f.S.client.auth.getSession=()=>gate.promise;const pending=f.ocr.read(base,f.file()).catch(error=>error);
 f.context.currentUser={...f.context.currentUser};gate.resolve({data:{session:{access_token:f.token,user:{id:USER}}},error:null});assert.equal((await pending).code,'CONTEXT_CHANGED');assert.equal(f.ocrCalls.length,0);
});
test('OCR draft application preserves dealer and admin authority while denying accountant, sold and pending writes',async()=>{
 const admin=ocrFixture({role:'admin',owner:OTHER}),adminBase=admin.ocr.context(),adminData=await admin.ocr.read(adminBase,admin.file());assert.equal(admin.ocr.apply(adminBase,adminData.candidates[0]).ok,true);assert.equal(admin.calls.length,0);
 const accountant=ocrFixture({role:'accountant',owner:OTHER}),readBase=accountant.ocr.context(),readData=await accountant.ocr.read(readBase,accountant.file());assert.throws(()=>accountant.ocr.apply(readBase,readData.candidates[0]),error=>error.code==='FORBIDDEN');
 for(const change of[f=>{f.context.cars[0].status='판매완료';},f=>{f.S.saving=true;},f=>{f.S.queue.add(key(USER));},f=>{f.S.conflict=true;},f=>{f.context.snoteVehicleSaveTask={};}]){
  const f=ocrFixture(),base=f.ocr.context(),data=await f.ocr.read(base,f.file());change(f);assert.throws(()=>f.ocr.apply(base,data.candidates[0]));assert.equal(f.sellInput.events.length,0);
 }
});

async function priceCommitFixture(options={}){
 const f=ocrFixture(options),owner=options.owner||USER,row=f.server.get(key(owner));row.payload.find(car=>car.id===f.context.activeCarId).sell=1200;
 for(const[entryKey,entry]of f.server)f.localStorage.data.set(store(entryKey.slice(5)),JSON.stringify(entry.payload));
 f.context.cars=f.context.cars.map(car=>{const source=[...f.server.values()].flatMap(r=>r.payload).find(item=>item.id===car.id);return f.context.SnoteMoney.car(clone(source));});
 const base=f.bridge.context(f.context.activeCarId),car=base.car;f.sellInput.value='12,000,000';const drafts={memo:'서버 메모',repairs:[]};
 const vehicleContext=()=>({actor:f.context.currentUser,car:base.car,id:base.carId,opening:f.context.snote224VehicleOpen,cloud:true,scopeKey:f.bridge.context(base.carId)?.key||''});
 f.context.$=f.context.byId;f.context.snoteVehicleContext=vehicleContext;
 f.context.snoteVehicleSameView=context=>!!context&&context.actor===f.context.currentUser&&context.car===base.car&&String(f.context.activeCarId)===context.id&&context.opening===f.context.snote224VehicleOpen;
 f.context.snoteVehicleCurrent=context=>f.context.snoteVehicleSameView(context)&&f.bridge.context(context.id)?.key===context.scopeKey;
 f.context.snoteVehicleDraftBase={context:vehicleContext(),signature:JSON.stringify([[['detail-sell',f.sellInput.value,false],['detail-memo',drafts.memo,false]],drafts.repairs])};
 f.context.snoteVehicleDraftSignature=()=>JSON.stringify([[['detail-sell',f.sellInput.value,false],['detail-memo',drafts.memo,false]],drafts.repairs]);
 f.context.snoteVehicleHasChanges=()=>f.context.snoteVehicleDraftSignature()!==f.context.snoteVehicleDraftBase.signature;
 f.context.updateDetailSummary=()=>{};f.context.snoteVehicleSaveBusy=busy=>{f.context.priceBusy=busy;};f.context.byId('vehicle-overlay').dataset={};f.context.toast=()=>{};
 vm.runInContext(priceAcknowledge+priceDiscard,f.context);
 const data=pricedRecord();data.plate=base.plate;await f.bridge.save(base,data);
 return {...f,base,data,drafts,car,change:()=>f.bridge.changePrice(base,data,data.listings[0].id,{expectedSellWon:12000000})};
}
test('confirmed price change stores only sell with legacy wire conversion and acknowledges only its baseline',async()=>{
 const f=await priceCommitFixture();f.drafts.memo='미저장 메모';f.drafts.repairs.push({memo:'미저장 수리',amount:'500,000'});const before=clone(f.serverRecord()),baseline=JSON.parse(f.context.snoteVehicleDraftBase.signature),writes=f.calls.length;
 const value=await f.change();assert.deepEqual(clone(value),{ok:true,priceWon:28200000,saved:true});assert.equal(f.calls.length,writes+1);
 const after=f.serverRecord();assert.equal(after.sell,2820);assert.equal(f.car.sell,28200000);assert.equal(f.sellInput.value,'28,200,000');delete before.sell;delete after.sell;assert.deepEqual(after,before);
 const next=JSON.parse(f.context.snoteVehicleDraftBase.signature);assert.equal(next[0][0][1],'28,200,000');assert.deepEqual(next[0][1],baseline[0][1]);assert.deepEqual(next[1],baseline[1]);assert.equal(f.context.snoteVehicleHasChanges(),true);assert.equal(f.context.snoteVehicleUnconfirmedWrite,null);assert.equal(f.context.priceBusy,false);
 const calls=f.calls.length;assert.equal((await f.change()).saved,true);assert.equal(f.calls.length,calls,'An exact completed confirmation is idempotent');
});
test('price confirmation rejects dirty sell, changed old price or changed record before writing',async()=>{
 for(const change of[f=>{f.sellInput.value='13,000,000';},f=>{f.car.sell=13000000;},f=>{f.data.listings[0].priceWon++;}]){
  const f=await priceCommitFixture(),writes=f.calls.length;change(f);await assert.rejects(f.change(),error=>error.code==='CONTEXT_CHANGED');assert.equal(f.calls.length,writes);
 }
});
test('price-only save preserves edits made during the RPC and exposes a boolean generic save promise',async()=>{
 const f=await priceCommitFixture(),gate=f.hold(),pending=f.change();await gate.entered.promise;const general=f.context.snoteVehicleSaveTask.promise;
 f.sellInput.value='31,000,000';f.drafts.memo='저장 대기 중 추가 메모';gate.release.resolve();assert.equal((await pending).saved,true);assert.equal(await general,true);
 assert.equal(f.sellInput.value,'31,000,000');assert.equal(f.drafts.memo,'저장 대기 중 추가 메모');assert.equal(f.serverRecord().sell,2820);assert.equal(JSON.parse(f.context.snoteVehicleDraftBase.signature)[0][0][1],'28,200,000');assert.equal(f.context.snoteVehicleHasChanges(),true);
});
test('lost price ACK is reconciled without a second write and exact retry acknowledges the pending price',async()=>{
 const f=await priceCommitFixture(),writes=f.calls.length;f.invalidAck();await assert.rejects(f.change(),error=>error.code==='NETWORK');assert.equal(f.serverRecord().sell,2820);assert(f.context.snoteVehicleUnconfirmedWrite);assert.equal(f.S.queue.size,1);
 assert.equal((await f.change()).saved,true);assert.equal(f.calls.length,writes+1);assert.equal(f.context.snoteVehicleUnconfirmedWrite,null);assert.equal(f.S.queue.size,0);assert.equal(f.context.snoteVehicleHasChanges(),false);
});
test('failed price write remains retryable, and explicit discard rolls back only that price',async()=>{
 const f=await priceCommitFixture();f.drafts.memo='보존할 메모';f.failNext();await assert.rejects(f.change(),error=>error.code==='NETWORK');assert.equal(f.serverRecord().sell,1200);assert.equal(f.car.sell,28200000);assert.equal(f.context.snoteVehicleHasChanges(),true);
 assert.equal(f.context.snoteVehicleDiscardPending(),true);assert.equal(f.car.sell,12000000);assert.equal(f.sellInput.value,'12,000,000');assert.equal(f.drafts.memo,'보존할 메모');assert.equal((await f.context.flushActual()).ok,true);assert.equal(f.serverRecord().sell,1200);
 const retry=await priceCommitFixture();retry.failNext();await assert.rejects(retry.change());assert.equal((await retry.change()).saved,true);assert.equal(retry.serverRecord().sell,2820);
});
test('price change local storage failure restores its own optimistic price and leaves other inputs alone',async()=>{
 const f=await priceCommitFixture(),writes=f.calls.length;f.drafts.memo='남길 입력';f.localStorage.fail=true;await assert.rejects(f.change(),error=>error.code==='NETWORK');assert.equal(f.car.sell,12000000);assert.equal(f.sellInput.value,'12,000,000');assert.equal(f.drafts.memo,'남길 입력');assert.equal(f.calls.length,writes);assert.equal(f.context.snoteVehicleUnconfirmedWrite,null);
});
test('price confirmation denies readonly, sold, other pending saves and unmarked currency',async()=>{
 const accountant=await priceCommitFixture({role:'accountant',owner:OTHER}).catch(error=>error);assert.equal(accountant.code,'FORBIDDEN');
 for(const change of[f=>{f.car.status='판매완료';},f=>{f.S.saving=true;},f=>{f.S.conflict=true;},f=>{f.S.queue.add('finance:shared');},f=>{f.context.snoteVehicleUnconfirmedWrite={kind:'unrelated'};},f=>{delete f.car.moneyUnit;}]){
  const f=await priceCommitFixture(),writes=f.calls.length;change(f);await assert.rejects(f.change());assert.equal(f.calls.length,writes);
 }
 const admin=await priceCommitFixture({role:'admin',owner:OTHER});assert.equal((await admin.change()).saved,true);assert.equal(admin.calls.at(-1).p_owner,OTHER);
});
test('price RPC completion cannot update a newly opened vehicle input',async()=>{
 const f=await priceCommitFixture(),gate=f.hold(),pending=f.change().catch(error=>error);await gate.entered.promise;f.context.activeCarId='car-sibling';f.context.snote224VehicleOpen++;f.sellInput.value='다른 차량 입력';gate.release.resolve();assert.equal((await pending).code,'CONTEXT_CHANGED');assert.equal(f.sellInput.value,'다른 차량 입력');assert.equal(f.context.snoteVehicleUnconfirmedWrite,null);assert.equal(f.server.get(key(USER)).payload.find(car=>car.id==='car-sibling').sell,undefined);
});
test('retrying an uncertain price write preserves a subsequently typed price as an unsaved draft',async()=>{
 const f=await priceCommitFixture();f.invalidAck();await assert.rejects(f.change());f.sellInput.value='33,000,000';f.drafts.memo='실패 후 메모';assert.equal((await f.change()).saved,true);
 assert.equal(f.sellInput.value,'33,000,000');assert.equal(f.serverRecord().sell,2820);assert.equal(JSON.parse(f.context.snoteVehicleDraftBase.signature)[0][0][1],'28,200,000');assert.equal(f.context.snoteVehicleHasChanges(),true);assert.equal(f.drafts.memo,'실패 후 메모');
});
const noPriceRecord=()=>{const data=record();Object.assign(data.listings[0],{priceWon:null,priceCheckedAt:null,priceSource:null,priceStatus:'unavailable'});return data;};
const autoPriceResponse=(plate='12가3456')=>{const at=new Date().toISOString();return {ok:true,plate,verifiedAt:at,requiresConfirmation:true,listing:{id:'43000001',priceWon:54900000,priceCheckedAt:at,priceSource:'encar.com-ocr',priceStatus:'review'}};};
test('automatic price transport pins authentication to the fixed route and preserves the selected advertisement',async()=>{
 const f=ocrFixture(),base=f.bridge.context('car-a'),requests=[];f.context.fetch=async(url,init)=>{requests.push({url,init});return Response.json(autoPriceResponse());};
 const before=clone([...f.server]),data=await f.bridge.autoPrice(base,noPriceRecord());assert.equal(requests.length,1);assert.equal(requests[0].url,'/api/encar-auto-price');assert.equal(requests[0].init.headers.Authorization,'Bearer '+f.token);assert.equal(requests[0].init.redirect,'error');assert.equal(requests[0].init.cache,'no-store');assert.deepEqual(JSON.parse(requests[0].init.body),{plate:'12가3456',id:'43000001'});
 assert.equal(data.listings[0].priceWon,54900000);assert.equal(data.listings[0].priceStatus,'review');assert.equal(data.listings[0].sellerUrl,record().listings[0].sellerUrl);assert.deepEqual([...f.server],before);assert.equal(f.sellInput.events.length,0);
});
test('automatic price never uploads with another account token and uses a fixed setup error',async()=>{
 const f=ocrFixture(),base=f.bridge.context('car-a');f.S.client.auth.getSession=async()=>({data:{session:{access_token:f.token,user:{id:OTHER}}},error:null});await assert.rejects(f.bridge.autoPrice(base,noPriceRecord()),error=>error.code==='AUTH_REQUIRED');assert.equal(f.ocrCalls.length,0);
 f.S.client.auth.getSession=async()=>({data:{session:{access_token:f.token,user:{id:USER}}},error:null});f.context.fetch=async()=>Response.json({ok:false,code:'SETUP_REQUIRED',error:'PRIVATE_PROVIDER_MESSAGE'},{status:503});await assert.rejects(f.bridge.autoPrice(base,noPriceRecord()),error=>error.code==='AUTO_PRICE_SETUP_REQUIRED'&&!error.message.includes('PRIVATE_PROVIDER_MESSAGE'));
});
test('automatic price rejects a different plate or canonical ID and never chooses the first of multiple ads',async()=>{
 for(const change of[d=>{d.plate='34나7890';},d=>{d.listing.id='43000003';},d=>{d.listing.priceStatus='verified';}]){const f=ocrFixture(),base=f.bridge.context('car-a'),data=autoPriceResponse();change(data);f.context.fetch=async()=>Response.json(data);await assert.rejects(f.bridge.autoPrice(base,noPriceRecord()),error=>error.code==='INVALID_DATA');}
 const f=ocrFixture(),base=f.bridge.context('car-a'),data=noPriceRecord();data.listings.push({...data.listings[0],id:'43000003',sellerUrl:'https://fem.encar.com/cars/detail/43000003',trustedId:null,trustedUrl:null});await assert.rejects(f.bridge.autoPrice(base,data),error=>error.code==='AUTO_PRICE_AMBIGUOUS');assert.equal(f.ocrCalls.length,0);
});

function inventoryStartFixture(options={}){
 const f=fixture(options),owner=options.owner||USER,row=f.server.get(key(owner));
 Object.assign(row.payload.find(car=>car.id===f.context.activeCarId),{status:'판매중',purchaseAt:'2026-10-09',inventoryLoan:1000,inventoryLender:'검증금융',costs:{inventoryInterest:5.0959,advertising:7.89},vehicleMemo:'서버 메모',repairItems:[{memo:'서버 추가비용',amount:2}]});
 for(const[k,r]of f.server)f.localStorage.data.set(store(k.slice(5)),JSON.stringify(r.payload));
 f.context.cars=f.context.cars.map(c=>f.context.SnoteMoney.car(clone([...f.server.values()].flatMap(r=>r.payload).find(item=>item.id===c.id))));
 const car=f.context.cars.find(c=>c.id===f.context.activeCarId),drafts={memo:'서버 메모',repairs:[]},controls={
  'detail-inventory-interest':{value:'50,959',readOnly:true},'detail-inventory-loan':{value:'10,000,000'},'detail-inventory-lender':{value:'검증금융'},'detail-purchase-date':{value:'2026-10-09'},'detail-sold-date':{value:''}};
 for(const field of Object.values(controls))field.dataset={};
 const originalById=f.context.byId;f.context.byId=f.context.$=id=>controls[id]||originalById(id);
 f.context.Date=class extends Date{constructor(...args){super(...(args.length?args:['2026-11-09T03:00:00Z']));}static now(){return Date.parse('2026-11-09T03:00:00Z');}};
 f.context.ACC44_LENDER_LIMITS=[['검증금융',100000,6],['다른금융',100000,12]];
 f.context.COST_FIELDS=[];f.context.normalizeRepairItems=c=>c.repairItems||[];f.context.SnoteCustomCosts={normalize:value=>value||{},sum:()=>0};
 const vehicleContext=()=>({actor:f.context.currentUser,car,id:car.id,opening:f.context.snote224VehicleOpen,cloud:true,scopeKey:f.bridge.context(car.id)?.key||''});
 f.context.snoteVehicleContext=vehicleContext;
 f.context.snoteVehicleSameView=context=>!!context&&context.actor===f.context.currentUser&&context.car===car&&String(f.context.activeCarId)===context.id&&context.opening===f.context.snote224VehicleOpen;
 f.context.snoteVehicleCurrent=context=>f.context.snoteVehicleSameView(context)&&f.bridge.context(context.id)?.key===context.scopeKey;
 f.context.snoteVehicleDraftSignature=()=>JSON.stringify([[...Object.entries(controls).map(([id,field])=>[id,field.value,false]),['detail-memo',drafts.memo,false]],drafts.repairs]);
 f.context.snoteVehicleDraftBase={context:vehicleContext(),signature:f.context.snoteVehicleDraftSignature()};
 f.context.snoteVehicleHasChanges=()=>f.context.snoteVehicleDraftSignature()!==f.context.snoteVehicleDraftBase.signature;
 f.context.updateDetailSummary=()=>vm.runInContext('snote239DetailInterest()',f.context);f.context.readDetailMoney=v=>Number(String(v).replaceAll(',',''));
 f.context.snoteVehicleSaveBusy=busy=>{f.context.inventoryBusy=busy;};f.context.byId('vehicle-overlay').dataset={};f.context.toast=()=>{};f.context.renderCars=()=>{};
 vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../../assets/inventory-interest.js'),'utf8')+inventoryStartMath+priceAcknowledge+priceDiscard+inventoryStartBridge,f.context);
 const bridge=f.context.snoteInventoryStartBridge,base=bridge.context();
 return {...f,car,drafts,controls,start:bridge,base,save:date=>bridge.save(base,date||'2026-11-01')};
}

test('inventory start saves the date and derived won interest only, preserving drafts, peer rows and legacy wire money',async()=>{
 const f=inventoryStartFixture(),before=clone(f.serverRecord()),peer=clone(f.server.get(key(USER)).payload[1]),oldBaseline=JSON.parse(f.context.snoteVehicleDraftBase.signature);
 f.drafts.memo='미저장 메모';f.drafts.repairs.push({memo:'미저장 비용',amount:'123,000'});
 const value=await f.save();assert.deepEqual(clone(value),{ok:true,saved:true,startDate:'2026-11-01'});assert.equal(f.calls.length,1);
 const after=f.serverRecord();assert.equal(after.inventoryStartedAt,'2026-11-01');assert.equal(after.costs.inventoryInterest,1.3151);assert.equal(after.inventoryInterestSnapshot.amountWon,13151);assert.equal(after.inventoryInterestSnapshot.principalManwon,1000);
 assert.equal(f.car.costs.inventoryInterest,13151);assert.equal(f.controls['detail-inventory-interest'].value,'13,151');assert.equal(after.vehicleMemo,'서버 메모');assert.deepEqual(after.repairItems,before.repairItems);assert.deepEqual(f.server.get(key(USER)).payload[1],peer);
 delete after.inventoryStartedAt;delete after.inventoryInterestSnapshot;delete before.inventoryInterestSnapshot;after.costs.inventoryInterest=before.costs.inventoryInterest;assert.deepEqual(after,before);
 const baseline=JSON.parse(f.context.snoteVehicleDraftBase.signature);assert.equal(baseline[0][0][1],'13,151');assert.deepEqual(baseline[0].slice(1),oldBaseline[0].slice(1));assert.deepEqual(baseline[1],oldBaseline[1]);assert.equal(f.context.snoteVehicleHasChanges(),true);assert.equal(f.context.snoteVehicleUnconfirmedWrite,null);
 assert.equal((await f.save()).saved,true);assert.equal(f.calls.length,1,'An acknowledged date proposal is idempotent');
});
test('inventory start date validation rejects malformed calendar dates and future starts before persistence',async()=>{
 for(const date of['2026-02-30','2026/11/01','2026-1-01','2099-01-01','']){const f=inventoryStartFixture();await assert.rejects(f.start.save(f.base,date),e=>e.code==='INVALID_DATE');assert.equal(f.calls.length,0);assert.equal(Object.hasOwn(f.car,'inventoryStartedAt'),false);}
});
test('inventory start admin save targets the actual owner and preserves the actor dataset',async()=>{
 const f=inventoryStartFixture({role:'admin',owner:OTHER}),own=clone(f.server.get(key(USER)));await f.save();assert.equal(f.calls[0].p_owner,OTHER);assert.deepEqual(f.server.get(key(USER)),own);assert.equal(f.serverRecord().inventoryStartedAt,'2026-11-01');
});
test('inventory start is denied for sold, read-only, pending, changed financial basis and switched actors',async()=>{
 for(const change of[f=>{f.car.status='판매완료';},f=>{f.context.currentUser={...f.context.currentUser,role:'accountant'};},f=>{f.context.snoteVehicleSaveTask={};},f=>{f.context.snoteVehicleUnconfirmedWrite={kind:'other'};},f=>{f.car.inventoryLoan=20000000;},f=>{f.context.currentUser={username:'other',role:'dealer'};}]){
  const f=inventoryStartFixture();change(f);await assert.rejects(f.save());assert.equal(f.calls.length,0);
 }
});
test('inventory partial acknowledgement keeps dirty loan, lender, purchase date and later memo outside the date write',async()=>{
 const f=inventoryStartFixture(),gate=f.hold(),pending=f.save();await gate.entered.promise;
 f.controls['detail-inventory-loan'].value='20,000,000';f.controls['detail-inventory-lender'].value='다른금융';f.controls['detail-purchase-date'].value='2026-10-01';f.drafts.memo='RPC 중 메모';f.context.updateDetailSummary();gate.release.resolve();await pending;
 const row=f.serverRecord();assert.equal(row.inventoryLoan,1000);assert.equal(row.inventoryLender,'검증금융');assert.equal(row.purchaseAt,'2026-10-09');assert.equal(row.vehicleMemo,'서버 메모');assert.equal(row.costs.inventoryInterest,1.3151);
 const baseline=JSON.parse(f.context.snoteVehicleDraftBase.signature)[0];assert.equal(baseline.find(f=>f[0]==='detail-inventory-interest')[1],'13,151');assert.equal(f.controls['detail-inventory-interest'].value,'52,603');assert.equal(f.context.snoteVehicleHasChanges(),true);
});
test('inventory start missing APR preserves a manually edited interest field and its dirty baseline',async()=>{
 const f=inventoryStartFixture();f.context.ACC44_LENDER_LIMITS=[];f.controls['detail-inventory-interest'].value='7,777';await f.save();
 assert.equal(f.serverRecord().costs.inventoryInterest,5.0959);assert.equal(f.controls['detail-inventory-interest'].value,'7,777');assert.equal(JSON.parse(f.context.snoteVehicleDraftBase.signature)[0][0][1],'50,959');assert.equal(f.context.snoteVehicleHasChanges(),true);
});
test('inventory uncertain ACK can reopen with its original proposal and reconcile without a duplicate write',async()=>{
 const f=inventoryStartFixture();f.invalidAck();await assert.rejects(f.save());assert.equal(f.calls.length,1);assert.equal(f.serverRecord().inventoryStartedAt,'2026-11-01');
 const reopened=f.start.context();assert.equal(reopened,f.base);assert.equal(f.start.read(reopened).pendingDate,'2026-11-01');const result=await f.start.save(reopened,'2026-11-01');assert.equal(result.saved,true);assert.equal(f.calls.length,1);assert.equal(f.context.snoteVehicleUnconfirmedWrite,null);
});
test('inventory failed write retry and discard preserve only the staged date and derived interest',async()=>{
 const f=inventoryStartFixture();f.failNext();await assert.rejects(f.save());assert.equal(f.start.context(),f.base);await f.save();assert.equal(f.calls.length,2);assert.equal(f.serverRecord().inventoryStartedAt,'2026-11-01');
 const g=inventoryStartFixture();g.failNext();await assert.rejects(g.save());g.car.costs.advertising=12345;assert.equal(g.context.snoteVehicleDiscardPending(),true);assert.equal(Object.hasOwn(g.car,'inventoryStartedAt'),false);assert.equal(g.car.costs.inventoryInterest,50959);assert.equal(g.car.costs.advertising,12345);assert.equal(g.context.snoteVehicleUnconfirmedWrite,null);
});
test('inventory quota rollback and late vehicle transitions cannot acknowledge or overwrite the next view',async()=>{
 const f=inventoryStartFixture(),before=clone(f.car);f.localStorage.fail=true;await assert.rejects(f.save());assert.deepEqual(clone(f.car),before);assert.equal(f.calls.length,0);
 const g=inventoryStartFixture(),gate=g.hold(),operation=g.save();await gate.entered.promise;g.context.activeCarId='car-sibling';g.context.snote224VehicleOpen++;gate.release.resolve();await assert.rejects(operation);assert.equal(g.server.get(key(USER)).payload[1].inventoryStartedAt,undefined);assert.equal(g.context.snoteVehicleUnconfirmedWrite,null);
});
test('inventory confirmed marker requires an integer revision and later successful background ACK clears it before a fresh proposal',async()=>{
 const f=inventoryStartFixture();f.invalidAck();await assert.rejects(f.save());const pending=f.context.snoteVehicleUnconfirmedWrite;
 for(const revision of[NaN,Infinity,8.5]){f.S.revisions.set(key(USER),revision);assert.equal(pending.confirmed(),false);}
 f.S.revisions.set(key(USER),7);await f.context.flushActual();const base=f.start.context();assert.equal(f.context.snoteVehicleUnconfirmedWrite,null);assert.notEqual(base,f.base);assert.equal(base.car.inventoryStartedAt,'2026-11-01');assert.equal(f.calls.length,1);
});

const externalRecord=()=>{
 const value=noPriceRecord(),item=value.listings[0];item.trustedId=null;item.trustedUrl=null;
 item.externalVerification={source:'trust-encar',sourceUrl:'https://nnov.trust-encar.ru/auto/'+item.id+'/',checkedAt:value.verifiedAt,advertisedAt:'2026-10-21',modifiedAt:null};
 return value;
};
test('external advertisement provenance survives actual CAS storage and a fresh account reload without touching sibling records',async()=>{
 const f=fixture(),before=clone([...f.server]),value=externalRecord();
 assert.equal((await f.bridge.save(f.bridge.context('car-a'),value)).ok,true);
 assert.deepEqual(f.serverRecord().encarLinks,value);
 assert.deepEqual(f.server.get(key(USER)).payload[1],before[0][1].payload[1]);
 assert.deepEqual(f.server.get(key(OTHER)),before[1][1]);
 const restored=fixture({server:[...f.server]});assert.deepEqual(restored.context.cars[0].encarLinks,value);
 assert.equal((await restored.bridge.save(restored.bridge.context('car-a'),value)).ok,true);
 assert.deepEqual(restored.serverRecord().encarLinks.listings[0].externalVerification,value.listings[0].externalVerification);
});
test('search-index provenance survives scoped CAS and reload without becoming original-page or price verification',async()=>{
 const f=ocrFixture(),base=f.bridge.context('car-a'),value=externalRecord();
 Object.assign(value.listings[0].externalVerification,{method:'search-index',advertisedAt:null,modifiedAt:null});
 await f.bridge.save(base,value);const before=clone([...f.server]),writes=f.calls.length;
 assert.deepEqual(f.serverRecord().encarLinks,value);
 const restored=fixture({server:[...f.server]});assert.deepEqual(restored.context.cars[0].encarLinks,value);
 await assert.rejects(f.bridge.autoPrice(base,value),error=>error.code==='EXTERNAL_ONLY');
 assert.throws(()=>f.bridge.applyPrice(base,value,'43000001'),error=>error.code==='INVALID_DATA');
 await assert.rejects(f.bridge.changePrice(base,value,'43000001',{expectedSellWon:12000000}),error=>error.code==='INVALID_DATA');
 assert.equal(f.ocrCalls.length,0);assert.equal(f.calls.length,writes);assert.deepEqual([...f.server],before);
});
test('external metadata schema rejects malformed sources, dates, aliases and price claims before any database write',async()=>{
 const changes=[
  data=>{data.listings[0].externalVerification=null;},
  data=>{data.listings[0].externalVerification.source='encar.com';},
  data=>{data.listings[0].externalVerification.sourceUrl='https://nnov.trust-encar.ru.evil.example/auto/43000001/';},
  data=>{data.listings[0].externalVerification.sourceUrl='https://nnov.trust-encar.ru/auto/43000003/';},
  data=>{data.listings[0].externalVerification.sourceUrl='https://nnov.trust-encar.ru:443/auto/43000001/';},
  data=>{data.listings[0].externalVerification.sourceUrl='https://user:pass@nnov.trust-encar.ru/auto/43000001/';},
  data=>{data.listings[0].externalVerification.sourceUrl='https://nnov.trust-encar.ru/catalog/?action=delete';},
  data=>{data.listings[0].externalVerification.advertisedAt='2026-02-30';},
  data=>{data.listings[0].externalVerification.modifiedAt='2026-13-01';},
  data=>{data.listings[0].externalVerification.checkedAt=new Date(Date.now()+120000).toISOString();},
  data=>{data.listings[0].externalVerification.phone='PRIVATE';},
  data=>{data.listings[0].externalVerification.method='original';},
  data=>{data.listings[0].externalVerification.method=null;},
  data=>{data.listings[0].externalVerification.method='search-index';},
  data=>{data.listings[0].trustedId='43000002';data.listings[0].trustedUrl=record().listings[0].trustedUrl;},
  data=>{Object.assign(data.listings[0],{priceWon:37770000,priceCheckedAt:data.verifiedAt,priceSource:'encar-api.com',priceStatus:'verified'});}
 ];
 for(const mutate of changes){const f=fixture(),value=externalRecord(),before=clone([...f.server]);mutate(value);
  await assert.rejects(f.bridge.save(f.bridge.context('car-a'),value),error=>error.code==='INVALID_DATA');
  assert.equal(f.calls.length,0);assert.deepEqual([...f.server],before);
 }
});
test('external-only saved links cannot enter automatic price transport, reviewed quote application or server price changes',async()=>{
 const f=ocrFixture(),base=f.bridge.context('car-a'),value=externalRecord();
 await f.bridge.save(base,value);const before=clone([...f.server]),writes=f.calls.length;
 await assert.rejects(f.bridge.autoPrice(base,value),error=>error.code==='EXTERNAL_ONLY');
 assert.equal(f.ocrCalls.length,0);
 assert.throws(()=>f.bridge.applyPrice(base,value,'43000001'),error=>error.code==='INVALID_DATA');
 await assert.rejects(f.bridge.changePrice(base,value,'43000001',{expectedSellWon:12000000}),error=>error.code==='INVALID_DATA');
 assert.equal(f.calls.length,writes);assert.deepEqual([...f.server],before);assert.equal(f.sellInput.events.length,0);
});
