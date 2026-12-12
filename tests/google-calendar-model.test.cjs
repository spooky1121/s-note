'use strict';
// Synthetic values only. No Google accounts, API calls or production data.
const test = require('node:test');
const assert = require('node:assert/strict');
let M;
test.before(async () => { M = await import('../functions/_shared/google-calendar-model.mjs'); });
const OWNER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const COMPANY = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_COMPANY = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const event = extra => ({ id: OWNER, title: '합성 일정', eventDate: '2026-12-08', endDate: '2026-12-08', time: null, recurrence: 'none', notes: '', ...extra });
const remote = extra => ({ id: 'syntheticgoogleid', summary: '합성 일정', start: { date: '2026-12-08' }, end: { date: '2026-12-09' }, ...extra });
const scoped = extra => ({ ownerId: OWNER, companyId: COMPANY, ...extra });
const snapshot = extra => ({ ownerId: OWNER, companyId: COMPANY, revision: 7, cars: [], customers: [], ...extra });
const actor = extra => ({ userId: OWNER, companyId: COMPANY, role: 'dealer', ...extra });

test('strict calendar dates, inclusive dates and leap boundaries never use host timezone', () => {
  for (const value of ['0001-01-01', '2000-02-29', '2024-02-29', '9999-12-31']) assert.equal(M.isCalendarDate(value), true);
  for (const value of ['0000-01-01', '1900-02-29', '2026-02-30', '2026-1-01', '2026-04-31', '2026-12-08T00:00:00Z', '', null]) assert.equal(M.isCalendarDate(value), false);
  assert.equal(M.addCalendarDays('2024-02-28', 1), '2024-02-29');
  assert.equal(M.addCalendarDays('2026-12-31', 1), '2027-01-01');
  assert.throws(() => M.addCalendarDays('9999-12-31', 1), { code: 'CALENDAR_DATE_OVERFLOW' });
  assert.throws(() => M.canonicalDateTime('2026-02-30T10:00:00+09:00'));
  assert.throws(() => M.canonicalDateTime('2026-12-08T10:00:00'));
});

test('KST/UTC conversion preserves day rollover, milliseconds and off-hour offsets', () => {
  assert.equal(M.zonedDateTimeToISO('2026-12-08', '00:30'), '2026-12-07T15:30:00.000Z');
  assert.deepEqual(M.dateTimeInZone('2026-12-08T15:30:02.125Z'), { eventDate: '2026-12-09', time: '00:30:02.125' });
  assert.equal(M.zonedDateTimeToISO('2026-12-08', '10:15:02.125', 'Asia/Kathmandu'), '2026-12-08T04:30:02.125Z');
  assert.equal(M.canonicalDateTime('2026-12-08T19:30:00+09:00'), '2026-12-08T10:30:00.000Z');
});

test('DST gaps reject an impossible wall clock and overlaps choose the earlier instant', () => {
  assert.throws(() => M.zonedDateTimeToISO('2026-03-08', '02:30', 'America/New_York'), { code: 'CALENDAR_NONEXISTENT_LOCAL_TIME' });
  assert.equal(M.zonedDateTimeToISO('2026-11-01', '01:30', 'America/New_York'), '2026-11-01T05:30:00.000Z');
  assert.throws(() => M.zonedDateTimeToISO('2026-12-08', '10:00', 'Not/AZone'), { code: 'CALENDAR_INVALID_TIME_ZONE' });
  assert.equal(M.zonedDateTimeToISO('2026-04-05', '01:45', 'Australia/Lord_Howe'), '2026-04-04T14:45:00.000Z');
  assert.throws(() => M.zonedDateTimeToISO('2026-10-04', '02:15', 'Australia/Lord_Howe'), { code: 'CALENDAR_NONEXISTENT_LOCAL_TIME' });
});

