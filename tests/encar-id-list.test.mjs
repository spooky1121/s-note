import test from 'node:test';
import assert from 'node:assert/strict';
import { ENCAR_LIST_LIMITS, normalizeEncarListHints, encarListMake, buildEncarListUrl, rankEncarListResults, readEncarPreloadedState, verifyEncarDetailState, findEncarListAdvertisement } from '../functions/_shared/encar-id-list.mjs';
import { createEncarIdHandler } from '../functions/api/encar-id.js';

// v2.363 public-list route. Every listing, detail page, ID and plate below is synthetic.
const PLATE3 = '123가4567', PLATE2 = '12가3456';
const HINTS = Object.freeze({ make: '기아', group: '스포티지', year: 2022, km: 51234 });
const LIST = 'https://api.encar.com/search/car/list/general?q=' + encodeURIComponent('(And.Hidden.N._.Manufacturer.기아._.Year.range(202101..202312)._.Mileage.range(51134..51334).)') + '&sr=%7CModifiedDate%7C0%7C60&count=true';
const row = (Id, extra = {}) => ({ Id, ServiceCopyCar: 'ORIGINAL', Manufacturer: '기아', Model: '스포티지 (NQ5)', Mileage: 51234, FormYear: '2022', ...extra });
const state = (id, vehicleNo, extra = {}) => ({ cars: { base: { vehicleId: Number(id), vehicleNo, manage: { dummy: false }, advertisement: { status: 'ADVERTISE' }, ...extra } } });
const page = value => '<!doctype html><html><head><script>window.__PRELOADED_STATE__ = ' + JSON.stringify(value) + ';</script><script>var other=1</script></head><body></body></html>';
const respond = (body, status = 200, type = 'application/json') => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'Content-Type': type } });

function transport({ results = [], details = {}, listStatus = 200, detailStatus = {}, hold = new Set() } = {}) {
  const calls = []; let active = 0, peak = 0;
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    assert.equal(options.redirect, 'error'); assert.equal(options.method, 'GET'); assert.equal(options.credentials, 'omit');
    const parsed = new URL(url);
    if (parsed.origin === 'https://api.encar.com') return listStatus === 200 ? respond({ Count: results.length, SearchResults: results }) : respond('', listStatus);
    assert.equal(parsed.origin, 'https://fem.encar.com'); const id = parsed.pathname.split('/').pop();
    active++; peak = Math.max(peak, active);
    try {
      if (hold.has(id)) await new Promise((_, reject) => options.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true }));
      else await new Promise(resolve => setTimeout(resolve, 5));
      if (detailStatus[id]) return respond('', detailStatus[id], 'text/html');
      return respond(details[id] ? page(details[id]) : '<html>no state</html>', 200, 'text/html');
    } finally { active--; }
  };
  return { fetchImpl, calls, peak: () => peak };
}

test('hints are bounded, typed and optional', () => {
  assert.equal(normalizeEncarListHints(undefined), null);
  assert.deepEqual(normalizeEncarListHints({ make: ' 기아 ', group: '스포티지', year: '2022', km: '51,234' }), HINTS);
  for (const bad of [null, [], 'x', { plate: PLATE3 }, { vin: 'X' }, { km: -1 }, { km: '5.1' }, { year: 1970 }, { year: '22' }, { make: 1 }, { group: 'x'.repeat(61) }, { make: 'x'.repeat(41) }]) assert.throws(() => normalizeEncarListHints(bad), /INVALID_REQUEST/);
  assert.equal(encarListMake('기아자동차'), '기아'); assert.equal(encarListMake('쌍용'), 'KG모빌리티(쌍용)'); assert.equal(encarListMake('(And.Hidden'), ''); assert.equal(encarListMake('기아._.Year'), '');
});

test('list URL uses only maker, ±1 year and ±100 km; never plate, VIN or group', () => {
  assert.equal(buildEncarListUrl(HINTS), LIST);
  const url = buildEncarListUrl({ ...HINTS, make: '알수없는 제조사' });
  assert.equal(new URL(url).searchParams.get('q'), '(And.Hidden.N._.Year.range(202101..202312)._.Mileage.range(51134..51334).)');
  assert.equal(new URL(buildEncarListUrl({ year: 2010, km: 40 })).searchParams.get('q'), '(And.Hidden.N._.Year.range(200901..201112)._.Mileage.range(0..140).)');
  for (const text of [PLATE3, '스포티지', 'Hidden.N._.Manufacturer.스포']) assert(!decodeURIComponent(LIST).includes(text) || text.startsWith('Hidden'), text);
  assert.equal(buildEncarListUrl({ make: '기아', year: 2022 }), ''); assert.equal(buildEncarListUrl(null), '');
});

