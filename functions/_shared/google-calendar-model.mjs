/**
 * Calendar value conversion only. No credentials, database access or API calls.
 * Existing personal-event payloads stay unchanged; richer Google values belong
 * to the separate calendar mirror. Business projections are never write targets.
 */
export const DEFAULT_TIME_ZONE = 'Asia/Seoul';
export const AVAILABLE_TOPICS = Object.freeze([
  Object.freeze({ id: 'personal', label: '개인 일정', roles: ['admin', 'dealer', 'accountant'] }),
  Object.freeze({ id: 'car_purchase', label: '차량 매입일', roles: ['admin', 'dealer'] }),
  Object.freeze({ id: 'car_contract', label: '차량 계약일', roles: ['admin', 'dealer'] }),
  Object.freeze({ id: 'car_sale', label: '차량 판매일', roles: ['admin', 'dealer'] }),
  Object.freeze({ id: 'customer_handover', label: '고객 인도 예정일', roles: ['admin', 'dealer'] }),
]);
export const UNAVAILABLE_TOPICS = Object.freeze([
  ['purchase_planned', '차량 매입 예정일'], ['vehicle_pickup', '차량 인수 예정일'],
  ['customer_visit', '고객 방문·상담'], ['transfer_planned', '명의이전 예정일'],
  ['transfer_confirmation', '명의이전 확인'], ['merchandising', '상품화'],
  ['vehicle_repair', '차량 정비'], ['polish_bodywork', '광택·판금'],
  ['finance_interest_due', '재고금융 이자 납부일'], ['finance_maturity', '재고금융 만기일'],
  ['long_inventory_review', '장기 재고 점검'], ['advertisement_expiry', '광고 만료 예정일'],
].map(([id, label]) => Object.freeze({ id, label, available: false, reason: '기존 데이터에 별도의 일정 날짜가 없습니다.' })));

const DAY_MS = 86400000;
export const INFERRED_END_DURATION_MS = 3600000;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const SIMPLE_RECURRENCES = new Set(['none', 'daily', 'weekly', 'monthly', 'yearly']);
const zoneFormatters = new Map();
const fail = code => { const error = new TypeError(code); error.code = code; throw error; };
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const pad = value => String(value).padStart(2, '0');
const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));

export function isCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const last = [31, year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return year >= 1 && year <= 9999 && month >= 1 && month <= 12 && day >= 1 && day <= last;
}

function dayMillis(value) {
  if (!isCalendarDate(value)) fail('CALENDAR_INVALID_DATE');
  const [year, month, day] = value.split('-').map(Number), date = new Date(0);
  date.setUTCFullYear(year, month - 1, day); date.setUTCHours(0, 0, 0, 0);
  return date.getTime();
}

export function addCalendarDays(value, amount) {
  if (!Number.isSafeInteger(amount)) fail('CALENDAR_INVALID_DATE');
  const date = new Date(dayMillis(value) + amount * DAY_MS), year = date.getUTCFullYear();
  if (year < 1 || year > 9999 || !Number.isFinite(date.getTime())) fail('CALENDAR_DATE_OVERFLOW');
  return String(year).padStart(4, '0') + '-' + pad(date.getUTCMonth() + 1) + '-' + pad(date.getUTCDate());
}

function clock(value) {
  if (typeof value !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?$/.test(value)) fail('CALENDAR_INVALID_TIME');
  const [hours, minutes, seconds = '0'] = value.split(':');
  return { hours: +hours, minutes: +minutes, seconds: Math.floor(+seconds), millis: Math.round((+seconds % 1) * 1000) };
}

function zoneFormatter(value) {
  if (zoneFormatters.has(value)) return zoneFormatters.get(value);
  let formatter;
  try {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: value, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    });
  } catch { fail('CALENDAR_INVALID_TIME_ZONE'); }
  if (zoneFormatters.size >= 32) zoneFormatters.delete(zoneFormatters.keys().next().value);
  zoneFormatters.set(value, formatter);
  return formatter;
}

function zone(value = DEFAULT_TIME_ZONE) {
  if (typeof value !== 'string' || value.length > 100) fail('CALENDAR_INVALID_TIME_ZONE');
  zoneFormatter(value);
  return value;
}

