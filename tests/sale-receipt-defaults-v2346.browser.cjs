'use strict';
// Actual sales receipt and intake resolver; local synthetic actors/API only.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require('./encar/node_modules/playwright');
const {fixture,setBrowser,finish}=require('./encar/browser-smoke.cjs');
const ROOT=path.resolve(__dirname,'..'),OUT=process.env.SNOTE_SALE_DEFAULTS_OUTPUT||'/workspace/work/registration-sales-v2346/sales/receipt';
fs.mkdirSync(OUT,{recursive:true});const results=[];
const details=(overrides={})=>({children:null,business:null,privacyConsent:false,insuranceConfirmed:false,delegationConfirmed:false,cashConfirmed:false,consentVersion:'receipt-v1',...overrides});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});setBrowser(browser);
 try{for(const width of[390,1440]){
  const f=await fixture(width,null,{lookupUnavailable:true}),p=f.page;let responses=[];
  await p.route('**/api/customer-intake',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({ok:true,requests:responses})}));
  try{
   const before=await p.evaluate(()=>JSON.stringify({cars,writes:__encarFixtureWrites}));
   const cases=[
    {name:'legacy-no-receipt',receipt:null,children:'none',business:'cash',privacy:false},
    {name:'explicit-false',receipt:details(),children:'none',business:'cash',privacy:false},
    {name:'signed-required-consent',receipt:details({privacyConsent:true}),children:'none',business:'cash',privacy:true},
    {name:'explicit-choices',receipt:details({children:'three',business:'invoice',privacyConsent:true,insuranceConfirmed:true}),children:'three',business:'invoice',privacy:true},
    {name:'invalid-receipt',receipt:{...details({privacyConsent:true}),unexpected:true},children:'none',business:'cash',privacy:false},
    {name:'next-customer-does-not-inherit-consent',receipt:null,children:'none',business:'cash',privacy:false}
   ];
   for(const entry of cases){
    await p.evaluate(async receipt=>{window.snoteLoadDocumentLogo=async()=>null;await zc76OpenReceipt({ownerId:currentUser.username,carId:cars[0].id,name:'합성 판매 고객',phone:'01012345678',address:'서울시 합성로 1',receiptDetails:receipt},cars[0]);},entry.receipt);
    await p.locator('#zc76-receipt-overlay').waitFor({state:'visible'});
    assert(await p.locator('input[name=zc76-children][value='+entry.children+']').isChecked());
    assert(await p.locator('input[name=zc76-biz][value='+entry.business+']').isChecked());
    assert.equal(await p.locator('input[name=zc76-privacy-consent][value=yes]').isChecked(),entry.privacy);
    assert.equal(await p.locator('#zc76-confirm-insurance').isChecked(),entry.receipt?.insuranceConfirmed===true&&entry.name!=='invalid-receipt');
    if(entry.name==='signed-required-consent')await p.screenshot({path:path.join(OUT,'receipt-consented-'+width+'.png')});
    await p.evaluate(()=>zc76CloseReceipt({discard:true}));results.push({width,case:entry.name,passed:true});
   }
   for(const state of['pending','revoked','submitted']){
    responses=[{id:'synthetic-intake',status:state==='revoked'?'submitted':state,submittedAt:'2026-12-12T00:00:00Z',revokedAt:state==='revoked'?'2026-12-12T01:00:00Z':null,phone:'01012345678',submission:{name:'합성 판매 고객',phone:'01012345678',signature:{version:1,strokes:[[[.1,.1],[.8,.8]]]},signedAt:'2026-12-12T00:00:00Z',receiptDetails:details({privacyConsent:true})}}];
    const value=await p.evaluate(async()=>{const person={ownerId:currentUser.username,carId:cars[0].id,name:'합성 판매 고객',phone:'01012345678'};const resolved=await snoteResolveDocumentCustomer(person);await zc76OpenReceipt(resolved,cars[0]);return{hasReceipt:!!resolved.receiptDetails,hasSource:!!resolved.intakeSource};});
    assert.equal(value.hasReceipt,state==='submitted');assert.equal(value.hasSource,state==='submitted');
    assert.equal(await p.locator('input[name=zc76-privacy-consent][value=yes]').isChecked(),state==='submitted');
    await p.evaluate(()=>zc76CloseReceipt({discard:true}));results.push({width,case:'authenticated-resolver-'+state,passed:true});
   }
   await p.evaluate(async()=>{await zc76OpenReceipt({ownerId:'foreign-owner',name:'다른 고객'}, {...cars[0],ownerId:'foreign-owner'});});
   assert(await p.locator('#zc76-receipt-overlay').isHidden());results.push({width,case:'foreign-vehicle-denied',passed:true});
   assert.equal(await p.evaluate(()=>JSON.stringify({cars,writes:__encarFixtureWrites})),before,'Receipt defaults/read proof do not modify vehicle/business records');
   await finish(f);
  }catch(error){await p.screenshot({path:path.join(OUT,'failure-'+width+'.png')}).catch(()=>{});await f.context.close();throw error;}
 }}finally{await browser.close();}
 fs.writeFileSync(path.join(OUT,'verification.json'),JSON.stringify({ok:true,productionWrites:0,syntheticOnly:true,sourceSHA256:Object.fromEntries(['index.html','assets/customer-intake.js','assets/snote-customer-intake.js','customer.html'].map(f=>[f,crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT,f))).digest('hex')])),results},null,2)+'\n');
 console.log('PASS '+results.length+' sales receipt default/explicit consent/finished proof/reset/owner cases');
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
