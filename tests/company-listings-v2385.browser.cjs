'use strict';
// Actual module and actual application integration; all accounts, vehicles and HTTP replies are synthetic.
// Run: CHROMIUM_PATH=/usr/bin/chromium node tests/company-listings-v2385.browser.cjs
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require('./encar/node_modules/playwright');
const {fixture,setBrowser,finish}=require('./encar/browser-smoke.cjs');
const ROOT=path.resolve(__dirname,'..'),OUT=process.env.SNOTE_COMPANY_LISTINGS_V2385_DIR||'/workspace/work/company-listings-v2385/browser';
const ORIGIN='https://company-listings-ui.synthetic.invalid';
const ACTOR='11111111-1111-4111-8111-111111111111',OTHER_ACTOR='22222222-2222-4222-8222-222222222222';
const COMPANY='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',OTHER_COMPANY='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const SECTION='#snote-company-listings',ROWS=SECTION+' [data-company-vehicle]',DETAIL='#snote-company-listing-detail';
const MALICIOUS='<img src=x onerror="window.__companyListingXss=1"> & <script>window.__companyListingXss=2</script>';
const PRIVATE='PRIVATE_COMPANY_LISTING_SENTINEL';
const SHARED_ID='company-vehicle-'+ 'a'.repeat(170); // Valid IDs may be longer than 160 characters and repeat across owners.
const checks=[];
fs.mkdirSync(OUT,{recursive:true});
function record(name,extra={}){checks.push({name,...extra});console.log('PASS '+name);}
function vehicles(){return[
 {id:SHARED_ID,ownerId:ACTOR,dealerName:'합성 담당 딜러 김가상',model:'현대 그랜저 하이브리드',plate:'12가3456',make:'현대',group:'그랜저',generation:'디 올 뉴',grade:'캘리그래피',subgrade:'2WD',year:2025,yearMonth:'2025-06',km:47123,color:'검정',fuel:'하이브리드',transmission:'자동',displacement:'1598',vin:'SYNTHETICVIN000001',registrationFormat:'신형',manufactureYearMonth:'2025-05',parkingLocation:'합성 주차장 A-1',status:'판매중',sell:31500000,moneyUnit:'KRW',buy:PRIVATE,costs:[{amount:PRIVATE}],photos:[{url:PRIVATE}],docs:[{name:PRIVATE}],notes:PRIVATE,privateNotes:PRIVATE,elapsed:PRIVATE,purchasePrice:PRIVATE,actions:PRIVATE},
 {id:SHARED_ID,ownerId:OTHER_ACTOR,dealerName:'합성 담당 딜러 이검증',model:'기아 쏘렌토',plate:'34나5678',make:'기아',year:2024,km:'100,000',status:'계약중',sell:42000000,moneyUnit:'KRW',buy:PRIVATE,vehicleDocuments:[PRIVATE]},
 {id:'company-vehicle-xss',ownerId:OTHER_ACTOR,dealerName:'합성 담당 딜러 최안전',model:MALICIOUS,plate:'56다7890',make:'테슬라',year:2026,km:5000,status:'판매중',sell:55500000,moneyUnit:'KRW',memo:PRIVATE}
];}
function hashes(){return Object.fromEntries(['index.html','assets/company-listings.js','assets/company-listings.css','snote-app-core.js','snote-app-cloud.js','assets/accountant-navigation.js','assets/feature-loader.js','assets/workspace-reorder.js'].map(file=>[file,crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT,file))).digest('hex')]));}
async function frames(p){await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));}
async function coreSettled(p){await p.waitForFunction(()=>!document.querySelector('main.content[data-route-transition]')&&getComputedStyle(document.body).visibility==='visible');await frames(p);}
async function moduleFixture(browser,width=1440,{mode='defer',ready=true,role='dealer'}={}){
 const context=await browser.newContext({viewport:{width,height:950}}),page=await context.newPage();
 const f={context,page,errors:[],unexpected:[]};page.setDefaultTimeout(10000);page.on('pageerror',e=>f.errors.push(e.message));
 await context.route('**/*',route=>{const url=new URL(route.request().url());if(url.origin!==ORIGIN){f.unexpected.push(url.href);return route.abort();}
  if(url.pathname==='/')return route.fulfill({contentType:'text/html;charset=utf-8',body:'<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/assets/company-listings.css"><style>html{box-sizing:border-box}*,*:before,*:after{box-sizing:inherit}body{margin:0;background:#f6f8fc;color:#16213a;font:14px Arial,sans-serif}main{width:100%;padding:16px;min-width:0}button,input,select{font:inherit}</style><main id="host"></main><script src="/assets/company-listings.js"></script></html>'});
  if(['/assets/company-listings.js','/assets/company-listings.css'].includes(url.pathname))return route.fulfill({contentType:url.pathname.endsWith('.js')?'application/javascript':'text/css',body:fs.readFileSync(path.join(ROOT,url.pathname.slice(1)))});
  f.unexpected.push(url.href);return route.abort();
 });
 await page.goto(ORIGIN);await page.waitForFunction(()=>!!window.SnoteCompanyListings);
 await page.evaluate(({actorId,companyId,mode,ready,role})=>{
  const s=window.__companyFixture={actorId,companyId,role,ready,route:'companyListings',serial:1,mode,loads:[],pending:[],cars:[{id:'NATIVE_CARS_MUST_STAY_UNCHANGED',buy:999999}],openCalls:0};
  window.cars=s.cars;window.openVehicle=()=>{s.openCalls++;};
  const snapshot=()=>({key:[s.actorId,s.companyId,s.role,s.serial].join(':'),actorId:s.actorId,companyId:s.companyId,role:s.role,ready:s.ready});
  s.bridge={context:snapshot,current:ctx=>s.ready&&s.route==='companyListings'&&ctx.key===snapshot().key,load:(ctx,{signal}={})=>{s.loads.push({ctx:structuredClone(ctx),signal});if(s.mode==='error')return Promise.reject(Error('SYNTHETIC_PRIVATE_ERROR_TOKEN'));return new Promise((resolve,reject)=>s.pending.push({resolve,reject,ctx,signal}));}};
  s.mount=()=>SnoteCompanyListings.mount(document.getElementById('host'),{bridge:s.bridge});
  s.resolve=(index,rows,companyId)=>s.pending[index].resolve({companyId:companyId||s.pending[index].ctx.companyId,complete:true,vehicles:rows});
  s.mount();
 },{actorId:ACTOR,companyId:COMPANY,mode,ready,role});
 return f;
}
async function loadRows(f,index=0,rows=vehicles()){
 await f.page.waitForFunction(index=>__companyFixture.pending.length>index,index);
 await f.page.evaluate(({index,rows})=>__companyFixture.resolve(index,rows),{index,rows});
 await f.page.waitForFunction(expected=>document.querySelectorAll('#snote-company-listings [data-company-vehicle]').length===expected,rows.length);await frames(f.page);
}
async function nativeUnchanged(p){assert.deepEqual(await p.evaluate(()=>({cars:window.cars,openCalls:__companyFixture.openCalls})),{cars:[{id:'NATIVE_CARS_MUST_STAY_UNCHANGED',buy:999999}],openCalls:0});}
async function privacy(p){
 const content=await p.locator(SECTION).innerText()+((await p.locator(DETAIL).count())?await p.locator(DETAIL).textContent():'');
 assert(!content.includes(PRIVATE),'Extra financial, media, document and memo properties must not render');
 const markup=await p.locator(SECTION).evaluate(e=>e.outerHTML)+((await p.locator(DETAIL).count())?await p.locator(DETAIL).evaluate(e=>e.outerHTML):'');assert(!markup.includes(PRIVATE),'Private extra fields must not survive in hidden DOM or attributes');
 assert(!/매입금액|매입가|원가|비용|지출|판매이익|경과일|개인메모|수정|삭제/.test(content),'Company listing surface remains limited to vehicle facts and advertised sale price');
 assert.equal(await p.locator(SECTION+' img,'+SECTION+' script,'+DETAIL+' img,'+DETAIL+' script').count(),0);
 assert.equal(await p.locator(DETAIL+' input,'+DETAIL+' select,'+DETAIL+' textarea,'+DETAIL+' form,'+DETAIL+' [contenteditable=true],'+DETAIL+' a').count(),0,'Read-only detail must contain no editing, upload, download or external action controls');
 assert.equal(await p.evaluate(()=>window.__companyListingXss||0),0);await nativeUnchanged(p);
}
async function geometry(p,width){const metric=await p.evaluate(()=>{const section=document.getElementById('snote-company-listings'),detail=document.querySelector('#snote-company-listing-detail[open]');const rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,right:r.right,width:r.width,scroll:e.scrollWidth,client:e.clientWidth};};return{width:innerWidth,document:document.documentElement.scrollWidth,section:rect(section),detail:detail?rect(detail):null,rows:[...section.querySelectorAll('[data-company-vehicle]')].map(rect)};});assert(metric.document<=width+1,JSON.stringify(metric));for(const r of[metric.section,...metric.rows,...(metric.detail?[metric.detail]:[])]){assert(r.x>=-1&&r.right<=width+1,JSON.stringify(metric));assert(r.scroll<=r.client+1,JSON.stringify(metric));}return metric;}
async function responsiveAndReadOnly(browser,width){const f=await moduleFixture(browser,width),p=f.page;try{
 await loadRows(f);assert.equal(await p.locator(ROWS).count(),3);assert.equal(await p.locator(SECTION+' [data-company-count]').innerText(),'3대');assert.match(await p.locator(ROWS).filter({hasText:'34나5678'}).innerText(),/100,000 km/,'Comma-formatted native mileage remains visible');
 assert.match(await p.locator(ROWS).first().innerText(),/그랜저|12가3456/);assert.match(await p.locator(SECTION).innerText(),/31,500,000|3,150/);
 const metric=await geometry(p,width);const search=p.locator(SECTION+' [data-company-search]');assert.equal(await search.count(),1);
 for(const query of['12가3456','12 가 3456','그랜저','현대','김가상']){await search.fill(query);await p.waitForFunction(()=>document.querySelectorAll('#snote-company-listings [data-company-vehicle]').length===1);assert.match(await p.locator(ROWS).innerText(),/12가3456/);assert.equal(await p.locator(SECTION+' [data-company-count]').innerText(),'1대');}
 await search.fill('없는합성차량');await p.waitForFunction(()=>!document.querySelector('#snote-company-listings [data-company-vehicle]'));assert.match(await p.locator(SECTION).innerText(),/없/);assert.equal(await p.locator(SECTION+' [data-company-count]').innerText(),'0대');
 await search.fill('');const filter=p.locator(SECTION+' [data-company-status]');await filter.selectOption('계약중');await p.waitForFunction(()=>document.querySelectorAll('#snote-company-listings [data-company-vehicle]').length===1);assert.match(await p.locator(ROWS).innerText(),/34나5678/);
 const all=await filter.locator('option').first().getAttribute('value');await filter.selectOption(all);await p.waitForFunction(()=>document.querySelectorAll('#snote-company-listings [data-company-vehicle]').length===3);
 if(width===1440){await p.locator(ROWS).first().focus();await p.keyboard.press('Enter');}else await p.locator(ROWS).first().click();await p.locator(DETAIL+'[open]').waitFor();await privacy(p);await geometry(p,width);assert.equal(await p.locator(DETAIL+' button').count(),1,'Read-only detail only offers its close control');
 const facts=await p.locator(DETAIL).innerText();for(const text of['12가3456','그랜저','김가상','하이브리드','47,123'])assert(facts.includes(text),'Read-only detail must show safe vehicle fact '+text);
 const close=p.locator(DETAIL+' button[aria-label="닫기"]');assert.equal(await close.count(),1);assert.notEqual((await close.innerText()).trim(),'닫기','Close control uses an icon rather than a text action');await p.screenshot({path:path.join(OUT,'detail-'+width+'.png')});await close.click();await p.locator(DETAIL+'[open]').waitFor({state:'hidden'});
 await p.locator(ROWS).filter({hasText:'56다7890'}).click();await p.locator(DETAIL+'[open]').waitFor();assert((await p.locator(DETAIL).innerText()).includes(MALICIOUS),'Malicious model text is presented literally');await privacy(p);await geometry(p,width);await p.keyboard.press('Escape');await p.locator(DETAIL+'[open]').waitFor({state:'hidden'});
 await p.screenshot({path:path.join(OUT,'list-'+width+'.png')});assert.deepEqual(f.errors,[]);assert.deepEqual(f.unexpected,[]);record('search, status filter, count, read-only safe detail, icon close and viewport fit '+width,{metric});
 }catch(e){await p.screenshot({path:path.join(OUT,'failure-responsive-'+width+'.png'),fullPage:true}).catch(()=>{});throw e;}finally{await f.context.close();}}
