'use strict';
// Production worker, synthetic repository/Google transport, deterministic clock.
// No credentials, hosted database, provider account or wall-clock sleeps.
const test = require('node:test'), assert = require('node:assert/strict');
const modules = Promise.all([import('../functions/_shared/google-calendar-engine.mjs'), import('../functions/_shared/google-calendar-google.mjs'), import('../functions/_shared/google-calendar-model.mjs'), import('../functions/_shared/google-calendar-repository.mjs')]);
const I = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', C = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', U = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', K = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', L = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const NOW = Date.parse('2026-12-12T18:00:00Z'), FULL = { includeNotes: true, includeLocation: true };
const clone = value => structuredClone(value);
async function fixture({ count = 47, mapped = count, rpcMs = 350, providerMs = 200, onRPC, onHTTP, realRepository = false } = {}) {
  const [engine, google, model, repository] = await modules;
  let clock = NOW;
  const snapshot = { actor: { userId: U, companyId: C, role: 'dealer' }, ownerId: U, companyId: C, cars: Array.from({ length: count }, (_, index) => ({ id: 'synthetic-car-' + String(index).padStart(4, '0'), ownerId: U, companyId: C, model: 'Synthetic model', purchaseAt: '2026-12-12' })), customers: [] };
  const sources = model.projectBusinessEvents(snapshot, { ...snapshot.actor, topics: ['personal', 'car_purchase'] });
  const mappings = new Map(), remote = new Map(), calls = [], http = [], writes = [];
  for (const [index, source] of sources.slice(0, mapped).entries()) {
    const body = model.scheduleToGoogleEvent(source.event, { appOrigin: 'https://s-note.kr' });
    const id = await google.deterministicEventId(I, K, source.sourceKey);
    const event = { ...body, id, status: 'confirmed', etag: '"synthetic-' + index + '"' };
    const localHash = await model.eventSemanticHash(body), googleHash = await model.eventSemanticHash(event, FULL);
    mappings.set(source.sourceKey, { id: '00000000-0000-4000-8000-' + String(index).padStart(12, '0'), sourceKey: source.sourceKey, kind: 'business', eventId: null, googleEventId: id, version: 1, localRevision: 0, localHash, googleHash, syncedHash: googleHash, status: 'synced', calendarOverride: null, remoteSnapshot: model.canonicalEventFields(event, FULL), resolution: null });
    remote.set(id, event);
  }
  const encryptionKey = google.randomToken();
  const connection = { id: I, companyId: C, ownerId: U, calendarKey: K, generation: 1, credentialVersion: 1, enabled: true, mode: 'bidirectional', topics: ['personal', 'car_purchase'], includeNotes: true, includeLocation: false, calendarId: 'synthetic@group.calendar.google.com', accessExpiresAt: new Date(NOW + 3600000).toISOString(), syncToken: 'synthetic-sync', pageToken: null, watch: { expiresAt: new Date(NOW + 864000000).toISOString() } };
  connection.tokensCipher = await google.encryptJSON({ accessToken: 'synthetic-access', refreshToken: 'synthetic-refresh' }, encryptionKey, google.credentialAAD(connection));
  const config = { clientId: 'synthetic', clientSecret: 'synthetic-secret', encryptionKey, publicOrigin: 'https://s-note.kr' };
  const job = { connection, leaseToken: L, queueVersion: 1, attempts: 1 };
  const state = { snapshot, sources, mappings, remote, calls, http, writes, connection, model, google, clock: () => clock };
  const repo = { async rpc(action, payload) {
    clock += rpcMs; calls.push({ action, payload });
    const custom = await onRPC?.(action, payload, state); if (custom !== undefined) return custom;
    if (action === 'claim_jobs') return { jobs: [job] };
    if (['finish_job', 'release_job', 'retry_job'].includes(action)) return { pending: false };
    if (action === 'save_cursor') { connection.syncToken = payload.syncToken; return {}; }
    if (action === 'source_page') return { items: [], hasMore: false, nextCursor: null };
    if (action === 'range_requests') return { ranges: [] };
    if (action === 'business_snapshot') return clone(snapshot);
    if (action === 'get_mapping') return { mapping: clone(mappings.get(payload.sourceKey) || null) };
    if (action === 'mapping_page') {
      const all = [...mappings.values()].filter(item => (!payload.kind || item.kind === payload.kind) && (!payload.resolution || item.resolution === payload.resolution) && (!payload.after || item.id > payload.after)).sort((a, b) => a.id.localeCompare(b.id));
      const items = all.slice(0, payload.limit);
      // Mirrors the existing SQL: an exact-size final page needs an empty read.
      return { items: clone(items), hasMore: items.length === payload.limit, nextCursor: items.length === payload.limit ? items.at(-1).id : null };
    }
    if (action === 'upsert_mapping') {
      const previous = mappings.get(payload.sourceKey);
      if ((previous?.version || 0) !== payload.expectedVersion) throw Object.assign(Error('Mapping changed'), { code: 'GCAL_MAPPING_CONFLICT' });
      const value = { ...previous, ...payload, id: previous?.id || crypto.randomUUID(), version: (previous?.version || 0) + 1 };
      mappings.set(payload.sourceKey, value); writes.push(clone(value)); return { mapping: clone(value) };
    }
    throw Error('Unexpected synthetic RPC ' + action);
  } };
  const fetchImpl = async (url, init) => {
    clock += providerMs;
    const path = new URL(url), body = init.body ? JSON.parse(init.body) : null;
    const call = { path, method: init.method, body }; http.push(call);
    const custom = await onHTTP?.(call, state); if (custom !== undefined) return custom;
    if (init.method === 'GET' && path.pathname.endsWith('/events')) return Response.json({ items: [], nextSyncToken: 'synthetic-next' });
    const id = decodeURIComponent(path.pathname.split('/').at(-1));
    if (init.method === 'GET') return remote.has(id) ? Response.json(remote.get(id)) : Response.json({ error: {} }, { status: 404 });
    if (init.method === 'POST' && path.pathname.endsWith('/events')) {
      assert(!remote.has(body.id), 'A new event must use one stable unoccupied ID');
      const value = { ...body, status: 'confirmed', etag: '"created"' }; remote.set(body.id, value); return Response.json(value);
    }
    if (init.method === 'DELETE') { assert(remote.has(id)); remote.get(id).status = 'cancelled'; return new Response(null, { status: 204 }); }
    if (init.method === 'PATCH') { assert(remote.has(id)); const value = { ...remote.get(id), ...body, etag: '"patched"' }; remote.set(id, value); return Response.json(value); }
    throw Error('Unexpected synthetic HTTP');
  };
  const rpcResponses = [];
  const workerRepo = realRepository ? repository.createCalendarRepository({ url: 'https://synthetic.supabase.co', serviceKey: 'synthetic-service', publicKey: 'synthetic-public', now: () => clock, fetchImpl: async (url, init) => {
    assert(new URL(url).pathname.endsWith('/snote_google_calendar_worker_v1'));
    const { p_action, p_payload } = JSON.parse(init.body);
    const value = await repo.rpc(p_action, p_payload), body = JSON.stringify(value), bytes = Buffer.byteLength(body);
    rpcResponses.push({ action: p_action, kind: p_payload.kind, limit: p_payload.limit, after: p_payload.after, bytes });
    return new Response(body, { headers: { 'Content-Type': 'application/json', 'Content-Length': String(bytes) } });
  } }) : repo;
  state.rpcResponses = rpcResponses;
  state.run = async () => {
    const started = clock, callStart = calls.length, httpStart = http.length;
    const result = await engine.runGoogleCalendarWorker({ repo: workerRepo, config, fetchImpl, now: () => clock, deadline: started + 17000 });
    return { result, duration: clock - started, calls: calls.slice(callStart), http: http.slice(httpStart) };
  };
  return state;
}

