'use strict';
// Generated replies and tiny JPEG containers only. No hardware or cloud calls.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {createHash,webcrypto}=require('node:crypto'),{JSDOM}=require('./encar/node_modules/jsdom'),M=require('../assets/scanner-device.js');
const NOW=Date.parse('2026-11-29T00:00:00Z'),ID='22222222-2222-4222-8222-222222222222',TOKEN='a'.repeat(64),SETTINGS={deviceId:'wia-fixture',source:'feeder',dpi:300,color:'color',multiPage:true,maxPages:10};
const JPEG=Uint8Array.from([255,216,255,217]),hash=bytes=>createHash('sha256').update(bytes).digest('hex'),response=(v,status=200)=>Response.json(v,{status});
const deferred=()=>{let resolve;const promise=new Promise(done=>resolve=done);return{promise,resolve};},settle=async()=>{for(let i=0;i<8;i++)await new Promise(done=>setTimeout(done,0));};
function clientFixture({legacy=false,count=3,warning=null}={}){
 const f={calls:[],current:true,now:NOW,starts:0,stopped:false,hold:null,hook:null,warning,pages:Array.from({length:count},(_,index)=>({index,size:JPEG.length,mimeType:'image/jpeg',width:100,height:200,sha256:hash(JPEG)}))};
 f.fetch=async(url,init)=>{const u=new URL(url),body=init.body?JSON.parse(init.body):null;assert.equal(u.origin,M.BASE);assert.equal(init.credentials,'omit');assert.equal(init.redirect,'error');assert.equal(init.targetAddressSpace,'loopback');assert(!Object.keys(init.headers).some(k=>/authorization|cookie|apikey/i.test(k)));f.calls.push({path:u.pathname,init,body});
  if(f.hook){const handled=await f.hook(u.pathname,init,body);if(handled)return handled;}
  if(u.pathname==='/v1/health')return response({ok:true,product:'snote-scanner-connector',platform:'windows',protocol:2,version:legacy?'1.1.0':'1.2.0',...(legacy?{}:{capabilities:['multi-page-adf'],maxPages:10})});
  if(u.pathname==='/v1/pair')return response({ok:true,token:TOKEN,expiresAt:new Date(f.now+3600000).toISOString()});
  assert.equal(init.headers['X-Snote-Scanner-Token'],TOKEN);
  if(u.pathname==='/v1/scans'){f.starts++;return response({ok:true,id:ID,state:'running'},202);}
  if(init.method==='DELETE')return response({ok:true,id:ID,state:'cancelled'});
  if(u.pathname.endsWith('/stop')){assert.equal(init.method,'POST');assert.deepEqual(body,{});f.stopped=true;f.hold?.resolve();return response({ok:true,id:ID,state:'running'});}
  if(u.pathname.endsWith('/image')){const match=u.pathname.match(/\/pages\/(\d)\/image$/),index=Number(match?.[1]||0),p=f.pages[index];return new Response(JPEG,{headers:{'Content-Type':'image/jpeg','Content-Length':String(JPEG.length),'X-Snote-Scan-Id':ID,...(match?{'X-Snote-Scan-Page':String(index),'X-Snote-Scan-Sha256':p.sha256}:{})}});}
  if(f.hold&&!f.stopped){f.polled?.resolve();await f.hold.promise;}
  return response({ok:true,id:ID,state:'complete',pages:f.pages,warning:f.stopped?'CANCELLED':f.warning});
 };
 f.client=M.createClient({fetch:f.fetch,crypto:webcrypto,isCurrent:()=>f.current,clock:()=>f.now,randomId:()=>ID,decodeImage:async()=>({width:100,height:200}),sleep:async()=>{f.now+=650;}});return f;
}
async function pair(f){await f.client.probe();await f.client.pair('123456');return f;}
test('multi-page is negotiated explicitly and old helpers retain single-page support',async()=>{
 const old=await pair(clientFixture({legacy:true}));assert.equal(old.client.features().multiPage,false);await assert.rejects(old.client.scan(SETTINGS),{code:'UPDATE_REQUIRED'});assert.equal(old.starts,0);const one=await old.client.scan({...SETTINGS,multiPage:false});assert(one instanceof File);assert(!old.calls.find(c=>c.path==='/v1/scans').body.multiPage);
 const fresh=await pair(clientFixture());assert.equal(fresh.client.features().multiPage,true);assert.equal(fresh.client.features().maxPages,10);assert(Object.isFrozen(fresh.client.features()));
});
test('one ADF acquisition verifies every page and returns all originals in order without automatic saves',async()=>{
 const f=await pair(clientFixture()),one=f.client.scan(SETTINGS),same=f.client.scan(SETTINGS);assert.strictEqual(one,same);const result=await one;assert.equal(result.files.length,3);assert.equal(result.warning,null);assert.equal(f.starts,1);assert.deepEqual(f.calls.find(c=>c.path==='/v1/scans').body,{id:ID,...SETTINGS});
 for(const[index,file]of result.files.entries()){assert(file instanceof File);assert.equal(file.type,'image/jpeg');assert.equal(hash(new Uint8Array(await file.arrayBuffer())),hash(JPEG));assert(file.name.endsWith('-'+String(index+1).padStart(2,'0')+'.jpg'));}await settle();assert.equal(f.calls.filter(c=>c.init.method==='DELETE').length,1);
});
test('a paper jam preserves acquired pages and a fixed warning without starting another scan',async()=>{
 const f=await pair(clientFixture({count:2,warning:'PAPER_JAM'})),r=await f.client.scan(SETTINGS);assert.equal(r.files.length,2);assert.equal(r.warning,'PAPER_JAM');assert.equal(f.starts,1);
});
test('a first-page jam or unavailable batch adapter gives a fixed actionable failure without dropping the connection',async()=>{
 for(const code of ['PAPER_JAM','BATCH_UNSUPPORTED']){const f=await pair(clientFixture());f.hook=async p=>p==='/v1/scans/'+ID?response({ok:true,id:ID,state:'failed',code}):null;await assert.rejects(f.client.scan(SETTINGS),{code});assert.equal(f.client.connected(),true);assert.equal(f.starts,1);assert.match(M.message({code}),code==='PAPER_JAM'?/용지 걸림/:/한 장씩/);}
});
test('batch input requires a negotiated feeder and a bounded page limit',async()=>{
 const f=await pair(clientFixture());for(const patch of[{source:'flatbed'},{maxPages:11},{maxPages:0},{multiPage:'true'}])await assert.rejects(f.client.scan({...SETTINGS,...patch}),{code:'INVALID_REQUEST'});assert.equal(f.starts,0);
});
test('bad page descriptors and total size fail before any image download',async()=>{
 for(const mutate of[f=>{f.pages[1].index=0;},f=>{f.pages[0].sha256='invalid';},f=>{f.pages[0].width=1000000;},f=>{f.pages=Array.from({length:7},(_,index)=>({...f.pages[0],index,size:5*1024*1024}));},f=>{f.warning='untrusted raw driver message';}]){const f=await pair(clientFixture());mutate(f);await assert.rejects(f.client.scan(SETTINGS),{code:'INVALID_RESPONSE'});assert.equal(f.calls.filter(c=>c.path.endsWith('/image')).length,0);}
});
test('page digest, identity and decoded dimensions must match before a batch can be published',async()=>{
 for(const kind of ['hash','identity','page','dimensions']){const f=await pair(clientFixture());f.hook=async p=>p.endsWith('/pages/1/image')?new Response(JPEG,{headers:{'Content-Type':'image/jpeg','X-Snote-Scan-Id':kind==='identity'?'other':ID,'X-Snote-Scan-Page':kind==='page'?'2':'1','X-Snote-Scan-Sha256':kind==='hash'?'f'.repeat(64):hash(JPEG)}}):null;if(kind==='dimensions')f.pages[1].height=201;await assert.rejects(f.client.scan(SETTINGS),{code:'INVALID_RESPONSE'});}
});
test('stop acquisition preserves a partial set while close/cancel remains a discard operation',async()=>{
 const f=await pair(clientFixture({count:2}));f.hold=deferred();f.polled=deferred();const task=f.client.scan(SETTINGS);await f.polled.promise;assert.equal(await f.client.stop(),true);const r=await task;assert.equal(r.files.length,2);assert.equal(r.warning,'CANCELLED');assert.equal(f.calls.filter(c=>c.path.endsWith('/stop')).length,1);assert.equal(await f.client.stop(),false);
});
test('closing or changing context during a page download suppresses the entire late result',async()=>{
 for(const change of ['close','context']){const f=await pair(clientFixture()),hold=deferred(),began=deferred();f.hook=async p=>{if(p.endsWith('/pages/1/image')){began.resolve();await hold.promise;}return null;};const task=f.client.scan(SETTINGS);await began.promise;if(change==='close')f.client.cancel();else f.current=false;hold.resolve();await assert.rejects(task,{code:change==='close'?'CANCELLED':'CONTEXT_CHANGED'});await settle();assert(f.calls.some(c=>c.init.method==='DELETE'));}
});

