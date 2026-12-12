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
   await p.evaluate(async()=>{await closeVehicle({discard:true});openAutoRegistration();});
   await p.route('**/api/ocr',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({ok:true,engine:'google-vision',fields:{plate:'123가4567',model:'합성 등록증 차량',year:'2024',vin:'KMHXX00XXEU000001',registrationFormat:'DN8N-J35',manufactureYearMonth:'2020-03'}})}));
   const image=await p.evaluate(()=>{const c=document.createElement('canvas');c.width=800;c.height=1100;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,800,1100);x.fillStyle='#234';x.font='40px sans-serif';x.fillText('SYNTHETIC REGISTRATION',70,120);x.strokeRect(60,170,680,800);return c.toDataURL('image/png').split(',')[1];});
   await p.locator('#zc-auto-reg-file').setInputFiles({name:'synthetic-registration.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});await p.locator('#zc-auto-reg-preview').waitFor({state:'visible'});await p.locator('#zc-auto-reg-drop').click();
   await p.waitForFunction(()=>document.getElementById('zoom-overlay').dataset.imageState==='ready');
   assert.equal(await p.locator('#snote201-image-zoom').isVisible(),false,'Original upload uses the same image viewer as other menus');await settleAnimations(p);
   const rail=await p.evaluate(()=>{const ids=['zoom-print','zoom-download','zoom-close'],b=ids.map(id=>{const r=document.getElementById(id).getBoundingClientRect();return{id,x:r.x,right:r.right,y:r.y,height:r.height};});return{b,hit:ids.every(id=>{const e=document.getElementById(id),r=e.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===e;})};});assert(rail.hit);assert(Math.max(...rail.b.map(x=>x.y))-Math.min(...rail.b.map(x=>x.y))<2);
   await p.screenshot({path:path.join(OUT,'registration-original-'+width+'.png')});await p.locator('#zoom-close').click();await p.locator('#zoom-overlay').waitFor({state:'hidden'});assert(await p.locator('#zc-auto-reg-preview').isVisible());
   await p.locator('#zc-auto-reg-drop').click();await p.waitForFunction(()=>document.getElementById('zoom-overlay').dataset.imageState==='ready');await p.evaluate(()=>snote201DeleteImage());await p.locator('#zoom-overlay').waitFor({state:'hidden'});assert.equal(await p.locator('#zoom-image').getAttribute('src'),null,'Removing the upload cancels the viewer');
   results.push({case:'registration-common-viewer-actions-and-upload-removal-'+width,passed:true,rail});await finish(f);
  }catch(error){await p.screenshot({path:path.join(OUT,'failure-'+width+'.png')}).catch(()=>{});await f.context.close();throw error;}
 }fs.writeFileSync(path.join(OUT,'results.json'),JSON.stringify({ok:true,syntheticOnly:true,productionWrites:0,results},null,2)+'\n');console.log('PASS '+results.length+' centered-header, parking and registration viewer groups');}
 finally{await browser.close();}
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
