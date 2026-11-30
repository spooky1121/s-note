'use strict';
// Controller-only synthetic tests: no native helper, account or network calls.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {JSDOM}=require('./encar/node_modules/jsdom');
const DEVICE=require('../assets/scanner-device.js');
const SOURCE=fs.readFileSync(require.resolve('../assets/scanner-device.js'),'utf8');
const settle=async()=>{for(let i=0;i<8;i++)await new Promise(resolve=>setTimeout(resolve,0));};
function fixture({devices=[{id:'wia-one',name:'합성 복합기',sources:['flatbed','feeder']}],selection=null,accept=true,platform='Win32',maxPages=10,publish=true,helperHost=false}={}){
 const dom=new JSDOM('<div id="helper-host"><button id="return-focus">장치 연결</button></div><div id="host"></div>',{url:'https://s-note.kr/',runScripts:'outside-only'}),w=dom.window;
 w.eval(SOURCE);
 const f={w,alive:true,connected:false,probes:0,connections:0,lists:0,scans:[],acquired:[],saved:[],hold:null,canAcquire:true,cancelled:0,probeError:null};
 const file=new w.File([new Uint8Array([255,216,255,217])],'synthetic.jpg',{type:'image/jpeg'});
 const client={probe:async()=>{f.probes++;if(f.probeError)throw f.probeError;},connect:async()=>{f.connections++;f.connected=true;},connected:()=>f.connected,devices:async()=>{f.lists++;return devices;},features:()=>({multiPage:true,maxPages:10}),loadSelection:async()=>selection,saveSelection:value=>{f.saved.push({...value});},exportConnection:()=>null,
  scan:async value=>{f.scans.push({...value});if(f.hold)await f.hold;return {files:[file],warning:null};},cancel:()=>{f.cancelled++;},forget:()=>{f.connected=false;}};
 const options={host:w.document.getElementById('host'),returnFocus:w.document.getElementById('return-focus'),embeddedSettings:true,inlinePreview:true,platform,client,scopeKey:'synthetic-scope',isCurrent:()=>f.alive,maxPages:()=>maxPages,canAcquire:()=>f.canAcquire,onSave:()=>true};
 if(helperHost)options.helperHost=w.document.getElementById('helper-host');
 if(publish)options.onAcquired=files=>{f.acquired.push(files);return accept;};
 f.controller=w.SnoteScannerDevice.createController(options);f.q=selector=>w.document.querySelector(selector);f.choose=(selector,value)=>{const control=f.q(selector);control.value=value;control.dispatchEvent(new w.Event('change'));};f.remount=()=>{f.controller.dispose();f.controller=w.SnoteScannerDevice.createController(options);};f.close=()=>{f.controller.dispose();w.close();};return f;
}
test('embedded controls mount passively without probing, connecting or pretending a device is available',()=>{
 const f=fixture();try{
  assert.equal(f.controller.element.hidden,false);assert(f.controller.element.hasAttribute('data-embedded-settings'));
  assert.equal(f.q('.snote-scanner-device-settings').hidden,false);
  for(const selector of['[data-scanner-device-select]','[data-scanner-device-source]']){assert.equal(f.q(selector).disabled,true);assert.equal(f.q(selector).value,'');assert.equal(f.q(selector).options.length,1);}
  assert.equal(f.q('[data-scanner-device-dpi]').value,'300');assert.equal(f.q('[data-scanner-device-dpi]').disabled,false);assert.equal(f.q('[data-scanner-device-color]').value,'color');
  assert.equal(f.q('[data-scanner-device-start]').hidden,true);assert.equal(f.q('[data-scanner-device-cancel]').hidden,true);assert.equal(f.q('.snote-scanner-device-connect').hidden,true);
  assert.equal(f.q('details.snote-scanner-device-guide').open,false);assert.equal(f.probes+f.connections+f.lists+f.scans.length,0);
 }finally{f.close();}
});
test('pre-connection DPI and color edits survive remembered settings and reach the real scan request',async()=>{
 const f=fixture({selection:{deviceId:'wia-one',source:'feeder',dpi:300,color:'color',multiPage:true,maxPages:10}});try{
  f.choose('[data-scanner-device-dpi]','200');f.choose('[data-scanner-device-color]','gray');await f.controller.start();
  assert.equal(f.probes,1);assert.equal(f.connections,1);assert.equal(f.lists,1);assert.equal(f.scans.length,1);
  assert.deepEqual(f.scans[0],{deviceId:'wia-one',source:'feeder',dpi:200,color:'gray',multiPage:true,maxPages:10});
  assert.equal(f.acquired.length,1);assert.equal(f.controller.pending(),false);assert.equal(f.controller.element.hidden,false);assert.equal(f.q('.snote-scanner-device-settings').hidden,false);
 }finally{f.close();}
});
test('a connected external start uses the visible configuration without another discovery or implicit scan',async()=>{
 const f=fixture();try{
  await f.controller.activate({settings:true});assert.equal(f.scans.length,0);
  f.choose('[data-scanner-device-source]','flatbed');f.choose('[data-scanner-device-dpi]','150');f.choose('[data-scanner-device-color]','bw');
  await f.controller.start();await f.controller.start();
  assert.equal(f.scans.length,2);assert.deepEqual(f.scans[0],{deviceId:'wia-one',source:'flatbed',dpi:150,color:'bw'});assert.equal(f.probes,1);assert.equal(f.lists,1);
  assert.equal(f.controller.element.hidden,false);assert.equal(f.q('[data-scanner-device-dpi]').value,'150');
 }finally{f.close();}
});
test('multiple devices require a user start after discovery and expose only the chosen device sources',async()=>{
 const f=fixture({devices:[{id:'flat',name:'합성 평판',sources:['flatbed']},{id:'adf',name:'합성 급지',sources:['feeder']}]});try{
  await f.controller.start();assert.equal(f.scans.length,0);assert.equal(f.q('[data-scanner-device-select]').options.length,2);
  f.choose('[data-scanner-device-select]','adf');assert.deepEqual([...f.q('[data-scanner-device-source]').options].map(option=>option.value),['feeder']);
  f.q('[data-scanner-device-multi]').checked=false;f.q('[data-scanner-device-multi]').dispatchEvent(new f.w.Event('change'));
  await f.controller.start();assert.equal(f.scans.length,1);assert.equal(f.scans[0].deviceId,'adf');assert.equal(f.scans[0].source,'feeder');assert.equal(f.scans[0].multiPage,false);
 }finally{f.close();}
});
test('pending pages cannot be discarded by another external start; cancellation keeps embedded settings available',async()=>{
 const f=fixture({publish:false});try{
  await f.controller.start();assert.equal(f.controller.pending(),true);assert.equal(f.q('[data-scanner-device-dpi]').disabled,true);
  await f.controller.start();assert.equal(f.scans.length,1);assert.equal(f.controller.pending(),true);
  f.controller.cancel();assert.equal(f.controller.pending(),false);assert.equal(f.controller.element.hidden,false);assert.equal(f.q('[data-scanner-device-dpi]').disabled,false);
  assert.equal(f.q('.snote-scanner-device-settings').hidden,false);
 }finally{f.close();}
});
test('busy, blocked and lost-context controllers cannot begin or publish a second acquisition',async()=>{
 const f=fixture();try{
  f.controller.setBlocked(true);await f.controller.start();assert.equal(f.probes,0);assert.equal(f.q('[data-scanner-device-dpi]').disabled,true);
  f.controller.setBlocked(false);let release;f.hold=new Promise(resolve=>{release=resolve;});const scan=f.controller.start();await settle();assert.equal(f.scans.length,1);
  await f.controller.start();assert.equal(f.scans.length,1);f.alive=false;release();await scan;assert.equal(f.acquired.length,0);assert.equal(f.controller.pending(),false);
 }finally{f.close();}
});
test('unsupported platforms preserve honest settings placeholders and never contact a native helper',async()=>{
 const f=fixture({platform:'MacIntel'});try{
  await f.controller.start();assert.equal(f.probes+f.connections+f.lists+f.scans.length,0);assert.equal(f.controller.element.hidden,false);
  assert.equal(f.q('.snote-scanner-device-settings').hidden,false);assert.equal(f.q('[data-scanner-device-select]').disabled,true);assert.equal(f.q('[data-scanner-device-dpi]').disabled,true);assert.match(f.q('[data-scanner-device-status]').textContent,/Windows/);
 }finally{f.close();}
});
test('embedded actions return keyboard focus to a visible device field or caller control',async()=>{
 const connected=fixture();try{await connected.controller.activate({settings:true});assert.equal(connected.w.document.activeElement,connected.q('[data-scanner-device-select]'));assert.equal(connected.w.document.activeElement.disabled,false);}finally{connected.close();}
 const failed=fixture();try{failed.probeError=Object.assign(Error('Synthetic connection failure'),{code:'NETWORK'});await failed.controller.activate({settings:true});assert.equal(failed.w.document.activeElement,failed.q('#return-focus'));assert.equal(failed.q('[data-scanner-device-connect]').closest('[hidden]')!==null,true);}finally{failed.close();}
 const unsupported=fixture({platform:'MacIntel'});try{await unsupported.controller.start();assert.equal(unsupported.w.document.activeElement,unsupported.q('#return-focus'));assert.equal(unsupported.q('[data-scanner-device-cancel]').hidden,true);}finally{unsupported.close();}
 const blockedTarget=fixture({platform:'MacIntel'});try{blockedTarget.q('#return-focus').disabled=true;await blockedTarget.controller.start();assert.equal(blockedTarget.w.document.activeElement,blockedTarget.controller.element);assert.equal(blockedTarget.controller.element.tabIndex,-1);assert.equal(blockedTarget.controller.element.hidden,false);}finally{blockedTarget.close();}
});
test('the existing helper installer stays beside the caller connection action without starting a native operation',async()=>{
 const f=fixture({helperHost:true});try{
  const link=f.q('[data-scanner-device-helper]'),connect=f.q('#return-focus');assert(link);assert.equal(connect.nextElementSibling,link);assert.equal(link.textContent,'연결 도우미');assert.equal(link.href,DEVICE.DOWNLOAD);assert.equal(link.target,'_blank');assert.equal(link.rel,'noopener noreferrer');assert.equal(link.getAttribute('aria-label'),'Windows 연결 도우미 설치');
  assert.equal(f.probes+f.connections+f.lists+f.scans.length,0,'Showing an installer link cannot activate a scanner');
  assert.equal(f.q('.snote-scanner-device-guide a').href,DEVICE.DRIVER,'The original Windows scan guide remains in the help details');
  await f.controller.activate({settings:true});assert.equal(f.scans.length,0);assert.equal(f.q('.snote-scanner-device-guide').hidden,true);assert.equal(link.isConnected,true);assert.equal(link.closest('[hidden]'),null,'Connecting a device cannot hide the header installer link');
  f.controller.cancel();assert.equal(link.isConnected,true);
 }finally{f.close();}
});
test('helper access remains available on unsupported platforms and controller disposal owns only its installer link',async()=>{
 const f=fixture({helperHost:true,platform:'MacIntel'});try{
  const first=f.q('[data-scanner-device-helper]');await f.controller.start();assert.equal(f.probes+f.connections+f.lists+f.scans.length,0);assert.equal(f.q('.snote-scanner-device-guide').hidden,true);assert.equal(first.closest('[hidden]'),null);
  f.remount();assert.equal(first.isConnected,false);assert.equal(f.w.document.querySelectorAll('[data-scanner-device-helper]').length,1);assert.equal(f.q('[data-scanner-device-helper]').href,DEVICE.DOWNLOAD);assert.equal(f.q('#return-focus').isConnected,true);
  f.controller.dispose();assert.equal(f.w.document.querySelectorAll('[data-scanner-device-helper]').length,0);assert.equal(f.q('#return-focus').isConnected,true,'Disposal must retain caller-owned header controls');
 }finally{f.close();}
});
