'use strict';
// Parent/child preview ownership with generated Files. No hardware or network.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('./encar/node_modules/jsdom');
const tick=async()=>{for(let i=0;i<6;i++)await new Promise(done=>setImmediate(done));};
test('pending page selection publishes once and a replacement batch never uses a previous filename',async()=>{
 const dom=new JSDOM('<main id="host"></main>',{url:'https://s-note.kr/',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,created=[],revoked=[];let callbacks,index=0,pages=[],selections=0;
 w.URL.createObjectURL=blob=>{const url='blob:fixture-'+created.length;created.push({url,blob});return url;};w.URL.revokeObjectURL=url=>revoked.push(url);
 const page=name=>new w.File([new Uint8Array([255,216,255,217])],name,{type:'image/jpeg'});
 const child={activate:async()=>{},setBlocked(){},busy:()=>false,pending:()=>!!pages.length,dispose(){},cancel(){pages=[];callbacks?.onPreview(null,{pages:[],index:0});},selectPage(next){selections++;index=next;callbacks.onPreview(pages[index],{pages:pages.slice(),index});}};
 w.SnoteScannerDevice={createController:options=>{callbacks=options;return child;}};
 w.eval(fs.readFileSync(require.resolve('../assets/scanner.js'),'utf8'));
 const context={ready:true,key:'verified-view',deviceKey:'verified-login'},bridge={context:()=>context,current:value=>value===context,list:async()=>({ok:true,items:[],nextCursor:null})};
 try{
  assert(w.SnoteScanner.mount(w.document.getElementById('host'),{bridge}));await tick();w.document.getElementById('snote-scanner-device-scan').click();await tick();assert(callbacks);
  pages=[page('first-1.jpg'),page('first-2.jpg')];callbacks.onPreview(pages[0],{pages,index:0});callbacks.onState({busy:false,pending:true});const first=w.document.querySelector('[data-scanner-session-id="draft:1"]');assert(first);const before=created.length;first.click();assert.equal(selections,1);assert.equal(created.length,before+1,'One child callback owns one replacement URL, with no parent fallback copy');assert.equal(created.at(-1).blob,pages[1]);assert(w.document.querySelector('.snote-scanner-preview-meta').textContent.startsWith('first-2.jpg'));
  pages=[page('second-1.jpg'),page('second-2.jpg')];callbacks.onPreview(pages[0],{pages,index:0});const second=w.document.querySelector('[data-scanner-session-id="draft:1"]');assert.strictEqual(second,first,'Replacement batches reuse their pending tile nodes');const again=created.length;second.click();assert.equal(selections,2);assert.equal(created.length,again+1);assert.equal(created.at(-1).blob,pages[1]);assert(w.document.querySelector('.snote-scanner-preview-meta').textContent.startsWith('second-2.jpg'));
  // Compatibility path: an older controller may not expose the page selector.
  delete child.selectPage;pages=[page('third-1.jpg'),page('third-2.jpg')];callbacks.onPreview(pages[0],{pages,index:0});w.document.querySelector('[data-scanner-session-id="draft:1"]').click();assert.equal(created.at(-1).blob,pages[1]);assert(w.document.querySelector('.snote-scanner-preview-meta').textContent.startsWith('third-2.jpg'));
  w.SnoteScanner.reset();assert.equal(created.length,revoked.length,'All owned preview URLs are released on teardown');
 }finally{w.SnoteScanner.reset();w.close();}
});
