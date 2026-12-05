import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { probeSimpleEncarLookup } from '../functions/_shared/encar-id-simple.mjs';

// All HTTP, identities and credentials below are synthetic. No paid or native
// provider request is made by these tests.
const PLATE = '28오6877', OTHER = '12가3456', ID = '43123456', KEY = 'synthetic-simple-key';
const SEARCH = 'https://api.tavily.com/search', DETAIL = 'https://fem.encar.com/cars/detail/';
const DOMAINS = ['encar.com', 'encar.spb.ru', 'trust-encar.ru', 'encar.msk.ru', 'encar.cbg.ru', 'carsbat.com', 'deffcars.ru'];
const CODES = new Set(['FOUND', 'INVALID_PLATE', 'SEARCH_NOT_CONFIGURED', 'SEARCH_AUTH_FAILED', 'SEARCH_RATE_LIMITED', 'SEARCH_UNAVAILABLE', 'SEARCH_NO_CANDIDATE', 'ENCAR_ACCESS_BLOCKED', 'ENCAR_RATE_LIMITED', 'ENCAR_UNAVAILABLE', 'ENCAR_ID_UNVERIFIED', 'ENCAR_AMBIGUOUS', 'REQUEST_ABORTED', 'REQUEST_TIMEOUT']);
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const item = (id = ID, extras = {}) => ({ url: DETAIL + id, title: 'Synthetic vehicle', content: 'Vehicle ' + PLATE, ...extras });
const html = (id = ID, changes = {}, status = 200) => new Response('<html><title>Synthetic vehicle</title><script>window.__PRELOADED_STATE__ = ' + JSON.stringify({ cars: { base: { vehicleId: id, vehicleNo: PLATE, manage: { dummy: false }, advertisement: { status: 'ADVERTISE' }, ...changes } } }) + ';</script></html>', { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
function fixture({ searches = [[item()]], native = id => html(id) } = {}) {
  const calls = [], searchCalls = [], nativeCalls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options }); assert.equal(options.redirect, 'manual'); assert.equal(options.cache, 'no-store'); assert.equal(options.credentials, 'omit'); assert.equal(options.referrerPolicy, 'no-referrer');
    if (url === SEARCH) {
      assert.equal(options.method, 'POST'); assert.equal(options.headers.Authorization, 'Bearer ' + KEY); assert.equal(options.headers['Content-Type'], 'application/json');
      const body = JSON.parse(options.body); searchCalls.push(body); assert(searchCalls.length <= 2, 'At most two historical search requests');
      const reply = searches[searchCalls.length - 1] ?? [];
      return typeof reply === 'function' ? reply() : reply instanceof Response ? reply : Response.json({ results: reply });
    }
    const match = /^https:\/\/fem\.encar\.com\/cars\/detail\/([1-9][0-9]{5,11})$/u.exec(url);
    assert(match, 'Only a fixed native detail may be fetched; no external result URL or API'); assert.equal(options.method, 'GET'); assert.equal(options.headers.Authorization, undefined); assert.equal(options.headers.Accept, 'text/html');
    nativeCalls.push(match[1]); assert(nativeCalls.length <= 6, 'Global native request limit'); return native(match[1]);
  };
  return { calls, searchCalls, nativeCalls, fetchImpl };
}
const run = (f, options = {}) => probeSimpleEncarLookup({ plate: PLATE, env: { TAVILY_API_KEY: KEY }, fetchImpl: f.fetchImpl, ...options });
function safe(report) {
  assert(CODES.has(report.code)); assert(['configuration', 'search', 'verification', 'complete'].includes(report.stage));
  assert.deepEqual(Object.keys(report).sort(), ['code', 'stage', 'counts', ...(Object.hasOwn(report, 'upstreamStatus') ? ['upstreamStatus'] : []), ...(Object.hasOwn(report, 'id') ? ['id'] : [])].sort());
  assert.deepEqual(Object.keys(report.counts).sort(), ['searchRequests', 'searchResults', 'candidateIds', 'nativeRequests', 'verifiedIds'].sort());
  for (const [name, max] of Object.entries({ searchRequests: 2, searchResults: 16, candidateIds: 6, nativeRequests: 6, verifiedIds: 6 })) assert(Number.isInteger(report.counts[name]) && report.counts[name] >= 0 && report.counts[name] <= max);
  assert(report.counts.verifiedIds <= report.counts.nativeRequests && report.counts.nativeRequests <= report.counts.candidateIds);
  if (Object.hasOwn(report, 'upstreamStatus')) assert(Number.isInteger(report.upstreamStatus) && report.upstreamStatus >= 100 && report.upstreamStatus <= 599);
  if (report.code === 'FOUND') { assert.equal(report.stage, 'complete'); assert.equal(report.counts.verifiedIds, 1); assert(/^[1-9][0-9]{5,11}$/u.test(report.id)); } else assert.equal(Object.hasOwn(report, 'id'), false);
  for (const secret of [PLATE, OTHER, KEY, 'PRIVATE_SOURCE', 'https://', 'http://']) assert.equal(JSON.stringify(report).includes(secret), false);
  return report;
}

