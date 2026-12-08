'use strict';
// Real isolated PostgreSQL outputs are consumed by the production scheduler
// store. Synthetic accounts only; no hosted database, Google account or network.
// NODE_PATH=/workspace/work/deps/node_modules node tests/google-calendar-db-store.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { createSchedulerFixture, COMPANY, OWNER, ADMIN, ACCOUNTANT } = require('./dealer-schedule.sql.cjs');
const STORE = require('../assets/dealer-scheduler-store.js');
const ROOT = path.join(__dirname, '..');
let db, sessions, today, MODEL;
const q = (sql, args = []) => db.query(sql, args);
const val = async (sql, args = []) => Object.values((await q(sql, args)).rows[0])[0];
const day = (value, offset) => new Date(Date.parse(value + 'T00:00:00Z') + offset * 86400000).toISOString().slice(0, 10);
async function as(role, actor, fn) {
  await db.exec('reset role');
  await q("select set_config('request.jwt.claim.sub',$1,false)", [actor]);
  await q("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({ role, sub: actor, session_id: sessions.get(actor) })]);
  await db.exec('set role ' + role);
  try { return await fn(); } finally { await db.exec('reset role'); }
}
const user = (action, payload = {}, actor = OWNER) => as('authenticated', actor, () => val('select public.snote_google_calendar_v1($1,$2,$3)', [COMPANY, action, JSON.stringify(payload)]));
const save = (event, revision = 0, actor = OWNER) => as('authenticated', actor, () => val('select public.snote_schedule_save_v3($1,$2,$3)', [COMPANY, JSON.stringify(event), revision]));
const list = (month, actor = OWNER) => as('authenticated', actor, () => val('select public.snote_schedule_list_v3($1,$2)', [COMPANY, month]));
const svc = (action, payload = {}) => as('service_role', OWNER, () => val('select public.snote_google_calendar_worker_v1($1,$2)', [action, JSON.stringify(payload)]));
const native = extra => ({ id: randomUUID(), title: '합성 일정', notes: '', eventDate: today, endDate: today, time: null, recurrence: 'none', completed: false, ...extra });

test.before(async () => {
  ({ db, sessions } = await createSchedulerFixture());
  for (const file of ['20261126105413_accountant_personal_schedule.sql', '20261126151240_personal_schedule_period_recurrence.sql', '20261208162944_google_calendar_integration.sql']) await db.exec(fs.readFileSync(path.join(ROOT, 'supabase/migrations', file), 'utf8'));
  today = await val("select to_char(clock_timestamp() at time zone 'Asia/Seoul','YYYY-MM-DD')");
  MODEL = await import('../functions/_shared/google-calendar-model.mjs');
});
test.beforeEach(async () => {
  await db.exec('reset role');
  await db.exec('delete from snote_google_calendar_private.connections; delete from snote_schedule_private.events;');
});
test.after(async () => { if (db) await db.close(); });

function realStore(t, actor = OWNER) {
  const context = { key: 'isolated-db:' + actor, companyId: COMPANY, actorId: actor, role: actor === ACCOUNTANT ? 'accountant' : actor === ADMIN ? 'admin' : 'dealer', ready: true };
  const reads = [];
  const bridge = {
    schemaVersion: 3, context: () => context, current: value => value.key === context.key && value.actorId === context.actorId && value.companyId === context.companyId,
    listMonth: async (_context, month) => { const raw = await list(month, actor); reads.push(raw); return raw; },
    save: (_context, event, revision) => save(event, revision, actor),
    exception: (_context, id, occurrence, event, revision, cancelled) => as('authenticated', actor, () => val('select public.snote_schedule_exception_v3($1,$2,$3,$4,$5,$6)', [COMPANY, id, occurrence, event == null ? null : JSON.stringify(event), revision, cancelled])),
    remove: (_context, id, revision) => as('authenticated', actor, () => val('select public.snote_schedule_delete_v3($1,$2,$3)', [COMPANY, id, revision])),
  };
  const store = STORE.create({ bridge, now: () => Date.parse(today + 'T03:00:00Z'), timeoutMs: 10000 });
  t.after(() => store.destroy());
  return { store, reads };
}

async function seedConnection() {
  const connectionId = randomUUID(), calendarKey = randomUUID(), leaseToken = randomUUID();
  await q("insert into snote_google_calendar_private.connections(id,company_id,owner_id,generation,google_sub,google_email,calendar_key,calendar_id,enabled,status,tokens_cipher) values($1,$2,$3,1,'synthetic-google-sub','synthetic@example.invalid',$4,'synthetic-calendar',true,'connected',$5)", [connectionId, COMPANY, OWNER, calendarKey, JSON.stringify({ v: 1, iv: 'a'.repeat(16), ciphertext: 'b'.repeat(32) })]);
  await q("insert into snote_google_calendar_private.account_calendars(connection_id,google_sub,calendar_key,calendar_id) values($1,'synthetic-google-sub',$2,'synthetic-calendar')", [connectionId, calendarKey]);
  await q("insert into snote_google_calendar_private.sync_queue(connection_id,lease_token,leased_until,claimed_version,claimed_revision) values($1,$2,clock_timestamp()+interval'1 hour',1,1)", [connectionId, leaseToken]);
  return { connectionId, generation: 1, leaseToken, call: (action, payload = {}) => svc(action, { connectionId, generation: 1, leaseToken, ...payload }) };
}

async function seedGoogleInstances() {
  const connection = await seedConnection();
  const googleMasterId = 'syntheticmaster', rules = ['RRULE:FREQ=MONTHLY;BYDAY=MO,TU;BYSETPOS=-1', 'EXDATE;TZID=America/New_York:20261231T090000'];
  const master = { id: googleMasterId, summary: 'Google 합성 반복', start: { dateTime: today + 'T09:00:00-05:00', timeZone: 'America/New_York' }, end: { dateTime: today + 'T09:30:00-05:00', timeZone: 'America/New_York' }, recurrence: rules };
  const imported = await connection.call('import_event', { googleEventId: googleMasterId, canonical: await MODEL.googleEventToCanonical(master), remoteSnapshot: MODEL.canonicalEventFields(master, { includeNotes: true, includeLocation: true }) });
  const month = today.slice(0, 7);
  await list(month);
  const ranges = (await connection.call('range_requests')).ranges;
  const grid = STORE.model.monthRange(month), range = ranges.find(row => row.eventId === imported.event.id && row.rangeStart === grid.rangeStart && row.rangeEnd === grid.rangeEnd);
  assert(range, 'The real list RPC must request its exact Google instance grid');
  const days = [today, day(today, 2)];
  const instances = await Promise.all(days.map(async (date, index) => {
    const value = { id: 'syntheticinstance' + index, summary: 'Google 개별 ' + index, recurringEventId: googleMasterId, originalStartTime: { dateTime: date + 'T09:00:00-05:00', timeZone: 'America/New_York' }, start: { dateTime: date + 'T09:00:00-05:00', timeZone: 'America/New_York' }, end: { dateTime: date + 'T09:30:00-05:00', timeZone: 'America/New_York' } };
    return { googleEventId: value.id, etag: '"synthetic-instance-' + index + '"', originalStart: value.originalStartTime, canonical: await MODEL.googleEventToCanonical(value) };
  }));
  await connection.call('cache_instances', { ...range, items: instances, complete: true });
  return { connection, imported, month, instances, rules, range };
}

test('real SQL daily/native recurrence outputs satisfy exact store counts without Google setup', async t => {
  for (const recurrence of ['daily', 'weekly', 'monthly', 'yearly']) await save(native({ title: '합성 ' + recurrence, recurrence, eventDate: day(today, -400), endDate: day(today, -400) }));
  const f = realStore(t);
  const result = await f.store.refresh({ month: today.slice(0, 7) });
  assert.equal(result.ok, true, JSON.stringify(result));
  const raw = f.reads.at(-1);
  assert.equal(raw.counts.upcoming, 4, 'one nearest future occurrence per native series');
  assert.equal(raw.counts.overdue, 4, 'one nearest overdue occurrence per native series');
  assert.equal(raw.upcomingEvents.length, 4);
  assert.equal(raw.overdueEvents.length, 4);
  assert.equal(f.store.snapshot().status, 'ready');
});

test('real native occurrence edit/cancellation RPC acknowledgements pass the store and refresh once', async t => {
  const master = (await save(native({ recurrence: 'daily', eventDate: day(today, -7), endDate: day(today, -7) }))).event;
  const f = realStore(t);
  assert((await f.store.refresh({ month: today.slice(0, 7) })).ok);
  const original = f.store.snapshot().items.find(row => row.id === master.id && row.occurrenceStartDate > today);
  assert(original);
  const movedDate = day(original.occurrenceStartDate, 1);
  const moved = await f.store.upsert({ ...original, title: '이 일정만 이동', eventDate: movedDate, endDate: movedDate }, { scope: 'occurrence' });
  assert.equal(moved.ok, true, JSON.stringify(moved));
  const duplicate = f.store.snapshot().items.filter(row => row.occurrenceId === original.occurrenceId);
  assert.equal(duplicate.length, 1);
  assert.equal(duplicate[0].occurrenceStartDate, movedDate);
  const cancelled = await f.store.remove(moved.event, { scope: 'occurrence' });
  assert.equal(cancelled.ok, true, JSON.stringify(cancelled));
  assert(!f.store.snapshot().items.some(row => row.occurrenceId === original.occurrenceId));
});

test('real rich save/list ACKs retain long title/notes and source timezone without truncating canonical values', async t => {
  const f = realStore(t);
  assert((await f.store.refresh({ month: today.slice(0, 7) })).ok);
  const title = '긴 제목 '.repeat(40).trim(), notes = '합성 메모\n'.repeat(500);
  const details = { ...STORE.model.defaultExtended(), title, notes, endTime: '11:15', location: '합성 장소', timeZone: 'America/New_York', sourceTimeZone: 'America/New_York', displayTimeZone: 'Asia/Seoul', startDateTime: today + 'T01:00:00.000Z', endDateTime: today + 'T02:15:00.000Z', allDay: false, color: '4', reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 15 }] } };
  const desired = f.store.newEvent({ title: title.slice(0, 100), notes: notes.slice(0, 2000), eventDate: today, endDate: today, time: '10:00', extended: details });
  const saved = await f.store.upsert(desired);
  assert.equal(saved.ok, true, JSON.stringify(saved));
  const row = f.store.snapshot().items.find(item => item.id === desired.id);
  assert.equal(row.extended.title, title);
  assert.equal(row.extended.notes, notes);
  assert.equal(row.extended.sourceTimeZone, 'America/New_York');
  assert.equal(row.extended.displayTimeZone, 'Asia/Seoul');
  assert.equal(row.extended.startDateTime, details.startDateTime);
});

