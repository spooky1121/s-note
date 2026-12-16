'use strict';
const {chromium}=require('./encar/node_modules/playwright');
const {fixture,setBrowser,finish}=require('./encar/browser-smoke.cjs');
const assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH});
 setBrowser(browser);
 try{
  for(const width of [1440,390,320]){
   const f=await fixture(width,null,{lookupUnavailable:true}),p=f.page;
   p.setDefaultTimeout(5000);
   const photo=await p.evaluate(()=>{
    const c=document.createElement('canvas');c.width=800;c.height=580;
    const ctx=c.getContext('2d');ctx.fillStyle='#f3f7fc';ctx.fillRect(0,0,c.width,c.height);
    ctx.fillStyle='#233449';ctx.font='bold 30px sans-serif';ctx.fillText('가상 자료 · 사업자등록증',60,100);
    return c.toDataURL('image/jpeg').split(',')[1];
   });
   const now=new Date().toISOString();
   const item={id:'44444444-4444-4444-8444-444444444444',phone:'01000000000',status:'submitted',deliveryStatus:'sent',
    createdAt:now,expiresAt:now,submittedAt:now,revokedAt:null,hasRrn:false,canonicalApplied:false,submission:{
     name:'가상 고객',phone:'01000000000',addressBase:'합성시 가상로 123',sameAddress:true,signedAt:now,
     signature:{version:1,strokes:[[[0.1,0.6],[0.42,0.3],[0.39,0.7],[0.8,0.45]]]},
     receiptDetails:{children:'two',business:'invoice',privacyConsent:true,insuranceConfirmed:true,delegationConfirmed:true,cashConfirmed:false,consentVersion:'receipt-v1'}}};
   const calls=[];
   await f.context.route('https://encar-smoke.example/api/customer-intake',route=>{
    const req=route.request(),body=req.postDataJSON();
    assert.ok(req.headers().authorization);
    if(body.action==='list')return route.fulfill({json:{ok:true,requests:[item]}});
    if(body.action==='read-photo'){
     assert.equal(body.id,item.id);calls.push(body.slot);
     return route.fulfill({json:body.slot==='list'?{ok:true,slots:['owner','joint','business']}:{ok:true,jpeg:photo}});
    }
    return route.fulfill({status:403,json:{ok:false,code:'FORBIDDEN'}});
   });
   await p.evaluate(async()=>{window.snoteNotify=async()=>{};await openSaleProgress();});
   const snap=async name=>{if(process.env.ARTIFACTS)await p.screenshot({path:path.join(process.env.ARTIFACTS,name+width+'.png')});};
   await p.locator('.sale-doc-open').waitFor();
   await p.locator('#snote-sale-signature canvas').waitFor();
   await p.waitForTimeout(320);await snap('dealer');
   assert.equal(calls.length,0);
   const overflow=await p.locator('#zc72-sale-modal .zc72-dialog').evaluate(e=>e.scrollWidth-e.clientWidth);
   assert.ok(overflow<=2,'dialog overflow '+overflow);
   await p.locator('.sale-doc-open').first().click();
   await p.locator('.snote-id-panel .snote-id-actions button').first().waitFor();
   assert.deepEqual(calls,['list']);
   for(const [i,name] of ['차주 신분증','공동명의자 신분증','사업자등록증'].entries()){
    await p.locator('.snote-id-panel').getByRole('button',{name,exact:true}).click();
    await p.locator('.snote-id-panel img:not([hidden])').waitFor();
    assert.equal(await p.locator('.snote-id-panel img').getAttribute('alt'),name);
   }
   assert.deepEqual(calls,['list','owner','joint','business']);await snap('document');
   await p.locator('.snote-id-panel img').click();assert.ok(await p.locator('.snote-id-panel img.is-large').count());
   await p.keyboard.press('Escape');await p.locator('.snote-id-panel').waitFor({state:'detached'});
   assert.ok(await p.locator('#zc72-sale-modal').isVisible());
   await p.evaluate(()=>closeSaleProgress());
   await finish(f);
   console.log('PASS dealer documents, zoom, Escape, no automatic image download',width);
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e.message.slice(0,340));process.exitCode=1;});
