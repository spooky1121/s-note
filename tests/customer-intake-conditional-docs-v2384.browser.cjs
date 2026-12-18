'use strict';
// Actual public intake HTML/JS/CSS; all API replies and uploads are synthetic and intercepted.
// NODE_PATH=/workspace/s-note/tests/encar/node_modules CHROMIUM_PATH=/usr/bin/chromium node tests/customer-intake-conditional-docs-v2384.browser.cjs
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require('playwright');
const ROOT=path.resolve(__dirname,'..'),ORIGIN='https://conditional-docs.example';
const OUT=process.env.INTAKE_CONDITIONAL_DOCS_ARTIFACTS||path.join(require('node:os').tmpdir(),'snote-intake-conditional-docs-v2384');
const results=[],sourceFiles=['customer.html','assets/customer-intake.js','assets/customer-intake.css'];
const sourceSha256=()=>Object.fromEntries(sourceFiles.map(name=>[name,crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT,name))).digest('hex')]));
const initialHashes=sourceSha256();
fs.mkdirSync(OUT,{recursive:true});
let browser;
async function fixture({width=390,javaScriptEnabled=true,failIntakeScript=false,retrySubmitOnce=false}={}){
 const context=await browser.newContext({viewport:{width,height:900},javaScriptEnabled}),page=await context.newPage(),requests=[],external=[],errors=[];
 page.setDefaultTimeout(12000);
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==ORIGIN){external.push(url.href);return route.abort();}
  if(url.pathname==='/api/customer-intake'){
   const body=route.request().postDataJSON();requests.push(body);
   if(retrySubmitOnce&&body.action==='submit'&&requests.filter(request=>request.action==='submit').length===1)return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({ok:false,code:'TEMPORARY_RESPONSE',error:'합성 응답 중단'})});
   const reply=body.action==='info'?{ok:true,status:'pending',flowVersion:'wizard-v1',rrnEnabled:true,companyName:'합성 상사',phoneMasked:'010-****-5678',expiresAt:'2099-01-01T00:00:00Z',car:{model:'합성 차량',plate:'12가3456',year:2024,km:10000,color:'흰색',sellWon:10000000}}:
    body.action==='send-code'?{ok:true,challengeId:'synthetic-challenge',expiresAt:'2099-01-01T00:00:00Z',retryAfter:1}:
    body.action==='verify'?{ok:true,session:'b'.repeat(64),phone:'01012345678'}:
    body.action==='submit'?{ok:true,submittedAt:'2026-12-18T00:00:00Z'}:null;
   assert(reply,'Unexpected public API action '+body.action);
   return route.fulfill({contentType:'application/json',body:JSON.stringify(reply)});
  }
  if(failIntakeScript&&url.pathname==='/assets/customer-intake.js')return route.abort();
  const file=path.resolve(ROOT,'.'+url.pathname);
  assert(file.startsWith(ROOT+path.sep)&&fs.existsSync(file),'Unexpected fixture file '+url.pathname);
  return route.fulfill({contentType:file.endsWith('.html')?'text/html':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.woff2')?'font/woff2':file.endsWith('.svg')?'image/svg+xml':'application/octet-stream',body:fs.readFileSync(file)});
 });
 if(javaScriptEnabled)await page.addInitScript(()=>{
  // Exercise the actual message component and acknowledge its synthetic notifications.
  window.addEventListener('snote:message-open',()=>document.querySelector('#snote-message-dialog [data-message-accept]')?.click());
  const decode=HTMLImageElement.prototype.decode;
  window.__pendingPhotoDecodes=[];window.__holdPhotoDecode=false;
  HTMLImageElement.prototype.decode=function(){
   if(!window.__holdPhotoDecode)return decode.call(this);
   const image=this;
   return new Promise((resolve,reject)=>window.__pendingPhotoDecodes.push(()=>decode.call(image).then(resolve,reject)));
  };
 });
 await page.goto(ORIGIN+'/customer.html#'+'a'.repeat(64),{waitUntil:'networkidle'});
 return {context,page,requests,external,errors};
}
async function hiddenDisabled(page,slot){
 const row=page.locator('[data-photo-slot="'+slot+'"]');
 assert.equal(await row.getAttribute('hidden'),'');
 assert.equal(await row.locator('input').isDisabled(),true,slot+' input must be disabled while ineligible');
 assert.equal(await row.locator('button').isDisabled(),true,slot+' delete must be disabled while ineligible');
}
async function cleanFixture(fixture){
 assert.deepEqual(fixture.errors,[]);assert.deepEqual(fixture.external,[]);
 assert.deepEqual(await fixture.page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
 await fixture.context.close();
}
async function enter(fixture){
 const {page}=fixture;
 await page.locator('#stage-car').waitFor({state:'visible'});
 assert.equal(await page.locator('#joint-ownership').isChecked(),false);
 await page.locator('#vehicle-confirmed').check();await page.locator('#vehicle-next').click();
 for(const slot of ['joint','family','business'])await hiddenDisabled(page,slot);
 assert.equal(await page.locator('#photo-owner').isVisible(),true);
 assert.equal(await page.locator('#photo-owner').isDisabled(),false);
 await page.locator('#customer-name').fill('합성 고객');await page.locator('#rrn-front').fill('000101');await page.locator('#rrn-back').fill('3000000');
 await page.locator('#address-base').fill('서울시 합성로 1');await page.locator('#address-detail').fill('101호');
 await page.locator('#customer-phone').fill('01012345678');await page.locator('#request-code').click();
 await page.locator('#verification-code').waitFor({state:'visible'});
 await page.waitForFunction(()=>!document.getElementById('verification-code').disabled);
 await page.locator('#verification-code').fill('123456');
 await page.waitForFunction(()=>!document.getElementById('verify-button').disabled);
 await page.locator('#verify-button').click();await page.locator('#verified-note').waitFor({state:'visible'});
}
async function upload(page,slot,{pending=false}={}){
 const png=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=640;canvas.height=420;const brush=canvas.getContext('2d');brush.fillStyle='navy';brush.fillRect(0,0,640,420);return canvas.toDataURL('image/png').split(',')[1];});
 if(pending)await page.evaluate(()=>{window.__holdPhotoDecode=true;});
 await page.locator('#photo-'+slot).setInputFiles({name:'synthetic-'+slot+'.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
 if(pending)await page.waitForFunction(()=>window.__pendingPhotoDecodes.length===1);
 else await page.locator('[data-photo-slot="'+slot+'"] img').waitFor({state:'visible'});
}
async function releaseDecode(page){
 await page.evaluate(async()=>{window.__holdPhotoDecode=false;await Promise.all(window.__pendingPhotoDecodes.splice(0).map(release=>release()));});
 // Flush the continuation after the deliberately delayed image conversion.
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
}
async function assertEmpty(page,slot){
 const row=page.locator('[data-photo-slot="'+slot+'"]');
 assert.equal(await row.locator('img').getAttribute('src'),null,slot+' stale conversion must not restore the photo');
 assert.equal(await row.locator('img').isVisible(),false);
 assert.equal(await row.locator('input').inputValue(),'');
 assert.equal(await row.locator('.photo-state').textContent(),'첨부하지 않음');
}
async function draw(page){
 const canvas=page.locator('#signature-canvas');await canvas.scrollIntoViewIfNeeded();const box=await canvas.boundingBox();assert(box);
 await page.mouse.move(box.x+box.width*.15,box.y+box.height*.2);await page.mouse.down();await page.mouse.move(box.x+box.width*.5,box.y+box.height*.8,{steps:8});await page.mouse.move(box.x+box.width*.85,box.y+box.height*.3,{steps:8});await page.mouse.up();
 assert.equal(await page.locator('#signature-clear').isDisabled(),false);
}
async function review(page){
 await page.locator('#wizard-next').click();await page.locator('[data-wizard-step="consent"]').waitFor({state:'visible'});
 await page.locator('#receipt-privacy-consent').check();
}
async function finish(fixture,{jointOwnership=false,slots=[],children='none',business='cash',notice}={}){
 const {page,requests}=fixture;
 if(await page.locator('[data-wizard-step="consent"]').isHidden())await review(page);
 await draw(page);await page.locator('#submit-customer').click();await page.locator('#stage-success').waitFor({state:'visible'});
 const submissions=requests.filter(request=>request.action==='submit');assert.equal(submissions.length,1);const body=submissions[0];
 assert.equal(body.jointOwnership,jointOwnership,'Modern public submission always carries the explicit boolean');
 assert.deepEqual(Object.keys(body.photos||{}).sort(),[...slots].sort(),'Only the selected, currently eligible photo slots reach the API');
 assert.equal(body.photoNotice,notice);
 assert.deepEqual(body.customer.receiptDetails,{children,business,privacyConsent:true,insuranceConfirmed:true,delegationConfirmed:true,cashConfirmed:business==='cash',consentVersion:'receipt-v1'});
 assert.equal(body.signature.version,1);assert(body.signature.strokes[0].length>=2);
 assert.equal(Object.hasOwn(body.customer,'jointOwnership'),false,'The existing receipt/customer schema remains stable');
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await cleanFixture(fixture);
 return body;
}
async function fallbackChecks(){
 for(const options of [{javaScriptEnabled:false},{failIntakeScript:true}]){
  const fixturePage=await fixture(options),{page,requests}=fixturePage;
  for(const slot of ['joint','family','business'])await hiddenDisabled(page,slot);
  assert.equal(await page.locator('#joint-ownership').isChecked(),false);assert.equal(requests.length,0);
  assert.deepEqual(fixturePage.external,[]);await fixturePage.context.close();
 }
 results.push({name:'HTML and failed-JS conditional controls hidden and disabled',passed:true});
}
async function deselectionAndRaces(){
 const f=await fixture(),{page}=f;await enter(f);
 await page.locator('#joint-ownership').check();await upload(page,'joint');
 assert.equal(await page.locator('#joint-permission').isChecked(),false,'Selecting a co-owner photo never grants permission');
 await page.locator('input[name="receipt-children"][value="two"]').check();await upload(page,'family');
 await page.locator('input[name="receipt-business"][value="invoice"]').check();await upload(page,'business');
 await review(page);await draw(page);
 assert.equal(await page.locator('#joint-permission').isChecked(),true,'The explicit existing check-all control includes applicable permission');
 assert.match(await page.locator('#id-attachments').textContent(),/주민등록등본 또는 가족관계증명서/);
 assert.match(await page.locator('#id-consent-box').textContent(),/다자녀/);
 assert.match(await page.locator('#input-summary').textContent(),/공동명의/);
 await page.locator('#wizard-prev').click();await page.locator('#joint-ownership').uncheck();
 await hiddenDisabled(page,'joint');await assertEmpty(page,'joint');
 assert.equal(await page.locator('#joint-permission').isChecked(),false);
 assert.equal(await page.locator('#id-consent').isChecked(),false);
 assert.equal(await page.locator('#contract-reviewed').isChecked(),false);
 assert.equal(await page.locator('#signature-clear').isDisabled(),true,'Changed attachment eligibility invalidates the previous signature');
 await page.locator('input[name="receipt-children"][value="none"]').check();await hiddenDisabled(page,'family');await assertEmpty(page,'family');
 await page.locator('input[name="receipt-business"][value="cash"]').check();await hiddenDisabled(page,'business');await assertEmpty(page,'business');
 for(const slot of ['joint','family','business']){
  if(slot==='joint')await page.locator('#joint-ownership').check();
  if(slot==='family')await page.locator('input[name="receipt-children"][value="three"]').check();
  if(slot==='business')await page.locator('input[name="receipt-business"][value="invoice"]').check();
  await upload(page,slot,{pending:true});
  assert.equal(await page.locator('#wizard-next').isDisabled(),true,'Pending conversions block the next step');
  if(slot==='joint')await page.locator('#joint-ownership').uncheck();
  if(slot==='family')await page.locator('input[name="receipt-children"][value="none"]').check();
  if(slot==='business')await page.locator('input[name="receipt-business"][value="cash"]').check();
  await hiddenDisabled(page,slot);assert.equal(await page.locator('#wizard-next').isDisabled(),false);
  // Reactivating before conversion resolves must still require a fresh selection.
  if(slot==='joint')await page.locator('#joint-ownership').check();
  if(slot==='family')await page.locator('input[name="receipt-children"][value="two"]').check();
  if(slot==='business')await page.locator('input[name="receipt-business"][value="invoice"]').check();
  await releaseDecode(page);await assertEmpty(page,slot);
  if(slot==='joint')await page.locator('#joint-ownership').uncheck();
  if(slot==='family')await page.locator('input[name="receipt-children"][value="none"]').check();
  if(slot==='business')await page.locator('input[name="receipt-business"][value="cash"]').check();
 }
 assert.equal(await page.locator('#id-consent-box').isHidden(),true);
 await finish(f);results.push({name:'selection removal clears attachments, consent and signatures; delayed conversions cannot revive them',passed:true});
}
async function finalWireCases(){
 const cases=[
  {name:'default no optional photos',width:320},
  {name:'joint checkbox alone remains optional',jointOwnership:true},
  {name:'two children without optional family photo',children:'two'},
  {name:'three children without optional family photo',children:'three'},
  {name:'owner ID remains optional and visible',slots:['owner'],notice:'id-photo-v1'},
  {name:'family photo for two children',width:320,children:'two',slots:['family'],notice:'sales-docs-v3'},
  {name:'family photo for three children',children:'three',slots:['family'],notice:'sales-docs-v3'},
  {name:'business document conditional invoice',business:'invoice',slots:['business'],notice:'sales-docs-v2'},
  {name:'joint photo permission notice',jointOwnership:true,slots:['joint'],notice:'id-photo-v1:joint-permission'},
  {name:'all eligible attachments',jointOwnership:true,children:'three',business:'invoice',slots:['owner','joint','business','family'],notice:'sales-docs-v3:joint-permission'}
 ];
 for(const item of cases){
  const f=await fixture({width:item.width}),{page}=f;await enter(f);
  if(item.jointOwnership)await page.locator('#joint-ownership').check();
  if(item.children)await page.locator('input[name="receipt-children"][value="'+item.children+'"]').check();
  if(item.business)await page.locator('input[name="receipt-business"][value="'+item.business+'"]').check();
  for(const slot of item.slots||[])await upload(page,slot);
  if(item.name==='all eligible attachments')await page.screenshot({path:path.join(OUT,'conditional-documents-390.png'),fullPage:true});
  await finish(f,item);results.push({name:item.name,passed:true});console.log('PASS '+item.name);
 }
}
async function uncertainRetry(){
 const f=await fixture({retrySubmitOnce:true}),{page,requests}=f;await enter(f);
 await page.locator('#joint-ownership').check();await page.locator('input[name="receipt-children"][value="two"]').check();
 for(const slot of ['joint','family'])await upload(page,slot);
 await review(page);await draw(page);await page.locator('#submit-customer').click();
 await page.waitForFunction(()=>document.getElementById('submit-customer').textContent==='접수 결과 다시 확인');
 assert.equal(await page.locator('#joint-ownership').isDisabled(),true);
 assert.equal(await page.locator('#photo-family').isDisabled(),true);
 assert.equal(await page.locator('#wizard-prev').isDisabled(),true);
 await page.locator('#submit-customer').click();await page.locator('#stage-success').waitFor({state:'visible'});
 const submissions=requests.filter(request=>request.action==='submit');assert.equal(submissions.length,2);
 assert.deepEqual(submissions[1],submissions[0],'An uncertain submission retries the exact ownership/photo/signature snapshot');
 assert.equal(submissions[1].jointOwnership,true);assert.equal(submissions[1].photoNotice,'sales-docs-v3:joint-permission');
 assert.deepEqual(Object.keys(submissions[1].photos).sort(),['family','joint']);
 await cleanFixture(f);results.push({name:'uncertain retry preserves the same joint ownership, photos and signature',passed:true});
}
(async()=>{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
 let succeeded=false;
 try{await fallbackChecks();await deselectionAndRaces();await finalWireCases();await uncertainRetry();assert.equal(results.length,13);assert.deepEqual(sourceSha256(),initialHashes,'Reported test evidence belongs to the same source files throughout the run');succeeded=true;}
 finally{await browser.close();fs.writeFileSync(path.join(OUT,'results.json'),JSON.stringify({ok:succeeded,syntheticOnly:true,productionRequests:0,sourceSha256:initialHashes,results},null,2)+'\n');}
 console.log('PASS public conditional documents: '+results.length+' scenarios; evidence '+OUT);
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
