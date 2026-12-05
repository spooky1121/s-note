import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { probeSimpleEncarLookup, findSimpleEncarAdvertisement, simpleLookupConfigured, officialIdentityUrl } from '../functions/_shared/encar-id-simple.mjs';

// All HTTP, identities and credentials below are synthetic. No paid or native
// provider request is made by these tests.
const PLATE = '28오6877', OTHER = '12가3456', ID = '43123456', KEY = 'synthetic-simple-key';
const SEARCH = 'https://api.tavily.com/search', DETAIL = 'https://fem.encar.com/cars/detail/';
const DOMAINS = ['encar.com', 'encar.spb.ru', 'trust-encar.ru', 'encar.msk.ru', 'encar.cbg.ru', 'carsbat.com', 'deffcars.ru'];
const CODES = new Set(['FOUND', 'INVALID_PLATE', 'SEARCH_NOT_CONFIGURED', 'SEARCH_AUTH_FAILED', 'SEARCH_RATE_LIMITED', 'SEARCH_UNAVAILABLE', 'SEARCH_NO_CANDIDATE', 'ENCAR_ACCESS_BLOCKED', 'ENCAR_RATE_LIMITED', 'ENCAR_UNAVAILABLE', 'ENCAR_ID_UNVERIFIED', 'ENCAR_AMBIGUOUS', 'REQUEST_ABORTED', 'REQUEST_TIMEOUT']);
const CHECK_CODES = new Set(['FOUND', 'ENCAR_ID_MISMATCH', 'ENCAR_PLATE_MISMATCH', 'ENCAR_DUMMY', 'ENCAR_NOT_ADVERTISING', 'ENCAR_STATUS_UNVERIFIED', 'ENCAR_STATE_MISSING', 'ENCAR_ACCESS_BLOCKED', 'ENCAR_RATE_LIMITED', 'ENCAR_UNAVAILABLE']);
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const item = (id = ID, extras = {}) => ({ url: DETAIL + id, title: 'Synthetic vehicle', content: 'Vehicle ' + PLATE, ...extras });
const photo = (id = ID, folder = '05', index = '002') => 'https://ci.encar.com/carpicture' + folder + '/pic' + id.slice(0, 4) + '/' + id + '_' + index + '.jpg';
const rawItem = raw_content => ({ url: 'https://synthetic-vendor.invalid/car/synthetic', title: 'Synthetic vehicle', raw_content });
const gallery = (id = ID, plate = PLATE, folder = '05') => '# Synthetic vehicle\n\n' + plate + '\n\n![Vehicle photo](' + photo(id, folder) + ')';
const payload = (id = ID, changes = {}) => ({ vehicleId: id, vehicleNo: PLATE, manage: { dummy: false }, advertisement: { status: 'ADVERTISE' }, ...changes });
const vehicle = (id = ID, changes = {}, status = 200) => Response.json(payload(id, changes), { status });
function fixture({ searches = [[item()]], native = id => vehicle(id) } = {}) {
  const calls = [], searchCalls = [], nativeCalls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options }); assert.equal(options.redirect, 'manual'); assert.equal(options.cache, 'no-store'); assert.equal(options.credentials, 'omit'); assert.equal(options.referrerPolicy, 'no-referrer');
    if (url === SEARCH) {
      assert.equal(options.method, 'POST'); assert.equal(options.headers.Authorization, 'Bearer ' + KEY); assert.equal(options.headers['Content-Type'], 'application/json');
      const body = JSON.parse(options.body); searchCalls.push(body); assert(searchCalls.length <= 2, 'At most two historical search requests');
      const reply = searches[searchCalls.length - 1] ?? [];
      return typeof reply === 'function' ? reply() : reply instanceof Response ? reply : Response.json({ results: reply });
    }
    const match = /^https:\/\/api\.encar\.com\/v1\/readside\/vehicle\/([1-9][0-9]{5,11})\?include=MANAGE,SPEC,CONDITION,ADVERTISEMENT$/u.exec(url);
    assert(match, 'Only the fixed published official identity endpoint may be fetched'); assert.equal(url, officialIdentityUrl(match[1])); assert.equal(options.method, 'GET'); assert.deepEqual(options.headers, { Accept: 'application/json' });
    nativeCalls.push(match[1]); assert(nativeCalls.length <= 6, 'Global native request limit'); return native(match[1]);
  };
  return { calls, searchCalls, nativeCalls, fetchImpl };
}
const run = (f, options = {}) => probeSimpleEncarLookup({ plate: PLATE, env: { TAVILY_API_KEY: KEY }, fetchImpl: f.fetchImpl, ...options });
function safe(report) {
  assert(CODES.has(report.code)); assert(['configuration', 'search', 'verification', 'complete'].includes(report.stage));
  assert.deepEqual(Object.keys(report).sort(), ['code', 'stage', 'counts', 'checks', ...(Object.hasOwn(report, 'upstreamStatus') ? ['upstreamStatus'] : []), ...(Object.hasOwn(report, 'id') ? ['id'] : [])].sort());
  assert.deepEqual(Object.keys(report.counts).sort(), ['searchRequests', 'searchResults', 'candidateIds', 'nativeRequests', 'verifiedIds'].sort());
  for (const [name, max] of Object.entries({ searchRequests: 2, searchResults: 16, candidateIds: 6, nativeRequests: 6, verifiedIds: 6 })) assert(Number.isInteger(report.counts[name]) && report.counts[name] >= 0 && report.counts[name] <= max);
  assert(report.counts.verifiedIds <= report.counts.nativeRequests && report.counts.nativeRequests <= report.counts.candidateIds);
  assert(Array.isArray(report.checks) && report.checks.length <= 6 && report.checks.length <= report.counts.nativeRequests); assert.equal(new Set(report.checks.map(value => value.id)).size, report.checks.length);
  for (const check of report.checks) {
    assert.deepEqual(Object.keys(check).sort(), ['id', 'code', 'stateShape', 'preloadedMarker', 'nextDataMarker', ...(Object.hasOwn(check, 'upstreamStatus') ? ['upstreamStatus'] : [])].sort());
    assert(/^[1-9][0-9]{5,11}$/u.test(check.id)); assert(CHECK_CODES.has(check.code)); assert.equal(typeof check.preloadedMarker, 'boolean'); assert.equal(typeof check.nextDataMarker, 'boolean');
    assert(['official_json', 'missing'].includes(check.stateShape)); assert.equal(check.preloadedMarker, false); assert.equal(check.nextDataMarker, false);
    if (check.code === 'FOUND') assert.equal(check.stateShape, 'official_json');
    if (Object.hasOwn(check, 'upstreamStatus')) assert(Number.isInteger(check.upstreamStatus) && check.upstreamStatus >= 100 && check.upstreamStatus <= 599);
  }
  assert.equal(report.counts.verifiedIds, report.checks.filter(value => value.code === 'FOUND').length);
  if (Object.hasOwn(report, 'upstreamStatus')) assert(Number.isInteger(report.upstreamStatus) && report.upstreamStatus >= 100 && report.upstreamStatus <= 599);
  if (report.code === 'FOUND') { assert.equal(report.stage, 'complete'); assert.equal(report.counts.verifiedIds, 1); assert(/^[1-9][0-9]{5,11}$/u.test(report.id)); } else assert.equal(Object.hasOwn(report, 'id'), false);
  for (const secret of [PLATE, OTHER, KEY, 'PRIVATE_SOURCE', 'https://', 'http://']) assert.equal(JSON.stringify(report).includes(secret), false);
  return report;
}

