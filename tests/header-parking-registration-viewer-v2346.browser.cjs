'use strict';
// Real UI with synthetic accounts/data and a local uploaded image only.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('./encar/node_modules/playwright');
const {fixture,setBrowser,finish}=require('./encar/browser-smoke.cjs');
const OUT=process.env.HEADER_PARKING_VIEWER_OUT||'/workspace/work/registration-sales-v2346/workspace';
fs.mkdirSync(OUT,{recursive:true});const results=[];
const pause=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
const settleAnimations=p=>p.evaluate(()=>Promise.all(document.getAnimations().filter(a=>Number.isFinite(a.effect?.getTiming()?.iterations)).map(a=>a.finished.catch(()=>{}))));
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});setBrowser(browser);
 try{for(const width of[1440,1024,800,390,320]){
  const f=await fixture(width,null,{lookupUnavailable:true}),p=f.page;
  try{
   await p.evaluate(()=>closeVehicle({discard:true}));await pause(p);
   const header=await p.evaluate(()=>{const box=s=>{const e=document.querySelector(s),r=e.getBoundingClientRect();return{x:r.x,right:r.right,width:r.width,center:r.x+r.width/2,visible:e.getClientRects().length>0};};return{header:box('.topbar'),form:box('#snote-global-search'),right:box('.topright'),menu:box('#mobile-menu-trigger'),page:document.documentElement.scrollWidth,width:innerWidth};});
   assert(header.page<=width+1,'No horizontal overflow');
   if(width>760){assert(Math.abs(header.header.center-header.form.center)<=1,'Search is centered within the workspace header');assert(header.form.right<=header.right.x+1,'Search does not overlap profile/calculator');assert(header.form.width>=100);}
   else{assert(header.menu.visible&&header.menu.right<header.form.x,'Mobile menu remains left of search');}
   await p.screenshot({path:path.join(OUT,'header-'+width+'.png')});results.push({case:'header-'+width,geometry:header});
   await p.evaluate(()=>openVehicle(cars[0].id));const parking=p.locator('#detail-parking-location');await parking.waitFor({state:'visible'});await p.locator('#detail-year').focus();
   const style=()=>parking.evaluate(e=>{const s=getComputedStyle(e);return{background:s.backgroundColor,border:s.borderTopColor};});
   const before=await style();assert.equal(before.background,'rgba(0, 0, 0, 0)');assert.equal(before.border,'rgba(0, 0, 0, 0)');
   await parking.focus();assert.equal((await style()).background,'rgb(255, 255, 255)');await parking.fill('B1 A-03');await p.locator('#detail-year').focus();assert.deepEqual(await style(),before);
   assert.equal(await p.evaluate(()=>saveVehicleCosts({closeAfterSave:false})),true);await p.evaluate(()=>hideVehicleSaveSuccess());assert.equal(await p.evaluate(()=>__encarFixtureCars[0].parkingLocation),'B1 A-03');
   await p.evaluate(async()=>{const id=activeCarId;await closeVehicle({discard:true});openVehicle(id);});assert.equal(await parking.inputValue(),'B1 A-03');await p.screenshot({path:path.join(OUT,'parking-'+width+'.png')});results.push({case:'parking-click-edit-save-reopen-'+width,passed:true});
   await finish(f);
  }catch(error){await p.screenshot({path:path.join(OUT,'failure-'+width+'.png')}).catch(()=>{});await f.context.close();throw error;}
 }fs.writeFileSync(path.join(OUT,'results.json'),JSON.stringify({ok:true,syntheticOnly:true,productionWrites:0,results},null,2)+'\n');console.log('PASS '+results.length+' centered-header, and parking groups');}
 finally{await browser.close();}
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
