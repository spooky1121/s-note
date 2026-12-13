'use strict';
// v2.362 manual advertisement entry. Actual index, cloud CAS bridge and Chromium; every account,
// vehicle, advertisement, Google page and HTTP reply is synthetic and served locally.
// Run: CHROMIUM_PATH=/usr/bin/chromium node tests/encar-manual-v2362.browser.cjs
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium}=require('./encar/node_modules/playwright');
const {fixture,setBrowser,finish}=require('./encar/browser-smoke.cjs');
const OUT=process.env.SNOTE_ENCAR_MANUAL_ARTIFACTS||path.join(os.tmpdir(),'snote-encar-manual-v2362');
const CASE=process.env.SNOTE_ENCAR_MANUAL_CASE||'all';
const CAR='encar-car-1',OTHER='encar-car-2',PLATE='12가3456',OTHER_PLATE='34나5678',ID='43123456',NEXT='43123457';
const URL_FOR=id=>'https://fem.encar.com/cars/detail/'+id+'?listAdvType=share&adnm=mo_detail_url';
const GOOGLE='https://www.google.com/search?q='+encodeURIComponent('"'+PLATE+'" 엔카');
const DIALOG='#snote-encar-id-dialog',PANEL=DIALOG+' [data-encar-manual]',INPUT=DIALOG+' [data-encar-manual-input]',OPEN=DIALOG+' [data-encar-manual-open]',ACCEPT=DIALOG+' [data-encar-manual-accept]';
const MESSAGE=DIALOG+' [data-encar-manual-message]',RETRY=DIALOG+' [data-encar-retry]',COPY=DIALOG+' [data-encar-copy-plate]',SEARCH=DIALOG+' [data-encar-google-search]';
const rows=[],clone=value=>JSON.parse(JSON.stringify(value));fs.mkdirSync(OUT,{recursive:true});
const found=(id=ID,plate=PLATE)=>({ok:true,status:'found',plate,id,provider:'overseas'});
const notFound={ok:false,status:'not_found',code:'NOT_FOUND'};

