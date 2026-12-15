'use strict';
// S1-05: two tabs of the same browser share one localStorage key for a dealer's
// vehicle list. Each tab rewrites the whole list from its own memory, and flush()
// sends whatever the shared key holds when it runs. This file runs the shipped
// queue/flush code from index.html in two VM contexts that share one storage map
// and one offline CAS server. No credentials, accounts or network are used.
//
// Regression guard (S1-05): at v2.360 tab A's edit could disappear while both
// tabs reported a clean save. Current code reports a TAB_CACHE conflict in the
// tab whose snapshot was replaced. These tests keep that loss from going silent.
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path'), vm = require('node:vm');

const html = require('./source-page.cjs').readSourcePage(path.resolve(__dirname, '../index.html'));
const between = (start, end) => html.slice(html.indexOf(start), html.indexOf(end, html.indexOf(start)));
const source = between('const originalSet=Storage.prototype.setItem;', 'async function ensureConnection(');
const scrub = between('function scrub(o){', 'function cleanCustomer(');
const clone = value => JSON.parse(JSON.stringify(value));

const COMPANY = 'company-a', OWNER = 'owner-a', KEY = 'cars:' + OWNER, STORAGE = 'cars-' + OWNER;
const car = (id, memo) => ({ id, status: '판매중', memo });

// One shared server row, as Supabase would hold it.
function server(initial, revision = 7) {
  const row = { company_id: COMPANY, dataset: 'cars', owner_id: OWNER, payload: clone(initial), revision };
  const writes = [];
  const client = {
    from(table) {
      assert.equal(table, 'zc_datasets');
      const read = async () => ({ data: clone(row), error: null });
      return { select() { return this; }, eq() { return this; }, limit() { return this; }, maybeSingle: read, then(resolve, reject) { return read().then(value => ({ data: [value.data], error: null })).then(resolve, reject); } };
    },
    async rpc(name, args) {
      assert.equal(name, 'zc_write_dataset');
      writes.push(clone(args));
      if (args.p_expected !== row.revision) return { error: { message: 'CONFLICT' } };
      row.payload = clone(args.p_payload); row.revision++;
      return { data: row.revision, error: null };
    }
  };
  return { row, writes, client };
}

// One browser tab: its own Storage prototype (so its own setItem hook), the
// shared localStorage values, its own in-memory state.
function tab(shared, backend, initialRevision = 7) {
  class Storage { getItem(k) { return shared.has(k) ? shared.get(k) : null; } setItem(k, v) { shared.set(k, String(v)); } }
  const storage = new Storage(), statuses = [], failures = [], alerts = [];
  const S = { client: backend.client, user: { id: 'actor-a' }, company: { id: COMPANY }, ready: true, loading: false, revisions: new Map([[KEY, initialRevision]]), queue: new Set(), saving: false, conflict: false, timer: null };
  const context = { S, snoteOwnershipAllowed: () => true, Storage, localStorage: storage, LEGACY: { monthly: 'monthly-shared' }, ownerAlias: value => value, cloudKey: (ds, owner) => ds + ':' + owner,
    storageKey: () => STORAGE, toEntry: () => ({ ds: 'cars', owner: OWNER }), isShared: () => false, defaultBody: () => '[]', parsePayload: JSON.parse,
    showStatus: value => statuses.push(value), errMsg: error => error.message, fail: error => failures.push(error.message), window: { snoteAlert: async value => { alerts.push(value); return true; } },
    setTimeout: () => 1, clearTimeout() {} };
  vm.createContext(context); vm.runInContext(scrub + source, context);
  return { S, failures, alerts, statuses, write(list) { storage.setItem(STORAGE, JSON.stringify(list)); }, flush: () => context.flush() };
}

function setup() {
  const initial = [car('car-a', 'original A'), car('car-b', 'original B')];
  const shared = new Map([[STORAGE, JSON.stringify(initial)]]);
  const backend = server(initial);
  return { initial, backend, A: tab(shared, backend), B: tab(shared, backend) };
}

const memoOf = (list, id) => list.find(item => item.id === id)?.memo;

// Every write order and save order. The tab whose snapshot was replaced in the
// shared cache must report TAB_CACHE (and the user must be warned); the other
// tab saves normally; the server holds the surviving tab's list; exactly one
// write reaches the server.
for (const writeFirst of ['A', 'B']) for (const flushFirst of ['A', 'B']) {
  test(`two tabs editing different vehicles: write ${writeFirst} first, save ${flushFirst} first`, async () => {
    const { backend, A, B } = setup();
    const tabs = { A, B }, writeSecond = writeFirst === 'A' ? 'B' : 'A';
    const edits = { A: [car('car-a', 'edited in tab A'), car('car-b', 'original B')], B: [car('car-a', 'original A'), car('car-b', 'edited in tab B')] };
    tabs[writeFirst].write(edits[writeFirst]);
    tabs[writeSecond].write(edits[writeSecond]);
    const flushSecond = flushFirst === 'A' ? 'B' : 'A', results = {};
    results[flushFirst] = await tabs[flushFirst].flush();
    results[flushSecond] = await tabs[flushSecond].flush();
    const replaced = writeFirst, survivor = writeSecond;
    assert.equal(results[replaced].ok, false, 'the replaced tab does not report a clean save');
    assert.match(String(results[replaced].error), /TAB_CACHE/, 'the replaced tab reports the shared-cache conflict, not a generic error');
    assert.equal(tabs[replaced].S.conflict, true);
    assert.ok(tabs[replaced].failures.some(message => /TAB_CACHE/.test(message)), 'the user is warned in the replaced tab');
    assert.equal(results[survivor].ok, true, 'the other tab saves normally');
    assert.equal(tabs[survivor].S.conflict, false);
    assert.deepEqual(backend.row.payload, edits[survivor], 'the server holds exactly the surviving tab\'s list');
    assert.equal(backend.row.revision, 8);
    assert.equal(backend.writes.length, 1, 'no extra write carries the other tab\'s snapshot');
  });
}

test('control: one tab editing alone saves its edit at the next revision', async () => {
  const { backend, A } = setup();
  A.write([car('car-a', 'edited in tab A'), car('car-b', 'original B')]);
  assert.equal((await A.flush()).ok, true);
  assert.equal(backend.row.revision, 8);
  assert.equal(memoOf(backend.row.payload, 'car-a'), 'edited in tab A');
});

test('control: a second tab saving after the first sees the server conflict when its snapshot differs', async () => {
  const { backend, A, B } = setup();
  A.write([car('car-a', 'edited in tab A'), car('car-b', 'original B')]);
  assert.equal((await A.flush()).ok, true);
  B.write([car('car-a', 'original A'), car('car-b', 'edited in tab B')]);
  const b = await B.flush();
  assert.ok(b.ok === false || B.S.conflict, 'a stale revision with a different payload must not be accepted silently');
  assert.equal(memoOf(backend.row.payload, 'car-a'), 'edited in tab A');
});