test('the original quoted global query is followed only by fixed native original-listing proof', async () => {
  const f = fixture(), report = safe(await run(f));
  assert.deepEqual(report, { code: 'FOUND', stage: 'complete', counts: { searchRequests: 1, searchResults: 1, candidateIds: 1, nativeRequests: 1, verifiedIds: 1 }, checks: [{ id: ID, code: 'FOUND', upstreamStatus: 200, stateShape: 'official_json', preloadedMarker: false, nextDataMarker: false }], upstreamStatus: 200, id: ID });
  assert.deepEqual(f.searchCalls, [{ query: '"' + PLATE + '"', exact_match: true, search_depth: 'basic', max_results: 8, auto_parameters: false, include_answer: false, include_raw_content: true }]); assert.deepEqual(f.nativeCalls, [ID]);
});

test('a second unquoted restricted raw search runs only when the first has no verified native match', async () => {
  const f = fixture({ searches: [[], [{ url: 'https://gloar-data.com/en/lot/synthetic', raw_content: '# Vehicle\n\n' + PLATE + '\n\n[Source](' + DETAIL + ID + ')' }]] });
  const report = safe(await run(f)); assert.equal(report.code, 'FOUND'); assert.equal(report.counts.searchRequests, 2);
  assert.deepEqual(f.searchCalls[1], { query: PLATE, search_depth: 'basic', max_results: 8, auto_parameters: false, include_answer: false, include_raw_content: true, include_domains: DOMAINS });
  assert.equal(Object.hasOwn(f.searchCalls[1], 'exact_match'), false); assert.equal(Object.hasOwn(f.searchCalls[1], 'include_domains_mode'), false); assert.equal(f.searchCalls[1].query.includes('site:'), false);
});

