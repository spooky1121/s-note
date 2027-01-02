'use strict';
// Synthetic vehicle, account and payment fixture. Chromium is offline.
// The app loads its real bundled quote rules, registry and UI.
const assert = require('node:assert/strict');
const {createRequire} = require('node:module');
const smoke = require.resolve('./encar/browser-smoke.cjs');
const {chromium} = createRequire(smoke)('playwright');
const {fixture, setBrowser, finish} = require(smoke);

// Like the original v1 inventory tax records, monetary costs on the wire
// are in 만원 and snapshot amounts are in 원. The quote is a separate draft.
function savedCar(confirmedZero) {
  const priceWon = confirmedZero ? 33000000 : 32790000;
  return {
    id:'encar-car-1',model:'합성 검증 차량',plate:'12가3456',year:2026,status:'판매중',
    km:'10,000',buy:priceWon/10000,sell:2400,purchaseAt:'2026-12-30',
    costs:{acquisitionTax:confirmedZero ? 0 : 34.429,performanceInspection:12.3456},
    inventoryAcquisitionTax:{
      version:1,mode:confirmedZero ? 'confirmed' : 'auto',priceWon,
      purchaseDate:'2026-12-30',acquiredOn:'2026-12-30',ruleId:'kr-inventory-2025-v1',
      category:'passenger',use:'private',stock:true,noDeclaration:false,exception:'',
      standardWon:null,vatWon:null,basis:'price',basisWon:null,vatConfirmed:false,
      electric:false,lightRelief:false
    }
  };
}

async function inventory(page) {
  return page.evaluate(() => {
    const cache = JSON.parse(localStorage.getItem(carsStoreKey(currentUser.username)));
    return {cars,cache,stored:__encarFixtureCars,writes:__encarFixtureWrites.length,
      revision:__encarFixtureRevision};
  });
}

