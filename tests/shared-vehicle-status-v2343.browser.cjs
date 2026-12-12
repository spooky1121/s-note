'use strict';
// Actual app, synthetic scoped source inventory and acknowledgements only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('./encar/node_modules/playwright');
const { setBrowser, finish } = require('./encar/browser-smoke.cjs');
const shared = require('./shared-detail-v2166.browser.cjs');
const OUT = process.env.SHARED_STATUS_ARTIFACT_DIR || '/workspace/work/shared-status-v2343';
const WIDTHS = (process.env.SHARED_STATUS_WIDTHS || '1440,390').split(',').map(Number);
const FOCUS = process.env.SHARED_STATUS_FOCUS || 'all';
const GUARDS = (process.env.SHARED_STATUS_GUARDS || 'revision,downgrade,grant,source,status,sold-price,sold-date,route,actor,role,stale-read').split(',');
const OWNER = '33333333-3333-4333-8333-333333333333';
const OTHER = '44444444-4444-4444-8444-444444444444';
const results = [];
fs.mkdirSync(OUT, { recursive: true });

async function setup(width = 1440, { native = false, owner = false } = {}) {
  const f = await shared.setup(width), p = f.page;
  await p.evaluate(({ native, owner }) => {
    const t = __sharedDetail, original = snoteVehicleShareBridge, state = __encarFixtureState;
    t.statusCalls = []; t.statusWrites = 0; t.statusDate = '2026-12-12';
    t.holdStatus = false; t.holdStatusAck = false; t.waitingStatus = false; t.waitingStatusAck = false;
    if (native) {
      const item = t.items[0];
      currentUser.role = owner ? 'dealer' : 'admin';
      state.members.find(row => row.user_id === state.user.id).role = currentUser.role;
      if (owner) {
        const oldKey = item.ownerId + '/' + item.carId;
        item.ownerId = state.user.id;
        t.raw[item.ownerId + '/' + item.carId] = structuredClone(t.raw[oldKey]);
        t.revisions[item.ownerId + '/' + item.carId] = t.revisions[oldKey];
      }
      item.companyId = state.company.id; item.permission = 'all'; item.nativeAccess = true;
      item.invitationId = null; item.version = null;
    }
    const meta = item => ({ apiVersion: 2, permission: item.permission, canRead: true,
      canEdit: ['edit', 'all'].includes(item.permission), canDelete: ['delete', 'all'].includes(item.permission),
      nativeAccess: item.nativeAccess === true, invitationId: item.invitationId, version: item.version });
    const failure = (message, code = '42501') => Object.assign(Error(message), { code });
    const find = args => t.items.find(item => item.companyId === args.p_company && item.ownerId === args.p_owner && item.carId === args.p_car && item.state === 'accepted');
    window.snoteVehicleShareBridge = { ...original, async rpc(context, args) {
      if (args.p_action !== 'status') {
        // The reusable fixture predates this existing normal-save field.
        // Preserve it here so the test can save its draft after a status ACK.
        const registration = args.p_action === 'update' && Object.hasOwn(args.p_patch || {}, 'registrationFormat');
        const forwarded = registration ? { ...args, p_patch: { ...args.p_patch } } : args;
        if (registration) delete forwarded.p_patch.registrationFormat;
        const result = await original.rpc(context, forwarded);
        if (registration) {
          const source = find(args);
          t.raw[source.ownerId + '/' + source.carId].registrationFormat = args.p_patch.registrationFormat;
          result.car.registrationFormat = args.p_patch.registrationFormat;
          t.calls.at(-1).p_patch.registrationFormat = args.p_patch.registrationFormat;
        }
        if (args.p_action === 'incoming') return result.map(row => { const item = t.items.find(value => value.companyId === row.companyId && value.ownerId === row.ownerId && value.carId === row.carId); return item?.nativeAccess ? { ...row, ...meta(item) } : row; });
        const item = find(args);
        return item?.nativeAccess && result && !Array.isArray(result) ? { ...result, ...meta(item) } : result;
      }
      t.calls.push(structuredClone(args)); t.statusCalls.push(structuredClone(args));
      if (t.holdStatus) { t.waitingStatus = true; await new Promise(resolve => t.releaseStatus = resolve); t.waitingStatus = false; }
      if (!original.current(context)) throw failure('CONTEXT_CHANGED');
      const item = find(args);
      if (!item || !['edit', 'all'].includes(item.permission)) throw failure('FORBIDDEN');
      const member = state.members.find(row => row.user_id === state.user.id && row.company_id === state.company.id && row.active);
      if (item.nativeAccess === true) {
        if (!member || args.p_access !== null || item.companyId !== state.company.id || currentUser.role !== 'admin' && item.ownerId !== state.user.id) throw failure('FORBIDDEN');
      } else if (args.p_access?.invitationId !== item.invitationId || args.p_access?.version !== item.version) throw failure('SHARE_ACCESS_CHANGED', '40001');
      const key = item.ownerId + '/' + item.carId, raw = t.raw[key], body = args.p_patch || {};
      if (args.p_expected !== t.revisions[key]) throw failure('CONFLICT', '40001');
      if (!['판매중', '계약중', '판매완료'].includes(body.status) || raw.status === '판매완료') throw failure('INVALID_STATUS', '22023');
      const allowed = body.status === '판매완료' ? ['soldAt', 'soldPrice', 'status'] : ['status'];
      if (JSON.stringify(Object.keys(body).sort()) !== JSON.stringify(allowed)) throw failure('INVALID_PATCH', '22023');
      if (body.status === '판매완료') SnoteSaleValidation.validate(SnoteMoney.car({ ...raw, ...body }));
      const next = { ...structuredClone(raw), ...structuredClone(body) };
      if (body.status === '계약중' && raw.status !== '계약중') next.contractAt = t.statusDate;
      const reply = { car: next, revision: t.revisions[key] + 1, ...meta(item) };
      // A malformed response never proves that this source write happened.
      if (t.badStatusAck) {
        if (t.badStatusAck === 'source') reply.car.id = 'wrong-source';
        else if (t.badStatusAck === 'grant') reply.version = item.version + 1;
        else if (t.badStatusAck === 'revision') reply.revision = t.revisions[key];
        else if (t.badStatusAck === 'status') reply.car.status = raw.status;
        else if (t.badStatusAck === 'sold-price') reply.car.soldPrice = Number(reply.car.soldPrice) + 1;
        else if (t.badStatusAck === 'sold-date') reply.car.soldAt = '2026-12-11';
      } else {
        t.raw[key] = next; t.revisions[key] = reply.revision; t.statusWrites++;
      }
      if (t.holdStatusAck) { t.waitingStatusAck = true; await new Promise(resolve => t.releaseStatusAck = resolve); t.waitingStatusAck = false; }
      return structuredClone(reply);
    } };
  }, { native, owner });
  return f;
}

