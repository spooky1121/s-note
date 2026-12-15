'use strict';
// Exercise the current link persistence code. Only the identity, storage and
// server acknowledgement boundaries are synthetic. No live session is used.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const source = fs.readFileSync(path.resolve(__dirname, '../../snote-app-cloud.js'), 'utf8');
function extract(from, until) {
  const a = source.indexOf(from), b = source.indexOf(until, a);
  assert.ok(a >= 0 && b > a, from);
  return source.slice(a, b);
}
const script = extract('function snoteEncarLinksPlate(', '// General vehicle edits') +
  extract('const snote159EncarId=', '// Private document sharing');
const plate = '12가3456', id = '43123456';
const value = { plate, id, provider: 'manual', confirmed: true };

function fixture({ role = 'dealer', owner = 'first', acknowledge = true } = {}) {
  const car = { id: 'vehicle', ownerId: owner, plate, sell: 9000000, memo: 'draft' };
  const other = { id: 'other', ownerId: owner, plate: '34가5678' };
  const base = { car, carId: car.id, entry: 'list', plate };
  const members = ['first', 'second'].map(user_id => ({
    user_id, company_id: 'company', active: true, role: user_id === 'first' ? role : 'dealer'
  }));
  const key = (kind, user) => kind + '/' + user, dataset = key('cars', owner);
  const S = { ready: true, client: {}, company: { id: 'company' }, user: { id: 'first' }, members,
    revisions: new Map([[dataset, 1]]), queue: new Map() };
  let wire = JSON.stringify([car, other]);
  const writes = [], events = [];
  const ctx = {
    S, currentUser: { username: 'first', role }, cars: [car, other],
    snote145EncarCurrent: x => x === base && x.car.plate === plate,
    snoteCompanyOwnerRows: () => members, ownerAlias: x => x, getOwnUuid: x => x,
    storageKey: key, cloudKey: key, isPurchaseListRoute: () => false,
    snoteVehicleSaveTask: null, snoteVehicleCloseTask: null, snoteVehicleUnconfirmedWrite: null,
    structuredClone, CustomEvent, window: { dispatchEvent: e => events.push(e.detail.carId) },
    localStorage: {
      getItem(k) { assert.equal(k, dataset); return wire; },
      setItem(k, v) { assert.equal(k, dataset); writes.push(k); wire = v; S.queue.set(k, v); }
    },
    async flush() {
      if (!S.queue.size) return { ok: true };
      S.queue.clear();
      if (acknowledge) S.revisions.set(dataset, S.revisions.get(dataset) + 1);
      return { ok: true };
    }
  };
  vm.runInNewContext(script, ctx);
  return { bridge: ctx.window.snoteEncarIdBridge, base, S, writes, events, other, stored: () => JSON.parse(wire) };
}

for (const opts of [{ role: 'dealer', owner: 'first' }, { role: 'admin', owner: 'second' }]) {
  test(opts.role + ' persists only the selected owner and row, preserving drafts and sibling data', async () => {
    const { bridge, base, writes, events, stored } = fixture(opts);
    const before = stored();
    await bridge.saveLink(base, value);
    await bridge.saveLink(base, value);
    assert.equal(bridge.saved(base).id, id);
    const [row, sibling] = stored();
    assert.deepEqual(row, { ...before[0], encarLinks: bridge.saved(base) });
    assert.deepEqual(sibling, before[1]);
    assert.deepEqual(writes, ['cars/' + opts.owner]);
    assert.deepEqual(events, [base.carId]);
    const priceWon = 8700000;
    await bridge.savePrice(base, { id, plate, priceWon, checkedAt: new Date().toISOString(), source: 'encar' });
    assert.equal(bridge.saved(base).priceWon, priceWon);
    assert.equal(stored()[0].sell, before[0].sell);
    await bridge.rejectLink(base, { id, plate });
    assert.equal(bridge.saved(base), null);
    assert.deepEqual([...bridge.rejectedIds(base)], [id]);
    await assert.rejects(bridge.saveLink(base, value), { code: 'INVALID_DATA' });
    assert.equal(writes.length, 3);
  });
}

test('accountant and non-owner dealer cannot change another account’s listing', async () => {
  for (const role of ['accountant', 'dealer']) {
    const { bridge, base, writes } = fixture({ role, owner: 'second' });
    assert.equal(bridge.canWriteFeedback(base), false);
    await assert.rejects(bridge.saveLink(base, value), { code: 'FORBIDDEN' });
    assert.deepEqual(writes, []);
  }
});

test('invalid input, duplicate links and conflicts cannot update the stored listing', async () => {
  const { bridge, base, other, S, writes } = fixture();
  for (const extra of [{ confirmed: false }, { url: 'invalid' }, { plate: '34가5678' }, { id: '001' }]) {
    await assert.rejects(bridge.saveLink(base, { ...value, ...extra }), { code: 'INVALID_DATA' });
  }
  other.encarLinks = { id };
  await assert.rejects(bridge.saveLink(base, value), { code: 'LINKED_ELSEWHERE' });
  delete other.encarLinks;
  S.conflict = true;
  await assert.rejects(bridge.saveLink(base, value), { code: 'PENDING' });
  S.conflict = false;
  base.car.plate = '34가5678';
  await assert.rejects(bridge.saveLink(base, value), { code: 'CONTEXT_CHANGED' });
  assert.deepEqual(writes, []);
});

test('a flush without an advanced server revision must not publish or retry a pending link', async () => {
  const { bridge, base, events, writes } = fixture({ acknowledge: false });
  await assert.rejects(bridge.saveLink(base, value), { code: 'NETWORK' });
  assert.equal(bridge.saved(base), null);
  await assert.rejects(bridge.saveLink(base, value), { code: 'NETWORK' });
  assert.equal(writes.length, 1);
  assert.deepEqual(events, []);
});