/** Strict RFC3339, including date validity: Date.parse alone accepts Feb 30. */
export function canonicalDateTime(value) {
  if (typeof value !== 'string') fail('CALENDAR_INVALID_DATETIME');
  const match = /^(\d{4}-\d{2}-\d{2})T((?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?)(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(value);
  if (!match || !isCalendarDate(match[1])) fail('CALENDAR_INVALID_DATETIME');
  const instant = Date.parse(value);
  if (!Number.isFinite(instant)) fail('CALENDAR_INVALID_DATETIME');
  const result = new Date(instant).toISOString();
  if (!/^\d{4}-/.test(result) || result.startsWith('0000-')) fail('CALENDAR_DATE_OVERFLOW');
  return result;
}

export function dateTimeInZone(value, timeZone = DEFAULT_TIME_ZONE) {
  const iso = canonicalDateTime(value), date = new Date(iso), parts = {};
  for (const item of zoneFormatter(zone(timeZone)).formatToParts(date)) if (item.type !== 'literal') parts[item.type] = item.value;
  const eventDate = parts.year.padStart(4, '0') + '-' + parts.month + '-' + parts.day;
  if (!isCalendarDate(eventDate)) fail('CALENDAR_DATE_OVERFLOW');
  const seconds = Number(parts.second), millis = date.getUTCMilliseconds();
  return { eventDate, time: parts.hour + ':' + parts.minute + (seconds || millis ? ':' + parts.second + (millis ? '.' + String(millis).padStart(3, '0') : '') : '') };
}

/** Resolve a user-entered wall clock without assuming the host machine's zone. */
export function zonedDateTimeToISO(eventDate, time, timeZone = DEFAULT_TIME_ZONE) {
  const parsed = clock(time), target = dayMillis(eventDate) + parsed.hours * 3600000 + parsed.minutes * 60000 + parsed.seconds * 1000 + parsed.millis;
  const selectedZone = zone(timeZone);
  const localMillis = instant => {
    const local = dateTimeInZone(new Date(instant).toISOString(), selectedZone), c = clock(local.time);
    return dayMillis(local.eventDate) + c.hours * 3600000 + c.minutes * 60000 + c.seconds * 1000 + c.millis;
  };
  let candidate = target;
  for (let i = 0; i < 4; i++) { const delta = target - localMillis(candidate); candidate += delta; if (!delta) break; }
  // Explicitly reject a spring-forward gap. In a fall-back overlap, use the
  // earliest matching instant. Imported Google instants bypass this inference.
  const matches = new Set(), offsets = new Set();
  // Sample actual offsets around the date instead of assuming one-hour DST.
  // This also handles half-hour transitions such as Australia/Lord_Howe.
  for (const sample of [target - 2 * DAY_MS, target, target + 2 * DAY_MS, candidate]) offsets.add(localMillis(sample) - sample);
  for (const offset of offsets) {
    const value = target - offset;
    if (localMillis(value) === target) matches.add(value);
  }
  if (!matches.size) fail('CALENDAR_NONEXISTENT_LOCAL_TIME');
  return canonicalDateTime(new Date(Math.min(...matches)).toISOString());
}

/** Plain text, not a general PII detector. Business fields are separately allowlisted. */
export function sanitizeText(value, { maxLength = 2000, redactIdentifiers = true } = {}) {
  if (value == null) return '';
  if (typeof value !== 'string') fail('CALENDAR_INVALID_TEXT');
  let result = value.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '\ufffd');
  if (redactIdentifiers) result = result
    .replace(/(?<!\d)\d{6}\s*[- ]?\s*[1-8]\d{6}(?!\d)/g, '[주민번호 비공개]')
    .replace(/(?<!\d)(?:\+?82[- .]?(?:10|1[16789])|01[016789])[- .]?\d{3,4}[- .]?\d{4}(?!\d)/g, '[연락처 비공개]')
    .replace(/(?<!\d)0(?:2|[3-6]\d)[- .]?\d{3,4}[- .]?\d{4}(?!\d)/g, '[연락처 비공개]')
    .replace(/(?<!\d)(?:[가-힣]{2}\s*)?\d{2,3}\s*[가-힣]\s*\d{4}(?!\d)/gu, '[차량번호 비공개]')
    .replace(/[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9.-]*[A-Z0-9])?\.[A-Z]{2,}/gi, '[이메일 비공개]')
    .replace(/((?:계좌(?:번호)?|account|주민(?:등록)?번호)\s*[:：]?\s*)[\d][\d -]{7,24}\d/gi, '$1[비공개]');
  result = result.slice(0, Math.max(0, Math.min(65536, maxLength)));
  // Legacy length limits count UTF-16 units; never split an emoji into an
  // invalid lone surrogate that an older client would reject on its next save.
  if (/[\uD800-\uDBFF]$/.test(result)) result = result.slice(0, -1);
  return result.trim();
}

function cleanBusinessModel(value) {
  return sanitizeText(typeof value === 'string' ? value : '', { maxLength: 120 })
    .replace(/(?:\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(?:억원|천만원|백만원|만원|원)(?![가-힣])/g, '[금액 비공개]') || '차량';
}

function recurrenceRules(value) {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > 100 || value.some(rule => typeof rule !== 'string' || !rule || rule.length > 8192 || /[\r\n\u0000]/.test(rule) || !/^(?:RRULE|RDATE|EXRULE|EXDATE)(?:;[^:]+)?:/i.test(rule)) || value.reduce((size, rule) => size + rule.length, 0) > 65536) fail('CALENDAR_INVALID_RECURRENCE');
  return [...value];
}

