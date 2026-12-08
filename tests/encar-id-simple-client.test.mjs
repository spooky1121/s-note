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
const candidateReport=extra=>report({counts:{searchRequests:2,searchResults:8,candidateIds:extra.candidates?.length||0,nativeRequests:0,verifiedIds:0},...extra});
const sourceReport=extra=>report({counts:{searchRequests:5,searchResults:1,candidateIds:0,nativeRequests:0,verifiedIds:0},...extra});
const sourceFailure=value=>Response.json({ok:false,status:'error',code:value.code,report:value},{status:422});
const envelope=value=>({ok:true,status:'diagnostic',report:value});
const found=()=>report({code:'FOUND',stage:'complete',id:ID,upstreamStatus:200,counts:{searchRequests:1,searchResults:3,candidateIds:2,nativeRequests:2,verifiedIds:1}});
const observation=extra=>({id:ID,code:'ENCAR_STATE_MISSING',stateShape:'missing',preloadedMarker:false,nextDataMarker:false,...extra});
const checked=value=>report({code:'ENCAR_ID_UNVERIFIED',stage:'verification',counts:{searchRequests:2,searchResults:13,candidateIds:value.length,nativeRequests:value.length,verifiedIds:value.filter(item=>item.code==='FOUND').length},checks:value});
const sourceEvidence=(source,extra={})=>({source,pages:1,rawPages:1,plateMatchedPages:1,explicitIdPages:1,photoIdPages:0,extractedPages:0,failedExtractPages:0,...extra});
const searchEvidence=(source,extra={})=>({source,outcome:'complete',results:0,elapsedMs:1200,upstreamStatus:200,...extra});
const pageObservation=extra=>({source:'trust',pageIndex:0,phase:'search',rawPlate:'missing',indexedPlate:'target',indexedFieldMatched:false,origin:'missing',publisherIdHint:false,imageArrayPresent:false,ciImagesPresent:false,multiViewPresent:false,indexedStandaloneMatched:false,rawContentPresent:false,indexedContentPresent:true,reason:'no_body',...extra});
const normalFailureReport=value=>Response.json({ok:false,status:'error',code:'ENCAR_ID_UNVERIFIED',error:'PRIVATE_PROVIDER_DETAIL',report:value},{status:502});
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
async function flush(){await setImmediate();}
async function until(condition){for(let i=0;i<30;i++){if(condition())return;await flush();}assert(condition(),'Expected client action did not settle');}
function fixture(t,{fetchImpl,token,clipboard}={}){
 const dom=new JSDOM('<!doctype html><html data-snote-release="2.292"><body><button data-encar-id-car="fixture-car">검색</button></body></html>',{url:'https://snote.example',runScripts:'outside-only'}),w=dom.window;
 let valid=true,stored=null;const requests=[],tokens=[],writes=[],notes=[],timers=new Map();
 const context={key:'synthetic-context',plate:PLATE,entry:'list',actor:{role:'dealer'}};
 const originalSetTimeout=w.setTimeout.bind(w),originalClearTimeout=w.clearTimeout.bind(w);
 w.setTimeout=(fn,ms)=>{const id=originalSetTimeout(fn,ms);timers.set(id,{fn,ms});return id;};w.clearTimeout=id=>{timers.delete(id);originalClearTimeout(id);};w.setInterval=()=>0;
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
 Object.assign(w,{AbortController,TextDecoder,Uint8Array});
 if(clipboard)Object.defineProperty(w.navigator,'clipboard',{value:clipboard});
 w.fetch=(url,init)=>{requests.push({url,init});return fetchImpl?fetchImpl(url,init):Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(report())):failure());};
 w.SnoteMessages={active:()=>false};w.snoteNotify=(message,options)=>{if(!options?.isCurrent||options.isCurrent())notes.push(message);};
 w.snoteEncarIdBridge={context:id=>valid&&id==='fixture-car'?context:null,current:value=>valid&&value===context,
  async accessToken(value){assert.equal(value,context);tokens.push(value);return token?token(tokens.length):TOKEN;},saved:()=>stored,
  async saveLink(value,result){writes.push(result);stored={plate:value.plate,id:result.id,url:'https://fem.encar.com/cars/detail/'+result.id+'?listAdvType=share&adnm=mo_detail_url',verifiedAt:new Date().toISOString()};return{saved:true};},
  async savePrice(){writes.push('PRICE_WRITE');throw Error('Unexpected price write');}
 };
 w.eval(source);const api=w.SnoteEncarId,button=w.document.querySelector('[data-encar-simple-check]'),result=w.document.querySelector('[data-encar-simple-result]'),original=w.document.querySelector('[data-encar-original-result]'),copy=w.document.querySelector('[data-encar-original-copy]'),copyStatus=w.document.querySelector('[data-encar-original-copy-status]');
 t.after(()=>{api.reset();w.close();});
 return{w,api,button,result,original,copy,copyStatus,requests,tokens,writes,notes,context,candidates:w.document.querySelector('[data-encar-candidates]'),sourcePages:w.document.querySelector('[data-encar-source-pages]'),automatic:w.document.querySelector('[data-encar-automatic-details]'),
  start:()=>api.lookup('fixture-car'),click:()=>button.click(),text:()=>result.textContent,originalText:()=>original.textContent,dialog:w.document.querySelector('dialog'),
  invalidate(){valid=false;api.sync();},deadline(){const timer=[...timers.values()].filter(x=>x.ms===55000).at(-1);assert(timer);timer.fn();}
 };
}

test('expanded publishers and official primary-page evidence remain diagnostic-only within bounded reports',async t=>{
 const names=['trust','senat','autopotok','alokar','makina','vostok','tlv','pro100','family','region','ngt','auvan','luxury','umex','dkauto'];
 const value=report({code:'FOUND',stage:'complete',id:ID,counts:{searchRequests:9,searchResults:27,candidateIds:1,nativeRequests:1,verifiedIds:1},checks:[observation({code:'FOUND',stateShape:'official_page'})],sources:names.map(name=>sourceEvidence(name)),searches:names.map(name=>searchEvidence(name))});
 const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(value)):failure())});
 await f.start();f.click();await until(()=>!f.button.disabled);assert(!f.text().includes('INVALID_RESPONSE'));assert(f.text().includes('VostokDrive'));assert(f.text().includes('TLV Auto'));assert(f.text().includes('DKAuto'));assert(f.text().includes('엔카 공식 원문'));assert.equal(f.writes.length,0);
});

test('only a valid optional VIN joins normal and diagnostic discovery requests',async t=>{
 for(const vin of ['WBY41DU02PS123456','invalid-vin','']){
  const f=fixture(t);f.context.vin=vin;await f.start();f.click();await until(()=>!f.button.disabled);
  for(const request of f.requests){const body=JSON.parse(request.init.body);assert.equal(body.plate,PLATE);if(vin.length===17)assert.equal(body.vin,vin);else assert(!Object.hasOwn(body,'vin'));}
  assert.equal(f.writes.length,0);f.api.reset();
 }
});

test('the diagnostic button appears only after a failed lookup and makes one fresh authenticated explicit POST',async t=>{
 const pending=deferred(),f=fixture(t,{token:n=>n===1?TOKEN:'fresh.token.value',fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?pending.promise:failure())});
 assert.equal(f.button.hidden,true);f.click();await flush();assert.equal(f.requests.length,0);
 const normal=f.start();assert.equal(f.button.hidden,true);assert.equal(await normal,false);assert.equal(f.button.hidden,false);assert.equal(f.requests.length,1);assert.equal(f.dialog.querySelector('.snote-encar-id-status').textContent,'죄송합니다. 광고 페이지를 찾지 못했습니다.');assert.equal(f.automatic.open,false);assert.equal(f.automatic.querySelector('summary').textContent,'오류내용');assert.equal(f.automatic.querySelector('summary').hidden,false);f.automatic.open=true;assert.equal(f.requests.length,1);assert.equal(f.writes.length,0);
 f.click();f.button.dispatchEvent(new f.w.Event('click'));await until(()=>f.requests.length===2);assert.equal(f.button.disabled,true);assert.equal(f.tokens.length,2);
 const {url,init}=f.requests[1],headers=new Headers(init.headers);assert.equal(url,'/api/encar-id');assert.equal(init.method,'POST');assert.equal(headers.get('Authorization'),'Bearer fresh.token.value');assert.equal(headers.get('Accept'),'application/json');assert.equal(headers.get('Content-Type'),'application/json');assert.deepEqual(JSON.parse(init.body),{plate:PLATE,diagnostic:'simple'});
 assert.equal(init.credentials,'same-origin');assert.equal(init.cache,'no-store');assert.equal(init.redirect,'error');assert.equal(init.referrerPolicy,'no-referrer');assert.equal(init.signal.aborted,false);
 pending.resolve(Response.json(envelope(report())));await until(()=>!f.button.disabled);assert.match(f.text(),/SEARCH_NO_CANDIDATE/);assert.match(f.text(),/검색 요청: 2회 · 검색 결과: 8건/);assert.equal(f.writes.length,0);assert.equal(f.requests.length,2);
});

