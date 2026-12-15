import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { setImmediate } from 'node:timers/promises';

// Execute the actual client with synthetic identity, DOM, clock and responses.
// No browser, authentication service, provider or customer data is accessed.
const source=fs.readFileSync(new URL('../assets/encar-id.js',import.meta.url),'utf8');
const NOT_FOUND='죄송합니다. 광고 페이지를 찾지 못했습니다.';
const PLATE='12가3456',TOKEN='synthetic.token.value';
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};}
function fixture({token=()=>Promise.resolve(TOKEN),fetchResponse,release='2.288'}={}){
 const elements=[],timers=new Map(),context={plate:PLATE};let nextTimer=0,contextCurrent=true;
 function element(tag){
  const listeners=new Map();
  const node={tag,isConnected:true,querySelectorAll(){return elements.filter(e=>this.contains(e)&&('encarAccept' in e.dataset||'encarReject' in e.dataset));},attributes:new Map(),dataset:{},children:[],open:false,hidden:false,value:'',textContent:'',disabled:false,
   contains(child){return this===child||this.children.some(c=>c?.contains?.(child));},append(...children){this.children.push(...children);},replaceChildren(...children){this.children=children;},setAttribute(key,value){this.attributes.set(key,value);},getAttribute(key){return this.attributes.get(key)??null;},removeAttribute(key){this.attributes.delete(key);},remove(){},
   addEventListener(event,handler){listeners.set(event,handler);},showModal(){this.open=true;},close(){this.open=false;},focus(){},
   click(){listeners.get('click')?.({preventDefault(){},stopPropagation(){}});}};
  elements.push(node);return node;
 }
 const button=element('button');button.dataset.encarIdCar='synthetic-car';
 const state={requests:[],responses:[],notifications:[],saves:[],context};let savedRecord=null;
 const sandbox={AbortController,Uint8Array,TextDecoder,Error,Set,Promise,queueMicrotask,
  document:{createElement:element,documentElement:{dataset:{snoteRelease:release}},body:{append(){}},querySelectorAll(){return[button];},getElementById(){return null;},addEventListener(){}},
  setTimeout(fn,ms){const id=++nextTimer;timers.set(id,{fn,ms});return id;},clearTimeout(id){timers.delete(id);},setInterval(){},
  fetch(...args){state.requests.push(args);return fetchResponse?fetchResponse(...args):Promise.resolve(state.responses.shift()??success());},
  window:{addEventListener(){},snoteNotify(message,options={}){if(!options.isCurrent||options.isCurrent()===true)state.notifications.push({message,tone:options.tone});},SnoteMessages:{active:()=>false},snoteEncarIdBridge:{context(carId){return contextCurrent&&carId==='synthetic-car'?context:null;},current(value){return contextCurrent&&value===context;},accessToken:token,
   canWriteFeedback:()=>true,saved:()=>savedRecord,
   async saveLink(base,value){state.saves.push(value);savedRecord={version:2,plate:base.plate,id:value.id,url:'https://fem.encar.com/cars/detail/'+value.id+'?listAdvType=share&adnm=mo_detail_url',verifiedAt:new Date().toISOString(),priceWon:null,priceCheckedAt:null,priceSource:null};return{record:savedRecord,saved:true};}
  }}};
 vm.runInNewContext(source,sandbox,{filename:'assets/encar-id.js'});
 const dialog=elements.find(e=>e.tag==='dialog'),status=elements.find(e=>e.className==='snote-encar-id-status'),output=elements.find(e=>e.tag==='output'),loading=elements.find(e=>e.className==='snote-encar-id-loading');
 return{...state,button,dialog,status,output,loading,link:elements.find(e=>Object.hasOwn(e.dataset,'encarAdLink')),diagnostics:elements.find(e=>Object.hasOwn(e.dataset,'encarErrorDetails')),diagnostic(field){return elements.find(e=>e.attributes.has('data-encar-error-'+field)).textContent;},api:sandbox.window.SnoteEncarId,
  async accept(id){const button=elements.find(e=>e.dataset.encarAccept===id&&dialog.contains(e));assert(button&&!button.disabled);button.onclick();await flush();},
  invalidate(){contextCurrent=false;sandbox.window.SnoteEncarId.sync();},
  deadline(){const timer=[...timers.values()].find(t=>t.ms===55000);assert(timer,'The active client deadline must exist');timer.fn();},
  start(){return sandbox.window.SnoteEncarId.lookup('synthetic-car');}};
}
function success(id='43123456',provider='gloar'){
 return new Response(JSON.stringify({ok:true,status:'found',plate:PLATE,id,provider}),{headers:{'Content-Type':'application/json'}});
}
async function settled(promise){
 const pending=Symbol('pending');const value=await Promise.race([promise,setImmediate(pending)]);
 assert.notEqual(value,pending,'A cancelled lookup must settle without waiting for an uncooperative dependency');return value;
}
async function flush(){await setImmediate();}
function heldBody(){
 const read=deferred(),cancel=deferred(),state={reads:0,cancels:0,releases:0};
 const response={ok:true,headers:new Headers({'Content-Type':'application/json'}),body:{getReader(){return{
  read(){state.reads++;return read.promise;},cancel(){state.cancels++;return cancel.promise;},releaseLock(){state.releases++;}};}}};
 return{response,read,cancel,state};
}