function controllerFixture({legacy=false,inlinePreview=true,warning=null}={}){
 const dom=new JSDOM('<div id="host"></div>',{url:'https://s-note.kr/',runScripts:'outside-only'}),w=dom.window,f={dom,w,alive:true,scans:[],previews:[],saves:[],singleSaves:[],created:[],revoked:[],accept:true,canSave:true,hold:null,stops:0,warning};
 w.URL.createObjectURL=blob=>{const url='blob:fixture-'+f.created.length;f.created.push({url,blob});return url;};w.URL.revokeObjectURL=url=>f.revoked.push(url);w.eval(fs.readFileSync(require.resolve('../assets/scanner-device.js'),'utf8'));f.files=Array.from({length:3},(_,i)=>new w.File([JPEG],'synthetic-'+(i+1)+'.jpg',{type:'image/jpeg'}));
 const client={probe:async()=>{},connect:async()=>{},connected:()=>true,features:()=>({multiPage:!legacy,maxPages:10}),devices:async()=>[{id:'wia',name:'합성 ADF',sources:['feeder']}],scan:async settings=>{f.scans.push(settings);if(f.hold)await f.hold.promise;return legacy?f.files[0]:{files:f.files,warning:f.warning};},stop:async()=>{f.stops++;f.warning='CANCELLED';f.hold?.resolve();return true;},cancel(){},forget(){},exportConnection:()=>null};
 const opts={host:w.document.getElementById('host'),scopeKey:'verified',credentialScope:'company/user',platform:'Win32',client,isCurrent:()=>f.alive,inlinePreview,onPreview:(file,details)=>f.previews.push({file,details}),canSave:()=>f.canSave,onSave:file=>{f.singleSaves.push(file);return f.accept;},onSavePages:files=>{f.saves.push(files);return f.accept;}};
 f.controller=w.SnoteScannerDevice.createController(opts);f.q=s=>w.document.querySelector(s);f.close=()=>{f.controller.dispose();dom.window.close();};return f;
}
test('a proven ADF helper exposes multiple pages with explicit save-all and page navigation',async()=>{
 const f=controllerFixture();try{await f.controller.activate({settings:true});assert.equal(f.q('[data-scanner-device-multi]').checked,true);f.q('[data-scanner-device-start]').click();await settle();assert.equal(f.scans.length,1);assert.equal(f.scans[0].multiPage,true);assert.equal(f.saves.length,0);assert.equal(f.previews[0].file,f.files[0]);assert.deepEqual(f.previews[0].details.pages,f.files);assert.equal(f.created.length,0);assert.equal(f.q('[data-scanner-device-page-count]').textContent,'1 / 3');f.q('[data-scanner-device-page-next]').click();assert.equal(f.previews.at(-1).file,f.files[1]);assert.equal(f.previews.at(-1).details.index,1);f.q('[data-scanner-device-save]').click();await settle();assert.equal(f.saves.length,1);assert.deepEqual(f.saves[0],f.files);assert.equal(f.singleSaves.length,0);assert.equal(f.controller.pending(),false);assert.equal(f.previews.at(-1).file,null);assert.equal(f.previews.at(-1).details.pages.length,0);}finally{f.close();}
});
test('a blocked or rejected save keeps every page and cancellation clears the whole batch',async()=>{
 const f=controllerFixture();try{await f.controller.activate();f.canSave=false;f.q('[data-scanner-device-save]').click();await settle();assert.equal(f.saves.length,0);f.canSave=true;f.accept=false;f.q('[data-scanner-device-save]').click();await settle();assert(f.controller.pending());assert.deepEqual(f.saves[0],f.files);f.controller.cancel();assert(!f.controller.pending());assert.equal(f.previews.at(-1).file,null);assert.equal(f.created.length,0);}finally{f.close();}
});
test('standalone batch navigation revokes replaced previews and leaves no owned URLs on close',async()=>{
 const f=controllerFixture({inlinePreview:false});try{await f.controller.activate();f.q('[data-scanner-device-page-next]').click();f.q('[data-scanner-device-page-next]').click();assert.equal(f.created.length,3);assert.equal(f.revoked.length,2);f.controller.cancel();assert.equal(f.revoked.length,3);}finally{f.close();}
});
test('partial acquisition warnings remain visible and stop keeps acquired pages for explicit saving',async()=>{
 const f=controllerFixture({warning:'PAPER_JAM'});try{await f.controller.activate();assert(f.q('[data-scanner-device-status]').textContent.includes('원고 걸림'));f.controller.cancel();await f.controller.activate({settings:true});f.hold=deferred();f.q('[data-scanner-device-start]').click();await settle();assert.equal(f.q('[data-scanner-device-stop]').hidden,false);f.q('[data-scanner-device-stop]').click();await settle();assert.equal(f.stops,1);assert(f.controller.pending());assert(f.q('[data-scanner-device-status]').textContent.includes('중지'));assert.equal(f.saves.length,0);}finally{f.close();}
});
test('legacy feeder remains usable with one page and an honest multi-page update notice',async()=>{
 const f=controllerFixture({legacy:true});try{await f.controller.activate({settings:true});assert.equal(f.q('[data-scanner-device-multi]'),null);assert(f.q('.snote-scanner-device-batch-note').textContent.includes('업데이트'));f.q('[data-scanner-device-start]').click();await settle();assert(f.controller.pending());f.q('[data-scanner-device-save]').click();await settle();assert.equal(f.singleSaves[0],f.files[0]);assert.equal(f.saves.length,0);}finally{f.close();}
});
