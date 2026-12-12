'use strict';
// The production worker talks to real isolated PostgreSQL and synthetic Google
// responses. This file never reads real credentials or reaches a network.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');
const { createSchedulerFixture, COMPANY, OWNER } = require('./dealer-schedule.sql.cjs');
const ROOT = path.join(__dirname, '..');
const MIGRATION = '20261208162944_google_calendar_integration.sql';
const MIGRATION_HASH = 'a3c05a36c1d1f3d844e7bdf5d696f764e189c300ff19bf81d031653e20991ecc';
const hash = value => createHash('sha256').update(value).digest('hex');
const syntheticCipher = { v: 1, iv: 'a'.repeat(16), ciphertext: 'b'.repeat(32) };
let db, sessions, connection, seedJob, google, model, engine, repositoryModule, passed = 0;
const q = (sql, args = []) => db.query(sql, args);
const val = async (sql, args = []) => Object.values((await q(sql, args)).rows[0])[0];
async function as(role, actor, fn) {
  await db.exec('reset role');
  await q("select set_config('request.jwt.claim.sub',$1,false)", [actor]);
  await q("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({ role, sub: actor, session_id: sessions.get(actor) })]);
  await db.exec('set role ' + role);
  try { return await fn(); } finally { await db.exec('reset role'); }
}
const rpc = (action, payload = {}) => as('service_role', OWNER, () => val('select public.snote_google_calendar_worker_v1($1,$2)', [action, JSON.stringify(payload)]));
const user = (action, payload = {}) => as('authenticated', OWNER, () => val('select public.snote_google_calendar_v1($1,$2,$3)', [COMPANY, action, JSON.stringify(payload)]));
const leased = (action, payload = {}) => rpc(action, { connectionId: seedJob.connection.id, generation: seedJob.connection.generation, leaseToken: seedJob.leaseToken, ...payload });
async function oauth() {
  const stateHash = hash(randomUUID()), browserHash = hash(randomUUID());
  await rpc('oauth_begin', { companyId: COMPANY, ownerId: OWNER, sessionId: sessions.get(OWNER), stateHash, browserHash, nonceHash: hash('synthetic-nonce'), pkceCipher: syntheticCipher, redirectUri: 'https://s-note.kr/api/google-calendar-callback' });
  const consumed = await rpc('oauth_consume', { stateHash, browserHash });
  await rpc('oauth_target', { stateHash, completionToken: consumed.completionToken, googleSub: 'synthetic-reminder-account' });
  return rpc('connect', { stateHash, completionToken: consumed.completionToken, googleSub: 'synthetic-reminder-account', googleEmail: 'synthetic-reminder@example.invalid', tokensCipher: syntheticCipher, accessExpiresAt: '2099-01-01T00:00:00Z', scopes: ['https://www.googleapis.com/auth/calendar.app.created'] });
}
const mappings = () => q('select * from snote_google_calendar_private.event_mappings where connection_id=$1 order by source_key', [connection.id]).then(result => result.rows);
async function fingerprints() {
  return {
    datasets: await val('select jsonb_agg(to_jsonb(d) order by company_id,owner_id,dataset) from public.zc_datasets d'),
    schedules: await val('select jsonb_agg(to_jsonb(e) order by id) from snote_schedule_private.events e'),
    customers: await val('select jsonb_agg(to_jsonb(c) order by company_id,owner_id,car_id) from public.zc_customers c'),
    legacyRPC: await val("select jsonb_object_agg(p.proname,pg_get_functiondef(p.oid)) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='snote_schedule_private'"),
  };
}
async function fixture(count) {
  await db.exec('delete from snote_google_calendar_private.connections');
  const cars = Array.from({ length: count }, (_, index) => ({ id: 'synthetic-car-' + String(index + 1).padStart(2, '0'), model: 'Synthetic model ' + (index + 1), purchaseAt: '2026-12-12' }));
  await val("select set_config('snote.recycle_internal','1',false)");
  try {
    await q("insert into public.zc_datasets(company_id,owner_id,dataset,payload) values($1,$2,'cars',$3) on conflict(company_id,dataset,owner_id) do update set payload=excluded.payload", [COMPANY, OWNER, JSON.stringify(cars)]);
  } finally { await val("select set_config('snote.recycle_internal','',false)"); }
  connection = await oauth();
  await user('preferences', { expectedRevision: connection.revision, enabled: true, mode: 'bidirectional', topics: ['car_purchase'], includeNotes: true, includeLocation: false });
  seedJob = (await rpc('claim_jobs', { limit: 5 })).jobs.find(row => row.connection.id === connection.id); assert(seedJob);
  const intent = await leased('calendar_prepare'); await leased('calendar_commit', { attemptToken: intent.attemptToken, calendarId: 'synthetic-reminder-calendar' });
  const encryptionKey = google.randomToken();
  await leased('update_tokens', { expectedCredentialVersion: seedJob.connection.credentialVersion, tokensCipher: await google.encryptJSON({ accessToken: 'synthetic-access', refreshToken: 'synthetic-refresh' }, encryptionKey, google.credentialAAD(seedJob.connection)), accessExpiresAt: '2099-01-01T00:00:00Z' });
  const channelId = randomUUID();
  await leased('watch_prepare', { channelId, tokenHash: hash('synthetic-watch'), expiresAt: '2099-01-01T00:00:00Z' });
  await leased('watch_commit', { channelId, resourceId: 'synthetic-watch-resource', expiresAt: '2099-01-01T00:00:00Z' });
  await leased('save_cursor', { syncToken: 'synthetic-incremental', pageToken: null, fullResync: false });
  const sources = model.projectBusinessEvents(await leased('business_snapshot'), { userId: OWNER, companyId: COMPANY, role: 'dealer', topics: ['car_purchase'] });
  assert.equal(sources.length, count);
  const remotes = new Map();
  for (const source of sources) {
    const body = model.scheduleToGoogleEvent(source.event, { includeNotes: false, includeLocation: false, appOrigin: 'https://s-note.kr' });
    delete body.reminders; // The actual old mutation body, before this fix.
    const legacyHash = await model.eventSemanticHash(body, { includeNotes: false, includeLocation: false });
    const id = await google.deterministicEventId(connection.id, connection.calendarKey, source.sourceKey);
    const remote = { ...body, id, status: 'confirmed', etag: '"synthetic-' + source.id + '"', updated: '2026-12-12T00:00:00Z', reminders: { useDefault: false }, extendedProperties: { private: { snoteEndInferred: '0', snoteConnection: await google.sha256(connection.id), snoteCalendarKey: await google.sha256(connection.calendarKey), snoteSource: await google.sha256(source.sourceKey), snoteHash: legacyHash } } };
    const fields = { sourceKey: source.sourceKey, kind: 'business', googleEventId: id, etag: remote.etag, googleUpdated: remote.updated, localRevision: source.revision, localHash: legacyHash, googleHash: await model.eventSemanticHash(remote, { includeNotes: true, includeLocation: true }), syncedHash: null, remoteSnapshot: model.canonicalEventFields(remote, { includeNotes: true, includeLocation: true }) };
    const first = (await leased('upsert_mapping', { ...fields, status: 'pending', expectedVersion: 0 })).mapping;
    const second = (await leased('upsert_mapping', { ...fields, status: 'conflict', expectedVersion: first.version })).mapping;
    assert.equal(second.version, 2); remotes.set(id, remote);
  }
  await leased('release_job', { queueVersion: seedJob.queueVersion });
  const calls = [], config = { encryptionKey, clientId: 'synthetic.apps.googleusercontent.com', clientSecret: 'synthetic-client-secret-at-least-16', publicOrigin: 'https://s-note.kr' };
  let onRead, onSnapshot, snapshotReads = 0, acceptPatches = false;
  const databaseRepository = repositoryModule.createCalendarRepository({ url: 'https://synthetic.supabase.co', publicKey: 'synthetic-public-key', serviceKey: 'synthetic-service-key', fetchImpl: async (url, init) => {
    assert.equal(new URL(url).pathname, '/rest/v1/rpc/snote_google_calendar_worker_v1');
    const body = JSON.parse(init.body);
    try { return Response.json(await rpc(body.p_action, body.p_payload)); }
    catch (error) { return Response.json({ code: error.code, message: error.message }, { status: 400 }); }
  } });
  const repo = { async rpc(action, payload) {
    const result = await databaseRepository.rpc(action, payload);
    if (action === 'business_snapshot' && onSnapshot) await onSnapshot(result, ++snapshotReads);
    return result;
  } };
  const run = async () => {
    await q("update snote_google_calendar_private.sync_queue set pending=true,due_at=clock_timestamp()-interval'1 second' where connection_id=$1", [connection.id]);
    return engine.runGoogleCalendarWorker({ repo, config, fetchImpl: async (url, init) => {
      const request = new URL(url); calls.push({ method: init.method, path: request.pathname });
      assert(init.method === 'GET' || acceptPatches && init.method === 'PATCH', 'recovery must never mutate a Google event or calendar');
      if (request.pathname.endsWith('/events')) return Response.json({ items: [], nextSyncToken: 'synthetic-incremental' });
      const id = decodeURIComponent(request.pathname.split('/').pop()), remote = remotes.get(id);
      assert(remote, 'only seeded deterministic IDs may be read');
      if (init.method === 'PATCH') {
        const updated = { ...remote, ...JSON.parse(init.body), etag: '"synthetic-patched"' };
        remotes.set(id, updated); return Response.json(updated);
      }
      if (onRead) await onRead(id, remote);
      return Response.json(remote);
    } });
  };
  return { sources, remotes, calls, run, setReadHook: hook => { onRead = hook; }, setSnapshotHook: hook => { onSnapshot = hook; snapshotReads = 0; }, allowPatches: () => { acceptPatches = true; } };
}
async function changePurchaseDate(date) {
  await val("select set_config('snote.recycle_internal','1',false)");
  try { await q("update public.zc_datasets set payload=jsonb_set(payload,'{0,purchaseAt}',to_jsonb($3::text)) where company_id=$1 and owner_id=$2 and dataset='cars'", [COMPANY, OWNER, date]); }
  finally { await val("select set_config('snote.recycle_internal','',false)"); }
}
async function test(name, fn) { await fn(); passed++; console.log('PASS', name); }
async function main() {
  assert.equal(hash(fs.readFileSync(path.join(ROOT, 'supabase/migrations', MIGRATION))), MIGRATION_HASH, 'the already applied migration must stay frozen');
  ({ db, sessions } = await createSchedulerFixture());
  [google, model, engine, repositoryModule] = await Promise.all([import('../functions/_shared/google-calendar-google.mjs'), import('../functions/_shared/google-calendar-model.mjs'), import('../functions/_shared/google-calendar-engine.mjs'), import('../functions/_shared/google-calendar-repository.mjs')]);
  try {
    for (const name of ['20261126105413_accountant_personal_schedule.sql', '20261126151240_personal_schedule_period_recurrence.sql', MIGRATION]) await db.exec(fs.readFileSync(path.join(ROOT, 'supabase/migrations', name), 'utf8'));
    await test('27 actual SQL initial conflicts recover in bounded worker batches without provider mutations, duplicates or source changes', async () => {
      const f = await fixture(27), before = await fingerprints(), ids = (await mappings()).map(row => row.id);
      const outcomes = [];
      for (let index = 0; index < 6; index++) {
        const result = await f.run(); outcomes.push(result);
        const current = await mappings();
        assert.equal(current.length, 27); assert.deepEqual(current.map(row => row.id), ids);
        assert.equal(result.failed, 0);
        if (result.completed) break;
        assert.equal(result.deferred, 1);
        assert(await val('select pending from snote_google_calendar_private.sync_queue where connection_id=$1', [connection.id]));
      }
      assert(outcomes.length > 1, 'the 27 fresh reads must span the real API-call budget');
      assert.equal(outcomes.at(-1).completed, 1);
      for (const row of await mappings()) {
        assert.equal(row.status, 'synced'); assert.equal(row.version, 3);
        assert.equal(row.google_hash, row.synced_hash); assert(row.local_hash);
      }
      const reads = f.calls.filter(call => !call.path.endsWith('/events'));
      assert.equal(new Set(reads.map(call => call.path)).size, 27);
      assert(reads.length >= 27 && reads.length <= 30, 'a final budget-fenced read may replay but never inserts an event');
      assert.deepEqual(await fingerprints(), before);
      const acknowledged = await mappings(), readsBefore = f.calls.length;
      assert.equal((await f.run()).completed, 1);
      assert.deepEqual(await mappings(), acknowledged, 'replaying a completed sync must not create or revise mappings');
      assert.equal(f.calls.length - readsBefore, 1, 'only the incremental list is needed after recovery');
      assert.deepEqual(await fingerprints(), before);
    });
    await test('a real user conflict decision between fresh Google read and acknowledgement defeats the existing mapping CAS', async () => {
      const f = await fixture(1), before = await fingerprints(), initial = (await mappings())[0];
      let raced = false;
      f.setReadHook(async () => {
        if (raced) return; raced = true;
        await user('resolve_conflict', { mappingId: initial.id, expectedVersion: initial.version, resolution: 'google' });
      });
      const result = await f.run(); assert(raced); assert.equal(result.deferred, 1); assert.equal(result.completed, 0);
      const current = (await mappings())[0];
      assert.equal(current.version, 3); assert.equal(current.status, 'pending'); assert.equal(current.conflict_resolution, 'google'); assert.equal(current.synced_hash, null);
      assert.deepEqual(await fingerprints(), before); assert(f.calls.every(call => call.method === 'GET'));
    });
    await test('a business source edit during the fresh Google read remains conflicted after the final source recheck', async () => {
      const f = await fixture(1), initial = (await mappings())[0];
      let edited, afterEdit;
      f.setReadHook(async () => {
        if (edited) return; edited = true;
        await changePurchaseDate('2026-12-13'); afterEdit = await fingerprints();
      });
      const result = await f.run(); assert(edited); assert.equal(result.failed, 0);
      const current = (await mappings())[0]; assert.equal(current.status, 'conflict'); assert.equal(current.version, initial.version); assert.equal(current.synced_hash, null);
      assert.deepEqual(await fingerprints(), afterEdit); assert(f.calls.every(call => call.method === 'GET'));
      assert(await val('select pending from snote_google_calendar_private.sync_queue where connection_id=$1', [connection.id]));
    });
    await test('a source edit after the final source read keeps newer queued work and is exported normally on the next batch', async () => {
      const f = await fixture(1);
      let edited = false, afterEdit;
      f.setSnapshotHook(async (_snapshot, count) => {
        if (count !== 2 || edited) return; edited = true;
        await changePurchaseDate('2026-12-14'); afterEdit = await fingerprints();
      });
      const first = await f.run(); assert(edited); assert.equal(first.failed, 0);
      const acknowledged = (await mappings())[0]; assert.equal(acknowledged.status, 'synced'); assert.equal(acknowledged.version, 3);
      assert(f.calls.every(call => call.method === 'GET'), 'the recovery acknowledgement is local only');
      assert(await val('select pending from snote_google_calendar_private.sync_queue where connection_id=$1', [connection.id]), 'newer source work survives finish_job');
      assert.deepEqual(await fingerprints(), afterEdit);
      f.setSnapshotHook(undefined); f.allowPatches();
      assert.equal((await f.run()).completed, 1);
      assert.equal(f.calls.filter(call => call.method === 'PATCH').length, 1);
      assert.equal([...f.remotes.values()][0].start.date, '2026-12-14');
      assert.equal((await mappings())[0].version, 4);
      assert.deepEqual(await fingerprints(), afterEdit);
    });
    await test('disabling the connection during a fresh read fences recovery before any mapping acknowledgement', async () => {
      const f = await fixture(1), before = await fingerprints(), initial = (await mappings())[0];
      let disabled = false;
      f.setReadHook(async () => {
        if (disabled) return; disabled = true;
        const status = await user('status');
        await user('preferences', { expectedRevision: status.connection.revision, enabled: false, mode: 'bidirectional', topics: ['car_purchase'], includeNotes: true, includeLocation: false });
      });
      const result = await f.run(); assert(disabled); assert.equal(result.deferred, 1); assert.equal(result.completed, 0);
      const current = (await mappings())[0]; assert.equal(current.status, 'conflict'); assert.equal(current.version, initial.version); assert.equal(current.synced_hash, null);
      assert.deepEqual(await fingerprints(), before); assert(f.calls.every(call => call.method === 'GET'));
    });
    console.log(JSON.stringify({ passed, failed: 0, database: 'isolated PostgreSQL', actualProviderCalls: 0, migrationSha256: MIGRATION_HASH }));
  } finally { await db.close(); }
}
module.exports = { main };
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