/** Existing native series clamp month-end and Feb 29 instead of skipping them. */
export function legacyRecurrenceRules(value) {
  const recurrence = value.recurrence ?? 'none';
  if (!SIMPLE_RECURRENCES.has(recurrence) || !isCalendarDate(value.eventDate)) fail('CALENDAR_INVALID_RECURRENCE');
  if (recurrence === 'none') return [];
  const [, month, day] = value.eventDate.split('-').map(Number);
  if (recurrence === 'monthly' && day >= 29) return ['RRULE:FREQ=MONTHLY;BYMONTHDAY=' + Array.from({ length: day - 27 }, (_, index) => index + 28).join(',') + ';BYSETPOS=-1'];
  if (recurrence === 'yearly' && month === 2 && day === 29) return ['RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1'];
  return ['RRULE:FREQ=' + recurrence.toUpperCase()];
}

function normalizedReminders(value) {
  if (value == null) return undefined;
  if (!plain(value) || typeof value.useDefault !== 'boolean') fail('CALENDAR_INVALID_REMINDERS');
  if (value.useDefault) return { useDefault: true, overrides: [] };
  const overrides = value.overrides ?? [];
  if (!Array.isArray(overrides) || overrides.length > 5) fail('CALENDAR_INVALID_REMINDERS');
  const unique = new Map();
  for (const reminder of overrides) {
    if (!plain(reminder) || !['email', 'popup'].includes(reminder.method) || !Number.isInteger(reminder.minutes) || reminder.minutes < 0 || reminder.minutes > 40320) fail('CALENDAR_INVALID_REMINDERS');
    unique.set(reminder.method + ':' + reminder.minutes, { method: reminder.method, minutes: reminder.minutes });
  }
  return { useDefault: false, overrides: [...unique.values()].sort((a, b) => a.method.localeCompare(b.method) || a.minutes - b.minutes) };
}

function googleTime(value) {
  if (!plain(value)) fail('CALENDAR_INVALID_DATETIME');
  if (value.date !== undefined) {
    if (!isCalendarDate(value.date) || value.dateTime !== undefined) fail('CALENDAR_INVALID_DATE');
    return { date: value.date };
  }
  const out = { dateTime: canonicalDateTime(value.dateTime) };
  if (value.timeZone) out.timeZone = zone(value.timeZone);
  return out;
}

/** Adapt the separate rich sidecar without changing any existing event object. */
export function mergeScheduleDetails(event, extended = event?.extended) {
  if (!plain(event)) fail('CALENDAR_INVALID_EVENT');
  if (extended == null) return { ...event };
  if (!plain(extended)) fail('CALENDAR_INVALID_EVENT');
  const value = { ...event };
  for (const field of ['title', 'notes', 'endTime', 'timeZone', 'sourceTimeZone', 'displayTimeZone', 'location', 'colorId', 'allDay', 'startDateTime', 'endDateTime', 'endTimeUnspecified', 'inferredEnd', 'recurrenceRules', 'originalStartTime', 'googleOriginal']) if (extended[field] !== undefined) value[field] = clone(extended[field]);
  if (extended.color !== undefined && extended.colorId === undefined) value.colorId = extended.color;
  if (extended.reminders !== undefined) value.reminders = Array.isArray(extended.reminders) ? { useDefault: false, overrides: clone(extended.reminders) } : clone(extended.reminders);
  if (extended.source) value.origin = extended.source;
  if (extended.googleRecurringEventId) value.recurringEventId = extended.googleRecurringEventId;
  if (extended.externalRecurrence === true) value.recurrence = 'custom';
  // A legacy editor may submit changed visible fields together with an old
  // sidecar. New values win; an unchanged legacy projection retains rich text.
  for (const [field, limit] of [['title', 100], ['notes', 2000]]) {
    if (typeof extended[field] === 'string' && typeof event[field] === 'string' && event[field] !== sanitizeText(extended[field], { maxLength: limit, redactIdentifiers: false })) value[field] = event[field];
  }
  const displayZone = extended.displayTimeZone || (extended.source === 'google' ? DEFAULT_TIME_ZONE : extended.timeZone || DEFAULT_TIME_ZONE);
  const sameWall = (instant, date, time) => {
    const wall = dateTimeInZone(instant, displayZone);
    return date === wall.eventDate && typeof time === 'string' && time.slice(0, 5) === wall.time.slice(0, 5);
  };
  if (value.startDateTime && !sameWall(value.startDateTime, event.eventDate, event.time)) {
    delete value.startDateTime;
    value.displayTimeZone = displayZone;
    value.allDay = event.time == null;
  }
  if (value.endDateTime) {
    const compatibilityEnd = value.inferredEnd === true ? new Date(Date.parse(value.endDateTime) - INFERRED_END_DURATION_MS).toISOString() : value.endDateTime;
    if (!sameWall(compatibilityEnd, event.endDate || event.eventDate, value.inferredEnd === true ? event.time : value.endTime)) {
      delete value.endDateTime;
      value.displayTimeZone = displayZone;
    }
  }
  if (event.time != null && value.allDay === true && !value.startDateTime) value.allDay = false;
  delete value.extended;
  return value;
}

