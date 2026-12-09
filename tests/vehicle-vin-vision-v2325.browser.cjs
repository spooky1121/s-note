'use strict';
// Real drawer, saved-photo demand loading, image conversion, access token and
// VIN action. Synthetic annotations pass through the real server parser before
// mocked HTTP replies; no operating account, original document or provider call.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('./encar/node_modules/playwright');
const {fixture,setBrowser,finish,TOKEN}=require('./encar/browser-smoke.cjs');
const OUT=process.env.VIN_VISION_ARTIFACTS||'/workspace/work/vehicle-vin-vision-v2325/browser';
const VIN='KMHXX00XXEU000001',OTHER='KNALK412BFA123456',A='encar-car-1',B='encar-car-2',results=[];
fs.mkdirSync(OUT,{recursive:true});
const later=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};};
const valid=(plate='12가3456',vin=VIN)=>({text:'자동차등록증\n자동차등록번호 '+plate+'\n차대번호 '+vin});
async function until(check,message){for(let i=0;i<200;i++){if(await check())return;await new Promise(r=>setTimeout(r,20));}throw Error('Timed out: '+message);}
async function setup(width,parseDocument){
 const f=await fixture(width,null,{lookupUnavailable:true}),p=f.page,state={calls:[],next:{annotation:valid()},hold:true};
 await f.context.route('**/api/ocr',async route=>{
  const request=route.request();assert.equal(request.method(),'POST');assert.equal(request.headers().authorization,'Bearer '+TOKEN);assert.match(request.headers()['content-type'],/^image\/(?:jpeg|png|webp)$/);assert(request.postDataBuffer().length>20,'Actual OCR image bytes must be uploaded');
  const spec=state.next,gate=later(),call={spec,gate,bytes:request.postDataBuffer().length};state.calls.push(call);
  if(state.hold)await gate.promise;
  const body=spec.body||{ok:spec.status?false:true,engine:'google-vision',fields:parseDocument(spec.annotation||{})};
  try{await route.fulfill({status:spec.status||200,contentType:spec.contentType||'application/json',body:JSON.stringify(body)});}catch(error){if(!/closed|cancell|abort|disposed/i.test(String(error)))throw error;}
 });
 await p.evaluate(async()=>{
  const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=750;const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,1200,750);ctx.fillStyle='black';ctx.font='32px sans-serif';ctx.fillText('SYNTHETIC REGISTRATION / VIN KMHXX00XXEU000001',30,100);window.__v325Blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  window.__v325Downloads=0;window.__v325HoldMedia=false;window.__v325Releases=[];
  snoteEnsureVehicleMedia=async record=>{__v325Downloads++;if(__v325HoldMedia)await new Promise(resolve=>__v325Releases.push(resolve));return{...record,blob:__v325Blob};};
  for(const car of cars)mediaByCar[car.id]=[{id:'v325-registration-'+car.id,carId:car.id,ownerId:car.ownerId,group:'registration',filePath:'synthetic/'+car.id+'/registration.png'}];
  renderDocTab();updateVehicleVINAction();
 });
 f.vin=state;f.done=async()=>{state.calls.forEach(c=>c.gate.resolve());await finish(f);};return f;
}
async function idle(p){await p.waitForFunction(()=>!vinAutofillTask&&!vinOcrRunning&&document.getElementById('detail-vin-analysis').hidden);}
async function start(f,spec={annotation:valid()}){f.vin.next=spec;const before=f.vin.calls.length;await f.page.locator('#detail-vin-autofill').click();await until(()=>f.vin.calls.length===before+1,'actual OCR upload');return f.vin.calls.at(-1);}
async function empty(p){await p.locator('#detail-vin').fill('');assert.equal(await p.locator('#detail-vin-autofill').isDisabled(),false);}
async function toast(p,pattern){await p.waitForFunction(source=>new RegExp(source).test(document.getElementById('toast').textContent),pattern.source);}
async function success(width,parseDocument){
 const f=await setup(width,parseDocument),p=f.page;try{
  const button=p.locator('#detail-vin-autofill'),analysis=p.locator('#detail-vin-analysis');await button.scrollIntoViewIfNeeded();await p.evaluate(()=>window.__v325HoldMedia=true);
  const before=await p.evaluate(()=>({tab:document.querySelector('#design-vehicle-tabs [aria-selected="true"]').id,scroll:document.querySelector('#vehicle-overlay .vehicle-body').scrollTop,writes:__encarFixtureWrites.length}));
  await button.click();await p.waitForFunction(()=>__v325Releases.length===1);assert.equal(await analysis.isVisible(),true);assert.equal(await button.isDisabled(),true);assert.equal(f.vin.calls.length,0,'Analysis starts before the lazy image download');assert.equal(await analysis.getAttribute('role'),'status');assert.equal(await analysis.locator('.vehicle-vin-analysis-dots>span').count(),5);assert.match(await analysis.textContent(),/^분석중\.{5}$/);
  await p.evaluate(()=>{void autofillVehicleVIN();});assert.equal(await p.evaluate(()=>__v325Downloads),1,'Double start never downloads or bills twice');
  const geometry=await p.evaluate(()=>{const status=document.getElementById('detail-vin-analysis'),button=document.getElementById('detail-vin-autofill'),sr=status.getBoundingClientRect(),br=button.getBoundingClientRect();return{beside:sr.left>=br.right-1,fits:document.documentElement.scrollWidth<=innerWidth&&sr.right<=innerWidth,animation:getComputedStyle(status.querySelector('.vehicle-vin-analysis-dots>span')).animationName};});assert(geometry.beside&&geometry.fits,JSON.stringify(geometry));assert.equal(geometry.animation,'vehicle-vin-analysis-dot');
  await p.screenshot({path:path.join(OUT,'analysis-'+width+'.png')});
  if(width===320){await p.emulateMedia({reducedMotion:'reduce'});assert.equal(await analysis.locator('.vehicle-vin-analysis-dots>span').first().evaluate(el=>getComputedStyle(el).animationName),'none');await p.emulateMedia({reducedMotion:'no-preference'});}
  await p.evaluate(()=>{__v325HoldMedia=false;__v325Releases.shift()();});await until(()=>f.vin.calls.length===1,'OCR request after photo download');f.vin.calls[0].gate.resolve();await idle(p);assert.equal(await p.locator('#detail-vin').inputValue(),VIN);assert.equal(await button.isDisabled(),true);assert.equal(await p.evaluate(()=>__encarFixtureWrites.length),before.writes,'Autofill must not save an unconfirmed vehicle draft');
  const after=await p.evaluate(()=>({tab:document.querySelector('#design-vehicle-tabs [aria-selected="true"]').id,scroll:document.querySelector('#vehicle-overlay .vehicle-body').scrollTop}));assert.equal(after.tab,before.tab);assert.equal(after.scroll,before.scroll,'Background analysis must not jump or change tabs');
  await p.evaluate(()=>{void autofillVehicleVIN();});assert.equal(f.vin.calls.length,1,'An existing VIN prevents provider requests');await empty(p);
  await p.locator('#design-vehicle-tab-documents').click();const colors=await p.locator('#design-vehicle-tab-documents').evaluate(el=>({text:getComputedStyle(el).color,line:getComputedStyle(el,'::after').backgroundColor}));assert.deepEqual(colors,{text:'rgb(0, 150, 254)',line:'rgb(0, 150, 254)'});await p.locator('#design-vehicle-tab-basic').click();
  results.push({kind:'success/lazy-download/busy/doubleclick/draft/filled/clear/tab-scroll/brand-color/reduced-motion',width,passed:true});await f.done();console.log('PASS Vision VIN success '+width);
 }catch(error){await p.screenshot({path:path.join(OUT,'failure-'+width+'.png')}).catch(()=>{});f.vin.calls.forEach(c=>c.gate.resolve());await f.context.close().catch(()=>{});throw error;}
}
async function safety(parseDocument){
 const f=await setup(1440,parseDocument),p=f.page;try{
  const button=p.locator('#detail-vin-autofill');await button.scrollIntoViewIfNeeded();
  let call=await start(f);await p.locator('#detail-vin').fill('MANUAL00000000001');await idle(p);call.gate.resolve();await p.waitForTimeout(200);assert.equal(await p.locator('#detail-vin').inputValue(),'MANUAL00000000001');assert.equal(await button.isDisabled(),true);await empty(p);
  for(const [spec,message]of [[{annotation:valid('99나9999')},/차량번호가 현재 차량과 다릅니다/],[{annotation:{text:'자동차등록증\n자동차등록번호 12가3456'}},/차대번호를 정확히 인식하지 못했습니다/],[{status:502,body:{error:'SYNTHETIC_PROVIDER_ERROR'}},/등록증 분석에 실패했습니다/],[{body:{ok:true,engine:'unverified',fields:{vin:VIN}}},/Google Vision 분석 결과를 확인하지 못했습니다/]]){call=await start(f,spec);call.gate.resolve();await idle(p);await toast(p,message);assert.equal(await p.locator('#detail-vin').inputValue(),'');assert.equal(await button.isDisabled(),false);}
  // A downloaded but obsolete image resolves after another vehicle starts its
  // own request. The old task must neither fill nor release the new busy state.
  await p.evaluate(()=>{__v325HoldMedia=true;});await button.click();await p.waitForFunction(()=>__v325Releases.length===1);await p.evaluate(()=>{openVehicle('encar-car-2');__v325HoldMedia=false;});call=await start(f,{annotation:valid('34나5678',OTHER)});await p.evaluate(()=>__v325Releases.shift()());await p.waitForTimeout(200);assert.equal(await p.locator('#detail-vin-analysis').isVisible(),true);assert.equal(await button.isDisabled(),true);assert.equal(await p.locator('#detail-vin').inputValue(),'');call.gate.resolve();await idle(p);assert.equal(await p.locator('#detail-vin').inputValue(),OTHER);
  // Closing or changing a vehicle cancels a pending HTTP response without any
  // chance of applying the result to the new selection.
  await p.evaluate(()=>{closeVehicle({discard:true});openVehicle('encar-car-1');});call=await start(f);await p.evaluate(()=>{closeVehicle({discard:true});openVehicle('encar-car-2');});call.gate.resolve();await idle(p);assert.equal(await p.locator('#detail-vin').inputValue(),'');assert.equal(await p.evaluate(()=>activeCarId),B);
  await p.evaluate(()=>openVehicle('encar-car-1'));call=await start(f);await p.evaluate(()=>{mediaByCar[activeCarId]=[];updateVehicleVINAction();});await idle(p);call.gate.resolve();assert.equal(await p.locator('#detail-vin').inputValue(),'');assert.equal(await button.getAttribute('aria-disabled'),'true');await button.click({force:true});await toast(p,/자동차 등록증을 먼저 등록하세요/);
  await p.evaluate(()=>{const car=cars.find(c=>c.id===activeCarId);mediaByCar[car.id]=[{id:'role-test',carId:car.id,ownerId:car.ownerId,group:'registration',filePath:'synthetic/role.png'}];updateVehicleVINAction();});call=await start(f);await p.evaluate(()=>{currentUser.role='accountant';updateVehicleVINAction();});await idle(p);call.gate.resolve();assert.equal(await button.isVisible(),false);assert.equal(await p.locator('#detail-vin').inputValue(),'');await p.evaluate(()=>{currentUser.role='dealer';updateVehicleVINAction();});assert.equal(await button.isVisible(),true);
  assert.equal(await p.evaluate(()=>__encarFixtureWrites.length),0);results.push({kind:'manual-input/mismatch/no-VIN/provider-error/engine-check/old-new-race/close/different-car/registration-revoke/role-revoke',passed:true});await f.done();console.log('PASS Vision VIN safety races');
 }catch(error){await p.screenshot({path:path.join(OUT,'failure-safety.png')}).catch(()=>{});f.vin.calls.forEach(c=>c.gate.resolve());await f.context.close().catch(()=>{});throw error;}
}
(async()=>{const {parseDocument}=await import(pathToFileURL(path.resolve(__dirname,'../functions/api/ocr.js')).href),browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});setBrowser(browser);try{for(const width of[1440,390,320])await success(width,parseDocument);await safety(parseDocument);fs.writeFileSync(path.join(OUT,'receipt.json'),JSON.stringify({passed:true,syntheticOnly:true,actualServerParser:true,actualClientImageConversion:true,providerCalls:0,productionReads:0,productionWrites:0,results},null,2)+'\n');}finally{await browser.close();}})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
