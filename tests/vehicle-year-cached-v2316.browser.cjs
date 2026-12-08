'use strict';
// Actual application routes with a deliberately missing cached-HTML dependency.
// Auth, company membership and all car data are synthetic; no production calls.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('./encar/node_modules/playwright'),{fixture,setBrowser,finish}=require('./encar/browser-smoke.cjs');
const {backend:accountantBackend,setup:accountantSetup}=require('./accountant-refinements-v2246.browser.cjs');
const {constants:{COMPANY}}=require('./dealer-scheduler.browser.cjs');
const OUT=process.env.YEAR_CACHED_ARTIFACTS||'/workspace/work/friends-messages-v2316/year-cached';fs.mkdirSync(OUT,{recursive:true});
const initial=()=>['encar-car-1','encar-car-2'].map((id,i)=>({id,ownerId:'cld_111111111111411181',model:'합성 캐시 연식 '+i,plate:i?'34나5678':'12가3456',year:i?2023:2024,...(i?{}:{yearMonth:'2024-05'}),km:'10,000',buy:10000000,sell:12000000,moneyUnit:'KRW',purchaseAt:'2026-01-01',status:i?'판매완료':'판매중',...(i?{soldAt:'2026-02-01',soldPrice:12000000}:{}),costs:{},repairItems:[],inventoryLoan:i?0:1000000,inventoryLender:i?'':'KB캐피탈'}));
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});setBrowser(browser);let f;try{
 f=await fixture(1440,initial());const p=f.page;
 const before=await p.evaluate(()=>({cars:JSON.stringify(__encarFixtureCars),writes:__encarFixtureWrites.length}));
 await p.evaluate(async()=>{await closeVehicle({discard:true});window.__savedVehicleYear=SnoteVehicleYear;delete window.SnoteVehicleYear;});
 assert.equal(await p.evaluate(()=>typeof window.SnoteVehicleYear),'undefined');
 const results=[];
 for(const [page,plate,year]of[['buy','12가3456','24년5월'],['sell','34나5678','23년식']]){
  await p.evaluate(page=>navigate(page),page);await p.waitForFunction(page=>route===page,page);if(page==='sell'){const all=p.getByRole('button',{name:'전체 기간 보기',exact:true});if(await all.isVisible())await all.click();}
  const content=await p.locator('#list-screen').innerText();assert(content.includes(plate),content);assert(content.includes(year),content);assert.equal(await p.evaluate(()=>typeof window.SnoteVehicleYear),'undefined');results.push({page,plate,year,passed:true});
 }
 await p.evaluate(()=>openVehicle('encar-car-1'));assert.equal(await p.locator('#detail-year').inputValue(),'2024-05');assert.match(await p.locator('#vehicle-meta').innerText(),/24년5월/);assert.equal(await p.evaluate(()=>snoteVehicleHasChanges()),false);
 const after=await p.evaluate(()=>({cars:JSON.stringify(__encarFixtureCars),writes:__encarFixtureWrites.length}));assert.deepEqual(after,before);
 await p.evaluate(()=>{window.SnoteVehicleYear=__savedVehicleYear;delete window.__savedVehicleYear;});await finish(f);f=null;
 // Inventory finance requires a genuine synthetic accountant login and company
 // projection. The dealer fixture above deliberately cannot enter that route.
 const state=accountantBackend(),datasets=state.companyData.get(COMPANY).datasets,financeCar=datasets.flatMap(row=>row.payload).find(car=>car.plate==='11가1001');assert(financeCar);financeCar.year=2024;financeCar.yearMonth='2024-05';
 const accounting=await accountantSetup(browser,1440,'accountant@example.invalid',state),q=accounting.page,financeBefore=JSON.stringify(datasets);
 try{await q.evaluate(()=>{window.__savedVehicleYear=SnoteVehicleYear;delete window.SnoteVehicleYear;});await q.evaluate(()=>navigate('inventoryFinance'));await q.waitForFunction(()=>route==='inventoryFinance'&&document.getElementById('inventory-finance-tbody')?.textContent.includes('11가1001'));const content=await q.locator('#inventory-finance-tbody').innerText();assert.match(content,/24년(?:5월|식)/);assert.equal(await q.evaluate(()=>typeof window.SnoteVehicleYear),'undefined');assert.equal(JSON.stringify(datasets),financeBefore);await q.evaluate(()=>{window.SnoteVehicleYear=__savedVehicleYear;delete window.__savedVehicleYear;});await accounting.finish();results.push({page:'inventoryFinance',role:'accountant',plate:'11가1001',passed:true});}catch(error){await accounting.context.close().catch(()=>{});throw error;}
 fs.writeFileSync(path.join(OUT,'results.json'),JSON.stringify({syntheticOnly:true,helperMissing:true,canonicalUnchanged:true,results},null,2)+'\n');console.log(JSON.stringify(results));
 }finally{await f?.context.close().catch(()=>{});await browser.close();}})().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