async function requestLifecycle(browser){const f=await moduleFixture(browser),p=f.page;try{
 await p.evaluate(()=>{__companyFixture.mount();__companyFixture.mount();});await frames(p);assert.equal(await p.evaluate(()=>__companyFixture.loads.length),1,'Repeated mounts must share the pending scope request');
 await loadRows(f);await p.locator(ROWS).first().click();await p.locator(DETAIL+'[open]').waitFor();
 await p.evaluate(()=>{__companyFixture.ready=false;SnoteCompanyListings.reset();});await frames(p);assert.equal(await p.locator(ROWS).count(),0);assert.equal(await p.locator(DETAIL+'[open]').count(),0);assert(!(await p.locator('body').innerText()).includes('12가3456'),'Reset must remove scoped data and dialog contents immediately');
 await p.evaluate(()=>{const s=__companyFixture;s.ready=true;s.serial++;s.mount();});await p.waitForFunction(()=>__companyFixture.loads.length===2);
 await p.evaluate(({actor,company})=>{const s=__companyFixture;s.actorId=actor;s.companyId=company;s.serial++;SnoteCompanyListings.reset();s.mount();},{actor:OTHER_ACTOR,company:OTHER_COMPANY});await p.waitForFunction(()=>__companyFixture.loads.length===3);
 assert.equal(await p.evaluate(()=>__companyFixture.loads[1].signal?.aborted),true,'Reset aborts the old request');
 const newRows=[{...vehicles()[1],id:'new-company-vehicle',plate:'78라1234',model:'새 상사 합성 차량'}];await loadRows(f,2,newRows);
 await p.evaluate(rows=>__companyFixture.resolve(1,rows),vehicles());await frames(p);assert.equal(await p.locator(ROWS).count(),1);assert.match(await p.locator(ROWS).innerText(),/78라1234/);assert(!(await p.locator('body').innerText()).includes('12가3456'),'Old actor/company response must not overwrite the new scope');
 await p.evaluate(()=>{const s=__companyFixture;SnoteCompanyListings.reset();s.serial++;s.mount();});await p.waitForFunction(()=>__companyFixture.loads.length===4);
 await p.evaluate(rows=>{const s=__companyFixture;s.route='dashboard';SnoteCompanyListings.reset();s.resolve(3,rows);},vehicles());await frames(p);assert.equal(await p.locator(ROWS).count(),0);assert(!(await p.locator('body').innerText()).includes('12가3456'),'A late response after route exit remains invisible');
 await p.evaluate(()=>{const s=__companyFixture;s.route='companyListings';s.serial++;s.mount();});await p.waitForFunction(()=>__companyFixture.loads.length===5);
 await p.evaluate(({actor,company,rows})=>{const s=__companyFixture;s.actorId=actor;s.companyId=company;s.serial++;s.resolve(4,rows);},{actor:ACTOR,company:COMPANY,rows:newRows});await p.waitForFunction(()=>__companyFixture.loads.length===6);assert.equal(await p.locator(ROWS).count(),0,'Invalid old context clears before the newly authorized context loads');
 await loadRows(f,5,[{...vehicles()[0],plate:'90마1234'}]);assert.match(await p.locator(ROWS).innerText(),/90마1234/);assert(!(await p.locator(SECTION).innerText()).includes('78라1234'));
 await p.evaluate(()=>{__companyFixture.ready=false;});await p.waitForFunction(()=>!document.querySelector('#snote-company-listings [data-company-vehicle]'));assert(!(await p.locator('body').innerText()).includes('90마1234'),'The context guard clears loaded data when verification is lost without an explicit reset');
 await nativeUnchanged(p);assert.deepEqual(f.errors,[]);assert.deepEqual(f.unexpected,[]);record('pending mount deduplication, immediate privacy reset, aborted old requests, actor/company/route stale response rejection and automatic authorized-context remount');
 }finally{await f.context.close();}}