test('a FOUND diagnostic displays bounded evidence but never saves or applies an advertisement',async t=>{
 const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(found())):failure())});await f.start();f.click();await until(()=>!f.button.disabled);
 assert.match(f.text(),/점검 코드: FOUND/);assert.match(f.text(),new RegExp('점검에서 확인한 광고 ID: '+ID));assert.match(f.text(),/차량에 저장하지 않았습니다/);assert.match(f.text(),/외부 응답: HTTP 200/);
 assert.equal(f.writes.length,0);assert.equal(f.w.document.querySelector('[data-encar-ad-link]').hidden,true);assert.equal(f.w.document.querySelector('[data-encar-ad-id]').hidden,true);assert.equal(f.notes.length,0,'Lookup failures stay in the expandable advertisement popup');
});

test('the API-safe unavailable report displays its fixed outcome without echoing provider details',async t=>{
 const unavailable={code:'REPORT_UNAVAILABLE',stage:'verification',counts:{searchRequests:0,searchResults:0,candidateIds:0,nativeRequests:0,verifiedIds:0}};
 const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(unavailable),{headers:{'X-Private':'PRIVATE_PROVIDER_TOKEN'}}):failure())});await f.start();f.click();await until(()=>!f.button.disabled);
 assert.match(f.text(),/점검 코드: REPORT_UNAVAILABLE/);assert.match(f.text(),/점검 결과를 정리하지 못했습니다/);assert.match(f.text(),/광고 ID 후보: 0개 · 후보 확인: 0개 · 일치 확인: 0개/);assert(!f.text().includes('PRIVATE'));assert(!f.text().includes('INVALID_RESPONSE'));assert.equal(f.writes.length,0);assert.equal(f.requests.length,2);
});

test('completed candidate observations show only fixed labels and public IDs while discarding extra properties',async t=>{
 const codes=['ENCAR_ID_MISMATCH','ENCAR_PLATE_MISMATCH','ENCAR_DUMMY','ENCAR_NOT_ADVERTISING','ENCAR_STATUS_UNVERIFIED','ENCAR_STATE_MISSING','ENCAR_ACCESS_BLOCKED','ENCAR_RATE_LIMITED','ENCAR_UNAVAILABLE'];
 for(const group of [codes.slice(0,6),codes.slice(6)]){
  const checks=group.map((code,index)=>observation({id:String(43123456+index),code,stateShape:['preloaded','next_data','missing'][index%3],preloadedMarker:index%3===0,nextDataMarker:index%3===1||index===3,upstreamStatus:index===0?403:200,plate:PLATE,vin:'PRIVATE_VIN',rawState:'PRIVATE_STATE',url:'https://PRIVATE.invalid',token:'PRIVATE_TOKEN'}));
  const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(checked(checks))):failure())});await f.start();f.click();await until(()=>!f.button.disabled);
  const rows=[...f.result.querySelectorAll('[data-encar-simple-check-row]')];assert.equal(rows.length,group.length);
  for(let i=0;i<rows.length;i++){assert.match(rows[i].textContent,new RegExp('후보 ID '+checks[i].id));assert(rows[i].textContent.includes(checks[i].code));assert.match(rows[i].textContent,/판독 상태:/);assert.match(rows[i].textContent,/정보 형식:/);assert.match(rows[i].textContent,/기존 표식: (?:있음|없음)/);assert.match(rows[i].textContent,/신규 표식: (?:있음|없음)/);}
  assert(!f.text().includes('PRIVATE'));assert(!f.text().includes(PLATE));assert(!f.text().includes('https://'));assert.equal(f.result.querySelector('a'),null);assert.equal(f.writes.length,0);f.api.reset();assert.equal(f.result.querySelectorAll('[data-encar-simple-check-row]').length,0);
 }
});

test('a candidate FOUND observation remains a diagnostic hint when the overall probe is restricted',async t=>{
 const checks=[observation({code:'FOUND',stateShape:'preloaded',preloadedMarker:true,upstreamStatus:200}),observation({id:'43999999',code:'ENCAR_RATE_LIMITED',upstreamStatus:429})];
 const result={...checked(checks),code:'ENCAR_RATE_LIMITED',upstreamStatus:429};
 const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(result)):failure())});await f.start();f.click();await until(()=>!f.button.disabled);
 assert.match(f.text(),/점검 코드: ENCAR_RATE_LIMITED/);assert.match(f.text(),/일치 확인 \(FOUND\)/);assert.match(f.text(),/기존 차량 정보/);assert.match(f.text(),/HTTP 429/);assert.equal(f.result.querySelector('[data-encar-simple-id]').textContent,'');
 assert.equal(f.writes.length,0);assert.equal(f.w.document.querySelector('[data-encar-ad-link]').hidden,true);assert.equal(f.w.document.querySelector('[data-encar-ad-id]').hidden,true);
 const success={...found(),checks:[observation({code:'FOUND',stateShape:'preloaded',preloadedMarker:true}),observation({id:'43999999',code:'ENCAR_NOT_ADVERTISING'})]};
 const g=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(success)):failure())});await g.start();g.click();await until(()=>!g.button.disabled);assert.match(g.text(),/점검 코드: FOUND/);assert.equal(g.writes.length,0);
});

test('official JSON observations with no legacy markers can confirm a diagnostic ID without applying it',async t=>{
 const checks=[observation({code:'FOUND',stateShape:'official_json',upstreamStatus:200}),observation({id:'43999999',code:'ENCAR_PLATE_MISMATCH',stateShape:'official_json',upstreamStatus:200})];
 const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope({...found(),checks})):failure())});await f.start();f.click();await until(()=>!f.button.disabled);
 assert.match(f.text(),/점검 코드: FOUND/);assert.match(f.text(),/정보 형식: 엔카 공식 정보/);assert.match(f.text(),/기존 표식: 없음 · 신규 표식: 없음/);assert.equal(f.result.querySelectorAll('[data-encar-simple-check-row]').length,2);assert.equal(f.writes.length,0);assert.equal(f.w.document.querySelector('[data-encar-ad-link]').hidden,true);assert.equal(f.w.document.querySelector('[data-encar-ad-id]').hidden,true);
});

test('selected overseas page proof and conflicting associations stay diagnostic-only with source labels',async t=>{
 for(const ambiguous of [false,true]){
  const checks=ambiguous?[observation({stateShape:'overseas_page'}),observation({id:'43999999',stateShape:'overseas_page'})]:[observation({code:'FOUND',stateShape:'overseas_page'})];
  const value=ambiguous?{...checked(checks),code:'ENCAR_AMBIGUOUS'}:{...found(),counts:{searchRequests:2,searchResults:8,candidateIds:1,nativeRequests:1,verifiedIds:1},checks};
  const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(value)):failure())});await f.start();assert.equal(f.button.textContent,'검색 상세 점검');f.click();await until(()=>!f.button.disabled);
  assert.match(f.text(),/정보 형식: 해외 매물 원문/);assert.match(f.text(),/후보 확인: [12]개/);assert.match(f.text(),ambiguous?/점검 코드: ENCAR_AMBIGUOUS/:/점검 코드: FOUND/);assert(!f.text().includes('INVALID_RESPONSE'));assert.equal(f.writes.length,0);assert.equal(f.w.document.querySelector('[data-encar-ad-link]').hidden,true);assert.equal(f.w.document.querySelector('[data-encar-ad-id]').hidden,true);f.api.reset();
 }
});

