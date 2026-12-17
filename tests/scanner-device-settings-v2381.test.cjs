'use strict';
// Synthetic loopback replies and JPEG bytes only; no device or cloud calls.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {createHash,webcrypto}=require('node:crypto'),{JSDOM}=require('./encar/node_modules/jsdom');
const SOURCE=fs.readFileSync(require.resolve('../assets/scanner-device.js'),'utf8');
const NOW=Date.parse('2026-12-17T00:00:00Z'),TOKEN='a'.repeat(64),DEVICE='{synthetic-wia}\\0000';
const JPEG=Uint8Array.from([255,216,255,217]),SHA=createHash('sha256').update(JPEG).digest('hex');
const response=(value,status=200)=>Response.json(value,{status});
const settle=async()=>{for(let i=0;i<4;i++)await new Promise(resolve=>setTimeout(resolve,0));};

function fixture({version='1.3.0',healthPatch={},failure=null,warning=null,maxPages=10}={}){
 const dom=new JSDOM('<button id="caller">스캔</button><div id="host"></div>',{url:'https://s-note.kr/',runScripts:'outside-only'}),w=dom.window;
 w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;w.eval(SOURCE);
 const f={dom,w,live:true,now:NOW,nextId:0,calls:[],starts:[],images:[],saved:[],acquired:[],jobs:new Map(),failure,warning};
 const health={ok:true,product:'snote-scanner-connector',platform:'windows',protocol:2,version,...(version==='1.1.0'?{}:{capabilities:['browser-key-approval','remembered-browser','multi-page-adf'],maxPages}),...healthPatch};
 f.fetch=async(url,init)=>{
  const route=new URL(url),body=init.body?JSON.parse(init.body):null,path=route.pathname;
  assert.equal(route.origin,'http://127.0.0.1:17426');assert.equal(init.credentials,'omit');
  f.calls.push({path,method:init.method,body});
  if(path==='/v1/health')return response(health);
  assert.equal(init.headers['X-Snote-Scanner-Token'],TOKEN);
  if(path==='/v1/devices')return response({ok:true,devices:[{id:DEVICE,name:'Samsung Color X5280 X5230 (NET)',sources:['feeder','flatbed']}]});
  if(path==='/v1/scans'){
   f.starts.push(body);f.jobs.set(body.id,{request:body,failure:f.failure,warning:f.warning});
   return response({ok:true,id:body.id,state:'running'},202);
  }
  const id=path.split('/')[3],job=f.jobs.get(id);assert(job,'Only an explicitly started job may be read');
  if(init.method==='DELETE')return response({ok:true,id,state:'cancelled'});
  if(path.endsWith('/image')){
   f.images.push(path);
   return new Response(JPEG,{headers:{'Content-Type':'image/jpeg','Content-Length':String(JPEG.length),'X-Snote-Scan-Id':id,...(job.request.multiPage?{'X-Snote-Scan-Page':'0','X-Snote-Scan-Sha256':SHA}:{})}});
  }
  if(job.failure)return response({ok:true,id,state:'failed',code:job.failure,error:'Untrusted native diagnostic must not be rendered',hresult:'0x80070057'});
  return response({ok:true,id,state:'complete',...(job.request.multiPage?{pages:[{index:0,size:JPEG.length,mimeType:'image/jpeg',width:100,height:200,sha256:SHA}],warning:job.warning}:{})});
 };
 f.client=w.SnoteScannerDevice.createClient({fetch:f.fetch,crypto:webcrypto,origin:'https://s-note.kr',credentialScope:'synthetic-company/user',scopeKey:'synthetic-login',credentialStore:{loadSelection:async()=>null,saveSelection:async value=>{f.saved.push({...value});return true;}},isCurrent:()=>f.live,clock:()=>f.now,randomId:()=>`22222222-2222-4222-8222-${String(++f.nextId).padStart(12,'0')}`,decodeImage:async()=>({width:100,height:200}),sleep:async()=>{f.now+=650;}});
 f.client.restoreConnection({token:TOKEN,expires:NOW+3600000});
 f.controller=w.SnoteScannerDevice.createController({host:w.document.getElementById('host'),embeddedSettings:true,inlinePreview:true,platform:'Win32',client:f.client,isCurrent:()=>f.live,returnFocus:w.document.getElementById('caller'),onAcquired:(files,details)=>{f.acquired.push({files,details});return true;},onSave:()=>assert.fail('Acquisition must not save company data')});
 f.q=selector=>w.document.querySelector(selector);
 f.choose=(selector,value)=>{const control=f.q(selector);control.value=value;control.dispatchEvent(new w.Event('change'));};
 f.close=()=>{f.controller.dispose();dom.window.close();};
 return f;
}

test('1.3.0 negotiates a bounded feeder batch and verifies its image through the real client and controller',async()=>{
 const f=fixture({maxPages:3});try{
  await f.controller.activate({settings:true});
  assert.equal(f.starts.length,0,'Opening settings never feeds paper');
  assert.deepEqual({...f.client.features()},{multiPage:true,maxPages:3,maxBatchBytes:30*1024*1024});
  assert.equal(f.q('[data-scanner-device-multi]').checked,true);
  await f.controller.start();await settle();
  assert.equal(f.starts.length,1);const{id,...settings}=f.starts[0];assert.match(id,/^[a-f0-9-]{36}$/);assert.deepEqual(settings,{deviceId:DEVICE,source:'feeder',dpi:300,color:'color',multiPage:true,maxPages:3});
  assert.equal(f.images.length,1);assert.equal(f.acquired.length,1);assert.equal(f.acquired[0].files.length,1);assert(f.acquired[0].files[0] instanceof f.w.File);
  assert.equal(f.acquired[0].files[0].type,'image/jpeg');assert.equal(f.acquired[0].details.warning,null);
 }finally{f.close();}
});