test('official CI galleries on plain primary plate records provide generic hints requiring native proof', async () => {
  for (const [id, folder] of [[ID, '05'], ['54987654', '02']]) {
    const f = fixture({ searches: [[rawItem(gallery(id, PLATE, folder))]] }), report = safe(await run(f));
    assert.equal(report.code, 'FOUND'); assert.equal(report.id, id); assert.deepEqual(f.nativeCalls, [id]); assert.equal(f.calls.length, 2);
    assert.equal(report.checks[0].code, 'FOUND'); assert.equal(report.checks[0].id, id);
  }
});

test('primary gallery images preceding the first heading and duplicate photo/source hints use one native ID', async () => {
  for (const raw of [
    '![Vehicle photo](' + photo() + ')\n\n# Synthetic vehicle\n\n' + PLATE,
    '# Synthetic vehicle\n\n' + PLATE + '\n\n![Vehicle photo](' + photo() + '?cg=Center&ch=653&cw=1160&impolicy=heightRate&rh=653)',
    gallery() + '\n\n![Second photo](' + photo(ID, '05', '027') + ')\n\n[Source](' + DETAIL + ID + ')'
  ]) {
    const f = fixture({ searches: [[rawItem(raw)]] }), report = safe(await run(f)); assert.equal(report.code, 'FOUND'); assert.equal(report.counts.candidateIds, 1); assert.equal(report.counts.nativeRequests, 1); assert.equal(report.checks.length, 1);
  }
});

test('CI hints require the sole requested plate in plain retained raw primary text', async () => {
  const image = '![Vehicle photo](' + photo() + ')';
  for (const record of [
    { ...rawItem('# Vehicle\n\n' + image), title: PLATE, content: PLATE },
    rawItem('# Vehicle\n\n![' + PLATE + '](' + photo() + ')'), rawItem('# Vehicle\n\n![' + PLATE + '][hero]\n\n[hero]: ' + photo()),
    rawItem('# Vehicle\n\n![\n' + PLATE + '\n](' + photo() + ')'), rawItem('# Vehicle\n\n![caption [nested] ' + PLATE + '](' + photo() + ')'),
    rawItem('# Vehicle\n\n![caption [nested]\n' + PLATE + '\n][hero]\n\n[hero]: ' + photo()),
    rawItem('# Vehicle\n\n28![Vehicle photo](' + photo() + ')오6877'), rawItem('# Vehicle\n\n28`example`오6877\n\n' + image), rawItem('# Vehicle\n\n28<!-- example -->오6877\n\n' + image),
    rawItem('# Vehicle\n\nhttps://synthetic-vendor.invalid/car/' + PLATE + '\n\n' + image),
    rawItem('# Vehicle\n\n`' + PLATE + '`\n\n' + image), rawItem('# Vehicle\n\n```example\n' + PLATE + '\n' + image + '\n```'),
    rawItem('# Vehicle\n\n    ' + PLATE + '\n    ' + image), rawItem('# Vehicle\n\n' + PLATE + '\n    ' + image),
    rawItem('# Vehicle\n\n<!-- ' + PLATE + '\n' + image + ' -->'), rawItem('# Vehicle\n\n<!-- ' + PLATE + '\n' + image),
    rawItem('# Vehicle\n\n' + PLATE + '\n<div hidden>' + image + '</div>'),
    rawItem('# Vehicle\n\n' + PLATE + '\n\n## Similar vehicles in stock\n\n' + image),
    rawItem('# Vehicle\n\n' + PLATE + '\n\n# Other vehicle\n\n' + image),
    rawItem(gallery(ID, OTHER)), rawItem('# Vehicle\n\n' + PLATE + '\n\n' + OTHER + '\n\n' + image),
    rawItem('# Vehicle\n\n' + OTHER + '\n\n## Registration\n\nLicense plate: ' + PLATE + '\n\n' + image),
    rawItem('# Vehicle\n\nLicense plate: ' + PLATE + '\n\n## Dealer note\n\n' + OTHER + '\n\n' + image)
  ]) {
    const f = fixture({ searches: [[record], []] }), report = safe(await run(f)); assert.equal(report.code, 'SEARCH_NO_CANDIDATE'); assert.equal(report.counts.candidateIds, 0); assert.equal(report.checks.length, 0); assert.equal(f.nativeCalls.length, 0);
  }
});