test('ranking: model contains group, then FormYear, then mileage distance; duplicates and exclusions dropped', () => {
  const results = [
    row('100000001', { Model: '쏘렌토', Mileage: 51234 }),                       // nearest but other model
    row('100000002', { Model: '스포티지', FormYear: '2021', Mileage: 51240 }),   // group, other year
    row('100000003', { Model: '더 뉴 스포티지-NQ5', Mileage: 51320 }),           // group + year, far
    row('100000004', { Model: '스포티지 (NQ5)', Mileage: 51250, ServiceCopyCar: 'DUPLICATION' }),
    row('100000005', { Model: '스포티지', Mileage: 51400 }),                     // outside ±100 km
    row('100000006', { Model: '스포티지', Mileage: 51200 }),                     // excluded by user
    row('100000007', { Model: '스포티지', FormYear: '2019' }),                   // outside ±1 year
    row('0123', {}), { Id: 100000008, ServiceCopyCar: 'ORIGINAL', Model: '스포티지', Mileage: 51230, FormYear: '2022' }
  ];
  assert.deepEqual(rankEncarListResults(results, HINTS, ['100000006']).map(r => r.id), ['100000008', '100000003', '100000002', '100000001']);
  const many = Array.from({ length: 20 }, (_, i) => row(String(200000000 + i), { Mileage: 51234 + i }));
  assert.equal(rankEncarListResults(many, HINTS).length, ENCAR_LIST_LIMITS.candidates);
  assert.deepEqual(rankEncarListResults(results, { year: 2022, km: 51234 }).map(r => r.id).slice(0, 2), ['100000001', '100000008'], 'Without a group the order falls back to year and distance');
});

test('detail state: JSON.parse only, full plate incl. spaces/hyphens/3 digits, numeric vehicleId, not dummy, advertising', () => {
  const id = '300000001';
  assert.deepEqual(readEncarPreloadedState(page({ a: 1 })), { a: 1 });
  assert.equal(readEncarPreloadedState('<script>__PRELOADED_STATE__ = alert(1)</script>'), null);
  assert.equal(readEncarPreloadedState('<html></html>'), null);
  for (const shown of ['123가4567', '123 가 4567', '123-가-4567', ' 123가 4567 ']) assert.equal(verifyEncarDetailState(state(id, shown), { id, plate: PLATE3 }).code, 'FOUND', shown);
  assert.equal(verifyEncarDetailState(state(id, '12가3456'), { id, plate: PLATE2 }).code, 'FOUND');
  assert.equal(verifyEncarDetailState(state(id, '124가4567'), { id, plate: PLATE3 }).code, 'ENCAR_PLATE_MISMATCH');
  assert.equal(verifyEncarDetailState(state(id, '23가4567'), { id, plate: PLATE3 }).code, 'ENCAR_PLATE_MISMATCH', 'A 2-digit suffix of a 3-digit plate is not a match');
  assert.equal(verifyEncarDetailState(state(id, PLATE3, { vehicleId: id }), { id, plate: PLATE3 }).code, 'ENCAR_ID_MISMATCH');
  assert.equal(verifyEncarDetailState(state(id, PLATE3, { vehicleId: 300000002 }), { id, plate: PLATE3 }).code, 'ENCAR_ID_MISMATCH');
  assert.equal(verifyEncarDetailState(state(id, PLATE3, { manage: { dummy: true } }), { id, plate: PLATE3 }).code, 'ENCAR_DUMMY');
  assert.equal(verifyEncarDetailState(state(id, PLATE3, { manage: {} }), { id, plate: PLATE3 }).code, 'ENCAR_DUMMY');
  assert.equal(verifyEncarDetailState(state(id, PLATE3, { advertisement: { status: 'SOLD' } }), { id, plate: PLATE3 }).code, 'ENCAR_NOT_ADVERTISING');
  assert.equal(verifyEncarDetailState({}, { id, plate: PLATE3 }).code, 'ENCAR_STATE_MISSING');
});

test('finds the single verified original; detail fetches are bounded to 2 at a time and 6 candidates', async () => {
  const results = Array.from({ length: 10 }, (_, i) => row(String(400000000 + i), { Mileage: 51234 + i * 9 }));
  const t = transport({ results, details: { 400000004: state('400000004', '123 가 4567') } });
  const found = await findEncarListAdvertisement({ plate: '123 가 4567', hints: HINTS, fetchImpl: t.fetchImpl });
  assert.deepEqual({ ...found, counts: undefined }, { status: 'found', plate: PLATE3, id: '400000004', provider: 'encar', sourceUrl: 'https://fem.encar.com/cars/detail/400000004', counts: undefined });
  assert.equal(t.calls[0].url, LIST); assert(t.peak() <= 2); assert(t.calls.length <= 1 + ENCAR_LIST_LIMITS.candidates);
  for (const { url } of t.calls) { assert(!url.includes(encodeURIComponent('가'))); assert(!url.includes('4567')); }
});

