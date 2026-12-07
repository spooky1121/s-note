'use strict';
// Actual dashboard renderer with synthetic company/Auth/schedule data only.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('./encar/node_modules/playwright');
const {setup}=require('./accountant-refinements-v2246.browser.cjs');
const OUT=process.env.SNOTE_ACCOUNTANT_CARDS_ARTIFACTS||'/workspace/work/vehicle-year-v2306/home-cards';
fs.mkdirSync(OUT,{recursive:true});
const removed=['transfer-registration','missing-documents','settlement-review'];
const results=[];
async function check(browser,width,role){
 const f=await setup(browser,width,role+'@example.invalid'),p=f.page;
 try{
  await p.evaluate(()=>navigate('dashboard'));
  const home=p.locator('#snote-dashboard-home');await p.locator('#snote-dashboard-home[data-state=ready]').waitFor();
  await p.locator('#snote-dealer-scheduler[data-state=ready]').waitFor();
  if(role==='accountant'){
   assert.equal(await home.getAttribute('data-mode'),'accountant');
   for(const kind of removed)assert.equal(await home.locator('[data-work-kind="'+kind+'"]').count(),0);
   assert.equal(await home.locator('.snote-home-priorities,.snote-home-priority-grid').count(),0,'No empty priorities section remains');
   assert.doesNotMatch(await home.innerText(),/이전등록 확인|미비 서류|정산서 미작성/);
   assert.equal(await home.locator(':scope > .snote-accountant-overview').count(),1);
   assert.equal(await home.locator('.snote-accountant-summary').count(),1);
   assert.equal(await home.locator('#snote-dealer-scheduler').count(),1);
   const days=await home.locator('[role=gridcell]').count();assert(days>=28&&days<=42&&days%7===0,'Existing calendar retains complete weeks');
   assert.equal(await home.locator('.snote-accountant-finance-list').count(),1);
  }else{
   assert.equal(await home.getAttribute('data-mode'),'owner');
   assert.equal(await home.locator('.snote-home-long-inventory').count(),1,'Dealer long-inventory panel remains');
   assert.equal(await home.locator('[data-work-kind=long-inventory]').count(),1);
  }
  await p.evaluate(()=>window.dispatchEvent(new Event('snote:home-workflow-changed')));
  await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  if(role==='accountant')assert.equal(await home.locator('[data-work-kind]').count(),0,'Refresh cannot restore removed cards');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await p.screenshot({path:path.join(OUT,role+'-'+width+'.png'),fullPage:true});
  results.push({role,width,passed:true});await f.finish();await f.context.close();
  console.log('PASS',role,width,'dashboard priority-card scope and retained overview/calendar/finance');
 }catch(error){await p.screenshot({path:path.join(OUT,'failure-'+role+'-'+width+'.png'),fullPage:true}).catch(()=>{});await f.context.close().catch(()=>{});throw error;}
}
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});try{for(const width of [1440,390])await check(browser,width,'accountant');await check(browser,1440,'dealer');fs.writeFileSync(path.join(OUT,'results.json'),JSON.stringify({passed:true,results,realProductionReads:0,realProductionWrites:0},null,2)+'\n');}finally{await browser.close();}})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
