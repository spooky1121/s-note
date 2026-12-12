'use strict';
// Real app flows and pinned RPC requests; every car, account and customer below is synthetic.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('./encar/node_modules/playwright');
const { setBrowser, finish } = require('./encar/browser-smoke.cjs');
const shared = require('./shared-detail-v2166.browser.cjs');
const OUT = process.env.SHARED_CONTRACT_ARTIFACT_DIR || '/workspace/work/shared-contract-frontend';
const WIDTHS = (process.env.SHARED_CONTRACT_WIDTHS || '1440,390').split(',').map(Number);
const SC = 'sc:77777777-7777-4777-8777-777777777777';
const results = [];
fs.mkdirSync(OUT, { recursive: true });

async function setup(width, { native = false, nativeOwner = false } = {}) {
  const fixture = await shared.setup(width), page = fixture.page, rows = new Map(), calls = [];
  if (native) await page.evaluate(({ nativeOwner }) => {
    const S = __encarFixtureState, first = __sharedDetail.items[0];
    currentUser.role = nativeOwner ? 'dealer' : 'admin'; S.members.find(row => row.user_id === S.user.id).role = currentUser.role;
    if (nativeOwner) { const oldKey = first.ownerId + '/' + first.carId; first.ownerId = S.user.id; const newKey = first.ownerId + '/' + first.carId; __sharedDetail.raw[newKey] = structuredClone(__sharedDetail.raw[oldKey]); __sharedDetail.revisions[newKey] = __sharedDetail.revisions[oldKey]; }
    first.companyId = S.company.id; first.permission = 'all'; first.nativeAccess = true; first.invitationId = null; first.version = null;
    const original = snoteVehicleShareBridge;
    window.snoteVehicleShareBridge = { ...original, async rpc(context, args) {
      const result = await original.rpc(context, args), meta = { permission: 'all', canRead: true, canEdit: true, canDelete: true, nativeAccess: true, invitationId: null, version: null };
      if (args.p_action === 'incoming') return result.map(row => row.ownerId === first.ownerId ? { ...row, ...meta } : row);
      return args.p_owner === first.ownerId && result && !Array.isArray(result) ? { ...result, ...meta } : result;
    } };
  }, { nativeOwner });
  let sequence = 0;
  await page.route('https://synthetic.supabase.co/rest/v1/rpc/snote_shared_contract_*', async route => {
    const request = route.request(), name = new URL(request.url()).pathname.split('/').pop(), args = request.postDataJSON();
    calls.push({ name, args });
    const payload = await page.evaluate(({ SC, name, args }) => {
      const source = __sharedDetail.items[0];
      const native = source?.nativeAccess === true, state = __encarFixtureState;
      if (!source || source.state !== 'accepted' || !['edit', 'all'].includes(source.permission) || native && (source.companyId !== state.company.id || currentUser.role !== 'admin' && source.ownerId !== state.user.id)) return { error: true };
      if (name === 'snote_shared_contract_bind' && (native ? args.p_access !== null : args.p_access?.invitationId !== source.invitationId || args.p_access?.version !== source.version)) return { error: true };
      const payload = { ok: true, carId: SC, companyId: state.company.id, ownerId: state.user.id, nativeAccess: native,
        source: { companyId: source.companyId, ownerId: source.ownerId, carId: source.carId },
        access: native ? null : { invitationId: source.invitationId, version: source.version },
        car: { ...__sharedDetail.raw[source.ownerId + '/' + source.carId], id: SC },
        sourcePaymentAccounts: Object.hasOwn(__sharedDetail,'sourcePaymentAccounts')?__sharedDetail.sourcePaymentAccounts:{vehicle:{bank:'원차량은행',number:'111-222-333333',holder:'원차량등록딜러'},transfer:{bank:'원래이전은행',number:'444-555-666666',holder:'원상사'}},
        sourceCompany: { id: source.companyId, name: '원래 공유 상사', business_number: '1122334455', business_phone: '0212340000', business_address: '원래 상사 공용 주소', business_address_detail: '검증 상세', corporate_number: '1111111111111' } };
      if (__sharedDetail.contractResponseMode === 'missing-native-flag') delete payload.nativeAccess;
      if (__sharedDetail.contractResponseMode === 'native-ticket') payload.access = { invitationId: '55555555-5555-4555-8555-555555555555', version: 1 };
      if (__sharedDetail.contractResponseMode === 'foreign-native') { payload.source.companyId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'; payload.sourceCompany.id = payload.source.companyId; }
      if (__sharedDetail.contractResponseMode === 'source-owner-swap') payload.source.ownerId = '99999999-9999-4999-8999-999999999999';
      if (__sharedDetail.contractResponseMode === 'wrong-workspace') { payload.carId = 'sc:88888888-8888-4888-8888-888888888888'; payload.car.id = payload.carId; }
      if (__sharedDetail.contractResponseMode === 'legacy-invitation') delete payload.nativeAccess;
      return payload;
    }, { SC, name, args });
    await route.fulfill({ status: payload.error ? 403 : 200, contentType: 'application/json', body: JSON.stringify(payload.error ? { code: '42501', message: 'FORBIDDEN' } : payload) });
  });
  await page.route('https://synthetic.supabase.co/rest/v1/rpc/snote_customer_save', async route => {
    const args = route.request().postDataJSON();
    assert.equal(args.p_car_id, SC);
    assert.equal(args.p_payload.ownerId, 'cld_111111111111411181');
    assert.equal(args.p_payload.carId, SC);
    assert(!Object.hasOwn(args.p_payload, 'sourceCustomer'), 'Recipient private customer must not contain owner customer data');
    const updatedAt = new Date(Date.now() + sequence++).toISOString();
    rows.set(SC, { payload: args.p_payload, has_rrn: false, updated_at: updatedAt, restore_generation: '00000000-0000-0000-0000-000000000000' });
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, updatedAt, restoreGeneration: '00000000-0000-0000-0000-000000000000' }) });
  });
  await page.route('**/api/customer-intake', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, requests: [] }) }));
  await page.exposeFunction('__sharedCustomerRead', () => rows.get(SC) || null);
  await page.evaluate(() => {
    const client = __encarFixtureState.client, original = client.from;
    client.from = function (table) {
      if (table !== 'zc_customers') return original.call(this, table);
      let single = false;
      const chain = { select() { return chain; }, eq() { return chain; }, limit() { return chain; }, maybeSingle() { single = true; return chain; },
        then(resolve, reject) { return __sharedCustomerRead().then(data => ({ data: single ? data : data ? [data] : [], error: null })).then(resolve, reject); } };
      return chain;
    };
    window.__sharedPrinted = 0; window.print = () => __sharedPrinted++;
  });
  return { fixture, page, rows, calls };
}