export function normalizeSchedule(value) {
  value = mergeScheduleDetails(value);
  if (!plain(value) || typeof value.id !== 'string' || !value.id || value.id.length > 1024 || !isCalendarDate(value.eventDate)) fail('CALENDAR_INVALID_EVENT');
  const title = sanitizeText(value.title, { maxLength: 8192 });
  if (!title) fail('CALENDAR_INVALID_TITLE');
  const endDate = value.endDate ?? value.eventDate;
  if (!isCalendarDate(endDate) || endDate < value.eventDate) fail('CALENDAR_INVALID_DATE');
  const allDay = typeof value.allDay === 'boolean' ? value.allDay : value.time == null;
  const out = {
    id: value.id, title, notes: sanitizeText(value.notes, { maxLength: 65536 }), eventDate: value.eventDate, endDate,
    time: allDay ? null : value.time, allDay, endTime: allDay ? null : value.endTime ?? null,
    timeZone: zone(value.timeZone || DEFAULT_TIME_ZONE), location: sanitizeText(value.location, { maxLength: 2048 }),
    completed: value.completed === true, recurrence: SIMPLE_RECURRENCES.has(value.recurrence) ? value.recurrence : 'none',
    origin: value.origin === 'google' ? 'google' : value.origin === 'business' ? 'business' : 'snote',
  };
  if (value.sourceTimeZone) out.sourceTimeZone = zone(value.sourceTimeZone);
  if (value.displayTimeZone) out.displayTimeZone = zone(value.displayTimeZone);
  if (!allDay) { clock(out.time); if (out.endTime != null) clock(out.endTime); }
  if (value.recurrence != null && !SIMPLE_RECURRENCES.has(value.recurrence) && value.recurrence !== 'custom') fail('CALENDAR_INVALID_RECURRENCE');
  if (value.recurrence === 'custom') out.recurrence = 'custom';
  const explicitRules = recurrenceRules(value.recurrenceRules);
  out.recurrenceRules = explicitRules.length || out.recurrence === 'custom' ? explicitRules : legacyRecurrenceRules(out);
  for (const field of ['startDateTime', 'endDateTime']) if (value[field] != null) out[field] = canonicalDateTime(value[field]);
  if (out.startDateTime && out.endDateTime && out.endDateTime <= out.startDateTime) fail('CALENDAR_INVALID_DURATION');
  if (value.colorId != null) { if (typeof value.colorId !== 'string' || !/^\d{1,3}$/.test(value.colorId)) fail('CALENDAR_INVALID_COLOR'); out.colorId = value.colorId; }
  if (value.reminders != null) out.reminders = normalizedReminders(value.reminders);
  for (const field of ['revision', 'updatedAt', 'deletedAt', 'recurringEventId']) if (value[field] != null) out[field] = value[field];
  if (value.originalStartTime) out.originalStartTime = googleTime(value.originalStartTime);
  if (value.endTimeUnspecified === true) out.endTimeUnspecified = true;
  if (value.inferredEnd === true) out.inferredEnd = true;
  if (value.googleOriginal) {
    if (!plain(value.googleOriginal)) fail('CALENDAR_INVALID_EVENT');
    const original = value.googleOriginal;
    out.googleOriginal = {};
    for (const field of ['start', 'end', 'originalStartTime']) if (original[field]) out.googleOriginal[field] = googleTime(original[field]);
    if (original.recurrence) out.googleOriginal.recurrence = recurrenceRules(original.recurrence);
    if (typeof original.recurringEventId === 'string') out.googleOriginal.recurringEventId = original.recurringEventId.slice(0, 1024);
  }
  return out;
}

function safeAppURL(appOrigin, topic) {
  if (appOrigin == null) return null;
  const url = new URL(appOrigin);
  if (url.origin !== 'https://s-note.kr' && url.origin !== 'https://s-note.pages.dev') fail('CALENDAR_INVALID_APP_ORIGIN');
  return url.origin + '/#page=' + (topic === 'personal' ? 'dashboard' : 'buy');
}