async function setup(width=1440,{savedCars=null,height=950}={}){
 const f=await fixture(width,savedCars,{lookupUnavailable:true}),p=f.page,state={requests:[],prices:[],replies:[],holds:[],popups:[],ads:[],adReferers:[],google:[]};f.ads=state;
 await p.setViewportSize({width,height});f.context.on('page',popup=>state.popups.push(popup));
 await f.context.route('https://fem.encar.com/**',route=>{const url=new URL(route.request().url());assert.match(url.pathname,/^\/cars\/detail\/[1-9][0-9]{5,11}$/);state.ads.push(url.href);state.adReferers.push(route.request().headers().referer||'');return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Synthetic advertisement</title><p>Local response only</p>'});});
 await f.context.route('https://www.google.com/**',route=>{state.google.push({url:route.request().url(),referer:route.request().headers().referer||''});return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Synthetic search</title><p>Local response only</p>'});});
 await p.route('**/api/encar*',async route=>{
  const req=route.request(),url=new URL(req.url()),body=req.postDataJSON();assert.equal(req.method(),'POST');
  if(url.pathname==='/api/encar-ad-price'){state.prices.push(body);return route.fulfill({status:502,contentType:'application/json',body:JSON.stringify({ok:false,code:'ENCAR_UNAVAILABLE'})});}
  assert.equal(url.pathname,'/api/encar-id');state.requests.push(clone(body));
  const reply=state.replies.shift()||{body:notFound};if(reply.hold)await new Promise(resolve=>state.holds.push(resolve));
  try{return await route.fulfill({status:reply.status||200,contentType:'application/json',body:JSON.stringify(reply.body)});}catch(error){if(!reply.hold)throw error;}
 });
 await p.waitForFunction(()=>!!window.SnoteEncarId&&!!window.SnoteEncarAdInput&&typeof snoteEncarIdBridge.saveLink==='function');
 await p.evaluate(()=>{const S=__encarFixtureState;S.revisions.set('cars:'+S.user.id,__encarFixtureRevision);window.__manualWriteAttempts=[];const original=S.client.rpc;S.client.rpc=async function(name,args){if(name==='zc_write_dataset')__manualWriteAttempts.push(structuredClone(args));return original.call(this,name,args);};
  // The panel may only write the clipboard. Any read is recorded as a failure.
  window.__clipboard={writes:[],reads:0,fail:false};Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{if(__clipboard.fail)throw Error('SIMULATED_CLIPBOARD_UNAVAILABLE');__clipboard.writes.push(text);},readText:async()=>{__clipboard.reads++;return '';},read:async()=>{__clipboard.reads++;return [];}}});});
 if(savedCars)await p.evaluate(async()=>{persistCars();const result=await zc86Cloud.flush();if(result?.ok!==true)throw Error('Synthetic metadata bootstrap failed');});
 await p.evaluate(async()=>{await closeVehicle({discard:true});navigate('buy');});await p.locator('#list-screen').waitFor({state:'visible'});
 await openCar(p);await p.locator('#vehicle-encar-check:not([disabled])').waitFor();return f;
}
async function openCar(p,id=CAR){await p.evaluate(async id=>{if(document.getElementById('vehicle-overlay').classList.contains('open'))await closeVehicle({discard:true});openVehicle(id);},id);await p.locator('#vehicle-overlay.open').waitFor();}
const snapshot=p=>p.evaluate(()=>({wire:structuredClone(__encarFixtureCars),writes:structuredClone(__encarFixtureWrites),attempts:structuredClone(__manualWriteAttempts)}));
const saved=(p,id=CAR)=>p.evaluate(id=>{const c=snoteEncarIdBridge.context(id,'detail');return c?snoteEncarIdBridge.saved(c):null;},id);
async function lookup(f,reply){if(reply)f.ads.replies.push(reply.body?reply:{body:reply});await f.page.locator('#vehicle-encar-check').click();await f.page.locator(DIALOG).waitFor({state:'visible'});}
async function held(f){const deadline=Date.now()+15000;while(!f.ads.holds.length&&Date.now()<deadline)await f.page.waitForTimeout(10);assert(f.ads.holds.length,'Synthetic lookup should reach its held response');}
async function close(p){await p.locator(DIALOG+' [data-encar-close]').evaluate(button=>button.scrollIntoView({block:'nearest'}));await p.locator(DIALOG+' [data-encar-close]').click();await p.locator(DIALOG).waitFor({state:'hidden'});}
async function idle(p){await p.waitForFunction(()=>!__encarFixtureState.saving&&!document.querySelector('#snote-encar-id-dialog')?.matches('[aria-busy="true"]'));}
async function popupFrom(f,action,url){const wait=f.context.waitForEvent('page');await action();const popup=await wait;await popup.waitForURL(url);await popup.waitForLoadState();return popup;}
async function isolated(popup,f){if(f)assert(f.ads.adReferers.every(value=>value===''),'No Referer header reaches the advertisement');assert.equal(await popup.evaluate(()=>opener===null),true,'New tab must not expose its opener');assert.equal(await popup.evaluate(()=>document.referrer),'','New tab must omit its referrer');}
async function done(f){for(const release of f.ads.holds.splice(0))release();assert.deepEqual(f.requests,[]);assert.deepEqual(f.autoPriceRequests,[]);assert.deepEqual(f.navigations,[]);assert.equal(await f.page.evaluate(()=>__clipboard.reads),0,'Clipboard must never be read');await finish(f);}
async function guarded(f,name,body){try{await body();}catch(error){await f.page.screenshot({path:path.join(OUT,'failure-'+name+'.png')}).catch(()=>{});await f.context.close().catch(()=>{});throw error;}}

// ① First screen during a held search: plate, copy, Google, one field, disabled open, layout.
async function firstScreen(width){
 const height=width<=390?640:950,f=await setup(width,{height}),p=f.page;
 await guarded(f,'first-'+width,async()=>{
  await lookup(f,{body:found(),hold:true});await held(f);
  await p.locator(PANEL).waitFor({state:'visible'});
  assert.equal(await p.locator(DIALOG+' [data-encar-manual-plate]').textContent(),PLATE);
  assert.equal(await p.locator(OPEN).isDisabled(),true,'Nothing to open before input');assert.equal(await p.locator(RETRY).isVisible(),false,'Retry waits for failure or manual switch');
  assert.equal(await p.locator(INPUT).getAttribute('inputmode'),'url');assert.equal(f.ads.google.length,0,'Loading the dialog sends nothing to Google');assert.equal(f.ads.ads.length,0);
  assert.match(await p.locator(DIALOG+' [data-encar-google-note]').textContent(),/Google로 전송/);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'No horizontal overflow');
  const dialog=await p.locator(DIALOG).boundingBox();
  for(const selector of [COPY,SEARCH,OPEN,INPUT]){
   await p.locator(selector).scrollIntoViewIfNeeded();const box=await p.locator(selector).boundingBox(),frame=await p.locator(DIALOG).boundingBox();assert(box&&frame);
   assert(box.height>=44,selector+' needs a 44px touch target ('+box.height+')');assert(box.x>=frame.x-1&&box.x+box.width<=frame.x+frame.width+1,selector+' must stay inside the dialog');
   assert(box.y>=0&&box.y+box.height<=height+1,selector+' must be reachable inside the viewport');
  }
  await p.locator(DIALOG).evaluate(element=>element.scrollTop=0);const cross=await p.locator(DIALOG+' [data-encar-close]').boundingBox(),frame=await p.locator(DIALOG).boundingBox();
  assert(cross&&cross.width>=24&&cross.y>=0&&cross.x+cross.width<=frame.x+frame.width+1&&cross.x>=frame.x+frame.width-65,'Close stays at the top-right and reachable');
  await p.screenshot({path:path.join(OUT,'first-screen-'+width+'.png')});
  // Copy writes only the plate; a clipboard failure falls back to selecting the plate text.
  await p.locator(COPY).click();await p.waitForFunction(()=>__clipboard.writes.length===1);assert.deepEqual(await p.evaluate(()=>__clipboard.writes),[PLATE]);assert.match(await p.locator(DIALOG+' [data-encar-copy-status]').textContent(),/복사했습니다/);
  await p.evaluate(()=>{__clipboard.fail=true;});await p.locator(COPY).click();await p.waitForFunction(()=>/선택|복사/.test(document.querySelector('#snote-encar-id-dialog [data-encar-copy-status]').textContent)&&getSelection().toString().length>0);assert.equal(await p.evaluate(()=>getSelection().toString()),PLATE);
  await close(p);assert.equal((await snapshot(p)).writes.length,0);await done(f);
  rows.push({name:'first screen: plate/copy/Google/field/close reachable, no load-time sends',width,dialog});console.log('PASS first screen '+width);
 });
}