test('the lookup deadline also bounds a pending session token and ignores its late value',async()=>{
 const token=deferred(),f=fixture({token:()=>token.promise}),lookup=f.start();await flush();
 assert.equal(f.button.disabled,true);f.deadline();assert.equal(await settled(lookup),false);
 assert.equal(f.dialog.open,true);assert.equal(f.dialog.attributes.has('aria-busy'),false);
 assert.equal(f.loading.hidden,true,'A timed-out search must stop its loading decoration');
 assert.equal(f.status.textContent,NOT_FOUND);assert.equal(f.diagnostic('code'),'오류 코드: REQUEST_TIMEOUT');assert.equal(f.requests.length,0);assert.equal(f.output.hidden,true);
 token.resolve(TOKEN);await flush();assert.equal(f.requests.length,0,'A late token cannot start a request');
 f.api.reset();assert.equal(f.button.disabled,false);
});

test('closing during token acquisition settles immediately and allows a fresh lookup',async()=>{
 const oldToken=deferred();let tokens=0;const f=fixture({token:()=>++tokens===1?oldToken.promise:Promise.resolve(TOKEN)}),old=f.start();await flush();
 assert.equal(f.loading.hidden,false);f.api.reset();assert.equal(await settled(old),false);assert.equal(f.dialog.open,false);assert.equal(f.button.disabled,false);assert.equal(f.loading.hidden,true);
 const fresh=f.start();assert.equal(await settled(fresh),true);assert.equal(f.output.value,'43123456');
 oldToken.resolve(TOKEN);await flush();assert.equal(f.requests.length,1);assert.equal(f.output.value,'43123456');f.api.reset();
});

test('an uncooperative fetch cannot retain the busy dialog after its deadline or display a late result',async()=>{
 const response=deferred(),f=fixture({fetchResponse:()=>response.promise}),lookup=f.start();await flush();
 assert.equal(f.requests.length,1);f.deadline();assert.equal(await settled(lookup),false);
 assert.equal(f.dialog.attributes.has('aria-busy'),false);assert.equal(f.status.textContent,NOT_FOUND);assert.equal(f.diagnostic('code'),'오류 코드: REQUEST_TIMEOUT');
 response.resolve(success());await flush();assert.equal(f.output.hidden,true);assert.equal(f.output.value,'');f.api.reset();
});

test('deadline cancels a pending body read without awaiting an uncooperative reader cancellation',async()=>{
 const body=heldBody(),f=fixture({fetchResponse:()=>Promise.resolve(body.response)}),lookup=f.start();await flush();
 assert.equal(body.state.reads,1);f.deadline();assert.equal(await settled(lookup),false);
 assert.equal(body.state.cancels,1);assert.equal(body.state.releases,1);assert.equal(f.dialog.attributes.has('aria-busy'),false);assert.equal(f.status.textContent,NOT_FOUND);assert.equal(f.diagnostic('code'),'오류 코드: REQUEST_TIMEOUT');
 body.read.resolve({done:false,value:new TextEncoder().encode(JSON.stringify({ok:true,status:'found',plate:PLATE,id:'43999999',provider:'trust'}))});await flush();
 assert.equal(f.output.hidden,true);assert.equal(f.output.value,'');body.cancel.resolve();f.api.reset();
});

test('closing a pending body read cannot hang or overwrite a subsequent successful popup',async()=>{
 const body=heldBody();let requests=0;const f=fixture({fetchResponse:()=>Promise.resolve(++requests===1?body.response:success('43123457'))}),old=f.start();await flush();
 f.api.reset();assert.equal(await settled(old),false);assert.equal(f.dialog.open,false);assert.equal(body.state.cancels,1);
 assert.equal(await settled(f.start()),true);assert.equal(f.output.value,'43123457');
 body.read.resolve({done:false,value:new TextEncoder().encode(JSON.stringify({ok:true,status:'found',plate:PLATE,id:'43999999',provider:'trust'}))});await flush();
 assert.equal(f.output.value,'43123457');assert.equal(f.dialog.open,true);assert.equal(f.requests.length,2);body.cancel.resolve();f.api.reset();
});