export function scheduleToGoogleEvent(value, { includeNotes = false, includeLocation = false, appOrigin } = {}) {
  const schedule = normalizeSchedule(value), result = { summary: schedule.title };
  const isBusiness = schedule.origin === 'business';
  if (includeNotes === true && !isBusiness) result.description = schedule.notes;
  if (includeLocation === true && !isBusiness) result.location = schedule.location;
  const link = safeAppURL(appOrigin, isBusiness ? 'business' : 'personal');
  if (link) result.source = { title: 'S-NOTE', url: link };
  if (schedule.allDay) {
    result.start = { date: schedule.eventDate };
    result.end = { date: addCalendarDays(schedule.endDate, 1) };
  } else {
    const wallZone = schedule.displayTimeZone || schedule.timeZone;
    const start = schedule.startDateTime || zonedDateTimeToISO(schedule.eventDate, schedule.time, wallZone);
    let end = schedule.endDateTime;
    let inferredEnd = schedule.inferredEnd === true;
    if (!end) {
      if (schedule.endTime) end = zonedDateTimeToISO(schedule.endDate, schedule.endTime, wallZone);
      else { end = new Date(Date.parse(zonedDateTimeToISO(schedule.endDate, schedule.time, wallZone)) + INFERRED_END_DURATION_MS).toISOString(); inferredEnd = true; }
    }
    if (Date.parse(end) <= Date.parse(start)) fail('CALENDAR_INVALID_DURATION');
    result.start = { dateTime: start, timeZone: schedule.timeZone };
    result.end = { dateTime: end, timeZone: schedule.timeZone };
    // endTimeUnspecified is response-only in Google's resource contract. The
    // local mirror may retain it, but mutations use only our private marker.
    if (inferredEnd) result.extendedProperties = { private: { snoteEndInferred: '1' } };
  }
  if (schedule.recurrenceRules.length) result.recurrence = [...schedule.recurrenceRules];
  if (schedule.colorId) result.colorId = schedule.colorId;
  // Omitted reminders let Google choose a provider default. S-NOTE's empty
  // reminder setting means no reminders, including generated business dates.
  result.reminders = schedule.reminders ? clone(schedule.reminders) : { useDefault: false, overrides: [] };
  // originalStartTime/recurringEventId identify remote instances; both are
  // read-only Google fields and intentionally never appear in a mutation body.
  return result;
}

/** Google times are displayed in KST, while their exact instants/zones survive. */
export function googleEventToSchedule(value, { timeZone = DEFAULT_TIME_ZONE } = {}) {
  if (!plain(value) || typeof value.id !== 'string' || !value.id || value.id.length > 1024 || /[\u0000-\u001f]/.test(value.id)) fail('CALENDAR_INVALID_EVENT');
  // Cancellation tombstones may omit every content field.
  if (value.status === 'cancelled') return { id: value.id, origin: 'google', deleted: true, ...(value.recurringEventId ? { recurringEventId: value.recurringEventId } : {}), ...(value.originalStartTime ? { originalStartTime: googleTime(value.originalStartTime) } : {}) };
  const start = googleTime(value.start), end = googleTime(value.end), allDay = Boolean(start.date);
  if (Boolean(end.date) !== allDay) fail('CALENDAR_INVALID_DURATION');
  const rules = recurrenceRules(value.recurrence), original = { start, end };
  let localStart, localEnd;
  let inferredEnd = value.extendedProperties?.private?.snoteEndInferred === '1';
  if (allDay) {
    if (end.date <= start.date) fail('CALENDAR_INVALID_DURATION');
    localStart = { eventDate: start.date, time: null };
    localEnd = { eventDate: addCalendarDays(end.date, -1), time: null };
    inferredEnd = false;
  } else {
    if (end.dateTime <= start.dateTime) fail('CALENDAR_INVALID_DURATION');
    localStart = dateTimeInZone(start.dateTime, timeZone);
    localEnd = dateTimeInZone(end.dateTime, timeZone);
    if (inferredEnd) {
      const before = dateTimeInZone(new Date(Date.parse(end.dateTime) - INFERRED_END_DURATION_MS).toISOString(), timeZone);
      // A stale app marker must not discard a duration deliberately set in Google.
      inferredEnd = before.time === localStart.time && before.eventDate >= localStart.eventDate;
      if (inferredEnd) localEnd = before;
    }
  }
  if (rules.length) original.recurrence = [...rules];
  if (value.originalStartTime) original.originalStartTime = googleTime(value.originalStartTime);
  if (value.recurringEventId) original.recurringEventId = String(value.recurringEventId).slice(0, 1024);
  const dto = {
    id: value.id, title: sanitizeText(value.summary || '(제목 없음)', { maxLength: 8192 }), notes: sanitizeText(value.description, { maxLength: 65536 }),
    eventDate: localStart.eventDate, endDate: localEnd.eventDate, time: localStart.time, endTime: inferredEnd ? null : localEnd.time,
    allDay, timeZone: start.timeZone || zone(timeZone), sourceTimeZone: start.timeZone || zone(timeZone), displayTimeZone: zone(timeZone), location: sanitizeText(value.location, { maxLength: 2048 }),
    recurrence: rules.length ? 'custom' : 'none', recurrenceRules: rules, origin: 'google', googleOriginal: original,
  };
  if (!allDay) { dto.startDateTime = start.dateTime; dto.endDateTime = end.dateTime; }
  if (value.updated) dto.updatedAt = canonicalDateTime(value.updated);
  if (value.etag) dto.etag = String(value.etag);
  if (value.status === 'cancelled') dto.deleted = true;
  if (value.originalStartTime) dto.originalStartTime = clone(original.originalStartTime);
  if (value.recurringEventId) dto.recurringEventId = original.recurringEventId;
  if (value.reminders) dto.reminders = normalizedReminders(value.reminders);
  if (value.colorId) dto.colorId = String(value.colorId);
  if (value.endTimeUnspecified === true) dto.endTimeUnspecified = true;
  if (inferredEnd) dto.inferredEnd = true;
  return dto;
}