test('repeated primary plates are allowed while related vehicle plates and images remain excluded', async () => {
  const raw = gallery() + '\n\n## Registration\n\nLicense plate: ' + PLATE + '\n\n## Similar vehicles\n\n' + OTHER + '\n\n![Other vehicle](' + photo('54987654') + ')';
  const f = fixture({ searches: [[rawItem(raw)]] }), report = safe(await run(f)); assert.equal(report.code, 'FOUND'); assert.deepEqual(f.nativeCalls, [ID]); assert.equal(report.counts.candidateIds, 1);
});

test('CI host, path, bucket and image syntax are strict and never become direct proof', async () => {
  for (const url of [
    photo().replace('ci.encar.com', 'ci.encar.com.evil.invalid'), photo().replace('ci.encar.com', 'images.ci.encar.com'), photo().replace('ci.encar.com', 'ｃｉ.ｅｎｃａｒ.com'), photo().replace('https:', 'http:'),
    photo().replace('ci.encar.com', 'user@ci.encar.com'), photo().replace('ci.encar.com', 'ci.encar.com:443'), photo() + '#image',
    photo().replace('/pic4312/', '/pic9999/'), photo().replace('/' + ID + '_', '/%34' + ID.slice(1) + '_'), photo().replace('.jpg', '.png'),
    photo().replace('_002', '_2'), photo().replace('carpicture05', 'carpicture005'), photo().replace('/carpicture05/', '/other/carpicture05/')
  ]) {
    const f = fixture({ searches: [[rawItem('# Vehicle\n\n' + PLATE + '\n\n![Vehicle photo](' + url + ')')], []] }), report = safe(await run(f)); assert.equal(report.code, 'SEARCH_NO_CANDIDATE'); assert.equal(report.counts.candidateIds, 0);
  }
  for (const [changes, code] of [[{ vehicleNo: OTHER }, 'ENCAR_PLATE_MISMATCH'], [{ vehicleId: '54987654' }, 'ENCAR_ID_MISMATCH'], [{ manage: { dummy: true } }, 'ENCAR_DUMMY'], [{ advertisement: { status: 'SOLD' } }, 'ENCAR_NOT_ADVERTISING']]) {
    const f = fixture({ searches: [[rawItem(gallery())]], native: id => vehicle(id, changes) }), report = safe(await run(f)); assert.equal(report.code, 'ENCAR_ID_UNVERIFIED'); assert.equal(report.checks[0].code, code); assert.equal(Object.hasOwn(report, 'id'), false);
  }
});

test('a late matching CI gallery outranks unrelated hints without exceeding the six-candidate cap', async () => {
  const irrelevant = Array.from({ length: 7 }, (_, i) => item(String(43999000 + i), { content: OTHER }));
  const f = fixture({ searches: [[...irrelevant, rawItem(gallery())]], native: id => vehicle(id, { vehicleNo: id === ID ? PLATE : OTHER }) }), report = safe(await run(f));
  assert.equal(report.code, 'FOUND'); assert.equal(report.id, ID); assert.equal(f.nativeCalls[0], ID); assert.equal(report.counts.candidateIds, 6); assert.equal(report.checks.length, 6);
});