test('Extract transport failures at the verification stage retain their fixed service codes without applying data',async t=>{
 for(const [code,upstreamStatus]of [['SEARCH_UNAVAILABLE',503],['SEARCH_AUTH_FAILED',401],['SEARCH_RATE_LIMITED',429]]){
  const value=report({code,stage:'verification',upstreamStatus,checks:[]});
  const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(value),{headers:{'X-Private':'PRIVATE_EXTRACT_DETAIL'}}):failure())});await f.start();f.click();await until(()=>!f.button.disabled);
  assert.match(f.text(),new RegExp('점검 코드: '+code));assert.match(f.text(),/확인 단계: 매물 원문 확인/);assert.match(f.text(),new RegExp('외부 응답: HTTP '+upstreamStatus));assert(!f.text().includes('INVALID_RESPONSE'));assert(!f.text().includes('PRIVATE'));assert(!f.text().includes(PLATE));assert.equal(f.writes.length,0);assert.equal(f.requests.length,2);f.api.reset();
 }
 for(const value of [report({code:'SEARCH_NO_CANDIDATE',stage:'verification'}),report({code:'SEARCH_NOT_CONFIGURED',stage:'verification'})]){
  const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(value)):failure())});await f.start();f.click();await until(()=>!f.button.disabled);assert.match(f.text(),/점검 코드: INVALID_RESPONSE/);assert.equal(f.writes.length,0);f.api.reset();
 }
});

test('selected source counters display fixed public names and bounded figures without exposing extra source data',async t=>{
 const sources=[sourceEvidence('trust',{pages:4,rawPages:3,plateMatchedPages:2,explicitIdPages:1,photoIdPages:1,extractedPages:1,failedExtractPages:1}),sourceEvidence('senat',{pages:3,rawPages:3,plateMatchedPages:3,explicitIdPages:3,extractedPages:1}),sourceEvidence('autopotok',{pages:2,rawPages:2,explicitIdPages:0,photoIdPages:1,extractedPages:1}),sourceEvidence('alokar',{explicitIdPages:0,photoIdPages:1,extractedPages:1}),sourceEvidence('makina',{pages:3,plateMatchedPages:0,explicitIdPages:0,failedExtractPages:1})].map(value=>({...value,url:'https://PRIVATE.invalid',plate:PLATE,id:'PRIVATE_ID',rawText:'PRIVATE_BODY',token:'PRIVATE_TOKEN'}));
 const value=report({code:'ENCAR_ID_UNVERIFIED',stage:'verification',counts:{searchRequests:2,searchResults:13,candidateIds:0,nativeRequests:0,verifiedIds:0},sources});
 const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(value)):failure())});await f.start();f.click();await until(()=>!f.button.disabled);
 const rows=[...f.result.querySelectorAll('[data-encar-simple-source-row]')];assert.equal(rows.length,5);assert.deepEqual(rows.map(row=>row.dataset.encarSimpleSourceRow),['trust','senat','autopotok','alokar','makina']);
 assert.match(rows[0].textContent,/Trust Encar · 결과 4 · 원문 3 · 차량번호 2 · 광고 ID 1 · 사진 ID 1 · 본문 읽기 1 · 본문 읽기 실패 1/);
 for(const name of ['Senat Cars','Autopotok','Alokar Cars','Makina Korea'])assert(f.text().includes(name));
 assert(!f.text().includes('PRIVATE'));assert(!f.text().includes(PLATE));assert(!f.text().includes('https://'));assert.equal(f.result.querySelector('a'),null);assert.equal(f.writes.length,0);assert.equal(f.requests.length,2);f.api.reset();assert.equal(f.result.querySelectorAll('[data-encar-simple-source-row]').length,0);
});

test('legacy reports and empty source observations remain valid while malformed source counters reject the whole report',async t=>{
 for(const sources of [undefined,[],[sourceEvidence('trust')]]){
  const value=report({...sources===undefined?{}:{sources}}),f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(value)):failure())});await f.start();f.click();await until(()=>!f.button.disabled);
  assert.match(f.text(),/점검 코드: SEARCH_NO_CANDIDATE/);assert.equal(f.result.querySelectorAll('[data-encar-simple-source-row]').length,sources?.length??0);assert.equal(f.writes.length,0);f.api.reset();
 }
 const malformed=[null,{},Array.from({length:6},()=>sourceEvidence('trust')),[null],[[]],[sourceEvidence('gloar')],[sourceEvidence('carsbat')],[sourceEvidence('PRIVATE_SOURCE')],[sourceEvidence(['trust'])],[sourceEvidence('trust'),sourceEvidence('trust')],[{source:'trust',pages:1}],...['pages','rawPages','plateMatchedPages','explicitIdPages','photoIdPages'].flatMap(key=>[-1,0.5,28,'1'].map(value=>[sourceEvidence('trust',{[key]:value})])),...[6,'1',null].flatMap(value=>[[sourceEvidence('trust',{extractedPages:value})],[sourceEvidence('trust',{failedExtractPages:value})]])];
 for(const sources of malformed){
  const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(report({sources}))):failure())});await f.start();f.click();await until(()=>!f.button.disabled);
  assert.match(f.text(),/점검 코드: INVALID_RESPONSE/);assert(!f.text().includes('PRIVATE'));assert.equal(f.result.querySelectorAll('[data-encar-simple-source-row]').length,0);assert.equal(f.writes.length,0);f.api.reset();
 }
});

test('the failed normal lookup renders its matching same-run report without another query and marks URL IDs as unconfirmed hints',async t=>{
 const observations=[pageObservation({urlId:ID,url:'https://PRIVATE.invalid',rawText:PLATE,token:'PRIVATE_TOKEN'}),pageObservation({rawPlate:'other',reason:'page_conflict'})];
 const value=report({code:'ENCAR_ID_UNVERIFIED',stage:'verification',observations,sources:[sourceEvidence('trust')]});
 const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(report())):normalFailureReport(value))});assert.equal(await f.start(),false);
 assert.equal(f.requests.length,1);assert.equal(f.tokens.length,1);assert.equal(f.original.hidden,false);assert.equal(f.result.hidden,true);assert.equal(f.button.textContent,'다시 점검');assert.match(f.originalText(),/처음 조회 결과/);assert.match(f.originalText(),/점검 응답: HTTP 502/);assert.match(f.originalText(),new RegExp('주소의 ID 단서: '+ID+' \\(미확정\\)'));
 assert.equal(f.original.querySelectorAll('[data-encar-simple-observation]').length,2);assert.match(f.originalText(),/본문 번호: 다름/);assert.match(f.originalText(),/같은 매물의 정보 충돌/);assert.match(f.originalText(),/본문 읽기/);assert(!f.originalText().includes('PRIVATE'));assert(!f.originalText().includes(PLATE));assert(!f.originalText().includes('https://'));assert.equal(f.writes.length,0);assert.equal(f.w.document.querySelector('[data-encar-ad-link]').hidden,true);assert.equal(f.w.document.querySelector('[data-encar-ad-id]').hidden,true);
 const details=f.original.querySelector('[data-encar-simple-observations]');assert.equal(details.tagName,'DETAILS');assert.equal(details.open,false);assert.equal(details.querySelector('summary').textContent,'사이트별 확인 조건 (2건)');details.open=true;assert.equal(f.requests.length,1);
 const originalHTML=f.original.innerHTML;await flush();assert.equal(f.requests.length,1);f.click();await until(()=>!f.button.disabled);assert.equal(f.requests.length,2);assert.equal(JSON.parse(f.requests[1].init.body).diagnostic,'simple');assert.equal(f.button.textContent,'다시 점검');assert.equal(f.original.innerHTML,originalHTML);assert.match(f.text(),/다시 점검 결과/);assert.equal(f.writes.length,0);
});