export const normalizeInstance = googleEventToSchedule;

/** The legacy projection is compatibility only; extended retains rich values. */
export async function googleEventToCanonical(value, options = {}) {
  const dto = googleEventToSchedule(value, options);
  if (dto.deleted && !dto.eventDate) return { event: null, extended: { version: 1, source: 'google', ...(dto.originalStartTime ? { originalStartTime: dto.originalStartTime } : {}), ...(dto.recurringEventId ? { googleRecurringEventId: dto.recurringEventId } : {}) }, hash: null, deleted: true };
  const event = {
    id: dto.id, title: sanitizeText(dto.title, { maxLength: 100, redactIdentifiers: false }), notes: sanitizeText(dto.notes, { maxLength: 2000, redactIdentifiers: false }), eventDate: dto.eventDate, endDate: dto.endDate,
    time: dto.time ? dto.time.slice(0, 5) : null, completed: false, recurrence: 'none',
  };
  const extended = {
    version: 1, source: 'google', title: dto.title, notes: dto.notes, allDay: dto.allDay,
    endTime: dto.endTime ? dto.endTime.slice(0, 5) : null, timeZone: dto.timeZone, sourceTimeZone: dto.sourceTimeZone, displayTimeZone: dto.displayTimeZone, location: dto.location,
    color: dto.colorId || null, recurrenceRules: [...dto.recurrenceRules], externalRecurrence: dto.recurrenceRules.length > 0,
    googleOriginal: clone(dto.googleOriginal), googleEventId: value.id,
  };
  for (const field of ['startDateTime', 'endDateTime', 'endTimeUnspecified', 'inferredEnd', 'originalStartTime']) if (dto[field] !== undefined) extended[field] = clone(dto[field]);
  if (dto.recurringEventId) extended.googleRecurringEventId = dto.recurringEventId;
  if (dto.reminders) extended.reminders = clone(dto.reminders);
  return { event, extended, hash: await eventSemanticHash(value, options), ...(dto.deleted ? { deleted: true } : {}) };
}

/**
 * Apply only actual remote changes. In particular, an exported event without
 * notes/location must not erase those private local values on a date-only echo.
 * Pass the original local object, not an already privacy-redacted export DTO.
 */
