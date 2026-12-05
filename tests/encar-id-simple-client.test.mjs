import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { JSDOM } from './encar/node_modules/jsdom/lib/api.js';

// Execute the actual popup client. Every identity, response and storage bridge
// is synthetic; the explicit diagnostic action never reaches a real service.
const source=fs.readFileSync(new URL('../assets/encar-id.js',import.meta.url),'utf8');
const PLATE='12가3456',ID='43123456',TOKEN='synthetic.token.value';
const failure=()=>Response.json({ok:false,code:'GLOAR_SEARCH_UNCONFIRMED'},{status:502});
const report=extra=>({code:'SEARCH_NO_CANDIDATE',stage:'search',counts:{searchRequests:2,searchResults:8,candidateIds:0,nativeRequests:0,verifiedIds:0},...extra});
const envelope=value=>({ok:true,status:'diagnostic',report:value});
const found=()=>report({code:'FOUND',stage:'complete',id:ID,upstreamStatus:200,counts:{searchRequests:1,searchResults:3,candidateIds:2,nativeRequests:2,verifiedIds:1}});
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
async function flush(){await setImmediate();}
async function until(condition){for(let i=0;i<30;i++){if(condition())return;await flush();}assert(condition(),'Expected client action did not settle');}
function fixture(t,{fetchImpl,token}={}){
 const dom=new JSDOM('<!doctype html><html data-snote-release="2.292"><body><button data-encar-id-car="fixture-car">검색</button></body></html>',{url:'https://snote.example',runScripts:'outside-only'}),w=dom.window;
 let valid=true,stored=null;const requests=[],tokens=[],writes=[],notes=[],timers=new Map();
 const context={key:'synthetic-context',plate:PLATE,entry:'list',actor:{role:'dealer'}};
 const originalSetTimeout=w.setTimeout.bind(w),originalClearTimeout=w.clearTimeout.bind(w);
 w.setTimeout=(fn,ms)=>{const id=originalSetTimeout(fn,ms);timers.set(id,{fn,ms});return id;};w.clearTimeout=id=>{timers.delete(id);originalClearTimeout(id);};w.setInterval=()=>0;
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
 Object.assign(w,{AbortController,TextDecoder,Uint8Array});
 w.fetch=(url,init)=>{requests.push({url,init});return fetchImpl?fetchImpl(url,init):Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(report())):failure());};
 w.SnoteMessages={active:()=>false};w.snoteNotify=(message,options)=>{if(!options?.isCurrent||options.isCurrent())notes.push(message);};
 w.snoteEncarIdBridge={context:id=>valid&&id==='fixture-car'?context:null,current:value=>valid&&value===context,
  async accessToken(value){assert.equal(value,context);tokens.push(value);return token?token(tokens.length):TOKEN;},saved:()=>stored,
  async saveLink(value,result){writes.push(result);stored={plate:value.plate,id:result.id,url:'https://fem.encar.com/cars/detail/'+result.id+'?listAdvType=share&adnm=mo_detail_url',verifiedAt:new Date().toISOString()};return{saved:true};},
  async savePrice(){writes.push('PRICE_WRITE');throw Error('Unexpected price write');}
 };
 w.eval(source);const api=w.SnoteEncarId,button=w.document.querySelector('[data-encar-simple-check]'),result=w.document.querySelector('[data-encar-simple-result]');
 t.after(()=>{api.reset();w.close();});
 return{w,api,button,result,requests,tokens,writes,notes,context,
  start:()=>api.lookup('fixture-car'),click:()=>button.click(),text:()=>result.textContent,dialog:w.document.querySelector('dialog'),
  invalidate(){valid=false;api.sync();},deadline(){const timer=[...timers.values()].filter(x=>x.ms===55000).at(-1);assert(timer);timer.fn();}
 };
}

