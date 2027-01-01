'use strict';
// Real detail form and save pipeline. All data and HTTP are fixtures.
const assert=require('node:assert/strict');
const {chromium}=require('./encar/node_modules/playwright');
const {fixture,setBrowser,finish}=require('./encar/browser-smoke.cjs');

async function run(){
 const f=await fixture(1440,null,{lookupUnavailable:true}),p=f.page;
 try{
  await p.evaluate(async()=>{
    await closeVehicle({discard:true,animate:false});
    for(const car of cars){
      car.registrationFormat='TEST-X';
      car.registrationEvidence={name:car.model,format:car.registrationFormat,seatingCapacity:5,reviewed:true};
    }
    const rows=cars.map(SnoteMoney.storeCar);
    localStorage.setItem(carsStoreKey(currentUser.username),JSON.stringify(rows));
    await zc86Cloud.flush();
    window.__encarFixtureCars=structuredClone(rows);
    openVehicle(cars[0].id);
  });
  const save=async i=>p.evaluate(async i=>{
    if(!await saveVehicleCosts({closeAfterSave:false}))throw Error('Detail save failed');
    hideVehicleSaveSuccess();
    const local=cars[i],remote=__encarFixtureCars.find(row=>row.id===local.id);
    return [local.registrationEvidence.reviewed,remote.registrationEvidence.reviewed,
      remote.registrationEvidence.seatingCapacity,snote334IndependentFamily(local)];
  },i);
  await p.locator('#detail-km').fill('12670');
  await p.locator('#detail-sell').fill('32000000');
  assert.deepEqual(await save(0),[true,true,5,true]);
  await p.locator('#detail-registration-extract').click();
  await p.locator('#detail-evidence-tax-seatingCapacity').fill('7');
  assert.deepEqual(await save(0),[false,false,7,false]);
  await p.evaluate(async()=>{await closeVehicle({discard:true,animate:false});openVehicle(cars[1].id);});
  await p.locator('#detail-plate').fill('989마4000');
  assert.deepEqual(await save(1),[false,false,5,false]);
  console.log('PASS price and mileage preserve review, changes to seats or plate revoke it locally and after ACK');
 }finally{await finish(f);}
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',
   args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking']});
 setBrowser(browser);try{await run();}finally{await browser.close();}
})().catch(error=>{console.error(error.stack?.slice(0,1300));process.exitCode=1;});