test('a wrong first candidate can be replaced by a different fully verified candidate from query two', async () => {
  const otherId = '43999999', f = fixture({ searches: [[item(otherId)], [item()]], native: id => vehicle(id, { vehicleNo: id === otherId ? OTHER : PLATE }) });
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
    const f = fixture({ searches: [[record]], native: id => vehicle(id, { vehicleNo: OTHER }) }), report = safe(await run(f));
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
  const f = fixture({ searches: [[...irrelevant, relevant]], native: id => vehicle(id, { vehicleNo: id === ID ? PLATE : OTHER }) }), report = safe(await run(f));
  assert.equal(report.code, 'FOUND'); assert.equal(report.id, ID); assert.equal(report.counts.candidateIds, 6); assert.equal(report.counts.nativeRequests, 6); assert.equal(f.nativeCalls[0], ID);
});

test('global candidate exhaustion skips a useless second search and never exceeds three concurrent native reads', async () => {
  const records = Array.from({ length: 8 }, (_, i) => item(String(43999000 + i))); let active = 0, peak = 0;
  const f = fixture({ searches: [records], native: async id => { active++; peak = Math.max(peak, active); await setImmediate(); active--; return vehicle(id, { vehicleNo: OTHER }); } }), report = safe(await run(f));
  assert.equal(report.code, 'ENCAR_ID_UNVERIFIED'); assert.deepEqual(report.counts, { searchRequests: 1, searchResults: 8, candidateIds: 6, nativeRequests: 6, verifiedIds: 0 }); assert.equal(peak, 3); assert.equal(new Set(f.nativeCalls).size, 6);
});

test('duplicate candidate IDs across both searches are visited only once', async () => {
  const second = '43999999', f = fixture({ searches: [[item(), item()], [item(), item(second)]], native: id => vehicle(id, { vehicleNo: OTHER }) }), report = safe(await run(f));
  assert.equal(report.code, 'ENCAR_ID_UNVERIFIED'); assert.deepEqual(f.nativeCalls, [ID, second]); assert.equal(report.counts.searchRequests, 2); assert.equal(report.counts.candidateIds, 2);
});

test('only exact native ID, full plate, non-dummy and active advertisement state can produce FOUND', async () => {
  for (const [changes, code] of [[{ vehicleNo: OTHER }, 'ENCAR_PLATE_MISMATCH'], [{ vehicleId: '43999999' }, 'ENCAR_ID_MISMATCH'], [{ manage: { dummy: true } }, 'ENCAR_DUMMY'], [{ advertisement: { status: 'SOLD' } }, 'ENCAR_NOT_ADVERTISING'], [{ advertisement: { status: 'UNKNOWN' } }, 'ENCAR_STATUS_UNVERIFIED'], [{ advertisement: null }, 'ENCAR_STATE_MISSING']]) {
    const f = fixture({ native: id => vehicle(id, changes) }), report = safe(await run(f)); assert.equal(report.code, 'ENCAR_ID_UNVERIFIED'); assert.equal(report.counts.verifiedIds, 0); assert.equal(report.upstreamStatus, 200);
    assert.equal(report.checks[0].code, code); assert.equal(report.checks[0].stateShape, 'official_json');
  }
  for (const body of ['<html>PRIVATE_SOURCE ' + PLATE + ' ' + ID + '</html>', '<script>window.__PRELOADED_STATE__=notJSON;</script>']) {
    const f = fixture({ native: () => new Response(body, { headers: { 'Content-Type': 'text/html' } }) }); const report = safe(await run(f)); assert.equal(report.code, 'ENCAR_UNAVAILABLE'); assert.equal(report.checks[0].code, 'ENCAR_UNAVAILABLE');
  }
});