test('the original quoted global query is followed only by fixed native original-listing proof', async () => {
  const f = fixture(), report = safe(await run(f));
  assert.deepEqual(report, { code: 'FOUND', stage: 'complete', counts: { searchRequests: 1, searchResults: 1, candidateIds: 1, nativeRequests: 1, verifiedIds: 1 }, upstreamStatus: 200, id: ID });
  assert.deepEqual(f.searchCalls, [{ query: '"' + PLATE + '"', exact_match: true, search_depth: 'basic', max_results: 8, auto_parameters: false, include_answer: false, include_raw_content: false }]); assert.deepEqual(f.nativeCalls, [ID]);
});

test('a second unquoted restricted raw search runs only when the first has no verified native match', async () => {
  const f = fixture({ searches: [[], [{ url: 'https://gloar-data.com/en/lot/synthetic', raw_content: '# Vehicle\n\n' + PLATE + '\n\n[Source](' + DETAIL + ID + ')' }]] });
  const report = safe(await run(f)); assert.equal(report.code, 'FOUND'); assert.equal(report.counts.searchRequests, 2);
  assert.deepEqual(f.searchCalls[1], { query: PLATE, search_depth: 'basic', max_results: 8, auto_parameters: false, include_answer: false, include_raw_content: true, include_domains: DOMAINS });
  assert.equal(Object.hasOwn(f.searchCalls[1], 'exact_match'), false); assert.equal(Object.hasOwn(f.searchCalls[1], 'include_domains_mode'), false); assert.equal(f.searchCalls[1].query.includes('site:'), false);
});

test('a wrong first candidate can be replaced by a different fully verified candidate from query two', async () => {
  const otherId = '43999999', f = fixture({ searches: [[item(otherId)], [item()]], native: id => html(id, { vehicleNo: id === otherId ? OTHER : PLATE }) });
  const report = safe(await run(f)); assert.equal(report.code, 'FOUND'); assert.equal(report.id, ID); assert.deepEqual(report.counts, { searchRequests: 2, searchResults: 2, candidateIds: 2, nativeRequests: 2, verifiedIds: 1 });
});

test('historical explicit URL and lot-label hints never bypass native proof or fetch their own hosts', async () => {
  for (const record of [
    item(ID, { url: 'http://www.encar.com/dc/dc_cardetailview.do?carid=' + ID }),
    item(ID, { url: 'https://encar.spb.ru/auto/' + ID + '/' }),
    item(ID, { url: 'https://dealer.trust-encar.ru/auto/' + ID + '/' }),
    item(ID, { url: 'https://deffcars.ru/cars/encar_' + ID + '-synthetic' }),
    { url: 'https://carsbat.com/synthetic', content: 'Lot number: ' + ID },
    { url: 'https://encar.msk.ru/synthetic', content: 'Лот объявления: ' + ID },
    { url: 'https://gloar-data.com/en/lot/synthetic', content: PLATE + '\nEncar ID: ' + ID }
  ]) {
    const f = fixture({ searches: [[record]], native: id => html(id, { vehicleNo: OTHER }) }), report = safe(await run(f));
    assert.equal(report.code, 'ENCAR_ID_UNVERIFIED'); assert.deepEqual(f.nativeCalls, [ID]); assert.equal(report.counts.verifiedIds, 0);
  }
});

