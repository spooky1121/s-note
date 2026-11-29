'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('./encar/node_modules/jsdom');
const tick=async()=>{for(let i=0;i<8;i++)await new Promise(done=>setImmediate(done));};
function fixture({accept=true,legacy=false}={}){
 const dom=new JSDOM('<main id="host"></main>',{url:'https://s-note.kr/',runScripts:'outside-only'}),w=dom.window,f={w,dom,acquired:[],previews:[],saved:[],settings:[],limit:3,allowed:true,cancelled:0};
 w.URL.createObjectURL=()=>{throw Error('Inline acquisition must not allocate another preview URL');};w.URL.revokeObjectURL=()=>{};w.eval(fs.readFileSync(require.resolve('../assets/scanner-device.js'),'utf8'));
 f.files=Array.from({length:legacy?1:3},(_,i)=>new w.File([new Uint8Array([255,216,255,217])],'가상'+i+'.jpg',{type:'image/jpeg'}));
 const client={probe:async()=>{},connect:async()=>{},connected:()=>true,features:()=>({multiPage:!legacy,maxPages:10}),devices:async()=>[{id:'wia',name:'가상 스캐너',sources:['feeder']}],scan:async settings=>{f.settings.push(settings);return legacy?f.files[0]:{files:f.files,warning:'PAPER_JAM'};},cancel(){f.cancelled++;},forget(){},exportConnection:()=>null};
 f.controller=w.SnoteScannerDevice.createController({host:w.document.getElementById('host'),isCurrent:()=>true,scopeKey:'fixture',credentialScope:'company/user',client,platform:'Win32',inlinePreview:true,maxPages:()=>f.limit,canAcquire:()=>f.allowed,onAcquired:(files,details)=>{f.acquired.push({files,details});return accept;},onPreview:(file,details)=>f.previews.push({file,details}),onSave:file=>f.saved.push(file),onSavePages:files=>f.saved.push(files)});
 f.q=s=>w.document.querySelector(s);f.close=()=>{f.controller.dispose();w.close();};return f;
}
test('optional native handoff transfers every verified page without calling durable save and hides old preview controls',async()=>{
 const f=fixture();try{await f.controller.activate();assert.equal(f.acquired.length,1);assert.deepEqual(f.acquired[0].files,f.files);assert.equal(f.acquired[0].details.warning,'PAPER_JAM');assert.equal(f.settings[0].maxPages,3);assert.equal(f.saved.length,0);assert.equal(f.controller.pending(),false);assert.equal(f.q('[data-scanner-device-panel]').hidden,true);assert.equal(f.q('[data-scanner-device-save]').closest('[hidden]')!==null,true);assert(f.previews.every(p=>p.file===null));}finally{f.close();}
});
test('a rejected parent handoff retains the complete pending batch and can cancel it explicitly',async()=>{
 const f=fixture({accept:false});try{await f.controller.activate();assert.equal(f.acquired.length,1);assert.equal(f.saved.length,0);assert.equal(f.controller.pending(),true);assert.deepEqual(f.controller.pages(),f.files);f.controller.cancel();assert.equal(f.controller.pending(),false);assert.equal(f.controller.pages().length,0);}finally{f.close();}
});
test('capacity or parent guard prevents acquisition while helper1.1 still supports one-page handoff',async()=>{
 const f=fixture();try{f.limit=0;await f.controller.activate();assert.equal(f.settings.length,0);assert.equal(f.acquired.length,0);f.limit=3;f.allowed=false;f.q('[data-scanner-device-start]').click();await tick();assert.equal(f.settings.length,0);}finally{f.close();}
 const old=fixture({legacy:true});try{await old.controller.activate();assert.equal(old.acquired.length,1);assert.equal(old.acquired[0].files.length,1);assert.equal(old.acquired[0].files[0],old.files[0]);assert.equal(old.settings[0].multiPage,undefined);assert.equal(old.saved.length,0);}finally{old.close();}
});
