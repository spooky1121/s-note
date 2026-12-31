'use strict';
// Real login form, unmodified index.html and separate runtime scripts. Auth,
// preferences and vehicle data are local fixtures. No remote calls or writes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('./encar/node_modules/playwright');
const login = require('./normal-login.browser.cjs');
const wizard = require('./registration-wizard.browser.cjs');
const output = process.env.SNOTE_UI_OUTPUT_DIR;

// PR #307 wrote the regular vehicle cost in 만원 on the wire and the
// calculation inputs in 원. The confirmed zero must remain an explicit zero.
const legacyTaxes = [
  {id:'v1-auto', mode:'auto', priceWon:32790000, amountWon:344290, stored:34.429},
  {id:'v1-zero', mode:'confirmed', priceWon:33000000, amountWon:0, stored:0}
].map(({id, mode, priceWon, amountWon, stored}) => ({
  id, amountWon, stored,
  snapshot:{
    version:1, mode, priceWon, purchaseDate:'2026-12-30', acquiredOn:'2026-12-30',
    ruleId:'kr-inventory-2025-v1', category:'passenger', use:'private', stock:true,
    noDeclaration:false, exception:'', standardWon:null, vatWon:null, basis:'price',
    basisWon:null, vatConfirmed:false, electric:false, lightRelief:false
  }
}));

function backend(role, config, withHistory) {
  const state = login.backend(), {from, rpc} = state;
  state.from = (label, request) => {
    const response = from(label, request);
    if (request.table === 'zc_members' && response.data) {
      for (const member of [response.data].flat()) member.role = role;
    }
    if (withHistory && request.table === 'zc_datasets' && response.data) {
      const row = [response.data].flat().find(entry => entry.dataset === 'cars');
      if (row) row.payload = legacyTaxes.map(({id, stored, snapshot}) => ({
        ...row.payload[0], id, plate:'', buy:snapshot.priceWon/10000, purchaseAt:snapshot.purchaseDate,
        costs:{acquisitionTax:stored}, inventoryAcquisitionTax:structuredClone(snapshot)
      }));
    }
    return response;
  };
  state.rpc = (label, request) => {
    const response = rpc(label, request);
    if (!state.valid(request.token)) return response;
    if (request.name === 'snote_vehicle_cost_config_get') {
      return {data:{revision:1, config}, error:null};
    }
    if (request.name === 'snote_vehicle_taxonomy_list') {
      return {data:{company_id:login.constants.COMPANY, entries:[]}, error:null};
    }
    return response;
  };
  return state;
}

async function checkLegacyTaxes(f, state) {
  const {page} = f;
  const datasetReads = () => state.reads.filter(read => read.table === 'zc_datasets').length;
  for (const reload of [false, true]) {
    if (reload) {
      const before = datasetReads();
      await page.reload({waitUntil:'networkidle'});
      await login.dashboardReady(f);
      assert.ok(datasetReads() > before, 'Reload must fetch the vehicles again');
      assert.equal(state.passwordCalls.length, 1, 'Reload must restore the signed-in session');
    }
    const actual = await page.evaluate(() => {
      const cache = JSON.parse(localStorage.getItem(carsStoreKey(currentUser.username)));
      return cars.map(car => {
        const row = cache.find(item => item.id === car.id);
        return {id:car.id, amountWon:car.costs.acquisitionTax, stored:row.costs.acquisitionTax,
          snapshot:car.inventoryAcquisitionTax, cachedSnapshot:row.inventoryAcquisitionTax};
      }).sort((a,b) => a.id.localeCompare(b.id));
    });
    assert.deepEqual(actual, legacyTaxes.map(item => ({...item, cachedSnapshot:item.snapshot})));
    assert.deepEqual(await page.evaluate(() => [...__normalState.queue]), []);
    assert.equal(await page.evaluate(() => __normalState.saving), false);
    assert.ok(!state.rpcCalls.some(call => call.name === 'zc_write_dataset'));
  }
  console.log('PASS signed-in reload keeps v1 automatic tax and confirmed zero without dataset writes');
}

// Playwright can report visible for controls clipped by a scrolling modal.
// Check the initial position before any action that scrolls the input into view.
async function checkField(field) {
  const geometry = await field.evaluate(input => {
    const wrapper = input.closest('.formitem'), rect = input.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.x + rect.width/2, rect.y + rect.height/2);
    return {
      visible:!!wrapper && !wrapper.closest('[hidden]') && wrapper.checkVisibility({opacityProperty:true}),
      inViewport:rect.x >= 0 && rect.right <= innerWidth + 1 && rect.y >= 0 && rect.bottom <= innerHeight + 1,
      uncovered:hit === input, top:rect.top, bottom:rect.bottom, hit:hit?.id || hit?.className
    };
  });
  assert.ok(geometry.visible && geometry.inViewport && geometry.uncovered, JSON.stringify(geometry));
  assert.equal(await field.isEditable(), true);
}