test('all-day periods convert inclusive native end to exclusive Google end and back', () => {
  const source = Object.freeze(event({ eventDate: '2026-12-30', endDate: '2027-01-02' }));
  const body = M.scheduleToGoogleEvent(source);
  assert.deepEqual(body.start, { date: '2026-12-30' });
  assert.deepEqual(body.end, { date: '2027-01-03' });
  const imported = M.googleEventToSchedule({ id: 'googleid', ...body });
  assert.equal(imported.eventDate, source.eventDate);
  assert.equal(imported.endDate, source.endDate);
  assert.equal(imported.allDay, true);
  assert.equal(source.endDate, '2027-01-02');
});

test('legacy timed event has a display-only hour end; a multi-day span stays a span', () => {
  const source = Object.freeze(event({ time: '23:30', endDate: '2026-12-10' })), before = JSON.stringify(source);
  const body = M.scheduleToGoogleEvent(source);
  assert.equal(body.start.dateTime, '2026-12-08T14:30:00.000Z');
  assert.equal(body.end.dateTime, '2026-12-10T15:30:00.000Z');
  assert.equal(body.endTimeUnspecified, undefined, 'Google response-only fields are never sent');
  assert.equal(body.extendedProperties.private.snoteEndInferred, '1');
  assert.equal(JSON.stringify(source), before);
  assert.equal(source.endTime, undefined);
  const dto = M.googleEventToSchedule({ id: 'synthetic', ...body });
  assert.equal(dto.endDate, '2026-12-10');
  assert.equal(dto.endTime, null);
  assert.equal(dto.inferredEnd, true);
  assert.equal(dto.endDateTime, body.end.dateTime);
  assert.equal(dto.endTimeUnspecified, undefined);
});

test('a duration edited in Google is not discarded because an old inference marker survives', () => {
  const body = M.scheduleToGoogleEvent(event({ time: '10:00' }));
  body.end.dateTime = '2026-12-08T04:45:00.000Z';
  const dto = M.googleEventToSchedule({ id: 'synthetic', ...body });
  assert.equal(dto.endTime, '13:45');
  assert.equal(dto.inferredEnd, undefined);
});

test('an explicit timed end supports midnight rollover without inventing another date', () => {
  const body = M.scheduleToGoogleEvent(event({ time: '23:30', endTime: '01:00', endDate: '2026-12-09' }));
  assert.equal(body.end.dateTime, '2026-12-08T16:00:00.000Z');
  assert.equal(body.endTimeUnspecified, undefined);
  assert.equal(body.extendedProperties, undefined);
  assert.throws(() => M.scheduleToGoogleEvent(event({ time: '23:30', endTime: '01:00' })), { code: 'CALENDAR_INVALID_DURATION' });
});

test('native recurrence is unlimited and month-end / leap-day clamping matches the existing model', () => {
  assert.deepEqual(M.legacyRecurrenceRules(event()), []);
  assert.deepEqual(M.legacyRecurrenceRules(event({ recurrence: 'daily' })), ['RRULE:FREQ=DAILY']);
  assert.deepEqual(M.legacyRecurrenceRules(event({ recurrence: 'weekly' })), ['RRULE:FREQ=WEEKLY']);
  assert.deepEqual(M.legacyRecurrenceRules(event({ eventDate: '2026-01-28', recurrence: 'monthly' })), ['RRULE:FREQ=MONTHLY']);
  assert.deepEqual(M.legacyRecurrenceRules(event({ eventDate: '2026-01-29', recurrence: 'monthly' })), ['RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29;BYSETPOS=-1']);
  const rules = M.legacyRecurrenceRules(event({ eventDate: '2026-01-31', recurrence: 'monthly' }));
  assert.deepEqual(rules, ['RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1']);
  const choose = last => [28, 29, 30, 31].filter(day => day <= last).at(-1);
  assert.deepEqual([choose(28), choose(29), choose(30), choose(31)], [28, 29, 30, 31]);
  assert.deepEqual(M.legacyRecurrenceRules(event({ eventDate: '2024-02-29', recurrence: 'yearly' })), ['RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1']);
  const body = M.scheduleToGoogleEvent(event({ eventDate: '2026-01-31', endDate: '2026-02-02', recurrence: 'monthly' }));
  assert(!body.recurrence[0].includes('UNTIL'));
  assert.equal(body.end.date, '2026-02-03');
});