function addDeletedBusinessHistory(state, count = 1600) {
  for (let index = 0; index < count; index++) {
    const sourceKey = 'car_purchase:historical-' + String(index).padStart(4, '0');
    state.mappings.set(sourceKey, { id: '10000000-0000-4000-8000-' + String(index).padStart(12, '0'), sourceKey, kind: 'business', eventId: null, googleEventId: 'historical-' + index, version: 2, localRevision: 0, status: 'deleted', calendarOverride: null, resolution: null });
  }
}

test('47 fully synced business dates finish within the existing 17-second budget at 350ms per RPC', async () => {
  const state = await fixture(), before = JSON.stringify(state.snapshot);
  for (let pass = 0; pass < 3; pass++) {
    const run = await state.run();
    assert.equal(run.result.completed, 1); assert.equal(run.result.deferred, 0); assert(run.duration < 17000);
    assert.equal(run.calls.filter(call => call.action === 'get_mapping').length, 0);
    assert.equal(run.calls.filter(call => call.action === 'mapping_page' && call.payload.kind === 'business').length, 2);
    assert.equal(run.http.length, 1); assert(run.http.every(call => call.method === 'GET'));
  }
  assert.equal(state.writes.length, 0); assert.equal(JSON.stringify(state.snapshot), before);
});