test('official JSON types and own false dummy state are required without coercion or nested-state fallback', async () => {
  for (const changes of [
    { vehicleId: true }, { vehicleId: [ID] }, { vehicleId: '0' + ID }, { vehicleId: Number.MAX_SAFE_INTEGER + 1 },
    { vehicleNo: [PLATE] }, { vehicleNo: { value: PLATE } }, { vehicleNo: null },
    { manage: undefined }, { manage: null }, { manage: [] }, { manage: {} }, { manage: { dummy: 'false' } }, { manage: { dummy: 0 } }, { manage: { dummy: null } },
    { advertisement: undefined }, { advertisement: [] }, { advertisement: {} }, { advertisement: { status: ['ADVERTISE'] } }, { advertisement: { status: true } }
  ]) {
    const f = fixture({ native: id => vehicle(id, changes) }), report = safe(await run(f)); assert.equal(report.code, 'ENCAR_ID_UNVERIFIED'); assert.equal(report.counts.verifiedIds, 0); assert.equal(report.checks[0].stateShape, 'official_json');
  }
  for (const data of [null, [], true, ID, {}, { data: payload() }, { cars: { base: payload() } }, { props: { pageProps: { vehicle: payload() } } }]) {
    const f = fixture({ native: () => Response.json(data) }), report = safe(await run(f)); assert.equal(report.code, 'ENCAR_ID_UNVERIFIED'); assert.equal(report.checks[0].code, 'ENCAR_STATE_MISSING');
  }
  for (const id of [ID, Number(ID)]) { const f = fixture({ native: candidate => vehicle(candidate, { vehicleId: id }) }), report = safe(await run(f)); assert.equal(report.code, 'FOUND'); assert.equal(report.id, ID); }
});

test('official identity diagnostic priority is stable and HTML state is never an alternate proof source', async () => {
  for (const [changes, code] of [
    [{ vehicleId: '54987654', vehicleNo: OTHER, manage: { dummy: true }, advertisement: { status: 'SOLD' } }, 'ENCAR_ID_MISMATCH'],
    [{ vehicleNo: OTHER, manage: { dummy: true }, advertisement: { status: 'SOLD' } }, 'ENCAR_PLATE_MISMATCH'],
    [{ manage: { dummy: true }, advertisement: { status: 'SOLD' } }, 'ENCAR_DUMMY']
  ]) { const f = fixture({ native: id => vehicle(id, changes) }), report = safe(await run(f)); assert.equal(report.checks[0].code, code); }
  for (const body of [
    '<script>window.__PRELOADED_STATE__=' + JSON.stringify({ cars: { base: payload() } }) + ';</script>',
    '<script id="__NEXT_DATA__">' + JSON.stringify({ props: { pageProps: { vehicle: payload() } } }) + '</script>',
    '<title>Just a moment...</title>', JSON.stringify(payload()) + '<script>PRIVATE_SOURCE</script>'
  ]) {
    const f = fixture({ native: () => new Response(body, { headers: { 'Content-Type': 'text/html' } }) }), report = safe(await run(f));
    assert.equal(report.code, 'ENCAR_UNAVAILABLE'); assert.equal(report.checks[0].code, 'ENCAR_UNAVAILABLE'); assert.equal(report.checks[0].stateShape, 'missing'); assert.equal(report.counts.verifiedIds, 0);
  }
});

test('multiple independently verified original IDs are reported as ambiguous without choosing an ID', async () => {
  const f = fixture({ searches: [[item(), item('43999999')]] }), report = safe(await run(f)); assert.equal(report.code, 'ENCAR_AMBIGUOUS'); assert.equal(report.stage, 'verification'); assert.equal(report.counts.verifiedIds, 2); assert.equal(Object.hasOwn(report, 'upstreamStatus'), false);
});

test('successful native HTTP status is observed rather than hardcoded', async () => {
  const f = fixture({ native: id => vehicle(id, {}, 206) }), report = safe(await run(f)); assert.equal(report.code, 'FOUND'); assert.equal(report.upstreamStatus, 206);
});

test('native access and rate restrictions stop new native work and a second search', async () => {
  for (const [status, code] of [[403, 'ENCAR_ACCESS_BLOCKED'], [429, 'ENCAR_RATE_LIMITED']]) {
    const f = fixture({ searches: [Array.from({ length: 6 }, (_, i) => item(String(43999000 + i)))], native: () => new Response('PRIVATE_SOURCE', { status }) }), report = safe(await run(f));
    assert.equal(report.code, code); assert.equal(report.upstreamStatus, status); assert.equal(report.counts.searchRequests, 1); assert(report.counts.nativeRequests >= 1 && report.counts.nativeRequests <= 3); assert.equal(report.counts.verifiedIds, 0);
  }
});