test('normal unverified candidates produce explicit canonical links without an error notification, save or automatic query',async t=>{
 const candidates=[{id:ID,source:'trust',url:'https://PRIVATE.invalid',token:TOKEN},{id:'43999999',source:'senat'}],value=candidateReport({code:'ENCAR_ID_UNVERIFIED',stage:'verification',candidates}),copied=[];
 const f=fixture(t,{clipboard:{writeText:async text=>{copied.push(text);}},fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(found())):normalFailureReport(value))});assert.equal(await f.start(),false);
 assert.equal(f.candidates.hidden,false);assert.match(f.candidates.textContent,/엔카 광고 후보/);assert.match(f.candidates.textContent,/차량 확인 필요/);assert.match(f.candidates.textContent,/광고 링크를 열어 확인해주세요\./);assert(!f.candidates.textContent.includes('후보 ID'));assert.equal(f.candidates.querySelectorAll('[data-encar-accept]').length,2);assert.equal(f.candidates.querySelectorAll('[data-encar-reject]').length,2);assert.equal(f.w.document.querySelector('.snote-encar-id-confirm'),null);assert(f.w.document.querySelector('[data-encar-close]'));assert.equal(f.automatic.open,false);assert.equal(f.automatic.hidden,false);assert.equal(f.automatic.querySelector('summary').textContent,'오류내용');assert.equal(f.automatic.querySelector('summary').hidden,false);assert.equal(f.notes.length,0);assert.equal(f.requests.length,1);assert.equal(f.writes.length,0);
 const links=[...f.candidates.querySelectorAll('[data-encar-candidate-link]')];assert.equal(links.length,2);assert.equal(f.w.document.activeElement,links[0]);for(let i=0;i<links.length;i++){const href='https://fem.encar.com/cars/detail/'+candidates[i].id+'?listAdvType=share&adnm=mo_detail_url';assert.equal(links[i].href,href);assert.equal(links[i].textContent,href);assert.equal(links[i].target,'_blank');assert.equal(links[i].rel,'noopener noreferrer');}assert(!f.candidates.textContent.includes('PRIVATE'));assert(!f.candidates.textContent.includes(PLATE));assert.equal(f.w.document.querySelector('[data-encar-ad-link]').hidden,true);assert.equal(f.w.document.querySelector('[data-encar-ad-id]').hidden,true);
 const snapshot=f.candidates.innerHTML;f.automatic.open=true;assert.equal(f.requests.length,1);f.copy.click();await until(()=>!f.copy.disabled);assert.match(copied[0],new RegExp('광고 후보 ID '+ID+' · 출처: Trust Encar · 차량 확인 필요'));assert(!copied[0].includes('https://'));assert(!copied[0].includes(TOKEN));assert(!copied[0].includes('PRIVATE'));f.click();await until(()=>!f.button.disabled);assert.equal(f.candidates.innerHTML,snapshot);assert.match(f.text(),/점검 코드: FOUND/);assert.equal(f.requests.length,2);assert.equal(f.notes.length,0);assert.equal(f.writes.length,0);
});

test('a no-ID Senat search URL is an explicit unconfirmed original link with no failure popup or additional request',async t=>{
 const url='https://senatcars.ru/china/search?q=fixture%20car#results',copied=[],value=sourceReport({sourceLinks:[{source:'senat',url,raw:'PRIVATE_BODY',token:TOKEN}],sources:[sourceEvidence('senat',{pages:0,rawPages:0,plateMatchedPages:0,explicitIdPages:0,photoIdPages:0})]});
 const f=fixture(t,{clipboard:{writeText:async text=>{copied.push(text);}},fetchImpl:(address,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(sourceReport({sourceLinks:[{source:'senat',url:'http://www.senatcars.ru/?q=another#fresh'}]}))):sourceFailure(value))});assert.equal(await f.start(),false);assert.equal(f.candidates.hidden,true);assert.equal(f.sourcePages.hidden,false);assert.match(f.sourcePages.textContent,/검색된 원문 페이지/);assert.match(f.sourcePages.textContent,/차량 일치 미확인/);assert.equal(f.dialog.querySelector('.snote-encar-id-status').textContent,'죄송합니다. 광고 페이지를 찾지 못했습니다.');assert.equal(f.automatic.open,false);assert.equal(f.notes.length,0);assert.equal(f.requests.length,1);assert.equal(f.writes.length,0);
 const link=f.sourcePages.querySelector('[data-encar-source-link]');assert.equal(link.href,url);assert.equal(link.textContent,url);assert.equal(link.target,'_blank');assert.equal(link.rel,'noopener noreferrer');assert.equal(f.w.document.activeElement,link);assert(!f.sourcePages.textContent.includes('PRIVATE'));assert.equal(f.w.document.querySelector('[data-encar-ad-link]').hidden,true);assert.equal(f.w.document.querySelector('[data-encar-ad-id]').hidden,true);const snapshot=f.sourcePages.innerHTML;
 f.automatic.open=true;f.copy.click();await until(()=>!f.copy.disabled);assert.match(copied[0],/Senat Cars · 차량 일치 미확인/);assert(copied[0].includes(url));assert(!copied[0].includes('PRIVATE'));assert(!copied[0].includes(TOKEN));assert.equal(f.requests.length,1);const firstCopy=copied[0];f.click();await until(()=>!f.button.disabled);assert.equal(f.sourcePages.innerHTML,snapshot);const fresh=f.result.querySelector('[data-encar-report-source-link]');assert.equal(fresh.href,'http://www.senatcars.ru/?q=another#fresh');assert.equal(fresh.textContent,fresh.href);f.copy.click();await until(()=>!f.copy.disabled);assert.equal(copied[1],firstCopy);assert.equal(f.requests.length,2);assert.equal(f.writes.length,0);assert.equal(f.notes.length,0);
});

test('Senat URLs preserve approved endpoints, encoded paths, query strings and fragments without becoming Encar IDs',async t=>{
 const urls=['https://senatcars.ru/','http://www.senatcars.ru/search?q=fixture#section','HTTPS://SENATCARS.RU/china/%D0%BC%D0%B0%D1%88%D0%B8%D0%BD%D0%B0?path=%2F%5C#%E2%9C%93','https://senatcars.ru/a%2fb?q=%00%5c#%0A','https://senatcars.ru/차량?q=авто#사진'];
 for(const url of urls){const f=fixture(t,{fetchImpl:()=>Promise.resolve(sourceFailure(sourceReport({sourceLinks:[{source:'senat',url}]})))});await f.start();assert.equal(f.sourcePages.querySelector('a')?.href,new URL(url).href);assert.equal(f.candidates.hidden,true);assert.equal(f.requests.length,1);assert.equal(f.writes.length,0);assert.equal(f.notes.length,0);f.api.reset();}
 const f=fixture(t,{fetchImpl:()=>Promise.resolve(sourceFailure(sourceReport({code:'ENCAR_ID_UNVERIFIED',stage:'verification',counts:{searchRequests:5,searchResults:1,candidateIds:1,nativeRequests:0,verifiedIds:0},candidates:[{id:ID,source:'senat'}],sourceLinks:[{source:'senat',url:urls[0]}]})))});await f.start();assert.equal(f.candidates.hidden,false);assert.equal(f.sourcePages.hidden,false);assert.equal(f.w.document.activeElement,f.candidates.querySelector('a'));assert.equal(f.writes.length,0);
});

test('unsafe or malformed Senat links reject the report instead of exposing URLs or payload fields',async t=>{
 const invalidUrls=['https://senatcars.ru.evil.invalid/','https://evil-senatcars.ru/','https://senatcars.ru@evil.invalid/','https://user:pass@senatcars.ru/','https://senatcars.ru:443/','http://senatcars.ru:80/','https://senatcars.ru./','https://senatcars%2eru/','https://senatcars.ru\\@evil.invalid/','https://senatcars.ru/\npath','https://senatcars.ru/\u0085path','https://senatcars.ru/path%xx','https://senatcars.ru/#bad%','javascript:alert(1)','//senatcars.ru/','https://senatcars.ru/'+'x'.repeat(2048),...['token','access_token','refresh_token','api_key','apikey','secret','api_secret','authorization','password','jwt','session','sessionid','signature','sig','TOKEN','%74oken'].map(key=>'https://senatcars.ru/search?'+key+'=PRIVATE_SECRET')];
 const values=[...invalidUrls.map(url=>[{source:'senat',url}]),null,{},[null],[[]],[{source:'trust',url:'https://senatcars.ru/'}],[{source:'senat',url:123}],[{source:'senat'}],Array.from({length:4},(_,i)=>({source:'senat',url:'https://senatcars.ru/'+i})),[{source:'senat',url:'https://senatcars.ru/'},{source:'senat',url:'HTTPS://SENATCARS.RU/'}]];
 for(const sourceLinks of values){const f=fixture(t,{fetchImpl:()=>Promise.resolve(sourceFailure(sourceReport({counts:{searchRequests:5,searchResults:4,candidateIds:0,nativeRequests:0,verifiedIds:0},sourceLinks})))});await f.start();assert.equal(f.sourcePages.hidden,true);assert.equal(f.original.hidden,true);assert.equal(f.sourcePages.querySelectorAll('a').length,0);assert.equal(f.notes.length,0);assert(!f.dialog.textContent.includes('PRIVATE'));assert.equal(f.writes.length,0);f.api.reset();}
 const f=fixture(t,{fetchImpl:()=>Promise.resolve(sourceFailure(sourceReport({counts:{searchRequests:5,searchResults:0,candidateIds:0,nativeRequests:0,verifiedIds:0},sourceLinks:[{source:'senat',url:'https://senatcars.ru/'}]})))});await f.start();assert.equal(f.sourcePages.hidden,true);assert.equal(f.original.hidden,true);assert.equal(f.writes.length,0);
});