test('the diagnostic button appears only after a failed lookup and makes one fresh authenticated explicit POST',async t=>{
 const pending=deferred(),f=fixture(t,{token:n=>n===1?TOKEN:'fresh.token.value',fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?pending.promise:failure())});
 assert.equal(f.button.hidden,true);f.click();await flush();assert.equal(f.requests.length,0);
 const normal=f.start();assert.equal(f.button.hidden,true);assert.equal(await normal,false);assert.equal(f.button.hidden,false);assert.equal(f.requests.length,1);
 f.click();f.button.dispatchEvent(new f.w.Event('click'));await until(()=>f.requests.length===2);assert.equal(f.button.disabled,true);assert.equal(f.tokens.length,2);
 const {url,init}=f.requests[1],headers=new Headers(init.headers);assert.equal(url,'/api/encar-id');assert.equal(init.method,'POST');assert.equal(headers.get('Authorization'),'Bearer fresh.token.value');assert.equal(headers.get('Accept'),'application/json');assert.equal(headers.get('Content-Type'),'application/json');assert.deepEqual(JSON.parse(init.body),{plate:PLATE,diagnostic:'simple'});
 assert.equal(init.credentials,'same-origin');assert.equal(init.cache,'no-store');assert.equal(init.redirect,'error');assert.equal(init.referrerPolicy,'no-referrer');assert.equal(init.signal.aborted,false);
 pending.resolve(Response.json(envelope(report())));await until(()=>!f.button.disabled);assert.match(f.text(),/SEARCH_NO_CANDIDATE/);assert.match(f.text(),/검색 요청: 2회 · 검색 결과: 8건/);assert.equal(f.writes.length,0);assert.equal(f.requests.length,2);
});

test('a FOUND diagnostic displays bounded evidence but never saves or applies an advertisement',async t=>{
 const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(found())):failure())});await f.start();f.click();await until(()=>!f.button.disabled);
 assert.match(f.text(),/점검 코드: FOUND/);assert.match(f.text(),new RegExp('점검에서 확인한 광고 ID: '+ID));assert.match(f.text(),/차량에 저장하지 않았습니다/);assert.match(f.text(),/외부 응답: HTTP 200/);
 assert.equal(f.writes.length,0);assert.equal(f.w.document.querySelector('[data-encar-ad-link]').hidden,true);assert.equal(f.w.document.querySelector('[data-encar-ad-id]').hidden,true);assert.equal(f.notes.length,1,'Only the original lookup failure sends a notification');
});

test('the API-safe unavailable report displays its fixed outcome without echoing provider details',async t=>{
 const unavailable={code:'REPORT_UNAVAILABLE',stage:'verification',counts:{searchRequests:0,searchResults:0,candidateIds:0,nativeRequests:0,verifiedIds:0}};
 const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(unavailable),{headers:{'X-Private':'PRIVATE_PROVIDER_TOKEN'}}):failure())});await f.start();f.click();await until(()=>!f.button.disabled);
 assert.match(f.text(),/점검 코드: REPORT_UNAVAILABLE/);assert.match(f.text(),/점검 결과를 정리하지 못했습니다/);assert.match(f.text(),/광고 ID 후보: 0개 · 원본 확인 요청: 0회 · 일치 확인: 0개/);assert(!f.text().includes('PRIVATE'));assert(!f.text().includes('INVALID_RESPONSE'));assert.equal(f.writes.length,0);assert.equal(f.requests.length,2);
});

test('unknown fields, codes, stages, identities and out-of-range counters cannot enter the visible report',async t=>{
 const malformed=[
  {...envelope(report()),raw:'PRIVATE_OUTER'},envelope({...report(),url:'https://PRIVATE.invalid'}),envelope({...report(),code:'PRIVATE_CODE'}),envelope({...report(),stage:'PRIVATE_STAGE'}),envelope({...report(),stage:['search']}),envelope({...report(),code:['SEARCH_NO_CANDIDATE']}),
  envelope({...report(),counts:{...report().counts,raw:'PRIVATE_COUNT'}}),envelope({...report(),counts:{...report().counts,searchRequests:3}}),envelope({...report(),counts:{...report().counts,searchResults:17}}),envelope({...report(),counts:{...report().counts,candidateIds:7}}),envelope({...report(),counts:{...report().counts,nativeRequests:1}}),envelope({...report(),upstreamStatus:600}),envelope({...report(),upstreamStatus:'200'}),
  envelope({...report(),id:ID}),envelope({...found(),id:'PRIVATE_ID'}),envelope({...found(),id:Number(ID)}),envelope({...found(),stage:'search'}),envelope({...found(),counts:{...found().counts,verifiedIds:2}}),envelope({...report(),code:'ENCAR_AMBIGUOUS',stage:'verification'})
 ];
 for(const bad of malformed){
  const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(bad):failure())});await f.start();f.click();await until(()=>!f.button.disabled);
  assert.match(f.text(),/점검 코드: INVALID_RESPONSE/);assert(!f.text().includes('PRIVATE'));assert(!f.text().includes(PLATE));assert.equal(f.writes.length,0);f.api.reset();
 }
});

