'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const core=fs.readFileSync(require.resolve('../snote-app-core.js'),'utf8');
const from=core.indexOf('async function snote281OfferScannerDocuments('),until=core.indexOf('// 미디어 구조:',from);
assert(from>=0&&until>from);const source=core.slice(from,until);
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
function fixture(options={}){
 const events=[],notices=[],actor={username:'cld_synthetic_dealer',role:options.role||'dealer'},row={id:'new-own-car',ownerId:'cld_synthetic_dealer',plate:'123가4567'};
 let open=true,active=null,offers=0;const button={disabled:false},form={querySelector:()=>button,reset:()=>events.push('form-reset')};
 const attempt={row,mode:options.mode||'purchase',actor,cloud:options.cloud!==false,cloudContext:{key:'verified-owner'},catalogEligible:false,staged:true,inflight:false,completed:false,session:1,attachment:null};
 const box={window:{},document:{activeElement:null,querySelectorAll:()=>[]},currentUser:actor,cars:[row],route:'dashboard',snote220RegistrationSession:1,snotePurchaseRegistrationAttempt:attempt,
  $:()=>({classList:{contains:()=>open}}),isAccountant:()=>box.currentUser?.role==='accountant',snotePurchaseAttemptCurrent:value=>value===attempt&&box.currentUser===actor,
  closeAdd:()=>{events.push('close');open=false;box.snote220RegistrationSession++;return Promise.resolve(true);},buildStats:()=>events.push('stats'),toast:value=>notices.push(value),
  snote226SetSalesMonth:()=>events.push('sale-month'),snote226SoldMonth:()=>null,navigate:async target=>{events.push('navigate');box.route=target;return true;}};
 const offer=async value=>{events.push('offer');offers++;assert.equal(value.isCurrent(),true);return options.offer?options.offer(value):false;};
 box.window.SnotePurchaseRegistration={setSaving:()=>{},reset:()=>events.push('registration-reset')};
 box.window.snoteVehicleTaxonomyBridge={context:()=>({key:'verified-owner'}),confirmVehicle:async(_context,id)=>{events.push('server-confirm');assert.equal(id,row.id);if(options.confirmFailure)throw Error('서버 저장 확인 실패');}};
 if(!options.noSuccessModule)box.window.SnotePurchaseRegistrationSuccess={complete:async value=>{events.push('success');assert.equal(attempt.vehicleSaved,true);assert.equal(open,false);box.route=value.target;if(options.reveal)await options.reveal(value,box);return options.revealed!==false;}};
 box.window.snoteScannerVehicleImportBridge={context:id=>{events.push('context');assert.equal(attempt.vehicleSaved,true);if(options.noContext)return null;active={id,key:'lease-'+id};return active;},current:value=>value===active&&box.currentUser===actor};
 box.window.snoteResetScannerVehicleImport=expected=>{events.push('reset-import');assert(expected,'A late cleanup must always identify its own lease');if(expected===active)active=null;};
 box.window.SnoteFeatures={load:async name=>{events.push('lazy-load');assert.equal(name,'scannerVehicleImport');if(options.load)await options.load(box);box.window.SnoteScannerVehicleImport={offer};}};
 vm.createContext(box);vm.runInContext(source,box);
 return{box,actor,row,attempt,events,notices,button,save:()=>box.saveCar({preventDefault(){},target:form}),offers:()=>offers,active:()=>active,open:()=>open};
}
test('real saveCar offers documents only after server confirmation, closing and successful list reveal',async()=>{
 const f=fixture();await f.save();assert.equal(f.attempt.completed,true);assert.equal(f.box.snotePurchaseRegistrationAttempt,null);assert.equal(f.offers(),1);assert.equal(f.box.route,'buy');assert.equal(f.active(),null);
 const order=['server-confirm','close','success','context','lazy-load','offer','reset-import'].map(name=>f.events.indexOf(name));assert(order.every((value,index)=>value>=0&&(!index||value>order[index-1])));assert.equal(f.notices.length,0);
});
test('new sold vehicle registration and the existing navigation fallback keep the same ordering',async()=>{
 for(const noSuccessModule of[false,true]){const f=fixture({mode:'sale',noSuccessModule});await f.save();assert.equal(f.box.route,'sell');assert.equal(f.offers(),1);assert.equal(f.attempt.completed,true);assert(f.events.indexOf('offer')>f.events.indexOf(noSuccessModule?'navigate':'success'));}
});
test('administrators, accountants, local demo saves and missing online scopes never load the import feature',async()=>{
 for(const options of[{role:'admin'},{role:'accountant'},{cloud:false},{noContext:true}]){const f=fixture(options);await f.save();assert.equal(f.offers(),0);assert(!f.events.includes('lazy-load'));if(options.role!=='accountant')assert.equal(f.attempt.completed,true);}
});
test('a failed server ACK or interrupted reveal never searches accountant documents',async()=>{
 const failed=fixture({confirmFailure:true});await failed.save();assert.equal(failed.attempt.completed,false);assert.equal(failed.open(),true);assert(!failed.events.includes('context'));assert.equal(failed.offers(),0);
 const interrupted=fixture({revealed:false});await interrupted.save();assert.equal(interrupted.attempt.completed,true);assert(!interrupted.events.includes('context'));assert.equal(interrupted.offers(),0);
});
test('optional module and offer failures keep registration completed and release the scoped import lease',async()=>{
 for(const options of[{load:async()=>{throw Error('private module failure');}},{offer:async()=>{throw Error('private import failure');}}]){const f=fixture(options);await f.save();assert.equal(f.attempt.completed,true);assert.equal(f.box.snotePurchaseRegistrationAttempt,null);assert.equal(f.open(),false);assert.equal(f.active(),null);assert(f.notices.some(value=>value==='차량은 등록되었습니다. 서버 서류를 불러오지 못했습니다.'));assert(!f.notices.some(value=>value.includes('private')));}
});
test('a changed actor or reopened registration during lazy loading suppresses a late popup',async()=>{
 for(const load of[async box=>{box.currentUser={...box.currentUser};},async box=>{box.snote220RegistrationSession++;}]){const f=fixture({load});await f.save();assert.equal(f.attempt.completed,true);assert.equal(f.offers(),0);assert.equal(f.notices.length,0);assert(f.events.includes('reset-import'));}
});
test('an import cancellation preserves the saved vehicle and does not request another confirmation or save',async()=>{
 const f=fixture({offer:async()=>false});await f.save();assert.equal(f.attempt.completed,true);assert.equal(f.box.cars[0],f.row);assert.equal(f.events.filter(value=>value==='server-confirm').length,1);assert.equal(f.offers(),1);assert.equal(f.notices.length,0);
});
test('focus restoration resolves the current vehicle row after media rendering replaces its DOM node',async()=>{
 let f;const first={dataset:{registrationCarId:'new-own-car'},getClientRects:()=>[{}]},replacement={...first};let nodes=[first];
 f=fixture({offer:async value=>{assert.equal(typeof value.returnFocus,'function');assert.equal(value.returnFocus(),first);nodes=[replacement];assert.equal(value.returnFocus(),replacement);f.box.currentUser={...f.actor};assert.equal(value.returnFocus(),null);return false;}});
 f.box.document.querySelectorAll=()=>nodes;await f.save();assert.equal(f.attempt.completed,true);assert.equal(f.offers(),1);
});
test('an older offer finally identifies its own lease and cannot clear a newer offer',async()=>{
 const f=fixture(),a=deferred(),b=deferred();let count=0,active=null;const resets=[];
 await f.box.closeAdd();f.box.route='buy';f.box.window.snoteScannerVehicleImportBridge={context:id=>active={id},current:context=>active===context};
 f.box.window.snoteResetScannerVehicleImport=context=>{resets.push(context.id);if(active===context)active=null;};
 f.box.window.SnoteScannerVehicleImport={offer:()=>++count===1?a.promise:b.promise};
 const valid=()=>true,first=f.box.snote281OfferScannerDocuments({id:'first',actor:f.actor,valid,target:'buy'});await Promise.resolve();
 const second=f.box.snote281OfferScannerDocuments({id:'second',actor:f.actor,valid,target:'buy'});await Promise.resolve();
 // This fixture calls the helper after registration has already closed.
 a.resolve(false);await first;assert.equal(active?.id,'second');b.resolve(false);await second;assert.equal(active,null);assert.deepEqual(resets,['first','second']);
});