for(const [code,hint]of[
 ['SOURCE_UNSUPPORTED',/급지|원고|평판/],
 ['RESOLUTION_UNSUPPORTED',/해상도/],
 ['COLOR_UNSUPPORTED',/색상|컬러|흑백/],
 ['SCAN_SETTINGS_UNSUPPORTED',/설정/]
])test(`${code} keeps the discovered device and chosen settings available for an explicit retry`,async()=>{
 const f=fixture({failure:code});try{
  await f.controller.activate({settings:true});
  f.choose('[data-scanner-device-dpi]','200');f.choose('[data-scanner-device-color]','gray');
  await f.controller.start();await settle();
  const notice=f.q('[data-scanner-device-status]');
  assert.equal(notice.dataset.tone,'error');assert.match(notice.textContent,hint);assert.doesNotMatch(notice.textContent,/Untrusted|0x80070057/);
  assert.equal(f.starts.length,1,'A definite native failure must not automatically feed another page');assert.equal(f.images.length,0);assert.equal(f.acquired.length,0);
  assert.equal(f.client.connected(),true);assert.equal(f.controller.busy(),false);
  assert.equal(f.q('[data-scanner-device-select]').options.length,1);assert.equal(f.q('[data-scanner-device-select]').value,DEVICE);assert.equal(f.q('[data-scanner-device-select]').disabled,false);
  assert.equal(f.q('[data-scanner-device-source]').value,'feeder');assert.equal(f.q('[data-scanner-device-dpi]').value,'200');assert.equal(f.q('[data-scanner-device-color]').value,'gray');assert.equal(f.q('[data-scanner-device-multi]').checked,true);
  assert.equal(f.starts[0].deviceId,DEVICE,'The WIA identifier must reach the helper unchanged');
 }finally{f.close();}
});

test('a settings failure after an acquired page retains the verified page and precise partial warning',async()=>{
 for(const warning of['SOURCE_UNSUPPORTED','RESOLUTION_UNSUPPORTED','COLOR_UNSUPPORTED','SCAN_SETTINGS_UNSUPPORTED']){
  const f=fixture({warning});try{
   await f.controller.activate({settings:true});await f.controller.start();await settle();
   assert.equal(f.starts.length,1);assert.equal(f.images.length,1);assert.equal(f.acquired.length,1);assert.equal(f.acquired[0].files.length,1);
   assert.equal(f.acquired[0].details.warning,warning);assert.equal(f.client.connected(),true);
  }finally{f.close();}
 }
});

test('changing resolution after a rejected scan starts a new job only on the next manual action',async()=>{
 const f=fixture({failure:'RESOLUTION_UNSUPPORTED'});try{
  await f.controller.activate({settings:true});await f.controller.start();await settle();
  assert.equal(f.starts.length,1);assert.equal(f.starts[0].dpi,300);assert.equal(f.images.length,0);
  f.failure=null;f.choose('[data-scanner-device-dpi]','200');await settle();
  assert.equal(f.starts.length,1,'Editing settings must not acquire paper');
  await f.controller.start();await settle();
  assert.equal(f.starts.length,2);assert.notEqual(f.starts[0].id,f.starts[1].id);assert.equal(f.starts[1].dpi,200);
  assert.equal(f.starts[1].deviceId,f.starts[0].deviceId);assert.equal(f.starts[1].source,'feeder');assert.equal(f.starts[1].color,'color');
  assert.equal(f.images.length,1);assert(f.images[0].includes(f.starts[1].id));assert.equal(f.acquired.length,1);
 }finally{f.close();}
});

test('an older 1.2.0 helper failure explains compatibility without asserting that a scan driver is missing',async()=>{
 const f=fixture({version:'1.2.0',failure:'DRIVER_ERROR'});try{
  await f.controller.activate({settings:true});await f.controller.start();await settle();
  const notice=f.q('[data-scanner-device-status]');
  assert.equal(notice.dataset.tone,'error');assert.match(notice.textContent,/연결 도우미/);assert.match(notice.textContent,/업데이트|최신/);
  assert.doesNotMatch(notice.textContent,/제조사의 스캔 드라이버가 필요|드라이버가 없/);
  assert.equal(f.starts.length,1);assert.equal(f.images.length,0);assert.equal(f.client.connected(),true);assert.equal(f.q('[data-scanner-device-select]').value,DEVICE);
 }finally{f.close();}
});

test('1.1.0 and 1.2.0 retain their negotiated acquisition behavior',async()=>{
 for(const version of['1.1.0','1.2.0']){
  const f=fixture({version});try{
   await f.controller.activate({settings:true});assert.equal(f.starts.length,0);
   assert.equal(f.client.features().multiPage,version==='1.2.0');
   assert.equal(!!f.q('[data-scanner-device-multi]'),version==='1.2.0');
   await f.controller.start();await settle();
   assert.equal(f.starts.length,1);assert.equal(f.starts[0].multiPage,version==='1.2.0'?true:undefined);assert.equal(f.acquired.length,1);assert.equal(f.images.length,1);
  }finally{f.close();}
 }
});

test('unknown helper versions and malformed 1.3.0 batch capabilities fail before device discovery or scanning',async()=>{
 for(const settings of[{version:'1.4.0'},{healthPatch:{capabilities:'multi-page-adf'}},{healthPatch:{maxPages:11}},{healthPatch:{maxPages:0}}]){
  const f=fixture(settings);try{
   await assert.rejects(f.client.probe(),{code:'INVALID_RESPONSE'});
   assert.equal(f.calls.filter(call=>call.path==='/v1/devices').length,0);assert.equal(f.starts.length,0);assert.equal(f.images.length,0);
  }finally{f.close();}
 }
});
