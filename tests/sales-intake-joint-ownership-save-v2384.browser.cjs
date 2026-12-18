'use strict';
// Actual dealer intake loader, sales save builder and document resolver.
// Only synthetic in-memory customer rows and intercepted API responses are used.
const {chromium}=require('./encar/node_modules/playwright');
const {fixture,setBrowser,finish}=require('./encar/browser-smoke.cjs');
const assert=require('node:assert/strict');
const signature={version:1,strokes:[[[.1,.2],[.8,.7]]]};
const receipt={children:'two',business:'cash',privacyConsent:true,insuranceConfirmed:true,delegationConfirmed:true,cashConfirmed:true,consentVersion:'receipt-v1'};
const now=new Date().toISOString();
const source={id:'44444444-4444-4444-8444-444444444444',phone:'01012345678',status:'submitted',hasRrn:false,canonicalApplied:false,
 createdAt:now,expiresAt:now,submittedAt:now,revokedAt:null,submission:{name:'합성 공동명의 고객',phone:'01012345678',addressBase:'합성시 시험로 1',sameAddress:true,signature,signedAt:now,receiptDetails:receipt}};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});setBrowser(browser);
 try{
  for(const choice of [false,true,undefined]){
   const f=await fixture(390,null,{lookupUnavailable:true}),p=f.page,item=structuredClone(source);let rows=[item];
   if(typeof choice==='boolean')item.submission.jointOwnership=choice;
   const prior=typeof choice==='boolean'?!choice:true;
   await f.context.route('https://encar-smoke.example/api/customer-intake',route=>{
    const request=route.request(),body=request.postDataJSON();assert.equal(body.action,'list');assert.ok(request.headers().authorization);
    return route.fulfill({json:{ok:true,requests:rows}});
   });
   await p.evaluate(({prior,signature,receipt})=>{
    window.__jointSaved={id:currentUser.username+':'+activeCarId,ownerId:currentUser.username,carId:activeCarId,name:'합성 공동명의 고객',phone:'01012345678',addressBase:'합성시 기존 주소',sameAddress:true,
     jointOwnership:prior,customerSignature:signature,customerSignatureSignedAt:'2026-11-01T00:00:00Z',intakeSource:{requestId:'previous-synthetic-request',submittedAt:'2026-11-01T00:00:00Z'},receiptDetails:receipt};
    window.__jointWrites=[];zc72ReadCar=async()=>structuredClone(__jointSaved);zc72Write=async record=>{__jointSaved=structuredClone(record);__jointWrites.push(structuredClone(record));};
    window.snoteNotify=async()=>{};delete document.getElementById('zc72-sale-modal').dataset.snoteHistoryDirty;
    return openSaleProgress();
   },{prior,signature,receipt});
   await p.waitForFunction(id=>window.snoteIntakeSignatureForSave?.({ownerId:currentUser.username,carId:zc72SaleCarId,name:document.getElementById('zc72-name').value,phone:document.getElementById('zc72-phone').value})?.intakeSource?.requestId===id,item.id);
   const selected=await p.evaluate(()=>snoteIntakeSignatureForSave({ownerId:currentUser.username,carId:zc72SaleCarId,name:document.getElementById('zc72-name').value,phone:document.getElementById('zc72-phone').value}));
   assert.equal(Object.hasOwn(selected,'jointOwnership'),typeof choice==='boolean');
   if(typeof choice==='boolean')assert.equal(selected.jointOwnership,choice);
   assert.equal(await p.evaluate(()=>__jointSaved.jointOwnership),prior,'Importing cannot overwrite the existing canonical customer');
   assert.equal(await p.evaluate(()=>saleProgressContract({preventDefault(){}},'save')),true);
   const saved=await p.evaluate(()=>__jointSaved);assert.equal(saved.jointOwnership,choice??prior);assert.equal(saved.intakeSource.requestId,item.id);
   assert.deepEqual(saved.receiptDetails,receipt);assert.deepEqual(saved.customerSignature,signature);
   const resolved=await p.evaluate(()=>snoteResolveDocumentCustomer({...__jointSaved,customerSignature:undefined,jointOwnership:!__jointSaved.jointOwnership}));
   assert.equal(resolved.jointOwnership,typeof choice==='boolean'?choice:!saved.jointOwnership,'Only a modern matched source contributes a new boolean');
   assert.equal(await p.evaluate(()=>snoteIntakeSignatureForSave({...__jointSaved,name:'다른 합성 고객'})),null,'An unrelated customer cannot claim the signed ownership choice');
   await p.evaluate(()=>{document.getElementById('zc72-sale-form').dispatchEvent(new Event('reset',{bubbles:true}));});
   assert.equal(await p.evaluate(()=>snoteIntakeSignatureForSave(__jointSaved)),null,'Reset clears the selected ownership proof');
   rows=[];
   await p.evaluate(async()=>{closeSaleProgress();delete document.getElementById('zc72-sale-modal').dataset.snoteHistoryDirty;await openSaleProgress();});
   await p.locator('.snote-intake-empty').waitFor();
   await p.locator('#zc73-address-detail').fill('합성 주소만 수정');
   assert.equal(await p.evaluate(()=>saleProgressContract({preventDefault(){}},'save')),true);
   assert.equal(await p.evaluate(()=>__jointSaved.jointOwnership),choice??prior,'An ordinary dealer edit preserves the saved ownership choice');
   assert.equal(await p.evaluate(()=>__jointWrites.length),2);
   await p.evaluate(()=>closeSaleProgress());await finish(f);
   console.log('PASS actual dealer import/save/resolver and ordinary edit preserve joint ownership '+String(choice));
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