test('search animation is decorative and runs only while a real lookup is pending',async()=>{
 for(const outcome of['found','limited','daily']){
  const response=deferred(),f=fixture({fetchResponse:()=>response.promise});assert.equal(f.loading.hidden,true);assert.equal(f.loading.attributes.get('aria-hidden'),'true');
  const lookup=f.start();await flush();assert.equal(f.loading.hidden,false);assert.equal(f.dialog.attributes.get('aria-busy'),'true');assert.equal(f.output.hidden,true);
  response.resolve(outcome==='found'?success():new Response(JSON.stringify({ok:false,code:outcome==='daily'?'BROWSER_DAILY_LIMIT':'UPSTREAM_RATE_LIMITED'}),{status:429,headers:{'Content-Type':'application/json'}}));
  assert.equal(await settled(lookup),outcome==='found');assert.equal(f.loading.hidden,true);assert.equal(f.dialog.attributes.has('aria-busy'),false);
  if(outcome==='found'){assert.equal(f.output.value,'43123456');assert.equal(f.status.textContent,'');assert.equal(f.link.hidden,false);assert.equal(f.saves.length,0);}else{assert.equal(f.output.hidden,true);assert.equal(f.status.textContent,NOT_FOUND);assert.equal(f.diagnostic('code'),'오류 코드: '+(outcome==='daily'?'BROWSER_DAILY_LIMIT':'UPSTREAM_RATE_LIMITED'));}
  f.api.reset();assert.equal(f.loading.hidden,true);
 }
});

test('diagnostics distinguish the observed GLOAR, Cloudflare and S-NOTE stages without claiming a site outage',async()=>{
 for(const [code,http,origin,observed] of [['GLOAR_INPUT_UNCONFIRMED',502,'GLOAR 검색 화면',false],['BROWSER_UNAVAILABLE',502,'Cloudflare 연결 구간',false],['UPSTREAM_RATE_LIMITED',429,'Cloudflare 연결 구간',true],['BROWSER_DAILY_LIMIT',429,'Cloudflare 연결 구간',true],['AUTH_UNAVAILABLE',502,'S-NOTE 서버·인증',false]]){
  const f=fixture({fetchResponse:()=>Promise.resolve(new Response(JSON.stringify({ok:false,code,error:'PRIVATE_PROVIDER_TOKEN_AND_BODY'}),{status:http,headers:{'Content-Type':'application/json'}}))});
  assert.equal(await settled(f.start()),false);assert.equal(f.diagnostics.hidden,false);assert.equal(f.diagnostic('source'),'오류 구간: '+origin);assert.equal(f.diagnostic('code'),'오류 코드: '+code);assert.equal(f.diagnostic('http'),'S-NOTE 응답: HTTP '+http);
  assert.equal(f.diagnostic('note'),observed?'해당 처리 결과를 확인했습니다.':'해당 구간에서 중단됐으며, 서버 장애 여부는 확인되지 않았습니다.');
  if(code==='GLOAR_INPUT_UNCONFIRMED'){assert.equal(f.status.textContent,NOT_FOUND);assert.match(f.diagnostic('stage'),/입력값 확인/);}
  assert(!Object.values(f.diagnostics.children).some(e=>e.textContent.includes('PRIVATE')));f.api.reset();assert.equal(f.diagnostics.hidden,true);assert.equal(f.diagnostic('code'),'');
 }
});

test('network, unreadable and unknown failures request JSON through the protected POST and never echo provider diagnostics or raw bodies',async()=>{
 for(const [fetchResponse,code,http] of [[()=>{throw new TypeError('PRIVATE_NETWORK_TOKEN');},'NETWORK_ERROR','HTTP 응답 없음'],[()=>Promise.resolve(new Response('PRIVATE_BODY',{status:503,headers:{'Content-Type':'application/json'}})),'HTTP_UNAVAILABLE','HTTP 503'],[()=>Promise.resolve(new Response(JSON.stringify({ok:false,code:'PRIVATE_VENDOR_CODE',error:'PRIVATE_VENDOR_BODY',diagnostics:{source:'gloar',detail:'PRIVATE_DETAIL'}}),{status:502,headers:{'Content-Type':'application/json'}})),'UNKNOWN_ERROR','HTTP 502']]){
  const f=fixture({fetchResponse});assert.equal(await settled(f.start()),false);assert.equal(f.diagnostic('source'),'오류 구간: 확인되지 않음');assert.equal(f.diagnostic('code'),'오류 코드: '+code);assert.equal(f.diagnostic('http'),'S-NOTE 응답: '+http);assert(![...f.notifications.map(note=>note.message),f.status.textContent,...f.diagnostics.children.map(e=>e.textContent)].join(' ').includes('PRIVATE'));
  assert.equal(f.requests.length,1);const [url,request]=f.requests[0],headers=new Headers(request.headers);
  assert.equal(url,'/api/encar-id');assert.equal(request.method,'POST');assert.equal(headers.get('Accept'),'application/json');assert.equal(headers.get('Content-Type'),'application/json');assert.equal(headers.get('Authorization'),'Bearer '+TOKEN);
  assert.deepEqual(JSON.parse(request.body),{plate:PLATE});assert.equal(request.credentials,'same-origin');assert.equal(request.cache,'no-store');assert.equal(request.redirect,'error');assert.equal(request.referrerPolicy,'no-referrer');assert.equal(request.signal.aborted,false);assert.equal(f.saves.length,0);f.api.reset();
 }
});