test('the actual repository rejects an oversized 25-row response and the worker retries the same cursor with five rows', async () => {
  const state = await fixture({ count: 10, realRepository: true });
  const padding = 'x'.repeat(110000);
  for (const row of state.mappings.values()) { row.remoteSnapshot = { padding }; row.calendarOverride = { padding }; }
  const run = await state.run();
  assert.equal(run.result.completed, 1); assert.equal(run.result.failed, 0); assert(run.duration < 17000);
  const pages = state.rpcResponses.filter(response => response.action === 'mapping_page' && response.kind === 'business');
  assert.equal(pages[0].limit, 25); assert(pages[0].bytes > 2 * 1024 * 1024);
  assert.equal(pages[1].limit, 5); assert.equal(pages[1].after, pages[0].after); assert(pages[1].bytes < 2 * 1024 * 1024);
  assert(pages.slice(1).every(page => page.limit === 5));
  assert.equal(run.calls.filter(call => call.action === 'get_mapping').length, 0); assert.equal(state.writes.length, 0); assert(run.http.every(call => call.method === 'GET'));
});

test('a changed current source progresses before cleanup of over 1500 historical deleted mappings exhausts the budget', async () => {
  const state = await fixture({ count: 1 });
  addDeletedBusinessHistory(state);
  state.snapshot.cars[0].purchaseAt = '2026-12-13';
  const run = await state.run();
  assert.equal(run.result.deferred, 1); assert.equal(run.result.failed, 0); assert.equal(run.result.sent, 1);
  assert.equal(run.http.filter(call => call.method === 'PATCH').length, 1); assert.equal(run.http.filter(call => ['POST', 'DELETE'].includes(call.method)).length, 0);
  const source = state.sources[0], current = state.mappings.get(source.sourceKey);
  assert.equal(current.status, 'synced'); assert.equal(state.remote.get(current.googleEventId).start.date, '2026-12-13');
  const acknowledgement = run.calls.findIndex(call => call.action === 'upsert_mapping');
  const before = run.calls.slice(0, acknowledgement).filter(call => call.action === 'mapping_page' && call.payload.kind === 'business');
  const after = run.calls.slice(acknowledgement + 1).filter(call => call.action === 'mapping_page' && call.payload.kind === 'business');
  assert(before.length <= 8); assert(after.length > 0, 'Cleanup continues only after the current source has made progress');
});

test('a mapping beyond the bounded cache is looked up as unknown and can update its existing event', async () => {
  const state = await fixture({ count: 1 }), source = state.sources[0];
  state.mappings.get(source.sourceKey).id = 'f0000000-0000-4000-8000-000000000000';
  addDeletedBusinessHistory(state);
  state.snapshot.cars[0].purchaseAt = '2026-12-13';
  const run = await state.run();
  assert.equal(run.result.deferred, 1); assert.equal(run.result.failed, 0); assert.equal(run.result.sent, 1);
  assert.equal(run.calls.filter(call => call.action === 'get_mapping').length, 1);
  assert.equal(run.http.filter(call => call.method === 'PATCH').length, 1); assert.equal(run.http.filter(call => ['POST', 'DELETE'].includes(call.method)).length, 0);
  assert.equal(state.remote.get(state.mappings.get(source.sourceKey).googleEventId).start.date, '2026-12-13');
});