export async function mergeGoogleEventChanges(localDTO, baselineGoogleFields, remoteGoogle, options = {}) {
  const fullPrivacy = { includeNotes: true, includeLocation: true };
  const imported = await googleEventToCanonical(remoteGoogle, fullPrivacy);
  if (imported.deleted) return { canonical: imported, patchFields: ['deleted'], extendedPatchFields: [], changedFields: ['status'], remoteSnapshot: { status: 'cancelled' } };
  const remoteSnapshot = canonicalEventFields(remoteGoogle, fullPrivacy);
  const hasLocal = plain(localDTO) && (plain(localDTO.event) || typeof localDTO.id === 'string');
  if (!hasLocal) return {
    canonical: imported,
    patchFields: ['title', 'notes', 'eventDate', 'endDate', 'time', 'recurrence'],
    extendedPatchFields: Object.keys(imported.extended).sort(),
    changedFields: Object.keys(remoteSnapshot).sort(), remoteSnapshot,
  };
  const source = plain(localDTO.event) ? localDTO.event : localDTO;
  const localEvent = Object.fromEntries(['id', 'title', 'notes', 'eventDate', 'endDate', 'time', 'completed', 'recurrence', 'revision', 'updatedAt'].filter(key => source[key] !== undefined).map(key => [key, clone(source[key])]));
  const localExtended = clone(localDTO.extended || source.extended || {});
  // Flat RichDTOs are accepted too. Existing nested details always take priority.
  for (const key of ['allDay', 'startDateTime', 'endDateTime', 'endTime', 'timeZone', 'sourceTimeZone', 'displayTimeZone', 'endTimeUnspecified', 'inferredEnd', 'location', 'recurrenceRules', 'googleOriginal', 'originalStartTime']) if (localExtended[key] === undefined && source[key] !== undefined) localExtended[key] = clone(source[key]);
  if (localExtended.color === undefined && source.colorId !== undefined) localExtended.color = source.colorId;
  if (localExtended.reminders === undefined && source.reminders !== undefined) localExtended.reminders = clone(source.reminders);
  if (localExtended.source === undefined && ['snote', 'google', 'business'].includes(source.origin)) localExtended.source = source.origin;
  const localValue = mergeScheduleDetails(localEvent, localExtended);
  const baseline = baselineGoogleFields ? canonicalEventFields(baselineGoogleFields, fullPrivacy) : canonicalEventFields(scheduleToGoogleEvent(localValue, options), fullPrivacy);
  const changedFields = Object.keys(remoteSnapshot).filter(key => stableJSON(baseline[key] ?? null) !== stableJSON(remoteSnapshot[key] ?? null)).sort();
  const patch = new Set(), extendedPatch = new Set();
  const applyEvent = keys => { for (const key of keys) { localEvent[key] = clone(imported.event[key]); patch.add(key); } };
  const applyExtended = keys => {
    for (const key of keys) {
      if (imported.extended[key] === undefined) delete localExtended[key]; else localExtended[key] = clone(imported.extended[key]);
      extendedPatch.add(key);
    }
  };
  if (changedFields.includes('summary')) { applyEvent(['title']); applyExtended(['title']); }
  if (changedFields.includes('description')) { applyEvent(['notes']); applyExtended(['notes']); }
  if (changedFields.includes('start') || changedFields.includes('end') || changedFields.includes('endTimeUnspecified')) {
    applyEvent(['eventDate', 'endDate', 'time']);
    applyExtended(['allDay', 'startDateTime', 'endDateTime', 'endTime', 'timeZone', 'sourceTimeZone', 'displayTimeZone', 'endTimeUnspecified', 'inferredEnd', 'googleOriginal']);
  }
  if (changedFields.includes('recurrence')) { applyEvent(['recurrence']); applyExtended(['recurrenceRules', 'externalRecurrence', 'googleOriginal']); }
  if (changedFields.includes('colorId')) applyExtended(['color']);
  if (changedFields.includes('reminders')) applyExtended(['reminders']);
  if (changedFields.includes('location')) applyExtended(['location']);
  return {
    canonical: { event: localEvent, extended: localExtended, hash: imported.hash },
    patchFields: [...patch].sort(), extendedPatchFields: [...extendedPatch].sort(), changedFields, remoteSnapshot,
  };
}

export function stableJSON(value) {
  const stack = new Set();
  const normalize = item => {
    if (item === null || typeof item === 'string' || typeof item === 'boolean') return item;
    if (typeof item === 'number') { if (!Number.isFinite(item)) fail('CALENDAR_INVALID_VALUE'); return item; }
    if (typeof item !== 'object' || stack.has(item)) fail('CALENDAR_INVALID_VALUE');
    stack.add(item);
    const result = Array.isArray(item) ? item.map(entry => entry === undefined ? null : normalize(entry)) : Object.fromEntries(Object.keys(item).sort().filter(key => item[key] !== undefined).map(key => [key, normalize(item[key])]));
    stack.delete(item); return result;
  };
  return JSON.stringify(normalize(value));
}

function canonicalRule(value) {
  const rule = value.trim(), split = rule.indexOf(':'), header = rule.slice(0, split).toUpperCase(), body = rule.slice(split + 1);
  if (header === 'RRULE' || header === 'EXRULE') return header + ':' + body.toUpperCase().split(';').map(part => { const [key, values] = part.split('='); return key + '=' + (values || '').split(',').sort().join(','); }).sort().join(';');
  return header + ':' + body.split(',').sort().join(',');
}

/** A managed-field mask prevents Google-only metadata and privacy omissions looping. */
export function canonicalEventFields(value, { includeNotes = false, includeLocation = false } = {}) {
  if (!plain(value)) fail('CALENDAR_INVALID_EVENT');
  const start = googleTime(value.start), end = googleTime(value.end);
  const canonicalTime = time => time.date ? { date: time.date } : { dateTime: time.dateTime, ...(value.recurrence?.length && time.timeZone ? { timeZone: time.timeZone } : {}) };
  const result = {
    summary: sanitizeText(value.summary || '(제목 없음)', { maxLength: 8192 }), start: canonicalTime(start), end: canonicalTime(end),
    recurrence: recurrenceRules(value.recurrence).map(canonicalRule).sort(), colorId: value.colorId == null ? null : String(value.colorId),
    reminders: normalizedReminders(value.reminders) || { useDefault: true, overrides: [] },
  };
  if (includeNotes === true) result.description = sanitizeText(value.description, { maxLength: 65536 });
  if (includeLocation === true) result.location = sanitizeText(value.location, { maxLength: 2048 });
  return result;
}

