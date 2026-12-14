'use strict';
// v2.363 submit guard: actual login HTML and signup controller; every API/Auth reply is synthetic.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('./encar/node_modules/playwright');
const {setup,open,fill,companyCheck,constants}=require('./signup-registration.browser.cjs');
const {PREFIX,PASSWORD,COMPANY,ADDRESS}=constants;
const OUT=process.env.SNOTE_SIGNUP_GUARD_ARTIFACT_DIR||'/workspace/work/signup-guard-v2363';
const DUPLICATE='등록되어 있는 상사입니다. 채팅으로 문의 부탁드립니다',CHECK_FIRST='상사명 옆 확인 버튼을 먼저 눌러 주세요.';
fs.mkdirSync(OUT,{recursive:true});
const results=[];
function deferred(){let resolve;return{promise:new Promise(done=>resolve=done),resolve:value=>resolve(value)};}
async function popup(p,text){const d=p.locator('#snote-message-dialog[open]');await d.waitFor();if(text)assert.equal(await d.locator('#snote-message-copy').textContent(),text);await d.locator('[data-message-accept]').click();await d.waitFor({state:'hidden'});}
async function run(browser,name,body){
 const fx=await setup(browser,390);
 try{await body(fx);await fx.f.finish();results.push({name,passed:true});console.log('PASS',name);}
 catch(error){await fx.p.screenshot({path:path.join(OUT,'failure-'+name.replace(/\W+/g,'-')+'.png'),fullPage:true}).catch(()=>{});await fx.f.context.close();throw error;}
}
// Dealer form filled with the shared fixture values, then a fresh company name typed under a held check.
async function heldSubmit(p,signup){
 await open(p,'dealer');await fill(p,{check:false});
 const release=deferred(),arrived=deferred();signup.holdCheck={promise:release.promise,arrive:arrived.resolve};
 await p.locator(PREFIX+'company').evaluate(el=>{el.value='';el.dispatchEvent(new Event('input',{bubbles:true}));});
 await p.locator(PREFIX+'company').evaluate((el,value)=>{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));},COMPANY);
 await p.locator(PREFIX+'submit').click();await arrived.promise;signup.holdCheck=null;
 return release;
}
async function settle(p,signup,count){await p.waitForFunction(()=>!document.getElementById('snote-registration-submit').hasAttribute('aria-busy'));await p.waitForTimeout(400);assert.equal(signup.posts.length,count);}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
 try{
  await run(browser,'emptied password confirmation during the check voids the submit',async({p,signup})=>{
   const release=await heldSubmit(p,signup);
   await p.locator(PREFIX+'password-confirm').fill('');release.resolve();await settle(p,signup,0);
   assert.equal(await p.locator('#snote-signup-complete').isVisible(),false);
   await p.locator(PREFIX+'password-confirm').fill(PASSWORD);await p.locator(PREFIX+'submit').click();
   await p.locator('#snote-signup-complete').waitFor({state:'visible'});assert.equal(signup.posts.length,1,'Resubmitting after the fix sends exactly one signup');
  });
  await run(browser,'mismatched confirmation during the check is caught again',async({p,signup})=>{
   const release=await heldSubmit(p,signup);
   await p.locator(PREFIX+'password-confirm').fill(PASSWORD+'x');release.resolve();await settle(p,signup,0);
   await p.locator(PREFIX+'password-confirm').fill(PASSWORD);await p.locator(PREFIX+'submit').click();
   await p.locator('#snote-signup-complete').waitFor({state:'visible'});assert.equal(signup.posts.length,1);
  });
  await run(browser,'editing another valid field during the check voids that submit and allows an immediate resubmit',async({p,signup})=>{
   const release=deferred(),arrived=deferred();
   await open(p,'dealer');await fill(p,{check:false});signup.holdCheck={promise:release.promise,arrive:arrived.resolve};
   await p.locator(PREFIX+'company').evaluate((el,value)=>{el.value=value+' 보류';el.dispatchEvent(new Event('input',{bubbles:true}));el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));},COMPANY);
   const checksBefore=signup.checks.length;await p.locator(PREFIX+'submit').click();await arrived.promise;signup.holdCheck=null;
   await p.locator(PREFIX+'address-detail').fill('합성동 102호');signup.expectedBusinessAddress=ADDRESS+' 합성동 102호';
   await p.locator(PREFIX+'submit').click();
   release.resolve();await p.locator('#snote-signup-complete').waitFor({state:'visible'});await p.waitForTimeout(400);
   assert.equal(signup.posts.length,1,'Only the resubmit (not the voided submit) reaches the API');assert.equal(signup.posts[0].profile.businessAddress,ADDRESS+' 합성동 102호');assert.equal(signup.checks.length,checksBefore+1,'The resubmit shares the pending check');
  });
  await run(browser,'representative keeps the manual company check',async({p,signup})=>{
   await open(p,'representative');await fill(p,{check:false});await p.waitForTimeout(1100);
   assert.equal(signup.checks.length,0,'No automatic check for representatives');
   await p.locator(PREFIX+'submit').click();await popup(p,CHECK_FIRST);assert.equal(signup.posts.length,0);
   signup.checkAvailable=false;await p.locator(PREFIX+'company-check').click();await popup(p,DUPLICATE);
   assert.equal(await p.locator('#snote-registration-company-duplicate').isVisible(),false,'Representatives keep the modal-only duplicate message');
   signup.checkAvailable=true;await p.locator(PREFIX+'company').fill(COMPANY);await companyCheck(p);
   await p.locator(PREFIX+'submit').click();await p.locator('#snote-signup-complete').waitFor({state:'visible'});
   assert.equal(signup.posts.length,1);assert.equal(signup.posts[0].profile.kind,'representative');assert.equal(signup.posts[0].files.length,2,'Representative documents are unchanged');
  });
  await run(browser,'duplicate guidance returns when the dealer goes back to the registered name',async({p,signup})=>{
   await open(p,'dealer');signup.checkAvailable=false;await p.locator(PREFIX+'company').fill('기등록 합성 상사');
   const box=p.locator('#snote-registration-company-duplicate');await box.waitFor({state:'visible'});const after=signup.checks.length;
   signup.checkAvailable=true;await p.locator(PREFIX+'company').fill('새 합성 상사');await box.waitFor({state:'hidden'});
   await p.waitForFunction(()=>document.getElementById('snote-registration-company-status').dataset.state==='available');
   await p.locator(PREFIX+'company').fill('기등록 합성 상사');await box.waitFor({state:'visible'});
   assert.match(await box.innerText(),/초대코드/);assert.equal(signup.checks.length,after+1,'Returning to the known name reuses its result');
  });
 }finally{await browser.close();fs.writeFileSync(path.join(OUT,'receipt.json'),JSON.stringify({passed:results.length===5,syntheticOnly:true,productionRequests:0,results},null,2)+'\n');}
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