test('arbitrary Google RRULE / exceptions and their source timezones round-trip without flattening', () => {
  const rules = ['RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=8', 'EXDATE;TZID=America/New_York:20261209T090000', 'RDATE;TZID=America/New_York:20261211T090000'];
  const input = remote({
    start: { dateTime: '2026-12-07T09:00:00-05:00', timeZone: 'America/New_York' },
    end: { dateTime: '2026-12-07T10:45:00-05:00', timeZone: 'America/New_York' }, recurrence: rules,
    originalStartTime: { dateTime: '2026-12-07T09:00:00-05:00', timeZone: 'America/New_York' }, recurringEventId: 'masterid',
  });
  const dto = M.normalizeInstance(input);
  assert.equal(dto.eventDate, '2026-12-07');
  assert.equal(dto.time, '23:00');
  assert.equal(dto.endDate, '2026-12-08');
  assert.equal(dto.endTime, '00:45');
  assert.equal(dto.timeZone, 'America/New_York');
  assert.deepEqual(dto.recurrenceRules, rules);
  assert.equal(dto.originalStartTime.dateTime, '2026-12-07T14:00:00.000Z');
  assert.equal(dto.recurringEventId, 'masterid');
  const body = M.scheduleToGoogleEvent(dto);
  assert.deepEqual(body.recurrence, rules);
  assert.equal(body.start.dateTime, '2026-12-07T14:00:00.000Z');
  assert.equal(body.start.timeZone, 'America/New_York');
  assert.equal(body.originalStartTime, undefined);
  assert.equal(body.recurringEventId, undefined);
});

test('Google source snapshots exclude attendees/organizer/creator and preserve only scheduling fields', () => {
  const dto = M.googleEventToSchedule(remote({ attendees: [{ email: 'private@example.test' }], organizer: { email: 'private@example.test' }, creator: { email: 'private@example.test' }, conferenceData: { secret: 'private' } }));
  assert.deepEqual(Object.keys(dto.googleOriginal).sort(), ['end', 'start']);
  assert(!JSON.stringify(dto).includes('private@example.test'));
  assert.equal(dto.attendees, undefined);
});

test('Google cancellation tombstones do not require fabricated dates or titles', async () => {
  const value = { id: 'cancelledinstance', status: 'cancelled', recurringEventId: 'master', originalStartTime: { date: '2026-12-08' } };
  assert.deepEqual(M.googleEventToSchedule(value), { id: 'cancelledinstance', origin: 'google', deleted: true, recurringEventId: 'master', originalStartTime: { date: '2026-12-08' } });
  const canonical = await M.googleEventToCanonical(value);
  assert.equal(canonical.event, null);
  assert.equal(canonical.hash, null);
  assert.equal(canonical.deleted, true);
  assert.equal(M.googleEventToSchedule({ ...value, start: { date: '2026-12-08' } }).deleted, true);
});

test('privacy defaults omit notes/location; opt-in still redacts strong identifiers', () => {
  const source = event({ title: '확인 399러6171', notes: '연락 010-1234-5678, 주민번호 900101-1234567, user@example.test', location: '개인 장소' });
  const safe = M.scheduleToGoogleEvent(source);
  assert.equal(safe.description, undefined);
  assert.equal(safe.location, undefined);
  assert(!safe.summary.includes('399러6171'));
  const opted = M.scheduleToGoogleEvent(source, { includeNotes: true, includeLocation: true });
  for (const secret of ['010-1234-5678', '900101-1234567', 'user@example.test']) assert(!opted.description.includes(secret));
  assert.equal(opted.location, '개인 장소');
  assert(!M.sanitizeText('차량번호399러6171').includes('399러6171'));
  const business = M.scheduleToGoogleEvent({ ...source, origin: 'business' }, { includeNotes: true, includeLocation: true });
  assert.equal(business.description, undefined);
  assert.equal(business.location, undefined);
});