test('old schedule clients cannot silently overwrite an all-day rich text overlay', async t => {
  const title = '원본 긴 제목 '.repeat(30).trim(), notes = '원본 긴 메모\n'.repeat(300);
  const input = native({ title: title.slice(0, 100), notes: notes.slice(0, 2000), extended: { title, notes, allDay: true } });
  const made = (await save(input)).event;
  const legacy = { id: made.id, title: '구형 화면의 변경', notes: '구형 화면의 메모', eventDate: made.eventDate, endDate: made.endDate, time: made.time, recurrence: made.recurrence, completed: made.completed };
  await assert.rejects(as('authenticated', OWNER, () => val('select public.snote_schedule_save($1,$2,$3)', [COMPANY, JSON.stringify(legacy), made.revision])), error => error.message === 'SCHEDULE_CLIENT_UPDATE_REQUIRED');
  const f = realStore(t);
  assert((await f.store.refresh({ month: today.slice(0, 7) })).ok);
  const row = f.store.snapshot().items.find(item => item.id === made.id);
  assert.equal(row.title, input.title);
  assert.equal(row.extended.title, title);
  assert.equal(row.extended.notes, notes);
});

test('real SQL truncation has truthful full counts and per-day counts at 500/50 array limits', async t => {
  await q("insert into snote_schedule_private.events(id,company_id,owner_id,title,notes,event_date,end_date,completed,revision) select gen_random_uuid(),$1,$2,'합성 상한 일정','',$3::date,$3::date,false,1 from generate_series(1,501)", [COMPANY, OWNER, today]);
  for (const offset of [-1, 1]) await q("insert into snote_schedule_private.events(id,company_id,owner_id,title,notes,event_date,end_date,completed,revision) select gen_random_uuid(),$1,$2,'합성 전후 일정','',$3::date+$4::integer,$3::date+$4::integer,false,1 from generate_series(1,60)", [COMPANY, OWNER, today, offset]);
  const f = realStore(t);
  const result = await f.store.refresh({ month: today.slice(0, 7) });
  assert.equal(result.ok, true, JSON.stringify(result));
  const raw = f.reads.at(-1);
  assert.equal(raw.counts.today, 501);
  assert.equal(raw.todayEvents.length, 50);
  assert.equal(raw.events.length, 500);
  assert.equal(raw.counts.upcoming, 60);
  assert.equal(raw.counts.overdue, 60);
  assert.equal(raw.dayCounts[today], 501);
  assert.deepEqual(raw.truncated, { calendar: true, today: true, upcoming: true, overdue: true });
});