test('lookalike, credentialed, encoded, port, fragment and bare-number hints cannot create candidates', async () => {
  for (const record of [
    item(ID, { url: 'https://fem.encar.com.evil.invalid/cars/detail/' + ID }), item(ID, { url: 'https://user@fem.encar.com/cars/detail/' + ID }),
    item(ID, { url: 'https://fem.encar.com:443/cars/detail/' + ID }), item(ID, { url: DETAIL + '%34' + ID.slice(1) }), item(ID, { url: DETAIL + ID + '#hidden' }),
    item(ID, { url: 'https://fem.encar.com/cars/other/../detail/' + ID }), item(ID, { url: DETAIL + ID + '/unrecognized' }),
    { url: 'https://unknown.invalid/car/' + ID, content: PLATE + ' ' + ID }, { url: 'https://carsbat.com.evil.invalid/synthetic', content: 'Lot number: ' + ID },
    { url: 'https://unknown.invalid/synthetic', content: 'Encar ID: ' + ID }
  ]) {
    const f = fixture({ searches: [[record], []] }), report = safe(await run(f)); assert.equal(report.code, 'SEARCH_NO_CANDIDATE'); assert.equal(report.counts.candidateIds, 0); assert.equal(f.nativeCalls.length, 0);
  }
});

test('exact-plate result hints receive priority within the shared six-candidate budget', async () => {
  const irrelevant = Array.from({ length: 7 }, (_, i) => item(String(43999000 + i), { content: 'Different vehicle ' + OTHER }));
  const relevant = { url: 'https://gloar-data.com/en/lot/synthetic', content: PLATE + '\n[Source](' + DETAIL + ID + ')' };
  const f = fixture({ searches: [[...irrelevant, relevant]], native: id => html(id, { vehicleNo: id === ID ? PLATE : OTHER }) }), report = safe(await run(f));
  assert.equal(report.code, 'FOUND'); assert.equal(report.id, ID); assert.equal(report.counts.candidateIds, 6); assert.equal(report.counts.nativeRequests, 6); assert.equal(f.nativeCalls[0], ID);
});

test('global candidate exhaustion skips a useless second search and never exceeds three concurrent native reads', async () => {
  const records = Array.from({ length: 8 }, (_, i) => item(String(43999000 + i))); let active = 0, peak = 0;
  const f = fixture({ searches: [records], native: async id => { active++; peak = Math.max(peak, active); await setImmediate(); active--; return html(id, { vehicleNo: OTHER }); } }), report = safe(await run(f));
  assert.equal(report.code, 'ENCAR_ID_UNVERIFIED'); assert.deepEqual(report.counts, { searchRequests: 1, searchResults: 8, candidateIds: 6, nativeRequests: 6, verifiedIds: 0 }); assert.equal(peak, 3); assert.equal(new Set(f.nativeCalls).size, 6);
});

test('duplicate candidate IDs across both searches are visited only once', async () => {
  const second = '43999999', f = fixture({ searches: [[item(), item()], [item(), item(second)]], native: id => html(id, { vehicleNo: OTHER }) }), report = safe(await run(f));
  assert.equal(report.code, 'ENCAR_ID_UNVERIFIED'); assert.deepEqual(f.nativeCalls, [ID, second]); assert.equal(report.counts.searchRequests, 2); assert.equal(report.counts.candidateIds, 2);
});

test('only exact native ID, full plate, non-dummy and active advertisement state can produce FOUND', async () => {
  for (const changes of [{ vehicleNo: OTHER }, { vehicleId: '43999999' }, { manage: { dummy: true } }, { advertisement: { status: 'SOLD' } }, { advertisement: { status: 'UNKNOWN' } }, { advertisement: null }]) {
    const f = fixture({ native: id => html(id, changes) }), report = safe(await run(f)); assert.equal(report.code, 'ENCAR_ID_UNVERIFIED'); assert.equal(report.counts.verifiedIds, 0); assert.equal(report.upstreamStatus, 200);
  }
  for (const body of ['<html>PRIVATE_SOURCE ' + PLATE + ' ' + ID + '</html>', '<script>window.__PRELOADED_STATE__=notJSON;</script>']) {
    const f = fixture({ native: () => new Response(body, { headers: { 'Content-Type': 'text/html' } }) }); assert.equal(safe(await run(f)).code, 'ENCAR_ID_UNVERIFIED');
  }
});

test('multiple independently verified original IDs are reported as ambiguous without choosing an ID', async () => {
  const f = fixture({ searches: [[item(), item('43999999')]] }), report = safe(await run(f)); assert.equal(report.code, 'ENCAR_AMBIGUOUS'); assert.equal(report.stage, 'verification'); assert.equal(report.counts.verifiedIds, 2); assert.equal(Object.hasOwn(report, 'upstreamStatus'), false);
});

