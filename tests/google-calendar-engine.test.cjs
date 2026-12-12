'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const modules = Promise.all([import('../functions/_shared/google-calendar-engine.mjs'), import('../functions/_shared/google-calendar-google.mjs'), import('../functions/_shared/google-calendar-model.mjs')]);
const I = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', C = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', U = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', K = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', E = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', L = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const NOW = Date.parse('2026-12-08T16:00:00Z');
const json = (value, status = 200) => Response.json(value, { status });
const full = { includeNotes: true, includeLocation: true };
const event = (changes = {}) => ({ id: E, title: '업무 일정', notes: '', eventDate: '2026-12-10', endDate: '2026-12-10', time: null, completed: false, recurrence: 'none', revision: 1, ...changes });
async function fixture(options = {}) {
  const [engine, google, model] = await modules, key = google.randomToken();
  const connection = { id: I, companyId: C, ownerId: U, calendarKey: K, generation: 1, credentialVersion: 1, enabled: true, mode: 'bidirectional', topics: ['personal'], includeNotes: false, includeLocation: false, calendarId: 'dedicated@group.calendar.google.com', accessExpiresAt: new Date(NOW + 3600000).toISOString(), syncToken: 'sync-old', pageToken: null, watch: { channelId: L, resourceId: 'resource-old', expiresAt: new Date(NOW + 3 * 86400000).toISOString() }, ...options.connection };
  connection.tokensCipher = await google.encryptJSON({ accessToken: 'access-synthetic', refreshToken: 'refresh-synthetic' }, key, google.credentialAAD(connection));
  const config = { clientId: 'client-synthetic', clientSecret: 'secret-synthetic', encryptionKey: key, webhookUrl: 'https://s-note.kr/api/google-calendar-webhook', publicOrigin: 'https://s-note.kr' };
  const sources = options.sources || [], mappings = new Map(options.mappings || []), calls = [], http = [], imports = [], cursor = [], writes = [];
  const job = { connection, leaseToken: L, queueVersion: 1, attempts: 0 };
  const repo = { async rpc(action, payload) {
    calls.push({ action, payload });
    if (options.rpc) { const result = await options.rpc(action, payload, state); if (result !== undefined) return result; }
    if (action === 'claim_jobs') return { jobs: options.empty ? [] : [job] };
    if (['finish_job', 'retry_job', 'release_job'].includes(action)) return { pending: false };
    if (action === 'get_mapping') return { mapping: payload.sourceKey ? mappings.get(payload.sourceKey) || null : [...mappings.values()].find(row => row.googleEventId === payload.googleEventId) || null };
    if (action === 'upsert_mapping') {
      const previous = mappings.get(payload.sourceKey), version = previous?.version || 0;
      if (version !== payload.expectedVersion) { const error = Error('changed'); error.code = 'GCAL_MAPPING_CHANGED'; throw error; }
      const row = { ...previous, ...payload, id: previous?.id || crypto.randomUUID(), version: version + 1, resolution: ['synced', 'deleted', 'conflict'].includes(payload.status) ? null : previous?.resolution }; mappings.set(row.sourceKey, row); writes.push(row); return { mapping: row };
    }
    if (action === 'source_page') return { items: sources.filter(source => !payload.kind || source.kind === payload.kind).filter(source => !payload.after || source.sourceKey > payload.after).filter(source => { const previous = mappings.get(source.sourceKey); return !previous || previous.localRevision !== source.revision || ['pending', 'conflict'].includes(previous.status); }).slice(0, payload.limit).map(source => ({ ...source, mapping: mappings.get(source.sourceKey) || null })), hasMore: false, nextCursor: null };
    if (action === 'begin_full_sync') { if (payload.restart || !connection.snapshotId) { connection.snapshotId = crypto.randomUUID(); connection.pageToken = null; } connection.syncToken = null; connection.fullResync = true; return { snapshotId: connection.snapshotId, pageToken: connection.pageToken }; }
    if (action === 'save_cursor') { cursor.push(payload); Object.assign(connection, { syncToken: payload.syncToken, pageToken: payload.pageToken, fullResync: payload.fullResync }); return { saved: true }; }
    if (action === 'range_requests') return { ranges: [] };
    if (action === 'invalidate_ranges') return { invalidated: true };
    if (action === 'watch_prepare') return { channelId: payload.channelId };
    if (action === 'watch_commit') return { watch: payload };
    if (action === 'update_tokens') { assert.equal(payload.expectedCredentialVersion, connection.credentialVersion); connection.tokensCipher = payload.tokensCipher; connection.accessExpiresAt = payload.accessExpiresAt; return { credentialVersion: ++connection.credentialVersion }; }
    if (action === 'import_event') { imports.push(payload); const previous = [...mappings.values()].find(row => row.googleEventId === payload.googleEventId); if (previous?.kind === 'business') mappings.set(previous.sourceKey, { ...previous, calendarOverride: { deleted: payload.deleted === true }, version: previous.version + 1 }); return { applied: true, mapping: null }; }
    if (action === 'business_snapshot') return { actor: { companyId: C, userId: U, role: 'accountant' }, companyId: C, ownerId: U, cars: [], customers: [] };
    if (action === 'mapping_page') { const rows = [...mappings.values()].filter(row => (!payload.kind || row.kind === payload.kind) && (!payload.resolution || row.resolution === payload.resolution) && (!payload.after || row.id > payload.after)).sort((a, b) => a.id.localeCompare(b.id)).slice(0, payload.limit); return { items: rows, hasMore: rows.length === payload.limit, nextCursor: rows.length === payload.limit ? rows.at(-1).id : null }; }
    throw Error('Unexpected RPC ' + action);
  } };
  const fetchImpl = async (url, init) => {
    const call = { url: new URL(url), init, body: init.body ? JSON.parse(init.headers['Content-Type'] === 'application/json' ? init.body : '{}') : null }; http.push(call);
    if (options.fetch) { const result = await options.fetch(call, state); if (result !== undefined) return result; }
    if (call.url.pathname.endsWith('/events') && !init.method || call.url.pathname.endsWith('/events') && init.method === 'GET') return json({ items: [], nextSyncToken: 'sync-new' });
    throw Error('Unexpected HTTP ' + init.method + ' ' + call.url.pathname);
  };
  const state = { engine, google, model, config, connection, job, sources, mappings, calls, http, imports, cursor, writes, repo, fetchImpl };
  state.run = () => engine.runGoogleCalendarWorker({ repo, config, fetchImpl, now: () => NOW });
  return state;
}
async function baseline(local = event(), changes = {}) {
  const [, , model] = await modules, body = model.scheduleToGoogleEvent(local), remote = { id: 'google-event-1', etag: '"etag-old"', updated: '2026-12-08T14:00:00Z', ...body };
  return { id: L, version: 1, sourceKey: 'personal:' + E, kind: 'personal', eventId: E, googleEventId: remote.id, etag: remote.etag, localRevision: 1, localHash: await model.eventSemanticHash(body), googleHash: await model.eventSemanticHash(remote, full), syncedHash: await model.eventSemanticHash(remote, full), status: 'synced', remoteSnapshot: model.canonicalEventFields(remote, full), localEvent: local, extended: {}, currentLocalRevision: local.revision, remote, ...changes };
}
test('empty queue makes no Google requests', async () => {
  const state = await fixture({ empty: true }); assert.deepEqual(await state.run(), { claimed: 0, completed: 0, deferred: 0, failed: 0, received: 0, sent: 0 }); assert.equal(state.http.length, 0);
});
test('a null personal source mapping retains the fresh lookup and lease fence before creating a Google event', async () => {
  const state = await fixture({ sources: [{ sourceKey: 'personal:' + E, kind: 'personal', id: E, revision: 1, event: event() }], rpc: action => {
    if (action === 'get_mapping') throw Object.assign(Error('lease changed'), { code: 'GCAL_LEASE_CHANGED' });
  } });
  assert.equal((await state.run()).deferred, 1); assert.equal(state.calls.filter(call => call.action === 'get_mapping').length, 1); assert(state.http.every(call => call.init.method === 'GET')); assert.equal(state.writes.length, 0);
});
test('new schedule uses stable account calendar ID and recovers a lost insert response without duplicate import', async () => {
  let inserted;
  const state = await fixture({ sources: [{ sourceKey: 'personal:' + E, kind: 'personal', id: E, revision: 1, deleted: false, event: event() }], fetch: async call => {
    if (call.init.method === 'POST' && call.url.pathname.endsWith('/events')) { inserted = { ...call.body, etag: '"inserted"', updated: '2026-12-08T16:00:00Z' }; throw Error('lost response'); }
    if (call.init.method === 'GET' && !call.url.pathname.endsWith('/events')) return json(inserted);
  } });
  const result = await state.run(); assert.equal(result.completed, 1); assert.equal(result.sent, 1); assert.equal(state.imports.length, 0); assert.equal(state.http.filter(call => call.init.method === 'POST').length, 1);
  const id = await state.google.deterministicEventId(I, K, 'personal:' + E); assert.equal(inserted.id, id); assert.equal(state.mappings.get('personal:' + E).googleEventId, id); assert.equal(inserted.extendedProperties.private.snoteCalendarKey, await state.google.sha256(K)); assert.equal(inserted.extendedProperties.private.snoteSource, await state.google.sha256('personal:' + E)); assert(!JSON.stringify(inserted.extendedProperties).includes(E));
  await state.run(); assert.equal(state.http.filter(call => call.init.method === 'POST').length, 1);
});
test('feed pagination commits each page cursor, resumes after call budget, and only commits final sync token at end', async () => {
  const state = await fixture({ fetch: call => {
    if (!call.url.pathname.endsWith('/events')) return;
    const page = Number((call.url.searchParams.get('pageToken') || 'p0').slice(1));
    return json(page < 15 ? { items: [], nextPageToken: 'p' + (page + 1) } : { items: [], nextSyncToken: 'sync-final' });
  } });
  const first = await state.run(); assert.equal(first.deferred, 1); assert.equal(state.connection.syncToken, 'sync-old'); assert.equal(state.connection.pageToken, 'p11'); assert(state.cursor.every(row => row.syncToken === 'sync-old'));
  const second = await state.run(); assert.equal(second.completed, 1); assert.equal(state.connection.syncToken, 'sync-final'); assert.equal(state.connection.pageToken, null); assert.equal(state.http[11].url.searchParams.get('pageToken'), 'p11');
  assert(state.http.slice(0, 16).every(call => call.url.searchParams.get('syncToken') === 'sync-old'));
});
test('HTTP 410 starts a persisted full snapshot and supplies presence receipts at final cursor commit', async () => {
  const previous = await baseline(); let first = true;
  const state = await fixture({ mappings: [[previous.sourceKey, previous]], fetch: call => {
    if (call.url.pathname.endsWith('/events') && first) { first = false; return json({ error: {} }, 410); }
  } });
  assert.equal((await state.run()).completed, 1); assert.equal(state.calls.find(call => call.action === 'begin_full_sync').payload.restart, true); assert.match(state.cursor[0].snapshotId, /^[0-9a-f-]{36}$/); assert.equal(state.cursor[0].expectedPageToken, null); assert.deepEqual(state.cursor[0].seenEventIds, []); assert.equal(state.cursor[0].syncToken, 'sync-new'); assert.equal(state.mappings.size, 1); assert.equal(state.imports.length, 0);
});
test('full snapshot resumes the saved page and epoch after call budget without restarting the feed', async () => {
  const remote = { id: 'kept-remote', etag: '"keep"', summary: 'Keep', start: { date: '2026-12-10' }, end: { date: '2026-12-11' } };
  const state = await fixture({ connection: { syncToken: null }, fetch: call => {
    if (!call.url.pathname.endsWith('/events')) return;
    const index = Number((call.url.searchParams.get('pageToken') || 'p0').slice(1));
    return json({ items: index === 0 ? [remote] : [], ...(index < 12 ? { nextPageToken: 'p' + (index + 1) } : { nextSyncToken: 'full-final' }) });
  } });
  assert.equal((await state.run()).deferred, 1); const snapshot = state.cursor[0].snapshotId;
  assert.equal(state.connection.pageToken, 'p11'); assert.equal(state.connection.syncToken, null); assert.deepEqual(state.cursor[0].seenEventIds, ['kept-remote']);
  assert.equal((await state.run()).completed, 1); assert(state.cursor.every(row => row.snapshotId === snapshot)); assert.equal(state.http[11].url.searchParams.get('pageToken'), 'p11'); assert.equal(state.connection.syncToken, 'full-final');
});
test('full snapshot never advances a page after an import or final commit failure', async () => {
  let failImport = true, failCommit = true;
  const remote = { id: 'new-remote', etag: '"new"', summary: 'New', start: { date: '2026-12-10' }, end: { date: '2026-12-11' } };
  const state = await fixture({ connection: { syncToken: null }, rpc: (action) => {
    if (action === 'import_event' && failImport) { failImport = false; throw Object.assign(Error('import unavailable'), { code: 'GCAL_UNAVAILABLE' }); }
    if (action === 'save_cursor' && failCommit) { failCommit = false; throw Object.assign(Error('commit unavailable'), { code: 'GCAL_UNAVAILABLE' }); }
  }, fetch: call => call.url.pathname.endsWith('/events') ? json({ items: [remote], nextSyncToken: 'full-final' }) : undefined });
  assert.equal((await state.run()).failed, 1); assert.equal(state.cursor.length, 0); const epoch = state.connection.snapshotId;
  assert.equal((await state.run()).failed, 1); assert.equal(state.cursor.length, 0); assert.equal(state.connection.syncToken, null);
  assert.equal((await state.run()).completed, 1); assert.equal(state.cursor[0].snapshotId, epoch); assert.equal(state.http.length, 3);
});
test('Google echo updates metadata without importing and destroying private S-NOTE notes', async () => {
  const previous = await baseline(event({ notes: '공개하지 않을 원본 메모' }));
  const state = await fixture({ mappings: [[previous.sourceKey, previous]], fetch: call => call.url.pathname.endsWith('/events') ? json({ items: [{ ...previous.remote, etag: '"etag-new"' }], nextSyncToken: 'sync-next' }) : undefined });
  assert.equal((await state.run()).completed, 1); assert.equal(state.imports.length, 0); assert.equal(state.writes[0].localRevision, 1); assert.equal(state.writes[0].localHash, previous.localHash); assert.equal(state.writes[0].etag, '"etag-new"');
});
test('concurrent local and Google content changes become conflict instead of overwriting either side', async () => {
  const previous = await baseline(), local = event({ title: '로컬에서 수정', revision: 2 }), remote = { ...previous.remote, summary: 'Google에서 수정', etag: '"new"' };
  const state = await fixture({ sources: [{ sourceKey: previous.sourceKey, kind: 'personal', id: E, revision: 2, event: local }], mappings: [[previous.sourceKey, previous]], fetch: call => {
    if (call.url.pathname.endsWith('/events')) return json({ items: [], nextSyncToken: 'sync-new' });
    if (call.init.method === 'GET') return json(remote);
    throw Error('Conflict must not write Google');
  } });
  assert.equal((await state.run()).completed, 1); assert.equal(state.writes.at(-1).status, 'conflict'); assert.equal(state.writes.at(-1).remoteSnapshot.summary, remote.summary); assert.equal(state.http.filter(call => ['PATCH', 'DELETE'].includes(call.init.method)).length, 0);
});
test('one-way Google import does not export local schedules and Google recurring child is not duplicated as a master', async () => {
  const remote = { id: 'google-child', status: 'cancelled', recurringEventId: 'google-master', originalStartTime: { date: '2026-12-10' } };
  const state = await fixture({ connection: { mode: 'from_google' }, sources: [{ sourceKey: 'personal:' + E, kind: 'personal', id: E, revision: 1, event: event() }], fetch: call => call.url.pathname.endsWith('/events') ? json({ items: [remote], nextSyncToken: 'sync-next' }) : undefined });
  assert.equal((await state.run()).completed, 1); assert.equal(state.imports.length, 0); assert(state.calls.some(call => call.action === 'invalidate_ranges' && call.payload.googleMasterId === 'google-master')); assert(!state.calls.some(call => call.action === 'source_page'));
});
test('expired access token refresh preserves same-account refresh token and commits encrypted credentials with CAS', async () => {
  const state = await fixture({ connection: { accessExpiresAt: new Date(NOW - 1).toISOString() }, fetch: call => call.url.origin === 'https://oauth2.googleapis.com' ? json({ access_token: 'access-renewed', expires_in: 3600, token_type: 'Bearer' }) : undefined });
  assert.equal((await state.run()).completed, 1); const update = state.calls.find(call => call.action === 'update_tokens'); assert.equal(update.payload.expectedCredentialVersion, 1); const token = await state.google.decryptJSON(update.payload.tokensCipher, state.config.encryptionKey, state.google.credentialAAD(state.connection)); assert.equal(token.refreshToken, 'refresh-synthetic'); assert.equal(token.accessToken, 'access-renewed'); assert(state.http.slice(1).every(call => call.init.headers.Authorization === 'Bearer access-renewed'));
});
test('initial calendar creation response loss enters uncertain state and never blindly creates another calendar', async () => {
  let attempted = false, creates = 0;
  const state = await fixture({ connection: { calendarId: null }, rpc: (action) => {
    if (action === 'calendar_prepare') { if (attempted) return { allowed: false, uncertain: true }; attempted = true; return { allowed: true, attemptToken: E }; }
    if (action === 'calendar_failed') return { uncertain: true };
  }, fetch: call => { if (call.init.method === 'POST' && call.url.pathname.endsWith('/calendars')) { creates++; return json({ error: {} }, 503); } } });
  assert.equal((await state.run()).failed, 1); const failed = state.calls.find(call => call.action === 'calendar_failed'); assert.equal(failed.payload.uncertain, true); assert.equal(state.calls.find(call => call.action === 'retry_job').payload.terminal, true); await state.run(); assert.equal(creates, 1);
});
test('new watch is prepared before Google call and committed before old channel stop', async () => {
  const sequence = [];
  const state = await fixture({ connection: { watch: { channelId: L, resourceId: 'old-resource', expiresAt: new Date(NOW + 1000).toISOString() } }, rpc: (action) => { if (['watch_prepare', 'watch_commit'].includes(action)) sequence.push(action); }, fetch: call => {
    if (call.url.pathname.endsWith('/watch')) { sequence.push('watch'); assert.equal(call.body.type, 'web_hook'); return json({ id: call.body.id, resourceId: 'new-resource', expiration: String(NOW + 5 * 86400000) }); }
    if (call.url.pathname.endsWith('/channels/stop')) { sequence.push('stop'); return new Response(null, { status: 204 }); }
  } });
  assert.equal((await state.run()).completed, 1); assert.deepEqual(sequence, ['watch_prepare', 'watch', 'watch_commit', 'stop']);
});
test('remote date-only edit imports a field patch and preserves private notes and native recurrence', async () => {
  const previous = await baseline(event({ notes: '보존할 비공개 메모', recurrence: 'weekly' }));
  previous.extended = { location: '비공개 장소' };
  const remote = { ...previous.remote, start: { date: '2026-12-11' }, end: { date: '2026-12-12' }, etag: '"date-edit"' };
  const state = await fixture({ mappings: [[previous.sourceKey, previous]], fetch: call => call.url.pathname.endsWith('/events') ? json({ items: [remote], nextSyncToken: 'sync-date' }) : undefined });
  assert.equal((await state.run()).completed, 1); assert.equal(state.imports.length, 1); const imported = state.imports[0];
  assert.deepEqual(imported.patchFields, ['endDate', 'eventDate', 'time']); assert(!imported.extendedPatchFields.includes('notes')); assert(!imported.extendedPatchFields.includes('location')); assert.equal(imported.canonical.event.notes, '보존할 비공개 메모'); assert.equal(imported.canonical.event.recurrence, 'weekly'); assert.equal(imported.canonical.extended.location, '비공개 장소'); assert.equal(imported.canonical.event.eventDate, '2026-12-11'); assert.equal(imported.remoteSnapshot.description, '');
});
test('Google notes-only change is imported even when outbound private-note export is disabled', async () => {
  const previous = await baseline(event({ notes: '기존 비공개 메모' })), remote = { ...previous.remote, description: 'Google에서 새로 입력한 메모', etag: '"note-edit"' };
  const state = await fixture({ mappings: [[previous.sourceKey, previous]], fetch: call => call.url.pathname.endsWith('/events') ? json({ items: [remote], nextSyncToken: 'sync-note' }) : undefined });
  assert.equal((await state.run()).completed, 1); assert.deepEqual(state.imports[0].patchFields, ['notes']); assert.equal(state.imports[0].canonical.event.notes, remote.description); assert.equal(state.imports[0].localHash, previous.localHash); assert.notEqual(state.imports[0].canonical.hash, previous.syncedHash);
});
test('simultaneous private local note edit and Google date edit safely merge without discarding the private note', async () => {
  const previous = await baseline(event({ notes: '원래 비공개 메모' })); previous.localEvent = event({ notes: '방금 로컬에서 수정한 메모', revision: 2 }); previous.currentLocalRevision = 2;
  const remote = { ...previous.remote, start: { date: '2026-12-12' }, end: { date: '2026-12-13' }, etag: '"date-edit"' };
  const state = await fixture({ mappings: [[previous.sourceKey, previous]], fetch: call => call.url.pathname.endsWith('/events') ? json({ items: [remote], nextSyncToken: 'sync-merged' }) : undefined });
  assert.equal((await state.run()).completed, 1); assert.equal(state.imports[0].expectedLocalRevision, 2); assert.equal(state.imports[0].canonical.event.notes, previous.localEvent.notes); assert.equal(state.imports[0].canonical.event.eventDate, '2026-12-12'); assert.equal(state.writes.filter(row => row.status === 'conflict').length, 0);
});
test('overlapping private local and Google note changes are left as an explicit conflict', async () => {
  const previous = await baseline(event({ notes: '원래 비공개 메모' })); previous.localEvent = event({ notes: '새 로컬 메모', revision: 2 }); previous.currentLocalRevision = 2;
  const remote = { ...previous.remote, description: '새 Google 메모', etag: '"note-edit"' };
  const state = await fixture({ mappings: [[previous.sourceKey, previous]], fetch: call => call.url.pathname.endsWith('/events') ? json({ items: [remote], nextSyncToken: 'sync-conflict' }) : undefined });
  assert.equal((await state.run()).completed, 1); assert.equal(state.imports.length, 0); assert.equal(state.writes.at(-1).status, 'conflict');
});
test('explicit local restoration of a Google-deleted event uses a stable new ID across a lost acknowledgement', async () => {
  const previous = await baseline(); previous.resolution = 'local'; previous.status = 'pending'; previous.googleHash = null; previous.remoteSnapshot = { deleted: true }; let inserted;
  const state = await fixture({ sources: [{ sourceKey: previous.sourceKey, kind: 'personal', id: E, revision: 1, event: event() }], mappings: [[previous.sourceKey, previous]], fetch: async call => {
    if (call.init.method === 'GET' && !call.url.pathname.endsWith('/events')) return inserted && call.url.pathname.endsWith(inserted.id) ? json(inserted) : json({ error: {} }, 404);
    if (call.init.method === 'POST') { inserted = { ...call.body, etag: '"restored"' }; throw Error('lost insert acknowledgement'); }
  } });
  assert.equal((await state.run()).completed, 1); assert.equal(state.http.filter(call => call.init.method === 'POST').length, 1); const expected = await state.google.deterministicEventId(I, K, previous.sourceKey + ':restore:' + previous.googleEventId); assert.equal(inserted.id, expected); assert.equal(state.writes.at(-1).googleEventId, expected);
});
test('changed remote body during an ETag race becomes conflict; an ETag-only race retries conditionally', async () => {
  for (const substantive of [false, true]) {
    const previous = await baseline(), local = event({ title: '로컬 변경', revision: 2 }); let getCount = 0, patchCount = 0;
    const state = await fixture({ sources: [{ sourceKey: previous.sourceKey, kind: 'personal', id: E, revision: 2, event: local }], mappings: [[previous.sourceKey, previous]], fetch: call => {
      if (call.init.method === 'GET' && !call.url.pathname.endsWith('/events')) { getCount++; return json({ ...previous.remote, etag: getCount === 1 ? '"old"' : '"raced"', ...(getCount > 1 && substantive ? { summary: '동시에 Google 변경' } : {}) }); }
      if (call.init.method === 'PATCH') { patchCount++; if (patchCount === 1) return json({ error: {} }, 412); assert.equal(call.init.headers['If-Match'], '"raced"'); return json({ id: previous.googleEventId, ...call.body, etag: '"final"' }); }
    } });
    assert.equal((await state.run()).completed, 1); assert.equal(patchCount, substantive ? 1 : 2); assert.equal(state.writes.at(-1).status, substantive ? 'conflict' : 'synced');
  }
});
test('native per-occurrence edit targets originalStart even when Google instance moved and never inserts a standalone event', async () => {
  const master = await baseline(event({ recurrence: 'monthly', time: '09:30' }));
  const occurrenceId = E + '@2026-12-10', sourceKey = 'exception:' + E + ':' + occurrenceId;
  const remote = { id: 'google-instance-1', etag: '"instance-before"', recurringEventId: master.googleEventId, originalStartTime: { dateTime: '2026-12-10T00:30:00Z' }, summary: master.remote.summary, start: { dateTime: '2026-12-15T00:30:00Z', timeZone: 'Asia/Seoul' }, end: { dateTime: '2026-12-15T01:30:00Z', timeZone: 'Asia/Seoul' } };
  const state = await fixture({ sources: [{ sourceKey, kind: 'exception', id: E, revision: 2, deleted: false, occurrenceId, event: event({ title: '개별 일정 수정', eventDate: '2026-12-18', endDate: '2026-12-18', time: '10:00', recurrence: 'none' }), extended: { originalStart: '2026-12-10' }, parentMapping: master }], mappings: [[master.sourceKey, master]], fetch: call => {
    if (call.url.pathname.endsWith('/instances')) { assert.equal(call.url.searchParams.get('originalStart'), '2026-12-10T00:30:00.000Z'); assert(!call.url.searchParams.has('timeMin')); return json({ items: [remote] }); }
    if (call.init.method === 'PATCH') { assert(call.url.pathname.endsWith('/google-instance-1')); assert.equal(call.init.headers['If-Match'], remote.etag); assert(!Object.hasOwn(call.body, 'recurrence')); return json({ ...remote, ...call.body, etag: '"instance-after"' }); }
  } });
  assert.equal((await state.run()).completed, 1); assert.equal(state.http.filter(call => call.init.method === 'POST').length, 0); const stored = state.mappings.get(sourceKey); assert.equal(stored.kind, 'exception'); assert.equal(stored.eventId, E); assert.equal(stored.googleEventId, remote.id); assert.equal(stored.status, 'synced'); assert(state.calls.some(call => call.action === 'invalidate_ranges'));
});
test('cancelled Google occurrence is acknowledged as an existing instance, not a deleted master', async () => {
  const master = await baseline(), sourceKey = 'exception:' + E + ':google:child-cancelled';
  const remote = { id: 'child-cancelled', status: 'cancelled', recurringEventId: master.googleEventId, originalStartTime: { date: '2026-12-10' } };
  const state = await fixture({ sources: [{ sourceKey, kind: 'exception', id: E, revision: 2, deleted: true, occurrenceId: 'google:child-cancelled', googleEventId: remote.id, parentMapping: master }], mappings: [[master.sourceKey, master]], fetch: call => call.url.pathname.endsWith('/child-cancelled') ? json(remote) : undefined });
  assert.equal((await state.run()).completed, 1); assert.equal(state.mappings.get(sourceKey).status, 'deleted'); assert.equal(state.mappings.get(master.sourceKey).status, 'synced'); assert.equal(state.http.filter(call => ['PATCH', 'DELETE', 'POST'].includes(call.init.method)).length, 0);
});
test('arbitrary Google recurrence materialization persists partial page and marks range complete only after final page', async () => {
  const range = { eventId: E, googleMasterId: 'google-master', rangeStart: '2026-12-01', rangeEnd: '2026-12-31', loadToken: L, masterEtag: '"master"', pageToken: null }; let pending = true;
  const cached = [];
  const state = await fixture({ connection: { mode: 'from_google' }, rpc: (action, payload) => {
    if (action === 'range_requests') return { ranges: pending ? [{ ...range }] : [] };
    if (action === 'cache_instances') { cached.push(payload); range.pageToken = payload.nextPageToken; if (payload.complete) pending = false; return { stored: payload.items.length, covered: payload.complete }; }
  }, fetch: call => {
    if (call.url.pathname.endsWith('/instances')) {
      assert.equal(call.url.searchParams.get('timeMin'), '2026-12-01T00:00:00+09:00'); assert.equal(call.url.searchParams.get('timeMax'), '2027-01-01T00:00:00+09:00');
      return json({ items: [{ id: call.url.searchParams.get('pageToken') ? 'instance-2' : 'instance-1', etag: '"instance"', recurringEventId: range.googleMasterId, originalStartTime: { date: '2026-12-10' }, summary: '반복 일정', start: { date: '2026-12-10' }, end: { date: '2026-12-11' } }], ...(call.url.searchParams.get('pageToken') ? {} : { nextPageToken: 'instances-page-2' }) });
    }
  } });
  assert.equal((await state.run()).deferred, 1); assert.equal(cached[0].complete, false); assert.equal(cached[0].nextPageToken, 'instances-page-2'); assert.equal(cached[0].loadToken, L);
  assert.equal((await state.run()).completed, 1); assert.equal(cached[1].complete, true); assert.equal(cached[1].nextPageToken, null); assert.equal(state.http.filter(call => call.url.pathname.endsWith('/instances'))[1].url.searchParams.get('pageToken'), 'instances-page-2');
});
test('rate limits schedule a bounded retry without waiting or advancing a feed cursor', async () => {
  const state = await fixture({ fetch: call => call.url.pathname.endsWith('/events') ? new Response(JSON.stringify({ error: { errors: [{ reason: 'rateLimitExceeded' }], message: 'PRIVATE PROVIDER DETAIL' } }), { status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': '120' } }) : undefined });
  const result = await state.run(); assert.equal(result.failed, 1); assert.equal(state.cursor.length, 0); const retry = state.calls.find(call => call.action === 'retry_job'); assert.equal(retry.payload.errorCode, 'GOOGLE_RATE_LIMIT'); assert(retry.payload.retryAfterSeconds >= 120); assert(retry.payload.retryAfterSeconds <= 3600); assert.equal(retry.payload.terminal, false); assert(!JSON.stringify(result).includes('PRIVATE')); assert(!JSON.stringify(retry.payload).includes('PRIVATE'));
});
test('a stale credential CAS defers without using refreshed credentials against Google or marking success', async () => {
  const state = await fixture({ connection: { accessExpiresAt: new Date(NOW - 1).toISOString() }, rpc: action => { if (action === 'update_tokens') { const error = Error('stale OAuth credentials'); error.code = 'GCAL_CREDENTIAL_CHANGED'; throw error; } }, fetch: call => call.url.origin === 'https://oauth2.googleapis.com' ? json({ access_token: 'access-renewed', expires_in: 3600, token_type: 'Bearer' }) : undefined });
  assert.equal((await state.run()).deferred, 1); assert.equal(state.http.length, 1); assert(!state.calls.some(call => call.action === 'finish_job')); assert(state.calls.some(call => call.action === 'release_job'));
});
test('one-way S-NOTE export ignores unrelated Google events and never imports them', async () => {
  const remote = { id: 'unrelated-google', etag: '"remote"', summary: 'Google 개인 일정', start: { date: '2026-12-10' }, end: { date: '2026-12-11' } };
  const state = await fixture({ connection: { mode: 'to_google' }, fetch: call => call.url.pathname.endsWith('/events') ? json({ items: [remote], nextSyncToken: 'sync-direction' }) : undefined });
  assert.equal((await state.run()).completed, 1); assert.equal(state.imports.length, 0); assert.equal(state.writes.length, 0);
});
test('background processing never invents business dates or accesses another owner snapshot', async () => {
  const state = await fixture({ connection: { topics: ['car_purchase'] }, rpc: action => action === 'business_snapshot' ? { actor: { userId: U, companyId: C, role: 'dealer' }, ownerId: U, companyId: C, cars: [{ id: E, ownerId: L, companyId: C, model: '타인의 자동차', purchaseAt: '2026-12-10' }, { id: L, ownerId: U, companyId: C, model: '날짜 없는 자동차' }], customers: [] } : undefined });
  assert.equal((await state.run()).completed, 1); assert.equal(state.writes.length, 0); assert.equal(state.http.filter(call => call.init.method !== 'GET').length, 0); assert(!state.calls.some(call => /save_car|update_car|finance|account|customer_write/.test(call.action)));
});
test('a Google edit of a managed business appointment only calls the calendar overlay import boundary', async () => {
  const previous = await baseline(); previous.sourceKey = 'car_purchase:' + E; previous.kind = 'business'; previous.eventId = null; previous.localEvent = null;
  const remote = { ...previous.remote, summary: 'Google에서 고친 매입 일정', etag: '"business-edit"' };
  const state = await fixture({ connection: { topics: ['car_purchase'] }, mappings: [[previous.sourceKey, previous]], fetch: call => call.url.pathname.endsWith('/events') ? json({ items: [remote], nextSyncToken: 'sync-business' }) : undefined });
  assert.equal((await state.run()).completed, 1); assert.equal(state.imports.length, 1); assert.equal(state.imports[0].googleEventId, previous.googleEventId); assert.equal(state.writes.length, 0); assert(!state.calls.some(call => /save_car|update_car|finance|customer_write/.test(call.action)));
});
test('an expired batch deadline releases the lease with no Google request or false successful sync', async () => {
  const state = await fixture(); const result = await state.engine.runGoogleCalendarWorker({ repo: state.repo, config: state.config, fetchImpl: state.fetchImpl, now: () => NOW, deadline: NOW });
  assert.equal(result.deferred, 1); assert.equal(result.completed, 0); assert.equal(state.http.length, 0); assert(state.calls.some(call => call.action === 'release_job')); assert(!state.calls.some(call => call.action === 'finish_job'));
});
test('a failed final lease fence is deferred and is never reported as a completed sync', async () => {
  const state = await fixture({ rpc: action => { if (action === 'finish_job') { const error = Error('account changed during sync'); error.code = 'GCAL_LEASE_CHANGED'; throw error; } } });
  const result = await state.run(); assert.equal(result.completed, 0); assert.equal(result.deferred, 1);
});
test('a source restored after our own acknowledged deletion reuses a stable restoration chain', async () => {
  const previous = await baseline(); previous.status = 'deleted'; previous.localHash = previous.googleHash = previous.syncedHash = null; previous.localRevision = 2;
  let inserted;
  const state = await fixture({ sources: [{ sourceKey: previous.sourceKey, kind: 'personal', id: E, revision: 3, event: event({ revision: 3 }) }], mappings: [[previous.sourceKey, previous]], fetch: call => {
    if (call.init.method === 'GET' && !call.url.pathname.endsWith('/events')) return json({ error: {} }, 404);
    if (call.init.method === 'POST') { inserted = { ...call.body, etag: '"restored-source"' }; return json(inserted); }
  } });
  assert.equal((await state.run()).completed, 1); assert.equal(state.writes.at(-1).status, 'synced'); assert.equal(state.writes.at(-1).googleEventId, inserted.id); assert.notEqual(inserted.id, previous.googleEventId); assert.equal(state.imports.length, 0);
});
test('choosing Google applies the remote shared fields even after the incremental feed cursor already advanced', async () => {
  const local = event({ title: '로컬 수정 제목', notes: '비공개 메모 유지', revision: 2 }), previous = await baseline(local);
  const remote = { ...previous.remote, summary: '선택한 Google 제목', etag: '"remote-choice"' };
  previous.localRevision = previous.currentLocalRevision = 2; previous.localHash = await (await modules)[2].eventSemanticHash((await modules)[2].scheduleToGoogleEvent(local)); previous.status = 'pending'; previous.resolution = 'google'; previous.remoteSnapshot = (await modules)[2].canonicalEventFields(remote, full);
  const state = await fixture({ connection: { mode: 'from_google' }, mappings: [[previous.sourceKey, previous]], fetch: call => call.url.pathname.endsWith('/google-event-1') ? json(remote) : undefined });
  assert.equal((await state.run()).completed, 1); assert.equal(state.imports.length, 1); assert.deepEqual(state.imports[0].patchFields, ['title']); assert.equal(state.imports[0].canonical.event.title, remote.summary); assert.equal(state.imports[0].canonical.event.notes, local.notes); assert.equal(state.imports[0].expectedLocalRevision, 2); assert.equal(state.http.filter(call => ['PATCH', 'DELETE', 'POST'].includes(call.init.method)).length, 0);
});
test('a local edit made after choosing Google becomes a new conflict instead of being overwritten', async () => {
  const previous = await baseline(event({ title: '선택 당시 로컬 제목', revision: 2 })); previous.localRevision = 2; previous.currentLocalRevision = 3; previous.localEvent = event({ title: '선택 후 새로운 로컬 제목', revision: 3 }); previous.status = 'pending'; previous.resolution = 'google';
  const remote = { ...previous.remote, summary: 'Google 제목', etag: '"choice"' };
  const state = await fixture({ connection: { mode: 'from_google' }, mappings: [[previous.sourceKey, previous]], fetch: call => call.url.pathname.endsWith('/google-event-1') ? json(remote) : undefined });
  assert.equal((await state.run()).completed, 1); assert.equal(state.imports.length, 0); assert.equal(state.writes.at(-1).status, 'conflict'); assert.equal(state.writes.at(-1).resolution, null);
});
test('choosing Google for an individual occurrence drops the pending local override and refreshes authoritative instances', async () => {
  const previous = await baseline(); previous.kind = 'exception'; previous.sourceKey = 'exception:' + E + ':google:google-child'; previous.googleEventId = 'google-child'; previous.status = 'pending'; previous.resolution = 'google'; previous.localRevision = 2;
  const remote = { ...previous.remote, id: 'google-child', recurringEventId: 'google-master', originalStartTime: { date: '2026-12-10' }, etag: '"selected-child"' };
  const state = await fixture({ connection: { mode: 'from_google' }, mappings: [[previous.sourceKey, previous]], fetch: call => call.url.pathname.endsWith('/google-child') ? json(remote) : undefined });
  assert.equal((await state.run()).completed, 1); assert.equal(state.imports.length, 0); assert.equal(state.writes.at(-1).status, 'synced'); assert.equal(state.writes.at(-1).localRevision, 2); assert.equal(state.writes.at(-1).resolution, null); assert(state.calls.some(call => call.action === 'invalidate_ranges' && call.payload.googleMasterId === remote.recurringEventId)); assert.equal(state.http.filter(call => ['PATCH', 'DELETE', 'POST'].includes(call.init.method)).length, 0);
});
test('an explicit local conflict choice resolves one event in Google-only mode without exporting other local edits', async () => {
  const previous = await baseline(), local = event({ title: '선택한 로컬 제목', revision: 2 }); previous.localRevision = 2; previous.status = 'pending'; previous.resolution = 'local';
  const state = await fixture({ connection: { mode: 'from_google' }, sources: [{ sourceKey: previous.sourceKey, kind: 'personal', id: E, revision: 2, event: local }, { sourceKey: 'personal:' + L, kind: 'personal', id: L, revision: 1, event: event({ id: L }) }], mappings: [[previous.sourceKey, previous]], fetch: call => {
    if (call.init.method === 'GET' && call.url.pathname.endsWith('/google-event-1')) return json(previous.remote);
    if (call.init.method === 'PATCH') { assert.equal(call.body.summary, local.title); return json({ ...previous.remote, ...call.body, etag: '"local-chosen"' }); }
  } });
  assert.equal((await state.run()).completed, 1); assert.equal(state.http.filter(call => call.init.method === 'PATCH').length, 1); assert.equal(state.http.filter(call => call.init.method === 'POST').length, 0); assert.equal(state.mappings.has('personal:' + L), false); assert.equal(state.writes.at(-1).resolution, null);
});
test('a new Google edit after an explicit local choice invalidates that decision and asks for a new conflict choice', async () => {
  const previous = await baseline(); previous.status = 'pending'; previous.resolution = 'local';
  const remote = { ...previous.remote, summary: '선택 이후 Google의 새 제목', etag: '"later-edit"' };
  const state = await fixture({ connection: { mode: 'from_google' }, mappings: [[previous.sourceKey, previous]], fetch: call => call.url.pathname.endsWith('/events') ? json({ items: [remote], nextSyncToken: 'sync-later' }) : undefined });
  assert.equal((await state.run()).completed, 1); assert.equal(state.writes.at(-1).status, 'conflict'); assert.equal(state.writes.at(-1).resolution, null); assert.equal(state.imports.length, 0); assert.equal(state.http.filter(call => ['PATCH', 'POST', 'DELETE'].includes(call.init.method)).length, 0);
});
test('realistic Google timed-event defaults do not cause an inferred-hour write rejection or an echo loop', async () => {
  let remote, echoed = false;
  const state = await fixture({ sources: [{ sourceKey: 'personal:' + E, kind: 'personal', id: E, revision: 1, event: event({ time: '09:00' }) }], fetch: call => {
    if (call.url.pathname.endsWith('/events') && call.init.method === 'GET') return json({ items: echoed ? [remote] : [], nextSyncToken: echoed ? 'sync-echo' : 'sync-insert' });
    if (call.init.method === 'POST') { assert(!Object.hasOwn(call.body, 'endTimeUnspecified')); assert.deepEqual(call.body.reminders, { useDefault: false, overrides: [] }); remote = { ...call.body, etag: '"google-defaults"', status: 'confirmed', endTimeUnspecified: false, reminders: { useDefault: false } }; return json(remote); }
  } });
  assert.equal((await state.run()).completed, 1); assert.equal(state.writes.at(-1).status, 'synced'); assert.equal(remote.extendedProperties.private.snoteEndInferred, '1'); echoed = true; assert.equal((await state.run()).completed, 1); assert.equal(state.imports.length, 0); assert.equal(state.http.filter(call => call.init.method === 'POST').length, 1);
});

async function initialBusinessConflict() {
  const [, google, model] = await modules;
  const snapshot = { actor: { userId: U, companyId: C, role: 'dealer' }, companyId: C, ownerId: U, cars: [{ id: E, ownerId: U, companyId: C, model: 'Synthetic model', purchaseAt: '2026-12-10' }], customers: [] };
  const source = model.projectBusinessEvents(snapshot, { ...snapshot.actor, topics: ['car_purchase'] })[0];
  const legacy = model.scheduleToGoogleEvent(source.event, { appOrigin: 'https://s-note.kr' }); delete legacy.reminders;
  const legacyHash = await model.eventSemanticHash(legacy);
  const id = await google.deterministicEventId(I, K, source.sourceKey);
  const remote = { ...legacy, id, etag: '"business-receipt"', status: 'confirmed', reminders: { useDefault: false }, extendedProperties: { private: { snoteEndInferred: '0', snoteConnection: await google.sha256(I), snoteCalendarKey: await google.sha256(K), snoteSource: await google.sha256(source.sourceKey), snoteHash: legacyHash } } };
  const previous = { id: L, sourceKey: source.sourceKey, kind: 'business', version: 2, googleEventId: id, localRevision: 0, localHash: legacyHash, googleHash: await model.eventSemanticHash(remote, full), syncedHash: null, status: 'conflict', etag: remote.etag, remoteSnapshot: model.canonicalEventFields(remote, full), calendarOverride: null, resolution: null };
  return { snapshot, source, remote, previous };
}

test('fresh business dates explicitly disable reminders and acknowledge the Google false-default response without conflict or duplicate', async () => {
  const setup = await initialBusinessConflict(); let remote, echo = false;
  const state = await fixture({ connection: { topics: ['car_purchase'] }, rpc: action => action === 'business_snapshot' ? setup.snapshot : undefined, fetch: call => {
    if (call.url.pathname.endsWith('/events') && call.init.method === 'GET') return json({ items: echo ? [remote] : [], nextSyncToken: 'business-echo' });
    if (call.init.method === 'POST') { assert.deepEqual(call.body.reminders, { useDefault: false, overrides: [] }); remote = { ...call.body, etag: '"created"', status: 'confirmed', reminders: { useDefault: false } }; return json(remote); }
  } });
  assert.equal((await state.run()).completed, 1); assert.equal(state.writes.at(-1).status, 'synced');
  echo = true; assert.equal((await state.run()).completed, 1); assert.equal(state.imports.length, 0); assert.equal(state.http.filter(call => call.init.method === 'POST').length, 1);
});

test('an exact initial business reminder conflict recovers through fresh managed-event read and a source re-read with mapping ACK only', async () => {
  const setup = await initialBusinessConflict(); let snapshots = 0;
  const state = await fixture({ connection: { topics: ['car_purchase'], includeNotes: true }, mappings: [[setup.source.sourceKey, setup.previous]], rpc: action => {
    if (action === 'business_snapshot') { snapshots++; return setup.snapshot; }
  }, fetch: call => !call.url.pathname.endsWith('/events') ? json(setup.remote) : undefined });
  const result = await state.run(); assert.equal(result.completed, 1); assert.equal(result.sent, 0); assert.equal(snapshots, 2);
  const m = state.mappings.get(setup.source.sourceKey); assert.equal(m.status, 'synced'); assert.equal(m.version, 3); assert.equal(m.googleHash, m.syncedHash); assert.notEqual(m.localHash, setup.previous.localHash);
  assert.equal(state.http.filter(call => call.init.method !== 'GET').length, 0); assert.equal(state.imports.length, 0);
  const gets = state.http.length; await state.run(); assert.equal(state.http.length, gets + 1, 'A recovered row needs only the ordinary incremental list on replay');
});

const rejectedBusinessReceipts = [
  ['a changed local business projection', setup => { setup.snapshot.cars[0].purchaseAt = '2026-12-11'; }],
  ['a source changed during the provider read', (setup, hooks) => { hooks.onGet = () => { setup.snapshot.cars[0].model = 'Changed model'; }; }],
  ['a source removed during the provider read', (setup, hooks) => { hooks.onGet = () => { setup.snapshot.cars = []; }; }],
  ['a changed remote title', setup => { setup.remote.summary = 'Changed remotely'; }],
  ['a changed remote date', setup => { setup.remote.start.date = '2026-12-09'; }],
  ['a remote description added after the receipt', setup => { setup.remote.description = 'Keep this annotation'; }],
  ['a remote location added after the receipt', setup => { setup.remote.location = 'Keep this location'; }],
  ['a changed remote reminder', setup => { setup.remote.reminders = { useDefault: true }; }],
  ['a custom remote reminder', setup => { setup.remote.reminders = { useDefault: false, overrides: [{ method: 'popup', minutes: 15 }] }; }],
  ['a changed remote color', setup => { setup.remote.colorId = '5'; }],
  ['a cancelled remote event', setup => { setup.remote.status = 'cancelled'; }],
  ['a missing remote event', (setup, hooks) => { hooks.status = 404; }],
  ['a recurring child instead of the original event', setup => { setup.remote.recurringEventId = 'another-master'; }],
  ['a wrong remote event ID', setup => { setup.remote.id = 'different-id'; }],
  ['a wrong mapped event ID', setup => { setup.previous.googleEventId = 'different-id'; }],
  ['another connection marker', setup => { setup.remote.extendedProperties.private.snoteConnection = '0'.repeat(64); }],
  ['another calendar marker', setup => { setup.remote.extendedProperties.private.snoteCalendarKey = '0'.repeat(64); }],
  ['another source marker', setup => { setup.remote.extendedProperties.private.snoteSource = '0'.repeat(64); }],
  ['a missing legacy hash marker', setup => { delete setup.remote.extendedProperties.private.snoteHash; }],
  ['an existing calendar override', setup => { setup.previous.calendarOverride = { deleted: false }; }],
  ['an anomalous native schedule reference', setup => { setup.previous.eventId = E; }],
  ['a later conflict version', setup => { setup.previous.version = 3; }],
  ['a prior successful baseline', setup => { setup.previous.syncedHash = '0'.repeat(64); }],
  ['an inconsistent legacy local hash', setup => { setup.previous.localHash = '0'.repeat(64); }],
  ['an inconsistent stored remote hash', setup => { setup.previous.googleHash = '0'.repeat(64); }],
  ['an incomplete stored snapshot', setup => { setup.previous.remoteSnapshot = {}; }],
  ['a different local revision', setup => { setup.previous.localRevision = 1; }],
];
for (const [label, change] of rejectedBusinessReceipts) test('initial business recovery preserves conflict for ' + label, async () => {
  const setup = await initialBusinessConflict(), hooks = {}; await change(setup, hooks);
  const state = await fixture({ connection: { topics: ['car_purchase'] }, mappings: [[setup.source.sourceKey, setup.previous]], rpc: action => action === 'business_snapshot' ? setup.snapshot : undefined, fetch: call => {
    if (!call.url.pathname.endsWith('/events')) { hooks.onGet?.(); return json(setup.remote, hooks.status || 200); }
  } });
  await state.run(); assert.equal(state.writes.length, 0); assert.equal(state.mappings.get(setup.source.sourceKey).status, 'conflict'); assert.equal(state.imports.length, 0); assert(state.http.every(call => call.init.method === 'GET'));
});

test('a mapping version changed during recovery defers without clearing conflict or writing Google', async () => {
  const setup = await initialBusinessConflict();
  const state = await fixture({ connection: { topics: ['car_purchase'] }, mappings: [[setup.source.sourceKey, setup.previous]], rpc: (action, payload, state) => {
    if (action === 'business_snapshot') return setup.snapshot;
    if (action === 'upsert_mapping') { state.mappings.set(setup.source.sourceKey, { ...setup.previous, version: 3 }); }
  }, fetch: call => !call.url.pathname.endsWith('/events') ? json(setup.remote) : undefined });
  assert.equal((await state.run()).deferred, 1); assert.equal(state.writes.length, 0); assert.equal(state.mappings.get(setup.source.sourceKey).status, 'conflict'); assert(state.http.every(call => call.init.method === 'GET'));
});