// ② Google search only on click, exact query, isolated tab.
async function googleSearch(){
 const f=await setup(390,{height:760}),p=f.page;
 await guarded(f,'google',async()=>{
  await lookup(f,notFound);await p.locator(RETRY+':visible').waitFor();assert.equal(f.ads.google.length,0);
  const popup=await popupFrom(f,()=>p.locator(SEARCH).click(),GOOGLE);assert.equal(popup.url(),GOOGLE);await isolated(popup);
  assert.equal(f.ads.google.length,1);assert.equal(f.ads.google[0].url,GOOGLE,'Only the plate and the Encar keyword are sent');assert.equal(f.ads.google[0].referer,'','No referrer reaches Google');await popup.close();
  assert.equal((await snapshot(p)).writes.length,0);await close(p);await done(f);
  rows.push({name:'explicit Google search: click-only, plate+keyword, no opener/referrer',passed:true});console.log('PASS Google search link');
 });
}

// ③ Strict field, manual switch during a held search, re-confirm after edits, one CAS write, direct reopen.
async function manualFlow(width){
 const f=await setup(width,{height:width<=390?760:950}),p=f.page;
 await guarded(f,'manual-'+width,async()=>{
  const before=await snapshot(p);await lookup(f,{body:found(NEXT),hold:true});await held(f);
  for(const [value,code] of [['https://fem.encar.com.example/cars/detail/'+ID,/엔카 공식/],['https://user@fem.encar.com/cars/detail/'+ID,/사용자 정보/],['http://fem.encar.com/cars/detail/'+ID,/https/],['https://fem.encar.com/cars/detail/'+ID+'?carid='+NEXT,/서로 다른/],['12345',/6~12자리/]]){
   await p.locator(INPUT).fill(value);await p.locator(MESSAGE).filter({hasText:code}).waitFor();assert.equal(await p.locator(OPEN).isDisabled(),true,value+' must not be openable');
  }
  await p.locator(INPUT).fill('[엔카] 합성 차량 https://www.encar.com/dc/dc_cardetailview.do?pageid=dc_carsearch&carid='+ID);await p.locator(OPEN+':not([disabled])').waitFor();
  assert.equal(f.ads.popups.length,0,'Typing an address never opens a tab');assert.equal(f.ads.ads.length,0);assert.equal((await snapshot(p)).writes.length,before.writes.length,'Typing an address never saves');assert.equal(await p.locator(ACCEPT).isVisible(),false);
  const popup=await popupFrom(f,()=>p.locator(OPEN).click(),URL_FOR(ID));assert.equal(popup.url(),URL_FOR(ID),'Only the rebuilt official address opens');await isolated(popup,f);await popup.close();
  // The held automatic reply arrives late and must not replace the manual choice.
  for(const release of f.ads.holds.splice(0))release();await p.waitForTimeout(400);
  assert.equal(await p.locator(DIALOG+' [data-encar-accept="'+NEXT+'"]').count(),0,'Late automatic result is ignored');assert.equal(await p.locator(DIALOG+' [data-encar-error-details]').isVisible(),false);assert.equal(await p.locator(DIALOG).getAttribute('aria-busy'),null);
  await p.locator(ACCEPT+':not([disabled])').waitFor();assert.match(await p.locator(DIALOG+' [data-encar-manual-confirm-text]').textContent(),new RegExp(PLATE));assert.equal(await p.locator(RETRY).isVisible(),true,'Manual switch offers another search');
  // Editing the address hides the confirmation until the new advertisement is opened.
  await p.locator(INPUT).fill(NEXT);await p.locator(ACCEPT).waitFor({state:'hidden'});await p.locator(INPUT).fill(ID);assert.equal(await p.locator(ACCEPT).isVisible(),false,'Returning to the old ID still needs a fresh open');
  const again=await popupFrom(f,()=>p.locator(OPEN).click(),URL_FOR(ID));assert.equal(again.url(),URL_FOR(ID));await again.close();
  assert.equal(await saved(p),null);await p.evaluate(()=>__encarFixtureWriteMode='hold');await p.locator(ACCEPT).evaluate(button=>{button.click();button.click();});await p.waitForFunction(()=>__encarFixtureWriteWaiting);
  assert.equal((await snapshot(p)).attempts.length,before.attempts.length+1,'Double confirmation sends one CAS attempt');assert.equal(await p.locator(INPUT).isDisabled(),true,'Field is locked while saving');assert.equal(await saved(p),null,'Nothing is shown as saved before the server ACK');
  await p.evaluate(()=>{__encarFixtureWriteMode='ok';__encarFixtureReleaseWrite();});await p.waitForFunction(id=>snoteEncarIdBridge.saved(snoteEncarIdBridge.context('encar-car-1','detail'))?.id===id,ID);await idle(p);
  const after=await snapshot(p),record=after.wire.find(car=>car.id===CAR).encarLinks;assert.deepEqual(Object.keys(record).sort(),['id','plate','priceCheckedAt','priceSource','priceWon','url','verifiedAt','version'].sort(),'Existing v2 storage shape');assert.equal(record.url,URL_FOR(ID));assert.equal(record.version,2);
  assert.deepEqual(after.wire.find(car=>car.id===OTHER),before.wire.find(car=>car.id===OTHER),'Other vehicles are untouched');assert.equal(await p.locator(PANEL).isVisible(),false,'Saved advertisement hides the manual helper');assert.equal(await p.locator(DIALOG+' [data-encar-ad-link]').getAttribute('href'),URL_FOR(ID));
  await close(p);const requests=f.ads.requests.length,direct=await popupFrom(f,()=>p.locator('#vehicle-encar-check').click(),URL_FOR(ID));assert.equal(direct.url(),URL_FOR(ID));await isolated(direct);await direct.close();assert.equal(f.ads.requests.length,requests,'Saved link keeps one-click direct open without a search');assert.equal(await p.locator(DIALOG).isVisible(),false);
  await done(f);rows.push({name:'strict field, manual switch over held search, re-confirm, single ACK, direct reopen',width});console.log('PASS manual flow '+width);
 });
}