test('actual Google instance-cache output and pending local exceptions satisfy store identities/counts', async t => {
  const fixture = await seedGoogleInstances();
  const f = realStore(t);
  const loaded = await f.store.refresh({ month: fixture.month });
  assert.equal(loaded.ok, true, JSON.stringify(loaded));
  assert.equal(f.store.snapshot().items.length, 2);
  const original = f.store.snapshot().items.find(row => row.occurrenceId === 'google:syntheticinstance0');
  assert(original);
  assert.equal(original.extended.timeZone, 'America/New_York');
  assert.deepEqual(original.extended.masterDetails.recurrenceRules, fixture.rules);
  const movedDate = day(today, 1), moved = await f.store.upsert({ ...original, title: 'Google 개별 이동', eventDate: movedDate, endDate: movedDate, time: '16:00', extended: { ...original.extended, title: 'Google 개별 이동', startDateTime: movedDate + 'T07:00:00.000Z', endDateTime: movedDate + 'T07:30:00.000Z', endTime: '16:30', displayTimeZone: 'Asia/Seoul' } }, { scope: 'occurrence' });
  assert.equal(moved.ok, true, JSON.stringify(moved));
  assert.equal(f.store.snapshot().items.filter(row => row.occurrenceId === original.occurrenceId).length, 1);
  assert.equal(f.store.snapshot().items.find(row => row.occurrenceId === original.occurrenceId).occurrenceStartDate, movedDate);
  // A successful outbound ACK must not resurrect old cached content while
  // Google instance refresh is deferred to the next worker batch.
  await fixture.connection.call('upsert_mapping', {
    sourceKey: 'exception:' + fixture.imported.event.id + ':' + original.occurrenceId,
    kind: 'exception', eventId: fixture.imported.event.id, googleEventId: 'syntheticinstance0',
    expectedVersion: 0, localRevision: moved.masterEvent.revision, status: 'synced',
  });
  assert((await f.store.refresh({ month: fixture.month, force: true })).ok);
  let visible = f.store.snapshot().items.filter(row => row.occurrenceId === original.occurrenceId);
  assert.equal(visible.length, 1);
  assert.equal(visible[0].occurrenceStartDate, movedDate);
  assert.equal(visible[0].extended.googleEventId, 'syntheticinstance0');
  const freshInstance = {
    id: 'syntheticinstance0', summary: 'Google 개별 이동', recurringEventId: 'syntheticmaster',
    originalStartTime: fixture.instances[0].originalStart,
    start: { dateTime: movedDate + 'T07:00:00Z', timeZone: 'America/New_York' },
    end: { dateTime: movedDate + 'T07:30:00Z', timeZone: 'America/New_York' },
  };
  await fixture.connection.call('cache_instances', { ...fixture.range, items: [{ ...fixture.instances[0], canonical: await MODEL.googleEventToCanonical(freshInstance) }, fixture.instances[1]], complete: true });
  assert((await f.store.refresh({ month: fixture.month, force: true })).ok);
  visible = f.store.snapshot().items.filter(row => row.occurrenceId === original.occurrenceId);
  assert.equal(visible.length, 1);
  assert.equal(visible[0].occurrenceStartDate, movedDate);
  assert.equal(visible[0].extended.googleEventId, 'syntheticinstance0');
  const cancelled = await f.store.remove(moved.event, { scope: 'occurrence' });
  assert.equal(cancelled.ok, true, JSON.stringify(cancelled));
  assert(!f.store.snapshot().items.some(row => row.occurrenceId === original.occurrenceId));
});

test('disabling synchronization keeps imported cached events readable and isolates other account calendars', async t => {
  const fixture = await seedGoogleInstances();
  const current = (await user('status')).connection;
  await user('preferences', { expectedRevision: current.revision, enabled: false, mode: 'bidirectional', topics: ['personal'], includeNotes: false, includeLocation: false });
  assert.equal((await user('status')).connection.enabled, false);
  const owner = realStore(t);
  assert((await owner.store.refresh({ month: fixture.month })).ok);
  assert.equal(owner.store.snapshot().items.length, 2);
  for (const actor of [ADMIN, ACCOUNTANT]) {
    const other = realStore(t, actor);
    assert((await other.store.refresh({ month: fixture.month })).ok);
    assert.equal(other.store.snapshot().items.length, 0);
  }
  assert.equal(await val('select count(*)::int from snote_schedule_private.events'), 1);
});