test('original and fresh source anchors are cleared or denied after reset, context changes, replacement and verified success',async t=>{
 const url='https://senatcars.ru/search?q=fixture',value=sourceReport({sourceLinks:[{source:'senat',url}]});
 for(const action of ['reset','account','success']){let calls=0;const f=fixture(t,{fetchImpl:()=>Promise.resolve(++calls===1?sourceFailure(value):Response.json({ok:true,status:'found',plate:PLATE,id:ID,provider:'overseas'}))});await f.start();const link=f.sourcePages.querySelector('a');if(action==='account')f.invalidate();else{f.api.reset();if(action==='success')assert.equal(await f.start(),true);}const event=new f.w.MouseEvent('click',{cancelable:true});link.dispatchEvent(event);assert.equal(event.defaultPrevented,true);assert.equal(f.sourcePages.hidden,true);assert.equal(f.sourcePages.querySelectorAll('a').length,0);assert.equal(f.writes.length,0,'A returned match remains unconfirmed until explicit Yes');}
 let probes=0;const f=fixture(t,{fetchImpl:(address,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(++probes===1?value:report())):failure())});await f.start();f.click();await until(()=>!f.button.disabled);const link=f.result.querySelector('[data-encar-report-source-link]');assert.equal(link.href,url);assert.equal(f.sourcePages.hidden,true);f.click();await until(()=>!f.button.disabled);const event=new f.w.MouseEvent('click',{cancelable:true});link.dispatchEvent(event);assert.equal(event.defaultPrevented,true);assert.equal(f.result.querySelectorAll('[data-encar-report-source-link]').length,0);assert.equal(f.writes.length,0);
 for(const code of ['AUTH_REQUIRED','AUTH_FAILED','AUTH_UNAVAILABLE','STAFF_REQUIRED','REQUEST_ABORTED','REQUEST_TIMEOUT']){const g=fixture(t,{fetchImpl:()=>Promise.resolve(sourceFailure(sourceReport({code,sourceLinks:[{source:'senat',url}]})))});await g.start();assert.equal(g.sourcePages.hidden,true);assert.equal(g.original.querySelectorAll('[data-encar-report-source-link]').length,0);assert.equal(g.notes.length,0);g.api.reset();}
 const pending=deferred(),g=fixture(t,{fetchImpl:()=>pending.promise}),lookup=g.start();await until(()=>g.requests.length===1);g.api.reset();assert.equal(await lookup,false);pending.resolve(sourceFailure(value));await flush();assert.equal(g.sourcePages.hidden,true);assert.equal(g.writes.length,0);
});

test('an explicit fresh candidate link never replaces primary candidates and stale replacement links cannot navigate',async t=>{
 let probes=0;const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(++probes===1?candidateReport({code:'ENCAR_ID_UNVERIFIED',stage:'verification',candidates:[{id:ID,source:'makina'}]}):report())):failure())});await f.start();f.click();await until(()=>!f.button.disabled);assert.equal(f.candidates.hidden,true);assert.match(f.text(),new RegExp('광고 후보 ID '+ID+' · 출처: Makina Korea · 차량 확인 필요'));const link=f.result.querySelector('[data-encar-report-candidate-link]');assert.equal(link.href,'https://fem.encar.com/cars/detail/'+ID+'?listAdvType=share&adnm=mo_detail_url');assert.equal(link.textContent,'엔카 광고 열기');assert.equal(link.target,'_blank');assert.equal(link.rel,'noopener noreferrer');assert.equal(f.requests.length,2);assert.equal(f.writes.length,0);assert.equal(f.notes.length,0);f.click();await until(()=>!f.button.disabled);assert.equal(f.result.querySelectorAll('[data-encar-report-candidate-link]').length,0);const event=new f.w.MouseEvent('click',{bubbles:true,cancelable:true});link.dispatchEvent(event);assert.equal(event.defaultPrevented,true);assert.equal(f.writes.length,0);
});

test('unsafe, duplicate and malformed candidates fail closed while legacy and authentication failures retain their ordinary error UI',async t=>{
 const invalid=[null,{},Array.from({length:7},(_,i)=>({id:String(Number(ID)+i),source:'trust'})),[null],[[]],[{id:ID}],[{id:Number(ID),source:'trust'}],[{id:'12345',source:'trust'}],[{id:'1234567890123',source:'trust'}],[{id:'https://PRIVATE.invalid',source:'trust'}],[{id:ID,source:'PRIVATE_SOURCE'}],[{id:ID,source:['trust']}],[{id:ID,source:'trust'},{id:ID,source:'senat'}]];
 for(const candidates of invalid){const f=fixture(t,{fetchImpl:()=>Promise.resolve(normalFailureReport(report({code:'ENCAR_ID_UNVERIFIED',stage:'verification',counts:{searchRequests:2,searchResults:8,candidateIds:6,nativeRequests:0,verifiedIds:0},candidates})))});await f.start();assert.equal(f.candidates.hidden,true);assert.equal(f.candidates.querySelectorAll('a').length,0);assert.equal(f.original.hidden,true);assert.equal(f.notes.length,0);assert.equal(f.writes.length,0);assert.equal(f.requests.length,1);f.api.reset();}
 for(const extra of [{},{candidates:[]}]){const f=fixture(t,{fetchImpl:()=>Promise.resolve(normalFailureReport(report({code:'ENCAR_ID_UNVERIFIED',stage:'verification',...extra})))});await f.start();assert.equal(f.candidates.hidden,true);assert.equal(f.automatic.open,false);assert.equal(f.automatic.querySelector('summary').hidden,false);assert.equal(f.notes.length,0);f.api.reset();}
 for(const code of ['AUTH_REQUIRED','AUTH_FAILED','AUTH_UNAVAILABLE','STAFF_REQUIRED','REQUEST_ABORTED','REQUEST_TIMEOUT','SEARCH_NO_CANDIDATE']){const auth=candidateReport({code,stage:'search',candidates:[{id:ID,source:'trust'}]}),f=fixture(t,{fetchImpl:()=>Promise.resolve(Response.json({ok:false,status:'error',code,report:auth},{status:502}))});await f.start();assert.equal(f.candidates.hidden,true);assert.equal(f.notes.length,0);assert.equal(f.writes.length,0);f.api.reset();}
 for(const code of ['SEARCH_AUTH_FAILED','SEARCH_RATE_LIMITED','SEARCH_UNAVAILABLE']){const value=candidateReport({code,stage:'search',candidates:[{id:ID,source:'trust'}]}),f=fixture(t,{fetchImpl:()=>Promise.resolve(Response.json({ok:false,status:'error',code,report:value},{status:502}))});await f.start();assert.equal(f.candidates.hidden,false);assert.equal(f.notes.length,0);assert.equal(f.writes.length,0);f.api.reset();}
 const f=fixture(t,{fetchImpl:()=>Promise.resolve(normalFailureReport(report({code:'ENCAR_ID_UNVERIFIED',stage:'verification',candidates:[{id:ID,source:'trust'}]})))});await f.start();assert.equal(f.candidates.hidden,true);assert.equal(f.original.hidden,true);assert.equal(f.notes.length,0);assert.equal(f.writes.length,0);
});

test('candidate links clear on reset, account changes and verified success, and retained stale anchors cannot navigate',async t=>{
 const value=candidateReport({code:'ENCAR_ID_UNVERIFIED',stage:'verification',candidates:[{id:ID,source:'trust'}]});
 for(const action of ['close','account','success']){
  let normals=0;const f=fixture(t,{fetchImpl:()=>Promise.resolve(++normals===1?normalFailureReport(value):Response.json({ok:true,status:'found',plate:PLATE,id:ID,provider:'overseas'}))});await f.start();const link=f.candidates.querySelector('a');
  if(action==='account')f.invalidate();else{f.api.reset();if(action==='success')assert.equal(await f.start(),true);}
  assert.equal(f.candidates.hidden,true);assert.equal(f.candidates.querySelectorAll('a').length,0);const event=new f.w.MouseEvent('click',{bubbles:true,cancelable:true});link.dispatchEvent(event);assert.equal(event.defaultPrevented,true);assert.equal(f.writes.length,0,'A returned match remains unconfirmed until explicit Yes');assert.equal(f.requests.length,action==='success'?2:1);assert.equal(f.automatic.hidden,true);
 }
 for(const action of ['close','account','timeout']){const pending=deferred(),f=fixture(t,{fetchImpl:()=>pending.promise}),normal=f.start();await until(()=>f.requests.length===1);if(action==='close')f.api.reset();else if(action==='account')f.invalidate();else f.deadline();assert.equal(await normal,false);pending.resolve(normalFailureReport(value));await flush();assert.equal(f.candidates.hidden,true);assert.equal(f.candidates.querySelectorAll('a').length,0);assert.equal(f.writes.length,0);assert.equal(f.requests.length,1);}
});