// ④ Bridge rules: manual needs confirmed:true; excluded and other-vehicle IDs are refused.
async function bridgeRules(){
 let wire;{const f=await setup(),p=f.page;await guarded(f,'bridge-seed',async()=>{wire=(await snapshot(p)).wire;await done(f);});}
 const other=wire.find(car=>car.id===OTHER);other.encarLinks={version:2,plate:OTHER_PLATE,id:NEXT,url:URL_FOR(NEXT),verifiedAt:new Date().toISOString(),priceWon:null,priceCheckedAt:null,priceSource:null};
 wire.find(car=>car.id===CAR).encarLookupFeedback={version:1,plate:PLATE,excludedIds:[ID]};
 const f=await setup(1440,{savedCars:wire}),p=f.page;
 await guarded(f,'bridge',async()=>{
  const before=await snapshot(p);assert.deepEqual(await p.evaluate(()=>snoteEncarIdBridge.rejectedIds(snoteEncarIdBridge.context('encar-car-1','detail'))),[ID],'Synthetic exclusion is active');
  const attempt=value=>p.evaluate(async value=>{try{await snoteEncarIdBridge.saveLink(snoteEncarIdBridge.context('encar-car-1','detail'),value);return 'saved';}catch(error){return error.code;}},value);
  assert.equal(await attempt({id:'43999999',plate:PLATE,provider:'manual'}),'INVALID_DATA','manual without confirmed:true is refused');
  assert.equal(await attempt({id:NEXT,plate:PLATE,provider:'manual',confirmed:true}),'LINKED_ELSEWHERE','ID linked to another vehicle is refused');
  assert.equal(await attempt({id:ID,plate:PLATE,provider:'manual',confirmed:true}),'INVALID_DATA','Excluded ID cannot be revived by manual entry');
  assert.equal((await snapshot(p)).attempts.length,before.attempts.length,'Refusals send no CAS write');assert.equal(await saved(p),null);
  await lookup(f,notFound);await p.locator(RETRY+':visible').waitFor();
  await p.locator(INPUT).fill('https://fem.encar.com/cars/detail/'+NEXT);await p.locator(MESSAGE).filter({hasText:'다른 차량'}).waitFor();assert.equal(await p.locator(OPEN).isDisabled(),true);
  await p.locator(INPUT).fill(ID);await p.locator(MESSAGE).filter({hasText:'제외한 광고'}).waitFor();assert.equal(await p.locator(OPEN).isDisabled(),true);
  await p.locator(INPUT).fill('43999999');await p.locator(OPEN+':not([disabled])').waitFor();assert.equal((await snapshot(p)).writes.length,before.writes.length);
  await close(p);await done(f);rows.push({name:'bridge: confirmed manual only, exclusions and other-vehicle IDs refused without writes',passed:true});console.log('PASS bridge manual rules');
 });
}

