'use strict';
// Synthetic login, vehicles, payments and price RPC. Only static official
// reference files are used. Chromium is never allowed to reach a live host.
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {chromium}=require('./encar/node_modules/playwright');
const {setup}=require('./quote-cost-guides-v2210.browser.cjs');
const {finish}=require('./encar/browser-smoke.cjs');
const source=p=>p.evaluate(()=>JSON.stringify([cars,__encarFixtureCars,__encarFixtureWrites]));
const inspect=p=>p.evaluate(()=>{
  const q=SnoteQuoteTransferUI.snapshot();
  const totals=['acquisition','bond-face','bond','transfer-subtotal','grand-total','bank-transfer'].map(id=>{
    const el=document.getElementById('quote-'+id);return el.tagName==='INPUT'?el.value:el.textContent;
  });
  return {totals,eco:q?.evStatus,base:q?.tax.baseWon};
});
async function check(b,width) {
 const f=await setup(b,width),p=f.page;
 p.setDefaultTimeout(8000);
 try{
  const saved=await source(p);
  const field=id=>p.locator('#quote-transfer-'+id);
  const input=async data=>{
    for(const [key,value] of Object.entries(data)){
      const el=field(key);
      if(typeof value==='boolean')await el.setChecked(value);
      else if(await el.evaluate(e=>e.tagName==='SELECT'))await el.selectOption(value);
      else await el.fill(String(value));
    }
  };
  const toggle=p.locator('#quote-transfer-details summary');
  await toggle.click();
  await p.waitForFunction(()=>document.querySelectorAll('#quote-transfer-regions option').length===16);
  assert.deepEqual((await inspect(p)).totals,['840,000','','138,545','1,542,001','13,542,001','1,542,001']);
  assert.match(await p.locator('#quote-acquisition').locator('xpath=../..').textContent(),/차량가 × 7%/);
  assert.equal(await p.locator('#quote-paper #quote-bond-face').count(),0);
  assert.doesNotMatch(await p.locator('#quote-paper').innerText(),/확인 필요|공채 즉시매도|합계 제외/);
  if(process.env.QUOTE_SCREEN_DIR) {
    await toggle.click();
    await p.screenshot({path:process.env.QUOTE_SCREEN_DIR+'/estimate-'+width+'.png'});
    await toggle.click();
  }
  assert.ok(await p.locator('.snote-transfer-panel').evaluate(e=>e.scrollWidth<=e.clientWidth+1&&e.getBoundingClientRect().right<=innerWidth+1&&e.getBoundingClientRect().bottom<=innerHeight+1));
  await input({acquiredOn:'2027-03-08',transferDate:'2027-03-10',region:'서울',category:'passenger',use:'private',
    cc:1998,seats:5,technology:'ordinary',standardWon:15000000,standardConfirmed:true});
  await p.waitForFunction(()=>SnoteQuoteTransferUI.snapshot()?.faceWon===900000);
  assert.deepEqual((await inspect(p)).totals,['840,000','900,000','138,545','1,542,001','13,542,001','1,542,001']);
  await input({bankSource:'합성 은행',bankDate:'2027-03-10',resaleWon:820000,feeWon:300,bankVerified:true});
  const normal=await inspect(p);
  assert.deepEqual(normal,{totals:['840,000','900,000','138,545','1,542,001','13,542,001','1,542,001'],base:12000000,eco:'불가능'});
  const evidence=await p.evaluate(()=>snoteQuoteBasis());
  assert.equal(evidence.final.taxWon,840000);assert.equal(evidence.comparison.bankCostWon,80300);assert.equal(evidence.comparison.bondRatePercent,6);
  assert.equal(evidence.versions.bond.length,64);assert.equal(evidence.versions.eco.length,64);
  assert.ok(!JSON.stringify(evidence).includes('합성 은행'));
  const download=p.waitForEvent('download');await field('save-basis').click();
  const file=await download;
  assert.deepEqual(JSON.parse(require('node:fs').readFileSync(await file.path(),'utf8')),evidence);
  await toggle.click();
  await p.emulateMedia({media:'print'});
  await p.evaluate(()=>document.fonts.ready);
  assert.deepEqual(await inspect(p),normal);
  assert.equal(await toggle.isVisible(),false);
  const pdf=await p.pdf({format:'A4',preferCSSPageSize:true,printBackground:true});
  const text=execFileSync('pdftotext',['-layout','-','-'],{input:pdf,encoding:'utf8'}).replace(/\s/g,'');
  assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,1);
  for(const amount of new Set(normal.totals.filter((_,i)=>i!==1)))assert.ok(text.includes(amount),'PDF amount missing '+amount);
  assert.ok(!text.includes('합성은행'));
  assert.ok(!/확인필요|즉시매도|합계제외|900,000/.test(text));
  assert.equal(text.match(/공채매입액/g)?.length,1);
  if(process.env.QUOTE_SCREEN_DIR) require('node:fs').writeFileSync(process.env.QUOTE_SCREEN_DIR+'/quote-'+width+'.pdf',pdf);
  const clearance=await p.evaluate(()=>document.querySelector('#quote-paper .q8-bottom').getBoundingClientRect().top-document.querySelector('#quote-paper .q8-bank-section').getBoundingClientRect().bottom);
  assert.ok(clearance>=0,'A4 footer overlap '+clearance);
  await p.emulateMedia({media:'screen'});
  await p.locator('#quote-acquisition').fill('0');await toggle.click();
  await input({saleWon:24000000,vatWon:1000000,vatConfirmed:true});await toggle.click();
  assert.equal((await inspect(p)).totals[0],'0');assert.equal((await inspect(p)).base,24000000);
  await p.locator('#quote-acquisition').locator('xpath=../..').locator('.snote-quote-estimate-reset').click();
  assert.equal((await inspect(p)).totals[0],'1,680,000');
  await toggle.click();await input({region:'대구'});
  assert.equal((await inspect(p)).totals[2],'269,455');
  await input({region:'제주'});assert.equal((await inspect(p)).totals[2],'269,455');
  await input({technology:'BEV',cc:0,region:'경기'});
  const electric=await inspect(p);assert.equal(electric.eco,'확인 필요');
  assert.equal(electric.totals[0],'1,680,000');assert.equal(electric.totals[1],'');
  // Real certified row from the bundled BEV registry. A date or a single
  // missing spec must immediately remove an earlier discount.
  await input({make:'테슬라',name:'Model 3 Long Range',fuel:'전기',efficiency:'5.6',voltage:360,
    capacity:236,rangeKm:528,drive:'4륜구동(상시)',tires:'235/45R18',standardConfirmed:true});
  const verifyEV=async(status,amount,discount)=>{
    const v=await inspect(p);
    assert.equal(v.eco,status);assert.equal(v.totals[0],amount);
    const basis=await p.evaluate(()=>snoteQuoteBasis());
    assert.equal(basis.calculated.discountWon,discount);
    assert.equal(basis.final.taxWon,Number(amount.replaceAll(',','')));
    assert.equal(v.totals[4],(24000000+basis.final.taxWon+basis.final.bondWon+563456).toLocaleString('ko-KR'));
    if(process.env.QUOTE_SCREEN_DIR) {
      await toggle.click();
      await p.screenshot({path:process.env.QUOTE_SCREEN_DIR+'/'+status+'-'+width+'.png'});
      await toggle.click();
    }
  };
  await verifyEV('확정','780,000',900000);
  // The statutory period ends after 2029; the same car is then not deducted.
  await input({transferDate:'2030-01-02',acquiredOn:'2030-01-02',standardConfirmed:true});
  await verifyEV('유력','1,680,000',0);
  await input({acquiredOn:'2027-03-08',transferDate:'2027-03-10',standardConfirmed:true});
  await verifyEV('확정','780,000',900000);
  await input({acquiredOn:'2026-12-31',standardConfirmed:true});
  await verifyEV('확정','280,000',1400000);
  await input({tires:''});
  await verifyEV('확인 필요','1,680,000',0);
  await input({legalException:true});assert.equal((await inspect(p)).totals[0],'1,680,000');
  await toggle.click();
  await p.emulateMedia({media:'print'});
  assert.ok(!await p.locator('#quote-acquisition + .snote-quote-unknown').isVisible());
  const pending=await p.pdf({format:'A4',preferCSSPageSize:true,printBackground:true});
  assert.ok(!execFileSync('pdftotext',['-layout','-','-'],{input:pending,encoding:'utf8'}).replace(/\s/g,'').includes('확인필요'));
  await p.emulateMedia({media:'screen'});
  await p.evaluate(()=>closeQuotePreview());
  assert.equal(await p.evaluate(()=>SnoteQuoteTransferUI.snapshot()),null);
  assert.equal(await source(p),saved);
  await p.evaluate(()=>openQuotePreview());await toggle.waitFor();
  assert.equal(await field('saleWon').inputValue(),'12,000,000');
  assert.equal(await field('region').inputValue(),'');
  assert.equal(await source(p),saved);
  await p.evaluate(()=>{
    window.snoteVehicleTaxonomyBridge={
      context:()=>({canWrite:true}),prices:async()=>({
        source:SnoteVehiclePriceLookup.source,rules:SnoteVehicleStandardValue.rules,total:1,candidates:[{
          category:'passenger',rawCategory:'승용',origin:'domestic',priceWon:27001000,eco:true,
          sheet:'국산 1-1.승용(형식·친환경)',kind:'format',serial:1,row:6,
          make:'가상사',makeKey:'가상사',name:'시험차',nameKey:'시험차',
          format:'TEST',formatKey:'TEST',model:'',modelKey:'',fuel:'전기',fuelKey:'전기',
          standards:{private:[0,0,0,13986000]}}]})
    };
  });
  await toggle.click();
  await input({category:'passenger',use:'private',origin:'domestic',make:'가상사',name:'시험차',
    format:'TEST',fuel:'전기',manufactureYearMonth:'2024-11',history:'unchanged',acquiredOn:'2027-03-08'});
  await p.waitForFunction(()=>SnoteQuoteTransferUI.snapshot()?.comparison.assessment.standardSource==='official');
  assert.equal((await inspect(p)).totals[0],'840,000');
  assert.equal(await p.evaluate(()=>snoteQuoteBasis().sources.price.row),6);
  assert.equal(await source(p),saved);
  console.log('verified new customer quote, fees, override, exemption, receipt & A4',width);
 }catch(error){
   console.error({width,errors:f.errors,unexpected:f.unexpected.slice(0,3),state:await inspect(p),detail:await p.evaluate(()=>document.querySelector('.snote-transfer-result')?.innerText.slice(0,190))});
   throw error;
 }finally{await finish(f);}
}
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--host-resolver-rules=MAP * ~NOTFOUND']});
 try{for(const width of [1440,390])await check(b,width);}finally{await b.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
