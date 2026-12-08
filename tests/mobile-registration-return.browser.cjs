'use strict';
// Real registration controls/history; synthetic accounts and local HTTP fixtures only.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('./encar/node_modules/playwright');
const {fixture,setBrowser}=require('./encar/browser-smoke.cjs');
const out=process.env.SNOTE_REGISTRATION_RETURN_ARTIFACTS||'/workspace/work/mobile-registration-return-v2315';
fs.mkdirSync(out,{recursive:true});
async function settled(page){
 await page.waitForFunction(()=>!document.getElementById('overlay').classList.contains('open')&&!history.state?.snoteMobilePopup);
}
async function assertPurchase(page,query,scroll){
 assert.equal(await page.evaluate(()=>route),'buy');
 assert.equal(await page.evaluate(()=>history.state?.snoteNavigation?.page),'buy');
 assert.equal(await page.locator('#list-query').inputValue(),query);
 assert(Math.abs(await page.evaluate(()=>scrollY)-scroll)<2,'Closing registration must preserve purchase scroll');
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});setBrowser(browser);
 const results=[];
 try{
  for(const width of [390,320,1440]){
   const f=await fixture(width),p=f.page;
   try{
    await p.evaluate(()=>closeVehicle({discard:true}));await p.waitForFunction(()=>!history.state?.snoteMobilePopup);
    await p.evaluate(()=>{snote220RefreshTaxonomy=async()=>true;});
    if(width<=760){await p.locator('#mobile-menu-trigger').click();await p.locator('#mobile-drawer-nav button[onclick*="buy"]').first().click();}
    else await p.evaluate(()=>navigate('buy'));
    await p.waitForFunction(()=>route==='buy'&&history.state?.snoteNavigation?.page==='buy'&&!history.state?.snoteMobilePopup);
    await p.evaluate(()=>{const sample=cars[0];cars=Array.from({length:30},(_,i)=>({...sample,id:'registration-hold-'+i,model:'가상 검증 차량 '+i,plate:'12가'+String(1000+i),purchaseAt:todayLocal()}));renderCars();});
    await p.locator('#list-query').evaluate(input=>{input.value='검증';input.dispatchEvent(new Event('input',{bubbles:true}));});await p.waitForTimeout(100);assert.equal(await p.locator('#list-query').inputValue(),'검증');
    await p.evaluate(()=>scrollTo(0,400));const scroll=await p.evaluate(()=>scrollY);assert(scroll>0);
    for(const [withoutNavigation,delay,mode]of width<=760?[[false,0,'x'],[false,0,'escape'],[false,0,'back'],[true,100,'x'],[true,250,'escape'],[true,1400,'x']]:[[false,0,'x'],[false,0,'escape']]){
     if(withoutNavigation)await p.evaluate(()=>{if(!window.__registrationNavigation){__registrationNavigation=window.navigation;Object.defineProperty(window,'navigation',{value:undefined,configurable:true});}});
     await p.locator('#snote92-buy-manual').evaluate(button=>button.click());await p.locator('#overlay.open').waitFor();
     if(width<=760)await p.waitForFunction(()=>history.state?.snoteMobilePopup?.depth===1);
     await p.evaluate(delay=>{window.__registrationGo=history.go.bind(history);window.__registrationGoCalls=0;history.go=delta=>{__registrationGoCalls++;if(delay)setTimeout(()=>__registrationGo(delta),delay);else __registrationGo(delta);};},delay);
     if(mode==='x')await p.locator('#overlay .snote-popup-close').click();
     else if(mode==='escape')await p.keyboard.press('Escape');
     else await p.evaluate(()=>history.back());
     await settled(p);await p.waitForTimeout(180);await assertPurchase(p,'검증',scroll);
     const calls=await p.evaluate(()=>__registrationGoCalls);
     if(delay)assert.equal(calls,1,'Legacy browsers must queue only one history traversal until popstate');
     await p.evaluate(()=>{history.go=__registrationGo;});
     results.push({width,withoutNavigation,delay,mode,route:'buy',query:'검증',scroll,goCalls:calls});
    }
    if(width<=760){
     // If another Back supersedes a cancelled internal go, its popstate is the
     // completion signal; the controller must never issue timer-driven Back.
     await p.locator('#snote92-buy-manual').evaluate(button=>button.click());await p.waitForFunction(()=>history.state?.snoteMobilePopup?.depth===1);
     await p.evaluate(()=>{__registrationGo=history.go.bind(history);__registrationGoCalls=0;history.go=delta=>{__registrationGoCalls++;if(__registrationGoCalls>1)__registrationGo(delta);};});
     await p.locator('#overlay .snote-popup-close').click();await p.locator('#overlay.open').waitFor({state:'hidden'});await p.waitForTimeout(1100);
     assert.equal(await p.evaluate(()=>__registrationGoCalls),1,'A cancelled or slow go must not poll with additional Back calls');
     await p.evaluate(()=>history.back());await settled(p);await assertPurchase(p,'검증',scroll);
     await p.evaluate(()=>{history.go=__registrationGo;});
     results.push({width,withoutNavigation:true,mode:'superseding-popstate',route:'buy',goCalls:1});
    }
    assert.equal(await p.evaluate(()=>__encarFixtureWrites.length),0);
    assert.deepEqual(f.errors,[]);assert.deepEqual(f.unexpectedDialogs,[]);
    await p.screenshot({path:path.join(out,'purchase-held-'+width+'.png')});
   }finally{await f.context.close();}
  }
  fs.writeFileSync(path.join(out,'validation.json'),JSON.stringify({ok:true,checks:results,noProductionRequests:true,noVehicleWrites:true},null,2));
  console.log('PASS '+results.length+' mobile/desktop registration close, Back, delayed legacy history and superseding popstate checks');
 }finally{await browser.close();}
})().catch(error=>{console.error(error.stack||error);process.exitCode=1});