test('other plate, ended, dummy and excluded IDs never connect', async () => {
  const results = [row('500000001'), row('500000002'), row('500000003'), row('500000004')];
  const details = { 500000001: state('500000001', '123가4568'), 500000002: state('500000002', PLATE3, { advertisement: { status: 'END' } }), 500000003: state('500000003', PLATE3, { manage: { dummy: true } }), 500000004: state('500000004', PLATE3) };
  let t = transport({ results, details });
  assert.equal((await findEncarListAdvertisement({ plate: PLATE3, hints: HINTS, excludeIds: ['500000004'], fetchImpl: t.fetchImpl })).status, 'not_found');
  assert(!t.calls.some(({ url }) => url.endsWith('500000004')), 'Excluded IDs are not even fetched');
  t = transport({ results, details });
  assert.equal((await findEncarListAdvertisement({ plate: PLATE3, hints: HINTS, fetchImpl: t.fetchImpl })).id, '500000004');
});

test('two verified originals for one plate are ambiguous', async () => {
  const t = transport({ results: [row('600000001'), row('600000002')], details: { 600000001: state('600000001', PLATE3), 600000002: state('600000002', PLATE3) } });
  assert.equal((await findEncarListAdvertisement({ plate: PLATE3, hints: HINTS, fetchImpl: t.fetchImpl })).status, 'ambiguous');
});

test('blocking stops further requests; missing hints skip; abort and time limits hold', async () => {
  let t = transport({ results: [row('700000001')], listStatus: 403 });
  assert.deepEqual([(await findEncarListAdvertisement({ plate: PLATE3, hints: HINTS, fetchImpl: t.fetchImpl })).status, t.calls.length], ['blocked', 1]);
  t = transport({ results: Array.from({ length: 6 }, (_, i) => row(String(710000000 + i))), detailStatus: { 710000000: 429, 710000001: 429 } });
  const blocked = await findEncarListAdvertisement({ plate: PLATE3, hints: HINTS, fetchImpl: t.fetchImpl });
  assert.equal(blocked.code, 'ENCAR_RATE_LIMITED'); assert(t.calls.length <= 3, 'No new detail request after a block');
  t = transport();
  assert.equal((await findEncarListAdvertisement({ plate: PLATE3, hints: { year: 2022 }, fetchImpl: t.fetchImpl })).status, 'skipped'); assert.equal(t.calls.length, 0);
  assert.equal((await findEncarListAdvertisement({ plate: 'abc', hints: HINTS, fetchImpl: t.fetchImpl })).status, 'skipped');
  t = transport({ results: [row('720000001'), row('720000002')], hold: new Set(['720000001', '720000002']) });
  const controller = new AbortController(); setTimeout(() => controller.abort(), 50);
  assert.equal((await findEncarListAdvertisement({ plate: PLATE3, hints: HINTS, signal: controller.signal, fetchImpl: t.fetchImpl })).status, 'aborted');
  t = transport({ results: [row('730000001')], hold: new Set(['730000001']) });
  const started = Date.now(), slow = await findEncarListAdvertisement({ plate: PLATE3, hints: HINTS, deadlineAt: Date.now() + 2200, fetchImpl: t.fetchImpl });
  assert.equal(slow.status, 'not_found'); assert(Date.now() - started < 2600, 'Detail checks end inside the request deadline');
});