test('slow mapping pages retain enough budget to update an uncached current source before cleanup defers', async () => {
  const state = await fixture({ count: 1, rpcMs: 1500 }), source = state.sources[0];
  state.mappings.get(source.sourceKey).id = 'f0000000-0000-4000-8000-000000000000';
  addDeletedBusinessHistory(state);
  state.snapshot.cars[0].purchaseAt = '2026-12-13';
  const run = await state.run();
  assert.equal(run.result.deferred, 1); assert.equal(run.result.failed, 0); assert.equal(run.result.sent, 1);
  assert.equal(run.http.filter(call => call.method === 'PATCH').length, 1); assert.equal(run.http.filter(call => ['POST', 'DELETE'].includes(call.method)).length, 0);
  assert.equal(run.calls.filter(call => call.action === 'get_mapping').length, 1);
  const acknowledgement = run.calls.findIndex(call => call.action === 'upsert_mapping');
  const pagesBefore = run.calls.slice(0, acknowledgement).filter(call => call.action === 'mapping_page' && call.payload.kind === 'business');
  assert(pagesBefore.length > 0 && pagesBefore.length < 8, 'Prefetch stops for the remaining source-work budget before its page cap');
  assert.equal(state.mappings.get(source.sourceKey).status, 'synced'); assert.equal(state.remote.get(state.mappings.get(source.sourceKey).googleEventId).start.date, '2026-12-13');
});

test('150 synced mappings traverse every 25-row SQL page including the terminal empty page without point lookups', async () => {
  const state = await fixture({ count: 150 }); const run = await state.run();
  assert.equal(run.result.completed, 1); assert(run.duration < 17000);
  const pages = run.calls.filter(call => call.action === 'mapping_page' && call.payload.kind === 'business');
  assert.equal(pages.length, 7); assert.equal(pages[0].payload.after, null); assert.equal(new Set(pages.slice(1).map(page => page.payload.after)).size, 6);
  assert.equal(run.calls.filter(call => call.action === 'get_mapping').length, 0); assert.equal(state.writes.length, 0); assert(run.http.every(call => call.method === 'GET'));
});

test('an authoritative missing mapping is revalidated once before one stable insert and remains idempotent', async () => {
  const state = await fixture({ count: 1, mapped: 0 });
  const first = await state.run(); assert.equal(first.result.completed, 1); assert.equal(first.result.sent, 1);
  assert.equal(first.calls.filter(call => call.action === 'get_mapping').length, 1); assert.equal(first.http.filter(call => call.method === 'POST').length, 1);
  const id = [...state.remote.keys()][0]; assert.equal(state.mappings.size, 1);
  const second = await state.run(); assert.equal(second.result.completed, 1); assert.equal(second.result.sent, 0); assert(second.http.every(call => call.method === 'GET')); assert.equal(second.calls.filter(call => call.action === 'get_mapping').length, 0);
  assert.deepEqual([...state.remote.keys()], [id]); assert.equal(state.mappings.size, 1);
});

test('removed business sources still use their existing mapping for one conditional remote deletion', async () => {
  const state = await fixture({ count: 1 }); state.snapshot.cars = [];
  const first = await state.run(); assert.equal(first.result.completed, 1); assert.equal(first.result.sent, 1);
  assert.equal(first.calls.filter(call => call.action === 'get_mapping').length, 1); assert.equal(first.http.filter(call => call.method === 'DELETE').length, 1);
  assert.equal([...state.mappings.values()][0].status, 'deleted');
  const second = await state.run(); assert.equal(second.result.completed, 1); assert(second.http.every(call => call.method === 'GET')); assert.equal(state.mappings.size, 1);
});

test('a malformed business mapping page fails without creating or deleting provider events', async () => {
  const state = await fixture({ count: 1, onRPC: (action, payload) => action === 'mapping_page' && payload.kind === 'business' ? { items: null, hasMore: false } : undefined });
  const run = await state.run(); assert.equal(run.result.failed, 1); assert.equal(run.result.completed, 0); assert.equal(state.writes.length, 0); assert(run.http.every(call => call.method === 'GET'));
});

