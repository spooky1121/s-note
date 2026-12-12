/** Bounded, lease-fenced calendar synchronization. No browser or business writes. */
import { GoogleCalendarClient, GoogleCalendarError, decryptJSON, encryptJSON, credentialAAD, refreshAccessToken, deterministicEventId, randomToken, sha256, retryDelay } from './google-calendar-google.mjs';
import { scheduleToGoogleEvent, mergeScheduleDetails, googleEventToCanonical, eventSemanticHash, canonicalEventFields, mergeGoogleEventChanges, projectBusinessEvents, addCalendarDays, zonedDateTimeToISO, canonicalDateTime } from './google-calendar-model.mjs';

const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const FULL_FIELDS = Object.freeze({ includeNotes: true, includeLocation: true });
const terminalCodes = new Set(['GOOGLE_RECONNECT_REQUIRED', 'GOOGLE_PERMISSION_REQUIRED', 'GOOGLE_SETUP_REQUIRED', 'GOOGLE_CREDENTIAL_ERROR', 'GOOGLE_CALENDAR_CREATION_UNCERTAIN', 'GOOGLE_CALENDAR_NOT_FOUND']);
const fail = (code, details) => { throw new GoogleCalendarError(code, details); };
function validRemote(event, { deleted = false } = {}) {
  if (!plain(event) || typeof event.id !== 'string' || !event.id || event.id.length > 1024 || /[\u0000-\u001f]/.test(event.id) || (event.status !== 'cancelled' && (typeof event.etag !== 'string' || !event.etag || event.etag.length > 1024))) fail('GOOGLE_INVALID_RESPONSE', { retryable: true });
  return event;
}
function safeCode(error) { const code = error?.code; return typeof code === 'string' && /^[A-Z0-9_]{1,80}$/.test(code) ? code : 'GOOGLE_SYNC_UNAVAILABLE'; }
function privacy(connection, kind = 'personal') { return { includeNotes: ['personal', 'exception'].includes(kind) && connection.includeNotes === true, includeLocation: ['personal', 'exception'].includes(kind) && connection.includeLocation === true }; }
async function isManaged(event, context, sourceKey) { const p = event?.extendedProperties?.private; return p?.snoteConnection === context.markers.connection && p?.snoteCalendarKey === context.markers.calendar && /^[a-f0-9]{64}$/.test(p?.snoteSource || '') && (!sourceKey || p.snoteSource === await sha256(sourceKey)); }
function canImport(connection) { return connection.mode !== 'to_google' && connection.topics?.includes('personal'); }
function canExport(connection) { return connection.mode !== 'from_google'; }
function bounded(context, reserve = 650) { if (context.deadline - context.now() < reserve || context.client?.calls >= 11) fail('GOOGLE_BUDGET_EXHAUSTED', { retryable: true }); }
function connectionRPC(context, action, payload = {}) { return context.repo.rpc(action, { connectionId: context.connection.id, generation: context.connection.generation, leaseToken: context.job.leaseToken, ...payload }); }
async function mapping(context, query) { return (await connectionRPC(context, 'get_mapping', query))?.mapping || null; }
async function saveMapping(context, previous, fields) {
  const base = previous ? { sourceKey: previous.sourceKey, kind: previous.kind, eventId: previous.eventId, googleEventId: previous.googleEventId, etag: previous.etag, googleUpdated: previous.googleUpdated, localRevision: previous.localRevision, localHash: previous.localHash, googleHash: previous.googleHash, syncedHash: previous.syncedHash, status: previous.status, remoteSnapshot: previous.remoteSnapshot, calendarOverride: previous.calendarOverride } : {};
  const result = await connectionRPC(context, 'upsert_mapping', { ...base, ...fields, expectedVersion: previous?.version || 0 });
  if (!plain(result?.mapping)) fail('GCAL_MAPPING_CHANGED', { retryable: true });
  return result.mapping;
}
async function canonical(context, event) { return googleEventToCanonical(event, { timeZone: 'Asia/Seoul', ...FULL_FIELDS }); }
function remoteSnapshot(event) { return event?.status === 'cancelled' ? { deleted: true } : canonicalEventFields(event, FULL_FIELDS); }
async function conflict(context, previous, remote, localHash = previous?.localHash) {
  const snapshot = remote?.status === 'cancelled' ? { deleted: true } : await canonical(context, remote);
  return saveMapping(context, previous, { status: 'conflict', localHash, googleHash: snapshot.hash || null, etag: remote?.etag || previous?.etag || null, googleUpdated: remote?.updated || null, remoteSnapshot: remoteSnapshot(remote) });
}
async function credentials(context) {
  const { connection, config } = context;
  let tokens = await decryptJSON(connection.tokensCipher, config.encryptionKey, credentialAAD(connection));
  if (typeof tokens?.accessToken !== 'string' || !tokens.accessToken || typeof tokens?.refreshToken !== 'string' || !tokens.refreshToken) fail('GOOGLE_RECONNECT_REQUIRED');
  const expires = Date.parse(connection.accessExpiresAt || '');
  if (!Number.isFinite(expires) || expires <= context.now() + 60000) {
    bounded(context);
    const renewed = await refreshAccessToken({ clientId: config.clientId, clientSecret: config.clientSecret, refreshToken: tokens.refreshToken, fetchImpl: context.fetchImpl, now: context.now, deadline: context.deadline });
    if (renewed.scope?.length && !renewed.scope.includes('https://www.googleapis.com/auth/calendar.app.created')) fail('GOOGLE_PERMISSION_REQUIRED');
    tokens = { accessToken: renewed.accessToken, refreshToken: renewed.refreshToken || tokens.refreshToken };
    const response = await connectionRPC(context, 'update_tokens', { expectedCredentialVersion: connection.credentialVersion, tokensCipher: await encryptJSON(tokens, config.encryptionKey, credentialAAD(connection)), accessExpiresAt: new Date(context.now() + renewed.expiresIn * 1000).toISOString() });
    if (!Number.isSafeInteger(response?.credentialVersion)) fail('GCAL_CREDENTIAL_CHANGED', { retryable: true });
    connection.credentialVersion = response.credentialVersion;
  }
  context.client = new GoogleCalendarClient({ accessToken: tokens.accessToken, fetchImpl: context.fetchImpl, deadline: context.deadline, now: context.now });
}
async function ensureCalendar(context) {
  if (context.connection.calendarId) return;
  bounded(context);
  const intent = await connectionRPC(context, 'calendar_prepare');
  if (intent?.calendarId) { context.connection.calendarId = intent.calendarId; return; }
  if (intent?.uncertain || intent?.allowed !== true || !UUID.test(intent.attemptToken || '')) fail('GOOGLE_CALENDAR_CREATION_UNCERTAIN');
  let created;
  try {
    created = await context.client.createCalendar();
    if (!plain(created) || typeof created.id !== 'string' || !created.id || created.id.length > 1024) fail('GOOGLE_INVALID_RESPONSE', { retryable: true });
    // A successful provider response followed by a failed DB commit is also
    // uncertain. Never issue a second calendars.insert for that attempt.
    await connectionRPC(context, 'calendar_commit', { attemptToken: intent.attemptToken, calendarId: created.id, calendarName: 'S-NOTE 업무 일정' });
    context.connection.calendarId = created.id;
  } catch (error) {
    const uncertain = Boolean(created) || !error?.status || error.status >= 500 || ['GOOGLE_TIMEOUT', 'GOOGLE_INVALID_RESPONSE', 'GOOGLE_UNAVAILABLE'].includes(error?.code);
    try { await connectionRPC(context, 'calendar_failed', { attemptToken: intent.attemptToken, uncertain, errorCode: safeCode(error), ...(created?.id ? { calendarId: created.id } : {}) }); } catch { /* A durable pending intent still prevents another create. */ }
    if (uncertain) fail('GOOGLE_CALENDAR_CREATION_UNCERTAIN');
    throw error;
  }
}
async function receiveEvent(context, raw) {
  const event = validRemote(raw, { deleted: raw?.status === 'cancelled' });
  if (event.recurringEventId) {
    // Instances are not new master schedules. Bounded Google expansion remains
    // authoritative for arbitrary rules, moved occurrences and cancellations.
    await connectionRPC(context, 'invalidate_ranges', { googleMasterId: event.recurringEventId });
    return;
  }
  const previous = await mapping(context, { googleEventId: event.id });
  // A lost insert acknowledgement is recovered by the outbound stable ID path,
  // rather than importing our own event as a duplicate local schedule.
  if (!previous && await isManaged(event, context)) return;
  if (!previous) {
    if (!canImport(context.connection) || event.status === 'cancelled') return;
    const imported = await canonical(context, event);
    const localHash = await eventSemanticHash(scheduleToGoogleEvent(mergeScheduleDetails(imported.event, imported.extended), privacy(context.connection)), privacy(context.connection));
    await connectionRPC(context, 'import_event', { googleEventId: event.id, etag: event.etag, googleUpdated: event.updated || null, canonical: imported, localHash, remoteSnapshot: remoteSnapshot(event), deleted: false, expectedMappingVersion: 0 });
    return;
  }
  if (previous.status === 'conflict' && !previous.resolution) return;
  const deleted = event.status === 'cancelled';
  if (deleted && previous.status === 'deleted') return;
  const hash = deleted ? null : await eventSemanticHash(event, FULL_FIELDS);
  if (!deleted && hash === previous.syncedHash && previous.resolution !== 'google') {
    if (previous.etag !== event.etag || previous.googleHash !== hash) await saveMapping(context, previous, { etag: event.etag, googleUpdated: event.updated || null, googleHash: hash, remoteSnapshot: remoteSnapshot(event) });
    return;
  }
  if (context.connection.mode === 'to_google' && previous.resolution !== 'google' || previous.resolution === 'local') {
    if (previous.resolution === 'local' && hash !== previous.googleHash) { await conflict(context, previous, event); return; }
    await saveMapping(context, previous, { etag: event.etag || previous.etag, googleUpdated: event.updated || null, googleHash: hash, status: 'pending', remoteSnapshot: remoteSnapshot(event) });
    return;
  }
  if (previous.kind === 'personal' && !canImport(context.connection) && previous.resolution !== 'google') return;
  let imported = deleted ? { event: null, extended: { version: 1, source: 'google' }, hash: null, deleted: true } : await canonical(context, event);
  let patchFields, extendedPatchFields, expectedLocalRevision = previous.localRevision, localHash = previous.localHash;
  if (!deleted && previous.kind === 'personal' && previous.localEvent) {
    const current = mergeScheduleDetails(previous.localEvent, previous.extended);
    let baseline = previous.remoteSnapshot;
    if (previous.resolution === 'google') {
      if (previous.currentLocalRevision !== undefined && previous.currentLocalRevision !== previous.localRevision) { await conflict(context, previous, event); return; }
      baseline = canonicalEventFields(scheduleToGoogleEvent(current, privacy(context.connection)), FULL_FIELDS);
      // Choosing Google's shared fields still does not erase notes/location
      // which were never shared and have not actually changed in Google.
      if (!context.connection.includeNotes) baseline.description = previous.remoteSnapshot?.description || '';
      if (!context.connection.includeLocation) baseline.location = previous.remoteSnapshot?.location || '';
    }
    const merged = await mergeGoogleEventChanges({ event: previous.localEvent, extended: previous.extended }, baseline, event, privacy(context.connection));
    imported = merged.canonical; patchFields = merged.patchFields; extendedPatchFields = merged.extendedPatchFields;
    const currentHash = await eventSemanticHash(scheduleToGoogleEvent(current, privacy(context.connection)), privacy(context.connection));
    if (previous.currentLocalRevision !== undefined && previous.currentLocalRevision !== previous.localRevision) {
      // Private local notes can change while a remote date changes. Merge only
      // disjoint edits; overlapping note/location edits remain explicit conflicts.
      const privateOverlap = !context.connection.includeNotes && merged.changedFields.includes('description') || !context.connection.includeLocation && merged.changedFields.includes('location');
      if (currentHash !== previous.localHash || privateOverlap) { await conflict(context, previous, event, currentHash); return; }
      expectedLocalRevision = previous.currentLocalRevision;
    }
    localHash = await eventSemanticHash(scheduleToGoogleEvent(mergeScheduleDetails(imported.event, imported.extended), privacy(context.connection)), privacy(context.connection));
  }
  await connectionRPC(context, 'import_event', { googleEventId: event.id, etag: event.etag || previous.etag, googleUpdated: event.updated || null, canonical: imported, deleted, expectedMappingVersion: previous.version, expectedLocalRevision, localHash, remoteSnapshot: remoteSnapshot(event), ...(patchFields ? { patchFields, extendedPatchFields } : {}) });
}
async function pull(context) {
  const connection = context.connection;
  let syncToken = connection.syncToken || null, pageToken = connection.pageToken || null, reset = false, snapshotId = null;
  const beginFullSync = async (restart = false) => {
    const snapshot = await connectionRPC(context, 'begin_full_sync', { restart });
    if (!UUID.test(snapshot?.snapshotId || '') || snapshot.pageToken != null && (typeof snapshot.pageToken !== 'string' || !snapshot.pageToken || snapshot.pageToken.length > 32768)) fail('GCAL_INVALID_CURSOR');
    snapshotId = snapshot.snapshotId; syncToken = null; pageToken = snapshot.pageToken || null;
  };
  if (!syncToken) await beginFullSync();
  while (true) {
    bounded(context);
    let page;
    try { page = await context.client.listEvents(connection.calendarId, { syncToken, pageToken }); }
    catch (error) {
      if (error?.code === 'GOOGLE_GONE' && !reset) {
        await beginFullSync(true);
        reset = true; continue;
      }
      if (error?.code === 'GOOGLE_NOT_FOUND') fail('GOOGLE_CALENDAR_NOT_FOUND');
      throw error;
    }
    if (!plain(page) || !Array.isArray(page.items) || page.items.length > 25 || page.nextPageToken !== undefined && (typeof page.nextPageToken !== 'string' || !page.nextPageToken || page.nextPageToken.length > 32768) || page.nextSyncToken !== undefined && (typeof page.nextSyncToken !== 'string' || !page.nextSyncToken || page.nextSyncToken.length > 32768) || !page.nextPageToken && !page.nextSyncToken) fail('GOOGLE_INVALID_RESPONSE', { retryable: true });
    for (const event of page.items) { bounded(context, 250); await receiveEvent(context, event); context.counts.received++; }
    // Record presence only after the whole page has applied. A crash or import
    // failure replays this page; no absence is inferred from a partial feed.
    const snapshot = snapshotId ? { snapshotId, expectedPageToken: pageToken, seenEventIds: page.items.map(event => event.id) } : {};
    if (page.nextPageToken) {
      if (page.nextPageToken === pageToken) fail('GOOGLE_INVALID_RESPONSE', { retryable: true });
      pageToken = page.nextPageToken;
      await connectionRPC(context, 'save_cursor', { syncToken, pageToken, fullResync: !syncToken, ...snapshot });
    } else {
      // The database reconciles missing Google mirrors and installs this token
      // in the same transaction, fenced by snapshot, calendar and work lease.
      await connectionRPC(context, 'save_cursor', { syncToken: page.nextSyncToken, pageToken: null, fullResync: false, ...snapshot });
      return;
    }
  }
}
async function outgoing(context, source, hash) {
  const kind = ['personal', 'exception'].includes(source.kind) ? source.kind : 'business';
  const body = scheduleToGoogleEvent(mergeScheduleDetails(source.event, source.extended), { ...privacy(context.connection, kind), appOrigin: context.config.publicOrigin });
  body.extendedProperties = { private: { ...(body.extendedProperties?.private || {}), snoteEndInferred: body.extendedProperties?.private?.snoteEndInferred || '0', snoteConnection: context.markers.connection, snoteCalendarKey: context.markers.calendar, snoteSource: await sha256(source.sourceKey), snoteHash: hash } };
  return body;
}
async function acknowledge(context, source, previous, remote, localHash, deleted = false) {
  if (!deleted) validRemote(remote);
  const remoteHash = deleted ? null : await eventSemanticHash(remote, FULL_FIELDS);
  return saveMapping(context, previous, { sourceKey: source.sourceKey, kind: ['personal', 'exception'].includes(source.kind) ? source.kind : 'business', eventId: ['personal', 'exception'].includes(source.kind) ? source.id : null, googleEventId: remote?.id || previous?.googleEventId, etag: remote?.etag || previous?.etag || null, googleUpdated: remote?.updated || null, localRevision: source.revision || 0, localHash, googleHash: remoteHash, syncedHash: remoteHash, status: deleted ? 'deleted' : 'synced', calendarOverride: null, remoteSnapshot: deleted ? { deleted: true } : remoteSnapshot(remote) });
}
function patchBody(body) { return { ...body, recurrence: body.recurrence || [], colorId: body.colorId || null, reminders: body.reminders || { useDefault: true } }; }
async function getRemote(context, id) {
  try { return validRemote(await context.client.getEvent(context.connection.calendarId, id), { deleted: true }); }
  catch (error) { if (['GOOGLE_NOT_FOUND', 'GOOGLE_GONE'].includes(error?.code)) return null; throw error; }
}
async function resolutionChanged(context, previous, source, remote, localHash) {
  if (previous?.resolution !== 'local') return false;
  const remoteHash = !remote || remote.status === 'cancelled' ? null : await eventSemanticHash(remote, FULL_FIELDS);
  const sourceChanged = ['personal', 'exception'].includes(source.kind) ? source.revision !== previous.localRevision : previous.localHash != null && previous.localHash !== localHash;
  if (sourceChanged || remoteHash !== previous.googleHash) { await conflict(context, previous, remote || { id: previous.googleEventId, status: 'cancelled' }, localHash); return true; }
  return false;
}
async function recoverInitialBusinessReminderEcho(context, source, previous) {
  // The first insert used to omit reminders while its hash assumed Google's
  // calendar default. Recover only that exact receipt, never a general conflict.
  if (previous.kind !== 'business' || !['car_purchase', 'car_contract', 'car_sale', 'customer_handover'].includes(source.kind) || source.deleted || previous.sourceKey !== source.sourceKey || previous.eventId != null || previous.version !== 2 || previous.syncedHash != null || previous.resolution || previous.calendarOverride != null || previous.localRevision !== 0 || previous.localRevision !== source.revision || !plain(previous.remoteSnapshot)) return;
  const body = await outgoing(context, source, ''), legacyBody = { ...body };
  if (body.reminders?.useDefault !== false || body.reminders.overrides?.length !== 0) return;
  delete legacyBody.reminders;
  const mask = privacy(context.connection, 'business');
  const legacyHash = await eventSemanticHash(legacyBody, mask);
  if (legacyHash !== previous.localHash) return;
  const expectedHash = await eventSemanticHash(body, FULL_FIELDS);
  let snapshotHash;
  try { snapshotHash = await eventSemanticHash(previous.remoteSnapshot, FULL_FIELDS); }
  catch { return; /* An incomplete receipt cannot authorize automatic recovery. */ }
  if (previous.googleHash !== snapshotHash || snapshotHash !== expectedHash) return;
  const id = await deterministicEventId(context.connection.id, context.connection.calendarKey, source.sourceKey);
  if (previous.googleEventId !== id) return;
  bounded(context);
  const remote = await getRemote(context, id);
  if (!remote || remote.id !== id || remote.status === 'cancelled' || remote.recurringEventId || !await isManaged(remote, context, source.sourceKey) || remote.extendedProperties?.private?.snoteHash !== legacyHash || await eventSemanticHash(remote, FULL_FIELDS) !== expectedHash) return;
  // Business revisions are not a source CAS: the projection currently uses 0.
  // Re-read after Google I/O so an intervening business edit retains conflict.
  bounded(context);
  const latest = await connectionRPC(context, 'business_snapshot');
  const current = projectBusinessEvents(latest, { ...latest.actor, topics: context.connection.topics }).find(item => item.sourceKey === source.sourceKey);
  if (!current || current.kind !== source.kind || current.revision !== source.revision) return;
  const currentBody = await outgoing(context, current, ''), currentLegacy = { ...currentBody };
  delete currentLegacy.reminders;
  if (await eventSemanticHash(currentLegacy, mask) !== legacyHash || await eventSemanticHash(currentBody, FULL_FIELDS) !== expectedHash) return;
  bounded(context);
  // This only acknowledges the existing event. The mapping version and lease
  // fence the commit; a later source edit remains in the durable queue version.
  await acknowledge(context, current, previous, remote, await eventSemanticHash(currentBody, mask));
}
async function sendSource(context, source, { cachedMapping = false } = {}) {
  bounded(context);
  if (!source || typeof source.sourceKey !== 'string' || !source.sourceKey || !Number.isSafeInteger(source.revision) || source.revision < 0) fail('GCAL_INVALID_SOURCE');
  // A prefetched business page can prove absence. Other source pages retain
  // their existing fresh lookup when they carry a null mapping.
  let previous = cachedMapping && Object.hasOwn(source, 'mapping') ? source.mapping : source.mapping || await mapping(context, { sourceKey: source.sourceKey });
  if (previous != null && !plain(previous)) fail('GCAL_INVALID_SOURCE');
  const revalidate = async () => {
    if (!cachedMapping) return;
    bounded(context);
    const fresh = await mapping(context, { sourceKey: source.sourceKey });
    if ((fresh?.id || null) !== (previous?.id || null) || (fresh?.version || 0) !== (previous?.version || 0)) fail('GCAL_MAPPING_CHANGED', { retryable: true });
    previous = fresh; cachedMapping = false;
  };
  if (previous?.status === 'conflict' && !previous.resolution) { await recoverInitialBusinessReminderEcho(context, source, previous); return; }
  if (previous?.calendarOverride && previous.resolution !== 'local') return;
  const id = previous?.googleEventId || await deterministicEventId(context.connection.id, context.connection.calendarKey, source.sourceKey);
  if (source.deleted) {
    if (previous?.status === 'deleted' && previous.localRevision === source.revision) return;
    await revalidate();
    let remote = await getRemote(context, id);
    if (await resolutionChanged(context, previous, source, remote, null)) return;
    if (!remote || remote.status === 'cancelled') { await acknowledge(context, source, previous, { id, etag: remote?.etag }, null, true); return; }
    if (!previous && !await isManaged(remote, context, source.sourceKey)) fail('GOOGLE_EVENT_ID_CONFLICT');
    if (!previous) previous = await saveMapping(context, null, { sourceKey: source.sourceKey, kind: source.kind === 'personal' ? 'personal' : 'business', eventId: source.kind === 'personal' ? source.id : null, googleEventId: id, etag: remote.etag, googleUpdated: remote.updated || null, localRevision: 0, localHash: null, googleHash: await eventSemanticHash(remote, FULL_FIELDS), syncedHash: await eventSemanticHash(remote, FULL_FIELDS), status: 'pending', remoteSnapshot: remoteSnapshot(remote) });
    const remoteHash = await eventSemanticHash(remote, FULL_FIELDS);
    if (previous?.syncedHash && remoteHash !== previous.syncedHash && previous.resolution !== 'local') { await conflict(context, previous, remote, null); return; }
    try { await context.client.deleteEvent(context.connection.calendarId, id, remote.etag); }
    catch (error) { if (error?.code === 'GOOGLE_ETAG_CONFLICT') { await conflict(context, previous, await getRemote(context, id), null); return; } if (!['GOOGLE_NOT_FOUND', 'GOOGLE_GONE'].includes(error?.code)) throw error; }
    await acknowledge(context, source, previous, remote, null, true); context.counts.sent++; return;
  }
  const body = await outgoing(context, source, ''), localHash = await eventSemanticHash(body, privacy(context.connection, source.kind));
  body.extendedProperties.private.snoteHash = localHash;
  if (previous?.status === 'synced' && previous.localHash === localHash && previous.localRevision === source.revision && previous.googleHash === previous.syncedHash) return;
  // A completion-only local revision needs an ACK, not a Google request.
  if (previous?.status === 'synced' && previous.localHash === localHash && previous.googleHash === previous.syncedHash) { await saveMapping(context, previous, { localRevision: source.revision }); return; }
  // Cached rows are sufficient for a no-op. Changed/new/removed business
  // sources retain a fresh lease and mapping-version check before provider I/O.
  await revalidate();
  let remote;
  if (!previous?.googleEventId) {
    try { remote = await context.client.insertEvent(context.connection.calendarId, { id, ...body }); }
    catch (error) {
      if (!['GOOGLE_ALREADY_EXISTS', 'GOOGLE_TIMEOUT', 'GOOGLE_UNAVAILABLE', 'GOOGLE_INVALID_RESPONSE'].includes(error?.code)) throw error;
      // Only recover the SAME deterministic ID. A retry never chooses a new ID.
      bounded(context);
      remote = await getRemote(context, id);
      if (!remote) throw error;
      if (!await isManaged(remote, context, source.sourceKey)) fail('GOOGLE_EVENT_ID_CONFLICT');
    }
    validRemote(remote);
    if (remote.id !== id || !await isManaged(remote, context, source.sourceKey)) fail('GOOGLE_EVENT_ID_CONFLICT');
    if (await eventSemanticHash(remote, privacy(context.connection, source.kind)) !== localHash) {
      if (!previous) previous = await saveMapping(context, null, { sourceKey: source.sourceKey, kind: source.kind === 'personal' ? 'personal' : 'business', eventId: source.kind === 'personal' ? source.id : null, googleEventId: id, etag: remote.etag, googleUpdated: remote.updated || null, localRevision: source.revision, localHash, googleHash: await eventSemanticHash(remote, FULL_FIELDS), syncedHash: null, status: 'pending', remoteSnapshot: remoteSnapshot(remote) });
      await conflict(context, previous, remote, localHash); return;
    }
    await acknowledge(context, source, previous, remote, localHash); context.counts.sent++; return;
  }
  remote = await getRemote(context, id);
  if (await resolutionChanged(context, previous, source, remote, localHash)) return;
  if (!remote || remote.status === 'cancelled') {
    // Deleted Google IDs are tombstoned. Do not invent an incarnation or create
    // another copy automatically when the user's intent is ambiguous.
    if (context.connection.mode !== 'to_google' && previous.resolution !== 'local' && previous.status !== 'deleted') {
      await connectionRPC(context, 'import_event', { googleEventId: id, etag: remote?.etag || previous.etag, googleUpdated: remote?.updated || null, canonical: { event: null, extended: { version: 1, source: 'google' }, hash: null, deleted: true }, deleted: true, expectedMappingVersion: previous.version, expectedLocalRevision: previous.localRevision }); return;
    }
    if (previous.resolution === 'local' || previous.status === 'deleted') {
      // Restoration follows an explicit conflict decision or a source restored
      // after our own acknowledged local deletion. Chain from the prior
      // tombstoned ID, never from a mutable version/generation or random ID.
      const restoreId = await deterministicEventId(context.connection.id, context.connection.calendarKey, source.sourceKey + ':restore:' + id);
      bounded(context);
      let restored;
      try { restored = await context.client.insertEvent(context.connection.calendarId, { id: restoreId, ...body }); }
      catch (error) {
        if (!['GOOGLE_ALREADY_EXISTS', 'GOOGLE_TIMEOUT', 'GOOGLE_UNAVAILABLE', 'GOOGLE_INVALID_RESPONSE'].includes(error?.code)) throw error;
        bounded(context); restored = await getRemote(context, restoreId);
        if (!restored) throw error;
      }
      if (restored.id !== restoreId || !await isManaged(restored, context, source.sourceKey) || await eventSemanticHash(restored, privacy(context.connection, source.kind)) !== localHash) { await conflict(context, previous, restored, localHash); return; }
      await acknowledge(context, source, previous, restored, localHash); context.counts.sent++; return;
    }
    await conflict(context, previous, { id, status: 'cancelled', etag: remote?.etag }); return;
  }
  const remoteHash = await eventSemanticHash(remote, FULL_FIELDS);
  if (await eventSemanticHash(remote, privacy(context.connection, source.kind)) === localHash) { await acknowledge(context, source, previous, remote, localHash); return; }
  const localChanged = previous.localHash !== localHash, remoteChanged = previous.syncedHash !== remoteHash;
  if (previous.resolution !== 'local' && remoteChanged && (context.connection.mode !== 'to_google' || localChanged)) { await conflict(context, previous, remote, localHash); return; }
  try { remote = await context.client.patchEvent(context.connection.calendarId, id, patchBody(body), remote.etag); }
  catch (error) {
    if (error?.code !== 'GOOGLE_ETAG_CONFLICT') throw error;
    bounded(context);
    const current = await getRemote(context, id);
    if (!current || current.status === 'cancelled' || await eventSemanticHash(current, FULL_FIELDS) !== remoteHash) { await conflict(context, previous, current || { id, status: 'cancelled' }, localHash); return; }
    bounded(context);
    remote = await context.client.patchEvent(context.connection.calendarId, id, patchBody(body), current.etag);
  }
  if (remote.id !== id) fail('GOOGLE_INVALID_RESPONSE', { retryable: true });
  await acknowledge(context, source, previous, remote, localHash); context.counts.sent++;
}
async function sendException(context, source) {
  bounded(context);
  let previous = source.mapping || await mapping(context, { sourceKey: source.sourceKey });
  if (previous?.status === 'conflict' && !previous.resolution) return;
  const parent = source.parentMapping || await mapping(context, { sourceKey: 'personal:' + source.id });
  const masterId = source.extended?.googleRecurringEventId || parent?.googleEventId;
  if (!masterId) fail('GCAL_PARENT_PENDING', { retryable: true });
  let googleId = previous?.googleEventId || source.googleEventId || (source.occurrenceId?.startsWith('google:') ? source.occurrenceId.slice(7) : null), remote;
  if (googleId) remote = await getRemote(context, googleId);
  else {
    const original = source.extended?.originalStartTime;
    const date = source.extended?.originalStart || source.occurrenceId?.split('@')[1];
    let originalStart = original?.dateTime || original?.date;
    if (!originalStart && /^\d{4}-\d{2}-\d{2}$/.test(date || '')) {
      const parentEvent = parent?.localEvent ? mergeScheduleDetails(parent.localEvent, parent.extended) : null;
      if (!parentEvent) fail('GCAL_PARENT_PENDING', { retryable: true });
      originalStart = parentEvent.time ? zonedDateTimeToISO(date, parentEvent.time, parentEvent.timeZone || 'Asia/Seoul') : date;
    }
    if (!originalStart) fail('GCAL_INVALID_SOURCE');
    const page = await context.client.instances(context.connection.calendarId, masterId, { originalStart });
    if (!Array.isArray(page?.items) || page.nextPageToken || page.items.length > 25) fail('GOOGLE_INVALID_RESPONSE', { retryable: true });
    const matches = page.items.filter(item => {
      if (item?.recurringEventId !== masterId) return false;
      const start = item.originalStartTime;
      return originalStart.length === 10 ? start?.date === originalStart : start?.dateTime && canonicalDateTime(start.dateTime) === canonicalDateTime(originalStart);
    });
    if (matches.length !== 1) fail('GOOGLE_INSTANCE_NOT_FOUND', { retryable: true });
    remote = validRemote(matches[0], { deleted: true }); googleId = remote.id;
  }
  if (!remote || remote.recurringEventId !== masterId) fail('GOOGLE_INSTANCE_NOT_FOUND', { retryable: true });
  const deleted = source.deleted === true;
  if (deleted && remote.status === 'cancelled') { await acknowledge(context, source, previous, remote, null, true); return; }
  if (!remote.etag) fail('GOOGLE_INSTANCE_NOT_FOUND', { retryable: true });
  const body = deleted ? null : await outgoing(context, source, '');
  if (body) { delete body.recurrence; body.extendedProperties.private.snoteHash = await eventSemanticHash(body, privacy(context.connection, 'exception')); }
  const localHash = body ? await eventSemanticHash(body, privacy(context.connection, 'exception')) : null;
  const remoteHash = remote.status === 'cancelled' ? null : await eventSemanticHash(remote, FULL_FIELDS);
  if (await resolutionChanged(context, previous, source, remote, localHash)) return;
  if (body && remote.status !== 'cancelled' && await eventSemanticHash(remote, privacy(context.connection, 'exception')) === localHash) { await acknowledge(context, source, previous, remote, localHash); return; }
  if (previous?.syncedHash && remoteHash !== previous.syncedHash && previous.resolution !== 'local') { await conflict(context, previous, remote, localHash); return; }
  if (!previous) {
    // Persist the exact target instance and baseline before the first write.
    // Retrying after a lost response can only touch this same instance.
    previous = await saveMapping(context, null, { sourceKey: source.sourceKey, kind: 'exception', eventId: source.id, googleEventId: googleId, etag: remote.etag, googleUpdated: remote.updated || null, localRevision: 0, localHash: null, googleHash: remoteHash, syncedHash: remoteHash, status: 'pending', remoteSnapshot: remoteSnapshot(remote) });
  }
  const mutate = async target => {
    if (deleted) { await context.client.deleteEvent(context.connection.calendarId, googleId, target.etag); return target; }
    const patch = patchBody(body); delete patch.recurrence;
    if (target.status === 'cancelled') patch.status = 'confirmed';
    return context.client.patchEvent(context.connection.calendarId, googleId, patch, target.etag);
  };
  bounded(context);
  try { remote = await mutate(remote); }
  catch (error) {
    if (error?.code !== 'GOOGLE_ETAG_CONFLICT') throw error;
    bounded(context); const current = await getRemote(context, googleId);
    const currentHash = current?.status === 'cancelled' ? null : current ? await eventSemanticHash(current, FULL_FIELDS) : null;
    if (!current || currentHash !== remoteHash) { await conflict(context, previous, current || { id: googleId, status: 'cancelled' }, localHash); return; }
    bounded(context); remote = await mutate(current);
  }
  await acknowledge(context, source, previous, remote, localHash, deleted);
  await connectionRPC(context, 'invalidate_ranges', { googleMasterId: masterId }); context.counts.sent++;
}
async function sendPersonal(context, kind = 'personal', resolveOnly = false) {
  if (!context.connection.topics?.includes('personal')) return;
  let after = null;
  while (true) {
    bounded(context);
    const page = await connectionRPC(context, 'source_page', { after, limit: 25, kind });
    if (!Array.isArray(page?.items) || page.items.length > 25) fail('GCAL_INVALID_SOURCE');
    for (const source of page.items) { if (resolveOnly && source.mapping?.resolution !== 'local') continue; if (source.kind === 'exception') await sendException(context, source); else await sendSource(context, source); }
    if (!page.hasMore) return;
    if (!page.nextCursor || page.nextCursor === after) fail('GCAL_INVALID_SOURCE');
    after = page.nextCursor;
  }
}
async function sendBusiness(context, resolveOnly = false) {
  if (!context.connection.topics?.some(topic => topic !== 'personal')) return;
  bounded(context);
  const snapshot = await connectionRPC(context, 'business_snapshot');
  const sources = projectBusinessEvents(snapshot, { ...snapshot.actor, topics: context.connection.topics });
  const sourceKeys = new Set(sources.map(source => source.sourceKey));
  const mappings = new Map(), seenKeys = new Set(); let after = null, pageSize = 25, complete = false;
  const readPage = async () => {
    bounded(context);
    let page;
    try { page = await connectionRPC(context, 'mapping_page', { after, kind: 'business', limit: pageSize }); }
    catch (error) {
      if (error?.code !== 'GCAL_DATABASE_RESPONSE' || pageSize === 5) throw error;
      // A mapping can contain two 128KiB sidecars. Retry the unchanged cursor
      // with five rows to fit the repository's existing 2MiB response bound.
      bounded(context); pageSize = 5;
      page = await connectionRPC(context, 'mapping_page', { after, kind: 'business', limit: pageSize });
    }
    if (!Array.isArray(page?.items) || page.items.length > pageSize || typeof page.hasMore !== 'boolean') fail('GCAL_INVALID_SOURCE');
    let previousId = after;
    for (const previous of page.items) {
      if (!plain(previous) || previous.kind !== 'business' || !UUID.test(previous.id || '') || previousId && previous.id <= previousId || typeof previous.sourceKey !== 'string' || !previous.sourceKey || seenKeys.has(previous.sourceKey)) fail('GCAL_INVALID_SOURCE');
      seenKeys.add(previous.sourceKey);
      previousId = previous.id;
    }
    if (!page.hasMore) complete = true;
    else {
      if (!UUID.test(page.nextCursor || '') || page.nextCursor !== page.items.at(-1)?.id || after && page.nextCursor <= after) fail('GCAL_INVALID_SOURCE');
      after = page.nextCursor;
    }
    return page.items;
  };
  // Bound retained sidecars and prefetch time. Large tombstone histories must
  // not prevent a current changed source from reaching its normal write path.
  for (let page = 0; page < 8 && !complete && context.deadline - context.now() > 6000; page++) {
    for (const previous of await readPage()) mappings.set(previous.sourceKey, previous);
  }
  for (const source of sources) {
    const cached = mappings.has(source.sourceKey) || complete;
    if (cached) source.mapping = mappings.get(source.sourceKey) || null;
    else if (resolveOnly) source.mapping = await mapping(context, { sourceKey: source.sourceKey });
    if (resolveOnly && source.mapping?.resolution !== 'local') continue;
    await sendSource(context, source, { cachedMapping: cached });
  }
  const removed = async previous => {
    if ((!resolveOnly || previous.resolution === 'local') && !sourceKeys.has(previous.sourceKey) && previous.status !== 'deleted' && context.connection.topics.includes(previous.sourceKey.split(':')[0])) await sendSource(context, { sourceKey: previous.sourceKey, kind: 'business', id: null, revision: previous.localRevision + 1, deleted: true, mapping: previous }, { cachedMapping: true });
  };
  for (const previous of mappings.values()) await removed(previous);
  // Reuse the prefetched pages, then stream any remaining cleanup rows.
  while (!complete) for (const previous of await readPage()) await removed(previous);
}
async function processResolutions(context) {
  let after = null;
  while (true) {
    bounded(context);
    const page = await connectionRPC(context, 'mapping_page', { after, resolution: 'google', limit: 25 });
    if (!Array.isArray(page?.items)) fail('GCAL_INVALID_SOURCE');
    for (const previous of page.items) {
      if (previous.resolution !== 'google') continue;
      bounded(context);
      const remote = await getRemote(context, previous.googleEventId) || { id: previous.googleEventId, status: 'cancelled', etag: previous.etag };
      if (previous.kind === 'exception') {
        const hash = remote.status === 'cancelled' ? null : await eventSemanticHash(remote, FULL_FIELDS);
        const localHash = remote.status === 'cancelled' ? null : await eventSemanticHash(remote, privacy(context.connection, 'exception'));
        await saveMapping(context, previous, { etag: remote.etag || previous.etag, googleUpdated: remote.updated || null, localHash, googleHash: hash, syncedHash: hash, remoteSnapshot: remoteSnapshot(remote), status: remote.status === 'cancelled' ? 'deleted' : 'synced', calendarOverride: null });
        const parent = remote.recurringEventId ? null : await mapping(context, { sourceKey: 'personal:' + previous.eventId });
        if (remote.recurringEventId || parent?.googleEventId) await connectionRPC(context, 'invalidate_ranges', { googleMasterId: remote.recurringEventId || parent.googleEventId });
      } else await receiveEvent(context, remote);
    }
    if (!page.hasMore) return;
    if (!page.nextCursor || page.nextCursor === after) fail('GCAL_INVALID_SOURCE');
    after = page.nextCursor;
  }
}
async function materialize(context) {
  if (!canImport(context.connection)) return;
  const pending = await connectionRPC(context, 'range_requests', { limit: 3 });
  for (const range of pending?.ranges || []) {
    bounded(context);
    const page = await context.client.instances(context.connection.calendarId, range.googleMasterId, { pageToken: range.pageToken || undefined, timeMin: range.rangeStart + 'T00:00:00+09:00', timeMax: addCalendarDays(range.rangeEnd, 1) + 'T00:00:00+09:00' });
    if (!Array.isArray(page?.items) || page.items.length > 25 || page.nextPageToken !== undefined && (typeof page.nextPageToken !== 'string' || !page.nextPageToken || page.nextPageToken === range.pageToken)) fail('GOOGLE_INVALID_RESPONSE', { retryable: true });
    const items = [];
    for (const raw of page.items) {
      bounded(context, 250); const event = validRemote(raw, { deleted: raw?.status === 'cancelled' });
      if (event.recurringEventId !== range.googleMasterId) fail('GOOGLE_INVALID_RESPONSE', { retryable: true });
      items.push({ googleEventId: event.id, etag: event.etag || null, canonical: await canonical(context, event), originalStart: event.originalStartTime || null });
    }
    await connectionRPC(context, 'cache_instances', { eventId: range.eventId, googleMasterId: range.googleMasterId, rangeStart: range.rangeStart, rangeEnd: range.rangeEnd, loadToken: range.loadToken, masterEtag: range.masterEtag, items, complete: !page.nextPageToken, nextPageToken: page.nextPageToken || null });
    if (page.nextPageToken) context.pending = true;
  }
  if ((pending?.ranges?.length || 0) >= 3) context.pending = true;
}
async function maintainWatch(context) {
  const old = context.connection.watch, expiration = Date.parse(old?.expiresAt || '');
  if (Number.isFinite(expiration) && expiration > context.now() + 86400000) return;
  bounded(context);
  const id = crypto.randomUUID(), token = randomToken(), expectedExpiration = context.now() + 6 * 86400000;
  await connectionRPC(context, 'watch_prepare', { channelId: id, tokenHash: await sha256(token), expiresAt: new Date(expectedExpiration).toISOString() });
  const watch = await context.client.watchEvents(context.connection.calendarId, { id, token, address: context.config.webhookUrl, expiration: expectedExpiration });
  const actualExpiration = Number(watch?.expiration);
  if (watch?.id !== id || typeof watch.resourceId !== 'string' || !watch.resourceId || watch.resourceId.length > 1024 || !Number.isFinite(actualExpiration) || actualExpiration <= context.now() || actualExpiration > context.now() + 8 * 86400000) fail('GOOGLE_INVALID_RESPONSE', { retryable: true });
  await connectionRPC(context, 'watch_commit', { channelId: id, resourceId: watch.resourceId, expiresAt: new Date(actualExpiration).toISOString() });
  if (old?.channelId && old.resourceId) {
    // Stop is best effort only AFTER the replacement is committed. Any overlap
    // still verifies its own channel+resource+secret and coalesces queue work.
    try { bounded(context); await context.client.stopChannel({ id: old.channelId, resourceId: old.resourceId }); } catch { /* Old channels expire without granting wider access. */ }
  }
}

