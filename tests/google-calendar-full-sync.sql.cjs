'use strict';
// Real isolated PostgreSQL plus the production worker. Google HTTP is synthetic.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');
const { createSchedulerFixture, COMPANY, OWNER, ADMIN } = require('./dealer-schedule.sql.cjs');
const ROOT = path.join(__dirname, '..');
const hash = value => createHash('sha256').update(value).digest('hex');
const cipher = { v: 1, iv: 'a'.repeat(16), ciphertext: 'b'.repeat(32) };
const native = (title = 'Synthetic schedule') => ({ id: randomUUID(), title, notes: 'Private memo', eventDate: '2026-12-08', endDate: '2026-12-08', recurrence: 'none', time: null, completed: false });
let db, sessions, connection, job, passed = 0;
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
const leased = (action, payload = {}) => rpc(action, { connectionId: job.connection.id, generation: job.connection.generation, leaseToken: job.leaseToken, ...payload });
const save = (event, revision = 0, owner = OWNER) => as('authenticated', owner, () => val('select public.snote_schedule_save_v3($1,$2,$3)', [COMPANY, JSON.stringify(event), revision]));
async function oauth(sub = 'synthetic-A', owner = OWNER) {
  const stateHash = hash(randomUUID()), browserHash = hash(randomUUID());
  await rpc('oauth_begin', { companyId: COMPANY, ownerId: owner, sessionId: sessions.get(owner), stateHash, browserHash, nonceHash: hash('n'), pkceCipher: cipher, redirectUri: 'https://s-note.kr/api/google-calendar-callback' });
  const consumed = await rpc('oauth_consume', { stateHash, browserHash });
  await rpc('oauth_target', { stateHash, completionToken: consumed.completionToken, googleSub: sub });
  return rpc('connect', { stateHash, completionToken: consumed.completionToken, googleSub: sub, googleEmail: sub + '@example.invalid', tokensCipher: cipher, accessExpiresAt: '2099-01-01T00:00:00Z', scopes: ['https://www.googleapis.com/auth/calendar.app.created'] });
}
async function claim() {
  await q("update snote_google_calendar_private.sync_queue set pending=true,due_at=clock_timestamp()-interval'1 second',leased_until=null where connection_id=$1", [connection.id]);
  job = (await rpc('claim_jobs', { limit: 5 })).jobs.find(row => row.connection.id === connection.id);
  assert(job); return job;
}
const imported = (id, title) => leased('import_event', { googleEventId: id, etag: '"' + id + '"', canonical: { event: native(title), extended: { source: 'google', timeZone: 'Asia/Seoul' }, hash: hash(id) }, remoteSnapshot: { summary: title } });
const state = () => q('select sync_token,page_token,full_resync,snapshot_id from snote_google_calendar_private.sync_state where connection_id=$1', [connection.id]).then(result => result.rows[0]);
const row = id => q('select * from snote_schedule_private.events where id=$1', [id]).then(result => result.rows[0]);
const mapping = id => q('select * from snote_google_calendar_private.event_mappings where connection_id=$1 and calendar_key=$2 and google_event_id=$3', [connection.id, job.connection.calendarKey, id]).then(result => result.rows[0]);
async function test(name, fn) { await fn(); passed++; console.log('PASS', name); }
async function main() {
  ({ db, sessions } = await createSchedulerFixture());
  try {
    for (const name of ['20261126105413_accountant_personal_schedule.sql', '20261126151240_personal_schedule_period_recurrence.sql', '20261208162944_google_calendar_integration.sql']) await db.exec(fs.readFileSync(path.join(ROOT, 'supabase/migrations', name), 'utf8'));
    connection = await oauth(); await claim();
    const intent = await leased('calendar_prepare'); await leased('calendar_commit', { attemptToken: intent.attemptToken, calendarId: 'synthetic-calendar-A' }); await claim();
    await test('HTTP 410 omitted tombstones reconcile only after the complete persisted feed, preserving owners, origins, edits and conflicts', async () => {
      const gone = await imported('omitted', 'Google mirror removed remotely');
      const kept = await imported('kept', 'Google mirror still exists');
      const dirty = await imported('dirty', 'Google mirror edited locally');
      const conflicted = await imported('conflicted', 'Unresolved local choice');
      const edited = { ...dirty.event, title: 'Unsent local edit' };
      for (const key of ['extended', 'revision', 'createdAt', 'updatedAt']) delete edited[key];
      await save(edited, dirty.event.revision);
      await q("update snote_google_calendar_private.event_mappings set status='conflict' where id=$1", [conflicted.mapping.id]);
      const original = (await save(native('S-NOTE original'))).event;
      await leased('upsert_mapping', { sourceKey: 'personal:' + original.id, kind: 'personal', eventId: original.id, googleEventId: 'original-remote', expectedVersion: 0, localRevision: original.revision });
      const business = (await leased('upsert_mapping', { sourceKey: 'car_purchase:protected-car', kind: 'business', googleEventId: 'business-remote', expectedVersion: 0, localRevision: 1 })).mapping;
      const foreign = (await save(native('Other owner original'), 0, ADMIN)).event;
      const sourceBefore = await val('select jsonb_agg(to_jsonb(d) order by company_id,owner_id,dataset) from public.zc_datasets d');
      // Same schedule copied to another account is not that account's imported mirror.
      const aKey = connection.calendarKey;
      connection = await oauth('synthetic-B'); await claim();
      await leased('upsert_mapping', { sourceKey: 'personal:' + kept.event.id, kind: 'personal', eventId: kept.event.id, googleEventId: 'exported-to-B', expectedVersion: 0, localRevision: kept.event.revision });
      const bKey = connection.calendarKey;
      const bSnapshot = await leased('begin_full_sync');
      await leased('save_cursor', { snapshotId: bSnapshot.snapshotId, expectedPageToken: null, seenEventIds: [], syncToken: 'B-complete', pageToken: null, fullResync: false });
      assert.equal((await row(kept.event.id)).deleted_at, null);
      connection = await oauth(); assert.equal(connection.calendarKey, aKey); await claim();
      // Reconnect deliberately marks mappings pending. Restore only the clean
      // mirrors' acknowledged state to model a later expired incremental token.
      await q("update snote_google_calendar_private.event_mappings set status='synced' where id=any($1::uuid[])", [[gone.mapping.id, kept.mapping.id, dirty.mapping.id]]);
      await leased('save_cursor', { syncToken: 'expired-token', pageToken: null, fullResync: false });
      const [{ runGoogleCalendarWorker }, google, model] = await Promise.all([import('../functions/_shared/google-calendar-engine.mjs'), import('../functions/_shared/google-calendar-google.mjs'), import('../functions/_shared/google-calendar-model.mjs')]);
      const encryptionKey = google.randomToken();
      const run = async () => {
        await claim();
        const tokensCipher = await google.encryptJSON({ accessToken: 'synthetic-access', refreshToken: 'synthetic-refresh' }, encryptionKey, google.credentialAAD(job.connection));
        await leased('update_tokens', { expectedCredentialVersion: job.connection.credentialVersion, tokensCipher, accessExpiresAt: '2099-01-01T00:00:00Z' });
        job.connection.tokensCipher = tokensCipher; job.connection.accessExpiresAt = '2099-01-01T00:00:00Z'; job.connection.watch = { expiresAt: '2099-01-01T00:00:00Z' }; job.connection.mode = 'from_google';
        const repo = { rpc: (action, payload) => action === 'claim_jobs' ? Promise.resolve({ jobs: [job] }) : rpc(action, payload) };
        return runGoogleCalendarWorker({ repo, config: { encryptionKey, clientId: 'synthetic', clientSecret: 'synthetic', publicOrigin: 'https://s-note.kr' }, fetchImpl: async url => {
          const request = new URL(url); http.push(request);
          assert(request.pathname.endsWith('/events'));
          if (request.searchParams.get('syncToken') === 'expired-token') return Response.json({ error: {} }, { status: 410 });
          const index = Number((request.searchParams.get('pageToken') || 'p0').slice(1));
          return Response.json({ items: index === 0 ? [remote] : [], ...(index < 12 ? { nextPageToken: 'p' + (index + 1) } : { nextSyncToken: 'reconciled-token' }) });
        } });
      };
      // A real semantic baseline lets the repeated first page remain an echo.
      const remote = { id: 'kept', etag: '"kept"', ...model.scheduleToGoogleEvent(kept.event) };
      const semantic = await model.eventSemanticHash(remote, { includeNotes: true, includeLocation: true });
      await q('update snote_google_calendar_private.event_mappings set synced_hash=$2,google_hash=$2 where id=$1', [kept.mapping.id, semantic]);
      const http = [];
      assert.equal((await run()).deferred, 1);
      const partial = await state(); assert.equal(partial.sync_token, null); assert.equal(partial.page_token, 'p10'); assert(partial.snapshot_id);
      assert.equal((await row(gone.event.id)).deleted_at, null);
      assert.equal((await run()).completed, 1);
      assert.equal(http[11].searchParams.get('pageToken'), 'p10');
      assert((await row(gone.event.id)).deleted_at); assert.equal((await mapping('omitted')).status, 'deleted');
      for (const id of [kept.event.id, dirty.event.id, conflicted.event.id, original.id, foreign.id]) assert.equal((await row(id)).deleted_at, null);
      assert.equal((await row(dirty.event.id)).title, 'Unsent local edit'); assert.equal((await mapping('dirty')).status, 'conflict'); assert.equal((await mapping('conflicted')).status, 'conflict');
      assert.equal(await val('select status from snote_google_calendar_private.event_mappings where id=$1', [business.id]), 'pending');
      assert.equal(await val('select imported_from_google from snote_google_calendar_private.event_mappings where connection_id=$1 and calendar_key=$2', [connection.id, bKey]), false);
      assert.deepEqual(await val('select jsonb_agg(to_jsonb(d) order by company_id,owner_id,dataset) from public.zc_datasets d'), sourceBefore);
      assert.equal((await state()).sync_token, 'reconciled-token');
    });
    await test('final reconciliation, seen receipts and token are one transaction; failed commit retries and lost ACK are idempotent', async () => {
      await claim(); const one = await imported('atomic-one', 'Atomic one'), two = await imported('atomic-two', 'Atomic failure');
      const snapshot = await leased('begin_full_sync', { restart: true });
      await db.exec("create function public.test_calendar_delete_failure() returns trigger language plpgsql as $$begin if new.title='Atomic failure' and new.deleted_at is not null then raise exception 'synthetic commit failure';end if;return new;end$$;create trigger test_calendar_delete_failure before update on snote_schedule_private.events for each row execute function public.test_calendar_delete_failure();");
      const final = { snapshotId: snapshot.snapshotId, expectedPageToken: null, seenEventIds: ['kept'], syncToken: 'atomic-complete', pageToken: null, fullResync: false };
      const seenBefore = (await mapping('kept')).seen_snapshot;
      await assert.rejects(() => leased('save_cursor', final), /synthetic commit failure/);
      for (const id of [one.event.id, two.event.id]) assert.equal((await row(id)).deleted_at, null);
      assert.equal((await state()).sync_token, null); assert.equal((await mapping('kept')).seen_snapshot, seenBefore);
      await db.exec('drop trigger test_calendar_delete_failure on snote_schedule_private.events;drop function public.test_calendar_delete_failure();');
      await leased('save_cursor', final); const first = await row(one.event.id); assert(first.deleted_at);
      assert.equal((await leased('save_cursor', final)).duplicate, true); assert.deepEqual(await row(one.event.id), first);
    });
    await test('stale page receipts, disabled leases and switched Google account epochs cannot finalize a snapshot', async () => {
      await claim(); const mirror = await imported('fenced', 'Keep until snapshot completes');
      const snapshot = await leased('begin_full_sync', { restart: true });
      await leased('save_cursor', { snapshotId: snapshot.snapshotId, expectedPageToken: null, seenEventIds: [], syncToken: null, pageToken: 'next-page', fullResync: true });
      const final = { snapshotId: snapshot.snapshotId, expectedPageToken: null, seenEventIds: [], syncToken: 'invalid-final', pageToken: null, fullResync: false };
      await assert.rejects(() => leased('save_cursor', final), error => error.code === '40001');
      const previousJob = job;
      await q('update snote_google_calendar_private.connections set enabled=false where id=$1', [connection.id]);
      await assert.rejects(() => leased('save_cursor', { ...final, expectedPageToken: 'next-page' }), error => error.code === '42501');
      await q('update snote_google_calendar_private.connections set enabled=true where id=$1', [connection.id]);
      connection = await oauth('synthetic-B'); await claim();
      await assert.rejects(() => rpc('save_cursor', { connectionId: previousJob.connection.id, generation: previousJob.connection.generation, leaseToken: previousJob.leaseToken, ...final }), error => ['40001', '42501'].includes(error.code));
      const current = await leased('begin_full_sync'); assert.notEqual(current.snapshotId, snapshot.snapshotId);
      await assert.rejects(() => leased('save_cursor', final), error => error.code === '40001');
      assert.equal((await row(mirror.event.id)).deleted_at, null);
    });
    await test('enabling personal imports discards cursors and partial snapshots consumed while imports were disabled', async () => {
      const preferences = async (mode, topics) => as('authenticated', OWNER, async () => {
        const status = await val("select public.snote_google_calendar_v1($1,'status','{}')", [COMPANY]);
        return val("select public.snote_google_calendar_v1($1,'preferences',$2)", [COMPANY, JSON.stringify({ expectedRevision: status.connection.revision, enabled: true, mode, topics, includeNotes: false, includeLocation: false })]);
      });
      await preferences('to_google', ['personal']); await claim();
      const old = await leased('begin_full_sync', { restart: true });
      await leased('save_cursor', { snapshotId: old.snapshotId, expectedPageToken: null, seenEventIds: [], syncToken: null, pageToken: 'skipped-page', fullResync: true });
      await preferences('bidirectional', ['personal']);
      assert.deepEqual(await state(), { sync_token: null, page_token: null, full_resync: true, snapshot_id: null });
      await claim(); const fresh = await leased('begin_full_sync'); assert.notEqual(fresh.snapshotId, old.snapshotId);
      await leased('save_cursor', { snapshotId: fresh.snapshotId, expectedPageToken: null, seenEventIds: [], syncToken: 'fresh-imports', pageToken: null, fullResync: false });
      await preferences('from_google', []); await claim();
      await leased('save_cursor', { syncToken: 'consumed-without-personal', pageToken: null, fullResync: false });
      await preferences('from_google', ['personal']);
      assert.deepEqual(await state(), { sync_token: null, page_token: null, full_resync: true, snapshot_id: null });
    });
    console.log(JSON.stringify({ passed, failed: 0, liveGoogle: false, database: 'isolated PostgreSQL' }));
  } finally { await db.close(); }
}
module.exports = { main };
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