test('diagnostics are cleared for a fresh lookup, normal absence, success and reset',async()=>{
 const response=deferred();let calls=0;const f=fixture({fetchResponse:()=>++calls===1?Promise.resolve(new Response('{"ok":false,"code":"GLOAR_INPUT_UNCONFIRMED"}',{status:502,headers:{'Content-Type':'application/json'}})):response.promise});
 await settled(f.start());assert.equal(f.diagnostics.hidden,false);f.api.reset();const fresh=f.start();await flush();assert.equal(f.diagnostics.hidden,true);assert.equal(f.diagnostic('stage'),'');response.resolve(success());assert.equal(await settled(fresh),true);assert.equal(f.diagnostics.hidden,true);assert.equal(f.diagnostic('source'),'');f.api.reset();
 const empty=fixture({fetchResponse:()=>Promise.resolve(new Response('{"ok":false,"status":"not_found","code":"NOT_FOUND"}',{headers:{'Content-Type':'application/json'}}))});assert.equal(await settled(empty.start()),false);assert.equal(empty.diagnostic('code'),'오류 코드: NOT_FOUND');empty.api.reset();
});

test('a 503 response can never become a no-match and trusted diagnostics are bounded and cleared',async()=>{
 const headers={'Content-Type':'application/json','X-Snote-Request-Id':'a1111111-1111-4111-8111-111111111111','X-Snote-Lookup-Stage':'lookup','X-Snote-Duration-Ms':'1234'};
 for(const raw of['{"ok":false,"status":"not_found","code":"NOT_FOUND"}','PRIVATE_NON_JSON_BODY']){
  const f=fixture({fetchResponse:()=>Promise.resolve(new Response(raw,{status:503,headers}))});assert.equal(await settled(f.start()),false);assert.equal(f.diagnostics.hidden,false);assert.equal(f.diagnostic('http'),'S-NOTE 응답: HTTP 503');assert.match(f.diagnostic('request'),/a1111111-1111-4111-8111-111111111111/);assert.equal(f.diagnostic('stage'),'확인 단계: 외부 광고 조회');assert.equal(f.diagnostic('duration'),'소요 시간: 1.23초');assert.equal(f.status.textContent,NOT_FOUND);assert(!f.diagnostics.children.map(e=>e.textContent).join(' ').includes('PRIVATE'));f.api.reset();assert.equal(f.diagnostic('request'),'');assert.equal(f.diagnostic('duration'),'');
 }
 const privateHeaders={...headers,'X-Snote-Request-Id':'PRIVATE_REQUEST','X-Snote-Lookup-Stage':'PRIVATE_PROVIDER_PATH','X-Snote-Duration-Ms':'Infinity'};
 const f=fixture({fetchResponse:()=>Promise.resolve(new Response('{"ok":false,"code":"GLOAR_UNAVAILABLE"}',{status:503,headers:privateHeaders}))});assert.equal(await settled(f.start()),false);assert.equal(f.diagnostic('request'),'');assert.equal(f.diagnostic('duration'),'');assert(!f.diagnostics.children.map(e=>e.textContent).join(' ').includes('PRIVATE'));f.api.reset();
});