test('a native restriction remains a failure even if another already in-flight candidate verifies', async () => {
  const f = fixture({ searches: [[item(), item('43999999')]], native: id => id === ID ? vehicle(id) : new Response('PRIVATE_SOURCE', { status: 429 }) }), report = safe(await run(f));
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
    new Response('{}', { headers: { 'Content-Type': 'application/json', 'Content-Length': String(2 * 1024 * 1024 + 1) } }), Response.json({ results: [], padding: 'x'.repeat(2 * 1024 * 1024) }),
    Response.json({ results: Array.from({ length: 9 }, () => item()) }), Response.json({ PRIVATE_SOURCE: KEY })
  ];
  for (const response of responses) { const f = fixture({ searches: [response] }), report = safe(await run(f)); assert.equal(report.code, 'SEARCH_UNAVAILABLE'); assert.equal(report.upstreamStatus, 200); assert.equal(f.calls.length, 1); }
});

test('raw search responses between the former limit and two MiB are accepted without changing request counts', async () => {
  const f = fixture({ searches: [Response.json({ results: [item()], padding: 'x'.repeat(700 * 1024) })] }), report = safe(await run(f)); assert.equal(report.code, 'FOUND'); assert.equal(report.counts.searchRequests, 1); assert.equal(report.checks.length, 1);
});

test('official JSON byte bounds, redirects and missing pages cannot become a verified ID', async () => {
  for (const response of [
    new Response(JSON.stringify(payload()), { headers: { 'Content-Type': 'application/json', 'Content-Length': String(512 * 1024 + 1) } }), Response.json({ ...payload(), padding: 'x'.repeat(512 * 1024) }),
    new Response('{}', { headers: { 'Content-Type': 'application/json' } }), new Response(null, { status: 302, headers: { Location: 'https://PRIVATE_SOURCE.invalid' } }), new Response(null, { status: 404 })
  ]) {
    const f = fixture({ native: () => response }), report = safe(await run(f)); assert(['ENCAR_UNAVAILABLE', 'ENCAR_ID_UNVERIFIED'].includes(report.code)); assert.equal(report.counts.verifiedIds, 0); assert.equal(f.nativeCalls.length, 1); assert.equal(f.calls.length, 3);
  }
});

test('bounded valid official JSON is parsed without guessing a MIME or repairing reader Markdown escapes', async () => {
  for (const mime of [undefined, 'application/json', 'application/vnd.encar+json', 'text/plain', 'text/html']) {
    const f = fixture({ native: id => new Response(JSON.stringify(payload(id, { marketing: 'PRIVATE_SOURCE_with_underscores' })), { headers: mime ? { 'Content-Type': mime } : {} }) }), report = safe(await run(f)); assert.equal(report.code, 'FOUND');
  }
  const malformed = JSON.stringify(payload()).slice(0, -1) + ',"marketing":"PRIVATE_SOURCE\\_invalid"}';
  const f = fixture({ native: () => new Response(malformed, { headers: { 'Content-Type': 'application/json' } }) }), report = safe(await run(f)); assert.equal(report.code, 'ENCAR_UNAVAILABLE'); assert.equal(report.counts.verifiedIds, 0);
});

test('dummy and alias IDs cannot substitute for the requested original or cause extra native reads', async () => {
  const alias = '54987654';
  const original = fixture({ native: id => vehicle(id, { manage: { dummy: false, dummyVehicleId: alias }, sourceUrl: 'https://PRIVATE_SOURCE.invalid', originalId: alias }) });
  const result = await findSimpleEncarAdvertisement({ plate: PLATE, env: { TAVILY_API_KEY: KEY }, fetchImpl: original.fetchImpl });
  assert.deepEqual(result, { status: 'found', plate: PLATE, id: ID, provider: 'encar', sourceUrl: officialIdentityUrl(ID) }); assert.deepEqual(original.nativeCalls, [ID]);
  for (const changes of [{ vehicleId: alias, manage: { dummy: false, dummyVehicleId: ID } }, { manage: { dummy: true, dummyVehicleId: alias } }]) {
    const f = fixture({ native: id => vehicle(id, changes) }), report = safe(await run(f)); assert.equal(report.code, 'ENCAR_ID_UNVERIFIED'); assert.deepEqual(f.nativeCalls, [ID]); assert.equal(Object.hasOwn(report, 'id'), false);
  }
});

