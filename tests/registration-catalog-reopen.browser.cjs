'use strict';
// Local app, synthetic accounts and in-memory writes only. Drive the wizard,
// list and edit form through their visible controls.
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('./encar/node_modules/playwright');
const {setBrowser, finish} = require('./encar/browser-smoke.cjs');
const {setup, completeAndWait, currentStep, writes} = require('./registration-wizard.browser.cjs');

async function check(width) {
  const fixture = await setup(width);
  const page = fixture.page;
  const field = id => page.locator('#' + id);
  const controls = ['make', 'group', 'generation', 'grade'];
  const read = prefix => Promise.all(controls.map(k => field(prefix + '-' + k).inputValue()));
  const [make, group] = width === 390 ? ['BMW', '5시리즈'] : ['기아', '스포티지'];
  const screenshot = async title => {
    const folder = process.env.SNOTE_REGISTRATION_WIZARD_ARTIFACT_DIR;
    if (folder) await page.screenshot({path:path.join(folder, 'catalog-' + width + '-' + title + '.png'), animations:'disabled'});
  };
  try {
    await field('new-make').selectOption(make);
    await field('new-group').selectOption(group);
    assert.deepEqual(await read('new'), [make, group, '', '']);
    await field('purchase-registration-next').click();
    await currentStep(page, 2);
    await field('new-buy').fill('10000000');
    await field('purchase-registration-next').click();
    await currentStep(page, 3);
    const {row} = await completeAndWait(page);
    assert.equal(row.model, make + ' ' + group);
    assert.deepEqual(controls.map(k => row[k]), [make, group, '', '']);
    assert.equal(row.taxonomyCatalogRef, null);
    const open = async (id = row.id) => {
      const item = page.locator('[data-registration-car-id="' + id + '"]:visible');
      await item.locator('[data-purchase-column="model"]:visible').first().click();
      await page.locator('#vehicle-overlay.open').waitFor();
      await field('detail-make').waitFor();
    };
    const save = async () => {
      await page.locator('#design-vehicle-primary[data-action="save"]').click();
      await page.locator('#vehicle-overlay.open').waitFor({state:'hidden'});
      return (await writes(page)).remote.find(item => item.id === row.id);
    };

    await open();
    assert.deepEqual(await read('detail'), [make, group, '', '']);
    assert.equal(await field('detail-model').isVisible(), false);
    assert.equal(await page.evaluate(() => snoteVehicleHasChanges()), false);
    await screenshot('reopen');
    await field('detail-memo').fill('가상 등록 시험');
    const updated = await save();
    for (const key of [...controls, 'model', 'subgrade', 'taxonomyCatalogRef']) {
      assert.deepEqual(updated[key], row[key], 'A memo edit changed ' + key);
    }
    await open();
    assert.equal(await field('detail-memo').inputValue(), '가상 등록 시험');
    assert.deepEqual(await read('detail'), [make, group, '', '']);

    // A deliberate change to another group is valid without a generation.
    await field('detail-make').selectOption('현대');
    await field('detail-group').selectOption('투싼');
    const changed = await save();
    assert.equal(changed.model, '현대 투싼');
    assert.equal(changed.taxonomyCatalogRef, null);
    await open();
    assert.deepEqual(await read('detail'), ['현대', '투싼', '', '']);
    await screenshot('updated');
    if (width !== 390) {
      const generation = await field('detail-generation').locator('option').nth(1).getAttribute('value');
      assert(generation && generation !== '__manual__');
      await field('detail-generation').selectOption(generation);
      await save();
      await open();
      assert.deepEqual(await read('detail'), ['현대', '투싼', generation, '']);
      const trimId = await field('detail-grade').locator('option').nth(1).getAttribute('value');
      assert(trimId && trimId !== '__manual__');
      await field('detail-grade').selectOption(trimId);
      const trimmed = await save();
      assert.equal(trimmed.taxonomyCatalogRef.researchId, trimId);
      await open();
      assert.deepEqual(await read('detail'), ['현대', '투싼', generation, trimId]);
    }

    // The phone drawer hides its close icon and supports keyboard dismissal.
    if (width <= 760) await page.keyboard.press('Escape');
    else await page.locator('#vehicle-overlay .detail-close').click();
    await page.locator('#vehicle-overlay.open').waitFor({state:'hidden'});
    await open('encar-car-1');
    assert.equal(await field('detail-make').inputValue(), '__manual__');
    assert.equal(await field('detail-model').inputValue(), '가상 검증 차량 1');
    await finish(fixture);
    console.log('PASS saved make/group, optional generation/trim and manual fallback', width);
  } catch (error) {
    await screenshot('failure').catch(() => {});
    await fixture.context.close();
    throw error;
  }
}

(async () => {
  const browser = await chromium.launch({
    executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking']
  });
  setBrowser({newContext: options => browser.newContext({...options, reducedMotion:'reduce', serviceWorkers:'block'})});
  try {
    for (const width of [1440, 390]) await check(width);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