test('failed HTTP envelopes preserve their HTTP error instead of blaming vehicle or advertisement validation',async()=>{
 const privateBody='<script>PRIVATE_PROVIDER_TOKEN '+PLATE+' https://private.invalid/?token=PRIVATE_SECRET</script>';
 const cases=[
  ['HTML',()=>new Response(privateBody,{status:502,headers:{'Content-Type':'text/html; PRIVATE_MIME_PARAMETER'}}),'HTML'],
  ['missing media type',()=>new Response(new TextEncoder().encode(privateBody),{status:502}),'기타'],
  ['malformed JSON',()=>new Response(privateBody,{status:502,headers:{'Content-Type':'application/json'}}),'JSON'],
  ['oversized JSON',()=>new Response(JSON.stringify({privateBody,padding:'x'.repeat(16384)}),{status:502,headers:{'Content-Type':'application/json'}}),'JSON'],
  ['missing reader',()=>({status:502,ok:false,headers:new Headers({'Content-Type':'application/json'}),body:null}),'JSON'],
  ['non-JSON rate-limit response',()=>new Response(privateBody,{status:429,headers:{'Content-Type':'text/plain'}}),'텍스트']
 ];
 for(const [name,response,type] of cases){
  const f=fixture({fetchResponse:()=>Promise.resolve(response())});assert.equal(await settled(f.start()),false,name);
  assert.equal(f.diagnostic('code'),'오류 코드: HTTP_UNAVAILABLE',name);assert.equal(f.diagnostic('source'),'오류 구간: 확인되지 않음',name);assert.equal(f.diagnostic('stage'),'확인 단계: S-NOTE 서버 응답',name);
  assert.equal(f.diagnostic('http'),'S-NOTE 응답: HTTP '+(name==='non-JSON rate-limit response'?429:502),name);assert.equal(f.diagnostic('type'),'응답 형식: '+type,name);
  assert.equal(f.status.textContent,NOT_FOUND,name);assert.equal(f.loading.hidden,true,name);assert.equal(f.output.hidden,true,name);assert.equal(f.link.hidden,true,name);assert.equal(f.link.textContent,'',name);
  assert.equal(f.requests.length,1,name);assert.equal(f.saves.length,0,name);assert(!f.diagnostics.children.map(e=>e.textContent).join(' ').includes('PRIVATE'),name);assert(!f.diagnostics.children.map(e=>e.textContent).join(' ').includes(PLATE),name);f.api.reset();
 }
});

test('HTTP errors retain known structured codes and only bounded header evidence without attributing an outage',async()=>{
 const requestId='a1111111-1111-4111-8111-111111111111',headers={'Content-Type':'application/json; PRIVATE_MIME_PARAMETER','X-Snote-Request-Id':requestId,'X-Snote-Lookup-Stage':'lookup','X-Snote-Duration-Ms':'17000','CF-Ray':'ABCDEF1234567890-ICN','X-Private':'PRIVATE_HEADER_TOKEN'};
 const before=Date.now(),f=fixture({fetchResponse:()=>Promise.resolve(new Response('{"ok":false,"code":"GLOAR_INPUT_UNCONFIRMED","error":"PRIVATE_PROVIDER_BODY"}',{status:502,headers}))});
 assert.equal(await settled(f.start()),false);assert.equal(f.diagnostic('code'),'오류 코드: GLOAR_INPUT_UNCONFIRMED');assert.equal(f.diagnostic('source'),'오류 구간: GLOAR 검색 화면');assert.equal(f.diagnostic('stage'),'확인 단계: 외부 광고 조회');assert.equal(f.diagnostic('request'),'요청 ID: '+requestId);assert.equal(f.diagnostic('duration'),'소요 시간: 17.00초');
 assert.equal(f.diagnostic('type'),'응답 형식: JSON');assert.equal(f.diagnostic('ray'),'CF-Ray: abcdef1234567890-icn');assert.equal(f.diagnostic('release'),'앱 버전: 2.288');
 const observed=f.diagnostic('observed').replace('확인 시각: ','');assert.match(observed,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);assert(Date.parse(observed)>=before&&Date.parse(observed)<=Date.now());
 assert.equal(f.diagnostic('note'),'해당 구간에서 중단됐으며, 서버 장애 여부는 확인되지 않았습니다.');assert.equal(f.saves.length,0);assert(!f.diagnostics.children.map(e=>e.textContent).join(' ').includes('PRIVATE'));f.api.reset();
 const html=fixture({fetchResponse:()=>Promise.resolve(new Response('PRIVATE_HTML_BODY',{status:502,headers:{...headers,'Content-Type':'text/html'}}))});
 assert.equal(await settled(html.start()),false);assert.equal(html.diagnostic('code'),'오류 코드: HTTP_UNAVAILABLE');assert.equal(html.diagnostic('source'),'오류 구간: 확인되지 않음');assert.equal(html.diagnostic('stage'),'확인 단계: 외부 광고 조회');assert.equal(html.diagnostic('request'),'요청 ID: '+requestId);assert.equal(html.diagnostic('ray'),'CF-Ray: abcdef1234567890-icn');assert.equal(html.diagnostic('type'),'응답 형식: HTML');assert.equal(html.saves.length,0);html.api.reset();
});