async function checkRegistration(browser, width, height, role, hideTax) {
  const label = [width, height, role, hideTax ? 'hidden' : 'default'].join('-');
  const mobile = width <= 760;
  const context = await browser.newContext({
    viewport:{width, height}, isMobile:mobile, hasTouch:mobile, serviceWorkers:'block'
  });
  // The page fixture fulfills all known requests. Any extra page or worker
  // has no access to the network, including WebSockets.
  await context.route('**/*', route => route.abort());
  await context.routeWebSocket('**/*', socket => socket.close());
  const config = {schemaVersion:1, visible:[], customFields:[]};
  const withHistory = !mobile && !hideTax;
  const state = backend(role, config, withHistory);
  try {
    const f = await login.boot(browser, state, label, {context, width}), page = f.page;
    const by = id => page.locator('#' + id);
    const all = await page.evaluate(() => SnoteVehicleCostSettingsModel.normalize(null).visible);
    config.visible = hideTax ? all.filter(key => !['bodywork','acquisitionTax'].includes(key)) : all;
    await f.login();
    await login.dashboardReady(f);
    if (withHistory) await checkLegacyTaxes(f, state);
    assert.equal(await page.evaluate(() => currentUser.role), role);
    if (mobile) await by('mobile-menu-trigger').click();
    const menu = by(mobile ? 'mobile-drawer-nav' : 'desktop-nav').locator('.snote-vehicle-menu');
    if (!await menu.evaluate(el => el.open)) await menu.locator('summary').click();
    await menu.locator('[data-page="buy"]').click();
    await by('snote92-buy-manual').click();
    await by('overlay').waitFor({state:'visible'});
    await wizard.identity(page);
    await by('new-purchase-date').fill('2026-12-30');
    await by('purchase-registration-next').click();
    await wizard.currentStep(page, 2);
    const field = by('new-acquisitionTax'), badge = by('new-tax-badge');
    const category = by('new-tax-category'), use = by('new-tax-use'), stock = by('new-tax-stock');
    await page.waitForFunction(hidden => document.getElementById('new-bodywork').closest('.formitem').hidden === hidden, hideTax);
    assert.ok(state.rpcCalls.some(call => call.name === 'snote_vehicle_cost_config_get'));
    assert.equal(await page.evaluate(() => SnoteVehicleCostSettings.getConfig('new').visible.includes('acquisitionTax')), !hideTax);
    await checkField(field);
    assert.equal(await by('new-tax').locator('label[for="new-acquisitionTax"]').innerText(), '예상 매입취득세');
    assert.equal(await category.inputValue(), '');
    assert.equal(await use.inputValue(), '');
    assert.equal(await stock.isChecked(), false);
    assert.equal(await field.inputValue(), '');
    assert.equal(await badge.innerText(), '확인 필요');
    assert.equal(await badge.isVisible(), true);
    assert.equal(await by('new-tax-guide').isVisible(), true);
    assert.equal(await by('new-tax-guide').innerText(), '예상 계산액이며 실제 납부액과 다를 수 있습니다. 등록 전 수정 가능합니다.');
    await by('new-buy').fill('32790000');
    assert.equal(await field.inputValue(), '');
    await category.selectOption('passenger');
    assert.equal(await field.inputValue(), '');
    await use.selectOption('private');
    await stock.check();
    assert.equal(await field.inputValue(), '344,290');
    assert.equal(await badge.innerText(), '자동계산');
    assert.equal(await by('purchase-tax-notice').count(), 0);
    await checkField(field);
    if (output) await page.screenshot({path:path.join(output, 'purchase-tax-' + label + '.png')});
    await field.fill('0');
    await by('new-buy').fill('33000000');
    assert.equal(await field.inputValue(), '0');
    const restore = by('new-tax-restore');
    assert.equal(await restore.innerText(), '자동계산 다시 적용');
    await restore.click();
    assert.equal(await field.inputValue(), '346,500');
    assert.equal(await badge.innerText(), '자동계산');
    if (hideTax) {
      await page.evaluate(async () => { await closeAdd(); openVehicle('synthetic-car'); });
      await by('vehicle-overlay').waitFor({state:'visible'});
      const money = page.locator('[data-vehicle-tab="money"]');
      if (await money.isVisible()) await money.click();
      await by('detail-acquisitionTax').waitFor({state:'attached'});
      await page.waitForFunction(() => document.getElementById('detail-acquisitionTax').closest('label').hidden);
    }
    assert.ok(!state.rpcCalls.some(call => ['snote_vehicle_cost_config_save','zc_write_dataset'].includes(call.name)));
    await f.finish();
    console.log('PASS', label, 'purchase tax visible, manual zero preserved and automatic amount restored');
  } finally {
    await context.close();
  }
}

(async () => {
  if (output) fs.mkdirSync(output, {recursive:true});
  const browser = await chromium.launch({
    headless:true, executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking']
  });
  try {
    for (const args of [[1440,900,'dealer',false],[390,844,'dealer',true],[1366,768,'admin',true]]) {
      await checkRegistration(browser, ...args);
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