test('partial site failures retain completed counts in the original report and its copy across a separate fresh probe',async t=>{
 const searches=[searchEvidence('trust',{results:3,url:'https://PRIVATE.invalid',rawText:PLATE,token:TOKEN}),searchEvidence('senat',{outcome:'timeout',elapsedMs:20000,upstreamStatus:504}),searchEvidence('autopotok',{outcome:'network_error',elapsedMs:1800,upstreamStatus:503}),searchEvidence('alokar',{outcome:'http_error',elapsedMs:300,upstreamStatus:429}),searchEvidence('makina',{outcome:'invalid_response',elapsedMs:45000})];
 const copied=[],value=report({code:'ENCAR_ID_UNVERIFIED',stage:'verification',counts:{searchRequests:5,searchResults:3,candidateIds:0,nativeRequests:0,verifiedIds:0},searches}),fresh=report({searches:[searchEvidence('makina',{outcome:'aborted',elapsedMs:0})],counts:{searchRequests:1,searchResults:0,candidateIds:0,nativeRequests:0,verifiedIds:0}});
 const f=fixture(t,{clipboard:{writeText:async text=>{copied.push(text);}},fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(fresh)):normalFailureReport(value))});await f.start();
 assert.equal(f.requests.length,1);assert.equal(f.original.querySelectorAll('[data-encar-simple-search-row]').length,5);assert.match(f.originalText(),/일부 사이트 조회 실패/);assert.match(f.originalText(),/검색 요청: 5회 · 검색 결과: 3건/);assert.match(f.originalText(),/Trust Encar · 조회 완료 · 소요 1.20초 · 결과 3건 · HTTP 200/);assert.match(f.originalText(),/Senat Cars · 시간 초과 · 소요 20.00초 · 결과 0건 · HTTP 504/);assert.match(f.originalText(),/Autopotok · 연결 실패/);assert.match(f.originalText(),/Alokar Cars · HTTP 오류/);assert.match(f.originalText(),/Makina Korea · 응답 형식 오류 · 소요 45.00초/);
 assert(!f.originalText().includes('PRIVATE'));assert(!f.originalText().includes(PLATE));assert(!f.originalText().includes(TOKEN));const originalHTML=f.original.innerHTML;
 f.copy.click();await until(()=>!f.copy.disabled);assert.equal(copied.length,1);assert.match(copied[0],/일부 사이트 조회 실패/);assert.match(copied[0],/Trust Encar · 조회 완료 · 소요 1.20초 · 결과 3건/);assert.match(copied[0],/S-NOTE 응답: HTTP 502/);assert(!copied[0].includes('PRIVATE'));assert.equal(f.requests.length,1);assert.equal(f.tokens.length,1);
 f.click();await until(()=>!f.button.disabled);assert.equal(f.original.innerHTML,originalHTML);assert.match(f.text(),/다시 점검 결과/);assert.match(f.text(),/Makina Korea · 조회 취소 · 소요 0.00초 · 결과 0건/);f.copy.click();await until(()=>!f.copy.disabled);assert.equal(copied[1],copied[0]);assert.equal(f.requests.length,2);assert.equal(f.writes.length,0);
 f.api.reset();assert.equal(f.original.querySelectorAll('[data-encar-simple-search-row]').length,0);assert.equal(f.result.querySelectorAll('[data-encar-simple-search-row]').length,0);
});

test('legacy missing or empty search rows remain valid and completed rows do not imply failed or agreeing sites',async t=>{
 for(const extra of [{},{searches:[]},{searches:[searchEvidence('trust',{results:3,elapsedMs:45000,upstreamStatus:299})]}]){
  const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(report(extra))):failure())});await f.start();f.click();await until(()=>!f.button.disabled);assert.match(f.text(),/점검 코드: SEARCH_NO_CANDIDATE/);assert(!f.text().includes('일부 사이트 조회 실패'));assert.equal(f.result.querySelectorAll('[data-encar-simple-search-row]').length,extra.searches?.length||0);assert(!f.text().includes('INVALID_RESPONSE'));assert.equal(f.writes.length,0);f.api.reset();
 }
});

test('malformed or unsafe site search rows reject the report without exposing their payloads',async t=>{
 const invalid=[null,{},Array.from({length:6},()=>searchEvidence('trust')),[null],[[]],[searchEvidence('PRIVATE_SOURCE')],[searchEvidence('gloar')],[searchEvidence('trust'),searchEvidence('trust')],[searchEvidence('trust',{outcome:'PRIVATE_OUTCOME'})],[searchEvidence('trust',{outcome:['complete']})],[searchEvidence('trust',{results:10})],[searchEvidence('trust',{results:-1})],[searchEvidence('trust',{results:'0'})],[searchEvidence('trust',{outcome:'timeout',results:1})],[searchEvidence('trust',{elapsedMs:-1})],[searchEvidence('trust',{elapsedMs:45001})],[searchEvidence('trust',{elapsedMs:1.5})],[searchEvidence('trust',{elapsedMs:'12'})],[searchEvidence('trust',{upstreamStatus:99})],[searchEvidence('trust',{upstreamStatus:600})],[searchEvidence('trust',{upstreamStatus:'200'})],[searchEvidence('trust',{upstreamStatus:199})],[searchEvidence('trust',{upstreamStatus:300})],...['source','outcome','results','elapsedMs'].map(field=>[Object.fromEntries(Object.entries(searchEvidence('trust')).filter(([key])=>key!==field))])];
 for(const searches of invalid){
  const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(report({searches}))):failure())});await f.start();f.click();await until(()=>!f.button.disabled);assert.match(f.text(),/점검 코드: INVALID_RESPONSE/);assert.equal(f.result.querySelectorAll('[data-encar-simple-search-row]').length,0);assert(!f.text().includes('PRIVATE'));assert(!f.text().includes(TOKEN));assert(!f.text().includes(PLATE));assert.equal(f.writes.length,0);f.api.reset();
 }
 const f=fixture(t,{fetchImpl:()=>Promise.resolve(normalFailureReport(report({code:'ENCAR_ID_UNVERIFIED',stage:'verification',searches:[searchEvidence('trust',{outcome:'PRIVATE_OUTCOME'})]})))});await f.start();assert.equal(f.original.hidden,true);assert.equal(f.copy.hidden,true);assert.equal(f.requests.length,1);assert.equal(f.writes.length,0);
});

test('the original report survives empty, FOUND, malformed, HTTP-error and timed-out fresh probes unchanged',async t=>{
 const value=report({code:'ENCAR_ID_UNVERIFIED',stage:'verification',counts:{searchRequests:5,searchResults:15,candidateIds:0,nativeRequests:0,verifiedIds:0},sources:[sourceEvidence('senat')],observations:[pageObservation({source:'senat',urlId:ID,reason:'id_missing'})]});
 const held=deferred(),replies=[()=>Response.json(envelope(report({counts:{searchRequests:5,searchResults:0,candidateIds:0,nativeRequests:0,verifiedIds:0}}))),()=>Response.json(envelope(found())),()=>Response.json(envelope({...report(),code:'PRIVATE_CODE'})),()=>Response.json({error:'PRIVATE_ERROR'},{status:502})];let attempts=0;
 const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?(attempts<replies.length?replies[attempts++]():held.promise):normalFailureReport(value))});await f.start();const originalHTML=f.original.innerHTML;
 assert.match(f.originalText(),/검색 요청: 5회 · 검색 결과: 15건/);assert.equal(f.copy.hidden,false);
 for(const code of ['SEARCH_NO_CANDIDATE','FOUND','INVALID_RESPONSE','HTTP_UNAVAILABLE']){
  f.click();assert.equal(f.original.innerHTML,originalHTML);await until(()=>!f.button.disabled);assert.equal(f.original.innerHTML,originalHTML);assert.equal(f.original.hidden,false);assert.match(f.text(),/다시 점검 결과/);assert.match(f.text(),new RegExp('점검 코드: '+code));assert.equal(f.writes.length,0);
 }
 f.click();await until(()=>f.requests.length===6);f.deadline();await until(()=>!f.button.disabled);assert.match(f.text(),/점검 코드: REQUEST_TIMEOUT/);assert.equal(f.original.innerHTML,originalHTML);assert.equal(f.original.hidden,false);assert.equal(f.requests[5].init.signal.aborted,true);
 held.resolve(Response.json(envelope(found())));await flush();assert.equal(f.original.innerHTML,originalHTML);assert.match(f.text(),/REQUEST_TIMEOUT/);assert.equal(f.writes.length,0);assert.equal(f.w.document.querySelector('[data-encar-ad-link]').hidden,true);
});