test('invalid diagnostic headers, MIME parameters and app version cannot enter displayed response evidence',async()=>{
 const valid={'Content-Type':'text/html; PRIVATE_MIME_PARAMETER','X-Snote-Request-Id':'a1111111-1111-4111-8111-111111111111','X-Snote-Lookup-Stage':'lookup','X-Snote-Duration-Ms':'1234','CF-Ray':'abcdef1234567890-icn'};
 for(const [field,value] of [['X-Snote-Request-Id','PRIVATE_REQUEST_TOKEN'],['X-Snote-Lookup-Stage','PRIVATE_PROVIDER_PATH'],['X-Snote-Duration-Ms','Infinity']]){
  const f=fixture({release:'PRIVATE_APP_VERSION',fetchResponse:()=>Promise.resolve(new Response('PRIVATE_BODY',{status:502,headers:{...valid,[field]:value,'CF-Ray':'abcdef1234567890-PRIVATE_REGION'}}))});
  assert.equal(await settled(f.start()),false);assert.equal(f.diagnostic('request'),'');assert.equal(f.diagnostic('duration'),'');assert.equal(f.diagnostic('stage'),'확인 단계: S-NOTE 서버 응답');assert.equal(f.diagnostic('ray'),'');assert.equal(f.diagnostic('release'),'');assert.equal(f.diagnostic('type'),'응답 형식: HTML');assert(!f.diagnostics.children.map(e=>e.textContent).join(' ').includes('PRIVATE'));f.api.reset();
 }
 for(const ray of ['abcdef123456789','abcdef12345678900','abcdef1234567890-icnn','abcdef1234567890-12a','https://private.invalid/abcdef1234567890','abcdef1234567890\nPRIVATE_RAY']){
  const f=fixture({fetchResponse:()=>Promise.resolve({status:502,ok:false,headers:{get(name){return name==='Content-Type'?'text/plain':name==='CF-Ray'?ray:null;}},body:null})});
  assert.equal(await settled(f.start()),false);assert.equal(f.diagnostic('ray'),'');assert.equal(f.diagnostic('source'),'오류 구간: 확인되지 않음');f.api.reset();
 }
});

test('response evidence clears on a new lookup, reset, normal absence and success, and stale responses cannot restore it',async()=>{
 const headers={'Content-Type':'text/html','CF-Ray':'abcdef1234567890-icn'},pending=deferred();let calls=0;
 const f=fixture({fetchResponse:()=>++calls===1?Promise.resolve(new Response('PRIVATE_HTML_BODY',{status:502,headers})):pending.promise});
 await settled(f.start());assert.equal(f.diagnostic('ray'),'CF-Ray: abcdef1234567890-icn');f.api.reset();
 for(const field of ['type','ray','observed','release'])assert.equal(f.diagnostic(field),'');
 const fresh=f.start();await flush();assert.equal(f.diagnostics.hidden,true);for(const field of ['type','ray','observed','release'])assert.equal(f.diagnostic(field),'');
 pending.resolve(success());assert.equal(await settled(fresh),true);assert.equal(f.saves.length,0);assert.equal(f.link.hidden,false);assert.equal(f.diagnostics.hidden,true);for(const field of ['type','ray','observed','release'])assert.equal(f.diagnostic(field),'');f.api.reset();
 const absent=fixture({fetchResponse:()=>Promise.resolve(new Response('{"ok":false,"status":"not_found","code":"NOT_FOUND"}',{headers:{...headers,'Content-Type':'application/json'}}))});assert.equal(await settled(absent.start()),false);assert.equal(absent.diagnostic('code'),'오류 코드: NOT_FOUND');assert.equal(absent.saves.length,0);absent.api.reset();
 for(const stale of ['reset','context']){
  const response=deferred(),g=fixture({fetchResponse:()=>response.promise}),lookup=g.start();await flush();if(stale==='reset')g.api.reset();else g.invalidate();assert.equal(await settled(lookup),false);
  response.resolve(new Response('PRIVATE_LATE_HTML',{status:502,headers}));await flush();assert.equal(g.dialog.open,false);assert.equal(g.diagnostics.hidden,true);for(const field of ['type','ray','observed','release'])assert.equal(g.diagnostic(field),'');assert.equal(g.saves.length,0);assert.equal(g.notifications.length,0);
 }
});

test('a failed HTTP body that stalls still obeys the deadline and context cancellation',async()=>{
 for(const action of ['deadline','reset','context']){
  const body=heldBody();body.response.status=502;body.response.ok=false;body.response.headers.set('CF-Ray','abcdef1234567890-icn');
  const f=fixture({fetchResponse:()=>Promise.resolve(body.response)}),lookup=f.start();await flush();assert.equal(body.state.reads,1);
  if(action==='deadline')f.deadline();else if(action==='reset')f.api.reset();else f.invalidate();assert.equal(await settled(lookup),false);assert.equal(f.loading.hidden,true);assert.equal(body.state.cancels,1);assert.equal(body.state.releases,1);assert.equal(f.saves.length,0);
  if(action==='deadline'){assert.equal(f.diagnostic('code'),'오류 코드: REQUEST_TIMEOUT');assert.equal(f.diagnostic('http'),'S-NOTE 응답: HTTP 502');assert.equal(f.diagnostic('ray'),'CF-Ray: abcdef1234567890-icn');assert.equal(f.status.textContent,NOT_FOUND);f.api.reset();}
  else{assert.equal(f.dialog.open,false);assert.equal(f.notifications.length,0);}
  body.read.resolve({done:false,value:new TextEncoder().encode('PRIVATE_LATE_BODY')});await flush();assert.equal(f.diagnostics.hidden,true);assert.equal(f.output.hidden,true);for(const field of ['type','ray','observed','release'])assert.equal(f.diagnostic(field),'');assert.equal(f.saves.length,0);body.cancel.resolve();
 }
});