// ⑤ Read-only accountant: may copy and search, cannot type, open or save.
async function readonly(){
 const f=await setup(390,{height:760}),p=f.page;
 await guarded(f,'readonly',async()=>{
  await p.evaluate(()=>{currentUser={...currentUser,role:'accountant'};__encarFixtureState.members[0].role='accountant';renderVehicle();});
  await lookup(f,notFound);await p.locator(PANEL).waitFor({state:'visible'});await p.locator(DIALOG+' [data-encar-manual-readonly]').waitFor({state:'visible'});
  assert.equal(await p.locator(INPUT).isDisabled(),true);assert.equal(await p.locator(OPEN).isDisabled(),true);assert.equal(await p.locator(COPY).isDisabled(),false);assert.equal(await p.locator(SEARCH).isDisabled(),false);
  const attempt=await p.evaluate(async()=>{try{await snoteEncarIdBridge.saveLink(snoteEncarIdBridge.context('encar-car-1','detail'),{id:'43999999',plate:'12가3456',provider:'manual',confirmed:true});return 'saved';}catch(error){return error.code;}});assert.equal(attempt,'FORBIDDEN');
  assert.equal((await snapshot(p)).writes.length,0);await close(p);await done(f);
  rows.push({name:'read-only accountant keeps copy/search, cannot enter or save',passed:true});console.log('PASS read-only manual panel');
 });
}