test('only fixed S-NOTE origins and authenticated generic page routes are exported', () => {
  assert.equal(M.scheduleToGoogleEvent(event(), { appOrigin: 'https://s-note.kr/private?phone=secret' }).source.url, 'https://s-note.kr/#page=dashboard');
  assert.equal(M.scheduleToGoogleEvent(event({ origin: 'business' }), { appOrigin: 'https://s-note.pages.dev' }).source.url, 'https://s-note.pages.dev/#page=buy');
  for (const appOrigin of ['https://s-note.kr.evil.test', 'http://s-note.kr', 'https://evil.test']) assert.throws(() => M.scheduleToGoogleEvent(event(), { appOrigin }), { code: 'CALENDAR_INVALID_APP_ORIGIN' });
});

test('semantic hashes ignore IDs/ETags/timestamps/private metadata and masked optional fields', async () => {
  const body = M.scheduleToGoogleEvent(event({ reminders: { useDefault: true } }));
  const changed = { ...body, id: 'newid', etag: 'opaque', updated: '2026-12-09T00:00:00Z', source: { url: 'https://irrelevant.test' }, extendedProperties: { private: { hash: 'different' } }, description: 'remote note', location: 'remote location', reminders: { useDefault: true } };
  assert.equal(await M.eventSemanticHash(body), await M.eventSemanticHash(changed));
  assert.notEqual(await M.eventSemanticHash(body, { includeNotes: true }), await M.eventSemanticHash(changed, { includeNotes: true }));
  assert.notEqual(await M.eventSemanticHash(body), await M.eventSemanticHash({ ...body, summary: '수정됨' }));
  assert.equal((await M.eventSemanticHash(body)).length, 64);
  assert.equal(await M.eventSemanticHash(body), await M.eventSemanticHash({ ...body, endTimeUnspecified: true }), 'Response-only end metadata must not create a sync loop');
});

test('outgoing absent reminders explicitly disable reminders while configured choices and historical canonical defaults remain distinct', async () => {
  for (const value of [event(), event({ time: '09:00' }), event({ origin: 'business' })]) {
    const body = M.scheduleToGoogleEvent(value);
    assert.deepEqual(body.reminders, { useDefault: false, overrides: [] });
    assert.equal(await M.eventSemanticHash(body), await M.eventSemanticHash({ ...body, reminders: { useDefault: false } }));
    const omitted = { ...body }; delete omitted.reminders;
    assert.deepEqual(M.canonicalEventFields(omitted).reminders, { useDefault: true, overrides: [] });
    assert.notEqual(await M.eventSemanticHash(body), await M.eventSemanticHash(omitted));
  }
  assert.deepEqual(M.scheduleToGoogleEvent(event({ reminders: { useDefault: true } })).reminders, { useDefault: true, overrides: [] });
  assert.deepEqual(M.scheduleToGoogleEvent(event({ reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 15 }] } })).reminders, { useDefault: false, overrides: [{ method: 'popup', minutes: 15 }] });
});

test('equivalent UTC offsets and RRULE component order share a semantic hash', async () => {
  const a = remote({ start: { dateTime: '2026-12-08T10:00:00+09:00', timeZone: 'Asia/Seoul' }, end: { dateTime: '2026-12-08T11:00:00+09:00', timeZone: 'Asia/Seoul' }, recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=MO,WE'] });
  const b = { ...a, start: { dateTime: '2026-12-08T01:00:00.000Z', timeZone: 'Asia/Seoul' }, end: { dateTime: '2026-12-08T02:00:00.000Z', timeZone: 'Asia/Seoul' }, recurrence: ['RRULE:BYDAY=WE,MO;FREQ=WEEKLY'] };
  assert.equal(await M.eventSemanticHash(a), await M.eventSemanticHash(b));
});

test('rich canonical imports keep long text and exact instants outside the old payload', async () => {
  const input = remote({ summary: '제'.repeat(140), description: '메'.repeat(2200), start: { dateTime: '2026-12-08T10:00:02.125+09:00', timeZone: 'Asia/Seoul' }, end: { dateTime: '2026-12-08T11:15:03.250+09:00', timeZone: 'Asia/Seoul' }, colorId: '5', reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 10 }] } });
  const canonical = await M.googleEventToCanonical(input, { includeNotes: true, includeLocation: true });
  assert.equal(canonical.event.title.length, 100);
  assert.equal(canonical.event.notes.length, 2000);
  assert.equal(canonical.event.time, '10:00');
  assert.equal(canonical.extended.title.length, 140);
  assert.equal(canonical.extended.notes.length, 2200);
  const output = M.scheduleToGoogleEvent(M.mergeScheduleDetails(canonical.event, canonical.extended), { includeNotes: true, includeLocation: true });
  assert.equal(output.start.dateTime, '2026-12-08T01:00:02.125Z');
  assert.equal(output.end.dateTime, '2026-12-08T02:15:03.250Z');
  assert.equal(await M.eventSemanticHash(output, { includeNotes: true, includeLocation: true }), canonical.hash);
});

