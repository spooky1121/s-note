'use strict';
// Actual login HTML/controller. Every Auth/storage API is synthetic and intercepted.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('./encar/node_modules/playwright');
const {backend,boot}=require('./normal-login.browser.cjs');
const OUT=process.env.SNOTE_MOBILE_LOGIN_OUTPUT||'/workspace/work/mobile-ui-v2345/login';
fs.mkdirSync(OUT,{recursive:true});
function failedCredentialClear(){
 let wrapped;
 Object.defineProperty(window,'SnoteLoginAutofill',{configurable:true,get:()=>wrapped,set:api=>{
  wrapped=Object.freeze({create(options){const actual=api.create(options);return Object.freeze({...actual,async clear(){return false;}});}});
 }});
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'}),results=[];
 try{
  for(const width of[320,390,430,1440]){
   const context=await browser.newContext({viewport:{width,height:900}});
   await context.addInitScript(failedCredentialClear);
   const state=backend(),f=await boot(browser,state,'mobile-copy-'+width,{context,width}),p=f.page;
   try{
    await p.locator('#zc-cloud-login').waitFor({state:'visible'});
    const mobile=width<=760,note=p.locator('#zc-login-remember-note');
    assert.equal((await p.locator('.snote95-remember').innerText()).trim(),mobile?'자동 로그인':'자동 로그인 · 입력 정보 기억');
    assert.equal(await p.locator('.snote-login-shared-hint').isVisible(),!mobile);
    assert.equal(await note.isVisible(),!mobile);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await p.screenshot({path:path.join(OUT,'login-'+width+'.png'),fullPage:true});
    await p.locator('#snote95-remember').setChecked(true);
    await p.locator('#snote95-remember').setChecked(false);
    await p.waitForFunction(()=>document.getElementById('zc-login-remember-note').textContent.includes('삭제를 확인하지 못했습니다'));
    assert.equal(await note.isVisible(),true,'Storage errors remain visible after removing the default mobile guidance');
    await p.locator('#zc-cloud-email').fill('typed@example.invalid');
    assert.equal(await note.isVisible(),!mobile,'Resetting the alert restores the concise mobile label');
    assert.equal(await p.locator('#snote95-remember').isChecked(),false);
    assert.equal(state.passwordCalls.length,0,'Changing copy/checkbox does not submit Auth');
    results.push({width,mobile,defaultCopyHidden:mobile,errorVisible:true,checkboxUsable:true,noAutoSubmission:true});
    console.log('PASS mobile/desktop login copy and visible storage error',width);
   }finally{await f.finish();await context.close();}
  }
  fs.writeFileSync(path.join(OUT,'results.json'),JSON.stringify({ok:true,syntheticOnly:true,productionWrites:0,results},null,2)+'\n');
 }finally{await browser.close();}
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
