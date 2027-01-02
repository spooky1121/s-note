'use strict';
// S-NOTE registration, edit, synchronization, quote and settlement paths.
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
    await amount(null);
    assert.equal(await el('new-tax-badge').textContent(),'확인 필요');
    await el('new-tax-category').selectOption('passenger');
    await el('new-tax-use').selectOption('private');
    await amount(2295300);
    await el('new-tax-stock').check();
    for (const [price,expected] of [[28500000,0],[29000000,304500],[34790000,365290],
        [35790000,375790],[38790000,407290],[32790000,344290]]) {
      await el('new-buy').fill(String(price));
      await amount(expected);
    }
    assert.equal(await el('new-tax-badge').textContent(),'자동계산');
    assert.match(await el('new-tax-result').textContent(),/상품용 85% 감면/);
    assert.equal(await p.locator('label[for="new-acquisitionTax"]').textContent(),'예상 매입취득세');
    assert.equal(await el('new-tax-guide').textContent(),'예상 계산액이며 실제 납부액과 다를 수 있습니다. 등록 전 수정 가능합니다.');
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
    await amount(346500);
    assert.match(await el('new-tax-hint').textContent(),/차대금 전액/);
    await el('new-tax-vat').check();
    await amount(315000);
    await el('new-tax-electric').check();
    await amount(315000);
    // Same 30M documented supply price, with and without the stock benefit.
    const changeDay=async day=>el('new-purchase-date').evaluate((e,v)=>{
      e.value=v;
      e.dispatchEvent(new Event('input',{bubbles:true}));
      e.dispatchEvent(new Event('change',{bubbles:true}));
    },day);
    await el('new-tax-stock').uncheck();
    await amount(700000);
    await changeDay('2027-01-01');
    await amount(1200000);
    await el('new-tax-stock').check();
    await amount(315000);
    await el('new-tax-stock').uncheck();
    await changeDay('2027-01-02');
    await amount(1200000);
    await changeDay('2027-12-31');
    await amount(1200000);
    await changeDay('2030-01-01');
    await amount(2100000);
    await changeDay('2026-12-30');
    await el('new-tax-stock').check();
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
    const manual=width!==1440, expected=width===1440?375790:width===390?0:123457;
    if (manual) {
      await el('new-acquisitionTax').fill(String(expected));
      await el('new-sell').fill('41000000');
      await el('new-tax-category').selectOption('lightPassenger');
      await el('new-tax').locator('summary').click();
      await el('new-tax-standard').fill('62000000');
      await el('purchase-registration-previous').click();
      await el('new-purchase-date').fill('2028-01-01');
      await el('purchase-registration-next').click();
      await amount(expected);
      if (width===320) await el('new-tax-confirm').click();
    }
    await el('purchase-registration-next').click();
    await W.currentStep(p,3);
    assert.ok((await el('new-tax-summary').textContent()).includes(expected.toLocaleString('ko-KR')+'원'));
    await el('purchase-registration-complete').click();
    await p.waitForFunction(()=>window.__encarFixtureWrites.length===1 && window.__registrationSuccessCount===1
      && !document.getElementById('overlay').classList.contains('open') && !document.getElementById('snote-purchase-registration-success'));
    const {remote} = await W.writes(p);
    const [row] = remote.filter(car=>!['encar-car-1','encar-car-2'].includes(car.id));
    assert.equal(remote.length,3);
    const {id}=row;
    assert.equal(row.costs.acquisitionTax,expected);
    assert.equal(row.inventoryAcquisitionTax.mode,width===320?'confirmed':manual?'manual':'auto');
    assert.equal(row.inventoryAcquisitionTax.version,2);
    assert.equal(Object.hasOwn(row.inventoryAcquisitionTax,'amountWon'),false);
    assert.equal(await p.evaluate(()=>__encarFixtureWrites.length),1);
    await reopen(id);
    assert.equal(await el('detail-tax').count(),0);
    assert.equal(await el('detail-tax-restore').count(),0);
    await amount(expected,'detail');
    if (!manual) {
    assert.deepEqual(await p.evaluate(id=>{
      const c=cars.find(c=>c.id===id), costs=normalizeCosts(c);
      const {landed,margin}=totals(c.buy,c.sell,costs);
      const month=monthMarginStats('2026-12',[{...c,status:'판매완료',soldPrice:c.sell,soldAt:'2026-12-31'}]);
      // Purchase edits cannot start a new customer quote or populate its amounts.
      updateQuoteTotals();
      return {landed,margin,monthly:month.margin,quote:document.getElementById('quote-acquisition').value};
    },id),{landed:36165790,margin:3834210,monthly:3834210,quote:''});
    }
    await el('detail-buy').fill('33000000');
    await el('design-vehicle-tab-basic').click();
    await el('detail-purchase-date').fill('2028-01-01');
    await el('design-vehicle-tab-money').click();
    await amount(expected,'detail');
    const dated=await save(id);
    assert.equal(dated.costs.acquisitionTax,expected);
    assert.deepEqual(dated.inventoryAcquisitionTax,row.inventoryAcquisitionTax);
    await reopen(id);
    await amount(expected,'detail');
    // Resume the actual live dataset reader with a newer price and different
    // statutory assumptions from the synthetic server, without a tax change.
    const writesBeforeSync=await p.evaluate(id=>{
      const wire=__encarFixtureCars.find(c=>c.id===id);
      wire.buy=SnoteMoney.legacy(38790000);
      wire.inventoryAcquisitionTax.standardWon=70000000;
      ++window.__encarFixtureRevision;
      window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
      return __encarFixtureWrites.length;
    },id);
    await p.waitForFunction(()=>document.getElementById('detail-buy').value==='38,790,000');
    await amount(expected,'detail');
    assert.equal(await p.evaluate(()=>__encarFixtureWrites.length),writesBeforeSync);
    console.log('PASS',width,'registration, date and purchase price edits, reopen and live dataset synchronization',expected);
    if (manual) return;
    await el('detail-acquisitionTax').fill('0');
    await el('detail-sell').fill('42000000');
    await p.evaluate(()=>renderVehicle());
    await amount(0,'detail');
    const zero=await save(id);
    assert.equal(zero.costs.acquisitionTax,0);
    assert.equal(zero.inventoryAcquisitionTax.mode,'manual');
    const [edit]=zero.inventoryAcquisitionTax.corrections;
    assert.equal(edit.beforeWon,375790);assert.equal(edit.afterWon,0);
    assert.ok(edit.actor && Number.isFinite(Date.parse(edit.at)));
    await reopen(id);
    await amount(0,'detail');
    await el('detail-acquisitionTax').fill('123457');
    await el('detail-buy').fill('31500000');
    assert.equal((await save(id)).costs.acquisitionTax,123457);
    await reopen(id);
    await amount(123457,'detail');
    await el('detail-acquisitionTax').fill('');
    assert.equal(await p.evaluate(()=>saveVehicleCosts({closeAfterSave:false})),false);
    await reopen(id);
    await amount(123457,'detail');
    // A programmatic form update cannot authorize a correction.
    await p.evaluate(()=>{
      const el=document.getElementById('detail-acquisitionTax');
      el.value='0';el.dispatchEvent(new Event('input',{bubbles:true}));
    });
    assert.equal((await save(id)).costs.acquisitionTax,123457);
    await reopen('encar-car-1');
    await amount(null,'detail');
    await el('detail-buy').fill('40000000');
    assert.equal(Object.hasOwn((await save('encar-car-1')).costs,'acquisitionTax'),false);
    console.log('PASS explicit corrections, zero, cleared input, script changes, missing tax, margins and separate quote');
    // Load matching PR #307 assumptions. The old code reactivated automatic tax
    // on this exact record. Verify that neither a price edit nor saving does so.
    await p.evaluate(async()=>{
      await closeVehicle({discard:true,animate:false});
      const car=__encarFixtureCars.find(c=>c.id==='encar-car-1');
      car.buy=3279;
      car.purchaseAt='2026-12-30';
      car.costs.acquisitionTax=34.429;
      car.inventoryAcquisitionTax={version:1,mode:'auto',ruleId:SnoteInventoryAcquisitionTax.rules.id,
        priceWon:32790000,acquiredOn:car.purchaseAt,purchaseDate:car.purchaseAt,category:'passenger',use:'private',stock:true};
      ++window.__encarFixtureRevision;
      window.dispatchEvent(new Event('online'));
    });
    await p.waitForFunction(()=>cars.find(c=>c.id==='encar-car-1').buy===32790000);
    await reopen('encar-car-1');
    await amount(344290,'detail');
    await el('detail-buy').fill('38790000');
    await amount(344290,'detail');
    const old=await save('encar-car-1');
    assert.equal(old.costs.acquisitionTax,344290);
    assert.equal(old.inventoryAcquisitionTax.version,1);
    assert.equal(old.inventoryAcquisitionTax.priceWon,32790000);
    await reopen('encar-car-1');
    // An opening from before a data refresh cannot overwrite a newer object.
    await el('detail-acquisitionTax').fill('999');
    const stale=await p.evaluate(async()=>{
      const count=__encarFixtureWrites.length;
      loadCarsForUser();
      const ok=await saveVehicleCosts({closeAfterSave:false});
      return {ok,writes:__encarFixtureWrites.length-count};
    });
    assert.deepEqual(stale,{ok:false,writes:0});
    await reopen('encar-car-1');
    assert.deepEqual(await p.evaluate(()=>{
      const c=cars.find(car=>car.id===activeCarId), owner=c.ownerId, m=__encarFixtureState.members[0];
      c.ownerId='other';
      const foreign=!!snoteVehicleContext();c.ownerId=owner;
      currentUser.role=m.role='accountant';
      const accountant=window.snoteVehicleEditBridge.context(c.id)?.canWrite===true;
      SnotePurchaseTax.startNew(true);
      const newAccountant=!!document.getElementById('new-tax');
      currentUser.role=m.role='dealer';
      const dealer=window.snoteVehicleEditBridge.context(c.id)?.canWrite;
      return {foreign,accountant,newAccountant,dealer};
    }),{foreign:false,accountant:false,newAccountant:false,dealer:true});
    const collision=await p.evaluate(id=>{
      const other=cars.find(c=>c.id===id);
      other.costs.acquisitionTax=0;
      const result=persistCars();
      loadCarsForUser();
      return {result,after:cars.find(c=>c.id===id).costs.acquisitionTax};
    },id);
    assert.deepEqual(collision,{result:false,after:123457});
    console.log('PASS legacy auto, stale edit, owner/role checks, other-row protection');
  } catch (e) {
    console.log('DEBUG',width, f.errors, await p.evaluate(()=>[...document.querySelectorAll('.purchase-tax-result,#purchase-registration-message,#toast')].map(el=>el.textContent)));
    await p.screenshot({path:output+'/tax-fail-'+width+'.png'}).catch(()=>{});
    throw e;
  } finally { await finish(f); }
}
(async()=>{
  const browser=await chromium.launch({headless:true,args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking'],executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
  setBrowser(browser);
  try { for (const width of [1440,390,320]) await suite(width); }
  finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
