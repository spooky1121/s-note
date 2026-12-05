'use strict';
// Generated in-memory Files; actual scanner UI and upload queue. No hardware or DB.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('./encar/node_modules/jsdom');
const tick=async()=>{for(let i=0;i<12;i++)await new Promise(done=>setImmediate(done));};
const hold=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
const unknown={documentType:'unclassified',label:'미분류',rotation:0,orientation:'portrait',needsReview:false,plate:null,plateNeedsReview:false,plateStatus:'not-applicable'};
const registration={documentType:'registration',label:'자동차 등록증',rotation:90,orientation:'landscape',needsReview:false,plate:'12가3456',plateNeedsReview:false,plateStatus:'ready'};
function fixture(){
 const dom=new JSDOM('<main id="host"></main>',{url:'https://s-note.kr/',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,f={dom,w,live:true,created:[],revoked:[],analysis:[],saves:[],confirms:[],alerts:[],answer:true,linkage:{status:'not-applicable'},analysisMeta:unknown,analysisHook:null,saveHook:null,deviceOptions:null};
 w.URL.createObjectURL=blob=>{const url='blob:generated-'+f.created.length;f.created.push({url,blob});return url;};w.URL.revokeObjectURL=url=>f.revoked.push(url);
 f.file=(name='가상.jpg',size=4)=>new w.File([new Uint8Array(size)],name,{type:'image/jpeg'});
 f.context={ready:true,key:'verified-key',deviceKey:'verified-login',companyId:w.crypto.randomUUID(),userId:w.crypto.randomUUID()};
 f.bridge={context:()=>f.context,current:c=>f.live&&c===f.context,list:async()=>({ok:true,items:[],nextCursor:null}),read:async()=>f.file()};
 f.result=(id,file)=>({ok:true,requestId:id,source:{sha256:'a'.repeat(64),width:100,height:200,mimeType:file.type},analysis:f.analysisMeta,proof:'fake.proof',expiresAt:new Date(Date.now()+30*60000).toISOString()});
 f.ack=({id,file,result})=>({ok:true,item:{id:w.crypto.randomUUID(),revision:1,filename:file.name,mimeType:file.type,size:file.size,createdAt:'2026-11-29T00:00:00Z',updatedAt:'2026-11-29T00:00:00Z'},duplicate:false,analysis:result?{...result.analysis,filename:result.analysis.plateStatus!=='ready'?null:result.analysis.documentType==='registration'?'스캔-20261129자동차등록증12가3456.jpg':('성능기록부 '+(result.analysis.documentType==='performance-1'?'1':'2')+'장'+result.analysis.plate+'(스캔2026-11-29).jpg')}:undefined,linkage:f.linkage});
 w.SnoteScannerDraft={analyze:async(c,value,current)=>{f.analysis.push({...value,current});if(f.analysisHook)return f.analysisHook(value,current);return f.result(value.id,value.file);},save:async(c,value,current)=>{f.saves.push({...value,current});if(f.saveHook)return f.saveHook(value,current);return f.ack(value);}};
 w.snoteAlert=async text=>{f.alerts.push(text);return true;};
 w.SnoteScannerDevice={createController:options=>{f.deviceOptions=options;return{activate:async()=>{},setBlocked(){},cancel(){},dispose(){},busy:()=>false,pending:()=>false};}};
 w.eval(fs.readFileSync(require.resolve('../assets/scanner-analysis.js'),'utf8'));w.eval(fs.readFileSync(require.resolve('../assets/scanner.js'),'utf8'));
 f.mount=async()=>{assert(w.SnoteScanner.mount(w.document.getElementById('host'),{bridge:f.bridge,confirm:async text=>{f.confirms.push(text);return f.answer;}}));await tick();};
 f.q=s=>w.document.querySelector(s);f.qa=s=>[...w.document.querySelectorAll(s)];
 f.add=async files=>{const input=f.q('#snote-scanner-files');Object.defineProperty(input,'files',{configurable:true,value:files});input.dispatchEvent(new w.Event('change'));await tick();};
 f.save=async()=>{f.q('#snote-scanner-save-selected').click();await tick();};
 f.close=()=>{w.SnoteScanner.reset();w.close();};return f;
}
function performanceResult(f,value,type,plate='123가4567'){
 const result=f.result(value.id,value.file);result.analysis={...registration,documentType:type,label:type==='performance-1'?'자동차 성능지 1장':'자동차 성능지 2장',rotation:0,orientation:'portrait',plate};
 result.source.sha256=(type==='performance-1'?'a':'b').repeat(64);result.proof=(type==='performance-1'?'first':'second')+'.proof';return result;
}
test('consecutive pages forward captured proof and keep page-two plate visible through save',async()=>{
 const f=fixture();try{
  f.analysisHook=async value=>performanceResult(f,value,value.file.name==='one.jpg'?'performance-1':'performance-2');await f.mount();await f.add([f.file('one.jpg'),f.file('two.jpg')]);
  assert.equal(f.analysis.length,2);assert.equal(f.analysis[0].previousProof,undefined);assert.equal(f.analysis[1].previousProof,'first.proof');assert.equal(f.analysis[1].previousSourceSha256,'a'.repeat(64));
  const second=f.q('[data-scanner-session-id="draft:'+f.analysis[1].id+'"]');assert.match(second.textContent,/자동차 성능지 2장/);assert.match(second.textContent,/123가4567/);
  await f.save();assert.equal(f.saves.length,2);assert.equal(f.saves[1].result.analysis.documentType,'performance-2');assert.equal(f.saves[1].result.analysis.plate,'123가4567');
  assert.match(f.q('[data-scanner-record-id="'+f.q('[data-scanner-session-id]:not([data-scanner-session-id^="draft:"])').dataset.scannerSessionId+'"]')?.textContent||f.q('#snote-scanner').textContent,/성능기록부 [12]장123가4567/);
 }finally{f.close();}
});
test('saved first page can pair only with the next capture in the current workspace',async()=>{
 const f=fixture();try{
  f.analysisHook=async value=>performanceResult(f,value,value.file.name==='one.jpg'?'performance-1':'performance-2');await f.mount();await f.add([f.file('one.jpg')]);await f.save();assert.equal(f.saves.length,1);
  await f.add([f.file('two.jpg')]);assert.equal(f.analysis[1].previousProof,'first.proof');await f.save();assert.equal(f.saves[1].result.analysis.plate,'123가4567');
 }finally{f.close();}
});
test('intervening unrelated capture prevents pairing to an older first page',async()=>{
 const f=fixture();try{
  f.analysisHook=async value=>value.file.name==='other.jpg'?f.result(value.id,value.file):performanceResult(f,value,value.file.name==='one.jpg'?'performance-1':'performance-2');await f.mount();await f.add([f.file('one.jpg'),f.file('other.jpg'),f.file('two.jpg')]);assert.equal(f.analysis.length,3);assert.equal(f.analysis[2].previousProof,undefined);
 }finally{f.close();}
});
test('a page-two explicit different plate remains visible and is saved unchanged',async()=>{
 const f=fixture();try{
  f.analysisHook=async value=>performanceResult(f,value,value.file.name==='one.jpg'?'performance-1':'performance-2',value.file.name==='one.jpg'?'123가4567':'234나5678');await f.mount();await f.add([f.file('one.jpg'),f.file('two.jpg')]);assert.equal(f.analysis[1].previousProof,'first.proof');assert.match(f.q('[data-scanner-session-id="draft:'+f.analysis[1].id+'"]') .textContent,/234나5678/);await f.save();assert.equal(f.saves[1].result.analysis.plate,'234나5678');
 }finally{f.close();}
});
test('removing captured first page invalidates its paired second page before save',async()=>{
 const f=fixture();try{
  f.analysisHook=async value=>performanceResult(f,value,value.file.name==='one.jpg'?'performance-1':'performance-2');await f.mount();await f.add([f.file('one.jpg'),f.file('two.jpg')]);
  f.q('[data-scanner-draft-discard="'+f.analysis[0].id+'"]').click();await tick();const second=f.q('[data-scanner-session-id="draft:'+f.analysis[1].id+'"]');assert.equal(second.dataset.scannerAnalysisState,'error');assert.doesNotMatch(second.textContent,/123가4567/);await f.save();assert.equal(f.saves.length,1);assert.equal(f.saves[0].result,null,'Invalidated pairing cannot save a stale signed plate');
 }finally{f.close();}
});
test('workspace reset removes saved capture anchors before a new import',async()=>{
 const f=fixture();try{
  f.analysisHook=async value=>performanceResult(f,value,value.file.name==='one.jpg'?'performance-1':'performance-2');await f.mount();await f.add([f.file('one.jpg')]);await f.save();f.w.SnoteScanner.reset();await f.mount();await f.add([f.file('two.jpg')]);assert.equal(f.analysis[1].previousProof,undefined);
 }finally{f.close();}
});
test('imported Files are analyzed before storage and checked subset saves only after exact confirmation',async()=>{
 const f=fixture();try{await f.mount();const files=[f.file('첫째.jpg'),f.file('둘째.jpg')];await f.add(files);assert.equal(f.analysis.length,2);assert.equal(f.saves.length,0);const checks=f.qa('[data-scanner-draft-check]');assert.equal(checks.length,2);assert(checks.every(c=>c.checked));checks[1].checked=false;checks[1].dispatchEvent(new f.w.Event('change'));assert.equal(f.q('[data-scanner-selected-count]').textContent,'1장 선택');f.answer=false;await f.save();assert.equal(f.confirms.at(-1),'선택된 이미지 저장 하시겠습니까?');assert.equal(f.saves.length,0);assert.equal(f.qa('[data-scanner-draft-check]').length,2);f.answer=true;await f.save();assert.equal(f.saves.length,1);assert.equal(f.saves[0].file,files[0]);assert.equal(f.qa('[data-scanner-draft-check]').length,1);assert.equal(f.q('[data-scanner-draft-check]').checked,false);const saved=f.q('[data-scanner-session-id]:not([data-scanner-session-id^="draft:"])');assert(saved);assert.equal(saved.querySelector('input'),null);assert.match(saved.textContent,/저장됨/);assert.equal(f.q('#snote-scanner-save-selected').disabled,true);assert.equal(f.analysis.length,2,'Saving does not trigger a second OCR');}finally{f.close();}
});
test('analysis failure permits original fallback save with manual warning and no linked-success alert',async()=>{
 const f=fixture();try{f.analysisHook=async()=>{throw{code:'OCR_UPSTREAM'};};f.linkage={status:'error'};await f.mount();const file=f.file();await f.add([file]);assert.equal(f.q('[data-scanner-session-id^="draft:"]').dataset.scannerAnalysisState,'error');assert.equal(f.q('#snote-scanner-save-selected').disabled,false);await f.save();assert.equal(f.saves[0].result,null);assert.equal(f.saves[0].file,file);assert.equal(f.alerts.length,0);assert.match(f.q('#snote-scanner-status').textContent,/직접 확인/);assert.equal(f.q('[data-scanner-linkage-status]').dataset.scannerLinkageStatus,'error');}finally{f.close();}
});
test('automatic analysis blocks selected-save until settled and stale results are ignored after discard',async()=>{
 const f=fixture(),gate=hold();try{f.analysisHook=(v,current)=>gate.promise.then(()=>f.result(v.id,v.file));await f.mount();await f.add([f.file()]);assert.equal(f.q('#snote-scanner-save-selected').disabled,true);assert.equal(f.saves.length,0);f.answer=false;assert.equal(await f.w.SnoteScanner.beforeLeave(),false);assert.equal(f.confirms.at(-1),'저장이 완료 되지 않았습니다.');assert.equal(f.qa('[data-scanner-draft-check]').length,1);f.answer=true;assert.equal(await f.w.SnoteScanner.beforeLeave(),true);assert.equal(f.qa('[data-scanner-draft-check]').length,0);gate.resolve();await tick();assert.equal(f.qa('[data-scanner-draft-check]').length,0);assert.equal(f.saves.length,0);}finally{gate.resolve();f.close();}
});
for(const code of['SETUP_REQUIRED','NETWORK'])test('a failed '+code+' selected save retains File and retries the same request ID after confirmation',async()=>{
 const f=fixture();try{let failed=true;f.saveHook=async value=>{if(failed){failed=false;throw{code,uncertain:code==='NETWORK'};}return f.ack(value);};await f.mount();const file=f.file();await f.add([file]);await f.save();assert.equal(f.saves.length,1);assert.equal(f.qa('[data-scanner-draft-check]').length,1);assert.match(f.q('#snote-scanner-status').textContent,/남아/);await f.save();assert.equal(f.saves.length,2);assert.equal(f.saves[0].file,file);assert.equal(f.saves[1].file,file);assert.equal(f.saves[0].id,f.saves[1].id);assert.equal(f.confirms.filter(v=>v==='선택된 이미지 저장 하시겠습니까?').length,2);assert.equal(f.qa('[data-scanner-draft-check]').length,0);}finally{f.close();}
});
test('native acquisition appends drafts with no durable save and applies remaining-page capacity',async()=>{
 const f=fixture();try{await f.mount();f.q('#snote-scanner-device-scan').click();await tick();assert.equal(f.deviceOptions.maxPages(),10,'An empty collection keeps the full native ten-page batch and its own30MB limit');await f.add([f.file('먼저.jpg')]);assert.equal(f.deviceOptions.maxPages(),5,'Remaining 30MB allows five additional worst-case5MB pages');const files=[f.file('스캔1.jpg'),f.file('스캔2.jpg')];assert.equal(f.deviceOptions.onAcquired(files,{warning:'PAPER_JAM'}),true);await tick();assert.equal(f.qa('[data-scanner-draft-check]').length,3);assert.equal(f.analysis.length,3);assert.equal(f.saves.length,0);assert.match(f.q('#snote-scanner-status').textContent,/일부 원고/);}finally{f.close();}
});
test('draft count and aggregate bounds reject the whole added group before analysis',async()=>{
 const f=fixture();try{await f.mount();await f.add(Array.from({length:11},(_,i)=>f.file(i+'.jpg')));assert.equal(f.qa('[data-scanner-draft-check]').length,0);assert.equal(f.analysis.length,0);await f.add(Array.from({length:7},(_,i)=>f.file(i+'.jpg',5*1024*1024)));assert.equal(f.qa('[data-scanner-draft-check]').length,0);assert.equal(f.analysis.length,0);assert.equal(f.saves.length,0);}finally{f.close();}
});
test('auth teardown revokes URLs and delayed analysis never recreates private drafts',async()=>{
 const f=fixture(),gate=hold();try{f.analysisHook=async v=>{await gate.promise;return f.result(v.id,v.file);};await f.mount();await f.add([f.file()]);f.live=false;f.w.dispatchEvent(new f.w.Event('snote:auth-reset'));assert.equal(f.q('#snote-scanner'),null);gate.resolve();await tick();assert.equal(f.q('#snote-scanner'),null);assert.equal(f.created.length,f.revoked.length);assert.equal(f.saves.length,0);}finally{gate.resolve();f.close();}
});
test('linked registration uses canonical metadata and exact success popup; existing does not claim new linking',async()=>{
 for(const status of['linked','existing','unmatched']){const f=fixture();try{f.analysisMeta=registration;f.linkage={status,group:'registration'};await f.mount();await f.add([f.file('원본.jpg')]);assert.equal(f.q('[data-scanner-plate]').textContent,'12가3456');await f.save();assert.equal(f.q('[data-scanner-linkage-status]').dataset.scannerLinkageStatus,status);assert.match(f.q('.snote-scanner-filename').textContent,/^스캔-20261129자동차등록증12가3456\.jpg$/);assert.equal(f.alerts.length,status==='linked'?1:0);if(status==='linked')assert.equal(f.alerts[0],'연계 차량에 자동차 등록증 자동 등록하였습니다.');assert.equal(f.saves[0].file.name,'원본.jpg');}finally{f.close();}}
});
test('expired proof retains the original and offers explicit reanalysis before the next save',async()=>{
 const f=fixture();try{let expired=true;f.saveHook=async value=>{if(expired){expired=false;throw{code:'DRAFT_EXPIRED',uncertain:false};}return f.ack(value);};await f.mount();const file=f.file();await f.add([file]);await f.save();assert.equal(f.qa('[data-scanner-draft-check]').length,1);assert.equal(f.q('[data-scanner-analysis]').disabled,false);assert.match(f.q('[data-scanner-analysis-status]').textContent,/유효 시간/);f.q('[data-scanner-analysis]').click();await tick();assert.equal(f.analysis.length,2);assert.equal(f.analysis.at(-1).result,null);assert.equal(f.analysis.at(-1).file,file);await f.save();assert.equal(f.saves.length,2);assert.equal(f.saves[1].file,file);assert.equal(f.qa('[data-scanner-draft-check]').length,0);}finally{f.close();}
});
