'use strict';
// Real application navigation and popup-history; all accounts/messages are synthetic.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('./encar/node_modules/playwright');
const {backend,boot}=require('./normal-login.browser.cjs');
const {install,menu,settle}=require('./friends-messages-ui-v2316.browser.cjs');
const OUT=process.env.SNOTE_MOBILE_MESSAGES_DIR||'/workspace/work/mobile-ui-v2345/messages/page';fs.mkdirSync(OUT,{recursive:true});
const D='#snote-friends-messages',A='22222222-2222-4222-8222-222222222222',checks=[];
const pass=(name,data={})=>{checks.push({name,...data});console.log('PASS '+name);};
async function depth(p,n){await p.waitForFunction(n=>(history.state?.snoteMobilePopup?.depth||0)===n,n);}
async function geometry(p,width,height){
 const value=await p.locator(D).evaluate(e=>{const r=e.getBoundingClientRect(),b=e.querySelector(':scope>.sm-navigation'),br=b.getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height,overflow:e.scrollWidth>e.clientWidth+1,docOverflow:document.documentElement.scrollWidth>innerWidth+1,arrow:getComputedStyle(b.querySelector('svg')).display,radius:getComputedStyle(e).borderRadius,border:getComputedStyle(e).borderWidth,shadow:getComputedStyle(e).boxShadow,back:{x:br.x,y:br.y,w:br.width,h:br.height,classes:b.className,style:b.getAttribute('style'),width:getComputedStyle(b).width,transition:getComputedStyle(b).transition},atBack:document.elementFromPoint(br.x+br.width/2,br.y+br.height/2)?.closest('button')===b};});
 assert.equal(value.x,0);assert.equal(value.y,0);assert.equal(value.w,width);assert.equal(value.h,height);assert.equal(value.radius,'0px');assert.equal(value.border,'0px');assert.equal(value.shadow,'none');assert.equal(value.overflow,false);assert.equal(value.docOverflow,false);assert.notEqual(value.arrow,'none');assert.equal(value.back.w,44,JSON.stringify(value));assert.equal(value.back.h,44,JSON.stringify(value));assert.equal(value.atBack,true);return value;
}
async function run(browser,width){
 const state=backend(),f=await boot(browser,state,'mobile-messages-page-'+width,{width}),p=f.page;
 try{
  await f.login();await f.ready();await settle(p);await install(p);await p.evaluate(()=>navigate('buy'));await p.waitForFunction(()=>route==='buy'&&history.state?.snoteNavigation?.page==='buy');
  await menu(p,width,'messages');await depth(p,1);assert.equal(await p.locator(D).getAttribute('data-mobile-page'),'true');assert.equal(await p.locator(D+' > .sm-navigation').getAttribute('aria-label'),'이전 화면으로 돌아가기');
  const list=await geometry(p,width,950);assert.equal(await p.evaluate(()=>route),'buy');await p.screenshot({path:path.join(OUT,'list-'+width+'.png')});pass('full-screen list and tappable top-right back '+width,{geometry:list});
  await p.locator(D+' .sm-contact[data-peer-id="'+A+'"]').click();await p.waitForFunction(()=>document.querySelectorAll('#snote-friends-messages .sm-message').length===2);await depth(p,1);
  assert.equal(await p.locator(D+' > .sm-navigation').getAttribute('aria-label'),'대화 목록으로 돌아가기');assert.equal(await p.locator(D+' .sm-chat-back').isVisible(),false);assert.equal(await p.locator(D+' > .sm-header').isVisible(),false);await geometry(p,width,950);
  await p.locator(D+' .sm-composer textarea').fill('다시 돌아와도 유지할 대화 초안');await p.screenshot({path:path.join(OUT,'thread-'+width+'.png')});
  await p.locator(D+' > .sm-navigation').click();await p.waitForFunction(()=>!document.querySelector('#snote-friends-messages').dataset.conversation);assert.equal(await p.locator(D).evaluate(e=>e.open),true);assert.equal(await p.evaluate(()=>document.activeElement.matches('#snote-friends-messages > .sm-navigation')),true,'Back must not summon the search keyboard');assert.equal(await p.evaluate(()=>route),'buy');await depth(p,1);
  await p.locator(D+' .sm-contact[data-peer-id="'+A+'"]').click();assert.equal(await p.locator(D+' .sm-composer textarea').inputValue(),'다시 돌아와도 유지할 대화 초안');pass('top-right back returns to list and preserves matching draft '+width);
  await p.evaluate(()=>history.back());await p.waitForFunction(()=>!!document.querySelector('#snote-friends-messages')&&!document.querySelector('#snote-friends-messages').dataset.conversation);await depth(p,1);assert.equal(await p.evaluate(()=>route),'buy');
  await p.evaluate(()=>history.back());await p.waitForFunction(()=>!document.querySelector('#snote-friends-messages'));await depth(p,0);assert.equal(await p.evaluate(()=>route),'buy');assert.equal(await p.evaluate(()=>history.state?.snoteNavigation?.page),'buy');
  await p.evaluate(()=>history.forward());await depth(p,0);assert.equal(await p.locator(D).count(),0);assert.equal(await p.evaluate(()=>route),'buy');pass('browser Back steps thread/list/workspace and Forward remains inert '+width);
  const opened=await p.evaluate(A=>SnoteFriendsMessages.open('messages',{bridge:snoteFriendsMessagesBridge,friendId:A}),A);assert.equal(opened,true);await p.waitForFunction(()=>document.querySelectorAll('#snote-friends-messages .sm-message').length===2);await depth(p,1);await geometry(p,width,950);pass('notification-style peer shortcut opens full-screen thread '+width);
  await p.setViewportSize({width,height:640});const short=await geometry(p,width,640);await p.screenshot({path:path.join(OUT,'short-thread-'+width+'.png')});
  const compose=await p.locator(D+' .sm-composer').boundingBox();assert(compose.y+compose.height<=640,'Composer must fit short viewport');pass('short mobile viewport keeps composer inside page '+width,{geometry:short});
  if(width===390){
   await p.setViewportSize({width:1440,height:950});await p.waitForFunction(()=>!document.querySelector('#snote-friends-messages').hasAttribute('data-mobile-page'));assert.equal(await p.locator(D+' > .sm-navigation').getAttribute('aria-label'),'친구와 메세지 닫기');assert.equal(await p.locator(D+' > .sm-navigation').getAttribute('data-back'),null);const r=await p.locator(D).boundingBox();assert.equal(r.width,900);assert.equal(r.height,720);await p.screenshot({path:path.join(OUT,'desktop-popup-1440.png')});
   await p.setViewportSize({width,height:640});await p.waitForFunction(()=>document.querySelector('#snote-friends-messages').dataset.mobilePage==='true');await geometry(p,width,640);pass('responsive transition restores original desktop popup and mobile page');
  }
  await p.locator(D+' > .sm-navigation').click();await p.locator(D+' > .sm-navigation').click();await p.waitForFunction(()=>!document.querySelector('#snote-friends-messages'));await depth(p,0);assert.equal(await p.evaluate(()=>route),'buy');assert.equal(await p.evaluate(()=>__socialUI.calls.filter(c=>c.action==='send').length),0);pass('explicit page back returns to original workspace without writes '+width);
  await f.finish();
 }catch(error){await p.screenshot({path:path.join(OUT,'failure-'+width+'.png')}).catch(()=>{});await p.context().close();throw error;}
}
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});try{for(const width of [390,320])await run(browser,width);fs.writeFileSync(path.join(OUT,'validation.json'),JSON.stringify({ok:true,checks,syntheticAuthMessages:true,productionMessagesSent:0},null,2)+'\n');}finally{await browser.close();}})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