export async function runGoogleCalendarWorker({ repo, config, fetchImpl = fetch, now = Date.now, deadline, batchLimit = 2 } = {}) {
  if (typeof repo?.rpc !== 'function' || !plain(config)) fail('GOOGLE_SETUP_REQUIRED');
  const until = Math.min(Number.isFinite(deadline) ? deadline : now() + 20000, now() + 20000);
  const claim = await repo.rpc('claim_jobs', { limit: Math.max(1, Math.min(3, Number.isInteger(batchLimit) ? batchLimit : 2)), leaseSeconds: 90 });
  if (!Array.isArray(claim?.jobs)) fail('GCAL_INVALID_QUEUE');
  const result = { claimed: claim.jobs.length, completed: 0, deferred: 0, failed: 0, received: 0, sent: 0 };
  for (const job of claim.jobs) {
    const context = { repo, config, fetchImpl, now, deadline: until, job, connection: { ...job.connection }, counts: { received: 0, sent: 0 }, pending: false };
    let disposition = 'release_job', payload = {}, outcome = 'deferred';
    try {
      if (!context.connection.enabled || !['bidirectional', 'to_google', 'from_google'].includes(context.connection.mode) || !UUID.test(context.connection.calendarKey || '')) fail('GCAL_CONTEXT_CHANGED');
      bounded(context);
      context.markers = { connection: await sha256(context.connection.id), calendar: await sha256(context.connection.calendarKey) };
      await credentials(context); await ensureCalendar(context); await maintainWatch(context); await pull(context); await processResolutions(context);
      if (canExport(context.connection)) { await sendPersonal(context); await sendPersonal(context, 'exception'); await sendBusiness(context); }
      else {
        const choices = await connectionRPC(context, 'mapping_page', { resolution: 'local', limit: 1 });
        if (choices?.items?.length) { await sendPersonal(context, 'personal', true); await sendPersonal(context, 'exception', true); await sendBusiness(context, true); }
      }
      await materialize(context);
      if (!context.pending) { disposition = 'finish_job'; payload.lastSyncAt = new Date(now()).toISOString(); outcome = 'completed'; }
    } catch (error) {
      const code = safeCode(error);
      if (['GOOGLE_BUDGET_EXHAUSTED', 'GCAL_LEASE_CHANGED', 'GCAL_CONTEXT_CHANGED', 'GCAL_CREDENTIAL_CHANGED', 'GCAL_MAPPING_CHANGED', 'GCAL_MAPPING_CONFLICT', 'GCAL_QUEUE_CHANGED', 'GCAL_DISABLED', 'GCAL_PARENT_PENDING', 'GCAL_SNAPSHOT_CHANGED', 'GCAL_SNAPSHOT_REQUIRED'].includes(code)) outcome = 'deferred';
      else {
        disposition = 'retry_job'; payload = { errorCode: code, retryAfterSeconds: Math.ceil(retryDelay(job.attempts || 0, error?.retryAfterMs) / 1000), terminal: terminalCodes.has(code) || code === 'GOOGLE_EVENT_ID_CONFLICT' }; outcome = 'failed';
      }
    }
    result.received += context.counts.received; result.sent += context.counts.sent;
    try { await connectionRPC(context, disposition, { queueVersion: job.queueVersion, ...payload }); result[outcome]++; }
    catch { result.deferred++; /* Stale fences must never be bypassed or reported as success. */ }
  }
  return result;
}
