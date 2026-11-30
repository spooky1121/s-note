'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const sourceFile=fs.readFileSync(require.resolve('../snote-app-cloud.js'),'utf8');
const from=sourceFile.indexOf('// Dealer registration imports only confirmed scanner documents'),to=sourceFile.indexOf('// End dealer scanner document import bridge.',from);
assert(from>=0&&to>from,'The real cloud bridge must be available');
const source=sourceFile.slice(from,to),USER='11111111-1111-4111-8111-111111111111',PEER='22222222-2222-4222-8222-222222222222',COMPANY='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',FOREIGN='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',ID='33333333-3333-4333-8333-333333333333',REQUEST='44444444-4444-4444-8444-444444444444';
const alias=value=>'cld_'+value.replaceAll('-','').slice(0,18),plain=value=>JSON.parse(JSON.stringify(value)),tick=()=>new Promise(resolve=>setImmediate(resolve));
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};}
function node(open=false,hidden=false){const classes=new Set(open?['open']:[]);return{hidden,classList:{contains:value=>classes.has(value),add:value=>classes.add(value),remove:value=>classes.delete(value)}};}
function fixture(options={}){
 const nodes={overlay:node(), 'vehicle-overlay':node(), 'zc-auto-reg-overlay':node(false,true), 'auth-shell':node(), 'zc-cloud-gate':node(false,true)};
 nodes['auth-shell'].classList.add('hidden');
 const car={id:'newly-confirmed-vehicle',ownerId:alias(USER),plate:'123가 4567'},member={user_id:USER,company_id:COMPANY,active:true,role:'dealer'};
 const events=new Map(),timers=new Map(),intervals=new Map(),observers=[],calls={auth:0,fetch:[],cancel:0,clientReset:0,clientCreate:0,archiveReset:0,refresh:0};let serial=0;
 const box={console,Response,TextDecoder,Uint8Array,AbortController,Set,Map,WeakMap,Object,JSON,Number,String,Error,Promise,
  S:{ready:true,loading:false,client:{synthetic:true},user:{id:USER},company:{id:COMPANY},members:[member],carScopes:new WeakMap()},currentUser:{username:alias(USER),role:'dealer'},cars:[car],route:'buy',gate:nodes['zc-cloud-gate'],snoteNavigationSession:'navigation-one',snote220RegistrationSession:7,snote220CatalogEpoch:3,snote174VehicleDocumentSnapshot:{old:true},ownerAlias:alias,
  byId:id=>nodes[id],snoteWorkspaceVisible:()=>box.visible!==false&&box.gate.hidden===true,visible:true,
  setTimeout(fn,ms){const id=++serial;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id),setInterval(fn,ms){const id=++serial;intervals.set(id,{fn,ms});return id;},clearInterval:id=>intervals.delete(id),
  MutationObserver:class{constructor(fn){this.fn=fn;this.active=true;observers.push(this);}observe(){}disconnect(){this.active=false;}},
  snote238RegistrationReset(){calls.archiveReset++;},async serverMediaRefresh(){calls.refresh++;if(options.refresh)return options.refresh(box);},
  profile:null,sessionId:'verified-session-one',bound:null,
  snoteProfileContext:()=>box.profile,snoteProfileCurrent:profile=>!!profile&&profile.key===box.profile?.key&&profile.client===box.S.client,
  async snoteProfilePinned(profile){calls.auth++;if(options.auth)return options.auth(profile,box);return box.bound;},snoteIdleSessionId:session=>session?.sessionId||null,
  async fetch(url,init){calls.fetch.push({url,init,body:JSON.parse(init.body)});if(options.fetch)return options.fetch(url,init,box);const input=JSON.parse(init.body);return new Response(JSON.stringify(input.action==='candidates'?{ok:true,companyId:COMPANY,ownerId:USER,carId:car.id,plate:'123가4567',candidates:[],existingGroups:[],truncated:false}:{ok:true,companyId:COMPANY,ownerId:USER,carId:car.id,plate:'123가4567',requestId:input.requestId,id:input.id,revision:input.revision,documentType:input.documentType,group:input.group,status:options.status||'linked',duplicate:false}),{headers:{'Content-Type':'application/json'}});}
 };
 box.profile={key:'profile-one',userId:USER,companyId:COMPANY,client:box.S.client};box.bound={user:{id:USER},session:{user:{id:USER},sessionId:box.sessionId},token:'synthetic-pinned-token'};box.snoteIdleVerifiedSessions=new WeakMap([[box.S.client,{userId:USER,sessionId:box.sessionId}]]);
 box.window={addEventListener(name,fn){if(!events.has(name))events.set(name,[]);events.get(name).push(fn);},SnoteScannerVehicleImport:{cancel(){calls.cancel++;}},SnoteScannerImportClient:{create(config){calls.clientCreate++;box.clientConfig=config;return{reset(){calls.clientReset++;},candidates(context,current){return config.request(context,{action:'candidates',...(options.extraInput||{})},current);},importDocument(context,value,current){return config.request(context,{...value,action:'import',...(options.extraInput||{})},current);}};}}};
 vm.createContext(box);vm.runInContext(source,box);const bridge=box.window.snoteScannerVehicleImportBridge;
 return{box,bridge,car,member,nodes,calls,timers,intervals,context:()=>bridge.context(car.id),fire(name){for(const fn of events.get(name)||[])fn({type:name});},watch(){for(const {fn}of [...intervals.values()])fn();},mutate(){for(const observer of observers)if(observer.active)observer.fn();},close(){box.window.snoteResetScannerVehicleImport();}};
}
const selection={requestId:REQUEST,id:ID,revision:1,documentType:'registration',group:'registration'};
function abortingFetch(_url,init){return new Promise((_,reject)=>{init.signal.addEventListener('abort',()=>reject(Object.assign(Error('aborted'),{name:'AbortError'})),{once:true});});}