async function forbiddenRefresh(browser){for(const code of['FORBIDDEN','42501']){const f=await moduleFixture(browser,390),p=f.page;try{
 await loadRows(f);await p.locator(ROWS).first().click();await p.locator(DETAIL+'[open]').waitFor();
 let rejected=1;
 if(code==='FORBIDDEN'){
  await p.evaluate(()=>dispatchEvent(new Event('snote:sales-data-changed')));await p.waitForFunction(()=>__companyFixture.loads.length===2);await p.evaluate(()=>__companyFixture.pending[1].reject(Object.assign(Error('PRIVATE_NETWORK_ERROR_TOKEN'),{code:'NETWORK'})));await p.waitForFunction(()=>!document.getElementById('snote-company-listings').hasAttribute('aria-busy'));
  assert.equal(await p.locator(ROWS).count(),3,'A transient network failure keeps the currently authorized list');assert.equal(await p.locator(DETAIL+'[open]').count(),1);assert(!(await p.locator('body').innerText()).includes('PRIVATE_NETWORK_ERROR_TOKEN'));rejected=2;
 }
 await p.evaluate(()=>dispatchEvent(new Event('snote:sales-data-changed')));await p.waitForFunction(expected=>__companyFixture.loads.length===expected,rejected+1);
 await p.evaluate(({index,code})=>__companyFixture.pending[index].reject(Object.assign(Error('PRIVATE_REFRESH_ERROR_TOKEN'),{code,status:403})),{index:rejected,code});
 await p.waitForFunction(()=>!document.querySelector('#snote-company-listings [data-company-vehicle]')&&!document.querySelector('#snote-company-listing-detail[open]'));
 assert(!(await p.locator('body').innerText()).includes('12가3456'),'Server authorization rejection clears cached rows and the open vehicle detail even if the cached context remains current');assert(!(await p.locator('body').innerText()).includes('PRIVATE_REFRESH_ERROR_TOKEN'));
 await p.locator(SECTION+' [data-company-retry]').click();await p.waitForFunction(expected=>__companyFixture.loads.length===expected,rejected+2);await loadRows(f,rejected+1);await privacy(p);assert.deepEqual(f.errors,[]);record('loaded refresh '+code+' clears cached rows and modal, followed by successful retry'+(code==='FORBIDDEN'?'; transient NETWORK keeps the authorized list':''));
 }finally{await f.context.close();}}}