// Handler: auth and membership are synthetic PostgREST/Auth replies.
const USER = '11111111-1111-4111-8111-111111111111', COMPANY = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', TOKEN = 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJzeW50aGV0aWMifQ.c3ludGhldGlj';
const ENV = { SUPABASE_URL: 'https://encar-list-fixture.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'fixture-public-key' };
function auth(t) {
  const original = globalThis.fetch; t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async url => { const u = new URL(url); if (u.pathname === '/auth/v1/user') return respond({ id: USER }); if (u.pathname === '/rest/v1/zc_members') return respond([{ user_id: USER, company_id: COMPANY, role: 'dealer', active: true }]); throw Error('Unexpected network ' + u.origin); };
}
const call = (handler, body) => handler({ request: new Request('https://snote.example/api/encar-id', { method: 'POST', headers: { Origin: 'https://snote.example', 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json', Authorization: 'Bearer ' + TOKEN }, body: JSON.stringify(body) }), env: ENV });

test('handler: hints go to the list route first; found returns provider encar', async t => {
  auth(t); const seen = [];
  const handler = createEncarIdHandler({ listLookup: async options => { seen.push(options); return { status: 'found', plate: PLATE3, id: '800000001', provider: 'encar', sourceUrl: 'https://fem.encar.com/cars/detail/800000001' }; }, lookup: async () => { throw Error('fallback must not run'); } });
  const response = await call(handler, { plate: '123 가 4567', hints: { make: '기아', group: '스포티지', year: '2022', km: '51,234' } });
  assert.equal(response.status, 200); assert.deepEqual(await response.json(), { ok: true, status: 'found', plate: PLATE3, id: '800000001', provider: 'encar' });
  assert.deepEqual(seen[0].hints, HINTS); assert.equal(seen[0].plate, PLATE3);
});

test('handler: misses fall back to the unchanged route without hints; ambiguity blocks; no hints skip the list', async t => {
  auth(t); const lookups = [], lists = [];
  const fallback = async options => { lookups.push(options); return { status: 'found', plate: PLATE3, id: '43123456', provider: 'overseas', sourceUrl: 'https://encar.spb.ru/auto/43123456/' }; };
  let handler = createEncarIdHandler({ listLookup: async o => { lists.push(o); return { status: 'not_found', code: 'NOT_VERIFIED' }; }, lookup: fallback });
  let response = await call(handler, { plate: PLATE3, hints: HINTS });
  assert.equal((await response.json()).provider, 'overseas'); assert.equal(lookups.length, 1); assert.equal(Object.hasOwn(lookups[0], 'hints'), false);
  response = await call(handler, { plate: PLATE3 }); assert.equal(response.status, 200); assert.equal(lists.length, 1, 'Requests without hints keep the old path only');
  handler = createEncarIdHandler({ listLookup: async () => { throw Error('unexpected'); }, lookup: fallback });
  assert.equal((await (await call(handler, { plate: PLATE3, hints: HINTS })).json()).provider, 'overseas');
  handler = createEncarIdHandler({ listLookup: async () => ({ status: 'ambiguous', code: 'ENCAR_AMBIGUOUS' }), lookup: async () => { throw Error('fallback must not run'); } });
  response = await call(handler, { plate: PLATE3, hints: HINTS }); assert.equal(response.status, 409); assert.equal((await response.json()).code, 'ENCAR_AMBIGUOUS');
  handler = createEncarIdHandler({ listLookup: async () => ({ status: 'found', plate: PLATE3, id: '800000002', provider: 'encar', sourceUrl: 'https://example.invalid/800000002' }), lookup: fallback });
  response = await call(handler, { plate: PLATE3, hints: HINTS }); assert.equal(response.status, 422, 'A found result with a foreign source URL is rejected');
});

test('handler: malformed hints are 400; different hints never share a pending lookup', async t => {
  auth(t);
  const handler = createEncarIdHandler({ listLookup: async () => ({ status: 'not_found' }), lookup: async () => ({ status: 'not_found' }) });
  for (const hints of [{ plate: PLATE3 }, { km: -5 }, [], 'x']) assert.equal((await call(handler, { plate: PLATE3, hints })).status, 400);
  const started = []; let release; const gate = new Promise(resolve => { release = resolve; });
  const pending = createEncarIdHandler({ listLookup: async o => { started.push(o.hints.km); await gate; return { status: 'found', plate: PLATE3, id: o.hints.km === 51234 ? '810000001' : '810000002', provider: 'encar', sourceUrl: 'https://fem.encar.com/cars/detail/' + (o.hints.km === 51234 ? '810000001' : '810000002') }; }, lookup: async () => ({ status: 'not_found' }) });
  const a = call(pending, { plate: PLATE3, hints: HINTS }), b = call(pending, { plate: PLATE3, hints: { ...HINTS, km: 90000 } });
  while (started.length < 2) await new Promise(resolve => setTimeout(resolve, 5));
  release(); const [ra, rb] = await Promise.all([a, b]);
  assert.equal((await ra.json()).id, '810000001'); assert.equal((await rb.json()).id, '810000002');
});

test('handler: diagnostic probe ignores the list route', async t => {
  auth(t); let listed = 0;
  const handler = createEncarIdHandler({ listLookup: async () => { listed++; return { status: 'not_found' }; }, probe: async () => ({ code: 'SEARCH_NO_CANDIDATE', stage: 'search', counts: { searchRequests: 0, searchResults: 0, candidateIds: 0, nativeRequests: 0, verifiedIds: 0 } }) });
  const response = await call(handler, { plate: PLATE3, diagnostic: 'simple', hints: HINTS });
  assert.equal(response.status, 200); assert.equal((await response.json()).status, 'diagnostic'); assert.equal(listed, 0);
});