async function check(width, confirmedZero, assisted=false) {
  const car = savedCar(confirmedZero);
  if (assisted) car.registrationEvidence={assisted:true};
  const f = await fixture(width,[car],{lookupUnavailable:true,paymentAccountsRegistered:true});
  const p = f.page;
  try {
    const saved = await inventory(p);
    assert.equal(saved.cars[0].costs.acquisitionTax,confirmedZero ? 0 : 344290);
    assert.deepEqual(saved.cars[0].inventoryAcquisitionTax,car.inventoryAcquisitionTax);
    assert.equal(saved.cache[0].costs.acquisitionTax,car.costs.acquisitionTax);
    assert.equal(saved.writes,0);
    const item = name => p.locator('#quote-'+name);
    const field = name => item('transfer-'+name);
    const toggle = field('details').locator('summary');
    async function open() {
      await p.locator('#vehicle-overlay.open .quote-launch').click();
      await p.locator('#quote-overlay.open').waitFor();
      await p.waitForFunction(() => window.SnoteQuoteTransferUI?.snapshot()?.versions?.eco &&
        document.querySelector('#quote-transfer-regions option'));
      assert.equal(await field('acquiredOn').inputValue(),'');
      assert.equal(await field('transferDate').inputValue(),'');
      assert.equal(await field('details').evaluate(el=>el.open),false);
    }
    async function edit(values) {
      for (const [name,value] of Object.entries(values)) {
        const el = field(name);
        if (typeof value==='boolean') await el.setChecked(value);
        else if (await el.evaluate(e=>e.tagName==='SELECT')) await el.selectOption(value);
        else await el.fill(String(value));
      }
    }
    const money = amount => amount.toLocaleString('ko-KR');
    async function checkQuote({sale=24000000,discount=0,manualTax,adjustment=0,status}={}) {
      const gross = Math.round(sale*7/100);
      const tax = manualTax ?? gross-discount;
      const bond = {12000000:138545,24000000:269455,40000000:444000}[sale];
      const subtotal = tax + bond + 440000 + 123456 + adjustment;
      const result = await p.evaluate(() => snoteQuoteBasis());
      assert.equal(result.calculated.ratePercent,7);
      assert.equal(result.calculated.grossWon,gross);
      assert.equal(result.calculated.discountWon,discount);
      assert.equal(result.calculated.taxWon,gross-discount);
      assert.equal(result.final.saleWon,sale);
      assert.equal(result.final.taxWon,tax);
      assert.equal(result.final.bondWon,bond);
      if (status) assert.equal(result.calculated.evStatus,status);
      assert.equal(await item('car-price').textContent(),money(sale));
      assert.equal(await item('acquisition').inputValue(),money(tax));
      assert.equal(await item('bond').inputValue(),money(bond));
      assert.equal(await item('transfer-subtotal').textContent(),money(subtotal));
      assert.equal(await item('bank-transfer').textContent(),money(subtotal));
      assert.equal(await item('grand-total').textContent(),money(sale+subtotal));
      assert.equal(await item('ev-status').isVisible(),discount>0 && manualTax===undefined);
      if (discount>0) assert.ok(result.sources.eco,'An automatic discount must have registry evidence');
      return result;
    }

    await open();
    await checkQuote();
    assert.match(await item('acquisition').locator('xpath=../..').textContent(),/차량가 × 7%/);
    await toggle.click();
    await edit({category:'passenger',use:'private',technology:'BEV',fuel:'전기',cc:0,seats:5,
      region:'경기',transferDate:'2027-03-10',acquiredOn:'2027-01-01'});
    await checkQuote({status:'확인 필요'});

    // One exact BEV entry from environmental_vehicle_registry.csv, sheet 2,
    // row 289. Only the customer acquisition day controls the tax benefit.
    await edit({make:'테슬라',name:'Model 3 Long Range',efficiency:'5.6',voltage:360,
      capacity:236,rangeKm:528,drive:'4륜구동(상시)',tires:'235/45R18'});
    if (assisted) {
      const comparison = field('registrationCompared');
      assert.equal(await comparison.isChecked(),false);
      await checkQuote({status:'확인 필요'});
      await edit({registrationCompared:true});
      await checkQuote({status:'확정',discount:900000});
      await edit({format:'003'});
      assert.equal(await comparison.isChecked(),false);
      await checkQuote({status:'확인 필요'});
      assert.deepEqual(await inventory(p),saved);
      console.log('PASS registration comparison, tax, bond and totals',width);
      return;
    }
    assert.equal(await field('registrationCompared').count(),0);
    await edit({acquiredOn:'2027-03-08'});
    await checkQuote({status:'확정',discount:900000});
    await edit({acquiredOn:'2030-01-01',transferDate:'2030-01-01'});
    await checkQuote({status:'유력'});
    await edit({transferDate:'2027-03-10'});
    await edit({acquiredOn:'2026-12-31'});
    await checkQuote({status:'확정',discount:1400000});
    await edit({acquiredOn:'2027-01-01',saleWon:40000000});
    for(const fuel of ['가솔린+전기','디젤','엘피지','LＰＧ','CNG']){
      await edit({fuel});
      await checkQuote({sale:40000000});
    }
    await edit({fuel:'전기',cc:'1998cc'});
    await checkQuote({sale:40000000,status:'확인 필요'});
    assert.equal(await field('cc').getAttribute('aria-invalid'),'true');
    await edit({cc:1998});
    await checkQuote({sale:40000000,status:'확인 필요'});
    await edit({cc:0,manufactureYearMonth:'2027-02'});
    await checkQuote({sale:40000000});
    await edit({manufactureYearMonth:'',manufactureYear:'2028'});
    await checkQuote({sale:40000000});
    await edit({manufactureYear:''});
    const confirmed = await checkQuote({sale:40000000,status:'확정',discount:900000});
    assert.equal(confirmed.basis.acquiredOn,'2027-01-01');
    assert.equal(confirmed.basis.transferDate,'2027-03-10');
    assert.match(confirmed.sources.eco,/22178/);
    assert.match(await field('details').locator('.snote-transfer-result').innerText(),/취득세 1,900,000원/);
    await p.getByRole('button',{name:'견적서 보기',exact:true}).click();
    assert.equal(await item('acquisition').inputValue(),'1,900,000');
    assert.equal(await item('ev-status').innerText(),'전기차 감면 확정');
    assert.equal(await item('grand-total').innerText(),'42,907,456');
    await toggle.click();
    await edit({transferDate:'2026-12-31'});
    await checkQuote({sale:40000000,status:'확인 필요'});
    assert.match(await field('details').locator('.snote-transfer-result').innerText(),/이전등록일이 고객 취득일보다 빠릅니다/);
    assert.equal(await field('acquiredOn').inputValue(),'2027-01-01');
    await edit({transferDate:'2027-01-01'});
    await checkQuote({sale:40000000,status:'확정',discount:900000});
    await edit({transferDate:'2027-03-10'});
    await edit({acquiredOn:'2027-01-02'});
    await checkQuote({sale:40000000,status:'확정',discount:900000});
    const details = field('details').locator('.snote-transfer-result');
    assert.equal(await item('grand-total').innerText(),'42,907,456');
    await edit({rangeKm:527});
    await checkQuote({sale:40000000,status:'확인 필요'});
    assert.doesNotMatch(await details.innerText(),/감면 후 예상/);
    await edit({rangeKm:528,acquiredOn:'',transferDate:'2027-01-01'});
    await checkQuote({sale:40000000,status:'확인 필요'});
    await edit({saleWon:24000000,acquiredOn:'2027-01-01',tires:''});
    await checkQuote({status:'확인 필요'});
    await edit({tires:'235/45R99'});
    await checkQuote();
    await edit({tires:'235/45R18',legalException:true});
    await checkQuote();
    await edit({legalException:false,use:'business'});
    await checkQuote();
    await edit({use:'private',saleWon:12000000});
    await checkQuote({sale:12000000,status:'확정',discount:840000});
    await edit({saleWon:24000000});
    await p.getByRole('button',{name:'견적서 보기',exact:true}).click();
    await checkQuote({status:'확정',discount:900000});

    // An explicit tax override survives until reset, including a zero.
    await item('acquisition').fill('0');
    await checkQuote({discount:900000,manualTax:0});
    const restore=item('acquisition').locator('xpath=../..').locator('.snote-quote-estimate-reset');
    await restore.click();
    await checkQuote({discount:900000});
    if(width===390){
      await item('acquisition').fill('1');
      await restore.tap();
      await checkQuote({discount:900000});
    }
    // A manually itemized relief must never stack with the automatic one.
    for(const label of ['전기차 감면','전기차 취득세 감면','전기자동차 취득세 감면액','EV 취득세 감면금액','전기차 세금 감면','전기차 감면 90만원','전기차 감면(취득세)']){
      await item('fee-label').fill(label);
      await item('fee-label').press('Enter');
      await item('fee').fill('900000');
      assert.equal(await item('fee').inputValue(),'-900,000');
      await checkQuote({adjustment:-900000});
      await item('fee-label').fill('할인');
      await item('fee-label').press('Enter');
      await item('fee').fill('10000');
      await checkQuote({discount:900000,adjustment:-10000});
    }
    // An ambiguous name keeps the typed amount and asks for a check.
    const caution = item('ev-fee-warning');
    for (const [label,shown] of [['취득세 감면',true],['공채 감면',false],['할인',false]]) {
      await item('fee').fill('');
      await item('fee-label').fill(label);
      await item('fee-label').press('Enter');
      await item('fee').fill('-900000');
      await checkQuote({discount:900000,adjustment:-900000});
      assert.equal(await caution.isVisible(),shown,label);
    }
    await item('fee-label').fill('취득세 감면');
    await item('fee-label').press('Enter');
    assert.match(await caution.innerText(),/전기차 감면 900,000원이 이미 빠졌습니다/);
    await item('acquisition').fill('2800000');
    assert.equal(await caution.isVisible(),false);
    await restore.click();
    assert.equal(await caution.isVisible(),true);
    await toggle.click();
    await edit({tires:''});
    assert.equal(await caution.isVisible(),false);
    await edit({tires:'235/45R18'});
    await p.getByRole('button',{name:'견적서 보기',exact:true}).click();
    assert.equal(await caution.isVisible(),true);
    await item('fee').fill('0');
    await item('fee-label').fill('수수료');
    await item('fee-label').press('Enter');
    await checkQuote({discount:900000});
    assert.deepEqual(await inventory(p),saved);
    await p.locator('#quote-overlay .quote-close').click();
    await p.locator('#vehicle-overlay.open').waitFor();
    assert.equal(await p.evaluate(()=>SnoteQuoteTransferUI.snapshot()),null);
    await open();
    await checkQuote();
    assert.deepEqual(await inventory(p),saved);
    // Hold the Seoul clock and the same-origin release receipt together.
    // This is a simulated renewal, never a change to the shipped list.
    const {EV_QUOTE_LIST:list} = await import('../assets/quote-ev-tax.mjs');
    const at='2027-01-01T15:05:00.000Z';
    const date=new Date(at).toUTCString();
    await p.clock.setFixedTime(new Date(at));
    const renewed={...list,schema:1,reviewed:true,checkedAt:at,verifiedThrough:'2027-01-02'};
    let receipt=renewed;
    await p.route('**/assets/quote-rules/ev-renewal.json',r=>r.fulfill({json:receipt,headers:{date}}));
    const january2={saleWon:40000000,category:'passenger',use:'private',technology:'BEV',fuel:'전기',cc:0,seats:5,
      region:'경기',transferDate:'2027-03-10',acquiredOn:'2027-01-02',make:'테슬라',name:'Model 3 Long Range',
      efficiency:'5.6',voltage:360,capacity:236,rangeKm:528,drive:'4륜구동(상시)',tires:'235/45R18'};
    const reopen = async () => {
      await p.locator('#quote-overlay .quote-close').click();
      await p.locator('#vehicle-overlay.open').waitFor();
      await open();
      await toggle.click();
      await edit(january2);
    };
    await reopen();
    await checkQuote({sale:40000000,status:'확정',discount:900000});
    assert.equal(await item('grand-total').innerText(),'42,907,456');
    await edit({acquiredOn:'2027-01-03'});
    await checkQuote({sale:40000000,status:'확정',discount:900000});
    // The app calls this car by its catalog maker and name, not the listed one.
    await edit({make:'제네시스',name:'일렉트리파이드 GV70',efficiency:'4.6',voltage:697,capacity:111,rangeKm:400,drive:'AWD',tires:'235/55R19'});
    await checkQuote({sale:40000000,status:'확정',discount:900000});
    assert.match(await details.innerText(),/고시 차명 ‘GV70’/);
    await edit({rangeKm:401});
    await checkQuote({sale:40000000,status:'확인 필요'});
    await edit({acquiredOn:'2027-01-02',make:'기아',name:'EV6 GT',efficiency:'3.9',voltage:697,
      capacity:111,rangeKm:342,drive:'4륜구동',tires:'255/40R21'});
    await checkQuote({sale:40000000,status:'불가능'});
    assert.doesNotMatch(await details.innerText(),/감면 후 예상/);
    await edit({tires:''});
    await checkQuote({sale:40000000,status:'확인 필요'});
    receipt={...renewed,ecoVersion:'f'.repeat(64)};
    await reopen();
    await checkQuote({sale:40000000,status:'확정',discount:900000});
    assert.deepEqual(await inventory(p),saved);
    console.log('PASS later sales, catalog names, excluded, unknown and stale receipt',width);
    console.log('PASS quote entry, EV period, cap, overrides, preserved v1 inventory tax',width);
  } finally {
    await finish(f);
  }
}

(async()=>{
  const browser = await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking','--disable-component-update','--no-proxy-server']});
  setBrowser({newContext:options=>browser.newContext({...options,offline:true,serviceWorkers:'block',acceptDownloads:false,hasTouch:options.viewport?.width===390})});
  try {
    await check(1366,false);
    await check(390,true);
    await check(1366,false,true);
    await check(390,true,true);
  } finally {
    await browser.close();
  }
})().catch(error=>{ console.error(error.stack);process.exitCode=1; });