async function errorAndScope(browser){
 const f=await moduleFixture(browser,390,{mode:'error'}),p=f.page;try{
 const retry=p.locator(SECTION+' [data-company-retry]');await retry.waitFor();assert(!(await p.locator(SECTION).innerText()).includes('SYNTHETIC_PRIVATE_ERROR_TOKEN'),'Internal error text must not reach the user');assert.equal(await p.locator(ROWS).count(),0);
 await p.evaluate(()=>__companyFixture.mode='defer');await retry.click();await p.waitForFunction(()=>__companyFixture.loads.length===2);await loadRows(f,0);assert.equal(await p.locator(ROWS).count(),3);await privacy(p);
 await p.evaluate(()=>{const s=__companyFixture;SnoteCompanyListings.reset();s.serial++;s.mount();});await p.waitForFunction(()=>__companyFixture.loads.length===3);await p.evaluate(({rows,company})=>__companyFixture.resolve(1,rows,company),{rows:vehicles(),company:OTHER_COMPANY});await frames(p);assert.equal(await p.locator(ROWS).count(),0,'Response for a different company must be rejected');assert(!(await p.locator('body').innerText()).includes('12가3456'));
 assert.deepEqual(f.errors,[]);record('sanitized error, successful retry and foreign-company response rejection');
 }finally{await f.context.close();}
 for(const config of[{ready:false,role:'dealer'},{ready:true,role:'viewer'}]){const denied=await moduleFixture(browser,320,config);try{await frames(denied.page);assert.equal(await denied.page.evaluate(()=>__companyFixture.loads.length),0,'Unverified or unsupported scope must not request company data');assert.equal(await denied.page.locator(ROWS).count(),0);record('no request for unavailable scope '+JSON.stringify(config));}finally{await denied.context.close();}}
}
async function actualCore(browser,width){
 const f=await fixture(width,null,{lookupUnavailable:true}),p=f.page;try{
 await p.evaluate(()=>closeVehicle({discard:true}));
 await p.evaluate(rows=>{const s=__encarFixtureState;window.__companyCoreLoads=[];window.__companyNativeOpenCalls=0;window.__companyNativeOpenVehicle=openVehicle;openVehicle=(...args)=>{__companyNativeOpenCalls++;return __companyNativeOpenVehicle(...args);};const context=()=>({key:[s.user.id,s.company.id,currentUser.role].join(':'),actorId:s.user.id,companyId:s.company.id,role:currentUser.role,ready:s.ready});window.snoteCompanyListingsBridge={context,current:ctx=>route==='companyListings'&&s.ready&&ctx.key===context().key,load:async(ctx,{signal}={})=>{__companyCoreLoads.push({ctx:structuredClone(ctx),aborted:!!signal?.aborted});return{companyId:ctx.companyId,complete:true,vehicles:structuredClone(rows)};}};},vehicles());
 await p.evaluate(({actorId,companyId})=>{window.__companySavedOrders={};window.__companyOrderReads=[];window.__companyOrderWrites=0;const context=()=>({key:'company-listings-saved-order:'+currentUser.role,actorId,companyId,role:currentUser.role,ready:true});window.snoteWorkspaceOrderBridge={context,current:ctx=>ctx.key===context().key,read:async(ctx,section)=>{if(section!=='sidebar')return[];const ids=[...document.querySelectorAll('#desktop-nav > button[data-reorder-item]')].map(e=>e.dataset.reorderItem).reverse();__companySavedOrders[ctx.role]=ids;__companyOrderReads.push(ctx.role);return ids;},save:async()=>{__companyOrderWrites++;}};},{actorId:OTHER_ACTOR,companyId:OTHER_COMPANY});
 const before=await p.evaluate(()=>({cars:structuredClone(cars),saved:structuredClone(__encarFixtureCars),writes:__encarFixtureWrites.length}));
 for(const role of['dealer','admin','accountant']){
  await p.evaluate(role=>{currentUser={...currentUser,role};__encarFixtureState.members[0].role=role;document.body.classList.toggle('accountant-mode',role==='accountant');buildMenus();SnoteWorkspaceReorder.refresh();},role);
  if(role!=='accountant'){await p.waitForFunction(role=>__companyOrderReads.includes(role),role);await frames(p);const saved=await p.evaluate(role=>__companySavedOrders[role],role);assert(saved.length>3,'Reversed saved order fixture must contain real managed menu IDs');for(const nav of['#desktop-nav','#mobile-drawer-nav'])assert.deepEqual(await p.locator(nav+' > button[data-reorder-item]').evaluateAll(nodes=>nodes.map(e=>e.dataset.reorderItem)),saved,'Existing saved menu preference is applied before testing fixed adjacent forms/company entries');}
  for(const nav of['#desktop-nav','#mobile-drawer-nav']){const order=await p.locator(nav+' [data-page]').evaluateAll(nodes=>nodes.map(e=>e.dataset.page));assert.equal(order.filter(page=>page==='companyListings').length,1,role+' company listings appears once in '+nav);assert.equal(order.indexOf('companyListings'),order.indexOf('dealerForms')+1,role+' company listings follows forms in '+nav);}
  await p.evaluate(()=>navigate('companyListings'));await p.locator(SECTION).waitFor({state:'visible'});await p.waitForFunction(()=>document.querySelectorAll('#snote-company-listings [data-company-vehicle]').length===3);await coreSettled(p);assert.equal(await p.evaluate(()=>route),'companyListings');assert.equal(await p.locator('#alt-screen').isVisible(),true);assert.equal(await p.locator('#list-screen').isVisible(),false);assert.equal(await p.locator(SECTION+' .company-listings-search .snote-search-frame').count(),0,'The host reuses the existing search label without creating a duplicate icon/border');await geometry(p,width);
  if(role==='dealer'&&width<=760){const sort=p.locator(SECTION+' .snote-mobile-sort select'),plates=()=>p.locator(ROWS+' .company-listing-plate').allTextContents();await sort.selectOption('4');await p.locator(SECTION+' .snote-mobile-sort [data-sort-direction]').click();assert.deepEqual(await plates(),['56다7890','34나5678','12가3456'],'The actual mobile sort control orders safe projected advertised prices descending');await sort.selectOption('');assert.deepEqual(await plates(),['12가3456','34나5678','56다7890'],'Default sorting restores the current complete projection rather than an empty original table snapshot');assert.equal(await p.locator(SECTION+' [data-company-count]').innerText(),'3대');}
  if(role==='dealer')await p.screenshot({path:path.join(OUT,'core-list-'+width+'.png')});
  await p.locator(ROWS).first().click();await p.locator(DETAIL+'[open]').waitFor();await frames(p);await geometry(p,width);if(role==='dealer')await p.screenshot({path:path.join(OUT,'core-detail-'+width+'.png')});assert.equal(await p.locator(DETAIL+' input,'+DETAIL+' select,'+DETAIL+' textarea,'+DETAIL+' a').count(),0);assert.equal(await p.evaluate(()=>__companyNativeOpenCalls),0);assert(!(await p.locator(DETAIL).innerText()).includes(PRIVATE));
  await p.evaluate(()=>navigate('dashboard'));await coreSettled(p);await p.locator(DETAIL+'[open]').waitFor({state:'hidden'});assert.equal(await p.locator(ROWS).count(),0,'Route exit must clear company data');
 }
 const after=await p.evaluate(()=>({cars:structuredClone(cars),saved:structuredClone(__encarFixtureCars),writes:__encarFixtureWrites.length}));assert.deepEqual(after,before,'Company listing reads and dialogs must not change native cars or write datasets');assert.equal(await p.evaluate(()=>__companyNativeOpenCalls),0);assert.equal(await p.evaluate(()=>__companyOrderWrites),0);assert.equal(f.requests.length,0);assert.equal(f.autoPriceRequests.length,0);assert.equal(f.external.length,0);record('actual core and role menus: company route follows forms even with reversed saved menu order, uses alt-screen, clears on exit and leaves native cars unchanged '+width);await finish(f);
 }catch(e){await p.screenshot({path:path.join(OUT,'failure-core-'+width+'.png'),fullPage:true}).catch(()=>{});await f.context.close().catch(()=>{});throw e;}}
async function main(){const before=hashes(),browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});setBrowser(browser);try{
 const group=process.env.SNOTE_COMPANY_LISTINGS_V2385_GROUP;
 if(!group||group==='module'){for(const width of[1440,390,320])await responsiveAndReadOnly(browser,width);await requestLifecycle(browser);await forbiddenRefresh(browser);await errorAndScope(browser);}
 if(!group||group==='core')for(const width of[1440,390,320])await actualCore(browser,width);
 assert.deepEqual(hashes(),before,'Product sources changed while browser verification ran');fs.writeFileSync(path.join(OUT,group?'results-'+group+'.json':'results.json'),JSON.stringify({ok:true,version:'2.385',syntheticOnly:true,productionReads:0,productionWrites:0,checks,sourceHashes:before,limitations:['Chromium viewport emulation with synthetic bridge/RPC responses; no operating company accounts or database connections.']},null,2)+'\n');fs.rmSync(path.join(OUT,'failure.txt'),{force:true});
 }finally{await browser.close();}}
if(require.main===module)main().catch(e=>{fs.writeFileSync(path.join(OUT,'failure.txt'),e.stack||String(e));console.error(e.stack||e);process.exitCode=1;});
module.exports={vehicles,moduleFixture};
