'use strict';
// Control all cloud, inventory and company data through the local application fixture.
const assert=require('node:assert/strict');
const {chromium}=require('./encar/node_modules/playwright');
const {fixture,setBrowser,finish}=require('./encar/browser-smoke.cjs');
const {vehicles}=require('./company-listings-v2385.browser.cjs');
async function check(width){
 const f=await fixture(width,null,{lookupUnavailable:true}),p=f.page;
 p.setDefaultTimeout(12000);
 try{
  const raw=await p.evaluate(async rows=>{
   await closeVehicle({discard:true});
   const state=__encarFixtureState;
   const context=()=>({key:[state.user.id,state.company.id,currentUser.role].join(':'),actorId:state.user.id,companyId:state.company.id,role:currentUser.role,ready:state.ready});
   window.snoteCompanyListingsBridge={context,current:ctx=>route==='companyListings'&&state.ready&&ctx.key===context().key,
    load:async ctx=>({companyId:ctx.companyId,complete:true,vehicles:structuredClone(rows)})};
   Object.assign(cars[0],{model:'기아 더 뉴 카니발 4세대',make:'기아',status:'판매중'});
   Object.assign(cars[1],{model:'BMW 520d',make:'BMW',status:'판매완료',soldAt:'2026-12-01'});
   return cars.map(c=>c.model);
  },vehicles().slice(0,2));
  const settled=async()=>p.waitForFunction(()=>!document.querySelector('#vehicle-overlay.open,main.content[data-route-transition]')&&getComputedStyle(document.body).visibility==='visible');
  await settled();
  await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const go=async next=>{
   await p.evaluate(next=>navigate(next),next);
   await p.waitForFunction(next=>route===next,next);
   await settled();
  };
  for(const [page,expected,make] of [['buy','더 뉴 카니발 4세대','기아'],['sell','520d','BMW']]){
   await go(page);
   const list=p.locator(width>760?'#list-table':'#list-mobile');
   const label=list.locator('.car-name').first();
   assert.equal(await label.textContent(),expected);
   if(width<=760)assert.equal(await label.getAttribute('title'),expected);
   assert.equal((await list.locator('.snote-list-manufacturer').first().textContent()).split(' · ')[0],make);
   const accountant=await p.evaluate(i=>{
    const template=document.createElement('template');
    template.innerHTML=accountantCarTable([cars[i]]);
    return template.content.querySelector('.acct-car-cell strong').textContent;
   },page==='buy'?0:1);
   assert.equal(accountant,expected);
  }
  await go('companyListings');
  const rows=p.locator('#snote-company-listings [data-company-vehicle]');
  await rows.first().waitFor();
  await settled();
  const search=p.locator('#snote-company-listings [data-company-search]');
  await search.fill('현대');
  await p.waitForFunction(()=>document.querySelectorAll('#snote-company-listings [data-company-vehicle]').length===1);
  assert.equal(await rows.locator('.company-listing-words strong').textContent(),'그랜저 하이브리드');
  assert.equal(await rows.locator('.company-listing-brand').textContent(),'현대');
  await search.blur();
  await rows.first().press('Enter');
  assert.equal(await p.locator('#snote-company-listing-detail[open] .company-listing-detail-head h2').textContent(),'현대 그랜저 하이브리드');
  assert.deepEqual(await p.evaluate(()=>cars.map(c=>c.model)),raw);
  assert.equal(await p.evaluate(()=>__encarFixtureWrites.length),0);
  await finish(f);
  console.log('PASS',width,'buy, sold, accountant, brand metadata, company inventory, search and original details');
 }catch(error){console.error(f.errors,f.unexpected,await p.evaluate(()=>({route,screen:document.body.dataset.screen,query:document.querySelector('[data-company-search]')?.value,list:[...document.querySelectorAll('.company-listing-words')].map(r=>r.innerText),history:history.state?.snoteNavigation?.page})));await f.context.close();throw error;}
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
 setBrowser(browser);
 try{for(const width of [1440,390])await check(width);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
