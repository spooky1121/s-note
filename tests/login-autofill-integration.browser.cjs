'use strict';
// Real login page, Auth bridge, credential vault and idle controller. Every
// account/response is synthetic; no production Auth or storage is accessed.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const{chromium}=require('./encar/node_modules/playwright');
const{backend,boot,inspect,settlePage,constants}=require('./normal-login.browser.cjs');
const{DB:PROJECT,PASSWORD}=constants,ROOT=path.join(__dirname,'..');
const OUT=process.env.SNOTE_LOGIN_AUTOFILL_INTEGRATION_ARTIFACTS||'/workspace/work/login-autofill-v2312/integration';
fs.mkdirSync(OUT,{recursive:true});const results=[];
const EMAIL='#zc-cloud-email',PASS='#zc-cloud-password',CHECK='#snote95-remember',FORM='#zc-cloud-login';
const hashes=()=>Object.fromEntries(['index.html','snote-app-cloud.js','assets/login-autofill.js','assets/login-autofill-form.js'].map(name=>[name,createHash('sha256').update(fs.readFileSync(path.join(ROOT,name))).digest('hex')]));
async function loginForm(page){await page.locator(FORM).waitFor({state:'visible'});await page.waitForFunction(()=>!!window.SnoteLoginAutofill&&!!window.__normalState&&!__normalState.busy);}
async function remembered(page,exists=true){await page.waitForFunction(async({project,exists})=>{const saved=await SnoteLoginAutofill.create({project}).read();return exists?saved?.email==='dealer@example.invalid'&&saved?.password==='SyntheticPassword!123':saved===null;},{project:PROJECT,exists});}
async function prefilled(page){await loginForm(page);await page.waitForFunction(()=>document.getElementById('zc-cloud-email').value==='dealer@example.invalid'&&document.getElementById('zc-cloud-password').value==='SyntheticPassword!123'&&document.getElementById('snote95-remember').checked===true);assert.equal(await page.locator(PASS).getAttribute('type'),'password');assert.equal(await page.locator('#snote-login-password-toggle').getAttribute('aria-pressed'),'false');}
async function dismissNotice(page){const popup=page.locator('#snote-message-dialog[open]');if(await popup.count()){const accept=popup.locator('[data-message-accept]');if(await accept.isVisible())await accept.click();}}
async function logout(f){const p=f.page;await p.evaluate(()=>{window.__autofillLogout=zc86Cloud.signOut();});const popup=p.locator('#snote-message-dialog[open][data-message-kind="confirm"]');await popup.waitFor({state:'visible'});await popup.locator('[data-message-accept]').click();await p.evaluate(()=>__autofillLogout);await p.waitForFunction(()=>!__normalState.ready&&currentUser===null);}
async function capture(page,width){await dismissNotice(page);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:path.join(OUT,'login-prefilled-'+width+'.png'),fullPage:true});}
function holdAutofillReads(){
 let wrapped;window.__heldAutofillReads=false;window.__releasedAutofillReads=0;window.__holdAutofillEnabled=true;const releases=[];window.__releaseAutofillReads=()=>{window.__holdAutofillEnabled=false;for(const release of releases.splice(0))release();};
 Object.defineProperty(window,'SnoteLoginAutofill',{configurable:true,get:()=>wrapped,set:api=>{wrapped=Object.freeze({create(options){const actual=api.create(options);return Object.freeze({...actual,async read(){const saved=await actual.read();if(!window.__holdAutofillEnabled)return saved;window.__heldAutofillReads=true;await new Promise(resolve=>releases.push(resolve));window.__releasedAutofillReads++;return saved;}});}});}});
}
async function releaseRead(page){await page.evaluate(()=>__releaseAutofillReads());await page.waitForFunction(()=>__releasedAutofillReads>0);await settlePage(page);}
(async()=>{
 const before=hashes(),browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
 try{
  for(const width of[1440,390]){
   const state=backend(),f=await boot(browser,state,'autofill-'+width,{width}),p=f.page;
   try{
    await f.login({remember:true});await f.ready();await remembered(p);assert.equal((await inspect(f)).minutes,30);assert.equal((await inspect(f)).armed,true);
    const firstCount=state.passwordCalls.length;await logout(f);await prefilled(p);assert.equal(state.passwordCalls.length,firstCount,'Filling credentials after explicit logout cannot submit Auth');await capture(p,width);
    await p.locator('#zc-cloud-submit').click();await f.ready();await p.waitForFunction(()=>!__normalState.busy);
    assert.equal(state.passwordCalls.length,firstCount+1);
    await p.evaluate(()=>{const key=Object.keys(localStorage).find(key=>key.startsWith('snote-remember-login:v1:')&&!key.endsWith(':pending'));if(!key)throw Error('Missing synthetic one-hour restore marker');const marker=JSON.parse(localStorage.getItem(key));marker.issuedAt=Date.now()-3601000;marker.expiresAt=marker.issuedAt+3600000;localStorage.setItem(key,JSON.stringify(marker));});
    const expiredCount=state.passwordCalls.length;await p.reload({waitUntil:'networkidle'});await prefilled(p);assert.equal(state.passwordCalls.length,expiredCount);assert.equal((await inspect(f)).ready,false);assert.equal((await inspect(f)).clientCount,0,'Expired restoration cannot initialize Auth merely because credentials are filled');
    await dismissNotice(p);await p.locator(CHECK).setChecked(false);await remembered(p,false);assert.equal(await p.locator(PASS).inputValue(),'');
    await p.reload({waitUntil:'networkidle'});await loginForm(p);await remembered(p,false);await settlePage(p);assert.equal(await p.locator(EMAIL).inputValue(),'');assert.equal(await p.locator(PASS).inputValue(),'');assert.equal(await p.locator(CHECK).isChecked(),false);assert.equal(state.passwordCalls.length,expiredCount);
    results.push({name:'checked Auth persists credentials; logout and expired restoration prefill without Auth; opt-out survives reload',width,idleMinutes:30});console.log('PASS credential login/logout/expired-marker/opt-out',width);
   }finally{await f.finish();}
  }
  for(const remember of[true,false]){
   const state=backend(),f=await boot(browser,state,remember?'wrong-password':'unchecked-login',{width:390});
   try{
    await f.login({remember,password:remember?'IncorrectSynthetic!456':PASSWORD});
    if(remember){await f.page.waitForFunction(()=>!__normalState.busy);assert.equal((await inspect(f)).ready,false);}else{await f.ready();assert.equal((await inspect(f)).minutes,30);}
    await remembered(f.page,false);assert.equal(state.passwordCalls.length,1);
    results.push({name:remember?'incorrect Auth cannot persist a credential row':'unchecked successful Auth leaves no remembered credentials'});console.log('PASS',results.at(-1).name);
   }finally{await f.finish();}
  }
  {
   const state=backend(),original=state.from;state.from=(label,input)=>input.table==='zc_members'?{data:null,error:{code:'503',message:'Synthetic workspace unavailable'}}:original(label,input);
   const f=await boot(browser,state,'workspace-unavailable',{width:390});
   try{
    await f.login();await f.page.waitForFunction(()=>!__normalState.busy&&__normalState.user&&!__normalState.ready&&currentUser===null);await remembered(f.page);await prefilled(f.page);assert.equal(state.passwordCalls.length,1);assert.equal((await inspect(f)).ready,false);
    results.push({name:'verified Auth followed by unavailable workspace keeps masked remembered input without resubmission'});console.log('PASS',results.at(-1).name);
   }finally{await f.finish();}
  }
  {
   const state=backend(),f=await boot(browser,state,'late-prefill',{width:390}),p=f.page;
   try{
    await f.login();await f.ready();await logout(f);await prefilled(p);const authCount=state.passwordCalls.length;
    await f.context.addInitScript(holdAutofillReads);
    await p.reload({waitUntil:'networkidle'});await p.waitForFunction(()=>__heldAutofillReads===true);
    await p.locator(EMAIL).fill('typed@example.invalid');await p.locator(PASS).fill('TypedSynthetic!456');await releaseRead(p);assert.equal(await p.locator(EMAIL).inputValue(),'typed@example.invalid');assert.equal(await p.locator(PASS).inputValue(),'TypedSynthetic!456');
    await p.reload({waitUntil:'networkidle'});await p.waitForFunction(()=>__heldAutofillReads===true);
    await p.evaluate(()=>{const field=document.getElementById('zc-cloud-email');field.value='recovered@example.invalid';field.dispatchEvent(new Event('input',{bubbles:true}));field.dispatchEvent(new Event('change',{bubbles:true}));});await releaseRead(p);assert.equal(await p.locator(EMAIL).inputValue(),'recovered@example.invalid');assert.equal(await p.locator(PASS).inputValue(),'');
    await p.reload({waitUntil:'networkidle'});await p.waitForFunction(()=>__heldAutofillReads===true);await p.locator(CHECK).setChecked(true);await p.locator(CHECK).setChecked(false);await releaseRead(p);await remembered(p,false);assert.equal(await p.locator(PASS).inputValue(),'');assert.equal(await p.locator(CHECK).isChecked(),false);assert.equal(state.passwordCalls.length,authCount);
    results.push({name:'late real-vault reads cannot overwrite manual input, recovery-style ID events, or a newer unchecked choice'});console.log('PASS',results.at(-1).name);
   }finally{await f.finish();}
  }
  assert.deepEqual(hashes(),before,'Product source changed during this final integration run');fs.writeFileSync(path.join(OUT,'results.json'),JSON.stringify({passed:true,syntheticOnly:true,productionReads:0,productionWrites:0,sourceHashes:before,results},null,2)+'\n');
 }finally{await browser.close();}
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