function row(p, owner = OWNER) {
  return p.locator('#list-screen [data-registration-car-id^="snote-shared:"]').filter({ visible: true }).filter({ has: p.locator('[data-received-share-photo*="' + owner + '"]') }).first();
}
const listStatus = (p, owner = OWNER) => row(p, owner).locator('select.status-select');
const detailStatus = p => p.locator('#vehicle-overview select.status-select');
async function pick(p, select, next) {
  await select.waitFor({ state: 'attached' });
  const trigger = select.locator('xpath=following-sibling::button[contains(@class,"snote-status-trigger")][1]');
  await trigger.click();
  await p.locator('#snote-status-menu [role="option"]').filter({ hasText: new RegExp('^' + next + '$') }).click();
  await p.locator('#status-overlay.open').waitFor();
  assert.equal(await p.locator('#status-target').innerText(), next);
}
async function confirm(p) {
  await p.locator('#status-confirm-submit').click();
  await p.locator('#status-overlay').waitFor({ state: 'hidden' });
}
async function raw(p, owner = OWNER) { return p.evaluate(owner => structuredClone(__sharedDetail.raw[owner + '/encar-car-1']), owner); }
async function calls(p) { return p.evaluate(() => structuredClone(__sharedDetail.statusCalls)); }
async function settle(p) { await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))); }
async function fail(f, name, error) {
  await f.page.screenshot({ path: path.join(OUT, 'failure-' + name + '.png') }).catch(() => {});
  console.error(await f.page.evaluate(() => ({ route, activeCarId, pending: pendingStatusChange && { id: pendingStatusChange.id, old: pendingStatusChange.old, next: pendingStatusChange.next, shared: pendingStatusChange.shared }, toast: document.getElementById('toast').textContent, statusCalls: __sharedDetail.statusCalls, errors: __sharedDetail.statusTestError })).catch(() => ({})));
  await f.context.close(); throw error;
}