test('compatibility text projection does not split an emoji into an invalid surrogate', async () => {
  const canonical = await M.googleEventToCanonical(remote({ summary: '제'.repeat(99) + '🚘' }));
  assert.equal(canonical.event.title, '제'.repeat(99));
  assert.equal(canonical.extended.title, '제'.repeat(99) + '🚘');
  assert.equal(M.sanitizeText('메'.repeat(1999) + '🚘').length, 1999);
});

test('a stale rich sidecar cannot override edits to visible title, notes or KST time', async () => {
  const canonical = await M.googleEventToCanonical(remote({ summary: '제'.repeat(140), description: '메'.repeat(2200), start: { dateTime: '2026-12-07T09:00:00-05:00', timeZone: 'America/New_York' }, end: { dateTime: '2026-12-07T10:00:00-05:00', timeZone: 'America/New_York' }, recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=MO'] }));
  const changed = { ...canonical.event, title: '바꾼 제목', notes: '바꾼 메모', eventDate: '2026-12-09', endDate: '2026-12-09', time: '10:00', extended: { ...canonical.extended, endTime: '11:00' } };
  const body = M.scheduleToGoogleEvent(changed, { includeNotes: true });
  assert.equal(body.summary, '바꾼 제목');
  assert.equal(body.description, '바꾼 메모');
  assert.equal(body.start.dateTime, '2026-12-09T01:00:00.000Z');
  assert.equal(body.end.dateTime, '2026-12-09T02:00:00.000Z');
  assert.equal(body.start.timeZone, 'America/New_York');
  assert.deepEqual(body.recurrence, ['RRULE:FREQ=WEEKLY;BYDAY=MO']);
});

test('empty default rich rules do not remove a native recurring series', () => {
  const body = M.scheduleToGoogleEvent({ ...event({ eventDate: '2026-01-31', endDate: '2026-02-02', recurrence: 'monthly' }), extended: { version: 1, source: 'snote', recurrenceRules: [], externalRecurrence: false } });
  assert.deepEqual(body.recurrence, ['RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1']);
});

test('a remote date-only edit preserves unexported private notes/location and native recurrence', async () => {
  const local = { event: event({ title: '약속 010-1234-5678', notes: '내부 주민번호 900101-1234567', eventDate: '2026-01-31', endDate: '2026-01-31', recurrence: 'monthly' }), extended: { version: 1, source: 'snote', location: '내부 장소', recurrenceRules: [], externalRecurrence: false } };
  const outbound = M.scheduleToGoogleEvent(M.mergeScheduleDetails(local.event, local.extended));
  const baseline = M.canonicalEventFields(outbound, { includeNotes: true, includeLocation: true });
  const moved = { id: 'synthetic', ...outbound, start: { date: '2026-02-28' }, end: { date: '2026-03-01' } };
  const result = await M.mergeGoogleEventChanges(local, baseline, moved);
  assert.deepEqual(result.patchFields, ['endDate', 'eventDate', 'time']);
  assert.equal(result.canonical.event.notes, local.event.notes);
  assert.equal(result.canonical.event.title, local.event.title);
  assert.equal(result.canonical.extended.location, '내부 장소');
  assert.equal(result.canonical.event.recurrence, 'monthly');
  assert.equal(result.canonical.extended.externalRecurrence, false);
  assert(!result.extendedPatchFields.includes('location'));
  assert(!result.extendedPatchFields.includes('externalRecurrence'));
});

test('an outward redacted note echo does not replace the original local note', async () => {
  const local = { event: event({ notes: '내부 주민번호 900101-1234567' }), extended: { version: 1, source: 'snote' } };
  const options = { includeNotes: true, includeLocation: true };
  const outbound = M.scheduleToGoogleEvent(M.mergeScheduleDetails(local.event, local.extended), options);
  assert(!outbound.description.includes('900101-1234567'));
  const result = await M.mergeGoogleEventChanges(local, M.canonicalEventFields(outbound, options), { id: 'synthetic', ...outbound }, options);
  assert.deepEqual(result.patchFields, []);
  assert.deepEqual(result.extendedPatchFields, []);
  assert.equal(result.canonical.event.notes, local.event.notes);
});

test('only text actually edited in Google replaces corresponding local fields', async () => {
  const local = { event: event({ notes: '기존 내부 메모' }), extended: { version: 1, source: 'snote', location: '기존 장소' } };
  const outbound = M.scheduleToGoogleEvent(M.mergeScheduleDetails(local.event, local.extended));
  const result = await M.mergeGoogleEventChanges(local, M.canonicalEventFields(outbound, { includeNotes: true, includeLocation: true }), { id: 'synthetic', ...outbound, description: 'Google에서 바꾼 메모', location: 'Google에서 바꾼 장소' });
  assert.deepEqual(result.patchFields, ['notes']);
  assert.equal(result.canonical.event.notes, 'Google에서 바꾼 메모');
  assert.equal(result.canonical.extended.location, 'Google에서 바꾼 장소');
  assert.equal(result.canonical.event.title, local.event.title);
});

test('reminders are bounded, deduplicated and sorted; ETag comparisons never sort opaque values', () => {
  const body = M.scheduleToGoogleEvent(event({ reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 15 }, { method: 'email', minutes: 60 }, { method: 'popup', minutes: 15 }] } }));
  assert.deepEqual(body.reminders.overrides, [{ method: 'email', minutes: 60 }, { method: 'popup', minutes: 15 }]);
  assert.throws(() => M.scheduleToGoogleEvent(event({ reminders: { useDefault: false, overrides: [{ method: 'sms', minutes: 0 }] } })), { code: 'CALENDAR_INVALID_REMINDERS' });
  assert.deepEqual(M.compareEventVersions({ localRevision: 4, mappedRevision: 3, remoteETag: 'z', mappedETag: 'a' }), { localChanged: true, remoteChanged: true, conflict: true, uncertain: false });
  assert.equal(M.compareEventVersions({ localRevision: 3, mappedRevision: 3 }).uncertain, true);
});

