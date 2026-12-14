'use strict';
// v2.363 dealer signup: actual login HTML and signup controller; every API/Auth reply is synthetic.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('./encar/node_modules/playwright');
const {setup,open,constants}=require('./signup-registration.browser.cjs');
const {PREFIX,PASSWORD,EMAIL,COMPANY,ADDRESS,ADDRESS_DETAIL}=constants;
const OUT=process.env.SNOTE_SIGNUP_DEALER_ARTIFACT_DIR||'/workspace/work/signup-dealer-v2363';
const DUPLICATE='등록되어 있는 상사입니다. 채팅으로 문의 부탁드립니다';
fs.mkdirSync(OUT,{recursive:true});
const results=[];
function deferred(){let resolve;return{promise:new Promise(done=>resolve=done),resolve:value=>resolve(value)};}
async function popup(p,text){const d=p.locator('#snote-message-dialog[open]');await d.waitFor();if(text)assert.equal(await d.locator('#snote-message-copy').textContent(),text);await d.locator('[data-message-accept]').click();await d.waitFor({state:'hidden'});}
async function dealerFields(p,{company}={}){
 // Values match the shared synthetic registration API fixture.
 for(const [k,v]of[['name','합성 가입자'],['phone','010-1122-3344'],['email',EMAIL],['password',PASSWORD],['password-confirm',PASSWORD],['business','123-45-67890'],['owner','합성 대표'],['address',ADDRESS],['address-detail',ADDRESS_DETAIL]])await p.locator(PREFIX+k).fill(v);
 if(company)await p.locator(PREFIX+'company').fill(company);
}
async function run(browser,name,width,body){
 const fx=await setup(browser,width);
 try{await body(fx);await fx.f.finish();results.push({name,width,passed:true});console.log('PASS',name,width);}
 catch(error){await fx.p.screenshot({path:path.join(OUT,'failure-'+name.replace(/\W+/g,'-')+'-'+width+'.png'),fullPage:true}).catch(()=>{});await fx.f.context.close();throw error;}
}
async function entry(browser,width){await run(browser,'login entry',width,async({p})=>{
 await p.locator('#zc-cloud-login').waitFor({state:'visible'});
 const g=await p.evaluate(()=>{const r=id=>document.getElementById(id).getBoundingClientRect();const d=r('snote-dealer-register'),a=r('zc86-register');return{dealer:{x:d.x,y:d.y,h:d.height},admin:{x:a.x,y:a.y,h:a.height},order:document.getElementById('snote-dealer-register').compareDocumentPosition(document.getElementById('zc86-register'))&Node.DOCUMENT_POSITION_FOLLOWING,overflow:document.documentElement.scrollWidth>innerWidth||document.getElementById('zc-cloud-gate').scrollWidth>document.getElementById('zc-cloud-gate').clientWidth};});
 assert(g.order,'Dealer signup comes first in DOM/tab order');assert(g.dealer.h>=44&&g.admin.h>=44,'Signup entries keep 44px touch targets');assert.equal(g.overflow,false);
 assert.equal((await p.locator('#snote-dealer-register').textContent()).trim(),'일반딜러 가입');
 assert.match(await p.locator('#snote-dealer-register-hint').innerText(),/서류 없이/);assert.match(await p.locator('.snote-auth-invite').innerText(),/상사 소속이면[\s\S]*초대코드로 가입/);
 await p.screenshot({path:path.join(OUT,'login-'+width+'.png')});
});}
async function layout(browser,width){await run(browser,'dealer layout and order',width,async({p,signup})=>{
 await open(p,'dealer');
 assert.equal(await p.evaluate(()=>document.activeElement.id),'snote-registration-name','Dealer focus starts at the first dealer field');
 const order=await p.evaluate(()=>[...document.querySelectorAll('#snote-registration-form [data-registration-section]')].map(el=>el.dataset.registrationSection));
 assert.deepEqual(order,['account','company','documents']);assert.equal(await p.locator('[data-registration-account-legend]').textContent(),'내 정보');
 assert.equal(await p.locator('#snote-registration-dealer-intro').isVisible(),true);assert.equal(await p.locator('[data-registration-documents]').isVisible(),false);
 for(const id of ['submit','owner-self','company-check'])assert((await p.locator(PREFIX+id).boundingBox()).height>=44,id+' keeps a 44px touch target');
 const ac=await p.evaluate(()=>Object.fromEntries(['name','phone','email','password','password-confirm','company','address','address-detail'].map(k=>[k,document.getElementById('snote-registration-'+k).getAttribute('autocomplete')])));
 assert.deepEqual(ac,{name:'name',phone:'tel',email:'email',password:'new-password','password-confirm':'new-password',company:'organization',address:'address-line1','address-detail':'address-line2'});
 await p.keyboard.press('Tab');assert.equal(await p.evaluate(()=>document.activeElement.id),'snote-registration-phone','Keyboard order follows the visual order');
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await p.screenshot({path:path.join(OUT,'dealer-'+width+'.png'),fullPage:true});
 await p.locator('#snote-auth-back').click();await open(p,'representative');
 assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('#snote-registration-form [data-registration-section]')].map(el=>el.dataset.registrationSection)),['company','account','documents']);
 assert.equal(await p.locator('#snote-registration-dealer-intro').isVisible(),false);assert.equal(await p.locator('[data-registration-documents]').isVisible(),true);assert.equal(await p.locator('[data-registration-account-legend]').textContent(),'관리자 정보');
 assert.equal(signup.posts.length,0);
});}
async function ownerCopy(browser){await run(browser,'owner one-time copy',390,async({p})=>{
 await open(p,'dealer');await p.locator(PREFIX+'owner-self').click();await popup(p,'먼저 성명을 입력해 주세요.');
 assert.equal(await p.evaluate(()=>document.activeElement.id),'snote-registration-name');
 await p.locator(PREFIX+'name').fill('합성 본인');await p.locator(PREFIX+'owner-self').click();assert.equal(await p.locator(PREFIX+'owner').inputValue(),'합성 본인');
 await p.locator(PREFIX+'name').fill('합성 변경');assert.equal(await p.locator(PREFIX+'owner').inputValue(),'합성 본인','Copy happens once; later name edits do not overwrite the owner');
});}
async function autoCheck(browser){await run(browser,'automatic company check and single submit',390,async({p,signup})=>{
 await open(p,'dealer');await dealerFields(p);
 await p.locator(PREFIX+'company').fill(COMPANY);await p.waitForFunction(()=>document.getElementById('snote-registration-company-status').dataset.state==='available',null,{timeout:5000});
 assert.equal(signup.checks.length,1,'Typing then pausing checks once without a click');
 await p.locator(PREFIX+'submit').click();await p.locator('#snote-signup-complete').waitFor({state:'visible'});
 assert.equal(signup.checks.length,1,'Submit reuses the confirmed check');assert.equal(signup.posts.length,1);assert.equal(signup.posts[0].profile.kind,'dealer');assert.deepEqual(signup.posts[0].files,[]);
});}
async function submitRace(browser){await run(browser,'submit waits for one check',1440,async({p,signup})=>{
 await open(p,'dealer');await dealerFields(p);
 const release=deferred(),arrived=deferred();signup.holdCheck={promise:release.promise,arrive:arrived.resolve};
 await p.locator(PREFIX+'company').evaluate((el,value)=>{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));},COMPANY);
 await p.locator(PREFIX+'submit').click();await arrived.promise;
 await p.locator(PREFIX+'submit').click();await p.keyboard.press('Enter');
 assert.equal(signup.checks.length,1,'Repeated submits share the pending check');assert.equal(signup.posts.length,0);
 release.resolve();await p.locator('#snote-signup-complete').waitFor({state:'visible'});await p.waitForTimeout(800);
 assert.equal(signup.checks.length,1);assert.equal(signup.posts.length,1,'Exactly one signup after the automatic check');
});}
async function staleAndSwitch(browser){await run(browser,'edit and mode switch cancel pending check',390,async({p,signup})=>{
 await open(p,'dealer');await dealerFields(p);
 let release=deferred(),arrived=deferred();signup.holdCheck={promise:release.promise,arrive:arrived.resolve};
 await p.locator(PREFIX+'company').evaluate(el=>{el.value='예전 합성 상사';el.dispatchEvent(new Event('input',{bubbles:true}));});
 await p.locator(PREFIX+'submit').click();await arrived.promise;
 signup.holdCheck=null;signup.checkAvailable=false;await p.locator(PREFIX+'company').fill('편집 합성 상사');release.resolve();
 await p.locator('#snote-registration-company-duplicate').waitFor({state:'visible'});
 assert.notEqual(await p.locator(PREFIX+'company-status').getAttribute('data-state'),'available','The late reply for the old name is ignored');
 assert.equal(signup.posts.length,0,'Editing during the pending check cancels that submit');assert.equal(await p.locator('#snote-message-dialog[open]').count(),0,'Automatic duplicate guidance is inline, not a modal');
 signup.checkAvailable=true;release=deferred();arrived=deferred();signup.holdCheck={promise:release.promise,arrive:arrived.resolve};
 await p.locator(PREFIX+'company').fill('전환 합성 상사');await p.locator(PREFIX+'submit').click();await arrived.promise;
 await p.locator('#snote-auth-back').click();release.resolve();await p.waitForTimeout(800);
 assert.equal(signup.posts.length,0,'Leaving the form cancels the pending submit');assert.equal(await p.locator('#zc-cloud-gate').getAttribute('data-auth-mode'),'login');
 signup.holdCheck=null;await open(p,'dealer');assert.equal(await p.locator(PREFIX+'company').inputValue(),'');assert.equal(await p.locator(PREFIX+'company-status').isVisible(),false);
});}
async function duplicateInvite(browser){await run(browser,'duplicate leads to invitation',390,async({p,signup})=>{
 await open(p,'dealer');signup.checkAvailable=false;await p.locator(PREFIX+'company').fill('기등록 합성 상사');
 const box=p.locator('#snote-registration-company-duplicate');await box.waitFor({state:'visible'});assert.match(await box.innerText(),/초대코드/);
 assert.equal(await p.locator('#snote-message-dialog[open]').count(),0);
 await p.locator(PREFIX+'company-check').click();await popup(p,DUPLICATE);
 await p.locator(PREFIX+'submit').click();await popup(p);assert.equal(signup.posts.length,0);
 await box.locator('[data-registration-invite]').click();await p.locator('#snote-staff-signup').waitFor({state:'visible'});
 assert.equal(await p.locator('#zc-cloud-gate').getAttribute('data-auth-mode'),'staff');
 await p.locator('#snote-auth-back').click();await open(p,'dealer');assert.equal(await p.locator('#snote-registration-company-duplicate').isVisible(),false);
 await p.locator('#snote-registration-dealer-intro [data-registration-invite]').click();await p.locator('#snote-staff-signup').waitFor({state:'visible'});
 assert.equal(signup.posts.length,0);
});}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
 try{
  for(const width of [320,390,1440])await entry(browser,width);
  for(const width of [320,390])await layout(browser,width);
  await ownerCopy(browser);await autoCheck(browser);await submitRace(browser);await staleAndSwitch(browser);await duplicateInvite(browser);
 }finally{await browser.close();fs.writeFileSync(path.join(OUT,'receipt.json'),JSON.stringify({passed:results.length===10,syntheticOnly:true,productionRequests:0,results},null,2)+'\n');}
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