test('a repeated business mapping cursor fails before the partial listing authorizes any event write', async () => {
  const state = await fixture({ count: 1, onRPC: (action, payload, state) => action === 'mapping_page' && payload.kind === 'business' ? { items: [clone([...state.mappings.values()][0])], hasMore: true, nextCursor: '00000000-0000-4000-8000-000000000000' } : undefined });
  const run = await state.run(); assert.equal(run.result.failed, 1); assert.equal(run.result.completed, 0); assert.equal(state.writes.length, 0); assert(run.http.every(call => call.method === 'GET'));
});

test('a cached business acknowledgement still uses its version CAS if a decision changes after the provider read', async () => {
  let raced = false;
  const state = await fixture({ count: 1, onRPC: (action, payload, state) => {
    if (action === 'upsert_mapping' && !raced) { raced = true; const value = state.mappings.get(payload.sourceKey); state.mappings.set(payload.sourceKey, { ...value, version: value.version + 1, status: 'conflict', resolution: 'google' }); }
  } });
  [...state.mappings.values()][0].status = 'pending';
  const run = await state.run(); assert.equal(run.result.deferred, 1); assert.equal(run.result.completed, 0); assert.equal(state.writes.length, 0);
  assert.equal([...state.mappings.values()][0].status, 'conflict'); assert.equal([...state.mappings.values()][0].resolution, 'google'); assert(run.http.every(call => call.method === 'GET')); assert.equal(run.calls.filter(call => call.action === 'get_mapping').length, 1);
});

for (const [label, mutate] of [
  ['a newer user resolution', row => ({ ...row, version: row.version + 1, resolution: 'google' })],
  ['a newer calendar override', row => ({ ...row, version: row.version + 1, calendarOverride: { deleted: true } })],
  ['a newer mapping version', row => ({ ...row, version: row.version + 1 })],
  ['a replaced mapping identity', row => ({ ...row, id: 'ffffffff-ffff-4fff-8fff-ffffffffffff' })],
]) test('pre-work revalidation rejects a cached business row with ' + label + ' before any event read or mutation', async () => {
  let changed = false;
  const state = await fixture({ count: 1, onRPC: (action, payload, state) => {
    if (action === 'get_mapping' && !changed) { changed = true; state.mappings.set(payload.sourceKey, mutate(state.mappings.get(payload.sourceKey))); }
  } });
  [...state.mappings.values()][0].status = 'pending';
  const run = await state.run();
  assert.equal(run.result.deferred, 1); assert.equal(run.result.completed, 0); assert.equal(state.writes.length, 0);
  assert.equal(run.calls.filter(call => call.action === 'get_mapping').length, 1);
  assert.equal(run.http.length, 1); assert(run.http.every(call => call.method === 'GET' && call.path.pathname.endsWith('/events')));
});

for (const [label, prepare, code] of [
  ['new event after lease invalidation', () => {}, 'GCAL_LEASE_CHANGED'],
  ['changed event after generation invalidation', state => { state.snapshot.cars[0].purchaseAt = '2026-12-13'; }, 'GCAL_CONTEXT_CHANGED'],
  ['removed event after lease invalidation', state => { state.snapshot.cars = []; }, 'GCAL_LEASE_CHANGED'],
]) test('pre-work revalidation stops ' + label + ' before provider create, patch or delete', async () => {
  const state = await fixture({ count: 1, mapped: label.startsWith('new') ? 0 : 1, onRPC: action => {
    if (action === 'get_mapping') throw Object.assign(Error('Synthetic stale authorization'), { code });
  } });
  prepare(state);
  const run = await state.run();
  assert.equal(run.result.deferred, 1); assert.equal(run.result.completed, 0); assert.equal(state.writes.length, 0);
  assert.equal(run.calls.filter(call => call.action === 'get_mapping').length, 1);
  assert.equal(run.http.length, 1); assert(run.http.every(call => call.method === 'GET' && call.path.pathname.endsWith('/events')));
});