test('successful HTTP responses still require valid JSON, exact vehicle identity, supported provider and string advertisement ID',async()=>{
 const good={ok:true,status:'found',plate:PLATE,id:'43123456',provider:'gloar'};
 const cases=[
  ['non-JSON',()=>new Response('PRIVATE_HTML',{headers:{'Content-Type':'text/html'}}),'INVALID_RESPONSE'],
  ['malformed JSON',()=>new Response('{broken',{headers:{'Content-Type':'application/json'}}),'RESPONSE_UNREADABLE'],
  ['oversized JSON',()=>new Response(JSON.stringify({...good,padding:'x'.repeat(16384)}),{headers:{'Content-Type':'application/json'}}),'INVALID_RESPONSE'],
  ...[{}, {...good,plate:'34나5678'}, {...good,provider:'trust'}, {...good,id:43123456}, {...good,id:'00000000'}, {...good,id:'<script>PRIVATE_ID</script>'}].map(body=>['invalid result',()=>new Response(JSON.stringify(body),{headers:{'Content-Type':'application/json'}}),'INVALID_RESPONSE'])
 ];
 for(const [name,response,code] of cases){const f=fixture({fetchResponse:()=>Promise.resolve(response())});assert.equal(await settled(f.start()),false,name);assert.equal(f.diagnostic('code'),'오류 코드: '+code,name);assert.equal(f.diagnostic('http'),'S-NOTE 응답: HTTP 200',name);assert.equal(f.output.hidden,true,name);assert.equal(f.link.hidden,true,name);assert.equal(f.saves.length,0,name);assert.equal(f.requests.length,1,name);f.api.reset();}
 const f=fixture();assert.equal(await settled(f.start()),true);assert.equal(f.saves.length,0);await f.accept(good.id);assert.equal(f.saves.length,1);assert.equal(f.saves[0].id,good.id);assert.equal(f.saves[0].plate,PLATE);assert.equal(f.saves[0].provider,'overseas');assert.equal(f.diagnostics.hidden,true);f.api.reset();
});

test('official Encar and legacy GLOAR discoveries use the same confirmed-save path while other providers remain rejected',async()=>{
 for(const provider of ['overseas','encar','gloar']){
  const f=fixture({fetchResponse:()=>Promise.resolve(success('43123456',provider))});assert.equal(await settled(f.start()),true);assert.equal(f.saves.length,0);await f.accept('43123456');assert.equal(f.saves.length,1);assert.deepEqual(JSON.parse(JSON.stringify(f.saves[0])),{id:'43123456',plate:PLATE,provider:provider==='encar'?'encar':'overseas',confirmed:true});assert.equal(f.output.value,'43123456');assert.equal(f.link.href,'https://fem.encar.com/cars/detail/43123456?listAdvType=share&adnm=mo_detail_url');assert.equal(f.status.textContent,'광고 링크를 저장했습니다.');f.api.reset();
 }
 for(const provider of ['trust','encar-api.com','PRIVATE_PROVIDER',null]){
  const f=fixture({fetchResponse:()=>Promise.resolve(success('43123456',provider))});assert.equal(await settled(f.start()),false);assert.equal(f.saves.length,0);assert.equal(f.diagnostic('code'),'오류 코드: INVALID_RESPONSE');f.api.reset();
 }
});

test('normal native lookup failures display only fixed search or official verification messages without saving',async()=>{
 for(const [code,source]of [['SEARCH_NOT_CONFIGURED','S-NOTE 서버·인증'],['SEARCH_AUTH_FAILED','선정 해외 매물 검색'],['SEARCH_RATE_LIMITED','선정 해외 매물 검색'],['SEARCH_UNAVAILABLE','선정 해외 매물 검색'],['SEARCH_NO_CANDIDATE','선정 해외 매물 검색'],['ENCAR_ACCESS_BLOCKED','엔카 원본 차량 정보'],['ENCAR_RATE_LIMITED','엔카 원본 차량 정보'],['ENCAR_UNAVAILABLE','엔카 원본 차량 정보'],['ENCAR_ID_UNVERIFIED','선정 해외 매물 원문'],['ENCAR_AMBIGUOUS','선정 해외 매물 원문']]){
  const f=fixture({fetchResponse:()=>Promise.resolve(Response.json({ok:false,status:'error',code,error:'PRIVATE_PROVIDER_BODY '+PLATE},{status:502}))});assert.equal(await settled(f.start()),false);assert.equal(f.diagnostic('code'),'오류 코드: '+code);assert.equal(f.diagnostic('source'),'오류 구간: '+source);assert.equal(f.saves.length,0);assert.equal(f.link.hidden,true);assert(!f.diagnostics.children.map(e=>e.textContent).join(' ').includes('PRIVATE'));assert.equal(f.status.textContent,NOT_FOUND);f.api.reset();
 }
});

