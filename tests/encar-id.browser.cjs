'use strict';
// Real application/CAS/Chromium with synthetic auth, ads and owner datasets only.
// No provider, SMS, production database or real vehicle data is contacted.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('./encar/node_modules/playwright');
const {fixture,setBrowser,finish}=require('./encar/browser-smoke.cjs');
const OUT=process.env.ENCAR_ID_ARTIFACT_DIR||'/workspace/work/encar-saved-v2159/browser';fs.mkdirSync(OUT,{recursive:true});
const SCENARIO=process.env.ENCAR_SAVED_TEST_SCENARIO||'all';
const WIDTHS=process.env.ENCAR_ID_TEST_WIDTHS?process.env.ENCAR_ID_TEST_WIDTHS.split(',').map(Number):[1440,390];
const CAR='encar-car-1',OTHER_CAR='encar-car-2',PLATE='12가3456',SECOND='34나5678',ID='43123456';
const URL_FOR=id=>'https://fem.encar.com/cars/detail/'+id+'?listAdvType=share&adnm=mo_detail_url';
const dialog=p=>p.locator('#snote-encar-id-dialog');
const found=(id=ID,plate=PLATE,provider='overseas')=>({ok:true,status:'found',plate,id,provider});
const results=[];
async function until(p,check,message,ms=15000){const end=Date.now()+ms;while(Date.now()<end){if(await check())return;await p.waitForTimeout(20);}assert.fail(message);}
async function setup(width=1440,{savedCars=null,wireKRW=false,manualMessages=false}={}){
 const f=await fixture(width,savedCars,{lookupUnavailable:true,manualMessages}),p=f.page;
 const state={ids:[],probes:[],prices:[],idReplies:[],priceReplies:[],holds:[],legacy:[],popups:[],navigations:[],priceWon:12000000};f.ads=state;
 f.context.on('page',popup=>state.popups.push(popup));
 await f.context.route('https://fem.encar.com/**',async route=>{
  const url=new URL(route.request().url());assert.match(url.pathname,/^\/cars\/detail\/[1-9][0-9]{5,11}$/);assert.equal(url.search,'?listAdvType=share&adnm=mo_detail_url');state.navigations.push(url.href);
  await route.fulfill({contentType:'text/html;charset=utf-8',body:'<!doctype html><title>합성 광고</title><p>외부 요청 없는 엔카 광고 응답</p>'});
 });
 await p.route('**/api/encar*',async route=>{
  const req=route.request(),url=new URL(req.url()),body=req.postDataJSON();
  if(!['/api/encar-id','/api/encar-ad-price'].includes(url.pathname)){state.legacy.push(url.pathname);return route.fulfill({status:410,contentType:'application/json',body:'{"ok":false,"code":"RETIRED"}'});}
  assert.equal(req.method(),'POST');assert.match(req.headers()['content-type'],/^application\/json/);assert.equal(req.headers().authorization,'Bearer '+await p.evaluate(()=>__encarFixtureSession.access_token));
  assert([PLATE,SECOND].includes(body.plate),'Only the fixture vehicle plate may be queried');
  let reply;
  if(url.pathname==='/api/encar-id'){if(Object.hasOwn(body,'diagnostic')){assert.deepEqual(Object.keys(body).sort(),['diagnostic','plate']);assert.equal(body.diagnostic,'simple');state.probes.push(body);}else{assert.deepEqual(Object.keys(body),['plate']);state.ids.push(body);}reply=state.idReplies.shift();assert(reply,'Every discovery or explicit diagnostic must have an explicit synthetic response');}
  else{assert.deepEqual(Object.keys(body).sort(),['id','plate']);assert.match(body.id,/^[1-9][0-9]{5,11}$/);state.prices.push(body);reply=state.priceReplies.shift()||{body:{ok:true,id:body.id,plate:body.plate,priceWon:state.priceWon,checkedAt:new Date().toISOString(),source:'encar'}};}
  if(reply.hold)await new Promise(resolve=>state.holds.push({path:url.pathname,release:resolve}));
  try{await route.fulfill({status:reply.status||200,contentType:reply.contentType||'application/json',headers:reply.headers||{},body:typeof reply.rawBody==='string'?reply.rawBody:JSON.stringify(reply.body)});}catch(error){if(!reply.hold)throw error;}
 });
 await p.waitForFunction(()=>!!window.SnoteEncarId&&typeof snoteEncarIdBridge.saveLink==='function'&&typeof snoteEncarIdBridge.saved==='function');
 // The shared fixture hydrates an authoritative revision-zero dataset without
 // performing the normal cloud read. Supply that read receipt, not a mutation.
 await p.evaluate(()=>{const S=__encarFixtureState;S.revisions.set('cars:'+S.user.id,__encarFixtureRevision);});
 if(wireKRW){
  await p.evaluate(async()=>{
   await closeVehicle({discard:true});const S=__encarFixtureState,wire=structuredClone(__encarFixtureCars);
   wire[0]={...wire[0],moneyUnit:'KRW',buy:10000000,sell:12000000,costs:{performanceInspection:123457,purchaseFee:2},repairItems:[{memo:'합성 원본 수리',amount:3}]};
   __encarFixtureCars=wire;__encarFixtureRevision=1;cars=normalizedCars(wire,currentUser.username);
   localStorage.setItem(carsStoreKey(currentUser.username),JSON.stringify(wire));S.revisions.set('cars:'+S.user.id,1);S.queue.clear();openVehicle('encar-car-1');
  });
 }
 if(savedCars){
  await p.evaluate(async()=>{persistCars();const result=await zc86Cloud.flush();if(result?.ok!==true)throw Error('Synthetic saved dataset bootstrap failed');renderCars();renderVehicle();});
 }
 await buy(p);await reopen(p);
 await p.locator('#vehicle-encar-check:not([disabled])').waitFor();return f;
}
async function clean(f){
 assert.deepEqual(f.ads.legacy,[],'Retired resolver/auto-price/OCR endpoints must not be invoked');
 assert.deepEqual(f.requests,[]);assert.deepEqual(f.autoPriceRequests,[]);assert.deepEqual(f.navigations,[]);
 assert.equal(f.ads.idReplies.length,0,'Every queued discovery response must be consumed');assert.equal(f.ads.priceReplies.length,0,'Every queued price response must be consumed');
 for(const hold of f.ads.holds.splice(0))hold.release();await finish(f);
}
async function snapshot(p){return p.evaluate(()=>({runtime:structuredClone(cars),wire:structuredClone(__encarFixtureCars),writes:structuredClone(__encarFixtureWrites),revision:__encarFixtureRevision,pending:__encarFixtureState.queue.size}));}
async function saved(p,id=CAR){return p.evaluate(id=>{const context=snoteEncarIdBridge.context(id,'detail');return context?snoteEncarIdBridge.saved(context):null;},id);}
async function awaitSaved(p,id=ID){await p.waitForFunction(({car,id})=>{const context=snoteEncarIdBridge.context(car,'detail');return context&&snoteEncarIdBridge.saved(context)?.id===id;},{car:CAR,id});return saved(p);}
async function lookup(f,reply=found()){
 const envelope=reply&&['body','rawBody','contentType','headers'].some(key=>Object.hasOwn(reply,key));
 f.ads.idReplies.push(envelope?reply:{body:reply});await f.page.locator('#vehicle-encar-check').click();await dialog(f.page).waitFor({state:'visible'});
}
async function assertFound(p,id=ID){
 await p.locator('#snote-encar-id-dialog [data-encar-ad-id]').filter({hasText:id}).waitFor();
 const link=dialog(p).locator('[data-encar-ad-link]');assert.equal(await link.getAttribute('href'),URL_FOR(id));assert.equal(await link.textContent(),URL_FOR(id));assert.equal(await link.getAttribute('target'),'_blank');assert.equal(await link.getAttribute('rel'),'noopener noreferrer');
 assert.equal(await dialog(p).locator('[data-encar-error-details]').isVisible(),false);
}
async function closeID(p){await dialog(p).getByRole('button',{name:'확인',exact:true}).click();await dialog(p).waitFor({state:'hidden'});}
async function awaitPrice(p,amount){
 await p.waitForFunction(amount=>{const context=snoteEncarIdBridge.context('encar-car-1','detail');return context&&snoteEncarIdBridge.saved(context)?.priceWon===amount;},amount);
 assert.match(await p.locator('#snote-encar-ad-price').textContent(),new RegExp(amount.toLocaleString('en-US')));
}
async function openSaved(f,selector='#vehicle-encar-check',id=ID){
 const before=f.ads.ids.length,opened=f.context.waitForEvent('page');await (typeof selector==='string'?f.page.locator(selector):selector).click();const popup=await opened;await popup.waitForURL(URL_FOR(id));assert.equal(await popup.evaluate(()=>opener===null),true,'The explicitly clicked saved advertisement must have no opener');assert.equal(f.ads.ids.length,before,'A saved-link click must not repeat GLOAR discovery');await popup.close();return popup;
}
async function buy(p){await p.evaluate(async()=>{await closeVehicle({discard:true});navigate('buy');});await p.locator('#list-screen').waitFor({state:'visible'});}
const icon=(p,id=CAR)=>p.locator('#list-screen .snote-list-encar[data-encar-id-car="'+id+'"]');
async function visibleIcon(p,id=CAR){
 let link=icon(p,id).filter({visible:true}).first();
 if(!await link.count()){
  const menu=p.locator('#list-mobile [data-registration-car-id="'+id+'"] details.snote-workflow-actions');
  if(await menu.count()&&!await menu.evaluate(element=>element.open))await menu.locator('summary').click();
  link=icon(p,id).filter({visible:true}).first();
 }
 await link.waitFor({state:'visible'});return link;
}
async function reopen(p,id=CAR){await p.evaluate(async id=>{if(document.getElementById('vehicle-overlay').classList.contains('open'))await closeVehicle({discard:true});openVehicle(id);},id);}
async function discovery(width){
 const f=await setup(width),p=f.page,s=f.ads;try{
  const original=await snapshot(p);await buy(p);assert.equal(await icon(p,CAR).count(),0);assert.equal(await icon(p,OTHER_CAR).count(),0,'Unsearched vehicles must have no Encar icon');await reopen(p);
  await p.evaluate(()=>__encarFixtureWriteMode='hold');await lookup(f);await p.waitForFunction(()=>__encarFixtureWriteWaiting);
  assert.equal(await saved(p),null,'An optimistic link must not be usable before the server ACK');assert.equal(await icon(p).count(),0,'Pending metadata cannot publish the purchase-list icon');assert.equal(s.popups.length,0,'First discovery must retain the explicit result link instead of navigating');
  await p.evaluate(()=>{__encarFixtureWriteMode='ok';__encarFixtureReleaseWrite();});await assertFound(p);const record=await awaitSaved(p);
  assert.equal(record.plate,PLATE);assert.equal(record.url,URL_FOR(ID));assert.equal(record.version,2);assert((await icon(p).count())>0);await awaitPrice(p,12000000);await closeID(p);
  const written=await snapshot(p);assert.equal(written.wire[0].encarLinks.id,ID);assert.equal(written.wire[0].encarLinks.url,URL_FOR(ID));assert.deepEqual(written.wire[1],original.wire[1],'Link/price metadata updates must preserve sibling rows');assert.equal(written.runtime[0].sell,12000000);
  const priceRequests=s.prices.length;await openSaved(f);assert.equal(s.ids.length,1);assert.equal(s.prices.length,priceRequests,'A fresh cached advertised amount avoids a repeated browser price request');
  await p.screenshot({path:path.join(OUT,'saved-detail-'+width+'.png')});await buy(p);assert.equal(await icon(p,OTHER_CAR).count(),0);await openSaved(f,await visibleIcon(p));assert.equal(s.prices.length,priceRequests,'A list link click must not fetch or modify prices');
  if(await p.locator('#list-screen').getAttribute('data-vehicle-view')!=='cards')await p.locator('#snote-vehicle-view-switch').click();await p.waitForFunction(()=>document.getElementById('list-screen').dataset.vehicleView==='cards');await openSaved(f,await visibleIcon(p));await p.screenshot({path:path.join(OUT,'saved-cards-'+width+'.png')});
  const wire=(await snapshot(p)).wire;await clean(f);
  const restored=await setup(width,{savedCars:wire});try{assert.equal((await saved(restored.page)).id,ID);const before=(await snapshot(restored.page)).writes.length;await openSaved(restored);assert.equal(restored.ads.ids.length,0,'A new browser must reuse persisted server metadata');assert.equal((await snapshot(restored.page)).writes.length,before,'Reusing a fresh saved link must not create another vehicle mutation');await clean(restored);}catch(error){await restored.context.close().catch(()=>{});throw error;}
  results.push({name:'discovery/saved link/list/cards/reload',width,passed:true});console.log('PASS '+width+' first discovery waits for DB ACK; saved detail/list/card links open directly with no opener, no rediscovery, correct persisted metadata and sibling preservation');
 }catch(error){await p.screenshot({path:path.join(OUT,'failure-discovery-'+width+'.png')}).catch(()=>{});await f.context.close().catch(()=>{});throw error;}
}
async function comparison(width,{wireKRW=false}={}){
 const f=await setup(width,{wireKRW}),p=f.page,s=f.ads;try{
  const original=await snapshot(p);s.priceWon=54900000;await p.locator('#detail-extra').fill('아직 저장하지 않은 설명');f.answerConfirm(false,/변경하시겠습니까/);
  await lookup(f);await assertFound(p);await awaitPrice(p,54900000);await closeID(p);await until(p,()=>f.dialogs.filter(d=>d.type==='confirm'&&/변경하시겠습니까/.test(d.message)).length===1,'The current advertised amount must be compared with the planned price');
  let state=await snapshot(p);assert.equal(state.runtime[0].sell,12000000,'Cancel must preserve planned price');assert.equal(await p.locator('#detail-sell').inputValue(),'12,000,000');assert.equal(await p.locator('#detail-extra').inputValue(),'아직 저장하지 않은 설명');
  assert.equal(await p.locator('#snote-encar-advertisement').evaluate(panel=>[panel,...panel.children].filter(node=>!node.hidden).every(node=>{const r=node.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1;})),true,'Advertisement amount and price change control must stay inside the viewport');await p.screenshot({path:path.join(OUT,'price-comparison-'+width+'-'+(wireKRW?'KRW':'legacy')+'.png')});
  assert.equal(await p.locator('#snote-encar-price-refresh').count(),0,'The advertised-price row omits the extra refresh button');const before=state.writes.length;f.answerConfirm(true,/변경하시겠습니까/);await p.locator('#snote-encar-price-change').click();await p.waitForFunction(()=>cars[0].sell===54900000&&!snoteVehicleSaveTask);await until(p,async()=>(await snapshot(p)).writes.length===before+1,'Accept must make exactly one isolated sale-price write');
  state=await snapshot(p);assert.equal(state.wire[0].sell,wireKRW?54900000:5490,'The raw storage price must preserve its original won/legacy denomination');assert.equal(state.wire[0].moneyUnit,wireKRW?'KRW':undefined);assert.equal(state.wire[0].buy,original.wire[0].buy);assert.deepEqual(state.wire[0].costs,original.wire[0].costs);assert.deepEqual(state.wire[0].repairItems,original.wire[0].repairItems);assert.deepEqual(state.wire[1],original.wire[1]);assert.equal(state.wire[0].extra,original.wire[0].extra,'An ad-price confirmation must not commit another unsaved field');assert.equal(await p.locator('#detail-extra').inputValue(),'아직 저장하지 않은 설명');assert.equal(await p.locator('#detail-sell').inputValue(),'54,900,000');await until(p,()=>f.notifications.some(item=>item.tone==='success'&&/저장되었습니다/.test(item.message)),'The successful price change must be announced');assert.match(await p.locator('#snote-encar-ad-price').textContent(),/54,900,000/);
  await p.screenshot({path:path.join(OUT,'price-'+width+'-'+(wireKRW?'KRW':'legacy')+'.png')});await clean(f);results.push({name:'price comparison/cancel/accept/raw unit isolation',width,wireKRW,passed:true});console.log('PASS '+width+' '+(wireKRW?'KRW':'legacy')+' advertised price remains integer won; cancellation is read-only; confirmation saves only sell and preserves drafts, sibling data and original wire units');
 }catch(error){await p.screenshot({path:path.join(OUT,'failure-price-'+width+'-'+wireKRW+'.png')}).catch(()=>{});await f.context.close().catch(()=>{});throw error;}
}
async function failures(){
 for(const mode of ['fail','lost-response']){
  const f=await setup(),p=f.page;try{
   await p.evaluate(mode=>__encarFixtureWriteMode=mode,mode);await lookup(f);await dialog(p).locator('[data-encar-id-loading]').waitFor({state:'hidden'});assert.equal(await saved(p),null,'Unacknowledged metadata cannot become an active saved link');assert.equal(await icon(p).count(),0);assert.equal(f.ads.popups.length,0);assert.equal(f.ads.prices.length,0,'An unconfirmed link must not trigger a price request');
   await closeID(p);await p.evaluate(async()=>{__encarFixtureWriteMode='ok';const result=await zc86Cloud.flush();if(result?.ok!==true)throw Error('Synthetic retry reconciliation failed');renderCars();});await awaitSaved(p);assert((await icon(p).count())>0,'An explicitly reconciled server ACK can publish the recovered link');if(mode==='lost-response')assert.equal((await snapshot(p)).writes.length,1,'A lost ACK must reconcile the committed snapshot without duplicate writes');
   await clean(f);results.push({name:'unacknowledged metadata and recovery',mode,passed:true});
  }catch(error){await p.screenshot({path:path.join(OUT,'failure-write-'+mode+'.png')}).catch(()=>{});await f.context.close().catch(()=>{});throw error;}
 }
 const f=await setup(),p=f.page,s=f.ads;try{
  s.priceReplies.push({status:429,body:{ok:false,code:'UPSTREAM_RATE_LIMITED',error:'PRIVATE_PROVIDER_ERROR'}});await lookup(f);await assertFound(p);await awaitSaved(p);await closeID(p);await until(p,()=>s.prices.length===1,'Price request must have been attempted');await p.waitForFunction(()=>document.getElementById('snote-encar-ad-price').textContent==='엔카 광고가 확인 필요');assert.equal(await p.locator('#snote-encar-price-refresh').count(),0,'The extra price refresh control is removed');assert(!((await p.locator('#snote-encar-advertisement').textContent()).includes('PRIVATE_PROVIDER_ERROR')));assert.equal((await snapshot(p)).runtime[0].sell,12000000);await openSaved(f);assert.equal(s.ids.length,1,'A price-service restriction must not force GLOAR rediscovery');await clean(f);results.push({name:'price failure preserves saved navigation',passed:true});
 }catch(error){await f.context.close().catch(()=>{});throw error;}
}
async function diagnostics(){
 const f=await setup(),p=f.page,s=f.ads;try{
  const original=(await snapshot(p)).wire;
  for(const item of [
   {status:200,body:{ok:false,status:'not_found',code:'NOT_FOUND',error:'PRIVATE_PROVIDER_TEXT'},hidden:true},
   {status:503,body:{ok:false,status:'not_found',code:'NOT_FOUND',error:'PRIVATE_PROVIDER_TEXT'},source:/확인되지 않음/,message:'서버에 오류가 있습니다. 잠시후 다시 시도해주세요.',headers:{'X-Snote-Request-Id':'a1111111-1111-4111-8111-111111111111','X-Snote-Lookup-Stage':'lookup','X-Snote-Duration-Ms':'1234'},expectedDiagnostic:true},
   {status:200,body:{ok:false,code:'NOT_FOUND',error:'PRIVATE_PROVIDER_TEXT'},source:/확인되지 않음/},
   {status:502,body:{ok:false,code:'GLOAR_INPUT_UNCONFIRMED',error:'PRIVATE_PROVIDER_TEXT'},source:/GLOAR/,message:'서버에 오류가 있습니다. 잠시후 다시 시도해주세요.'},
   {status:429,body:{ok:false,code:'UPSTREAM_RATE_LIMITED',error:'PRIVATE_PROVIDER_TEXT'},source:/Cloudflare/},
   {status:429,body:{ok:false,code:'BROWSER_DAILY_LIMIT',error:'PRIVATE_PROVIDER_TEXT'},source:/Cloudflare/},
   {status:502,body:{ok:false,code:'AUTH_UNAVAILABLE',error:'PRIVATE_PROVIDER_TEXT'},source:/S-NOTE/},
   {status:502,body:{ok:false,code:'<img src=x onerror=alert(1)> PRIVATE_TOKEN_123',error:'PRIVATE_PROVIDER_TEXT'},source:/확인되지 않음/}
  ]){
   await lookup(f,item);await dialog(p).locator('[data-encar-id-loading]').waitFor({state:'hidden'});assert.equal(await dialog(p).locator('[data-encar-ad-link]').getAttribute('href'),null);assert.equal(await dialog(p).locator('[data-encar-ad-id]').textContent(),'');const text=await dialog(p).innerText();assert(!/PRIVATE_PROVIDER_TEXT|PRIVATE_TOKEN_123|onerror/.test(text));assert.equal(await dialog(p).locator('img[src="x"]').count(),0);
   if(item.hidden)assert.equal(await dialog(p).locator('[data-encar-error-details]').isVisible(),false);else{assert.match(await dialog(p).locator('[data-encar-error-source]').textContent(),item.source);if(item.expectedDiagnostic){assert.match(await dialog(p).locator('[data-encar-error-request]').textContent(),/a1111111-1111-4111-8111-111111111111/);assert.match(await dialog(p).locator('[data-encar-error-duration]').textContent(),/1.23초/);assert.match(await dialog(p).locator('[data-encar-error-stage]').textContent(),/외부 광고 조회/);}if(item.message)await until(p,()=>f.notifications.some(value=>value.message===item.message),'The shared notification popup must display the fixed error message');}
   await closeID(p);
  }
  for(const bad of [found('<img src=x onerror=alert(1)>'),found(ID,SECOND),found(ID,PLATE,'trust')]){await lookup(f,bad);await dialog(p).locator('[data-encar-id-loading]').waitFor({state:'hidden'});assert.equal(await saved(p),null);await closeID(p);}
  assert.deepEqual((await snapshot(p)).wire,original);assert.equal((await snapshot(p)).writes.length,0);assert.equal(s.prices.length,0);await clean(f);results.push({name:'fixed failure diagnostics and malformed response rejection',passed:true});console.log('PASS bounded GLOAR diagnostics, unknown/private text sanitization, wrong plate/provider/ID rejection and failed-search read-only behavior');
 }catch(error){await f.context.close().catch(()=>{});throw error;}
}
async function transportDiagnostics(width){
 const f=await setup(width,{manualMessages:true}),p=f.page,s=f.ads;
 if(width<=760)await p.setViewportSize({width,height:700});
 const fixed='서버에 오류가 있습니다. 잠시후 다시 시도해주세요.';
 const privateText='PRIVATE_PROVIDER_BODY_2289',requestId='a1111111-1111-4111-8111-111111111111';
 const oversized=JSON.stringify({ok:false,code:'GLOAR_SEARCH_UNCONFIRMED',error:privateText.repeat(1000)});
 const messageBox=p.locator('#snote-message-dialog');
 const field=name=>dialog(p).locator('[data-encar-error-'+name+']');
 const assertClear=async()=>{
  assert.equal(await dialog(p).locator('[data-encar-error-details]').isVisible(),false);
  assert.equal(await dialog(p).locator('[data-encar-error-details]').evaluate(element=>[...element.children].every(child=>child.textContent==='')),true,'Closing or resetting must erase all prior diagnostic fields');
  assert.equal(await dialog(p).locator('[data-encar-ad-link]').getAttribute('href'),null);assert.equal(await dialog(p).locator('[data-encar-ad-id]').textContent(),'');
 };
 const assertPopup=async(text,tone='error')=>{
  await messageBox.waitFor({state:'visible'});await p.waitForFunction(text=>document.getElementById('snote-message-copy')?.textContent===text,text);
  assert.equal(await messageBox.getAttribute('role'),'alertdialog');assert.equal(await messageBox.getAttribute('data-message-kind'),'notify');assert.equal(await messageBox.getAttribute('data-tone'),tone);
  assert.equal(await messageBox.evaluate(element=>element instanceof HTMLDialogElement&&element.matches(':modal')),true,'The shipped message popup must be a native modal dialog');
  assert.equal(await messageBox.evaluate(element=>{const r=element.getBoundingClientRect(),button=element.querySelector('[data-message-accept]'),b=button.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1&&element.scrollWidth<=element.clientWidth&&document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)===button;}),true,'The real message popup and its confirmation button must fit and remain clickable in the viewport');
 };
 try{
  const original=await snapshot(p),release=await p.locator('html').getAttribute('data-snote-release');
  const cases=[
   {name:'html-502',status:502,contentType:'text/html; charset=utf-8; private=PRIVATE_MIME_2289',rawBody:'<!doctype html><title>'+privateText+'</title><img src=x onerror="window.__encarUnsafeBody=true"><script>window.__encarUnsafeBody=true</script>',headers:{'X-Snote-Request-Id':requestId,'X-Snote-Lookup-Stage':'lookup','X-Snote-Duration-Ms':'17021','CF-Ray':'1234567890ABCDEF-ICN'},code:'HTTP_UNAVAILABLE',message:fixed,type:'HTML',validHeaders:true},
   {name:'malformed-502',status:502,rawBody:'{"ok":false,"code":"'+privateText,code:'HTTP_UNAVAILABLE',message:fixed,type:'JSON'},
   {name:'oversized-502',status:502,rawBody:oversized,code:'HTTP_UNAVAILABLE',message:fixed,type:'JSON'},
   {name:'not-found-502',status:502,body:{ok:false,status:'not_found',code:'NOT_FOUND',error:privateText},code:'HTTP_UNAVAILABLE',message:fixed,type:'JSON'},
   {name:'known-error-502',status:502,body:{ok:false,code:'GLOAR_SEARCH_UNCONFIRMED',error:privateText},contentType:'application/json; charset=utf-8; private=PRIVATE_MIME_2289',headers:{'X-Snote-Request-Id':'PRIVATE_HEADER_REQUEST_2289','X-Snote-Lookup-Stage':'PRIVATE_HEADER_STAGE_2289','X-Snote-Duration-Ms':'PRIVATE_HEADER_DURATION_2289','CF-Ray':'PRIVATE_HEADER_RAY_2289'},code:'GLOAR_SEARCH_UNCONFIRMED',message:'GLOAR DATA의 검색 결과가 갱신됐는지 확인하지 못했습니다.',type:'JSON',source:/GLOAR/},
   {name:'malformed-200',status:200,rawBody:'{"ok":'+privateText,code:'RESPONSE_UNREADABLE',message:'광고 ID를 확인하지 못했습니다. 잠시 후 다시 확인해 주세요.',type:'JSON'},
   {name:'oversized-200',status:200,rawBody:oversized,code:'INVALID_RESPONSE',message:'광고 ID를 확인하지 못했습니다. 잠시 후 다시 확인해 주세요.',type:'JSON',reset:true}
  ];
  for(const item of cases){
   const started=Date.now();await lookup(f,item);await dialog(p).locator('[data-encar-id-loading]').waitFor({state:'hidden'});await assertPopup(item.message);
   assert.equal(await field('code').textContent(),'오류 코드: '+item.code);assert.equal(await field('http').textContent(),'S-NOTE 응답: HTTP '+item.status);assert.equal(await field('type').textContent(),'응답 형식: '+item.type);
   assert.match(await field('source').textContent(),item.source||/확인되지 않음/);
   const observed=(await field('observed').textContent()).replace(/^확인 시각: /,'');assert.equal(new Date(observed).toISOString(),observed);assert(Date.parse(observed)>=started&&Date.parse(observed)<=Date.now(),'The displayed observation time must belong to the current response');
   assert.equal(await field('release').textContent(),/^\d{1,3}\.\d{1,3}$/.test(release||'')?'앱 버전: '+release:'');
   if(item.validHeaders){assert.equal(await field('request').textContent(),'요청 ID: '+requestId);assert.equal(await field('stage').textContent(),'확인 단계: 외부 광고 조회');assert.equal(await field('duration').textContent(),'소요 시간: 17.02초');assert.equal(await field('ray').textContent(),'CF-Ray: 1234567890abcdef-icn');}
   else for(const name of ['request','duration','ray'])assert.equal(await field(name).textContent(),'','Absent or invalid metadata must not reuse any earlier response header');
   assert.match(await field('note').textContent(),/서버 장애 여부는 확인되지 않았습니다/);
   const visible=(await dialog(p).innerText())+'\n'+await messageBox.innerText();assert(!/PRIVATE_|onerror|__encarUnsafeBody/.test(visible),'Provider bodies, MIME parameters and unvalidated headers must never reach the UI');assert(!visible.includes(PLATE));assert(!visible.includes(ID));assert.equal(await p.evaluate(()=>window.__encarUnsafeBody),undefined);assert.equal(await dialog(p).locator('script,img').count(),0);
   assert.equal(await dialog(p).locator('[data-encar-ad-link]').getAttribute('href'),null);assert.equal(await saved(p),null);assert.equal(s.prices.length,0);assert.deepEqual((await snapshot(p)).wire,original.wire);assert.equal((await snapshot(p)).writes.length,0,'Transport failures must remain read-only');
   if(item.name==='html-502'||item.name==='known-error-502')await p.screenshot({path:path.join(OUT,'transport-'+item.name+'-'+width+'.png')});
   if(item.reset){await p.evaluate(()=>SnoteEncarId.reset());await dialog(p).waitFor({state:'hidden'});await messageBox.waitFor({state:'hidden'});}
   else{
    await messageBox.locator('[data-message-accept]').click();await messageBox.waitFor({state:'hidden'});
    assert.equal(await dialog(p).evaluate(element=>{const r=element.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1&&element.scrollWidth<=element.clientWidth&&document.documentElement.scrollWidth<=innerWidth;}),true,'Error diagnostics must fit the viewport without horizontal overflow');
    await dialog(p).locator('.snote-encar-id-confirm').scrollIntoViewIfNeeded();assert.equal(await dialog(p).locator('.snote-encar-id-confirm').evaluate(button=>{const r=button.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===button;}),true,'The error dialog confirmation must remain reachable after scrolling');
    if(item.name==='html-502'||item.name==='known-error-502')await p.screenshot({path:path.join(OUT,'transport-'+item.name+'-details-'+width+'.png')});await closeID(p);
   }
   await assertClear();
  }
  s.idReplies.push({body:found(),hold:true});await p.locator('#vehicle-encar-check').click();await dialog(p).waitFor({state:'visible'});await until(p,()=>s.holds.length===1,'The retry must reach its held synthetic response');await assertClear();assert.equal(await dialog(p).locator('[data-encar-id-loading]').isVisible(),true,'A retry must show clean loading state without old diagnostics');
  s.holds.splice(0).forEach(hold=>hold.release());await assertFound(p);await assertPopup('광고 링크를 저장했습니다.','success');await awaitPrice(p,12000000);assert.equal((await saved(p)).id,ID);await p.screenshot({path:path.join(OUT,'transport-recovered-success-'+width+'.png')});await messageBox.locator('[data-message-accept]').click();await closeID(p);await assertClear();await clean(f);
  results.push({name:'actual popup raw HTTP errors/metadata privacy/reset/success',width,cases:cases.map(item=>item.name),passed:true});console.log('PASS '+width+' actual message popup preserves raw HTTP errors, known JSON codes and bounded private diagnostics; reset/retry succeeds without stale fields');
 }catch(error){await p.screenshot({path:path.join(OUT,'failure-transport-'+width+'.png')}).catch(()=>{});await f.context.close().catch(()=>{});throw error;}
}
async function reportDiagnostics(width){
 const f=await setup(width),p=f.page,s=f.ads;
 const height=Number(process.env.ENCAR_ID_REPORT_HEIGHT|| (width<=760?700:950));await p.setViewportSize({width,height});
 const originalReport=dialog(p).locator('[data-encar-original-result]'),freshReport=dialog(p).locator('[data-encar-simple-result]'),copy=dialog(p).locator('[data-encar-original-copy]'),copyStatus=dialog(p).locator('[data-encar-original-copy-status]');
 const sourceNames=['trust','senat','autopotok','alokar','makina'];
 const search=(source,extra={})=>({source,outcome:'complete',results:0,elapsedMs:250,upstreamStatus:200,...extra});
 const report={code:'ENCAR_ID_UNVERIFIED',stage:'verification',counts:{searchRequests:5,searchResults:3,candidateIds:0,nativeRequests:0,verifiedIds:0},searches:sourceNames.map(source=>search(source,source==='trust'?{results:3,elapsedMs:1234,raw:'PRIVATE_SEARCH_BODY',url:'https://PRIVATE.invalid'}:source==='senat'?{outcome:'timeout',elapsedMs:20000}:{})),observations:[{source:'trust',pageIndex:0,phase:'search',rawPlate:'missing',indexedPlate:'target',indexedFieldMatched:false,origin:'missing',publisherIdHint:false,imageArrayPresent:false,ciImagesPresent:false,multiViewPresent:false,indexedStandaloneMatched:false,rawContentPresent:false,indexedContentPresent:true,reason:'no_body',urlId:ID,raw:'PRIVATE_PAGE_BODY'}]};
 const fresh={code:'SEARCH_NO_CANDIDATE',stage:'search',counts:{searchRequests:5,searchResults:0,candidateIds:0,nativeRequests:0,verifiedIds:0},searches:sourceNames.map(source=>search(source))};
 const assertFits=async()=>assert.equal(await dialog(p).evaluate(element=>{const r=element.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1&&element.scrollWidth<=element.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth;}),true,'Original/fresh report rows must fit the viewport without horizontal overflow');
 try{
  const before=await snapshot(p);await f.context.grantPermissions(['clipboard-read','clipboard-write'],{origin:new URL(p.url()).origin});
  await lookup(f,{status:422,headers:{'X-Snote-Request-Id':'a1111111-1111-4111-8111-111111111111','X-Snote-Lookup-Stage':'verification','X-Snote-Duration-Ms':'20071'},body:{ok:false,status:'error',code:'ENCAR_ID_UNVERIFIED',error:'PRIVATE_NORMAL_ERROR',report}});await dialog(p).locator('[data-encar-id-loading]').waitFor({state:'hidden'});await originalReport.waitFor({state:'visible'});assert.equal(await freshReport.isVisible(),false);
  const originalText=await originalReport.textContent();assert.match(originalText,/처음 조회 결과/);assert.match(originalText,/검색 요청: 5회 · 검색 결과: 3건/);assert.match(originalText,/일부 사이트 조회 실패/);assert.match(originalText,/Trust Encar · 조회 완료 · 소요 1.23초 · 결과 3건 · HTTP 200/);assert.match(originalText,/Senat Cars · 시간 초과 · 소요 20.00초 · 결과 0건/);assert.equal(await originalReport.locator('[data-encar-simple-search-row]').count(),5);assert(!originalText.includes('PRIVATE'));assert(!originalText.includes(PLATE));assert.equal(s.ids.length,1);assert.equal(s.probes.length,0);await assertFits();
  const conditions=originalReport.locator('[data-encar-simple-observations]');assert.equal(await conditions.evaluate(element=>element.open),false);await conditions.locator('summary').click();assert.equal(await conditions.evaluate(element=>element.open),true);assert.equal(s.probes.length,0);await assertFits();const originalHTML=await originalReport.innerHTML();
  await copy.click();await until(p,async()=>await copyStatus.textContent()==='처음 조회 결과를 복사했습니다.','Explicit original copy must use the browser clipboard');const firstCopy=await p.evaluate(()=>navigator.clipboard.readText());assert.match(firstCopy,/요청 ID: a1111111-1111-4111-8111-111111111111/);assert.match(firstCopy,/소요 시간: 20.07초/);assert.match(firstCopy,/Trust Encar · 조회 완료 · 소요 1.23초 · 결과 3건/);assert.match(firstCopy,/Senat Cars · 시간 초과/);assert.match(firstCopy,/주소의 ID 단서: 43123456 \(미확정\)/);assert(!firstCopy.includes('PRIVATE'));assert(!firstCopy.includes(PLATE));assert(!firstCopy.includes('https://'));assert.equal(s.ids.length,1);assert.equal(s.probes.length,0);
  await originalReport.locator('[data-encar-simple-search-row]').first().scrollIntoViewIfNeeded();await p.screenshot({path:path.join(OUT,'source-search-original-'+width+'.png')});
  s.idReplies.push({body:{ok:true,status:'diagnostic',report:fresh}});await dialog(p).locator('[data-encar-simple-check]').click();await freshReport.locator('[data-encar-simple-code]').filter({hasText:'SEARCH_NO_CANDIDATE'}).waitFor();assert.equal(s.ids.length,1);assert.equal(s.probes.length,1);assert.match(await freshReport.textContent(),/다시 점검 결과/);assert.match(await freshReport.textContent(),/검색 요청: 5회 · 검색 결과: 0건/);assert.equal(await freshReport.locator('[data-encar-simple-search-row]').count(),5);assert.equal(await freshReport.locator('[data-encar-simple-search-status]').count(),0);assert.equal(await originalReport.innerHTML(),originalHTML,'The fresh result must not replace, clear or collapse the original evidence');await assertFits();
  await copy.click();await until(p,async()=>!await copy.isDisabled(),'Original copy must finish');assert.equal(await p.evaluate(()=>navigator.clipboard.readText()),firstCopy,'Copying after the fresh result must preserve original partial outcomes and request identity');assert.equal(s.probes.length,1);assert.equal(s.prices.length,0);assert.equal(await saved(p),null);assert.equal(await dialog(p).locator('[data-encar-ad-link]').getAttribute('href'),null);assert.deepEqual((await snapshot(p)).wire,before.wire);assert.equal((await snapshot(p)).writes.length,0);
  await freshReport.locator('[data-encar-simple-search-row]').first().scrollIntoViewIfNeeded();await p.screenshot({path:path.join(OUT,'source-search-fresh-'+width+'.png')});await dialog(p).locator('.snote-encar-id-confirm').scrollIntoViewIfNeeded();assert.equal(await dialog(p).locator('.snote-encar-id-confirm').evaluate(button=>{const r=button.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===button;}),true,'The close control must remain reachable below both report views');await closeID(p);assert.equal(await originalReport.textContent(),'사이트별 확인 조건');assert.equal(await freshReport.textContent(),'사이트별 확인 조건');await clean(f);
  results.push({name:'per-source partial search outcomes/original copy/fresh isolation',width,normalRequests:s.ids.length,explicitProbes:s.probes.length,passed:true});console.log('PASS '+width+' actual original/fresh reports show fixed source completion/timeout outcomes, preserve partial counts and copied original evidence, and fit the viewport with no writes');
 }catch(error){await p.screenshot({path:path.join(OUT,'failure-source-search-'+width+'.png')}).catch(()=>{});const metrics=await dialog(p).evaluate(element=>{const button=element.querySelector('.snote-encar-id-confirm'),r=element.getBoundingClientRect(),b=button?.getBoundingClientRect(),style=getComputedStyle(element);return{viewport:{width:innerWidth,height:innerHeight},dialog:{x:r.x,y:r.y,width:r.width,height:r.height,scrollTop:element.scrollTop,scrollHeight:element.scrollHeight,clientHeight:element.clientHeight,overflowY:style.overflowY},button:b?{x:b.x,y:b.y,width:b.width,height:b.height,hit:document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.tagName||null}:null};}).catch(()=>null);fs.writeFileSync(path.join(OUT,'failure-source-search-'+width+'.json'),JSON.stringify(metrics,null,2)+'\n');await f.context.close().catch(()=>{});throw error;}
}
async function candidateDiagnostics(width){
 const f=await setup(width),p=f.page,s=f.ads,height=Number(process.env.ENCAR_ID_REPORT_HEIGHT|| (width<=760?700:950));await p.setViewportSize({width,height});
 const panel=dialog(p).locator('[data-encar-candidates]'),details=dialog(p).locator('[data-encar-automatic-details]'),original=dialog(p).locator('[data-encar-original-result]'),fresh=dialog(p).locator('[data-encar-simple-result]');
 const initial={code:'ENCAR_ID_UNVERIFIED',stage:'verification',counts:{searchRequests:5,searchResults:3,candidateIds:2,nativeRequests:0,verifiedIds:0},candidates:[{id:ID,source:'trust',url:'https://PRIVATE.invalid',raw:'PRIVATE_CANDIDATE'},{id:'43999999',source:'senat'}]},rechecked={code:'ENCAR_ID_UNVERIFIED',stage:'verification',counts:{searchRequests:5,searchResults:1,candidateIds:1,nativeRequests:0,verifiedIds:0},candidates:[{id:'43988888',source:'makina'}]};
 const assertFits=async()=>assert.equal(await dialog(p).evaluate(element=>{const r=element.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1&&element.scrollWidth<=element.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth;}),true,'Candidate links and expanded diagnostics must fit the viewport without horizontal overflow');
 const openCandidate=async(link,id)=>{const wait=f.context.waitForEvent('page');await link.click();const popup=await wait;await popup.waitForURL(URL_FOR(id));assert.equal(await popup.evaluate(()=>opener===null),true);await popup.close();assert.equal(p.isClosed(),false);assert.equal(s.ids.length,1);assert.equal(s.prices.length,0);assert.equal((await snapshot(p)).writes.length,0);};
 try{
  const before=await snapshot(p),notificationCount=f.notifications.length;await f.context.grantPermissions(['clipboard-read','clipboard-write'],{origin:new URL(p.url()).origin});await lookup(f,{status:422,body:{ok:false,status:'error',code:'ENCAR_ID_UNVERIFIED',report:initial}});await dialog(p).locator('[data-encar-id-loading]').waitFor({state:'hidden'});await panel.waitFor({state:'visible'});
  assert.match(await panel.textContent(),/엔카 광고 후보/);assert.match(await panel.textContent(),/차량 확인 필요/);assert.match(await panel.textContent(),/차량번호 대조가 완료되지 않았습니다/);assert.equal(await details.evaluate(element=>element.open),false);assert.equal(await details.locator(':scope > summary').textContent(),'자동 확인 상세');assert.equal(await original.isVisible(),false);assert.equal(await p.locator('#snote-message-dialog[open]').count(),0);assert.equal(f.notifications.length,notificationCount);assert.equal(s.popups.length,0);assert.equal(s.ids.length,1);assert.equal(s.probes.length,0);assert.equal(await saved(p),null);assert.equal(await dialog(p).locator('[data-encar-ad-link]').getAttribute('href'),null);
  const links=panel.locator('[data-encar-candidate-link]');assert.equal(await links.count(),2);for(const [index,id]of[ID,'43999999'].entries()){const link=links.nth(index);assert.equal(await link.getAttribute('href'),URL_FOR(id));assert.equal(await link.textContent(),URL_FOR(id));assert.equal(await link.getAttribute('target'),'_blank');assert.equal(await link.getAttribute('rel'),'noopener noreferrer');}assert(!((await panel.textContent()).includes('PRIVATE')));assert(!((await panel.textContent()).includes(PLATE)));await assertFits();const candidateHTML=await panel.innerHTML();await p.screenshot({path:path.join(OUT,'candidate-links-'+width+'-'+height+'.png')});
  await openCandidate(links.first(),ID);assert.equal(s.probes.length,0);assert.equal(await details.evaluate(element=>element.open),false);await details.locator(':scope > summary').click();await original.waitFor({state:'visible'});const originalHTML=await original.innerHTML();await assertFits();
  const copy=dialog(p).locator('[data-encar-original-copy]');await copy.click();await until(p,async()=>await dialog(p).locator('[data-encar-original-copy-status]').textContent()==='처음 조회 결과를 복사했습니다.','The original candidate IDs must be explicitly copyable');const firstCopy=await p.evaluate(()=>navigator.clipboard.readText());assert.match(firstCopy,/광고 후보 ID 43123456 · 출처: Trust Encar · 차량 확인 필요/);assert.match(firstCopy,/광고 후보 ID 43999999 · 출처: Senat Cars · 차량 확인 필요/);assert(!firstCopy.includes('https://'));assert(!firstCopy.includes('PRIVATE'));assert.equal(s.ids.length,1);assert.equal(s.probes.length,0);
  s.idReplies.push({body:{ok:true,status:'diagnostic',report:rechecked}});await dialog(p).locator('[data-encar-simple-check]').click();await fresh.locator('[data-encar-report-candidate-link]').waitFor();assert.equal(await panel.innerHTML(),candidateHTML);assert.equal(await original.innerHTML(),originalHTML);assert.equal(s.ids.length,1);assert.equal(s.probes.length,1);const freshLink=fresh.locator('[data-encar-report-candidate-link]');assert.equal(await freshLink.getAttribute('href'),URL_FOR('43988888'));assert.equal(await freshLink.textContent(),'엔카 광고 열기');await openCandidate(freshLink,'43988888');await assertFits();await copy.click();await until(p,async()=>!await copy.isDisabled(),'Candidate copy must finish');assert.equal(await p.evaluate(()=>navigator.clipboard.readText()),firstCopy);assert.equal(s.probes.length,1);assert.equal(await saved(p),null);assert.deepEqual((await snapshot(p)).wire,before.wire);assert.equal((await snapshot(p)).writes.length,0);assert.equal(s.prices.length,0);assert.equal(f.notifications.length,notificationCount);
  await fresh.scrollIntoViewIfNeeded();await p.screenshot({path:path.join(OUT,'candidate-fresh-'+width+'-'+height+'.png')});await dialog(p).locator('.snote-encar-id-confirm').scrollIntoViewIfNeeded();assert.equal(await dialog(p).locator('.snote-encar-id-confirm').evaluate(button=>{const r=button.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===button;}),true);await links.first().evaluate(element=>window.__encarStaleCandidate=element);await p.evaluate(()=>SnoteEncarId.reset());await dialog(p).waitFor({state:'hidden'});assert.equal(await panel.locator('a').count(),0);assert.equal(await p.evaluate(()=>{const event=new MouseEvent('click',{bubbles:true,cancelable:true});__encarStaleCandidate.dispatchEvent(event);return event.defaultPrevented;}),true);await p.waitForTimeout(50);assert.equal(s.popups.length,2);await clean(f);
  results.push({name:'explicit unverified candidate links/no write/original preservation',width,height,normalRequests:s.ids.length,explicitProbes:s.probes.length,passed:true});console.log('PASS '+width+'x'+height+' unverified candidate links open only on explicit clicks, retain original/fresh separation, require vehicle confirmation and never save or fetch prices');
 }catch(error){await p.screenshot({path:path.join(OUT,'failure-candidate-'+width+'-'+height+'.png')}).catch(()=>{});await f.context.close().catch(()=>{});throw error;}
}
async function sourceLinkDiagnostics(width){
 const f=await setup(width),p=f.page,s=f.ads,height=Number(process.env.ENCAR_ID_REPORT_HEIGHT|| (width<=760?700:950));await p.setViewportSize({width,height});
 const url='https://senatcars.ru/china/search?q=fixture%20car&sort=recent#results',freshUrl='https://www.senatcars.ru/search?filter=second#fresh',sourceNavigations=[];
 await f.context.route(/^https?:\/\/(?:www\.)?senatcars\.ru\//,async route=>{const requested=new URL(route.request().url());assert([url,freshUrl].map(value=>{const parsed=new URL(value);parsed.hash='';return parsed.href;}).includes(requested.href));assert.equal(route.request().method(),'GET');sourceNavigations.push(requested.href);await route.fulfill({contentType:'text/html;charset=utf-8',body:'<!doctype html><title>합성 Senat 원문</title><p>외부 요청 없는 검색 원문 응답</p>'});});
 const panel=dialog(p).locator('[data-encar-source-pages]'),details=dialog(p).locator('[data-encar-automatic-details]'),original=dialog(p).locator('[data-encar-original-result]'),fresh=dialog(p).locator('[data-encar-simple-result]');
 const report=sourceUrl=>({code:'SEARCH_NO_CANDIDATE',stage:'search',counts:{searchRequests:5,searchResults:1,candidateIds:0,nativeRequests:0,verifiedIds:0},sourceLinks:[{source:'senat',url:sourceUrl,raw:'PRIVATE_SOURCE_BODY',token:'PRIVATE_TOKEN'}],sources:[{source:'senat',pages:0,rawPages:0,plateMatchedPages:0,explicitIdPages:0,photoIdPages:0,extractedPages:0,failedExtractPages:0}]});
 const assertFits=async()=>assert.equal(await dialog(p).evaluate(element=>{const r=element.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1&&element.scrollWidth<=element.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth;}),true,'Source URLs and details must fit without horizontal overflow');
 const openSource=async(link,address)=>{const wait=f.context.waitForEvent('page');await link.click();const popup=await wait;await popup.waitForURL(address);assert.equal(await popup.evaluate(()=>opener===null),true);await popup.close();assert.equal(p.isClosed(),false);assert.equal(s.ids.length,1);assert.equal(s.prices.length,0);assert.equal((await snapshot(p)).writes.length,0);};
 try{
  const before=await snapshot(p),notifications=f.notifications.length;await f.context.grantPermissions(['clipboard-read','clipboard-write'],{origin:new URL(p.url()).origin});await lookup(f,{status:422,body:{ok:false,status:'error',code:'SEARCH_NO_CANDIDATE',report:report(url)}});await dialog(p).locator('[data-encar-id-loading]').waitFor({state:'hidden'});await panel.waitFor({state:'visible'});assert.match(await panel.textContent(),/검색된 원문 페이지/);assert.match(await panel.textContent(),/차량 일치 미확인/);assert(!((await panel.textContent()).includes('PRIVATE')));assert.equal(await dialog(p).locator('[data-encar-candidates]').isVisible(),false);assert.equal(await dialog(p).locator('[data-encar-ad-link]').getAttribute('href'),null);assert.equal(await saved(p),null);assert.equal(await details.evaluate(element=>element.open),false);assert.equal(await p.locator('#snote-message-dialog[open]').count(),0);assert.equal(f.notifications.length,notifications);assert.equal(s.popups.length,0);assert.equal(sourceNavigations.length,0);assert.equal(s.ids.length,1);assert.equal(s.probes.length,0);
  const link=panel.locator('[data-encar-source-link]');assert.equal(await link.getAttribute('href'),url);assert.equal(await link.textContent(),url);assert.equal(await link.getAttribute('target'),'_blank');assert.equal(await link.getAttribute('rel'),'noopener noreferrer');assert.equal(await link.evaluate(element=>document.activeElement===element),true);await assertFits();const originalPanel=await panel.innerHTML();await p.screenshot({path:path.join(OUT,'source-link-'+width+'-'+height+'.png')});await openSource(link,url);assert.equal(sourceNavigations.length,1);assert.equal(s.probes.length,0);
  await details.locator(':scope > summary').click();await original.waitFor({state:'visible'});assert.match(await original.textContent(),/광고 ID 후보: 0개 · 후보 확인: 0개 · 일치 확인: 0개/);assert.match(await original.textContent(),/Senat Cars · 결과 0 · 원문 0/);const originalHTML=await original.innerHTML(),copy=dialog(p).locator('[data-encar-original-copy]');await copy.click();await until(p,async()=>await dialog(p).locator('[data-encar-original-copy-status]').textContent()==='처음 조회 결과를 복사했습니다.','Source URL must be explicitly copyable from the original result');const copied=await p.evaluate(()=>navigator.clipboard.readText());assert(copied.includes(url));assert.match(copied,/Senat Cars · 차량 일치 미확인/);assert(!copied.includes('PRIVATE'));assert.equal(s.ids.length,1);assert.equal(s.probes.length,0);
  s.idReplies.push({body:{ok:true,status:'diagnostic',report:report(freshUrl)}});await dialog(p).locator('[data-encar-simple-check]').click();const freshLink=fresh.locator('[data-encar-report-source-link]');await freshLink.waitFor();assert.equal(await freshLink.getAttribute('href'),freshUrl);assert.equal(await panel.innerHTML(),originalPanel);assert.equal(await original.innerHTML(),originalHTML);assert.equal(s.ids.length,1);assert.equal(s.probes.length,1);await openSource(freshLink,freshUrl);assert.equal(sourceNavigations.length,2);await assertFits();await copy.click();await until(p,async()=>!await copy.isDisabled(),'Original source URL copy must finish');assert.equal(await p.evaluate(()=>navigator.clipboard.readText()),copied);assert.equal(s.probes.length,1);assert.equal(f.notifications.length,notifications);assert.deepEqual((await snapshot(p)).wire,before.wire);assert.equal((await snapshot(p)).writes.length,0);assert.equal(s.prices.length,0);assert.equal(await saved(p),null);
  await fresh.scrollIntoViewIfNeeded();await p.screenshot({path:path.join(OUT,'source-link-fresh-'+width+'-'+height+'.png')});await dialog(p).locator('.snote-encar-id-confirm').scrollIntoViewIfNeeded();assert.equal(await dialog(p).locator('.snote-encar-id-confirm').evaluate(button=>{const r=button.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===button;}),true);await link.evaluate(element=>window.__encarStaleSourceLink=element);await p.evaluate(()=>SnoteEncarId.reset());assert.equal(await panel.locator('a').count(),0);assert.equal(await p.evaluate(()=>{const event=new MouseEvent('click',{bubbles:true,cancelable:true});__encarStaleSourceLink.dispatchEvent(event);return event.defaultPrevented;}),true);await p.waitForTimeout(50);assert.equal(s.popups.length,2);await clean(f);
  results.push({name:'Senat original URLs without IDs/unconfirmed/copy/stale isolation',width,height,normalRequests:s.ids.length,explicitProbes:s.probes.length,passed:true});console.log('PASS '+width+'x'+height+' Senat search URLs remain explicitly clickable with zero IDs/pages, require vehicle confirmation and never save, fetch prices or repeat lookup on click');
 }catch(error){await p.screenshot({path:path.join(OUT,'failure-source-link-'+width+'-'+height+'.png')}).catch(()=>{});await f.context.close().catch(()=>{});throw error;}
}
async function stale(){
 for(const action of ['close','reopen','other-car','account']){
  const f=await setup(),p=f.page,s=f.ads;try{
   s.idReplies.push({body:found(),hold:true});await p.locator('#vehicle-encar-check').click();await until(p,()=>s.holds.some(h=>h.path==='/api/encar-id'),'Discovery must reach its held response');
   await p.evaluate(async action=>{if(action==='account'){__encarFixtureState.user={id:'99999999-9999-4999-8999-999999999999'};currentUser={...currentUser,username:'other-synthetic-account'};}else{await closeVehicle({discard:true});if(action!=='close')openVehicle(action==='other-car'?'encar-car-2':'encar-car-1');}},action);
   s.holds.splice(0).forEach(h=>h.release());await dialog(p).waitFor({state:'hidden'});await p.waitForTimeout(80);assert.equal((await snapshot(p)).writes.length,0);assert.equal(s.popups.length,0);assert.equal(s.prices.length,0);await clean(f);results.push({name:'stale discovery ignored',action,passed:true});
  }catch(error){await f.context.close().catch(()=>{});throw error;}
 }
 const f=await setup(),p=f.page,s=f.ads;try{
  s.priceReplies.push({body:{ok:true,id:ID,plate:PLATE,priceWon:13000000,checkedAt:new Date().toISOString(),source:'encar'},hold:true});await lookup(f);await assertFound(p);await awaitSaved(p);await until(p,()=>s.holds.some(h=>h.path==='/api/encar-ad-price'),'Price request must reach held response');await closeID(p);await reopen(p);s.holds.splice(0).forEach(h=>h.release());await p.waitForTimeout(100);
  const state=await snapshot(p);assert.equal(state.runtime[0].sell,12000000);assert.equal(state.wire[0].encarLinks.priceWon,null);assert.equal(f.dialogs.filter(d=>d.type==='confirm').length,0,'A price response from a previous opening cannot prompt or overwrite the reopened vehicle');await clean(f);results.push({name:'stale price cannot prompt/write after same-car reopen',passed:true});console.log('PASS late discovery and price responses ignore closed/reopened cars, other vehicles and switched accounts');
 }catch(error){await f.context.close().catch(()=>{});throw error;}
}
async function invalidStored(){
 const f=await setup(),p=f.page;try{
  await lookup(f);await assertFound(p);await awaitPrice(p,12000000);await closeID(p);
  await p.evaluate(async()=>{await closeVehicle({discard:true});const S=__encarFixtureState;for(const data of [cars[0],__encarFixtureCars[0]])data.encarLinks.url='https://fem.encar.com.evil.example/cars/detail/43123456';localStorage.setItem(carsStoreKey(currentUser.username),JSON.stringify(__encarFixtureCars));S.queue.clear();openVehicle('encar-car-1');renderCars();});assert.equal(await saved(p),null);assert.equal(await icon(p).count(),0,'An untrusted stored URL cannot publish an Encar icon');
  f.ads.idReplies.push({body:{ok:false,status:'not_found',code:'NOT_FOUND'}});await p.locator('#vehicle-encar-check').click();await dialog(p).locator('[data-encar-id-loading]').waitFor({state:'hidden'});assert.equal(f.ads.popups.length,0);await closeID(p);
  await p.evaluate(async()=>{await closeVehicle({discard:true});cars[0].plate='34나5678';renderCars();openVehicle('encar-car-1');});assert.equal(await saved(p),null);assert.equal(await icon(p).count(),0,'A changed vehicle plate must invalidate a previously saved advertisement');await clean(f);results.push({name:'untrusted URL and changed plate reject saved navigation',passed:true});
 }catch(error){await f.context.close().catch(()=>{});throw error;}
}
async function permissions(){
 const f=await setup(),p=f.page;try{
  await lookup(f);await assertFound(p);await awaitPrice(p,12000000);await closeID(p);const before=await snapshot(p),requests=f.ads.prices.length;
  const denied=await p.evaluate(async()=>{
   currentUser={...currentUser,role:'accountant'};__encarFixtureState.members[0].role='accountant';
   const b=snoteEncarIdBridge,context=b.context('encar-car-1','detail'),record=b.saved(context),codes=[];
   if(!context||!record)throw Error('Synthetic accountant must retain readable saved advertisement');
   for(const run of [()=>b.saveLink(context,{id:record.id,plate:record.plate,provider:'gloar'}),()=>b.savePrice(context,{id:record.id,plate:record.plate,priceWon:13000000,checkedAt:new Date().toISOString(),source:'encar'}),()=>b.changePrice(context,12000000)])try{await run();codes.push('UNEXPECTED_WRITE');}catch(error){codes.push(error.code);}
   SnoteEncarId.sync();return codes;
  });
  assert.deepEqual(denied,['FORBIDDEN','FORBIDDEN','FORBIDDEN']);assert.equal(await p.locator('#snote-encar-price-change').isVisible(),false);assert.equal(await p.evaluate(()=>SnoteEncarId.refreshPrice()),false);assert.equal(f.ads.prices.length,requests);assert.deepEqual((await snapshot(p)).wire,before.wire);assert.equal((await snapshot(p)).writes.length,before.writes.length);await openSaved(f);
  await p.evaluate(()=>{cars[0].status='판매완료';renderCars();SnoteEncarId.sync();});assert.equal(await icon(p).count(),0,'Sold cars must not publish purchase-list Encar icons');assert.equal(await p.evaluate(()=>snoteEncarIdBridge.context('encar-car-1','detail')),null);assert.equal(await p.evaluate(()=>snote239EncarIcon(cars[0])), '');
  await clean(f);results.push({name:'accountant read-only enforcement and sold icon exclusion',passed:true});console.log('PASS actual accountant context can open a confirmed saved link but cannot discover/save price/sell; sold vehicles have no purchase-list advertisement icon');
 }catch(error){await f.context.close().catch(()=>{});throw error;}
}
async function priceSaves(){
 for(const mode of ['fail','lost-response']){
  const f=await setup(),p=f.page;try{
   f.ads.priceWon=13000000;f.answerConfirm(false,/변경하시겠습니까/);await lookup(f);await assertFound(p);await awaitPrice(p,13000000);await closeID(p);await until(p,()=>f.dialogAnswers.length===0,'Initial comparison must be cancelled');const before=(await snapshot(p)).writes.length;
   await p.evaluate(mode=>__encarFixtureWriteMode=mode,mode);f.answerConfirm(true,/변경하시겠습니까/);await p.locator('#snote-encar-price-change').click();await p.waitForFunction(()=>!snoteVehicleSaveTask&&snoteVehicleUnconfirmedWrite?.kind==='encar-price');
   let state=await snapshot(p);assert.equal(state.runtime[0].sell,13000000);assert.equal(state.wire[0].sell,mode==='lost-response'?1300:1200);await until(p,()=>f.notifications.some(value=>/저장하지 못했습니다/.test(value.message)),'The shared popup must report an unconfirmed price save');assert.equal((await saved(p)).id,ID,'An uncertain price save must keep its confirmed advertisement link available');
   await p.evaluate(async()=>{__encarFixtureWriteMode='ok';const result=await zc86Cloud.flush();if(result?.ok!==true)throw Error('Synthetic price recovery failed');snoteVehicleAcknowledgePending(snoteVehicleContext());});await p.waitForFunction(()=>!snoteVehicleUnconfirmedWrite);
   state=await snapshot(p);assert.equal(state.runtime[0].sell,13000000);assert.equal(state.wire[0].sell,1300);assert.equal(state.writes.length,before+1,'A committed price must be reconciled without a duplicate sell write');await reopen(p);assert.equal(await p.locator('#detail-sell').inputValue(),'13,000,000');await clean(f);results.push({name:'sale-price failure/lost ACK recovery',mode,passed:true});
  }catch(error){await f.context.close().catch(()=>{});throw error;}
 }
 const f=await setup(),p=f.page;try{
  f.ads.priceReplies.push({body:{ok:true,id:ID,plate:PLATE,priceWon:13000000,checkedAt:new Date().toISOString(),source:'encar'},hold:true});await lookup(f);await assertFound(p);await until(p,()=>f.ads.holds.length===1,'Hold price before editing the planned amount');await closeID(p);await p.getByRole('tab',{name:'비용·정산',exact:true}).click();await p.locator('#detail-sell').fill('12,500,000');await p.locator('#detail-sell').dispatchEvent('input');f.answerConfirm(true,/변경하시겠습니까/);f.ads.holds.splice(0).forEach(item=>item.release());await awaitPrice(p,13000000);await until(p,()=>f.dialogAnswers.length===0,'Current edited price must be compared');await p.waitForFunction(()=>!snoteVehicleSaveTask);await until(p,()=>f.notifications.some(value=>/변경되었습니다/.test(value.message)),'Dirty manual sale-price edit must be rejected by the actual bridge');
  const state=await snapshot(p);assert.equal(state.runtime[0].sell,12000000);assert.equal(state.wire[0].sell,1200);assert.equal(state.writes.length,2,'Only link and advertised-price metadata may be saved');assert.equal(await p.locator('#detail-sell').inputValue(),'12,500,000');await clean(f);results.push({name:'manual planned-price edit while advertising response pending is preserved',passed:true});console.log('PASS failed/lost sale-price ACKs recover without duplicate commits, and an in-flight ad lookup cannot overwrite a manually edited planned price');
 }catch(error){await f.context.close().catch(()=>{});throw error;}
}
async function main(){
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});setBrowser(browser);
 try{
  if(SCENARIO==='all'||SCENARIO==='links')for(const width of WIDTHS)await discovery(width);
  if(SCENARIO==='all'||SCENARIO==='price'){await comparison(1440);await comparison(390,{wireKRW:true});if(WIDTHS.includes(320))await comparison(320);}
  if(SCENARIO==='all'||SCENARIO==='failures')await failures();
  if(SCENARIO==='all'||SCENARIO==='diagnostics')await diagnostics();
  if(SCENARIO==='all'||SCENARIO==='transport')for(const width of WIDTHS)await transportDiagnostics(width);
  if(SCENARIO==='all'||SCENARIO==='reports')for(const width of WIDTHS)await reportDiagnostics(width);
  if(SCENARIO==='all'||SCENARIO==='candidates')for(const width of WIDTHS)await candidateDiagnostics(width);
  if(SCENARIO==='all'||SCENARIO==='source-links')for(const width of WIDTHS)await sourceLinkDiagnostics(width);
  if(SCENARIO==='all'||SCENARIO==='stale')await stale();
  if(SCENARIO==='all'||SCENARIO==='invalid')await invalidStored();
  if(SCENARIO==='all'||SCENARIO==='permissions')await permissions();
  if(SCENARIO==='all'||SCENARIO==='price-saves')await priceSaves();
  fs.writeFileSync(path.join(OUT,'browser-results.json'),JSON.stringify({syntheticOnly:true,productionReads:0,productionWrites:0,liveProviderVerified:false,passed:true,results},null,2)+'\n');
 }finally{await browser.close();}
}
if(require.main===module)main().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