test('public configuration and official source helpers never authenticate and reject arbitrary IDs', () => {
  assert.equal(simpleLookupConfigured(), false); assert.equal(simpleLookupConfigured(null), false);
  for (const key of [undefined, '', ' \n ', 'private key', 'x'.repeat(4097)]) assert.equal(simpleLookupConfigured({ TAVILY_API_KEY: key }), false);
  assert.equal(simpleLookupConfigured({ TAVILY_API_KEY: ' ' + KEY + ' ' }), true); assert.equal(officialIdentityUrl(ID), 'https://api.encar.com/v1/readside/vehicle/' + ID + '?include=MANAGE,SPEC,CONDITION,ADVERTISEMENT');
  for (const id of [Number(ID), null, '', '12345', '../' + ID, ID + '?include=CONTACT']) assert.throws(() => officialIdentityUrl(id), { code: 'INVALID_REQUEST' });
});

test('functional lookup returns only strict official proof and never reports search absence as NOT_FOUND', async () => {
  const success = fixture(), result = await findSimpleEncarAdvertisement({ plate: '２８-오 ６８７７', env: { TAVILY_API_KEY: KEY }, fetchImpl: success.fetchImpl });
  assert.deepEqual(result, { status: 'found', plate: PLATE, id: ID, provider: 'encar', sourceUrl: officialIdentityUrl(ID) });
  for (const [f, code] of [[fixture({ searches: [[], []] }), 'SEARCH_NO_CANDIDATE'], [fixture({ native: id => vehicle(id, { vehicleNo: OTHER }) }), 'ENCAR_ID_UNVERIFIED'], [fixture({ searches: [new Response(null, { status: 401 })] }), 'SEARCH_AUTH_FAILED']]) {
    await assert.rejects(findSimpleEncarAdvertisement({ plate: PLATE, env: { TAVILY_API_KEY: KEY }, fetchImpl: f.fetchImpl }), error => error.code === code && error.code !== 'NOT_FOUND' && error.status === undefined && error.id === undefined && error.message === code);
  }
  const controller = new AbortController(); controller.abort(); const f = fixture(); await assert.rejects(findSimpleEncarAdvertisement({ plate: PLATE, env: { TAVILY_API_KEY: KEY }, signal: controller.signal, fetchImpl: f.fetchImpl }), { code: 'REQUEST_ABORTED', name: 'AbortError' }); assert.equal(f.calls.length, 0);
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

test('the ten-second search limit settles an uncooperative fetch', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const started = deferred(), late = deferred(), f = fixture({ searches: [() => { started.resolve(); return late.promise; }] });
  const pending = run(f); await started.promise; t.mock.timers.tick(10000); const report = safe(await pending); assert.equal(report.code, 'SEARCH_UNAVAILABLE'); assert.equal(f.calls.length, 1); late.resolve(Response.json({ results: [item()] })); await setImmediate();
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
    late.resolve(phase === 'search' ? Response.json({ results: [item()] }) : vehicle()); await setImmediate(); assert.equal(report.counts.verifiedIds, 0); assert.equal(f.searchCalls.length, 1);
  }
});

test('completed native observations are snapshotted and a late response cannot append after cancellation', async () => {
  const controller = new AbortController(), started = deferred(), late = deferred(), second = '54987654';
  const f = fixture({ searches: [[item(), item(second)]], native: id => id === ID ? vehicle(id) : (started.resolve(), late.promise) });
  const pending = run(f, { signal: controller.signal }); await started.promise; await setImmediate(); controller.abort();
  const report = safe(await pending); assert.equal(report.code, 'REQUEST_ABORTED'); assert.equal(report.checks.length, 1); assert.equal(report.checks[0].id, ID); assert.equal(report.counts.verifiedIds, 1);
  const snapshot = JSON.stringify(report); late.resolve(vehicle(second)); await setImmediate(); assert.equal(JSON.stringify(report), snapshot);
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