async function permissions(width) {
  const f = await setup(width), p = f.page;
  try {
    for (const permission of ['read', 'delete']) {
      await shared.grant(p, permission);
      assert.equal(await listStatus(p).count(), 0, permission + ' list status stays read only');
      const id = await row(p).getAttribute('data-registration-car-id');
      await p.evaluate(async id => { await changeVehicleStatus({ stopPropagation() {}, target: { value: '판매중' } }, id); }, id);
      await settle(p);
      assert.equal(await p.locator('#status-overlay.open').count(), 0, permission + ' cannot start through an arbitrary event');
      await shared.open(p);
      assert.equal(await detailStatus(p).count(), 0, permission + ' detail status stays read only');
      await p.evaluate(async () => { await SnoteSharedVehicleDetail.beginStatusChange({ stopPropagation() {}, target: { value: '판매중' } }, activeCarId, { fromDetail: true }); });
      await settle(p);
      assert.equal(await p.locator('#status-overlay.open').count(), 0);
      await p.evaluate(() => closeVehicle({ discard: true }));
    }
    assert.equal((await calls(p)).length, 0);
    await shared.unchanged(p); await finish(f);
    results.push({ kind: 'read/delete list, drawer and arbitrary event denial', width, passed: true });
    console.log('PASS shared status read/delete denial', width);
  } catch (error) { await fail(f, 'permissions-' + width, error); }
}

