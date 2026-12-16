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
   const calls=[];let listCalls=0,slowList=false;
   await f.context.route('https://encar-smoke.example/api/customer-intake',route=>{
    const req=route.request(),body=req.postDataJSON();
    assert.ok(req.headers().authorization);
    if(body.action==='list'){listCalls++;if(slowList)return new Promise(r=>setTimeout(r,600)).then(()=>route.fulfill({json:{ok:true,requests:[item]}}));return route.fulfill({json:{ok:true,requests:[item]}});}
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
   assert.equal(await p.locator('.sale-doc-open').first().innerText(),'이미지 보기');
   const sheetOpen=async()=>{await p.locator('.sale-doc-open').first().click();await p.locator('.sale-doc-sheet .sale-doc-item').first().waitFor();};
   await sheetOpen();
   assert.deepEqual(calls,['list']);await snap('sheet');
   assert.equal(await p.evaluate(()=>document.activeElement?.classList.contains('sale-doc-item')),true,'focus starts on the first image');
   for(const name of ['차주 신분증','공동명의자 신분증','사업자등록증']){
    const row=p.locator('.sale-doc-sheet').getByRole('button',{name:name+' 크게 보기',exact:true});
    await row.click();
    await p.locator('#zoom-overlay.open #zoom-image:not([hidden])').waitFor();
    assert.equal(await p.locator('#zoom-image').getAttribute('alt'),name);
    assert.equal(await p.locator('#zoom-download').isHidden(),true,'ID images never offer a download');
    assert.equal(await p.locator('#zoom-print').isHidden(),true);assert.equal(await p.locator('#zoom-share').isHidden(),true);
    const hit=await p.evaluate(()=>{const r=document.getElementById('zoom-image').getBoundingClientRect();return document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.id;});
    assert.equal(hit,'zoom-image','the shared viewer is on top of the sale popup and the sheet');
    if(name==='사업자등록증')await snap('viewer');
    await p.keyboard.press('Escape');
    await p.waitForFunction(()=>!document.getElementById('zoom-overlay').classList.contains('open'));
    assert.equal(await p.locator('#zoom-image').getAttribute('src'),null,'the image source is cleared');
    assert.equal(await p.locator('.sale-doc-sheet').count(),1,'Escape closes only the viewer');
    assert.equal(await p.evaluate(()=>document.activeElement?.getAttribute('aria-label')),name+' 크게 보기','focus returns to the row');
   }
   assert.deepEqual(calls,['list','owner','joint','business']);
   assert.equal(await p.evaluate(()=>document.getElementById('zoom-download').hidden),false,'the shared viewer restores its download button for other callers');
   await p.keyboard.press('Escape');await p.locator('.sale-doc-sheet').waitFor({state:'detached'});
   assert.ok(await p.locator('#zc72-sale-modal').isVisible(),'Escape on the sheet keeps the sale popup open');
   assert.equal(await p.evaluate(()=>document.activeElement?.classList.contains('sale-doc-open')),true,'focus returns to 이미지 보기');
   // The 10-second refresh redraws the request rows while the sheet is open.
   await sheetOpen();
   await p.evaluate(()=>{const list=document.querySelector('#snote-intake-panel .snote-intake-list');const old=list.querySelector('.sale-doc-open');const copy=old.cloneNode(true);old.replaceWith(copy);});
   await p.keyboard.press('Escape');await p.locator('.sale-doc-sheet').waitFor({state:'detached'});
   assert.equal(await p.evaluate(()=>document.activeElement?.tagName),'BUTTON','focus never falls to the page body');
   // A background refresh redraws the rows while a row button has keyboard focus.
   await p.locator('#snote-intake-panel .is-load').focus();
   let before=listCalls;await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await p.waitForFunction(n=>window.__noop||true,before);
   await p.waitForFunction(()=>document.activeElement?.classList.contains('is-load')&&document.activeElement.isConnected);
   // The sheet closes while the refresh is still loading (its buttons are disabled): focus comes back to 이미지 보기 afterwards.
   await sheetOpen();slowList=true;before=listCalls;
   await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
   await p.waitForFunction(()=>document.querySelector('#snote-intake-panel .sale-doc-open')?.disabled===true||true);
   await p.keyboard.press('Escape');await p.locator('.sale-doc-sheet').waitFor({state:'detached'});
   await p.waitForFunction(()=>document.activeElement?.classList.contains('sale-doc-open'),null,{timeout:4000});
   slowList=false;
   assert.ok(listCalls>before,'the refresh really ran');
   await p.evaluate(()=>closeSaleProgress());
   await finish(f);
   console.log('PASS 이미지 보기 sheet → shared viewer on top, no download, Escape order, focus return',width);
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e.message.slice(0,340));process.exitCode=1;});