async function run(width) {
  const { fixture, page: p, rows, calls } = await setup(width);
  try {
    // Neither readonly nor delete-only grants carry a document capability.
    for (const permission of ['read', 'delete']) {
      await shared.grant(p, permission); await shared.open(p);
      assert.equal(await p.locator('#vehicle-header-actions button[onclick="openSaleProgress()"]').isVisible(), false);
      assert.equal(await p.locator('#vehicle-header-actions .quote-launch').isVisible(), false);
      assert.equal(await p.evaluate(() => SnoteContractWork.ensure(activeCarId)), null);
      assert.equal(await p.evaluate(() => openQuotePreview()), false);
      await p.evaluate(() => openSaleProgress());
      assert.equal(await p.locator('#quote-overlay').isVisible(), false);
      assert.equal(await p.locator('#zc72-sale-modal').isVisible(), false);
      assert.equal(calls.length, 0);
      await p.evaluate(() => closeVehicle({ discard: true }));
    }
    await shared.grant(p, 'edit'); await shared.open(p);
    assert.equal(await p.locator('#detail-memo').evaluate(e=>e.readOnly),false,'Edit-share source fields remain editable');
    await p.evaluate(()=>{window.__sharedOwnPaymentReads=0;const read=snotePaymentAccountsBridge.read;window.snotePaymentAccountsBridge={...snotePaymentAccountsBridge,read(...args){__sharedOwnPaymentReads++;return read.apply(this,args);}};});
    await p.locator('#vehicle-header-actions .quote-launch').click();
    await p.locator('#quote-overlay.open').waitFor();
    assert.equal(await p.evaluate(()=>quoteCarId),SC);
    assert.match(await p.locator('#quote-paper').textContent(),/원차량은행/);
    assert.match(await p.locator('#quote-paper').textContent(),/원래이전은행/);
    assert.equal(await p.locator('#quote-dealer').textContent(),'담당자: 가상 검증 딜러');
    assert.equal(await p.locator('#quote-overlay .snote95-footer-company').first().textContent(),'원래 공유 상사');
    assert.equal(await p.evaluate(()=>__sharedOwnPaymentReads),0,'Shared documents never read the recipient bank profile');
    await p.evaluate(()=>printQuote());assert.equal(await p.evaluate(()=>__sharedPrinted),1);
    await p.screenshot({path:path.join(OUT,'quote-'+width+'.png')});
    await p.evaluate(()=>closeQuotePreview());await p.locator('#vehicle-overlay.open').waitFor();
    await p.locator('#design-vehicle-primary').click();
    await p.locator('#zc72-sale-modal').waitFor({ state: 'visible' });
    assert.equal(await p.evaluate(() => zc72SaleCarId), SC);
    assert.match(await p.evaluate(() => activeCarId), /^snote-shared:/);
    assert.equal(await p.evaluate(() => cars.some(car => car.id === zc72SaleCarId)), false);
    assert.equal(await p.evaluate(() => snoteWorkCar(zc72SaleCarId).sell), 15000000, 'Legacy 만원 snapshot normalizes exactly once');
    assert.equal(calls[0].name, 'snote_shared_contract_bind');
    await p.locator('#zc72-name').fill('가상 계약 고객');
    await p.locator('#zc72-phone').fill('01011112222');
    await p.locator('#zc72-print-button').click();
    await p.locator('#contract-overlay.open').waitFor();
    assert.equal(await p.locator('#ct-seller-name').inputValue(), '원래 공유 상사');
    assert.equal(await p.locator('#ct-seller-id').inputValue(), '112-23-34455');
    assert.equal(await p.locator('#ct-seller-address').inputValue(), '원래 상사 공용 주소 검증 상세');
    assert.equal(await p.locator('#ct-agent-name').textContent(), '가상 검증 딜러');
    assert.equal(await p.locator('#ct-buyer-name').inputValue(), '가상 계약 고객');
    assert.equal(await p.locator('#ct-total-price').inputValue(), '15,000,000');
    assert.equal(await p.locator('#ct-seller-stamp').isVisible(), false);
    assert.equal(await p.locator('#contract-overlay .zc-footer-emblem').first().isVisible(), false);
    assert.equal(await p.locator('#contract-overlay .snote95-footer-company').first().textContent(), '원래 공유 상사');
    assert.equal(await p.evaluate(() => SnoteSharedVehicleDetail.active()), true);
    assert.equal(await p.evaluate(() => snote165ContractViewCurrent(currentUser, contractCarId, snote214ContractView)), true);
    assert.equal(await p.evaluate(() => printContract()), true);
    assert.equal(await p.evaluate(() => __sharedPrinted), 2);
    assert.equal(await p.locator('#contract-print-pages .contract-print-copy').count(), 2);
    await p.screenshot({ path: path.join(OUT, 'contract-' + width + '.png') });
    if (width === 1440) {
      await p.emulateMedia({ media: 'print' });
      const pdf = await p.pdf({ path: path.join(OUT, 'shared-contract-a4.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: true });
      assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length, 2);
      await p.emulateMedia({ media: 'screen' });
    }
    await p.evaluate(() => closeContractPreview());
    await p.locator('#zc72-sale-modal').waitFor({ state: 'visible' });
    await p.evaluate(() => closeSaleProgress());
    await p.locator('#vehicle-overlay.open').waitFor();
    await shared.unchanged(p);
    await p.evaluate(async () => { await closeVehicle({ discard: true }); await navigate('users'); });
    await p.locator('[data-customer-contract="' + SC + '"]').first().click();
    await p.locator('#contract-overlay.open').waitFor();
    assert.equal(await p.evaluate(() => contractCarId), SC);
    assert.equal(await p.locator('#ct-buyer-name').inputValue(), '가상 계약 고객');
    assert.equal(await p.locator('#ct-seller-name').inputValue(), '원래 공유 상사');
    assert.equal(await p.evaluate(() => snote165ContractViewCurrent(currentUser, contractCarId, snote214ContractView)), true);
    await p.evaluate(() => closeContractPreview());
    await p.locator('[data-customer-receipt="' + SC + '"]').first().click();
    await p.locator('#zc76-receipt-overlay').waitFor({ state: 'visible' });
    assert.equal(await p.locator('#zc76-name').inputValue(), '가상 계약 고객');
    assert.equal(await p.locator('#zc76-company').inputValue(), '원래 공유 상사');
    await p.evaluate(() => zc76PrintReceipt());
    assert.equal(await p.evaluate(() => __sharedPrinted), 3);
    await p.screenshot({ path: path.join(OUT, 'receipt-' + width + '.png') });
    await p.evaluate(() => zc76CloseReceipt());
    await p.locator('[data-customer-contract="' + SC + '"]').first().click();
    await p.locator('#contract-overlay.open').waitFor();
    await p.evaluate(() => { __sharedDetail.items = []; window.dispatchEvent(new Event('snote-vehicle-sharing-updated')); });
    await p.locator('#contract-overlay').waitFor({ state: 'hidden', timeout: 4000 });
    assert.equal(await p.evaluate(() => SnoteContractWork.context()), null);
    assert.equal(await p.locator('#ct-buyer-name').inputValue(), '');
    assert.equal(await p.evaluate(() => snoteWorkCar('sc:77777777-7777-4777-8777-777777777777')), null);
    assert(rows.has(SC), 'Recipient customer exists separately from source inventory');
    await shared.unchanged(p);
    await finish(fixture);
    results.push({ width, passed: true, bindCount: calls.filter(call => call.name === 'snote_shared_contract_bind').length, privateCustomerRows: rows.size });
    console.log('PASS shared contract work', width);
  } catch (error) {
    await p.screenshot({ path: path.join(OUT, 'failure-' + width + '.png') }).catch(() => {});
    console.error(await p.evaluate(() => ({ toast: document.getElementById('toast').textContent, activeCarId, saleCarId: zc72SaleCarId, contractCarId, receiptCarId: zc80ReceiptCarId })).catch(() => ({})));
    await fixture.context.close(); throw error;
  }
}
async function nativeCase({ owner = false } = {}) {
  const { fixture, page: p, calls } = await setup(1440, { native: true, nativeOwner: owner });
  try {
    for (const mode of ['missing-native-flag', 'native-ticket', 'foreign-native']) {
      await p.evaluate(mode => { __sharedDetail.contractResponseMode = mode; }, mode);
      assert.equal(await p.evaluate(async SC => { try { await SnoteContractWork.reopen(SC); return false; } catch (error) { return error.message === 'SHARED_CONTRACT_INVALID_RESPONSE'; } }, SC), true, mode + ' must fail without a drawer');
      assert.equal(await p.evaluate(() => SnoteContractWork.context()), null);
    }
    await p.evaluate(() => { delete __sharedDetail.contractResponseMode; });
    assert.equal(await p.evaluate(() => SnoteSharedVehicleDetail.open(__sharedDetail.items[0])), true);
    await p.locator('#vehicle-overlay .vehicle-detail-frame').evaluate(async e => { await Promise.all(e.getAnimations().map(a => a.finished.catch(() => {}))); });
    assert.equal(await p.locator('#vehicle-header-actions .quote-launch').isVisible(), true);
    assert.equal(await p.locator('#design-vehicle-primary').isVisible(), true);
    assert.equal(await p.evaluate(() => SnoteSharedVehicleDetail.contractSource().access), null);
    assert.equal(await p.evaluate(() => openQuotePreview()), true);
    await p.locator('#quote-overlay.open').waitFor();
    assert.equal(await p.evaluate(() => SnoteContractWork.context().nativeAccess), true);
    assert.equal(await p.evaluate(() => SnoteContractWork.context().access), null);
    assert.match(await p.locator('#quote-paper').textContent(), /원차량은행/);
    assert.equal(await p.locator('#quote-dealer').textContent(), '담당자: 가상 검증 딜러');
    assert.equal(calls.find(call => call.name === 'snote_shared_contract_bind').args.p_access, null);
    await p.evaluate(() => closeQuotePreview());
    await p.locator('#vehicle-overlay.open').waitFor();
    await p.evaluate(() => openSaleProgress());
    await p.locator('#zc72-sale-modal').waitFor({ state: 'visible' });
    assert.equal(await p.evaluate(() => zc72SaleCarId), SC);
    assert.equal(await p.evaluate(() => cars.some(car => car.id === zc72SaleCarId)), false);
    await p.evaluate(() => closeSaleProgress());
    await p.evaluate(() => closeVehicle({ discard: true }));
    assert.equal(await p.evaluate(async SC => !!await SnoteContractWork.reopen(SC), SC), true);
    await p.evaluate(() => { __sharedDetail.contractResponseMode = 'source-owner-swap'; });
    assert.equal(await p.evaluate(async () => { try { await SnoteContractWork.readDocumentAccounts(); return false; } catch (error) { return error.message === 'SHARE_ACCESS_CHANGED'; } }), true, 'Reopened native workspace pins the exact source for account reads');
    assert.equal(await p.evaluate(() => SnoteContractWork.verify()), false);
    assert.equal(await p.evaluate(() => SnoteContractWork.context()), null);
    await p.evaluate(() => { delete __sharedDetail.contractResponseMode; });
    assert.equal(await p.evaluate(() => SnoteSharedVehicleDetail.open(__sharedDetail.items[0])), true);
    assert.equal(await p.evaluate(() => openQuotePreview()), true);
    await p.locator('#quote-overlay.open').waitFor();
    await p.evaluate(owner => { const member = __encarFixtureState.members.find(row => row.user_id === __encarFixtureState.user.id); if (owner) member.active = false; else { currentUser.role = 'dealer'; member.role = 'dealer'; } }, owner);
    assert.equal(await p.evaluate(() => SnoteContractWork.verify()), false);
    await p.locator('#quote-overlay').waitFor({ state: 'hidden' });
    assert.equal(await p.evaluate(() => SnoteContractWork.context()), null);
    assert.equal(await p.locator('#quote-paper [data-snote-payment-account]').evaluateAll(nodes => nodes.some(node => !!node.textContent.trim())), false);
    await shared.unchanged(p); await finish(fixture);
    results.push({ kind: 'native ' + (owner ? 'owner' : 'admin') + ' quote/sale, strict decoding, source pin and authority loss', passed: true });
    console.log('PASS native ' + (owner ? 'owner' : 'admin') + ' document context, source pin and authority loss');
  } catch (error) { await p.screenshot({ path: path.join(OUT, 'failure-native-' + (owner ? 'owner' : 'admin') + '.png') }).catch(() => {}); await fixture.context.close(); throw error; }
}
async function reopenGuards() {
  const { fixture, page: p } = await setup(1440);
  try {
    await shared.grant(p, 'all');
    await p.evaluate(() => { __sharedDetail.contractResponseMode = 'wrong-workspace'; });
    assert.equal(await p.evaluate(async SC => { try { await SnoteContractWork.reopen(SC); return false; } catch (error) { return error.message === 'SHARED_CONTRACT_INVALID_RESPONSE'; } }, SC), true, 'Access result must match the requested workspace');
    await p.evaluate(() => { __sharedDetail.contractResponseMode = 'legacy-invitation'; });
    assert.equal(await p.evaluate(async SC => !!await SnoteContractWork.reopen(SC), SC), true, 'Invitation responses may omit the native flag');
    assert.equal(await p.evaluate(() => SnoteContractWork.context().nativeAccess), false);
    await p.evaluate(() => { SnoteContractWork.reset(); delete __sharedDetail.contractResponseMode; const original = snoteSharedContractBridge.access; window.snoteSharedContractBridge = { ...snoteSharedContractBridge, async access(...args) { const result = await original.apply(this, args); if (__sharedDetail.holdContract) { window.__sharedContractWaiting = true; await new Promise(resolve => window.__sharedContractRelease = resolve); } return result; } }; });
    for (const kind of ['selected-car', 'route-epoch', 'actor', 'role']) {
      await p.evaluate(SC => { __sharedDetail.holdContract = true; window.__sharedContractWaiting = false; window.__sharedReopen = SnoteContractWork.reopen(SC); }, SC);
      await p.waitForFunction(() => window.__sharedContractWaiting === true);
      await p.evaluate(kind => { window.__sharedPreviousActor = currentUser; if (kind === 'selected-car') activeCarId = 'selected-after-access-request'; if (kind === 'route-epoch') { route = 'users'; dispatchEvent(new Event('snote:route-changed')); route = 'buy'; dispatchEvent(new Event('snote:route-changed')); } if (kind === 'actor') currentUser = { ...currentUser }; if (kind === 'role') { currentUser.role = 'admin'; __encarFixtureState.members.find(row => row.user_id === __encarFixtureState.user.id).role = 'admin'; } __sharedDetail.holdContract = false; __sharedContractRelease(); }, kind);
      assert.equal(await p.evaluate(() => __sharedReopen), null, 'Late access cannot survive ' + kind);
      assert.equal(await p.evaluate(() => SnoteContractWork.context()), null);
      if (kind === 'selected-car') assert.equal(await p.evaluate(() => activeCarId), 'selected-after-access-request');
      await p.evaluate(() => { currentUser = __sharedPreviousActor; currentUser.role = 'dealer'; __encarFixtureState.members.find(row => row.user_id === __encarFixtureState.user.id).role = 'dealer'; });
    }
    await p.evaluate(() => { __sharedDetail.holdRead = true; window.__sharedDrawerOpening = SnoteSharedVehicleDetail.open(__sharedDetail.items[0]); });
    await p.waitForFunction(() => __sharedDetail.waitingRead === true);
    await p.evaluate(() => { currentUser.role = 'admin'; __encarFixtureState.members.find(row => row.user_id === __encarFixtureState.user.id).role = 'admin'; __sharedDetail.holdRead = false; __sharedDetail.releaseRead(); });
    assert.equal(await p.evaluate(() => __sharedDrawerOpening), false, 'A late drawer response cannot cross an actor role change');
    assert.equal(await p.evaluate(() => SnoteSharedVehicleDetail.active()), false);
    await p.evaluate(async () => { currentUser.role = 'dealer'; __encarFixtureState.members.find(row => row.user_id === __encarFixtureState.user.id).role = 'dealer'; await SnoteReceivedVehicleList.refresh(); });
    await shared.open(p);
    assert.equal(await p.evaluate(() => openQuotePreview()), true, 'Invitation all grants can open quotes');
    await p.locator('#quote-overlay.open').waitFor();
    await p.evaluate(() => closeQuotePreview());
    await p.evaluate(() => openSaleProgress());
    await p.locator('#zc72-sale-modal').waitFor({ state: 'visible' });
    await p.evaluate(() => closeSaleProgress());
    await shared.unchanged(p); await finish(fixture);
    results.push({ kind: 'all invitation documents, strict workspace id and delayed access guards', passed: true });
    console.log('PASS all invitation documents and delayed reopen guards');
  } catch (error) { await p.screenshot({ path: path.join(OUT, 'failure-reopen-guards.png') }).catch(() => {}); await fixture.context.close(); throw error; }
}
async function main(){
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' });
  setBrowser(browser);
  try { for (const width of WIDTHS) await run(width); await nativeCase(); await nativeCase({ owner: true }); await reopenGuards(); }
  finally { await browser.close(); fs.writeFileSync(path.join(OUT, 'verification.json'), JSON.stringify({ syntheticOnly: true, productionReads: 0, productionWrites: 0, results }, null, 2) + '\n'); }
}
module.exports={setup,run,SC};
if(require.main===module)main().catch(error => { console.error(error.stack); process.exitCode = 1; });