async function transitions(width) {
  const f = await setup(width), p = f.page;
  try {
    await shared.grant(p, 'edit'); await shared.grant(p, 'all', OTHER);
    assert.deepEqual(await listStatus(p).locator('option').evaluateAll(nodes => nodes.map(node => node.value)), ['판매중', '계약중', '판매완료']);
    const before = await raw(p);
    await pick(p, listStatus(p), '판매중');
    assert.equal(await listStatus(p).inputValue(), '계약중', 'Status stays at its acknowledged value during confirmation');
    await p.locator('#status-confirm-no').click();
    assert.equal((await calls(p)).length, 0); assert.deepEqual(await raw(p), before);
    await pick(p, listStatus(p), '판매중'); await confirm(p);
    await p.waitForFunction(() => SnoteReceivedVehicleList.rows().find(car => car.plate === '98나7654')?.status === '판매중');
    assert.equal(await p.evaluate(() => SnoteSharedVehicleDetail.active()), false, 'Changing a list status does not open the drawer');
    const first = (await calls(p))[0];
    assert.equal(first.p_owner, OWNER); assert.equal(first.p_car, 'encar-car-1'); assert.deepEqual(first.p_patch, { status: '판매중' }); assert.equal(first.p_expected, 7);
    await pick(p, listStatus(p), '계약중'); await confirm(p);
    await p.waitForFunction(() => SnoteReceivedVehicleList.rows().find(car => car.plate === '98나7654')?.status === '계약중');
    assert.deepEqual(await raw(p), { ...before, status: '계약중', contractAt: '2026-12-12' }, 'Status-only writes preserve every unrelated source field');
    await p.screenshot({ path: path.join(OUT, 'status-list-' + width + '.png') });
    await shared.open(p);
    await p.locator('#detail-memo').fill('상태 저장 뒤에도 남아야 하는 미저장 메모');
    const revision = await p.evaluate(() => __sharedDetail.revisions[__sharedDetail.items[0].ownerId + '/encar-car-1']);
    await pick(p, detailStatus(p), '판매중'); await confirm(p);
    assert.equal(await p.locator('#detail-memo').inputValue(), '상태 저장 뒤에도 남아야 하는 미저장 메모');
    assert.equal(await p.evaluate(() => SnoteSharedVehicleDetail.presentation().dirty), true);
    assert.equal((await raw(p)).vehicleMemo, before.vehicleMemo, 'A status action does not silently save the detail draft');
    const partial = (await calls(p)).at(-1); assert.deepEqual(partial.p_patch, { status: '판매중' }); assert.equal(partial.p_expected, revision);
    const dirtyCount = (await calls(p)).length;
    assert.equal(await p.evaluate(() => SnoteSharedVehicleDetail.beginStatusChange({ stopPropagation() {}, target: { value: '판매완료' } }, activeCarId)), false);
    assert.equal(await p.locator('#status-overlay.open').count(), 0, 'A terminal sale requires the existing draft to be saved explicitly first');
    assert.equal((await calls(p)).length, dirtyCount);
    assert.equal(await p.locator('#detail-memo').inputValue(), '상태 저장 뒤에도 남아야 하는 미저장 메모');
    assert.equal(await p.evaluate(() => SnoteSharedVehicleDetail.presentation().dirty), true);
    assert.equal(await p.evaluate(() => saveVehicleCosts({ closeAfterSave: false })), true, 'The preserved draft can save against the acknowledged status revision');
    assert.equal((await raw(p)).vehicleMemo, '상태 저장 뒤에도 남아야 하는 미저장 메모');
    assert.equal(await p.evaluate(() => SnoteSharedVehicleDetail.presentation().dirty), false);
    await p.screenshot({ path: path.join(OUT, 'status-detail-' + width + '.png') });
    await pick(p, detailStatus(p), '판매완료');
    await p.locator('#confirm-sold-date').fill('2026-12-12'); await p.locator('#confirm-sold-price').fill('12345679');
    await p.evaluate(() => { const field = document.getElementById('detail-memo'); field.value = '판매 확인창 이후에 추가된 미저장 메모'; field.dispatchEvent(new Event('input', { bubbles: true })); });
    assert.equal(await p.evaluate(() => confirmStatusChange()), false, 'Confirm rechecks a draft changed while the sale dialog was open');
    assert.equal(await p.locator('#status-overlay.open').count(), 0);
    assert.equal((await calls(p)).length, dirtyCount);
    assert.equal(await p.locator('#detail-memo').inputValue(), '판매 확인창 이후에 추가된 미저장 메모');
    assert.equal(await p.evaluate(() => SnoteSharedVehicleDetail.presentation().dirty), true);
    assert.equal(await p.evaluate(() => saveVehicleCosts({ closeAfterSave: false })), true);
    const originalWork = await p.evaluate(() => { window.__sharedStatusCleared = []; const original = SnoteContractWork; window.SnoteContractWork = { ...original, clearView(id) { __sharedStatusCleared.push(id); return original.clearView(id); } }; return activeCarId; });
    await pick(p, detailStatus(p), '판매완료');
    assert.equal(await p.locator('#confirm-sale-fields').isVisible(), true);
    const count = (await calls(p)).length;
    await p.locator('#status-confirm-submit').click();
    assert.equal((await calls(p)).length, count, 'Blank actual price must not reach the server');
    await p.locator('#confirm-sold-price').fill('12345679'); await p.locator('#confirm-sold-date').fill('2025-12-31');
    await p.locator('#status-confirm-submit').click(); assert.equal((await calls(p)).length, count, 'A sale date before purchase must not reach the server');
    await p.locator('#confirm-sold-date').fill('2026-12-12'); await p.locator('#confirm-sold-price').fill('0');
    await p.locator('#status-confirm-submit').click(); assert.equal((await calls(p)).length, count, 'Zero actual price must not reach the server');
    await p.locator('#confirm-sold-price').fill('12345679');
    await p.screenshot({ path: path.join(OUT, 'status-sale-' + width + '.png') });
    await confirm(p); await p.locator('#vehicle-overlay').waitFor({ state: 'hidden' });
    await p.waitForFunction(() => !SnoteReceivedVehicleList.rows().some(car => car.plate === '98나7654'));
    assert.deepEqual((await calls(p)).at(-1).p_patch, { status: '판매완료', soldAt: '2026-12-12', soldPrice: 1234.5679 }, 'Legacy actual price is converted to source units exactly once');
    assert.equal((await raw(p)).soldPrice, 1234.5679); assert.equal(await p.evaluate(() => route), 'buy');
    assert.equal(await p.evaluate(id => __sharedStatusCleared.includes(id), originalWork), true, 'Completed source removes the drawer document context');
    await pick(p, listStatus(p, OTHER), '판매완료');
    await p.locator('#confirm-sold-date').fill('2026-12-12'); await p.locator('#confirm-sold-price').fill('16000002'); await confirm(p);
    await p.waitForFunction(() => SnoteReceivedVehicleList.rows().length === 0);
    assert.deepEqual((await calls(p)).at(-1).p_patch, { status: '판매완료', soldAt: '2026-12-12', soldPrice: 16000002 });
    assert.equal((await raw(p, OTHER)).soldPrice, 16000002);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await shared.unchanged(p); await finish(f);
    results.push({ kind: 'edit/all list and drawer, cancel, partial draft, contract date, legacy/KRW sale validation and removal', width, passed: true });
    console.log('PASS shared status edit/all transitions and sales', width);
  } catch (error) { await fail(f, 'transitions-' + width, error); }
}