test('copying the original fixed diagnostic text includes collapsed conditions without another query or write',async t=>{
 const copied=[],pending=deferred(),value=report({code:'ENCAR_ID_UNVERIFIED',stage:'verification',observations:[pageObservation({urlId:ID,rawText:'PRIVATE_RAW',token:TOKEN})],sources:[sourceEvidence('trust')]});
 const f=fixture(t,{clipboard:{writeText:text=>{copied.push(text);return copied.length===1?pending.promise:Promise.resolve();}},fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(found())):normalFailureReport(value))});
 f.copy.click();await flush();assert.equal(copied.length,0);assert.equal(f.requests.length,0);await f.start();assert.equal(f.original.querySelector('details').open,false);
 f.copy.click();f.copy.dispatchEvent(new f.w.Event('click'));assert.equal(f.copy.disabled,true);assert.equal(copied.length,1);assert.equal(f.requests.length,1);assert.equal(f.tokens.length,1);assert.equal(f.writes.length,0);
 assert.match(copied[0],/처음 조회 결과/);assert.match(copied[0],/점검 코드: ENCAR_ID_UNVERIFIED/);assert.match(copied[0],/Trust Encar/);assert.match(copied[0],/사유: 본문 없음/);assert.match(copied[0],new RegExp('주소의 ID 단서: '+ID+' \\(미확정\\)'));assert(!copied[0].includes('PRIVATE'));assert(!copied[0].includes(TOKEN));assert(!copied[0].includes(PLATE));assert(!copied[0].includes('https://'));
 pending.resolve();await until(()=>!f.copy.disabled);assert.equal(f.copyStatus.textContent,'처음 조회 결과를 복사했습니다.');f.click();await until(()=>!f.button.disabled);assert.match(f.text(),/점검 코드: FOUND/);f.copy.click();await until(()=>!f.copy.disabled);assert.equal(copied[1],copied[0]);assert.equal(f.requests.length,2);assert.equal(f.writes.length,0);
});

test('copy failures use fixed Korean messages and a late clipboard result cannot restore closed account data',async t=>{
 const value=report({code:'ENCAR_ID_UNVERIFIED',stage:'verification',observations:[pageObservation()]});
 for(const clipboard of [undefined,{writeText:()=>Promise.reject(Error('PRIVATE_CLIPBOARD_ERROR'))}]){
  const f=fixture(t,{clipboard,fetchImpl:()=>Promise.resolve(normalFailureReport(value))});await f.start();f.copy.click();await until(()=>!f.copy.disabled);assert.equal(f.copyStatus.textContent,'복사하지 못했습니다. 처음 조회 결과의 내용을 직접 선택해 복사해 주세요.');assert(!f.copyStatus.textContent.includes('PRIVATE'));assert.equal(f.requests.length,1);assert.equal(f.writes.length,0);f.api.reset();
 }
 for(const action of ['close','account','new_lookup']){
  const pending=deferred(),f=fixture(t,{clipboard:{writeText:()=>pending.promise},fetchImpl:()=>Promise.resolve(normalFailureReport(value))});await f.start();f.copy.click();assert.equal(f.copy.disabled,true);
  if(action==='close')f.api.reset();else if(action==='account')f.invalidate();else{f.api.reset();await f.start();}
  pending.resolve();await flush();assert.equal(f.copyStatus.textContent,'');assert.equal(f.copy.disabled,false);assert.equal(f.original.hidden,action!=='new_lookup');assert.equal(f.copy.hidden,action!=='new_lookup');assert.equal(f.writes.length,0);
 }
});

test('closing, account changes and a new lookup clear both report views and suppress late fresh evidence',async t=>{
 const value=report({code:'ENCAR_ID_UNVERIFIED',stage:'verification',observations:[pageObservation({urlId:ID})],searches:[searchEvidence('trust',{results:1})]});
 for(const action of ['close','account','new_lookup']){
  const pending=deferred();let normals=0;const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?pending.promise:++normals===1?normalFailureReport(value):failure())});await f.start();f.click();await until(()=>f.requests.length===2);assert.equal(f.original.hidden,false);const signal=f.requests[1].init.signal;
  if(action==='close')f.dialog.close();else if(action==='account')f.invalidate();else{f.api.reset();await f.start();}
  assert.equal(signal.aborted,true);pending.resolve(Response.json(envelope({...found(),observations:[pageObservation()],searches:[searchEvidence('senat',{results:1})]})));await flush();await flush();assert.equal(f.original.hidden,true);assert.equal(f.result.hidden,true);assert.equal(f.original.querySelectorAll('[data-encar-simple-observation]').length,0);assert.equal(f.result.querySelectorAll('[data-encar-simple-observation]').length,0);assert.equal(f.original.querySelectorAll('[data-encar-simple-search-row]').length,0);assert.equal(f.result.querySelectorAll('[data-encar-simple-search-row]').length,0);assert.equal(f.copy.hidden,true);assert.equal(f.writes.length,0);
 }
});

test('a mismatched, successful or malformed optional error report cannot override the normal error or apply an ID',async t=>{
 const base=report({code:'ENCAR_ID_UNVERIFIED',stage:'verification',observations:[pageObservation()]});
 for(const value of [found(),report(),{...base,observations:[pageObservation({rawPlate:PLATE})]},{...base,rawText:'PRIVATE_REPORT'}]){
  const f=fixture(t,{fetchImpl:()=>Promise.resolve(normalFailureReport(value))});assert.equal(await f.start(),false);assert.equal(f.result.hidden,true);assert.equal(f.button.textContent,'검색 상세 점검');assert.equal(f.requests.length,1);assert.equal(f.writes.length,0);assert.match(f.w.document.querySelector('[data-encar-error-code]').textContent,/ENCAR_ID_UNVERIFIED/);assert(!f.w.document.querySelector('[data-encar-error-details]').textContent.includes('PRIVATE'));f.api.reset();
 }
 for(const status of [200,502]){
  const f=fixture(t,{fetchImpl:()=>Promise.resolve(Response.json({ok:status===502,status:'error',code:'ENCAR_ID_UNVERIFIED',report:base},{status}))});assert.equal(await f.start(),false);assert.equal(f.result.hidden,true);assert.equal(f.writes.length,0);f.api.reset();
 }
});

test('page observations accept bounded duplicate phases and fixed reasons while rejecting unsafe or missing fields',async t=>{
 const reasons=['no_body','raw_plate_conflict','indexed_plate_missing','indexed_field_unmatched','origin_missing','origin_conflict','gallery_missing','id_missing','matched','page_conflict'];
 const observations=Array.from({length:21},(_,i)=>pageObservation({source:['trust','senat','autopotok','alokar','makina'][i%5],pageIndex:i<16?(i===1?0:i):i-16,phase:i<16?'search':'extract',rawPlate:['missing','target','other','multiple'][i%4],indexedPlate:['target','missing','multiple','other'][i%4],origin:['encar','other','missing','conflicting'][i%4],reason:reasons[i%reasons.length]}));
 const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(report({observations}))):failure())});await f.start();f.click();await until(()=>!f.button.disabled);assert.equal(f.result.querySelectorAll('[data-encar-simple-observation]').length,21);assert(!f.text().includes('INVALID_RESPONSE'));assert.equal(f.writes.length,0);f.api.reset();
 const invalid=[null,{},Array.from({length:33},()=>pageObservation()),[null],[[]],[pageObservation({source:'gloar'})],[pageObservation({source:'PRIVATE_SOURCE'})],[pageObservation({pageIndex:27})],[pageObservation({pageIndex:-1})],[pageObservation({pageIndex:'0'})],[pageObservation({phase:'GPT'})],[pageObservation({rawPlate:PLATE})],[pageObservation({indexedPlate:['target']})],[pageObservation({origin:'PRIVATE_ORIGIN'})],[pageObservation({reason:'PRIVATE_REASON'})],[pageObservation({urlId:43123456})],[pageObservation({urlId:'12345'})],[pageObservation({urlId:'https://PRIVATE.invalid'})],...['indexedFieldMatched','publisherIdHint','imageArrayPresent','ciImagesPresent','multiViewPresent','indexedStandaloneMatched','rawContentPresent','indexedContentPresent'].flatMap(field=>[[pageObservation({[field]:'false'})],[Object.fromEntries(Object.entries(pageObservation()).filter(([key])=>key!==field))]])];
 for(const observations of invalid){const g=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(report({observations}))):failure())});await g.start();g.click();await until(()=>!g.button.disabled);assert.match(g.text(),/점검 코드: INVALID_RESPONSE/);assert(!g.text().includes('PRIVATE'));assert(!g.text().includes(PLATE));assert.equal(g.result.querySelectorAll('[data-encar-simple-observation]').length,0);assert.equal(g.writes.length,0);g.api.reset();}
});