// ⑥ Failure → retry (single request on double click); vehicle/account changes close without writes.
async function retryAndStale(){
 const f=await setup(),p=f.page;
 await guarded(f,'retry',async()=>{
  await lookup(f,notFound);await p.locator(RETRY+':visible').waitFor();assert.equal(f.ads.requests.length,1);
  f.ads.replies.push({body:found(ID),hold:true});await p.locator(RETRY).evaluate(button=>{button.click();button.click();});await held(f);await p.waitForTimeout(200);
  assert.equal(f.ads.requests.length,2,'Double retry sends one new search');assert.equal(await p.locator(DIALOG).isVisible(),true);assert.equal(await p.locator(RETRY).isVisible(),false,'Retry hides while searching');
  for(const release of f.ads.holds.splice(0))release();await p.locator(DIALOG+' [data-encar-accept="'+ID+'"]').waitFor();assert.equal(await p.locator(PANEL).isVisible(),true,'Unconfirmed automatic result keeps the manual helper');
  await close(p);
  for(const change of ['car','actor']){
   await lookup(f,notFound);await p.locator(RETRY+':visible').waitFor();await p.locator(INPUT).fill(NEXT);const popup=await popupFrom(f,()=>p.locator(OPEN).click(),URL_FOR(NEXT));await popup.close();await p.locator(ACCEPT+':not([disabled])').waitFor();
   if(change==='car')await openCar(p,OTHER);else await p.evaluate(()=>{__encarFixtureState.user={...__encarFixtureState.user,id:'22222222-2222-4222-8222-222222222222'};SnoteEncarId.sync();});
   await p.locator(DIALOG).waitFor({state:'hidden'});assert.equal((await snapshot(p)).writes.length,0,change+' change cannot save the pending manual link');
   if(change==='car')await openCar(p,CAR);
  }
  await done(f);rows.push({name:'retry after failure (one request), unconfirmed auto keeps helper, car/account change closes without write',passed:true});console.log('PASS retry and stale contexts');
 });
}