async function guards() {
  for (const kind of GUARDS) {
    const f = await setup(), p = f.page;
    try {
      await shared.grant(p, 'edit');
      if (kind === 'stale-read') {
        await p.evaluate(() => { __sharedDetail.holdRead = true; });
        const select = listStatus(p);
        await select.evaluate(e => { e.value = '판매중'; e.dispatchEvent(new Event('change', { bubbles: true })); });
        await p.waitForFunction(() => __sharedDetail.waitingRead);
        await p.evaluate(() => { __sharedDetail.items[0].version++; __sharedDetail.holdRead = false; __sharedDetail.releaseRead(); });
        await p.waitForFunction(() => !__sharedDetail.waitingRead); await settle(p);
        assert.equal(await p.locator('#status-overlay.open').count(), 0, 'A refreshed grant cannot authorize the earlier selected row');
      } else {
        if (kind === 'revision') { await shared.open(p); await p.locator('#detail-memo').fill('충돌 뒤 유지할 메모'); }
        const saleAck = kind.startsWith('sold-');
        await pick(p, kind === 'revision' ? detailStatus(p) : listStatus(p), saleAck ? '판매완료' : '판매중');
        if (saleAck) { await p.locator('#confirm-sold-date').fill('2026-12-12'); await p.locator('#confirm-sold-price').fill('12345679'); }
        if (kind === 'revision') await p.evaluate(() => { __sharedDetail.revisions[__sharedDetail.items[0].ownerId + '/encar-car-1']++; });
        if (['grant', 'source', 'status', 'sold-price', 'sold-date'].includes(kind)) await p.evaluate(kind => { __sharedDetail.badStatusAck = kind; }, kind);
        if (kind === 'downgrade') await p.evaluate(() => { __sharedDetail.holdStatus = true; });
        if (['route', 'actor', 'role'].includes(kind)) await p.evaluate(() => { __sharedDetail.holdStatusAck = true; });
        await p.evaluate(() => { window.__sharedStatusConfirm = confirmStatusChange(); });
        if (kind === 'downgrade') {
          await p.waitForFunction(() => __sharedDetail.waitingStatus);
          await p.evaluate(() => { __sharedDetail.items[0].permission = 'read'; __sharedDetail.items[0].version++; __sharedDetail.holdStatus = false; __sharedDetail.releaseStatus(); });
          await p.waitForFunction(() => !__sharedDetail.waitingStatus);
        }
        if (['route', 'actor', 'role'].includes(kind)) {
          await p.waitForFunction(() => __sharedDetail.waitingStatusAck);
          if (kind === 'route') await p.evaluate(async () => { await navigate('users'); });
          else if (kind === 'actor') await p.evaluate(() => { currentUser = { ...currentUser, username: '다른 합성 계정' }; });
          else await p.evaluate(() => { currentUser.role = 'admin'; __encarFixtureState.members[0].role = 'admin'; });
          await p.evaluate(() => { __sharedDetail.holdStatusAck = false; __sharedDetail.releaseStatusAck(); });
          await p.waitForFunction(() => !__sharedDetail.waitingStatusAck); await settle(p);
          assert.equal(await p.locator('#status-overlay.open').count(), 0, 'A late acknowledgement cannot retain the old modal');
          if (kind === 'route') assert.equal(await p.evaluate(() => route), 'users');
        } else {
          await p.waitForFunction(() => !document.getElementById('status-confirm-submit').disabled);
          assert.equal((await raw(p)).status, '계약중'); assert.equal(await p.evaluate(() => __sharedDetail.statusWrites), 0);
          if (kind === 'revision') {
            assert.equal(await p.locator('#detail-memo').inputValue(), '충돌 뒤 유지할 메모');
            assert.equal(await p.evaluate(() => SnoteSharedVehicleDetail.presentation().dirty), true);
          }
        }
        assert.notEqual(await p.evaluate(() => __sharedStatusConfirm), true, 'A denied or stale acknowledgement must not report success');
      }
      await shared.unchanged(p); await finish(f);
      results.push({ kind: 'pinned status request guard: ' + kind, passed: true }); console.log('PASS shared status guard', kind);
    } catch (error) { await fail(f, 'guard-' + kind, error); }
  }
}