test('only a marked bounded Cloudflare origin envelope can identify the Cloudflare error response',async()=>{
 const body={cloudflare_error:true,error_code:502,error_category:'origin',message:'PRIVATE_MESSAGE',url:'https://PRIVATE.invalid',raw:'PRIVATE_BODY'};
 const f=fixture({fetchResponse:()=>Promise.resolve(Response.json(body,{status:502}))});assert.equal(await settled(f.start()),false);
 assert.equal(f.diagnostic('code'),'오류 코드: CLOUDFLARE_ERROR');assert.equal(f.diagnostic('source'),'오류 구간: Cloudflare 오류 응답');assert.equal(f.diagnostic('cloudflare'),'Cloudflare 응답 코드: 502 · 분류: 원본 연결 (origin)');assert.equal(f.diagnostic('http'),'S-NOTE 응답: HTTP 502');assert.match(f.diagnostic('detail'),/실제 장애 원인은 별도 확인/);assert(!f.diagnostics.children.map(e=>e.textContent).join(' ').includes('PRIVATE'));assert.equal(f.saves.length,0);assert.equal(f.requests.length,1);f.api.reset();assert.equal(f.diagnostic('cloudflare'),'');
 const unmarked=[{error_code:502,error_category:'origin'},{cloudflare_error:false,error_code:502,error_category:'origin'},{cloudflare_error:'true',error_code:502,error_category:'origin'},{cloudflare_error:true,error_code:'502',error_category:'origin'},{cloudflare_error:true,error_code:502.5,error_category:'origin'},{cloudflare_error:true,error_code:600,error_category:'origin'},{cloudflare_error:true,error_code:99,error_category:'origin'},{cloudflare_error:true,error_code:502,error_category:'PRIVATE_CATEGORY'},{cloudflare_error:true,error_code:502,error_category:['origin']},{code:'CLOUDFLARE_ERROR'}];
 for(const value of unmarked){const g=fixture({fetchResponse:()=>Promise.resolve(Response.json(value,{status:502}))});assert.equal(await settled(g.start()),false);assert.equal(g.diagnostic('code'),'오류 코드: HTTP_UNAVAILABLE');assert.equal(g.diagnostic('source'),'오류 구간: 확인되지 않음');assert.equal(g.diagnostic('cloudflare'),'');assert(!g.diagnostics.children.map(e=>e.textContent).join(' ').includes('PRIVATE'));assert.equal(g.saves.length,0);g.api.reset();}
 const network=fixture({fetchResponse:()=>{throw Error('CLOUDFLARE_ERROR');}});assert.equal(await settled(network.start()),false);assert.equal(network.diagnostic('code'),'오류 코드: NETWORK_ERROR');assert.equal(network.diagnostic('source'),'오류 구간: 확인되지 않음');assert.equal(network.diagnostic('cloudflare'),'');assert.equal(network.status.textContent,NOT_FOUND);network.api.reset();
});

test('known S-NOTE error codes retain priority over Cloudflare-like extra fields and HTTP 200 cannot mask a failure',async()=>{
 const envelope={cloudflare_error:true,error_code:502,error_category:'origin'};
 const f=fixture({fetchResponse:()=>Promise.resolve(Response.json({...envelope,ok:false,code:'GLOAR_INPUT_UNCONFIRMED'},{status:502}))});assert.equal(await settled(f.start()),false);assert.equal(f.diagnostic('code'),'오류 코드: GLOAR_INPUT_UNCONFIRMED');assert.equal(f.diagnostic('source'),'오류 구간: GLOAR 검색 화면');assert.equal(f.diagnostic('cloudflare'),'');assert.equal(f.saves.length,0);f.api.reset();
 for(const body of [envelope,{ok:false,status:'error',code:'CLOUDFLARE_ERROR'}]){const g=fixture({fetchResponse:()=>Promise.resolve(Response.json(body))});assert.equal(await settled(g.start()),false);assert.equal(g.diagnostic('code'),'오류 코드: INVALID_RESPONSE');assert.equal(g.diagnostic('source'),'오류 구간: 확인되지 않음');assert.equal(g.diagnostic('cloudflare'),'');assert.equal(g.saves.length,0);g.api.reset();}
});
