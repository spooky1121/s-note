'use strict';
// v2.366 mobile vehicle header: no close icon, Back / right swipe close, desktop unchanged. Synthetic data only.
const assert=require('node:assert/strict');
const {chromium}=require('./encar/node_modules/playwright');
const {fixture,setBrowser}=require('./encar/browser-smoke.cjs');
const OPEN='#vehicle-overlay.open',CLOSE='#vehicle-overlay .detail-close';
async function swipe(p,selector,dx,dy,ms=120){
 await p.evaluate(async({selector,dx,dy,ms})=>{
  const target=document.querySelector(selector),r=target.getBoundingClientRect(),x=r.left+Math.min(30,r.width/2),y=r.top+r.height/2,steps=8;
  const fire=(type,cx,cy)=>target.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,composed:true,pointerId:7,pointerType:'touch',isPrimary:true,clientX:cx,clientY:cy}));
  fire('pointerdown',x,y);
  for(let i=1;i<=steps;i++){await new Promise(r=>setTimeout(r,ms/steps));fire('pointermove',x+dx*i/steps,y+dy*i/steps);}
  fire('pointerup',x+dx,y+dy);
 },{selector,dx,dy,ms});
 await p.waitForTimeout(350);
}
async function open(p){await p.evaluate(()=>openVehicle('encar-car-1'));await p.locator(OPEN).waitFor();await p.waitForTimeout(400);}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});setBrowser(browser);
 const results=[];
 try{
  const m=await fixture(390,null,{paymentAccountsRegistered:true}),p=m.page;
  await open(p);
  const look=await p.evaluate(()=>{const c=document.querySelector('#vehicle-overlay .detail-close'),pr=document.querySelector('#vehicle-overlay .vehicle-header-prices'),cs=getComputedStyle(pr),park=getComputedStyle(document.querySelector('#vehicle-overlay .vehicle-parking-field'));
   const order=['#vehicle-title','#design-vehicle-plate','#vehicle-meta','#detail-buy','#detail-parking-location','.design-vehicle-tabs'].map(s=>document.querySelector('#vehicle-overlay '+s).getBoundingClientRect().top);
   return{closeDisplay:getComputedStyle(c).display,closeInDom:c.isConnected,priceBorder:cs.borderTopWidth,priceBackground:cs.backgroundColor,parkingDirection:park.flexDirection,order};});
  assert.equal(look.closeDisplay,'none');assert.equal(look.closeInDom,true);assert.equal(look.priceBorder,'0px');assert.equal(look.priceBackground,'rgba(0, 0, 0, 0)');assert.equal(look.parkingDirection,'row');
  for(let i=1;i<look.order.length;i++)assert(look.order[i]>look.order[i-1],'reading order '+i);
  results.push('mobile header: no close icon, flat prices, reading order');
  await swipe(p,'#vehicle-overlay .vehicle-header',40,0,600);assert(await p.locator(OPEN).isVisible(),'short slow swipe keeps it open');
  assert.equal(await p.evaluate(()=>document.querySelector('#vehicle-overlay .vehicle-detail-frame').style.transform),'');
  await swipe(p,'#vehicle-overlay .vehicle-header',20,160);assert(await p.locator(OPEN).isVisible(),'vertical move keeps it open');
  await swipe(p,'#detail-parking-location',200,0);assert(await p.locator(OPEN).isVisible(),'swipe starting in an input is ignored');
  // fix1: a sideways-scrolling area keeps the gesture even at its left edge.
  await p.evaluate(()=>{const d=document.createElement('div');d.id='fx-scroller';d.style.cssText='overflow-x:auto;width:200px;height:40px';d.innerHTML='<div style="width:900px;height:40px"></div>';document.querySelector('#vehicle-overlay .vehicle-header').append(d);d.scrollLeft=0;});
  await swipe(p,'#fx-scroller',180,0);assert(await p.locator(OPEN).isVisible(),'swipe on a sideways scroller at its left edge is ignored');
  await p.evaluate(()=>document.getElementById('fx-scroller').remove());
  // fix1: a second finger (pinch) cancels the swipe.
  await p.evaluate(async()=>{const t=document.querySelector('#vehicle-overlay .vehicle-header'),r=t.getBoundingClientRect(),x=r.left+30,y=r.top+r.height/2;
   const fire=(type,id,cx,cy,primary)=>t.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:id,pointerType:'touch',isPrimary:primary,clientX:cx,clientY:cy}));
   fire('pointerdown',7,x,y,true);for(let i=1;i<=3;i++){await new Promise(r=>setTimeout(r,15));fire('pointermove',7,x+i*20,y,true);}
   fire('pointerdown',8,x+100,y+60,false);for(let i=4;i<=9;i++){await new Promise(r=>setTimeout(r,15));fire('pointermove',7,x+i*25,y,true);fire('pointermove',8,x+100-i*5,y+60+i*5,false);}
   fire('pointerup',8,x+60,y+100,false);fire('pointerup',7,x+225,y,true);});
  await p.waitForTimeout(350);assert(await p.locator(OPEN).isVisible(),'two-finger gesture never closes');
  assert.equal(await p.evaluate(()=>document.querySelector('#vehicle-overlay .vehicle-detail-frame').style.transform),'','drawer snaps back after a pinch');
  results.push('sideways scroller at left edge and two-finger pinch do not close');
  await swipe(p,'#vehicle-overlay .vehicle-header',180,10);await p.locator(OPEN).waitFor({state:'hidden'});
  assert.equal(await p.evaluate(()=>activeCarId),null);results.push('right swipe closes; short, vertical and input swipes do not');
  await open(p);await p.evaluate(()=>history.back());await p.locator(OPEN).waitFor({state:'hidden',timeout:5000});results.push('Back closes without the icon');
  await open(p);await p.locator('#detail-sell').fill('12,345,678');
  await p.evaluate(()=>{window.__confirms=0;window.snoteConfirm=async()=>{window.__confirms++;return false;};});
  await swipe(p,'#vehicle-overlay .vehicle-header',180,10);
  assert.equal(await p.evaluate(()=>window.__confirms),1,'The swipe uses the close button path, including its unsaved-change question');
  assert.equal(await p.evaluate(()=>document.querySelector('#vehicle-overlay .vehicle-detail-frame').style.transform),'');
  results.push('swipe with unsaved changes asks exactly like the close button');
  await m.context.close();
  const d=await fixture(1280,null,{paymentAccountsRegistered:true}),q=d.page;
  await open(q);assert.notEqual(await q.locator(CLOSE).evaluate(e=>getComputedStyle(e).display),'none');
  await swipe(q,'#vehicle-overlay .vehicle-header',300,0);assert(await q.locator(OPEN).isVisible(),'no swipe close on desktop');
  await q.locator(CLOSE).click();await q.locator(OPEN).waitFor({state:'hidden'});results.push('desktop: close icon and click unchanged, no swipe');
  await d.context.close();
  console.log(results.map(r=>'ok - '+r).join('\n'));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