test('successful native HTTP status is observed rather than hardcoded', async () => {
  const f = fixture({ native: id => html(id, {}, 206) }), report = safe(await run(f)); assert.equal(report.code, 'FOUND'); assert.equal(report.upstreamStatus, 206);
});

test('native access and rate restrictions stop new native work and a second search', async () => {
  for (const [status, code] of [[403, 'ENCAR_ACCESS_BLOCKED'], [429, 'ENCAR_RATE_LIMITED']]) {
    const f = fixture({ searches: [Array.from({ length: 6 }, (_, i) => item(String(43999000 + i)))], native: () => new Response('PRIVATE_SOURCE', { status }) }), report = safe(await run(f));
    assert.equal(report.code, code); assert.equal(report.upstreamStatus, status); assert.equal(report.counts.searchRequests, 1); assert(report.counts.nativeRequests >= 1 && report.counts.nativeRequests <= 3); assert.equal(report.counts.verifiedIds, 0);
  }
  const f = fixture({ native: () => new Response('<title>Just a moment...</title>', { headers: { 'Content-Type': 'text/html' } }) }), report = safe(await run(f)); assert.equal(report.code, 'ENCAR_ACCESS_BLOCKED'); assert.equal(report.counts.searchRequests, 1);
});

test('a native restriction remains a failure even if another already in-flight candidate verifies', async () => {
  const f = fixture({ searches: [[item(), item('43999999')]], native: id => id === ID ? html(id) : new Response('PRIVATE_SOURCE', { status: 429 }) }), report = safe(await run(f));
  assert.equal(report.code, 'ENCAR_RATE_LIMITED'); assert.equal(report.counts.verifiedIds, 1); assert.equal(Object.hasOwn(report, 'id'), false); assert.equal(report.counts.searchRequests, 1);
});

test('Tavily authentication, quota and other HTTP failures are observed once without fallback retries', async () => {
  for (const [status, code] of [[401, 'SEARCH_AUTH_FAILED'], [403, 'SEARCH_AUTH_FAILED'], [429, 'SEARCH_RATE_LIMITED'], [432, 'SEARCH_RATE_LIMITED'], [433, 'SEARCH_RATE_LIMITED'], [434, 'SEARCH_RATE_LIMITED'], [400, 'SEARCH_UNAVAILABLE'], [422, 'SEARCH_UNAVAILABLE'], [500, 'SEARCH_UNAVAILABLE']]) {
    const f = fixture({ searches: [new Response('PRIVATE_SOURCE ' + KEY, { status })] }), report = safe(await run(f)); assert.equal(report.code, code); assert.equal(report.upstreamStatus, status); assert.equal(report.stage, 'search'); assert.equal(f.calls.length, 1);
  }
});

test('JSON schema, MIME, declared and streamed byte limits fail safely without a second query', async () => {
  const responses = [
    new Response('{broken PRIVATE_SOURCE', { headers: { 'Content-Type': 'application/json' } }), new Response('{}', { headers: { 'Content-Type': 'text/html' } }),
    new Response('{}', { headers: { 'Content-Type': 'application/json', 'Content-Length': String(512 * 1024 + 1) } }), Response.json({ results: [], padding: 'x'.repeat(512 * 1024) }),
    Response.json({ results: Array.from({ length: 9 }, () => item()) }), Response.json({ PRIVATE_SOURCE: KEY })
  ];
  for (const response of responses) { const f = fixture({ searches: [response] }), report = safe(await run(f)); assert.equal(report.code, 'SEARCH_UNAVAILABLE'); assert.equal(report.upstreamStatus, 200); assert.equal(f.calls.length, 1); }
});

test('native HTML size, MIME, redirects and missing pages cannot become a verified ID', async () => {
  for (const response of [
    new Response('PRIVATE_SOURCE', { headers: { 'Content-Type': 'text/html', 'Content-Length': String(3 * 1024 * 1024 + 1) } }), new Response('x'.repeat(3 * 1024 * 1024 + 1), { headers: { 'Content-Type': 'text/html' } }),
    new Response('{}', { headers: { 'Content-Type': 'application/json' } }), new Response(null, { status: 302, headers: { Location: 'https://PRIVATE_SOURCE.invalid' } }), new Response(null, { status: 404 })
  ]) {
    const f = fixture({ native: () => response }), report = safe(await run(f)); assert(['ENCAR_UNAVAILABLE', 'ENCAR_ID_UNVERIFIED'].includes(report.code)); assert.equal(report.counts.verifiedIds, 0); assert.equal(f.nativeCalls.length, 1); assert.equal(f.calls.length, 3);
  }
});

