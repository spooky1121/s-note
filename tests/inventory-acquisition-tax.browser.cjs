'use strict';
// Both applications run their own real registration, save and settlement paths.
// Network requests, users, vehicles and RPC replies are synthetic.
const assert = require('node:assert/strict');
const {chromium} = require('./encar/node_modules/playwright');
const {finish, setBrowser} = require('./encar/browser-smoke.cjs');
const W = require('./registration-wizard.browser.cjs');
const output = process.env.SNOTE_UI_OUTPUT_DIR || '/tmp';
async function checkWidth(p, prefix, width) {
  await p.locator('#'+prefix+'-tax').waitFor({state:'visible'});
  const box = await p.locator('#'+prefix+'-tax').evaluate(el=>{
    const {x,right}=el.getBoundingClientRect();
    return {x,right,overflow:el.scrollWidth-el.clientWidth,controls:[...el.querySelectorAll('input,select,button')].filter(t=>t.getClientRects().length).every(t=>t.getBoundingClientRect().right<=right+1)};
  });
  assert.ok(box.x>=0 && box.right<=width+1 && box.overflow<=1 && box.controls, JSON.stringify(box));
}
async function suite(width) {
  const f = await W.setup(width), p = f.page;
  p.setDefaultTimeout(12500);
  const el = id => p.locator('#'+id);
  const amount = async (expected, prefix='new') => {
    const field = el(prefix+'-acquisitionTax');
    assert.equal(await field.inputValue(), expected == null ? '' : expected.toLocaleString('ko-KR'));
  };
  const save = async id => {
    assert.equal(await p.evaluate(()=>saveVehicleCosts({closeAfterSave:false})),true);
    return (await W.writes(p)).remote.find(c=>c.id===id);
  };
  const reopen = async id => {
    await p.evaluate(async id=>{
    await closeVehicle({discard:true,animate:false});
    openVehicle(id);
    },id);
    const tab = p.locator('[data-vehicle-tab="money"]');
    if (await tab.isVisible()) await tab.click();
  };
  try {
    await W.identity(p,'경차 전기 모델');
    await el('new-purchase-date').fill('2026-12-30');
    await el('purchase-registration-next').click();
    await W.currentStep(p,2);
    await el('new-buy').fill('32790000');
    await amount(344290);
    assert.equal(await el('new-tax-badge').textContent(),'자동계산');
    assert.match(await el('new-tax-result').textContent(),/예상 취득세/);
    assert.match(await p.locator('label[for="new-acquisitionTax"]').textContent(),/예상 취득세/);
    assert.equal(await el('purchase-tax-notice').textContent(),'예상 취득세이며, 실제 계산과 오차가 있을수 있습니다.');
    await p.screenshot({path:output+'/tax-'+width+'.png'});
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await checkWidth(p,'new',width);
    await el('new-tax-category').selectOption('truck');
    await amount(0);
    await el('new-tax-stock').uncheck();
    await amount(1639500);
    await el('new-tax-use').selectOption('business');
    await amount(1311600);
    await el('new-tax-category').selectOption('passenger');
    await el('new-tax-use').selectOption('private');
    await el('new-tax-stock').check();
    await amount(344290);
    await el('new-tax').locator('summary').click();
    await el('new-tax-standard').fill('34790000');
    await amount(365290);
    await el('new-tax-exception').selectOption('auction');
    await amount(344290);
    await el('new-tax-exception').selectOption('');
    await el('new-tax-standard').fill('29000000');
    await el('new-tax-missing').check();
    await amount(304500);
    await el('new-tax-standard').fill('');
    await amount(null);
    await el('purchase-registration-next').click();
    await W.currentStep(p,2);
    assert.match(await el('purchase-registration-message').textContent(),/시가표준액/);
    await el('new-tax-missing').uncheck();
    await el('new-buy').fill('33000000');
    await el('new-tax-basis').selectOption('supply');
    await el('new-tax-base').fill('30000000');
    await el('new-tax-vat-amount').fill('3000000');
    await amount(null);
    await el('new-tax-vat').check();
    await amount(315000);
    await el('new-tax-electric').check();
    await amount(315000);
    await checkWidth(p,'new',width);
    await el('new-buy').fill('34790000');
    assert.equal(await el('new-tax-vat').isChecked(),false);
    await el('new-tax-basis').selectOption('custom');
    await el('new-tax-base').fill('29000000');
    await amount(304500);
    await el('new-tax-basis').selectOption('price');
    await el('new-tax').locator('summary').click();
    await el('new-acquisitionTax').fill('0');
    await el('new-buy').fill('35790000');
    await amount(0);
    await el('new-tax-restore').click();
    await amount(375790);
    await el('new-sell').fill('40000000');
    if (width!==1440) {
      await el('new-acquisitionTax').fill('0');
      await el('new-sell').fill('41000000');
    }
    await el('purchase-registration-next').click();
    await W.currentStep(p,3);
    await el('purchase-registration-complete').click();
    await p.waitForFunction(()=>window.__encarFixtureWrites.length===1 && window.__registrationSuccessCount===1
      && !document.getElementById('overlay').classList.contains('open') && !document.getElementById('snote-purchase-registration-success'));
    const {remote} = await W.writes(p);
    const [row] = remote.filter(car=>!['encar-car-1','encar-car-2'].includes(car.id));
    assert.equal(remote.length,3);
    const {id} = row, manual = width!==1440;
    assert.equal(row.costs.acquisitionTax,manual?0:375790);
    assert.equal(row.inventoryAcquisitionTax.mode,manual?'manual':'auto');
    assert.equal(Object.hasOwn(row.inventoryAcquisitionTax,'amountWon'),false);
    await reopen(id);
    await checkWidth(p,'detail',width);
    await amount(manual?0:375790,'detail');
    if (manual) {
      await el('detail-buy').fill('33000000');
      await amount(0,'detail');
      await el('detail-tax-restore').click();
      await amount(346500,'detail');
      await el('detail-tax').scrollIntoViewIfNeeded();
      await p.screenshot({path:output+'/tax-detail-'+width+'.png'});
      console.log('PASS mobile',width,'manual zero survives through creation and reopen');
      return;
    }
    assert.deepEqual(await p.evaluate(id=>{
      const c=cars.find(c=>c.id===id), costs=normalizeCosts(c);
      const {landed,margin}=totals(c.buy,c.sell,costs);
      const month=monthMarginStats('2026-12',[{...c,status:'판매완료',soldPrice:c.sell,soldAt:'2026-12-31'}]);
      quoteVehiclePrice=33000000;updateQuoteTotals();
      return {landed,margin,monthly:month.margin,quote:document.getElementById('quote-acquisition').textContent.replace(/[^0-9]/g,'')};
    },id),{landed:36165790,margin:3834210,monthly:3834210,quote:'2310000'});
    await el('detail-buy').fill('33000000');
    await amount(346500,'detail');
    await el('detail-tax-confirm').click();
    await el('detail-buy').fill('38790000');
    await amount(346500,'detail');
    const confirmed=await save(id);
    assert.equal(confirmed.costs.acquisitionTax,346500);
    assert.equal(confirmed.inventoryAcquisitionTax.mode,'confirmed');
    await reopen(id);
    await el('detail-tax-category').selectOption('lightPassenger');
    await amount(346500,'detail');
    await el('detail-acquisitionTax').fill('0');
    await el('detail-sell').fill('42000000');
    await p.evaluate(()=>renderVehicle());
    await amount(0,'detail');
    const zero=await save(id);
    assert.equal(zero.costs.acquisitionTax,0);
    assert.equal(zero.inventoryAcquisitionTax.mode,'manual');
    await reopen(id);
    await el('detail-tax-category').selectOption('passenger');
    await amount(0,'detail');
    await el('detail-tax-restore').click();
    await amount(407290,'detail');
    const restored=await save(id);
    assert.equal(restored.costs.acquisitionTax,407290);
    assert.equal(restored.inventoryAcquisitionTax.mode,'auto');
    await reopen(id);
    await el('detail-acquisitionTax').fill('123457');
    await el('detail-buy').fill('31500000');
    assert.equal((await save(id)).costs.acquisitionTax,123457);
    await reopen(id);
    await amount(123457,'detail');
    await el('detail-tax').locator('summary').click();
    await el('detail-tax-basis').selectOption('supply');
    await el('detail-buy').fill('33000000');
    await el('detail-tax-base').fill('30000000');
    await el('detail-tax-vat-amount').fill('3000000');
    await el('detail-tax-vat').check();
    await el('detail-tax-standard').fill('32790000');
    await amount(123457,'detail');
    await el('detail-tax-restore').click();
    await amount(344290,'detail');
    const proven=await save(id);
    assert.equal(proven.inventoryAcquisitionTax.vatWon,3000000);
    assert.equal(proven.inventoryAcquisitionTax.standardWon,32790000);
    await reopen(id);
    assert.equal(await el('detail-tax-vat').isChecked(),true);
    await amount(344290,'detail');
    await el('detail-tax').locator('summary').click();
    await el('detail-tax-standard').fill('');
    await amount(315000,'detail');
    console.log('PASS saved auto, confirmed, manual zero and nonzero, rerender, restore, margins and separate customer quote');
    await p.evaluate(()=>{
      const car=cars.find(c=>c.id==='encar-car-1');
      car.costs={...car.costs,acquisitionTax:177111};car.moneyUnit='KRW';car.buy=33000000;
    });
    await reopen('encar-car-1');
    await el('detail-buy').fill('40000000');
    await amount(177111,'detail');
    const older=await save('encar-car-1');
    assert.equal(older.costs.acquisitionTax,177111);
    assert.equal(Object.hasOwn(older,'inventoryAcquisitionTax'),false);
    const checks = await p.evaluate(()=>{
      const car=cars.find(c=>c.id===activeCarId), member=window.__encarFixtureState.members[0];
      const mount=()=>{SnotePurchaseTax.startDetail(car);return !!document.getElementById('detail-tax');};
      const actor=currentUser.username;
      car.status='판매완료';const sold=mount();car.status='판매중';
      car.ownerId='different';const foreign=mount();car.ownerId=actor;
      currentUser.role=member.role='admin';const admin=mount();
      currentUser.role=member.role='accountant';const accountant=mount();
      SnotePurchaseTax.startNew(true);const newAccountant=!!document.getElementById('new-tax');
      currentUser.role=member.role='dealer';const dealer=mount();
      return {sold,foreign,admin,accountant,newAccountant,dealer};
    });
    assert.deepEqual(checks,{sold:false,foreign:false,admin:true,accountant:false,newAccountant:false,dealer:true});
    console.log('PASS historical amount and role guards');
  } catch (e) {
    console.log('DEBUG',width, f.errors, await p.evaluate(()=>[...document.querySelectorAll('.purchase-tax-result,#purchase-registration-message,#toast')].map(el=>el.textContent)));
    await p.screenshot({path:output+'/tax-fail-'+width+'.png'}).catch(()=>{});
    throw e;
  } finally { await finish(f); }
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
  setBrowser(browser);
  try { for (const width of [1440,390,320]) await suite(width); }
  finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