test('business projections use only actual own-user source dates and stable type/car keys', () => {
  const source = snapshot({ cars: [scoped({ id: 'car-a', model: '합성 모델', purchaseAt: '2026-01-02', contractAt: '2026-12-08', soldAt: '2026-12-10', status: '계약중' })], customers: [scoped({ carId: 'car-a', contractSavedAt: 1, contractData: { 'ct-delivery': '2026-12-12', 'ct-buyer-phone': '010-1234-5678' } })] });
  const result = M.projectBusinessEvents(source, actor());
  assert.deepEqual(result.map(row => row.sourceKey), ['car_contract:car-a', 'car_purchase:car-a', 'customer_handover:car-a']);
  assert.equal(result.find(row => row.kind === 'car_purchase').event.title, '[매입] 합성 모델 매입일');
  assert.equal(result.find(row => row.kind === 'customer_handover').event.eventDate, '2026-12-12');
  assert(!JSON.stringify(result).includes('010-1234-5678'));
  source.cars[0].purchaseAt = '2026-01-03';
  assert.equal(M.projectBusinessEvents(source, actor()).find(row => row.kind === 'car_purchase').sourceKey, 'car_purchase:car-a');
  source.cars[0].status = '판매완료';
  assert(M.projectBusinessEvents(source, actor()).some(row => row.kind === 'car_sale'));
  assert(!M.projectBusinessEvents(source, actor()).some(row => row.kind === 'car_contract'));
});