// ① Tab blocked or failing: no confirmation, no save, search untouched; then a real tab works.
async function blockedTab(width){
 const f=await setup(width,{height:width<=390?760:950}),p=f.page;
 await guarded(f,'blocked-'+width,async()=>{
  const before=await snapshot(p);await lookup(f,{body:found(NEXT),hold:true});await held(f);
  await p.locator(INPUT).fill(ID);await p.locator(OPEN+':not([disabled])').waitFor();
  // Reproduces the reported Chrome: window.open returns null and page link clicks are cancelled.
  await p.evaluate(()=>{window.__realOpen=window.open;window.__openCalls=0;document.addEventListener('click',event=>{if(event.target?.closest?.('a'))event.preventDefault();},true);});
  for(const mode of ['null','throw','closed']){
   await p.evaluate(mode=>{window.open=function(){__openCalls++;if(mode==='throw')throw Error('SIMULATED_POPUP_FAILURE');return mode==='closed'?{closed:true,close(){}}:null;};},mode);
   const pages=f.context.pages().length,calls=await p.evaluate(()=>__openCalls);await p.locator(OPEN).click();
   assert.equal(await p.evaluate(()=>__openCalls),calls+1,'Opening is attempted inside the click');await p.waitForTimeout(150);
   assert.equal(f.context.pages().length,pages,mode+': no tab exists');assert.equal(f.ads.ads.length,0);
   assert.match(await p.locator(DIALOG+' [role="status"]').first().textContent(),/새 탭을 열지 못했습니다/,mode+': blocked guidance');assert.doesNotMatch(await p.locator(DIALOG).innerText(),/열었습니다/);
   assert.equal(await p.locator(ACCEPT).isVisible(),false,mode+': no confirmation without a tab');assert.equal(await p.locator(OPEN).isDisabled(),false,mode+': retry stays available');
   await p.locator(ACCEPT).evaluate(button=>button.click());await p.waitForTimeout(100);
   assert.equal((await snapshot(p)).attempts.length,before.attempts.length,mode+': hidden confirmation cannot save');assert.equal(await saved(p),null);
   assert.equal(f.ads.holds.length,1,mode+': the automatic search is not cancelled by a failed open');assert.equal(await p.locator(DIALOG).getAttribute('aria-busy'),'true');
  }
  // Google search uses the same verified opening.
  await p.evaluate(()=>{window.open=()=>null;});await p.locator(SEARCH).click();await p.waitForTimeout(150);assert.equal(f.ads.google.length,0);assert.match(await p.locator(DIALOG+' [role="status"]').first().textContent(),/새 탭을 열지 못했습니다/);
  // Normal Chrome: a real tab, isolated from S-NOTE, with no opener and no referrer.
  await p.evaluate(()=>{window.open=window.__realOpen;});
  const popup=await popupFrom(f,()=>p.locator(OPEN).click(),URL_FOR(ID));await isolated(popup,f);assert.equal(f.ads.adReferers.length,1);
  assert.equal(await popup.evaluate(()=>{try{return window.opener===null&&history.length>=1;}catch{return false;}}),true);await popup.close();
  await p.locator(ACCEPT+':not([disabled])').waitFor();assert.match(await p.locator(DIALOG).innerText(),/직접 확인/);assert.doesNotMatch(await p.locator(DIALOG).innerText(),/자동.{0,6}(검증|확인)했/,'No claim of automatic verification');
  // Any edit, even retyping the same ID, requires another open and confirmation.
  for(const value of [ID,' '+ID,ID]){await p.locator(INPUT).fill(value);await p.locator(ACCEPT).waitFor({state:'hidden'});assert.equal(await p.locator(OPEN).isDisabled(),false);}
  await p.locator(INPUT).press('End');await p.locator(INPUT).press('Space');await p.locator(INPUT).press('Backspace');assert.equal(await p.locator(ACCEPT).isVisible(),false,'Keyboard edit back to the same ID still needs a fresh open');
  assert.equal((await snapshot(p)).attempts.length,before.attempts.length);
  const reopened=await popupFrom(f,()=>p.locator(OPEN).click(),URL_FOR(ID));await isolated(reopened,f);await reopened.close();await p.locator(ACCEPT+':not([disabled])').waitFor();
  await p.locator(ACCEPT).click();await p.waitForFunction(id=>snoteEncarIdBridge.saved(snoteEncarIdBridge.context('encar-car-1','detail'))?.id===id,ID);await idle(p);
  assert.equal((await snapshot(p)).attempts.length,before.attempts.length+1,'Exactly one save after the verified open and explicit confirmation');
  await close(p);await done(f);rows.push({name:'blocked/failed/closed tab: no confirmation or save; real tab isolated; any edit re-confirms',width});console.log('PASS blocked and normal tab '+width);
 });
}

if(require.main===module)(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});setBrowser(browser);try{
 if(['all','first'].includes(CASE))for(const width of [1440,390,320])await firstScreen(width);
 if(['all','google'].includes(CASE))await googleSearch();
 if(['all','blocked'].includes(CASE))for(const width of [390,320])await blockedTab(width);
 if(['all','manual'].includes(CASE))for(const width of [1440,320])await manualFlow(width);
 if(['all','bridge'].includes(CASE))await bridgeRules();
 if(['all','readonly'].includes(CASE))await readonly();
 if(['all','retry'].includes(CASE))await retryAndStale();
 fs.writeFileSync(path.join(OUT,'results.json'),JSON.stringify({passed:true,syntheticOnly:true,productionReads:0,productionWrites:0,results:rows},null,2)+'\n');
 }finally{await browser.close();}})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
