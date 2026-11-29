'use strict';
// Current parent owns local drafts after native handoff. Generated Files only.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('./encar/node_modules/jsdom');
const tick=async()=>{for(let i=0;i<8;i++)await new Promise(done=>setImmediate(done));};
test('successive native batches keep unique drafts and selecting a page allocates one current-file preview',async()=>{
 const dom=new JSDOM('<main id="host"></main>',{url:'https://s-note.kr/',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,created=[],revoked=[];let callbacks;
 w.URL.createObjectURL=blob=>{const url='blob:fixture-'+created.length;created.push({url,blob});return url;};w.URL.revokeObjectURL=url=>revoked.push(url);
 const page=name=>new w.File([new Uint8Array([255,216,255,217])],name,{type:'image/jpeg'}),meta={documentType:'unclassified',label:'미분류',rotation:0,orientation:'portrait',needsReview:false,plate:null,plateNeedsReview:false,plateStatus:'not-applicable'};
 w.SnoteScannerDevice={createController:options=>{callbacks=options;return{activate:async()=>{},setBlocked(){},busy:()=>false,pending:()=>false,dispose(){},cancel(){},selectPage(){throw Error('Local previews must be owned by the parent after handoff');}};}};
 w.SnoteScannerDraft={analyze:async(c,v)=>({analysis:meta}),save:async()=>{throw Error('No automatic durable save');}};
 w.eval(fs.readFileSync(require.resolve('../assets/scanner.js'),'utf8'));const context={ready:true,key:'verified-view',deviceKey:'verified-login'},bridge={context:()=>context,current:value=>value===context,list:async()=>({ok:true,items:[],nextCursor:null})};
 try{
  assert(w.SnoteScanner.mount(w.document.getElementById('host'),{bridge}));await tick();w.document.getElementById('snote-scanner-device-scan').click();await tick();assert(callbacks);
  const first=[page('first-1.jpg'),page('first-2.jpg')];assert.equal(callbacks.onAcquired(first,{}),true);await tick();const ids=[...w.document.querySelectorAll('[data-scanner-session-id]')].map(t=>t.dataset.scannerSessionId);assert.equal(ids.length,2);const before=created.length;w.document.querySelector('[data-scanner-session-id="'+ids[1]+'"] [data-scanner-draft-preview]').click();assert.equal(created.length,before+1);assert.equal(created.at(-1).blob,first[1]);assert(w.document.querySelector('.snote-scanner-preview-meta').textContent.startsWith('first-2.jpg'));
  const second=[page('second-1.jpg'),page('second-2.jpg')];assert.equal(callbacks.onAcquired(second,{}),true);await tick();const tiles=[...w.document.querySelectorAll('[data-scanner-session-id]')];assert.equal(tiles.length,4);assert.equal(new Set(tiles.map(t=>t.dataset.scannerSessionId)).size,4);const again=created.length;tiles[3].querySelector('[data-scanner-draft-preview]').click();assert.equal(created.length,again+1);assert.equal(created.at(-1).blob,second[1]);assert(w.document.querySelector('.snote-scanner-preview-meta').textContent.startsWith('second-2.jpg'));
  w.SnoteScanner.reset();assert.equal(created.length,revoked.length,'All owned preview URLs are released on teardown');
 }finally{w.SnoteScanner.reset();w.close();}
});
