'use strict';
// The existing fixture intercepts every request and persists only synthetic vehicles.
const assert=require('node:assert/strict');
const {chromium}=require('./encar/node_modules/playwright');
const {fixture,setBrowser,finish}=require('./encar/browser-smoke.cjs');
const ownerId='cld_111111111111411181';
const initial=[1,2].map(i=>({id:'encar-car-'+i,ownerId,model:'합성 차량 '+i,plate:i===1?'12가3456':'34나5678',year:2026,km:'10,000',buy:10000000,sell:12000000,moneyUnit:'KRW',purchaseAt:'2026-01-01',status:'판매중',costs:{},repairItems:[]}));
const save=p=>p.evaluate(async()=>{const ok=await saveVehicleCosts({closeAfterSave:false});hideVehicleSaveSuccess();return ok;});
const stored=p=>p.evaluate(()=>__encarFixtureCars.map(SnoteMoney.car));
async function check(width){
 const f=await fixture(width,initial,{lookupUnavailable:true}),p=f.page;
 try{
  await p.locator('#design-vehicle-tab-money').click();
  const panel=p.locator('.vehicle-adjustments'),labels=panel.locator('.income-label'),amounts=panel.locator('.income-amount');
  const total=panel.locator('#vehicle-income-total');
  await labels.first().fill('탁송 환급');await amounts.first().fill('150001');
  await panel.locator('.repair-memo').fill('판금');await panel.locator('.repair-amount').fill('70000');
  assert.equal(await total.textContent(),'150,001원');
  assert.deepEqual(await p.locator('#detail-cost-summary strong').allTextContents(),['70,000원','10,070,000원','2,080,001원']);
  const geometry=await panel.evaluate(root=>{
   const [a,b]=[...root.children].map(e=>e.getBoundingClientRect());
   return {stacked:b.top>=a.bottom,overlap:a.right>b.left+1&&a.bottom>b.top+1,overflow:[root,...root.children].some(e=>e.scrollWidth>e.clientWidth+1)};
  });
  assert.equal(geometry.overlap,false);assert.equal(geometry.overflow,false);
  assert.equal(geometry.stacked,width<760);
  if(process.env.INCOME_SHOTS)await panel.screenshot({path:process.env.INCOME_SHOTS+'/income-'+width+'.png'});
  await panel.locator('[aria-label="수익 항목 추가"]').click();
  await labels.last().fill('추가 정산');
  assert.equal(await total.textContent(),'150,001원');
  await amounts.last().fill('20000');
  await p.evaluate(()=>renderVehicle());
  assert.deepEqual(await labels.evaluateAll(es=>es.map(e=>e.value)),['탁송 환급','추가 정산']);
  assert.equal(await total.textContent(),'170,001원');
  assert(await save(p));
  const [car,other]=await stored(p);
  assert.deepEqual(car.vehicleIncomeItems,[{label:'탁송 환급',amountWon:150001},{label:'추가 정산',amountWon:20000}]);
  assert(!other.vehicleIncomeItems);assert.equal(car.costs.repair,70000);
  assert.equal(await p.evaluate(()=>snoteVehicleHasChanges()),false);
  await p.evaluate(()=>{snoteVehicleCloseNow();cars=normalizedCars(__encarFixtureCars,currentUser.username);openVehicle('encar-car-2');});
  assert.equal(await total.textContent(),'0원');
  await p.evaluate(()=>{snoteVehicleCloseNow();openVehicle('encar-car-1');});
  await p.locator('#design-vehicle-tab-money').click();
  assert.equal(await total.textContent(),'170,001원');
  await panel.locator('[aria-label="수익 항목 삭제"]').last().click();
  assert.equal(await total.textContent(),'150,001원');
  await labels.first().fill('');assert.equal(await save(p),false);
  assert.equal((await stored(p))[0].vehicleIncomeItems.length,2);
  await panel.locator('[aria-label="수익 항목 삭제"]').click();
  assert(await save(p));assert.deepEqual((await stored(p))[0].vehicleIncomeItems,[]);
  if(width===1440){
   await p.evaluate(()=>{
    snoteVehicleCloseNow();
    const car=cars[0];Object.assign(car,{status:'판매완료',soldPrice:13000000,soldAt:'2026-12-10'});
    car.saleRegistrationIncome=SnoteSaleRegistrationModel.create(car,[{id:'commission',label:'수수료',amountWon:60000},{id:'insurance',label:'보험',amountWon:0},{id:'finance',label:'할부금융',amountWon:0}]);
    route='sell';openVehicle(car.id);
   });
   await p.locator('#design-vehicle-tab-money').click();
   await labels.first().fill('기타 수익');await amounts.first().fill('50000');
   assert.equal(await total.textContent(),'110,000원');
   assert(await save(p));
   assert.deepEqual(await p.evaluate(()=>{
    const rows=__encarFixtureCars.map(SnoteMoney.car),m=snoteDealerFinanceModel(rows,new Date(2026,11,15));
    return [m.profit.total,m.profit.income,monthMarginStats('2026-12',rows).margin,SnoteSaleRegistrationModel.incomeWon(rows[0])];
   }),[3040000,110000,3040000,60000]);
  }
  console.log('PASS',width,'income, expenses, draft, save, reopen, delete');
 }finally{await finish(f);}
}
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});setBrowser(browser);try{for(const width of [1440,390])await check(width);}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