async function nativeAccess(owner) {
  const f = await setup(1440, { native: true, owner }), p = f.page;
  try {
    assert.equal(await p.evaluate(() => SnoteSharedVehicleDetail.open(__sharedDetail.items[0])), true);
    await p.locator('#vehicle-overlay .vehicle-detail-frame').evaluate(async e => { await Promise.all(e.getAnimations().map(animation => animation.finished.catch(() => {}))); });
    await pick(p, detailStatus(p), '판매중'); await confirm(p);
    assert.equal((await calls(p)).at(-1).p_access, null, 'Verified native access uses no invitation ticket');
    assert.equal(await p.evaluate(() => __sharedDetail.raw[__sharedDetail.items[0].ownerId + '/encar-car-1'].status), '판매중');
    await shared.unchanged(p); await finish(f);
    results.push({ kind: 'native ' + (owner ? 'owner' : 'admin') + ' all status access', passed: true }); console.log('PASS shared status native', owner ? 'owner' : 'admin');
  } catch (error) { await fail(f, 'native-' + (owner ? 'owner' : 'admin'), error); }
}

async function busyStatus() {
  const f = await setup(), p = f.page;
  try {
    await shared.grant(p, 'all'); await shared.open(p);
    await pick(p, detailStatus(p), '판매중');
    await p.evaluate(() => { __sharedDetail.holdStatusAck = true; window.__sharedStatusConfirm = confirmStatusChange(); });
    await p.waitForFunction(() => __sharedDetail.waitingStatusAck);
    assert.equal(await p.locator('#vehicle-overlay .vehicle-detail-frame').evaluate(e => e.inert), true);
    for (const id of ['vehicle-header-save', 'vehicle-header-delete', 'vehicle-header-received-leave']) assert.equal(await p.locator('#' + id).isDisabled(), true);
    assert.equal(await p.evaluate(() => saveVehicleCosts({ closeAfterSave: false })), false, 'A generic save cannot overlap the status command');
    assert.equal(await p.evaluate(() => SnoteSharedVehicleDetail.contractSource()), null);
    assert.equal(await p.evaluate(() => SnoteSharedVehicleDetail.prepareContract()), null, 'A contract cannot bind while the source status ACK is pending');
    assert.equal(await p.evaluate(() => SnoteSharedVehicleDetail.presentation().busy), true);
    await p.evaluate(() => { __sharedDetail.holdStatusAck = false; __sharedDetail.releaseStatusAck(); });
    assert.equal(await p.evaluate(() => __sharedStatusConfirm), true);
    assert.equal(await p.locator('#vehicle-overlay .vehicle-detail-frame').evaluate(e => e.inert), false);
    assert.equal(await p.evaluate(() => SnoteSharedVehicleDetail.presentation().dirty), false, 'Choosing a status creates no detail draft');
    await shared.unchanged(p); await finish(f);
    results.push({ kind: 'pending status ACK blocks detail save/delete/leave/contract and unlocks cleanly', passed: true });
    console.log('PASS shared status pending ACK busy guards');
  } catch (error) { await fail(f, 'busy', error); }
}

