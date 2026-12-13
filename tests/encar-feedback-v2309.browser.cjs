'use strict';
// Actual HTML, cloud CAS bridge and Chromium. Every account, vehicle, ad and
// outbound response is synthetic; no production service or customer is used.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('./encar/node_modules/playwright');
const {fixture,setBrowser,finish}=require('./encar/browser-smoke.cjs');
const OUT=process.env.SNOTE_ENCAR_FEEDBACK_ARTIFACTS||'/workspace/work/encar-feedback-v2309/browser';
const CASE=process.env.SNOTE_ENCAR_FEEDBACK_CASE||'all';
const CAR='encar-car-1',OTHER='encar-car-2',PLATE='12가3456',ID='43123456',NEXT='43123457';
const URL_FOR=id=>'https://fem.encar.com/cars/detail/'+id+'?listAdvType=share&adnm=mo_detail_url';
const DIALOG='#snote-encar-id-dialog',ACCEPT=id=>'[data-encar-accept="'+id+'"]',REJECT=id=>'[data-encar-reject="'+id+'"]';
const rows=[],clone=value=>JSON.parse(JSON.stringify(value));fs.mkdirSync(OUT,{recursive:true});
const found=(id=ID,plate=PLATE)=>({ok:true,status:'found',plate,id,provider:'overseas'});
const candidateReply=(ids=[ID,NEXT],source='trust')=>({status:422,body:{ok:false,status:'error',code:'ENCAR_ID_UNVERIFIED',report:{code:'ENCAR_ID_UNVERIFIED',stage:'verification',counts:{searchRequests:7,searchResults:ids.length,candidateIds:ids.length,nativeRequests:source==='tlv'?ids.length:0,verifiedIds:0},checks:source==='tlv'?ids.map(id=>({id,code:'ENCAR_STATE_MISSING',stateShape:'official_page',preloadedMarker:false,nextDataMarker:false})):[],candidates:ids.map(id=>({id,source}))}}});
async function setup(width=1440,{savedCars=null,height=950}={}){
 const f=await fixture(width,savedCars,{lookupUnavailable:true}),p=f.page,state={requests:[],prices:[],replies:[],holds:[],popups:[],navigations:[]};f.ads=state;
 await p.setViewportSize({width,height});f.context.on('page',popup=>state.popups.push(popup));
 await f.context.route('https://fem.encar.com/**',async route=>{const url=new URL(route.request().url());assert.match(url.pathname,/^\/cars\/detail\/[1-9][0-9]{5,11}$/);state.navigations.push(url.href);return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Synthetic advertisement</title><p>Local response only</p>'});});
 await p.route('**/api/encar*',async route=>{
  const req=route.request(),url=new URL(req.url()),body=req.postDataJSON();assert.equal(req.method(),'POST');assert.match(req.headers().authorization||'',/^Bearer /);
  if(url.pathname==='/api/encar-ad-price'){state.prices.push(body);return route.fulfill({status:state.priceReply?200:502,contentType:'application/json',body:JSON.stringify(state.priceReply||{ok:false,code:'ENCAR_UNAVAILABLE'})});}
  assert.equal(url.pathname,'/api/encar-id');assert(Object.keys(body).every(key=>['plate','vin','excludeIds','diagnostic'].includes(key)));state.requests.push(clone(body));
  const reply=state.replies.shift()||{body:found(NEXT,body.plate)};if(reply.hold)await new Promise(resolve=>state.holds.push(resolve));
  try{return await route.fulfill({status:reply.status||200,contentType:'application/json',body:JSON.stringify(reply.body)});}catch(error){if(!reply.hold)throw error;}
 });
 await p.waitForFunction(()=>!!window.SnoteEncarId&&typeof snoteEncarIdBridge.saveLink==='function');
 await p.evaluate(()=>{const S=__encarFixtureState;S.revisions.set('cars:'+S.user.id,__encarFixtureRevision);window.__feedbackWriteAttempts=[];const original=S.client.rpc;S.client.rpc=async function(name,args){if(name==='zc_write_dataset')__feedbackWriteAttempts.push(structuredClone(args));return original.call(this,name,args);};});
 if(savedCars)await p.evaluate(async()=>{persistCars();const result=await zc86Cloud.flush();if(result?.ok!==true)throw Error('Synthetic metadata bootstrap failed');});
 await p.evaluate(async()=>{await closeVehicle({discard:true});navigate('buy');});await p.locator('#list-screen').waitFor({state:'visible'});
 await openCar(p);await p.locator('#vehicle-encar-check:not([disabled])').waitFor();return f;
}
async function openCar(p,id=CAR){await p.evaluate(async id=>{if(document.getElementById('vehicle-overlay').classList.contains('open'))await closeVehicle({discard:true});openVehicle(id);},id);await p.locator('#vehicle-overlay.open').waitFor();}
const snapshot=p=>p.evaluate(()=>({wire:structuredClone(__encarFixtureCars),runtime:structuredClone(cars),writes:structuredClone(__encarFixtureWrites),attempts:structuredClone(__feedbackWriteAttempts),revision:__encarFixtureRevision}));
const saved=(p,id=CAR)=>p.evaluate(id=>{const c=snoteEncarIdBridge.context(id,'detail');return c?snoteEncarIdBridge.saved(c):null;},id);
const rejected=(p,id=CAR)=>p.evaluate(id=>{const c=snoteEncarIdBridge.context(id,'detail');return c?snoteEncarIdBridge.rejectedIds(c):[];},id);
async function lookup(f,reply){if(reply)f.ads.replies.push(reply.body?reply:{body:reply});await f.page.locator('#vehicle-encar-check').click();await f.page.locator(DIALOG).waitFor({state:'visible'});}
async function close(p){await p.locator(DIALOG+' [data-encar-close]').click();await p.locator(DIALOG).waitFor({state:'hidden'});}
async function openStored(f,id=ID){
 const p=f.page,before=await snapshot(p),requests=f.ads.requests.length,prices=f.ads.prices.length,url=p.url(),wait=f.context.waitForEvent('page');
 await p.locator('#vehicle-encar-check').click();const popup=await wait;await popup.waitForURL(URL_FOR(id));assert.equal(await popup.evaluate(()=>opener===null),true,'Direct saved navigation must not expose its opener');assert.equal(await popup.evaluate(()=>document.referrer),'','Direct saved navigation must omit its referrer');
 assert.equal(await p.locator(DIALOG).isVisible(),false,'A saved address must open without the identity confirmation dialog');assert.equal(p.url(),url,'The S-NOTE page stays on its current vehicle');assert.equal(f.ads.requests.length,requests,'Saved navigation must not rediscover');assert.equal(f.ads.prices.length,prices,'Opening the address must not trigger another price query');assert.deepEqual(await snapshot(p),before,'Direct navigation cannot change saved vehicle/link metadata');await popup.close();
}
async function idle(p){await p.waitForFunction(()=>!__encarFixtureState.saving&&!document.querySelector('#snote-encar-id-dialog')?.matches('[aria-busy="true"]'));}
async function geometry(p,width,name){
 const dialog=p.locator(DIALOG),button=dialog.locator('[data-encar-close]');assert.equal(await dialog.getByRole('button',{name:'확인',exact:true}).count(),0);assert.equal(await button.count(),1);assert(await button.isVisible());
 const box=await dialog.boundingBox(),cross=await button.boundingBox();assert(box&&cross);assert(cross.x+cross.width<=box.x+box.width+1);assert(cross.x>=box.x+box.width-65);assert(cross.y>=box.y-1&&cross.y<=box.y+50);assert(cross.width>=24&&cross.height>=24);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 for(const row of await dialog.locator('.snote-encar-candidate-row').all()){
  const yes=row.locator('[data-encar-accept]'),no=row.locator('[data-encar-reject]');if(!await yes.count())continue;
  await yes.scrollIntoViewIfNeeded();const a=await yes.boundingBox(),b=await no.boundingBox();assert(a&&b);assert(a.height>=28&&b.height>=28);assert(a.x+a.width<=b.x+1||b.x+b.width<=a.x+1,'Feedback buttons must not overlap');
 }
 await p.screenshot({path:path.join(OUT,name+'-'+width+'.png')});return{width,dialog:box,close:cross};
}
async function done(f){for(const release of f.ads.holds.splice(0))release();assert.deepEqual(f.requests,[]);assert.deepEqual(f.autoPriceRequests,[]);assert.deepEqual(f.navigations,[]);assert.deepEqual(f.external,[]);await finish(f);}

async function candidateFlow(width){
 const f=await setup(width,{height:width<=390?760:950}),p=f.page;
 try{
  const before=await snapshot(p);await lookup(f,candidateReply([ID,NEXT],'tlv'));await p.locator(DIALOG+' '+ACCEPT(ID)).waitFor();
  const visible=await p.locator('[data-encar-candidates]').innerText();assert(visible.includes('광고 링크를 열어 확인해주세요.'));assert(!visible.includes('차량번호 대조가'));assert(!visible.includes('후보 ID'));assert.equal((await snapshot(p)).writes.length,before.writes.length);assert.equal(await saved(p),null);assert.equal(f.ads.prices.length,0);
  const link=p.locator('[data-encar-candidate-link="'+ID+'"]');assert.equal(await link.getAttribute('href'),URL_FOR(ID));assert.equal(await link.getAttribute('rel'),'noopener noreferrer');assert.equal(await link.getAttribute('target'),'_blank');
  const newTab=f.context.waitForEvent('page');await link.click();const popup=await newTab;await popup.waitForLoadState();assert.equal(new URL(popup.url()).pathname,'/cars/detail/'+ID);await popup.close();assert.equal((await snapshot(p)).writes.length,before.writes.length,'Opening an ad cannot confirm or save it');
  const layout=await geometry(p,width,'candidates');await p.evaluate(()=>__encarFixtureWriteMode='hold');await p.locator(DIALOG+' '+ACCEPT(ID)).evaluate(button=>{button.click();button.click();});await p.waitForFunction(()=>__encarFixtureWriteWaiting);
  assert.equal(await saved(p),null);assert(!((await snapshot(p)).wire[0].encarLinks));assert.equal((await snapshot(p)).attempts.length,before.attempts.length+1,'Duplicate Yes must send one CAS attempt');
  await p.evaluate(()=>{__encarFixtureWriteMode='ok';__encarFixtureReleaseWrite();});await p.waitForFunction(id=>{const c=snoteEncarIdBridge.context('encar-car-1','detail');return c&&snoteEncarIdBridge.saved(c)?.id===id;},ID);await idle(p);
  assert.deepEqual((await snapshot(p)).wire[1],before.wire[1]);assert.equal((await snapshot(p)).wire[0].buy,before.wire[0].buy);assert.equal((await snapshot(p)).wire[0].sell,before.wire[0].sell);assert.equal(await p.locator(DIALOG+' [data-encar-accept],'+DIALOG+' [data-encar-reject]').count(),0,'Acknowledged Yes removes repeated identity feedback');assert.equal(await p.locator(DIALOG+' .snote-encar-link-instruction').isVisible(),false);
  await close(p);await openStored(f);const acceptedWire=(await snapshot(p)).wire;await done(f);
  const fresh=await setup(width,{savedCars:acceptedWire,height:width<=390?760:950});try{await openStored(fresh);assert.equal(fresh.ads.requests.length,0);assert.equal((await saved(fresh.page)).id,ID);await done(fresh);}catch(error){await fresh.context.close().catch(()=>{});throw error;}
  rows.push({name:'TLV unverified candidate manual confirmation, one ACK, saved direct navigation/reload',width,layout});console.log('PASS candidate manual confirmation/reload '+width);
 }catch(error){await p.screenshot({path:path.join(OUT,'failure-candidate-'+width+'.png')}).catch(()=>{});await f.context.close().catch(()=>{});throw error;}
}
async function foundAndReject(){
 const f=await setup(),p=f.page;
 try{
  await lookup(f,found());await p.locator(DIALOG+' '+ACCEPT(ID)).waitFor();assert.equal(await saved(p),null);assert.equal((await snapshot(p)).writes.length,0,'Even a server FOUND waits for Yes');assert.equal(f.ads.prices.length,0);
  const before=await snapshot(p),searches=f.ads.requests.length;await p.evaluate(()=>__encarFixtureWriteMode='hold');await p.locator(DIALOG+' '+REJECT(ID)).evaluate(button=>{button.click();button.click();});await p.waitForFunction(()=>__encarFixtureWriteWaiting);
  assert.equal(await saved(p),null,'An unconfirmed candidate never becomes a selected link while rejection waits for ACK');assert.deepEqual(await rejected(p),[]);assert.equal((await snapshot(p)).attempts.length,before.attempts.length+1);
  await p.evaluate(()=>{__encarFixtureWriteMode='ok';__encarFixtureReleaseWrite();});await p.waitForFunction(id=>snoteEncarIdBridge.rejectedIds(snoteEncarIdBridge.context('encar-car-1','detail')).includes(id),ID);await idle(p);assert.equal(await saved(p),null);assert.equal(f.ads.requests.length,searches,'No must not automatically bill another search');assert.deepEqual((await snapshot(p)).wire[1],before.wire[1]);
  const rejectedWire=(await snapshot(p)).wire;await close(p);await lookup(f,found(NEXT));await p.locator(DIALOG+' '+ACCEPT(NEXT)).waitFor();assert.deepEqual(f.ads.requests.at(-1).excludeIds,[ID]);assert.equal(await p.locator(DIALOG+' '+ACCEPT(ID)).count(),0);assert.equal(await saved(p),null);
  await close(p);await openCar(p,OTHER);await lookup(f,found(ID,'34나5678'));await p.locator(DIALOG+' '+ACCEPT(ID)).waitFor();assert(!f.ads.requests.at(-1).excludeIds?.includes(ID),'Another vehicle must not inherit the first vehicle exclusion');await close(p);await done(f);
  const fresh=await setup(390,{savedCars:rejectedWire,height:760});try{await lookup(fresh,found(NEXT));await fresh.page.locator(DIALOG+' '+ACCEPT(NEXT)).waitFor();assert.deepEqual(fresh.ads.requests[0].excludeIds,[ID]);await done(fresh);}catch(error){await fresh.context.close().catch(()=>{});throw error;}
  rows.push({name:'FOUND manual-only, stored No/ACK/reload/per-car exclusion',passed:true});console.log('PASS found/reject vehicle-scoped persistence');
 }catch(error){await p.screenshot({path:path.join(OUT,'failure-reject.png')}).catch(()=>{});await f.context.close().catch(()=>{});throw error;}
}
async function failedSaveRetry(){
 const f=await setup(),p=f.page;
 try{
  await lookup(f,candidateReply([ID]));await p.locator(DIALOG+' '+ACCEPT(ID)).waitFor();await p.evaluate(()=>__encarFixtureWriteMode='fail');await p.locator(DIALOG+' '+ACCEPT(ID)).click();await p.waitForFunction(()=>__encarFixtureWriteFailures>0&&!__encarFixtureState.saving);await idle(p);assert.equal(await saved(p),null);assert(!((await snapshot(p)).wire[0].encarLinks));
  await p.locator(DIALOG+' '+ACCEPT(ID)+':not([disabled])').waitFor();await p.evaluate(()=>__encarFixtureWriteMode='ok');await p.locator(DIALOG+' '+ACCEPT(ID)).click();await p.waitForFunction(id=>snoteEncarIdBridge.saved(snoteEncarIdBridge.context('encar-car-1','detail'))?.id===id,ID);assert.equal((await snapshot(p)).wire[0].encarLinks.id,ID);assert.equal(f.ads.requests.length,1,'Write retry must reuse the original result');await done(f);
  rows.push({name:'failed ACK preserves explicit retry without rediscovery',passed:true});console.log('PASS explicit failed-ACK retry');
 }catch(error){await f.context.close().catch(()=>{});throw error;}
}
async function separatePriceConfirmation(){
 const f=await setup(),p=f.page,priceWon=13000000;
 try{
  const before=await snapshot(p),plannedBefore=await p.evaluate(()=>snoteEncarIdBridge.plannedPrice(snoteEncarIdBridge.context('encar-car-1','detail')));f.ads.priceReply={ok:true,id:ID,plate:PLATE,source:'encar',priceWon,checkedAt:new Date().toISOString()};
  await lookup(f,found());await p.locator(DIALOG+' '+ACCEPT(ID)).waitFor();assert.equal(f.ads.prices.length,0);await p.locator(DIALOG+' '+ACCEPT(ID)).click();await p.waitForFunction(price=>snoteEncarIdBridge.saved(snoteEncarIdBridge.context('encar-car-1','detail'))?.priceWon===price,priceWon);await idle(p);
  assert.equal(f.ads.prices.length,1);assert.equal((await snapshot(p)).wire[0].sell,before.wire[0].sell,'Confirming an ad saves price metadata without changing the planned amount');assert.equal(f.dialogs.length,0,'Price confirmation waits for the ad-link dialog to close');
  f.answerConfirm(false,/판매예정가를 엔카 광고금액으로 변경하시겠습니까\?/);await close(p);await p.waitForFunction(()=>!document.getElementById('snote-message-dialog')?.open);assert.equal(f.dialogs.length,1);assert.equal((await snapshot(p)).wire[0].sell,before.wire[0].sell,'Cancelling price comparison preserves the planned amount');
  f.answerConfirm(true,/판매예정가를 엔카 광고금액으로 변경하시겠습니까\?/);await p.locator('#snote-encar-price-change').click();await p.waitForFunction(price=>snoteEncarIdBridge.plannedPrice(snoteEncarIdBridge.context('encar-car-1','detail'))===price,priceWon);await idle(p);assert.equal(f.dialogs.length,2);assert.equal(f.ads.prices.length,1,'A fresh checked price should not be fetched again for the separate confirmation');assert.notEqual(plannedBefore,priceWon);assert.deepEqual((await snapshot(p)).wire[1],before.wire[1]);await done(f);
  rows.push({name:'ad Yes preserves separate planned-price confirmation/cancel',passed:true});console.log('PASS separate planned-price confirmation');
 }catch(error){await p.screenshot({path:path.join(OUT,'failure-price.png')}).catch(()=>{});await f.context.close().catch(()=>{});throw error;}
}
async function staleSearch(){
 for(const change of ['close','car','actor']){
  const f=await setup(),p=f.page;
  try{await lookup(f,{body:found(),hold:true});await p.waitForFunction(()=>document.querySelector('#snote-encar-id-dialog')?.open);const holdDeadline=Date.now()+15000;while(!f.ads.holds.length&&Date.now()<holdDeadline)await p.waitForTimeout(10);assert(f.ads.holds.length,'Synthetic lookup should reach its held response');
   if(change==='close')await close(p);else if(change==='car')await openCar(p,OTHER);else await p.evaluate(()=>{__encarFixtureState.user={...__encarFixtureState.user,id:'22222222-2222-4222-8222-222222222222'};SnoteEncarId.sync();});
   f.ads.holds.splice(0).forEach(release=>release());await p.waitForTimeout(450);assert.equal((await snapshot(p)).writes.length,0);assert.equal(await p.locator(DIALOG).isVisible(),false);await done(f);
  }catch(error){await f.context.close().catch(()=>{});throw error;}
 }
 rows.push({name:'close/car/account stale search never writes or restores dialog',passed:true});console.log('PASS stale search contexts');
}
async function readonly(){
 const f=await setup(),p=f.page;let wire;
 try{await p.evaluate(()=>{currentUser={...currentUser,role:'accountant'};__encarFixtureState.members[0].role='accountant';renderVehicle();});await lookup(f,candidateReply([ID]));await p.locator(DIALOG+' '+ACCEPT(ID)).waitFor();assert.equal(await p.locator(DIALOG+' '+ACCEPT(ID)).isDisabled(),true);assert.equal(await p.locator(DIALOG+' '+REJECT(ID)).isDisabled(),true);assert.equal((await snapshot(p)).writes.length,0);assert.equal(await p.locator('[data-encar-candidate-link="'+ID+'"]').getAttribute('href'),URL_FOR(ID));wire=(await snapshot(p)).wire;await close(p);await done(f);
 }catch(error){await f.context.close().catch(()=>{});throw error;}
 wire[0].encarLinks={version:2,plate:PLATE,id:ID,url:URL_FOR(ID),verifiedAt:new Date().toISOString(),priceWon:null,priceCheckedAt:null,priceSource:null};
 const stored=await setup(390,{savedCars:wire});try{await stored.page.evaluate(()=>{currentUser={...currentUser,role:'accountant'};__encarFixtureState.members[0].role='accountant';renderVehicle();});assert.equal(await stored.page.evaluate(()=>snoteEncarIdBridge.canWriteFeedback(snoteEncarIdBridge.context('encar-car-1','detail'))),false);await openStored(stored);assert.equal(stored.ads.requests.length,0);await done(stored);}catch(error){await stored.context.close().catch(()=>{});throw error;}
 rows.push({name:'readonly accountant may inspect candidates and directly open acknowledged saved link without write permission',passed:true});console.log('PASS readonly feedback/direct-link permissions');
}
if(require.main===module)(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});setBrowser(browser);try{
 if(['all','candidates'].includes(CASE))for(const width of [1440,390,320])await candidateFlow(width);
 if(['all','reject'].includes(CASE))await foundAndReject();if(['all','retry'].includes(CASE))await failedSaveRetry();if(['all','price'].includes(CASE))await separatePriceConfirmation();if(['all','stale'].includes(CASE))await staleSearch();if(['all','readonly'].includes(CASE))await readonly();
 fs.writeFileSync(path.join(OUT,'results.json'),JSON.stringify({passed:true,syntheticOnly:true,productionReads:0,productionWrites:0,results:rows},null,2)+'\n');
 }finally{await browser.close();}})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