test('same-run observations clear with a new lookup and stale normal failure reports cannot restore them',async t=>{
 const value=report({code:'ENCAR_ID_UNVERIFIED',stage:'verification',observations:[pageObservation({urlId:ID})]});let requests=0;
 const f=fixture(t,{fetchImpl:()=>Promise.resolve(++requests===1?normalFailureReport(value):failure())});await f.start();assert.equal(f.original.querySelectorAll('[data-encar-simple-observation]').length,1);f.api.reset();assert.equal(f.original.hidden,true);assert.equal(f.original.querySelectorAll('[data-encar-simple-observation]').length,0);await f.start();assert.equal(f.result.hidden,true);assert.equal(f.original.hidden,true);assert.equal(f.copy.hidden,true);assert.equal(f.button.textContent,'검색 상세 점검');assert.equal(f.requests.length,2);assert.equal(f.writes.length,0);
 for(const action of ['close','account']){
  const pending=deferred(),g=fixture(t,{fetchImpl:()=>pending.promise}),normal=g.start();await until(()=>g.requests.length===1);if(action==='close')g.api.reset();else g.invalidate();assert.equal(await normal,false);pending.resolve(normalFailureReport(value));await flush();assert.equal(g.result.hidden,true);assert.equal(g.original.hidden,true);assert.equal(g.original.querySelectorAll('[data-encar-simple-observation]').length,0);assert.equal(g.copy.hidden,true);assert.equal(g.requests.length,1);assert.equal(g.writes.length,0);
 }
});

test('missing parsed information can still display its independently observed marker flags',async t=>{
 const checks=[observation({preloadedMarker:true,nextDataMarker:true})];
 const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(checked(checks))):failure())});await f.start();f.click();await until(()=>!f.button.disabled);
 assert.match(f.text(),/차량 정보 미발견 \(ENCAR_STATE_MISSING\)/);assert.match(f.text(),/정보 형식: 미발견/);assert.match(f.text(),/기존 표식: 있음 · 신규 표식: 있음/);assert(!f.text().includes('INVALID_RESPONSE'));assert.equal(f.writes.length,0);
});

test('malformed or inconsistent candidate observations reject the report without echoing unsafe fields',async t=>{
 const invalidChecks=[
  null,{},Array.from({length:7},(_,i)=>observation({id:String(43123456+i)})),[null],[[]],[observation({id:43123456})],[observation({id:'12345'})],[observation({id:'1234567890123'})],[observation({id:'https://PRIVATE.invalid'})],
  [observation({code:'PRIVATE_CODE'})],[observation({code:['ENCAR_STATE_MISSING']})],[observation({stateShape:'PRIVATE_SHAPE'})],[observation({stateShape:['missing']})],[observation({preloadedMarker:'false'})],[observation({nextDataMarker:0})],[{id:ID,code:'ENCAR_STATE_MISSING',stateShape:'missing'}],[observation({stateShape:'preloaded'})],[observation({stateShape:'next_data'})],[observation({stateShape:'official_json',preloadedMarker:true})],[observation({stateShape:'official_json',nextDataMarker:true})],[observation({stateShape:'overseas_page',preloadedMarker:true})],[observation({stateShape:'overseas_page',nextDataMarker:true})],
  [observation({upstreamStatus:99})],[observation({upstreamStatus:600})],[observation({upstreamStatus:'200'})],[observation(),observation()],[observation({code:'FOUND'})]
 ];
 const base={...checked([observation()]),counts:{searchRequests:2,searchResults:13,candidateIds:6,nativeRequests:6,verifiedIds:0}};
 const reports=invalidChecks.map(checks=>({...base,checks}));reports.push({...checked([observation()]),counts:{searchRequests:1,searchResults:1,candidateIds:0,nativeRequests:0,verifiedIds:0}});
 reports.push({...found(),checks:[observation({id:'43999999',code:'FOUND'})]});
 reports.push({...found(),checks:[observation({code:'FOUND',stateShape:'next_data',nextDataMarker:true})]});
 for(const value of reports){
  const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?Response.json(envelope(value)):failure())});await f.start();f.click();await until(()=>!f.button.disabled);
  assert.match(f.text(),/점검 코드: INVALID_RESPONSE/);assert(!f.text().includes('PRIVATE'));assert.equal(f.result.querySelectorAll('[data-encar-simple-check-row]').length,0);assert.equal(f.writes.length,0);f.api.reset();
 }
});

test('candidate observations clear before a retry and cannot remain after a failed replacement report',async t=>{
 const pending=deferred();let attempts=0;const checks=[observation()];
 const f=fixture(t,{fetchImpl:(url,init)=>Promise.resolve(JSON.parse(init.body).diagnostic?(++attempts===1?Response.json(envelope({...checked(checks),sources:[sourceEvidence('trust')]})):pending.promise):failure())});await f.start();f.click();await until(()=>!f.button.disabled);assert.equal(f.result.querySelectorAll('[data-encar-simple-check-row]').length,1);assert.equal(f.result.querySelectorAll('[data-encar-simple-source-row]').length,1);
 f.click();assert.equal(f.result.querySelectorAll('[data-encar-simple-check-row]').length,0);assert.equal(f.result.querySelectorAll('[data-encar-simple-source-row]').length,0);await until(()=>f.requests.length===3);pending.resolve(Response.json(envelope({...checked(checks),checks:[observation({code:'PRIVATE_CODE'})]})));await until(()=>!f.button.disabled);
 assert.match(f.text(),/점검 코드: INVALID_RESPONSE/);assert.equal(f.result.querySelectorAll('[data-encar-simple-check-row]').length,0);assert.equal(f.result.querySelectorAll('[data-encar-simple-source-row]').length,0);assert.equal(f.writes.length,0);f.api.reset();assert.equal(f.result.hidden,true);
});

test('unknown fields, codes, stages, identities and out-of-range counters cannot enter the visible report',async t=>{
 const malformed=[
  {...envelope(report()),raw:'PRIVATE_OUTER'},envelope({...report(),url:'https://PRIVATE.invalid'}),envelope({...report(),code:'PRIVATE_CODE'}),envelope({...report(),stage:'PRIVATE_STAGE'}),envelope({...report(),stage:['search']}),envelope({...report(),code:['SEARCH_NO_CANDIDATE']}),
  envelope({...report(),counts:{...report().counts,raw:'PRIVATE_COUNT'}}),envelope({...report(),counts:{...report().counts,searchRequests:10}}),envelope({...report(),counts:{...report().counts,searchResults:28}}),envelope({...report(),counts:{...report().counts,candidateIds:7}}),envelope({...report(),counts:{...report().counts,nativeRequests:1}}),envelope({...report(),upstreamStatus:600}),envelope({...report(),upstreamStatus:'200'}),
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
  assert.equal(signal.aborted,true);pending.resolve(Response.json(envelope({...found(),checks:[observation({code:'FOUND',stateShape:'preloaded',preloadedMarker:true})],sources:[sourceEvidence('trust')]})));await flush();await flush();assert(!f.text().includes('FOUND'));assert.equal(f.result.hidden,true);assert.equal(f.result.querySelectorAll('[data-encar-simple-check-row]').length,0);assert.equal(f.result.querySelectorAll('[data-encar-simple-source-row]').length,0);assert.equal(f.writes.length,0);assert.equal(f.button.hidden,action!=='new_lookup');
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
