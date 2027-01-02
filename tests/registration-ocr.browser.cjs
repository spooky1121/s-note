'use strict';
// Actual index and parser with synthetic registration text only.
// No original registration, Google OCR, production API, or database writes.
// Run after npm ci --prefix tests/encar.
// CHROMIUM_PATH=/usr/bin/chromium node tests/registration-ocr.browser.cjs
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('./encar/node_modules/playwright');
const {backend,boot,dashboardReady,constants}=require('./normal-login.browser.cjs');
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
 const state=backend(),calls=[];
 try{
  // Use the current login flow with the shared in-memory backend. Its catch-all
  // route serves the repository assets and rejects unexpected connections.
  const fixture=await boot(browser,state,'registration-ocr',{width:1280}),page=fixture.page;
  await page.route(constants.ORIGIN+'/api/ocr',route=>{calls.push(route.request().url());return route.abort();});
  await fixture.login();
  await dashboardReady(fixture);
  await page.evaluate(()=>navigate('buy'));
  await page.waitForFunction(()=>route==='buy');
  const helpers=await page.evaluate(cases=>cases.map(([raw])=>zc77Model(raw)),CASES);assert.deepEqual(helpers,CASES.map(([,expected])=>expected));
  console.log('PASS raw marker boundaries before NFKC, real model digits/year and bare ASCII 5 preserved');

  const annotation={text:'차명 그랜저 ⑤ 형식 IG\n자동차등록번호 000가0000\n최초등록일 2025-01-01'};
  assert.equal(parseDocument(annotation).model,'그랜저');
  assert.equal(await page.evaluate(value=>zc77Sanitize('model',value),parseDocument(annotation).model),'그랜저');
  assert.deepEqual(calls,[],'Checking text sends nothing');
  console.log('PASS the server parser and the shared cleaning agree, without a fabricated trailing 5');
  await fixture.finish();
  console.log('ALL SYNTHETIC REGISTRATION OCR BROWSER CHECKS PASSED');
 }finally{await browser.close();}
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
