'use strict';
// Actual index + synthetic registration image + intercepted OCR responses only.
// No original registration, Google OCR, production API, or database writes.
// Run after npm ci --prefix tests/encar.
// CHROMIUM_PATH=/usr/bin/chromium node tests/registration-ocr.browser.cjs
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('./encar/node_modules/playwright');
const {backend,boot,dashboardReady,constants,deferred,started}=require('./normal-login.browser.cjs');
const {attach,checkCrops}=require('./registration-synthetic.cjs');
const {pathToFileURL}=require('node:url');
const ROOT=path.resolve(__dirname,'..');
const executablePath=process.env.CHROMIUM_PATH||(fs.existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined);
const CASES=[
 ['그랜저 ⑤ 형식 IG','그랜저'],
 ['그랜저⑤형 식 IG','그랜저'],
 ['쏘나타 ⑤ 형식 LF','쏘나타'],
 ['K5⑤형식 DL3','K5'],
 ['BMW X5 ⑤ 형식 G05','BMW X5'],
 ['SM5 ⑤ 형식 L43','SM5'],
 ['아이오닉5 ⑤ 형식 NE','아이오닉5'],
 ['모델 2025 ⑤ 형식 AB','모델 2025'],
 ['그랜저 (5) 형식 IG','그랜저'],
 ['BMW X5 [5] 형식 G05','BMW X5'],
 ['K5','K5'],['BMW X5','BMW X5'],['SM5','SM5'],
 ['아이오닉5','아이오닉5'],['아이오닉 5','아이오닉 5'],
 ['모델 2025','모델 2025'],['BMW X5 (2025)','BMW X5 (2025)'],
 // A bare ASCII 5 has lost its provenance and must not be trimmed by suffix alone.
 ['그랜저 5','그랜저 5']
];
(async()=>{
 const {parseDocument}=await import(pathToFileURL(path.join(ROOT,'functions/api/ocr.js')).href);
 const browser=await chromium.launch({executablePath,headless:true,args:['--host-resolver-rules=MAP * ~NOTFOUND']});
 const state=backend(),calls=[],inFlight=deferred();
 let model='',gate=null,annotation=null,firstCrop,manualCrop;
 try{
  // Use the current login flow with the shared in-memory backend. Its catch-all
  // route serves the repository assets and rejects unexpected connections.
  const fixture=await boot(browser,state,'registration-ocr',{width:1280}),page=fixture.page;
  await page.route(constants.ORIGIN+'/api/ocr',async route=>{
   const req=route.request(),auth=req.headers().authorization;
   assert.equal(req.method(),'POST');
   assert.match(auth,/^Bearer /);
   assert.ok(state.valid(auth.slice(7)));
   assert.match(req.headers()['content-type'],/^image\//);
   assert.equal(req.headers()['x-snote-tax-evidence'],'1');
   if(!calls.length)firstCrop=req.postDataBuffer().toString('base64');
   const value=model,held=gate,synthetic=annotation;
   calls.push(value);
   if(held){
    manualCrop=req.postDataBuffer().toString('base64');
    inFlight.resolve();
    await held.promise;
   }
   const fields=synthetic?parseDocument(synthetic):{plate:'000가0000',model:value,year:'2025',vin:''};
   return route.fulfill({contentType:'application/json',body:JSON.stringify({ok:true,engine:'google-vision',fields})});
  });
  // Simulate unreadable identifier cells without loading a remote worker
  // for the partial Vision responses used by this catalogue test.
  await page.evaluate(()=>{window.Tesseract={createWorker:async()=>({
    setParameters:async()=>{},recognize:async()=>({data:{text:'',confidence:0}}),terminate:async()=>{}
  })};});
  await fixture.login();
  await dashboardReady(fixture);
  await page.evaluate(()=>navigate('buy'));
  await page.waitForFunction(()=>route==='buy');
  await attach(page,'upright',null,true);
  const helpers=await page.evaluate(cases=>cases.map(([raw])=>zc77Model(raw)),CASES);assert.deepEqual(helpers,CASES.map(([,expected])=>expected));
  assert.deepEqual(await page.evaluate(()=>['K5','BMW X5','SM5','아이오닉5','모델 2025'].map(snote201Canon)),['K5','BMWX5','SM5','아이오닉5','모델2025']);
  console.log('PASS raw marker boundaries before NFKC, real model digits/year and bare ASCII 5 preserved');

  // Exercise both text-only and geometry-backed local fallback candidate routes.
  const fallback=await page.evaluate(cases=>cases.map(([raw])=>{
   zc77ResetFieldState();let result={};zc77ReadGroup(result,{text:'차명 '+raw},1);zc77ApplyCandidates(result);const textOnly=document.getElementById('zc-auto-reg-model').value;
   zc77ResetFieldState();const words=[{text:'차명 '+raw,bbox:{x0:20,y0:30,x1:440,y1:54},confidence:99}],data={text:'차명 '+raw,blocks:[{paragraphs:[{lines:[{text:'차명 '+raw,words,bbox:{x0:20,y0:30,x1:440,y1:54}}]}]}]};result={};zc77ReadGroup(result,data,1);zc77ApplyCandidates(result);return [textOnly,document.getElementById('zc-auto-reg-model').value];
  }),CASES);assert.deepEqual(fallback,CASES.map(([,expected])=>[expected,expected]));
  console.log('PASS local text and positional fallback candidates retain original circled boundaries');

  async function begin(manual=false){
   await page.evaluate(async manual=>{
    openAutoRegistration();
    const files=new DataTransfer(),input=document.getElementById('zc-auto-reg-file');
    let blob=window.syntheticDocument;
    if(manual){
     // No table. Select only the central text and keep both coloured markers out.
     const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
     canvas.width=600;canvas.height=400;
     ctx.fillStyle='white';ctx.fillRect(0,0,600,400);
     ctx.fillStyle='red';ctx.fillRect(80,40,150,30);
     ctx.fillStyle='blue';ctx.fillRect(80,330,150,30);
     ctx.fillStyle='black';ctx.font='36px sans-serif';ctx.fillText('MODEL 2025',125,208);
     blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    }
    files.items.add(new File([blob],'synthetic-registration.png',{type:'image/png'}));
    input.files=files.files;
    input.dispatchEvent(new Event('change',{bubbles:true}));
   },manual);
  }
  async function recognized(){
   await page.waitForFunction(()=>!zc77Busy);
   assert.equal(await page.evaluate(()=>snote200LastMode),'google');
   assert.equal(await page.locator('#zc-reg-ocr-note').getAttribute('data-state'),'done');
   assert.match(await page.locator('#zc-reg-ocr-chip').textContent(),/완료/);
  }
  const modelInput=page.locator('#zc-auto-reg-model');
  for(const [raw,expected]of CASES){
   model=raw;
   await begin();
   await recognized();
   assert.equal(await modelInput.inputValue(),expected,raw);
   assert.equal(await modelInput.getAttribute('data-ocr'),'review');
  }
  assert.deepEqual(calls,CASES.map(([raw])=>raw));
  assert.ok(firstCrop);
  await checkCrops(page,'upright',firstCrop);
  console.log('PASS masked upload and Google-response UI path preserve K5/X5/SM5/아이오닉5/2025');

  const dialog=page.locator('#registration-crop[open]'),confirm=dialog.locator('[data-crop="confirm"]');
  await begin(true);
  await dialog.waitFor();
  assert.equal(await confirm.isDisabled(),true);
  await dialog.locator('[data-crop="cancel"]').click();
  await page.waitForFunction(()=>!zc77Busy);
  assert.equal(calls.length,CASES.length,'Cancelling manual review must not send an image');
  gate=deferred();
  model='그랜저 ⑤ 형식 IG';
  await begin(true);
  await dialog.waitFor();
  const {x,y,width,height}=await dialog.locator('.crop-panes > canvas').boundingBox();
  await page.mouse.move(x+width*.1,y+height*.35);
  await page.mouse.down();
  await page.mouse.move(x+width*.9,y+height*.65,{steps:5});
  await page.mouse.up();
  assert.equal(await confirm.isEnabled(),true);
  assert.equal(calls.length,CASES.length,'A selection alone must not approve a manual crop');
  await confirm.click();
  await started(inFlight,'synthetic OCR request');
  const manual='BMW X5 2025';
  await modelInput.fill(manual);
  gate.resolve();
  await recognized();
  gate=null;
  assert.equal(await modelInput.inputValue(),manual);
  assert.ok(manualCrop);
  await checkCrops(page,'manual',manualCrop);
  console.log('PASS manual crop cancellation, explicit approval and masked transmission');
  await page.evaluate(()=>{
   const candidates={};
   zc77ReadGroup(candidates,{text:'차명 그랜저 ⑤ 형식 IG'},1);
   zc77ApplyCandidates(candidates);
  });
  assert.equal(await modelInput.inputValue(),manual);
  console.log('PASS user-edited model survives in-flight Google response and later fallback candidates');

  annotation={text:'차명 그랜저 ⑤ 형식 IG\n자동차등록번호 000가0000\n최초등록일 2025-01-01'};
  assert.equal(parseDocument(annotation).model,'그랜저');
  await begin();
  await recognized();
  assert.equal(calls.length,CASES.length+2);
  assert.equal(await modelInput.inputValue(),'그랜저');
  await page.evaluate(()=>continueAutoRegistration());
  assert.equal(await page.locator('#overlay').evaluate(el=>el.classList.contains('open')),true);
  const match=await page.evaluate(()=>snote201BestCatalog('그랜저'));
  assert(match,'First-use registration must verify the catalogue before matching the OCR model');
  assert.equal(await page.locator('#new-group').inputValue(),match.group);
  const hint=await page.locator('#snote201-model-match-hint').textContent();
  assert(hint.includes('등록증 인식 차명: 그랜저 ·'));
  assert(!hint.includes('그랜저 5'));
  console.log('PASS actual backend parser annotation → synthetic HTTP → actual OCR field → existing catalogue dropdown without fabricated trailing 5');
  await fixture.finish();
  console.log('ALL SYNTHETIC REGISTRATION OCR BROWSER CHECKS PASSED');
 }finally{gate?.resolve();await browser.close();}
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