async function legacyAndDrawerDowngrade() {
  const f = await setup(), p = f.page;
  try {
    await shared.grant(p, 'all', OTHER);
    for (const legacy of ['수리중', '매입진행']) {
      await p.evaluate(async ({ owner, legacy }) => { __sharedDetail.raw[owner + '/encar-car-1'].status = legacy; await SnoteReceivedVehicleList.refresh(); }, { owner: OTHER, legacy });
      assert.deepEqual(await listStatus(p, OTHER).locator('option').evaluateAll(nodes => nodes.map(node => ({ value: node.value, disabled: node.disabled, selected: node.selected }))), [
        { value: legacy, disabled: true, selected: true }, { value: '판매중', disabled: false, selected: false },
        { value: '계약중', disabled: false, selected: false }, { value: '판매완료', disabled: false, selected: false }
      ], 'The exact legacy label remains selected, followed by only the three active targets');
      assert.equal((await raw(p, OTHER)).status, legacy);
      assert.equal(await p.evaluate(() => __sharedDetail.statusWrites), 0);
    }
    await shared.open(p, OTHER);
    assert.equal(await detailStatus(p).inputValue(), '매입진행');
    assert.equal(await detailStatus(p).locator('option:checked').isDisabled(), true);
    await pick(p, detailStatus(p), '판매중'); await confirm(p);
    assert.equal((await raw(p, OTHER)).status, '판매중');
    await p.evaluate(() => closeVehicle({ discard: true }));
    await shared.grant(p, 'edit'); await shared.open(p);
    await p.locator('#detail-memo').fill('권한 하향 뒤에도 남을 미저장 메모');
    await pick(p, detailStatus(p), '판매중');
    await p.evaluate(() => { __sharedDetail.holdStatus = true; window.__sharedStatusConfirm = confirmStatusChange(); });
    await p.waitForFunction(() => __sharedDetail.waitingStatus);
    await p.evaluate(() => { __sharedDetail.items[0].permission = 'read'; __sharedDetail.items[0].version++; __sharedDetail.holdStatus = false; __sharedDetail.releaseStatus(); });
    assert.equal(await p.evaluate(() => __sharedStatusConfirm), false);
    await p.waitForFunction(() => document.getElementById('detail-memo').readOnly);
    assert.equal(await detailStatus(p).count(), 0, 'A denied pending drawer command rechecks its downgraded capability after unlocking');
    assert.equal(await p.locator('#detail-memo').inputValue(), '권한 하향 뒤에도 남을 미저장 메모');
    assert.equal(await p.evaluate(() => SnoteSharedVehicleDetail.presentation().dirty), true);
    assert.equal(await p.evaluate(() => saveVehicleCosts({ closeAfterSave: false })), false);
    assert.equal((await raw(p)).status, '계약중'); assert.equal((await raw(p)).vehicleMemo, '원래 공유 메모');
    await shared.unchanged(p); await finish(f);
    results.push({ kind: 'legacy status labels stay selected with no shared cancellation targets', passed: true }, { kind: 'held drawer permission downgrade rechecks after unlock and preserves draft', passed: true });
    console.log('PASS shared status legacy labels and held drawer downgrade');
  } catch (error) { await fail(f, 'legacy-drawer-downgrade', error); }
}

async function ownRegression() {
  const f = await setup(), p = f.page;
  try {
    const source = await raw(p), status = () => p.locator('#list-screen [data-registration-car-id="encar-car-1"]').filter({ visible: true }).first().locator('select.status-select');
    await pick(p, status(), '계약중');
    assert.equal(await p.evaluate(() => pendingStatusChange.shared === true), false, 'The common dialog preserves the owned status request');
    await confirm(p);
    assert.equal(await p.evaluate(() => cars.find(car => car.id === 'encar-car-1').status), '계약중');
    assert.equal((await p.evaluate(() => zc86Cloud.flush())).ok, true);
    assert.equal(await p.evaluate(() => __encarFixtureCars.find(car => car.id === 'encar-car-1').status), '계약중');
    await pick(p, status(), '판매완료');
    assert.equal(await p.locator('#confirm-sale-fields').isVisible(), true);
    assert.equal(await p.locator('#confirm-sold-date').inputValue(), await p.evaluate(() => todayLocal()));
    assert.equal(await p.locator('#confirm-sold-price').inputValue(), '');
    await p.locator('#status-confirm-no').click();
    assert.equal(await p.evaluate(() => cars.find(car => car.id === 'encar-car-1').status), '계약중');
    assert.equal((await calls(p)).length, 0, 'Owned status changes continue through their original persistence path');
    assert.deepEqual(await raw(p), source);
    await finish(f); results.push({ kind: 'owned common dialog contracting save and sale fields regression', passed: true });
    console.log('PASS owned status common dialog regression');
  } catch (error) { await fail(f, 'owned', error); }
}

async function main() {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' }); setBrowser(browser);
  try {
    if (['all', 'permissions'].includes(FOCUS)) for (const width of WIDTHS) await permissions(width);
    if (['all', 'transitions'].includes(FOCUS)) for (const width of WIDTHS) await transitions(width);
    if (['all', 'guards'].includes(FOCUS)) { await guards(); await busyStatus(); }
    if (['all', 'native'].includes(FOCUS)) { await nativeAccess(false); await nativeAccess(true); }
    if (['all', 'own'].includes(FOCUS)) await ownRegression();
    if (['all', 'extra'].includes(FOCUS)) await legacyAndDrawerDowngrade();
  } finally {
    await browser.close();
    fs.writeFileSync(path.join(OUT, 'browser-results-' + FOCUS + '.json'), JSON.stringify({ syntheticOnly: true, productionReads: 0, productionWrites: 0, results }, null, 2) + '\n');
  }
}
if (require.main === module) main().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