test('a freshly confirmed own car needs no global WeakMap provenance and exposes only a frozen display scope',async()=>{
 for(const page of ['buy','sell']){const f=fixture();try{f.box.route=page;f.box.S.ready=false;assert.equal(f.context(),null);f.box.S.ready=true;const context=f.context();assert(context);assert.equal(f.bridge.current(context),true);assert.equal(f.context(),context);assert.equal(f.box.S.carScopes.get(f.car),undefined);assert(Object.isFrozen(context));assert.deepEqual(Object.keys(context),['ready','key','companyId','ownerId','carId','plate']);assert.equal(context.ownerId,USER);assert.equal(context.plate,'123가4567');assert.equal(f.calls.fetch.length,0);assert.equal(f.bridge.current({...context}),false);}finally{f.close();}}
});
test('non-dealers, unverified identities, foreign or ambiguous cars and open registration/detail overlays receive no lease',()=>{
 const cases=[f=>{f.box.currentUser.role='admin';f.member.role='admin';},f=>{f.box.currentUser.role='accountant';f.member.role='accountant';},f=>{f.member.active=false;},f=>{f.member.company_id=FOREIGN;},f=>{f.box.currentUser.username=alias(PEER);},f=>{f.box.S.user.id='invalid';},f=>{f.box.S.company.id='invalid';},f=>{f.box.S.loading=true;},f=>{f.box.visible=false;},f=>{f.box.route='dashboard';},f=>{f.car.ownerId=alias(PEER);},f=>{f.car.companyId=FOREIGN;},f=>{f.box.cars.push({...f.car});},f=>{f.car.plate='PRIVATE';},f=>{f.box.snoteNavigationSession=null;},f=>{f.box.snoteIdleVerifiedSessions.delete(f.box.S.client);},f=>{f.box.snoteIdleVerifiedSessions.set(f.box.S.client,{userId:PEER,sessionId:'verified-session-one'});},f=>{f.box.profile.companyId=FOREIGN;},f=>{f.nodes['auth-shell'].classList.remove('hidden');},f=>{f.nodes.overlay.classList.add('open');},f=>{f.nodes['vehicle-overlay'].classList.add('open');},f=>{f.nodes['zc-auto-reg-overlay'].hidden=false;},f=>{f.box.S.members.push({...f.member});}];
 for(const mutate of cases){const f=fixture();try{mutate(f);assert.equal(f.context(),null);assert.equal(f.calls.auth,0);assert.equal(f.calls.fetch.length,0);}finally{f.close();}}
 const f=fixture();try{const collision=USER.slice(0,24)+'999999999999';assert.equal(alias(collision),alias(USER));f.box.S.members.push({...f.member,user_id:collision});assert.equal(f.context(),null);}finally{f.close();}
});
test('actor, user, client, session, profile, navigation, registration, catalog, car and plate replacements invalidate the lease',()=>{
 const cases=[f=>{f.box.currentUser={...f.box.currentUser};},f=>{f.box.S.user={...f.box.S.user};},f=>{f.box.S.client={synthetic:'other'};},f=>{f.box.S.company={id:FOREIGN};},f=>{f.box.profile={...f.box.profile,key:'new-profile'};},f=>{f.box.snoteIdleVerifiedSessions.set(f.box.S.client,{userId:USER,sessionId:'new-session'});},f=>{f.box.snoteNavigationSession='new-navigation';},f=>{f.box.snote220RegistrationSession++;},f=>{f.box.snote220CatalogEpoch++;},f=>{f.box.cars=[{...f.car}];},f=>{f.car.plate='45나6789';},f=>{f.box.route='sell';}];
 for(const mutate of cases){const f=fixture();try{const context=f.context();mutate(f);assert.equal(f.bridge.current(context),false);assert.equal(f.calls.cancel,1);assert.equal(f.intervals.size,0);}finally{f.close();}}
});
test('the pinned token and authoritative context fields are sent with safe same-origin JSON transport',async()=>{
 const f=fixture({extraInput:{companyId:FOREIGN,ownerId:PEER,carId:'wrong-car',plate:'45나6789',token:'untrusted',private:'private'}});try{
  const context=f.context();await f.bridge.candidates(context);await f.bridge.importDocument(context,selection);
  assert.deepEqual(f.calls.fetch.map(entry=>entry.body),[{action:'candidates',companyId:COMPANY,carId:f.car.id,plate:'123가4567'},{action:'import',companyId:COMPANY,carId:f.car.id,plate:'123가4567',...selection}]);
  for(const {url,init}of f.calls.fetch){assert.equal(url,'/api/dealer-scanner-documents');assert.equal(init.method,'POST');assert.equal(init.credentials,'omit');assert.equal(init.cache,'no-store');assert.equal(init.redirect,'error');assert.equal(init.referrerPolicy,'no-referrer');assert.equal(init.headers.Authorization,'Bearer synthetic-pinned-token');assert.equal(init.headers['Content-Type'],'application/json');assert.equal(init.signal.aborted,true);}
  assert.equal(f.box.clientConfig.current(context),true);assert.equal(f.box.clientConfig.companyId(context),COMPANY);assert.equal(f.box.clientConfig.ownerId(context),USER);assert.equal(f.calls.archiveReset,1);assert.equal(f.box.snote174VehicleDocumentSnapshot,null);assert.equal(f.calls.refresh,0);
 }finally{f.close();}
});
test('caller cancellation and forged contexts fail before authentication, including a throwing callback',async()=>{
 const f=fixture();try{const context=f.context();for(const callback of [()=>false,()=>{throw Error('private');}])assert.throws(()=>f.bridge.candidates(context,callback),{code:'SCANNER_CONTEXT_CHANGED'});await assert.rejects(f.box.snote281ScannerImportRequest({...context},{action:'candidates'}),{code:'SCANNER_CONTEXT_CHANGED'});assert.equal(f.calls.auth,0);assert.equal(f.calls.fetch.length,0);}finally{f.close();}
});
test('a caller invalidated during pinned authentication cannot send any API request',async()=>{
 const gate=deferred();let caller=true;const f=fixture({auth:()=>gate.promise});try{const context=f.context(),pending=f.bridge.candidates(context,()=>caller);await tick();caller=false;gate.resolve(f.box.bound);await assert.rejects(pending,{code:'SCANNER_CONTEXT_CHANGED'});assert.equal(f.calls.fetch.length,0);}finally{f.close();}
});
test('pinned actor, session or token mismatch revokes only the current import lease',async()=>{
 for(const mutate of [f=>{f.box.bound.user.id=PEER;},f=>{f.box.bound.session.user.id=PEER;},f=>{f.box.bound.session.sessionId='foreign-session';},f=>{f.box.bound.token='';}]){const f=fixture();try{const context=f.context();mutate(f);await assert.rejects(f.bridge.candidates(context),{code:'FORBIDDEN'});assert.equal(f.calls.fetch.length,0);assert.equal(f.bridge.current(context),false);assert.equal(f.context(),null);assert.equal(f.calls.cancel,1);f.fire('snote:auth-reset');assert(f.context());}finally{f.close();}}
});
test('overlay observation aborts a pending authentication and discards its later completion',async()=>{
 const gate=deferred(),f=fixture({auth:()=>gate.promise});try{const context=f.context(),pending=f.bridge.candidates(context);await tick();f.nodes.overlay.classList.add('open');f.mutate();await assert.rejects(pending,{code:'SCANNER_CONTEXT_CHANGED'});gate.resolve(f.box.bound);await tick();assert.equal(f.calls.fetch.length,0);assert.equal(f.calls.cancel,1);assert.equal(f.timers.size,0);assert.equal(f.intervals.size,0);}finally{f.close();}
});
test('identity watch aborts pending API work before it can update the closed UI',async()=>{
 const f=fixture({fetch:abortingFetch});try{const context=f.context(),pending=f.bridge.importDocument(context,selection);await tick();assert.equal(f.calls.fetch.length,1);const signal=f.calls.fetch[0].init.signal;f.box.snote220RegistrationSession++;f.watch();assert.equal(signal.aborted,true);await assert.rejects(pending,{code:'SCANNER_CONTEXT_CHANGED'});assert.equal(f.calls.archiveReset,0);assert.equal(f.calls.refresh,0);assert.equal(f.calls.cancel,1);assert.equal(f.timers.size,0);}finally{f.close();}
});
test('a late fetch response after an account change cannot clear document caches or restore the old lease',async()=>{
 const gate=deferred(),f=fixture({fetch:()=>gate.promise});try{const context=f.context(),pending=f.bridge.importDocument(context,selection);await tick();f.box.currentUser={username:alias(PEER),role:'dealer'};f.watch();gate.resolve(new Response(JSON.stringify({status:'linked'})));await assert.rejects(pending,{code:'SCANNER_CONTEXT_CHANGED'});assert.equal(f.calls.archiveReset,0);assert.deepEqual(f.box.snote174VehicleDocumentSnapshot,{old:true});assert.equal(f.intervals.size,0);}finally{f.close();}
});
test('read and mutation timeouts are separate and only a sent mutation has an uncertain outcome',async()=>{
 for(const mutation of [false,true]){const f=fixture({fetch:abortingFetch});try{const context=f.context(),pending=mutation?f.bridge.importDocument(context,selection):f.bridge.candidates(context);await tick();const timer=[...f.timers.values()].find(entry=>entry.ms===(mutation?90000:30000));assert(timer);timer.fn();await assert.rejects(pending,error=>error.code==='NETWORK'&&error.uncertain===mutation);assert.equal(f.calls.fetch.length,1);assert.equal(f.timers.size,0);}finally{f.close();}}
 const gate=deferred(),f=fixture({auth:()=>gate.promise});try{const pending=f.bridge.importDocument(f.context(),selection);await tick();const timer=[...f.timers.values()].find(entry=>entry.ms===10000);assert(timer);timer.fn();await assert.rejects(pending,error=>error.code==='NETWORK'&&error.uncertain===false);assert.equal(f.calls.fetch.length,0);gate.resolve(f.box.bound);}finally{f.close();}
});
test('JSON reading is bounded to 64 KiB and rejects malformed UTF-8 or missing response streams',async()=>{
 const f=fixture({fetch:async()=>new Response('{}'+' '.repeat(65534))});try{assert.deepEqual(plain(await f.bridge.candidates(f.context())),{});}finally{f.close();}
 for(const response of [()=>new Response('{}'+' '.repeat(65535)),()=>new Response('{bad-json'),()=>new Response(new Uint8Array([255,254])),()=>({ok:true,status:200,body:null})])for(const mutation of [false,true]){const f=fixture({fetch:async()=>response()});try{const context=f.context();await assert.rejects(mutation?f.bridge.importDocument(context,selection):f.bridge.candidates(context),error=>error.code==='SCANNER_INVALID_RESPONSE'&&error.uncertain===mutation);assert.equal(f.calls.archiveReset,0);assert.equal(f.timers.size,0);}finally{f.close();}}
});
test('authorization denials revoke and close the import lease without reading their provider response body',async()=>{
 for(const status of [401,403]){let reads=0;const f=fixture({fetch:async()=>({ok:false,status,body:{getReader(){reads++;throw Error('must not read provider data');}}})});try{const context=f.context();await assert.rejects(f.bridge.candidates(context),{code:status===401?'UNAUTHORIZED':'FORBIDDEN'});assert.equal(f.context(),null);assert.equal(f.bridge.current(context),false);assert.equal(reads,0);assert.equal(f.calls.cancel,1);assert.equal(f.calls.clientReset,1);}finally{f.close();}}
});
test('known server errors stay precise while unknown bodies expose only a network result',async()=>{
 for(const [code,status]of [['CONFLICT',409],['BUSY',429],['SETUP_REQUIRED',503],['INVALID_REQUEST',400],['PAYLOAD_TOO_LARGE',413],['UNSUPPORTED_MEDIA_TYPE',415],['METHOD_NOT_ALLOWED',405],['PRIVATE_TOKEN',500]]){const f=fixture({fetch:async()=>new Response(JSON.stringify({code,error:'PRIVATE_PROVIDER_BODY'}),{status})});try{await assert.rejects(f.bridge.importDocument(f.context(),selection),error=>error.code===(code==='PRIVATE_TOKEN'?'NETWORK':code)&&error.uncertain===(code==='PRIVATE_TOKEN')&&!error.message.includes('PRIVATE'));assert.equal(f.calls.archiveReset,0);}finally{f.close();}}
});
test('three document groups share strict source selection and import never refreshes media on its own',async()=>{
 const f=fixture();try{const context=f.context(),car=f.car;for(const [documentType,group]of [['registration','registration'],['performance-1','inspection1'],['performance-2','inspection2']])assert.equal((await f.bridge.importDocument(context,{...selection,documentType,group})).status,'linked');assert.equal(f.calls.refresh,0);assert.equal(f.calls.archiveReset,3);await f.bridge.refresh(context);assert.equal(f.calls.refresh,1);assert.equal(f.bridge.current(context),true);assert.equal(f.box.cars[0],car);assert.equal(f.box.S.carScopes.get(car),undefined);
  for(const value of [{...selection,id:'invalid'},{...selection,requestId:'00000000-0000-0000-0000-000000000000'},{...selection,revision:0},{...selection,documentType:'performance-1',group:'registration'}])await assert.rejects(f.bridge.importDocument(context,value),{code:'INVALID_REQUEST'});
 }finally{f.close();}
});
test('existing-slot acknowledgements invalidate stale document metadata without claiming another copy or triggering a refresh',async()=>{
 const f=fixture({status:'existing'});try{const ack=await f.bridge.importDocument(f.context(),selection);assert.equal(ack.status,'existing');assert.equal(f.calls.archiveReset,1);assert.equal(f.box.snote174VehicleDocumentSnapshot,null);assert.equal(f.calls.refresh,0);}finally{f.close();}
});
test('media refresh failure is separate from a settled copy acknowledgement',async()=>{
 const f=fixture({refresh:async()=>{throw Error('media unavailable');}});try{const context=f.context(),ack=await f.bridge.importDocument(context,selection);assert.equal(ack.status,'linked');await assert.rejects(f.bridge.refresh(context),error=>error.code==='NETWORK'&&!error.uncertain);assert.equal(ack.status,'linked');assert.equal(f.bridge.current(context),true);assert.equal(f.calls.refresh,1);assert.equal(f.calls.fetch.length,1);}finally{f.close();}
});
test('the real media refresh keeps a newly registered car reference and its import lease intact',async()=>{
 const f=fixture();try{
  const context=f.context(),car=f.car,mediaFrom=sourceFile.indexOf('function snoteMediaScope(){'),mediaTo=sourceFile.indexOf('refreshMedia=async function()',mediaFrom);
  assert(mediaFrom>=0&&mediaTo>mediaFrom);let renders=0,queries=0;
  Object.assign(f.box,{snoteServerMediaEpoch:0,mediaObjectUrls:[],mediaByCar:{},SNOTE174_DOCUMENT_GROUPS:new Set(['registration','inspection1','inspection2']),activeCarId:null,Event:class{constructor(type){this.type=type;}},URL:{revokeObjectURL(){},createObjectURL(){throw Error('No files in this synthetic metadata read');}},renderCars(){renders++;}});
  f.box.window.dispatchEvent=()=>true;f.box.S.client.from=table=>{assert.equal(table,'zc_media');queries++;return{select(fields,options){assert.equal(fields,'*');assert.deepEqual(plain(options),{count:'exact'});return this;},eq(field,value){assert.equal(field,'company_id');assert.equal(value,COMPANY);return this;},async limit(count){assert.equal(count,3000);return{data:[],count:0,error:null};}};};
  vm.runInContext(sourceFile.slice(mediaFrom,mediaTo),f.box);assert.equal(await f.bridge.refresh(context),true);assert.equal(queries,1);assert.equal(renders,1);assert.equal(f.box.cars[0],car);assert.equal(f.box.S.carScopes.get(car),undefined);assert.equal(f.bridge.current(context),true);assert.equal(f.box.snote174VehicleDocumentSnapshot.complete,true);
 }finally{f.close();}
});
test('an older helper finalizer cannot cancel a newer vehicle import lease',async()=>{
 const f=fixture();try{const old=f.context();await f.bridge.candidates(old);f.box.cars.push({...f.car,id:'second-confirmed-car'});f.box.snote220RegistrationSession++;const fresh=f.bridge.context('second-confirmed-car');assert(fresh);assert.equal(f.bridge.current(old),false);assert.equal(f.bridge.current(fresh),true);const before=f.calls.cancel;assert.equal(f.box.window.snoteResetScannerVehicleImport(old),false);assert.equal(f.bridge.current(fresh),true);assert.equal(f.calls.cancel,before);assert.equal(f.box.window.snoteResetScannerVehicleImport(fresh),true);assert.equal(f.bridge.current(fresh),false);assert.equal(f.intervals.size,0);}finally{f.close();}
});
test('route, pagehide and auth reset clear all active import UI and requests',async()=>{
 for(const event of ['snote:route-changed','pagehide','snote:auth-reset']){const f=fixture({fetch:abortingFetch});try{const context=f.context(),pending=f.bridge.candidates(context);await tick();f.fire(event);await assert.rejects(pending,{code:'SCANNER_CONTEXT_CHANGED'});assert.equal(f.calls.cancel,1);assert.equal(f.calls.clientReset,1);assert.equal(f.intervals.size,0);assert.equal(f.timers.size,0);}finally{f.close();}}
});
test('the real typed client and cloud transport exchange the exact candidate and copy envelopes',async()=>{
 const candidate={id:ID,revision:1,documentType:'registration',group:'registration',plate:'123가4567',filename:'자동차등록증123가4567(스캔2026-11-30).png',mimeType:'image/png',size:68,createdAt:'2026-11-30T00:00:00.123456Z'};
 const f=fixture({fetch:async(_url,init)=>{const body=JSON.parse(init.body);return new Response(JSON.stringify(body.action==='candidates'?{ok:true,companyId:COMPANY,ownerId:USER,carId:body.carId,plate:body.plate,candidates:[candidate],existingGroups:[],truncated:false}:{ok:true,companyId:COMPANY,ownerId:USER,carId:body.carId,plate:body.plate,requestId:body.requestId,id:body.id,revision:body.revision,documentType:body.documentType,group:body.group,status:'linked',duplicate:false}));}});try{
  delete f.box.window.SnoteScannerImportClient;vm.runInContext(fs.readFileSync(require.resolve('../assets/scanner-import-client.js'),'utf8'),f.box);
  const context=f.context(),listed=await f.bridge.candidates(context);assert.deepEqual(plain(listed.candidates),[candidate]);assert(Object.isFrozen(listed.candidates[0]));assert.equal((await f.bridge.importDocument(context,selection)).status,'linked');assert.equal(f.calls.fetch.length,2);assert.equal(f.calls.archiveReset,1);assert.equal(f.calls.refresh,0);
 }finally{f.close();}
});
test('a mismatched copy acknowledgement is uncertain and cannot invalidate document metadata',async()=>{
 const f=fixture({fetch:async(_url,init)=>{const body=JSON.parse(init.body);return new Response(JSON.stringify(body.action==='candidates'?{ok:true,companyId:COMPANY,ownerId:USER,carId:body.carId,plate:body.plate,candidates:[{id:ID,revision:1,documentType:'registration',group:'registration',plate:body.plate,filename:'자동차등록증123가4567(스캔2026-11-30).png',mimeType:'image/png',size:68,createdAt:'2026-11-30T00:00:00Z'}],existingGroups:[],truncated:false}:{ok:true,companyId:FOREIGN,ownerId:PEER,carId:body.carId,plate:body.plate,requestId:body.requestId,id:body.id,revision:body.revision,documentType:body.documentType,group:body.group,status:'linked',duplicate:false}));}});try{
  delete f.box.window.SnoteScannerImportClient;vm.runInContext(fs.readFileSync(require.resolve('../assets/scanner-import-client.js'),'utf8'),f.box);const context=f.context();await f.bridge.candidates(context);await assert.rejects(f.bridge.importDocument(context,selection),error=>error.code==='SCANNER_INVALID_RESPONSE'&&error.uncertain===true);assert.equal(f.calls.archiveReset,0);assert.deepEqual(f.box.snote174VehicleDocumentSnapshot,{old:true});
 }finally{f.close();}
});
