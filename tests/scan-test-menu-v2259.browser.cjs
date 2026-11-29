'use strict';
// The real operator page and shipped assets; Auth/OCR responses are synthetic.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const{chromium}=require('./encar/node_modules/playwright');
const{fixture,result,syntheticImage,selectors}=require('./operator-self-ocr-v2258.browser.cjs');
const ROOT=path.resolve(__dirname,'..'),OUT=process.env.SNOTE_SCAN_MENU_QA||'/workspace/work/scan-test-menu-v2259/qa';
fs.mkdirSync(OUT,{recursive:true});
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const sourceHashes=()=>Object.fromEntries(['operator.html','assets/operator-console.js','assets/operator-ocr-lab.js','assets/operator-ocr-lab.css','functions/api/operator-ocr.js','index.html','functions/api/ocr.js','assets/snote-brand.png','assets/fonts/PretendardVariable.woff2'].map(p=>[p,sha(fs.readFileSync(path.join(ROOT,p)))]));
const checks=[];
async function pageCase(browser,image,width){
 const f=await fixture(browser,width),p=f.page;
 try{
  await f.open();
  assert.equal((await p.locator('#operator-navigation [data-view="ocrLab"]').innerText()).trim(),'스캔 테스트');
  assert.equal((await p.locator('#operator-page-title').innerText()).trim(),'스캔 테스트');
  assert.equal(await p.locator('#operator-navigation [data-view="ocrLab"]').count(),1);
  assert.equal(await p.locator('[data-ocr-lab-field]').count(),4);
  assert.equal(f.ocrRequests.length,0,'Opening the page alone must not start OCR');
  f.ocrHandler=async()=>({status:503,body:{ok:false,code:'OCR_SETUP_REQUIRED',error:'자체 OCR 서버 연결 설정을 확인해 주세요. Google로 전송하지 않았습니다.'}});
  await f.upload('synthetic-unconfigured.png',image);
  await p.waitForFunction(()=>document.querySelector('[data-ocr-lab-status]')?.dataset.tone==='review');
  const message=await p.locator(selectors.status).innerText();
  assert.match(message,/서버.*연결|연결.*서버/,'A missing private CPU endpoint should explain the connection requirement');
  await p.waitForFunction(()=>document.querySelector('[data-ocr-lab-original]')?.complete&&document.querySelector('[data-ocr-lab-original]')?.naturalWidth>0);
  assert.equal(f.ocrRequests.length,1);
  await p.waitForTimeout(100);
  assert.equal(f.ocrRequests.length,1,'A missing server must not trigger fallback or automatic retry');
  await p.locator('[data-ocr-lab-field="plate"]').fill('123가4567');
  assert.equal(await p.locator('[data-ocr-lab-field="plate"]').inputValue(),'123가4567','Manual entry remains available');
  assert.equal(await p.locator('[role="dialog"]:visible').count(),0,'The connection state is explained inline');
  const root=await p.locator(selectors.root).boundingBox();
  assert(root&&root.x>=-1&&root.x+root.width<=width+1);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await p.screenshot({path:path.join(OUT,'scan-test-unconfigured-'+width+'.png'),fullPage:true});
  f.ocrHandler=async()=>({body:result()});
  await p.locator(selectors.run).click();
  await p.waitForFunction(()=>document.querySelector('[data-ocr-lab-field="modelYear"]')?.value==='2024');
  assert.equal(await p.locator('[data-ocr-lab-field="plate"]').inputValue(),'123가4567');
  assert.equal(await p.locator('[data-ocr-lab-field="vin"]').inputValue(),'KMHLM81APNU123456');
  assert.equal(await p.locator('[data-ocr-lab-field="model"]').inputValue(),'합성 자동차 긴 모델명');
  assert(!f.requests.some(x=>x.action==='vehicle-save'));
  await p.screenshot({path:path.join(OUT,'scan-test-result-'+width+'.png'),fullPage:true});
  checks.push({width,menu:'스캔 테스트',title:'스캔 테스트',separatePhotoAndFourFields:true,missingServerInline:true,noFallback:true,manualEntry:true,resultCards:true,noHorizontalOverflow:true});
  await f.finish();
 }catch(error){await p.screenshot({path:path.join(OUT,'failure-'+width+'.png'),fullPage:true}).catch(()=>{});await f.context.close();throw error;}
}
async function main(){const before=sourceHashes(),browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});try{const image=await syntheticImage(browser);for(const width of[1366,390])await pageCase(browser,image,width);assert.deepEqual(sourceHashes(),before,'Product source changed during QA');fs.writeFileSync(path.join(OUT,'scan-menu-results.json'),JSON.stringify({ok:true,checks,sourceHashes:before,testSha256:sha(fs.readFileSync(__filename)),syntheticOnly:true,realGoogleCalls:0,productionReads:0,productionWrites:0},null,2)+'\n');console.log('PASS scan-test menu desktop/mobile and unconfigured/successful OCR states');}finally{await browser.close();}}
main().catch(error=>{console.error(error.stack);process.exitCode=1;});