test('fixed phase messages and bounded HTTP evidence never echo raw failure bodies',async t=>{
 for(const [code,stage]of [['SEARCH_NOT_CONFIGURED','configuration'],['SEARCH_AUTH_FAILED','search'],['SEARCH_RATE_LIMITED','search'],['ENCAR_ACCESS_BLOCKED','verification'],['ENCAR_ID_UNVERIFIED','verification'],['REQUEST_TIMEOUT','verification']]){
  const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(report({code,stage,upstreamStatus:403}))):failure())});await f.start();f.click();await until(()=>!f.button.disabled);assert.match(f.text(),new RegExp('점검 코드: '+code));assert.match(f.text(),/외부 응답: HTTP 403/);assert.equal(f.writes.length,0);f.api.reset();
 }
 for(const response of [()=>new Response('PRIVATE_HTML',{status:502,headers:{'Content-Type':'text/html'}}),()=>Response.json({ok:false,error:'PRIVATE_ERROR'},{status:401}),()=>Response.json(envelope(report()),{status:201})]){
  const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?response():failure())});await f.start();f.click();await until(()=>!f.button.disabled);assert.match(f.text(),/점검 코드: HTTP_UNAVAILABLE/);assert(!f.text().includes('PRIVATE'));assert.equal(f.writes.length,0);f.api.reset();
 }
});

test('closing, account changes and a new lookup abort an in-flight probe and suppress late reports',async t=>{
 for(const action of ['close','account','new_lookup']){
  const pending=deferred(),f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?pending.promise:failure())});await f.start();f.click();await until(()=>f.requests.length===2);const signal=f.requests[1].init.signal;
  if(action==='close')f.dialog.close();else if(action==='account')f.invalidate();else{f.api.reset();await f.start();}
  assert.equal(signal.aborted,true);pending.resolve(Response.json(envelope(found())));await flush();await flush();assert(!f.text().includes('FOUND'));assert.equal(f.result.hidden,true);assert.equal(f.writes.length,0);assert.equal(f.button.hidden,action!=='new_lookup');
 }
});

test('token acquisition is cancellable and late credentials cannot start a paid diagnostic request',async t=>{
 const pending=deferred(),f=fixture(t,{token:n=>n===1?TOKEN:pending.promise});await f.start();f.click();await flush();assert.equal(f.tokens.length,2);f.api.reset();pending.resolve('late.token.value');await flush();assert.equal(f.requests.length,1);assert.equal(f.result.hidden,true);assert.equal(f.writes.length,0);
});

test('the separate probe deadline cancels body reads and permits an explicit retry without storing anything',async t=>{
 const pending=deferred();let cancelled=0,released=0,probes=0;const held={status:200,ok:true,headers:new Headers({'Content-Type':'application/json'}),body:{getReader:()=>({read:()=>pending.promise,cancel:async()=>{cancelled++;},releaseLock(){released++;}})}};
 const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?(++probes===1?held:Response.json(envelope(report()))):failure())});await f.start();f.click();await until(()=>f.requests.length===2);await flush();f.deadline();await until(()=>!f.button.disabled);
 assert.equal(f.requests[1].init.signal.aborted,true);assert(cancelled>=1);assert.equal(released,1);assert.match(f.text(),/점검 코드: REQUEST_TIMEOUT/);assert.equal(f.writes.length,0);
 pending.resolve({done:false,value:new TextEncoder().encode('PRIVATE_LATE_BODY')});await flush();assert(!f.text().includes('PRIVATE'));f.click();await until(()=>!f.button.disabled);assert.equal(probes,2);assert.match(f.text(),/SEARCH_NO_CANDIDATE/);assert.equal(f.writes.length,0);
});