test('unsupported and absent/invalid business dates produce no invented appointment', () => {
  const source = snapshot({ cars: [scoped({ id: 'a', model: '합성', purchaseAt: '2026-02-30', status: '계약중', inventoryStartedAt: '2026-01-01', financeDays: 30 })], customers: [scoped({ carId: 'a', contractSavedAt: 1, contractData: { 'ct-delivery': '2026-1-2' } })] });
  assert.deepEqual(M.projectBusinessEvents(source, actor()), []);
  assert(M.UNAVAILABLE_TOPICS.some(topic => topic.id === 'finance_maturity' && !topic.available));
  assert(M.UNAVAILABLE_TOPICS.some(topic => topic.id === 'long_inventory_review' && !topic.available));
  assert.deepEqual(M.AVAILABLE_TOPICS.map(topic => topic.id), ['personal', 'car_purchase', 'car_contract', 'car_sale', 'customer_handover']);
});

test('full owner and tenant provenance is required; admin does not override personal calendar scope', () => {
  const car = scoped({ id: 'a', model: '합성', purchaseAt: '2026-01-01' });
  for (const source of [snapshot({ ownerId: OTHER, cars: [car] }), snapshot({ companyId: OTHER_COMPANY, cars: [car] }), snapshot({ cars: [{ ...car, ownerId: OTHER }] }), snapshot({ cars: [{ ...car, companyId: OTHER_COMPANY }] }), snapshot({ cars: [{ id: 'a', model: '합성', purchaseAt: '2026-01-01' }] })]) assert.deepEqual(M.projectBusinessEvents(source, actor({ role: 'admin' })), []);
  assert.deepEqual(M.projectBusinessEvents(snapshot({ cars: [car] }), actor({ role: 'accountant' })), []);
  assert.deepEqual(M.projectBusinessEvents(snapshot({ cars: [car] }), actor({ role: 'operator' })), []);
});

test('conflicting duplicate car records are dropped; business labels never contain plate or money', () => {
  const car = scoped({ id: 'a', model: '합성 47저8554 1,500만원', purchaseAt: '2026-01-01', plate: '47저8554', purchasePrice: 15000000 });
  assert.deepEqual(M.projectBusinessEvents(snapshot({ cars: [car, { ...car, purchaseAt: '2026-01-02' }] }), actor()), []);
  const result = M.projectBusinessEvents(snapshot({ cars: [car, { ...car }] }), actor());
  assert.equal(result.length, 1);
  const text = JSON.stringify(result);
  for (const value of ['47저8554', '1,500만원', '15000000', 'purchasePrice', 'plate']) assert(!text.includes(value));
});

test('customer handover needs a saved explicit date and a matching own car', () => {
  const car = scoped({ id: 'a', model: '합성' });
  for (const customer of [scoped({ carId: 'a', contractData: { 'ct-delivery': '2026-12-10' } }), scoped({ carId: 'missing', contractSavedAt: 1, contractData: { 'ct-delivery': '2026-12-10' } }), scoped({ carId: 'a', contractSavedAt: 1, contractData: { 'ct-delivery': '' } })]) assert.deepEqual(M.projectBusinessEvents(snapshot({ cars: [car], customers: [customer] }), actor()), []);
  const customer = scoped({ carId: 'a', contractSavedAt: 1, contractData: { 'ct-delivery': '2026-12-10' } });
  assert.deepEqual(M.projectBusinessEvents(snapshot({ cars: [car], customers: [customer, { ...customer, contractData: { 'ct-delivery': '2026-12-11' } }] }), actor()), []);
});

test('stable serialization has deterministic object order and rejects cyclic/nonfinite data', () => {
  assert.equal(M.stableJSON({ z: 1, a: { z: 2, b: 3 }, missing: undefined }), M.stableJSON({ a: { b: 3, z: 2 }, z: 1 }));
  const cyclic = {}; cyclic.self = cyclic;
  assert.throws(() => M.stableJSON(cyclic));
  assert.throws(() => M.stableJSON({ value: Infinity }));
});