test('invalid plate, missing key and pre-aborted calls perform no external work', async () => {
  const f = fixture();
  assert.equal(safe(await run(f, { plate: 'not a plate' })).code, 'INVALID_PLATE');
  for (const key of [undefined, '', ' \n ', 'private key', 'x'.repeat(4097)]) assert.equal(safe(await run(f, { env: { TAVILY_API_KEY: key } })).code, 'SEARCH_NOT_CONFIGURED');
  const controller = new AbortController(); controller.abort(); assert.equal(safe(await run(f, { signal: controller.signal })).code, 'REQUEST_ABORTED'); assert.equal(f.calls.length, 0);
});

test('network exceptions never leak keys, URLs, plate or private messages into reports', async () => {
  const report = safe(await probeSimpleEncarLookup({ plate: PLATE, env: { TAVILY_API_KEY: KEY }, fetchImpl: () => { throw Error('PRIVATE_SOURCE ' + KEY + ' ' + PLATE + ' https://private.invalid'); } }));
  assert.equal(report.code, 'SEARCH_UNAVAILABLE'); assert.equal(Object.hasOwn(report, 'upstreamStatus'), false);
});

test('the eight-second search limit settles an uncooperative fetch', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const started = deferred(), late = deferred(), f = fixture({ searches: [() => { started.resolve(); return late.promise; }] });
  const pending = run(f); await started.promise; t.mock.timers.tick(8000); const report = safe(await pending); assert.equal(report.code, 'SEARCH_UNAVAILABLE'); assert.equal(f.calls.length, 1); late.resolve(Response.json({ results: [item()] })); await setImmediate();
});

test('the five-second native deadline cancels a body reader and preserves the observed HTTP status', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const started = deferred(), body = deferred(); let cancelled = 0, released = 0;
  const f = fixture({ native: () => ({ ok: true, status: 200, headers: new Headers({ 'Content-Type': 'text/html' }), body: { getReader: () => ({ read: () => { started.resolve(); return body.promise; }, cancel: async () => { cancelled++; }, releaseLock: () => { released++; } }) } }) });
  const pending = run(f); await started.promise; t.mock.timers.tick(5000); const report = safe(await pending); assert.equal(report.code, 'ENCAR_UNAVAILABLE'); assert.equal(report.upstreamStatus, 200); assert(cancelled >= 1); assert.equal(released, 1); assert.equal(f.nativeCalls.length, 1); body.resolve({ done: true });
});

test('caller cancellation during search or native verification ignores late successful responses', async () => {
  for (const phase of ['search', 'native']) {
    const controller = new AbortController(), started = deferred(), late = deferred();
    const f = fixture(phase === 'search' ? { searches: [() => { started.resolve(); return late.promise; }] } : { native: () => { started.resolve(); return late.promise; } });
    const pending = run(f, { signal: controller.signal }); await started.promise; controller.abort(); const report = safe(await pending); assert.equal(report.code, 'REQUEST_ABORTED'); assert.equal(report.stage, phase === 'search' ? 'search' : 'verification');
    late.resolve(phase === 'search' ? Response.json({ results: [item()] }) : html()); await setImmediate(); assert.equal(report.counts.verifiedIds, 0); assert.equal(f.searchCalls.length, 1);
  }
});

test('a synchronously aborted rejected body read is handled and released', async () => {
  const controller = new AbortController(); let released = 0;
  const f = fixture({ native: () => ({ ok: true, status: 200, headers: new Headers({ 'Content-Type': 'text/html' }), body: { getReader: () => ({ read: () => { controller.abort(); return Promise.reject(Error('PRIVATE_SOURCE')); }, cancel: async () => {}, releaseLock: () => { released++; } }) } }) });
  const report = safe(await run(f, { signal: controller.signal })); assert.equal(report.code, 'REQUEST_ABORTED'); assert.equal(released, 1); await setImmediate();
});

test('the overall forty-five-second guard cannot produce a late FOUND result', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const started = deferred(), late = deferred(), f = fixture({ searches: [() => { started.resolve(); return late.promise; }] });
  const pending = run(f); await started.promise; t.mock.timers.tick(45000); const report = safe(await pending); assert.equal(report.code, 'REQUEST_TIMEOUT'); assert.equal(f.calls.length, 1); late.resolve(Response.json({ results: [item()] })); await setImmediate();
});
