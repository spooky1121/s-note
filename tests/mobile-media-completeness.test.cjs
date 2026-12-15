'use strict';
// Execute the shipped media query and commit logic, including interrupted pages.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('./encar/node_modules/jsdom');
const source = require('./source-page.cjs').readSourcePage(path.resolve(__dirname, '../index.html'));
const start = source.indexOf('function snoteMediaScope(){');
const end = source.indexOf('refreshMedia=async function()', start);
assert.ok(start >= 0 && end > start);
const actual = source.slice(start, end);
const paged = actual.includes('function snoteReadAllRows(');
const company = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', actor = '11111111-1111-4111-8111-111111111111';

async function run(role, size, total, { foreign = false, missingBody = false } = {}) {
  const dom = new JSDOM('<main></main>');
  const events = [], queries = [];
  const rows = Array.from({ length: size }, (_, n) => ({
    id: 'synthetic-' + n, owner_id: actor, company_id: foreign && !n ? 'another-company' : company,
    group_name: 'registration', car_id: 'vehicle-' + n
  }));
  const client = { from(table) {
    assert.equal(table, 'zc_media');
    const order = [];
    let from = 0, to = 2999;
    const q = {
      select(fields, options) { assert.equal(fields, '*'); assert.equal(options.count, 'exact'); return q; },
      eq(key, value) { assert.equal(key, 'company_id'); assert.equal(value, company); return q; },
      limit(n) { assert.equal(n, 3000); return q; },
      order(key, options) { assert.equal(options.ascending, true); order.push(key); return q; },
      range(a, b) { assert.deepEqual(order, ['owner_id', 'id']); from = a; to = b; return q; },
      then(resolve, reject) {
        queries.push([from, to]);
        return Promise.resolve({ data: missingBody ? null : rows.slice(from, to + 1), count: total, error: null }).then(resolve, reject);
      }
    };
    return q;
  }};
  const prior = { complete: null }, cache = {};
  const ctx = {
    console, Event, AbortController, setTimeout, clearTimeout, MutationObserver: dom.window.MutationObserver,
    document: dom.window.document, byId: id => dom.window.document.getElementById(id),
    snoteMediaObserve() {}, snoteMediaCancelPending() {},
    S: { user: { id: actor }, company: { id: company }, members: [{ user_id: actor, company_id: company, active: true, role }], client },
    currentUser: { username: 'owner:' + actor, role }, ownerAlias: id => 'owner:' + id,
    snoteCompanyActor: () => ({ role }), snote220CatalogEpoch: 1, snoteServerMediaEpoch: 0,
    mediaObjectUrls: [], mediaByCar: cache, snote174VehicleDocumentSnapshot: prior,
    SNOTE174_DOCUMENT_GROUPS: new Set(['registration', 'inspection1', 'inspection2']),
    refreshModelPhotos: async () => {}, renderCars() {}, activeCarId: null,
    window: { addEventListener: dom.window.addEventListener.bind(dom.window), dispatchEvent(e) { events.push(e.type); } }
  };
  try {
    vm.runInNewContext(actual + '\nthis.run = serverMediaRefresh;', ctx);
    if (paged && (missingBody || (total !== null && total > size))) {
      await assert.rejects(ctx.run(), { code: 'SNOTE_INCOMPLETE_READ', reason: missingBody ? 'no-data' : 'early-end' });
      assert.equal(ctx.snote174VehicleDocumentSnapshot, prior);
      assert.equal(ctx.mediaByCar, cache);
      assert.deepEqual(events, []);
      assert.equal(queries.length, missingBody ? 1 : Math.ceil(size / 1000) + 1);
      return;
    }
    await ctx.run();
    const snapshot = ctx.snote174VehicleDocumentSnapshot;
    assert.equal(snapshot.current(), true);
    assert.equal(snapshot.complete, !missingBody && !foreign && total === size);
    assert.equal(snapshot.documentRows.length, size - Number(foreign));
    assert.deepEqual(events, ['snote:vehicle-documents-ready']);
    assert.deepEqual(queries, paged
      ? Array.from({ length: Math.max(1, Math.ceil(size / 1000) + Number(total === null && size % 1000 === 0)) }, (_, i) => [1000 * i, 1000 * i + 999])
      : [[0, 2999]]);
  } finally { dom.window.close(); }
}

for (const role of ['accountant', 'dealer', 'admin']) {
  test(role + ': only exact complete same-company reads can prove a document is absent', async () => {
    for (const [size, total] of [[1000, 5000], [3000, 3500], [1000, null], [1000, 1000], [0, 0], [3000, 3000], [10, 20], [10, 10]]) {
      await run(role, size, total);
    }
    await run(role, 0, 0, { missingBody: true });
    await run(role, 10, 10, { foreign: true });
  });
}
