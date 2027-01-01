'use strict';
// Real registration, image region picker, parsers and PostgreSQL lookup.
// No network, production images, remote OCR, paid quota or live writes.
const {chromium}=require('./encar/node_modules/playwright');
const {finish,setBrowser}=require('./encar/browser-smoke.cjs');
const W=require('./registration-wizard.browser.cjs');
const {database,read}=require('./vehicle-prices-2027.sql.cjs');
const {extractRegistrationReport}=require('../functions/_shared/registration-extract.mjs');
const assert=require('node:assert/strict');
const output=process.env.SNOTE_UI_OUTPUT_DIR||'/tmp';
const text=['제작사 TESLA','원산지 외산','차종 중형 승용','용도 자가용','차명 Model Y Long Range',
  '형식 및 모델연도 3 2025','제작연월 2024.11','원동기형식 3D3','연료의 종류 전기','최초등록일 2025-01-02'].join('\n');
async function run(db,width) {
  const f=await W.setup(width),p=f.page, el=id=>p.locator('#'+id);
  let calls=0,queries=0,failLookup=false;
  try {
    await require('./purchase-document-storage.cjs')(f);
    await p.exposeFunction('fixtureDb',async q=>{queries++;if(failLookup)throw Error('fixture lookup failure');return read(db)(q);});
    await p.evaluate(()=>{
      // Keep both the current form and the wizard prefill in the previous
      // tax year until the test explicitly crosses the Jan 1 boundary.
      snotePurchaseDay=()=>'2026-12-31';
      document.getElementById('new-purchase-date').value=snotePurchaseDay();
      const client=__encarFixtureState.client, prior=client.rpc;
      client.rpc=async(name,args)=>name==='snote_vehicle_price_lookup'?{data:await fixtureDb(args.q),error:null}:prior(name,args);
    });
    await p.route('**/api/ocr',async r=>{
      const request=r.request();calls++;
      assert.equal(request.headers()['x-snote-tax-evidence'],'1');
      assert.equal(request.headers()['content-type'],'image/jpeg');
      const {taxEvidence}=extractRegistrationReport({text},{},true);
      await r.fulfill({json:{ok:true,engine:'google-vision',taxEvidence,fields:{model:'Model Y Long Range',registrationFormat:'3 2025',year:'2025',manufactureYearMonth:'2024-11'}}});
    });
    if(width===1440){
      await p.evaluate(async text=>{
        await closeAdd();openAutoRegistration();
        const canvas=document.createElement('canvas');canvas.width=1100;canvas.height=1600;
        const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,1100,1600);
        ctx.fillStyle='black';ctx.font='30px sans-serif';
        text.split('\n').forEach((line,i)=>ctx.fillText(line,80,80+i*40));
        const blob=await new Promise(resolve=>canvas.toBlob(resolve));
        const file=new File([blob],'fixture.png',{type:'image/png'});
        handleAutoRegistrationFile({target:{files:[file]}});
      },text);
      await el('registration-crop').waitFor();
      assert.equal(calls,0);
      const canvas=p.locator('#registration-crop canvas').first(),box=await canvas.boundingBox();
      await p.mouse.move(box.x+1,box.y+1);await p.mouse.down();
      await p.mouse.move(box.x+box.width-1,box.y+box.height*.35);await p.mouse.up();
      await p.locator('#registration-crop [data-crop=confirm]').click();
      await p.waitForFunction(()=>!zc77Busy&&document.getElementById('zc-auto-reg-tax-make').value==='TESLA');
      assert.equal(calls,1);
      const e=await p.evaluate(()=>SnoteRegistrationTaxReview.read());
      assert.deepEqual([e.category,e.origin,e.make,e.name,e.format,e.fuel],['passenger','imported','TESLA','Model Y Long Range','3','전기']);
      await p.evaluate(()=>continueAutoRegistration());
      await el('overlay').waitFor({state:'visible'});
    }
    await W.identity(p,'Model Y Long Range');
    await el('snote98-make-input').fill('TESLA');
    await el('new-registration-format').fill('3');
    await el('new-manufacture-year-month').fill('2024-11');
    await el('new-purchase-date').fill('2026-12-31');
    await el('purchase-registration-next').click();
    await W.currentStep(p,2);
    await el('new-buy').fill('27000000');
    await el('new-tax-category').selectOption('passenger');
    await el('new-tax-use').selectOption('private');
    await el('new-tax-stock').check();
    assert.equal(await el('pv-origin').isVisible(),false);
    assert.equal(queries,0);
    await el('purchase-registration-previous').click();
    await el('new-purchase-date').fill('2027-01-01');
    await el('purchase-registration-next').click();
    await W.currentStep(p,2);
    if(width===1440){
      assert.equal(await el('pv-origin').inputValue(),'imported');
      assert.equal(await el('pv-fuel').inputValue(),'전기');
    }else{
      await el('pv-origin').selectOption('imported');
      await el('pv-fuel').fill('전기');
    }
    await el('pv-history').selectOption('unchanged');
    await p.waitForFunction(()=>document.getElementById('new-acquisitionTax').value==='357,000');
    assert.equal(await el('new-tax-standard').inputValue(),'34,000,000');
    assert.match(await el('pv-value').textContent(),/68,000,000원.*0.500/);
    assert.match(await el('pv-match').textContent(),/495행/);
    await el('pv-match').scrollIntoViewIfNeeded();
    assert.equal(await p.evaluate(()=>document.querySelector('#new-tax').scrollWidth<=document.querySelector('#new-tax').clientWidth+1),true);
    await p.screenshot({path:output+'/lookup-'+width+'.png'});
    // Keep the real purchase form open, with a fixture DB and no writes.
    const change=async patch=>{
      await p.evaluate(values=>{
        for(const [k,v] of Object.entries(values))document.getElementById('pv-'+k).value=v;
        updateAddSummary();
      },patch);
      await p.waitForFunction(()=>!document.getElementById('pv-match').textContent.includes('조회 중'));
    };
    const before=await p.evaluate(()=>Object.fromEntries(['name','make','format','fuel','year','model-year'].map(k=>[k,document.getElementById('pv-'+k).value])));
    const originalMonth=await el('new-manufacture-year-month').inputValue();
    const month=v=>p.evaluate(value=>{document.getElementById('new-manufacture-year-month').value=value;updateAddSummary();},v);
    await month('');
    await change({make:'BMW',name:'Z4 sDrive20i MSP',format:'HF71',fuel:'휘발유',year:'2024','model-year':'2025'});
    assert.match(await el('pv-match').textContent(),/유력.*M Sport Package/);
    assert.equal((await p.evaluate(()=>SnotePurchaseTax.read())).valuation.selection.priceWon,61000000);
    await change({make:'미니',name:'클럽맨',format:'XJ31',fuel:'휘발유',year:'2018','model-year':'2019'});
    assert.match(await el('pv-match').textContent(),/유력.*905행/);
    assert.match(await el('new-tax-badge').textContent(),/유력/);
    const mini=await p.evaluate(()=>SnotePurchaseTax.read());
    assert.equal(mini.valuation.selection.matched,'likely');
    assert.equal(mini.valuation.calculation.basisYear,2018);
    assert.equal(mini.provisional,true);
    await el('new-acquisitionTax').fill('0');
    await change({'model-year':'2016',year:'2016'});
    assert.equal(await el('new-acquisitionTax').inputValue(),'0');
    assert.equal(await el('new-tax-badge').textContent(),'직접입력');
    await el('new-tax-restore').click();
    assert.match(await el('pv-match').textContent(),/904행/);
    await change({'model-year':''});
    assert.equal(await el('pv-candidates').inputValue(),'');
    await change({make:'기아',origin:'domestic',name:'레이',format:'TAM52CW-B-4-G7A',fuel:'전기',year:'2026','model-year':'2026'});
    // Existing stock relief still applies to the stated price. No EV subtraction.
    assert.equal(await el('new-acquisitionTax').inputValue(),'0');
    assert.match(await el('new-tax-badge').textContent(),/전기차 감면 미적용/);
    await el('new-tax-stock').uncheck();
    assert.equal(await el('new-acquisitionTax').inputValue(),'1,890,000');
    assert.equal((await p.evaluate(()=>SnotePurchaseTax.read())).relief,'none');
    await el('new-tax-stock').check();
    assert.match(await el('pv-comparisons').textContent(),/26,040,000원.*27,120,000원.*27,740,000원/);
    assert.equal(await el('pv-candidates').inputValue(),'');
    await change({make:'벤츠',origin:'imported',fuel:'휘발유',name:'구형 시험차',format:'NO-SUCH-FORMAT',year:'2000','model-year':'2000'});
    assert.equal(await el('new-tax-badge').textContent(),'확인 필요');
    assert.equal(await el('new-acquisitionTax').inputValue(),'');
    assert.equal(await el('pv-fallback').isVisible(),true);
    await el('pv-initial').fill('50000001');
    await el('pv-initial-ok').check();
    assert.match(await el('pv-value').textContent(),/20년 초과/);
    assert.equal(await el('new-tax-standard').inputValue(),'');
    await change({year:'2024','model-year':'2025'});
    await el('pv-initial').fill('50000001');
    await el('pv-initial-ok').check();
    await p.waitForFunction(()=>document.getElementById('new-tax-standard').value==='25,000,000');
    assert.equal(await p.evaluate(()=>SnotePurchaseTax.read().valuation.method),'initialPrice');
    failLookup=true;
    await change({format:'TEST-NETWORK-ERROR'});
    assert.match(await el('pv-match').textContent(),/조회 실패/);
    assert.doesNotMatch(await el('new-tax-badge').textContent(),/미조회/);
    failLookup=false;
    await change({year:'2021'});
    assert.doesNotMatch(await el('new-tax-badge').textContent(),/미조회/);
    await month(originalMonth);
    await change(before);
    await el('pv-name').fill('Model Y');
    await p.waitForFunction(()=>document.getElementById('pv-match').textContent.includes('확인 필요'));
    assert.equal(await el('new-tax-standard').inputValue(),'');
    assert.equal(await el('pv-candidates').inputValue(),'');
    assert.match(await el('new-tax-hint').textContent(),/잠정·과표 확인 필요/);
    await el('pv-name').fill('Model Y Long Range');
    await p.waitForFunction(()=>document.getElementById('new-acquisitionTax').value==='357,000');
    await el('new-acquisitionTax').fill('0');
    await el('pv-name').fill('Model Y RWD');
    await p.waitForFunction(()=>document.getElementById('pv-match').textContent.includes('497행'));
    assert.equal(await el('new-acquisitionTax').inputValue(),'0');
    await el('pv-name').fill('Model Y Long Range');
    await p.waitForFunction(()=>document.getElementById('pv-match').textContent.includes('495행'));
    await el('new-tax-restore').click();
    await el('purchase-registration-next').click();
    await W.currentStep(p,3);
    const {row}=await W.completeAndWait(p);
    assert.equal(await p.evaluate(()=>registrationUploads.length),0,'A manual crop without verified IDs cannot attach an original');
    assert.equal(row.costs.acquisitionTax,357000);assert.equal(row.inventoryAcquisitionTax.appliedBaseWon,34000000);
    const meta=row.inventoryAcquisitionTax.valuation;
    assert.equal(row.registrationDates.acquiredOn,'2027-01-01');
    assert.equal(row.registrationDates.manufactureYear,'2024');
    if(width===1440){
      assert.equal(row.registrationDates.modelYear,'2025');
      assert.equal(row.registrationDates.firstRegistrationDate,'2025-01-02');
    }
    assert.equal(meta.calculation.yearSource,'manufactureYear');
    assert.equal(meta.selection.row,495);assert.equal(meta.standardSource,'db');
    assert.equal(meta.calculation.rateText,'0.500');assert.equal(meta.identity.manufactureYear,'2024');
    assert.equal((await W.writes(p)).writes.length,1);
    console.log('PASS',width,{calls,queries,amount:row.costs.acquisitionTax});
  }catch(error){
    console.error(await p.evaluate(()=>['pv-match','pv-value','new-tax-result','new-tax-hint','purchase-registration-message','zc-auto-reg-status','toast'].map(k=>document.getElementById(k)?.textContent)),f.errors);
    await p.screenshot({path:output+'/fail-'+width+'.png'});throw error;
  }finally{await finish(f);}
}
(async()=>{
  const db=await database();
  await db.exec("set role authenticated;set fixture.session='active';set fixture.actor='dealer'");
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking']});
  setBrowser(browser);
  try{for(const width of [1440,390])await run(db,width);}finally{await browser.close();await db.close();}
})().catch(error=>{console.error(error.message,error.stack?.slice(0,400));process.exitCode=1;});