export async function eventSemanticHash(value, options = {}) {
  const bytes = new TextEncoder().encode(stableJSON(canonicalEventFields(value, options)));
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

/** ETags are opaque. Version equality is not inferred from lexical timestamps. */
export function compareEventVersions({ localRevision, mappedRevision, remoteETag, mappedETag } = {}) {
  if (!Number.isSafeInteger(localRevision) || !Number.isSafeInteger(mappedRevision) || localRevision < 0 || mappedRevision < 0) fail('CALENDAR_INVALID_REVISION');
  const localChanged = localRevision !== mappedRevision;
  const remoteChanged = typeof remoteETag === 'string' && typeof mappedETag === 'string' ? remoteETag !== mappedETag : null;
  return { localChanged, remoteChanged, conflict: localChanged && remoteChanged === true, uncertain: remoteChanged === null };
}

/**
 * Accept only an authoritative own-user snapshot, not a company-wide car array.
 * Rows may repeat the scope to prove provenance; a mismatch is always rejected.
 */
export function projectBusinessEvents(snapshot, { userId, companyId, role, topics = AVAILABLE_TOPICS.map(item => item.id) } = {}) {
  if (!plain(snapshot) || !UUID.test(userId || '') || !UUID.test(companyId || '') || !['admin', 'dealer', 'accountant'].includes(role) || snapshot.ownerId?.toLowerCase() !== userId.toLowerCase() || snapshot.companyId?.toLowerCase() !== companyId.toLowerCase()) return [];
  const owner = userId.toLowerCase(), tenant = companyId.toLowerCase(), selected = new Set(topics), result = [];
  const owns = row => plain(row) && typeof row.ownerId === 'string' && row.ownerId.toLowerCase() === owner && typeof row.companyId === 'string' && row.companyId.toLowerCase() === tenant;
  const validId = id => typeof id === 'string' && id.length > 0 && id.length <= 200;
  const revision = row => Number.isSafeInteger(row.revision) && row.revision >= 0 ? row.revision : Number.isSafeInteger(snapshot.revision) && snapshot.revision >= 0 ? snapshot.revision : 0;
  const push = (kind, row, event) => result.push({ sourceKey: kind + ':' + row.id, sourceKind: kind, kind, id: row.id, revision: revision(row), deleted: false, event });
  if (selected.has('personal')) for (const row of Array.isArray(snapshot.schedules) ? snapshot.schedules : []) {
    if (!owns(row) || !validId(row.id)) continue;
    try { push('personal', row, normalizeSchedule({ ...row, origin: 'snote' })); } catch { /* Invalid source data is not a new appointment. */ }
  }
  if (role === 'accountant') return result;
  const cars = new Map();
  for (const row of Array.isArray(snapshot.cars) ? snapshot.cars : []) {
    if (!owns(row) || !validId(row.id)) continue;
    // Compare only permitted fields, never stringify a potentially sensitive car payload.
    const safe = { id: row.id, model: cleanBusinessModel(row.model), status: row.status, purchaseAt: row.purchaseAt, contractAt: row.contractAt, soldAt: row.soldAt, revision: revision(row) };
    if (cars.has(row.id)) { if (stableJSON(cars.get(row.id)) !== stableJSON(safe)) cars.set(row.id, null); } else cars.set(row.id, safe);
  }
  for (const row of cars.values()) {
    if (!row) continue;
    for (const [kind, date, title, allowed] of [
      ['car_purchase', row.purchaseAt, '[매입] ' + row.model + ' 매입일', true],
      ['car_contract', row.contractAt, '[계약] ' + row.model + ' 계약 일정', row.status === '계약중'],
      ['car_sale', row.soldAt, '[판매] ' + row.model + ' 판매일', row.status === '판매완료'],
    ]) if (selected.has(kind) && allowed && isCalendarDate(date)) push(kind, row, normalizeSchedule({ id: row.id, title, eventDate: date, origin: 'business' }));
  }
  const handovers = new Map();
  if (selected.has('customer_handover')) for (const row of Array.isArray(snapshot.customers) ? snapshot.customers : []) {
    if (!owns(row) || !validId(row.carId)) continue;
    const payload = plain(row.payload) ? row.payload : row;
    const safe = { id: row.carId, date: payload.contractData?.['ct-delivery'], saved: Boolean(payload.contractSavedAt), revision: revision(row) };
    if (handovers.has(row.carId)) { if (stableJSON(handovers.get(row.carId)) !== stableJSON(safe)) handovers.set(row.carId, null); } else handovers.set(row.carId, safe);
  }
  for (const row of handovers.values()) {
    if (!row || !row.saved || !isCalendarDate(row.date)) continue;
    const car = cars.get(row.id);
    if (car) push('customer_handover', row, normalizeSchedule({ id: row.id, title: '[출고] ' + car.model + ' 고객 인도', eventDate: row.date, origin: 'business' }));
  }
  return result.sort((a, b) => a.sourceKey.localeCompare(b.sourceKey));
}
