'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const cloud=fs.readFileSync(require.resolve('../snote-app-cloud.js'),'utf8');
const source=cloud.slice(cloud.indexOf('async function snote247ScannerRequest('),cloud.indexOf('function snote247Scans(){'));
assert(source.startsWith('async function snote247ScannerRequest('));
const company='11111111-1111-4111-8111-111111111111',actor='22222222-2222-4222-8222-222222222222';
function fixture(options={}){
 let live=true,revoked=0;const context={companyId:company,userId:actor},calls=[],requests=new Set();
 const box={AbortController,FormData,Blob,Headers,TextDecoder,Uint8Array,Error,Promise,setTimeout,clearTimeout,snote247ScannerRequests:requests,snote247ScannerContexts:new WeakMap([[context,{profile:{synthetic:true},sessionId:'fixture-session'}]]),
  snote247ScannerError:(code,uncertain=false)=>Object.assign(Error('스캐너 요청을 완료하지 못했습니다.'),{code,uncertain}),snote247ScannerCurrent:c=>live&&c===context,
  snote247ScannerAssert(c,check=()=>true){if(!live||c!==context||!check())throw box.snote247ScannerError('SCANNER_CONTEXT_CHANGED');},
  snote247ScannerRevoke(){revoked++;live=false;},snoteIdleSessionId:session=>session.id,
  snoteProfilePinned:async()=>{options.pin?.(()=>{live=false;});return{user:{id:options.userId||actor},session:{id:options.sessionId||'fixture-session'},token:'synthetic.jwt.token'};},
  fetch:async(url,init)=>{calls.push({url,init,body:JSON.parse(init.body)});return options.fetch?options.fetch(calls.at(-1),()=>{live=false;}):Response.json({ok:true,companyId:company,items:[]});}};
 vm.createContext(box);vm.runInContext(source,box);
 const analyzeSource=cloud.match(/\n analyze\(context,value,isCurrent\)\{[^\n]+\},/)[0].trim().replace(/,$/,'');
 vm.runInContext('var actualBridge={'+analyzeSource+'};',box);
 return{calls,requests,context,run:(value,check,analysis)=>box.snote247ScannerRequest(context,value,check,analysis),analyze:value=>box.actualBridge.analyze(context,value),revokeCount:()=>revoked};
}
test('candidate reads and explicit transfers use the same-origin JSON endpoint with the pinned company',async()=>{
 for(const [action,wire]of[['list-transfers','list'],['transfer-document','transfer']]){
  const f=fixture(),value={action,companyId:'foreign-client-value',items:[],id:'scan',revision:1,requestId:'attempt',targetOwnerId:actor,carId:'car',documentType:'performance-1',plate:'123가4567'};
  await f.run(value);const c=f.calls[0];assert.equal(c.url,'/api/scanner-transfer');assert.equal(c.body.action,wire);assert.equal(c.body.companyId,company);assert.equal(c.body.documentType,value.documentType);assert.equal(c.body.plate,value.plate);
  assert.equal(c.init.headers.Authorization,'Bearer synthetic.jwt.token');assert.equal(c.init.headers['X-Snote-Scanner-Format'],'v2282');assert.equal(c.init.credentials,'omit');assert.equal(c.init.cache,'no-store');assert.equal(c.init.redirect,'error');assert.equal(c.init.referrerPolicy,'no-referrer');assert.equal(c.init.signal.aborted,true);assert.equal(f.requests.size,0);
 }
});
test('an actor or session mismatch prevents every transfer request before sending',async()=>{
 for(const options of[{userId:company},{sessionId:'replaced-session'},{pin:invalidate=>invalidate()}]){const f=fixture(options);await assert.rejects(f.run({action:'transfer-document'}),e=>e.code==='SCANNER_CONTEXT_CHANGED');assert.equal(f.calls.length,0);assert.equal(f.requests.size,0);}
});
test('a late response or departed UI never publishes data from the previous scanner context',async()=>{
 const f=fixture({fetch:(_call,invalidate)=>{invalidate();return Response.json({ok:true,private:'previous-account'});}});
 await assert.rejects(f.run({action:'list-transfers'}),e=>e.code==='SCANNER_CONTEXT_CHANGED');assert.equal(f.requests.size,0);
 const hidden=fixture();await assert.rejects(hidden.run({action:'transfer-document'},()=>false),e=>e.code==='SCANNER_CONTEXT_CHANGED');assert.equal(hidden.calls.length,0);
});
test('unconfirmed transfers retain uncertain status while candidate read failures do not',async()=>{
 for(const [action,uncertain]of[['transfer-document',true],['list-transfers',false]]){const f=fixture({fetch:()=>{throw Error('private upstream detail');}});await assert.rejects(f.run({action}),e=>e.code==='NETWORK'&&e.uncertain===uncertain&&!e.message.includes('private'));assert.equal(f.requests.size,0);assert.equal(f.calls[0].init.signal.aborted,true);}
});
test('oversized transfer responses are bounded and cannot appear as an acknowledged success',async()=>{
 const f=fixture({fetch:()=>new Response('x'.repeat(65537))});await assert.rejects(f.run({action:'transfer-document'}),e=>e.code==='SCANNER_INVALID_RESPONSE'&&e.uncertain===true);assert.equal(f.requests.size,0);
});
test('authorization rejection revokes the scanner context and exposes no upstream payload',async()=>{
 const f=fixture({fetch:()=>Response.json({code:'FORBIDDEN',error:'private provider body'},{status:403})});await assert.rejects(f.run({action:'transfer-document'}),e=>e.code==='SCANNER_CONTEXT_CHANGED'&&!e.message.includes('private'));assert.equal(f.revokeCount(),1);assert.equal(f.requests.size,0);
});
test('only an explicit boolean reclassification request reaches saved analysis with the pinned company',async()=>{
 const id='33333333-3333-4333-8333-333333333333';
 for(const reclassify of[undefined,false,true]){
  const f=fixture();await f.analyze({id,revision:1,companyId:'untrusted',reclassify});const c=f.calls[0];
  assert.equal(c.url,'/api/scanner-analysis');assert.deepEqual(c.body,{companyId:company,id,revision:1,...(reclassify===true?{reclassify:true}:{})});assert.equal(c.init.headers['X-Snote-Scanner-Format'],'v2282');
 }
 for(const reclassify of['true',1,null,{}]){const f=fixture();assert.throws(()=>f.analyze({id,revision:1,reclassify}),e=>e.code==='INVALID_REQUEST');assert.equal(f.calls.length,0);}
});
