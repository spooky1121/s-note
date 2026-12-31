'use strict';
// Synthetic document, local Google Vision response, production parser and
// database function. Never contacts Vision, customer storage or a real tenant.
const assert=require('node:assert/strict');
const {chromium}=require('./encar/node_modules/playwright');
const {setBrowser,finish}=require('./encar/browser-smoke.cjs');
const W=require('./registration-wizard.browser.cjs');
const {database,read}=require('./vehicle-prices-2027.sql.cjs');
const {extractRegistrationReport}=require('../functions/_shared/registration-extract.mjs');
const text=['차종 중형 승용','용도 자가용','차명 Model Y Long Range','형식 및 모델연도 003 2025',
  '제작연월 2024.11','원동기형식 3D3','연료의 종류 전기','최초등록일 2025-01-02'].join('\n');
async function run(db,width){
 const f=await W.setup(width),p=f.page,el=id=>p.locator('#'+id);
 p.setDefaultTimeout(9000);
 let calls=0;
 try{
  const verifyUpload=await require('./purchase-document-storage.cjs')(f);
    await p.exposeFunction('priceDb',read(db));
  await p.evaluate(()=>{
    const client=__encarFixtureState.client,prior=client.rpc;
    client.rpc=async(name,args)=>name==='snote_vehicle_price_lookup'?{data:await priceDb(args.q),error:null}:prior(name,args);
  });
  await p.route('**/api/ocr',async route=>{
    calls++;assert.equal(route.request().headers()['x-snote-tax-evidence'],'1');
    const fields={model:'Model Y Long Range',registrationFormat:'003',year:'2025',manufactureYearMonth:'2024-11'};
    const {taxEvidence}=extractRegistrationReport({text},fields,true);
    await route.fulfill({json:{ok:true,engine:'google-vision',fields,taxEvidence}});
  });
  assert(await el('purchase-doc').isVisible());
  await p.evaluate(async text=>{
    const c=document.createElement('canvas');c.width=1000;c.height=1200;
    const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,c.width,c.height);g.fillStyle='black';g.font='26px sans-serif';
    text.split('\n').forEach((s,i)=>g.fillText(s,72,i*45+70));
    const dt=new DataTransfer();
    dt.items.add(new File([await new Promise(r=>c.toBlob(r))],'synthetic.png',{type:'image/png'}));
    const file=document.querySelector('#purchase-doc input');file.files=dt.files;file.dispatchEvent(new Event('change'));
  },text);
  assert.equal(calls,0);
  await p.locator('#purchase-doc [data-doc=run]').click();
  await el('registration-crop').waitFor();
  const canvas=p.locator('#registration-crop canvas').first();await canvas.scrollIntoViewIfNeeded();
  const box=await canvas.boundingBox();await p.mouse.move(box.x+2,box.y+2);await p.mouse.down();
  await p.mouse.move(box.x+box.width-3,box.y+box.height*.4);await p.mouse.up();
  assert.equal(calls,0);
  await p.locator('#registration-crop [data-crop=confirm]').click();
  await p.waitForFunction(()=>!document.querySelector('#purchase-doc [data-doc=run]').disabled);
  assert.equal(calls,1);
  assert.equal(await el('new-registration-format').inputValue(),'003');
  assert.equal(await el('new-make').inputValue(),'테슬라');
  assert.equal(await el('new-group').inputValue(),'모델 Y');
  assert.equal(await el('new-generation').inputValue(),'모델 Y');
  assert.equal(await p.evaluate(()=>snote98Choice('grade')),'롱 레인지 AWD');
  assert.equal(await el('purchase-doc-tax-firstRegistrationDate').inputValue(),'2025-01-02');
  assert.equal(await el('purchase-doc-tax-origin').inputValue(),'imported');
  assert.equal(await el('new-year').inputValue(),'2025');
  assert.equal(await el('new-manufacture-year-month').inputValue(),'2024-11');
  assert.equal(await p.evaluate(()=>{const e=document.querySelector('#purchase-registration-step-1');return e.scrollWidth<=e.clientWidth+2}),true);
  await el('new-purchase-date').fill('2027-01-01');
  await el('purchase-registration-next').click();await W.currentStep(p,2);
  await el('new-buy').fill('27000000');await el('new-tax-stock').check();
  await el('pv-history').selectOption('unchanged');
  await p.waitForFunction(()=>document.getElementById('new-acquisitionTax').value==='357,000');
  const info=await p.evaluate(()=>SnotePurchaseTax.read().valuation);
  assert.deepEqual([info.rawFormat,info.searchFormat,info.method,info.lookupYear,info.selection.row,info.selection.priceWon,info.calculation.rateText,info.calculation.standardWon],
    ['003','3','tesla-003-2027',2027,495,68000000,'0.500',34000000]);
  await el('purchase-registration-previous').click();await el('purchase-registration-next').click();
  await el('purchase-registration-next').click();await W.currentStep(p,3);
  const {row}=await W.completeAndWait(p);
    await verifyUpload(row.id);
  assert.equal(row.registrationFormat,'003');assert.equal(row.registrationEvidence.name,'Model Y Long Range');
  assert.equal(row.costs.acquisitionTax,357000);assert.equal(calls,1);
  assert.equal(row.inventoryAcquisitionTax.valuation.method,'tesla-003-2027');
  console.log('PASS inline',width);
 }catch(e){
   console.log(await p.evaluate(()=>['#purchase-doc p','#purchase-registration-message','#pv-match','#new-tax-result','#new-grade','#purchase-doc-tax-count'].map(q=>document.querySelector(q)?.textContent?.slice(0,120))),f.errors.slice(0,2));throw e;
 }finally{await finish(f);}
}
(async()=>{
 const db=await database();await db.exec("set role authenticated;set fixture.session='active';set fixture.actor='dealer'");
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking']});
 setBrowser(browser);try{for(const w of [1440,390])await run(db,w);}finally{await browser.close();await db.close();}
})().catch(e=>{console.error(e.stack?.slice(0,480));process.exitCode=1;});
