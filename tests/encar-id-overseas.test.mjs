import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { findOverseasEncarAdvertisement, overseasLookupConfigured, validatedOverseasSourceUrl, probeOverseasEncarLookup } from '../functions/_shared/encar-id-overseas.mjs';

// Synthetic public-source-shaped responses only. These tests never call Tavily,
// native Encar, browsers, images, production data or a paid external service.
const PLATE = '28오6877', OTHER = '12가3456', ID = '43123456', SECOND = '43999999', KEY = 'synthetic-overseas-key';
const SEARCH = 'https://api.tavily.com/search', EXTRACT = 'https://api.tavily.com/extract';
const BATCHES = [['encar.spb.ru', 'senatcars.ru', 'autopotok.kg'], ['alokar-cars.com', 'makinakorea.com']];
const URLS = {
  trust: 'https://encar.spb.ru/auto/' + ID + '/',
  alokar: 'https://alokar-cars.com/apicars/car/27198072/',
  makina: 'https://makinakorea.com/al/makina/synthetic-fixture',
  senat: 'https://senatcars.ru/korean/car/synthetic-fixture',
  auto: 'https://autopotok.kg/catalog/korea/27198072'
};
const CODES = new Set(['FOUND', 'INVALID_PLATE', 'SEARCH_NOT_CONFIGURED', 'SEARCH_AUTH_FAILED', 'SEARCH_RATE_LIMITED', 'SEARCH_UNAVAILABLE', 'SEARCH_NO_CANDIDATE', 'ENCAR_ACCESS_BLOCKED', 'ENCAR_RATE_LIMITED', 'ENCAR_UNAVAILABLE', 'ENCAR_ID_UNVERIFIED', 'ENCAR_AMBIGUOUS', 'REQUEST_ABORTED', 'REQUEST_TIMEOUT']);
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const source = id => 'https://fem.encar.com/cars/detail/' + id;
const photo = (id = ID) => 'https://ci.encar.com/carpicture05/pic' + id.slice(0, 4) + '/' + id + '_002.jpg';
const explicit = (plate = PLATE, id = ID) => '# Synthetic vehicle\n\nLicense plate: ' + plate + '\n\n[Original Encar](' + source(id) + ')';
const labelled = (plate = PLATE, id = ID) => '# Synthetic vehicle\n\nLicense plate: ' + plate + '\n\nEncar ID: ' + id;
const gallery = (plate = PLATE, id = ID) => '# Synthetic vehicle\n\nLicense plate: ' + plate + '\n\n![Vehicle photo](' + photo(id) + '?crop=small)';
const record = (url = URLS.trust, raw_content = explicit(), extra = {}) => ({ url, title: 'Synthetic vehicle', content: 'Synthetic source preview', raw_content, ...extra });

function fixture({ searches = [[record()], []], extraction = { results: [], failed_results: [] }, queryPlate = PLATE } = {}) {
  const calls = [], searchCalls = [], extractCalls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    assert([SEARCH, EXTRACT].includes(url), 'Only Tavily Search/Extract may be fetched; never native, browser, foreign page or image URLs');
    assert.equal(options.method, 'POST'); assert.equal(options.redirect, 'manual'); assert.equal(options.cache, 'no-store');
    assert.equal(options.headers.Authorization, 'Bearer ' + KEY); assert.equal(options.headers['Content-Type'], 'application/json');
    const body = JSON.parse(options.body);
    if (url === SEARCH) {
      const batch = BATCHES.findIndex(domains => JSON.stringify(domains) === JSON.stringify(body.include_domains));
      assert(batch >= 0, 'Search domains must be exactly one approved batch'); assert(!searchCalls.some(call => call.batch === batch), 'Each approved batch is searched at most once');
      searchCalls.push({ batch, body }); assert(searchCalls.length <= 2);
      assert.deepEqual(body, { query: '"' + queryPlate + '"', exact_match: true, search_depth: 'basic', max_results: 8, auto_parameters: false, include_answer: false, include_raw_content: 'markdown', include_domains: BATCHES[batch] });
      const reply = searches[batch] ?? [];
      return typeof reply === 'function' ? reply(options) : reply instanceof Response ? reply : Response.json({ results: reply });
    }
    extractCalls.push(body); assert(extractCalls.length <= 1, 'At most one observed-source extraction batch');
    assert.deepEqual(Object.keys(body).sort(), ['urls', 'extract_depth', 'format', 'include_images'].sort());
    assert.equal(body.extract_depth, 'basic'); assert.equal(body.format, 'markdown'); assert.equal(body.include_images, true);
    assert(Array.isArray(body.urls) && body.urls.length > 0 && body.urls.length <= 5); assert.equal(new Set(body.urls).size, body.urls.length);
    for (const target of body.urls) assert.equal(validatedOverseasSourceUrl(target), target, 'Extract only canonical observed detail URLs');
    return typeof extraction === 'function' ? extraction(body, options) : extraction instanceof Response ? extraction : Response.json(extraction);
  };
  return { calls, searchCalls, extractCalls, fetchImpl };
}
const run = async (f, options = {}) => {
  const report = await probeOverseasEncarLookup({ plate: PLATE, env: { TAVILY_API_KEY: KEY }, fetchImpl: f.fetchImpl, ...options });
  assert(f.calls.every(call => [SEARCH, EXTRACT].includes(call.url)), 'Caught upstream failures must not hide forbidden native/browser/image fetch attempts');
  return report;
};
const startedBeforeCompletion = (started, pending) => Promise.race([started.promise, pending.then(() => { throw Error('Probe completed before the expected external stage started'); })]);
function safe(report) {
  assert(CODES.has(report.code)); assert(['configuration', 'search', 'verification', 'complete'].includes(report.stage));
  assert.deepEqual(Object.keys(report).sort(), ['code', 'stage', 'counts', 'checks', ...(Object.hasOwn(report, 'upstreamStatus') ? ['upstreamStatus'] : []), ...(Object.hasOwn(report, 'id') ? ['id'] : [])].sort());
  assert.deepEqual(Object.keys(report.counts).sort(), ['searchRequests', 'searchResults', 'candidateIds', 'nativeRequests', 'verifiedIds'].sort());
  for (const [name, max] of Object.entries({ searchRequests: 2, searchResults: 16, candidateIds: 6, nativeRequests: 6, verifiedIds: 6 })) assert(Number.isInteger(report.counts[name]) && report.counts[name] >= 0 && report.counts[name] <= max);
  assert.equal(report.counts.candidateIds, report.counts.nativeRequests, 'Legacy nativeRequests counts reviewed IDs, not network traffic');
  assert(report.counts.verifiedIds <= report.counts.nativeRequests);
  assert(Array.isArray(report.checks) && report.checks.length <= 6); assert.equal(report.checks.length, report.counts.nativeRequests);
  assert.equal(new Set(report.checks.map(value => value.id)).size, report.checks.length);
  for (const check of report.checks) {
    assert.deepEqual(Object.keys(check).sort(), ['id', 'code', 'stateShape', 'preloadedMarker', 'nextDataMarker', ...(Object.hasOwn(check, 'upstreamStatus') ? ['upstreamStatus'] : [])].sort());
    assert(/^[1-9][0-9]{5,11}$/u.test(check.id)); assert(['FOUND', 'ENCAR_STATE_MISSING'].includes(check.code));
    assert.equal(check.stateShape, 'overseas_page'); assert.equal(check.preloadedMarker, false); assert.equal(check.nextDataMarker, false);
    if (Object.hasOwn(check, 'upstreamStatus')) assert(Number.isInteger(check.upstreamStatus) && check.upstreamStatus >= 100 && check.upstreamStatus <= 599);
  }
  if (Object.hasOwn(report, 'upstreamStatus')) assert(Number.isInteger(report.upstreamStatus) && report.upstreamStatus >= 100 && report.upstreamStatus <= 599);
  if (report.code === 'FOUND') { assert.equal(report.stage, 'complete'); assert(/^[1-9][0-9]{5,11}$/u.test(report.id)); } else assert.equal(Object.hasOwn(report, 'id'), false);
  for (const secret of [PLATE, OTHER, KEY, 'PRIVATE_SOURCE', 'https://', 'http://']) assert.equal(JSON.stringify(report).includes(secret), false);
  return report;
}

test('explicit raw Encar source proof from an approved foreign page resolves without native traffic', async () => {
  for (const url of Object.values(URLS)) {
    const f = fixture({ searches: [[record(url)], []] }), report = safe(await run(f));
    assert.equal(report.code, 'FOUND', url); assert.equal(report.id, ID); assert.equal(report.counts.searchRequests, 2); assert.equal(report.counts.candidateIds, 1); assert.equal(report.counts.verifiedIds, 1);
    assert.equal(f.extractCalls.length, 0); assert.equal(f.calls.length, 2);
  }
});

test('the application result contains only verified overseas identity and its canonical source', async () => {
  const f = fixture(), result = await findOverseasEncarAdvertisement({ plate: PLATE, env: { TAVILY_API_KEY: KEY }, fetchImpl: f.fetchImpl });
  assert.deepEqual(result, { status: 'found', plate: PLATE, id: ID, provider: 'overseas', sourceUrl: URLS.trust });
});

test('the same source-proof flow applies to a different full three-digit plate and original ID', async () => {
  const plate = '378더9436', id = '54987654', url = 'https://encar.spb.ru/auto/' + id + '/';
  const f = fixture({ searches: [[record(url, explicit(plate, id))], []], queryPlate: plate });
  const result = await findOverseasEncarAdvertisement({ plate, env: { TAVILY_API_KEY: KEY }, fetchImpl: f.fetchImpl });
  assert.deepEqual(result, { status: 'found', plate, id, provider: 'overseas', sourceUrl: url }); assert.equal(f.calls.length, 2);
});

test('approved domains are queried in two parallel fixed batches', async () => {
  const first = deferred(), second = deferred(), release = deferred();
  const f = fixture({ searches: [() => { first.resolve(); return release.promise.then(() => Response.json({ results: [] })); }, () => { second.resolve(); return release.promise.then(() => Response.json({ results: [] })); }] });
  const pending = run(f); await startedBeforeCompletion({ promise: Promise.all([first.promise, second.promise]) }, pending); assert.equal(f.searchCalls.length, 2);
  release.resolve(); const report = safe(await pending); assert.equal(report.code, 'SEARCH_NO_CANDIDATE'); assert.equal(f.extractCalls.length, 0);
});

test('source URL validation uses only observed detail shapes and canonicalizes approved www hosts', () => {
  for (const url of Object.values(URLS)) { assert.equal(validatedOverseasSourceUrl(url), url); assert.equal(validatedOverseasSourceUrl(url.replace('https://', 'https://www.')), url); }
  assert.equal(validatedOverseasSourceUrl('https://senatcars.ru/korean/documentation/passport/synthetic-fixture'), 'https://senatcars.ru/korean/documentation/passport/synthetic-fixture');
  assert.equal(validatedOverseasSourceUrl('https://senatcars.ru/korean/documentation/certificate/synthetic-fixture'), 'https://senatcars.ru/korean/documentation/certificate/synthetic-fixture');
  assert.equal(validatedOverseasSourceUrl('https://senatcars.ru/korean/documentation/certificate/synthetic-fixture?id=Jeep%20Wrangler%202025'), 'https://senatcars.ru/korean/documentation/certificate/synthetic-fixture');
  assert.equal(validatedOverseasSourceUrl('https://makinakorea.com/ru/avto/synthetic-fixture'), 'https://makinakorea.com/ru/avto/synthetic-fixture');
  for (const value of ['x'.repeat(513), 'Jeep%00Wrangler', 'Jeep%0aWrangler', 'Jeep%09Wrangler']) assert.equal(validatedOverseasSourceUrl('https://senatcars.ru/korean/documentation/certificate/synthetic-fixture?id=' + value), '', value);
  for (const url of [
    'https://gloar-data.com/en/lot/synthetic', 'https://carsbat.com/car/synthetic', 'https://encar.spb.ru.evil.invalid/auto/' + ID + '/',
    'http://encar.spb.ru/auto/' + ID + '/', 'https://user@encar.spb.ru/auto/' + ID + '/', 'https://encar.spb.ru:443/auto/' + ID + '/',
    URLS.trust + '#other', URLS.trust.replace(ID, '%34' + ID.slice(1)), 'https://encar.spb.ru/auto/other/../' + ID + '/',
    'https://alokar-cars.com/', 'https://makinakorea.com/al/makina/', 'https://autopotok.kg/catalog/korea/', 'https://senatcars.ru/korean/car/'
  ]) assert.equal(validatedOverseasSourceUrl(url), '', url);
});

test('an internal Alokar ID, slug, generic lot or bare number is never an Encar ID', async () => {
  for (const raw of ['# Vehicle\n' + PLATE, '# Vehicle\n' + PLATE + '\nID: 27198072', '# Vehicle\n' + PLATE + '\nLot: ' + ID, '# Vehicle\n' + PLATE + '\n' + ID]) {
    const f = fixture({ searches: [[record(URLS.alokar, raw)], []] }), report = safe(await run(f)); assert.notEqual(report.code, 'FOUND'); assert.equal(report.counts.candidateIds, 0);
  }
  const f = fixture({ searches: [[record(URLS.trust, '# Vehicle\nНомер автомобиля: ' + PLATE + '\nЛот: ' + ID)], []] }); assert.equal(safe(await run(f)).code, 'FOUND');
});

test('explicit Encar ID labels work without borrowing internal path numbers', async () => {
  const f = fixture({ searches: [[], [record(URLS.alokar, labelled()), record(URLS.makina, labelled())]] }), report = safe(await run(f));
  assert.equal(report.code, 'FOUND'); assert.equal(report.id, ID); assert.equal(report.counts.candidateIds, 1); assert.equal(report.checks.length, 1);
});

test('search snippets, titles and opaque result IDs cannot become final identity proof', async () => {
  const f = fixture({ searches: [[record(URLS.trust, null, { title: PLATE + ' Encar ID: ' + ID, content: labelled(), id: ID })], []] }), report = safe(await run(f));
  assert.notEqual(report.code, 'FOUND'); assert.equal(f.extractCalls.length, 1);
});

test('plates hidden in alt text, code, URL destinations or unfinished regions never verify a source', async () => {
  for (const body of [
    '![\n' + PLATE + '\n](https://images.invalid/a.jpg)\nEncar ID: ' + ID,
    '![caption [nested] ' + PLATE + '](https://images.invalid/a.jpg)\nEncar ID: ' + ID,
    '`' + PLATE + '`\nEncar ID: ' + ID, '    ' + PLATE + '\n    Encar ID: ' + ID,
    '[Details](https://example.invalid/' + PLATE + ')\nEncar ID: ' + ID,
    '<!--\n' + PLATE + '\nEncar ID: ' + ID, '```example\n' + PLATE + '\nEncar ID: ' + ID
  ]) {
    const f = fixture({ searches: [[record(URLS.trust, '# Vehicle\n' + body)], []] }), report = safe(await run(f)); assert.notEqual(report.code, 'FOUND', body);
  }
});

test('parenthesized URLs and length-aware code delimiters cannot supply a source plate', async () => {
  for (const body of [
    '[Details](https://x.invalid/(' + PLATE + '))\nEncar ID: ' + ID,
    'https://x.invalid/(' + PLATE + ')\nEncar ID: ' + ID,
    '`' + PLATE + '\nEncar ID: ' + ID,
    '````example\n```\n' + PLATE + '\nEncar ID: ' + ID + '\n````',
    '~~~~example\n~~~\n' + PLATE + '\nEncar ID: ' + ID + '\n~~~~',
    '``example ` short delimiter\n' + PLATE + '\nEncar ID: ' + ID + '\n``'
  ]) {
    const f = fixture({ searches: [[record(URLS.trust, '# Vehicle\n' + body)], []] }), report = safe(await run(f)); assert.notEqual(report.code, 'FOUND', body);
  }
});

test('ordinary Markdown link titles cannot supply the primary source plate', async () => {
  for (const link of [
    '[Details](https://example.invalid/a "' + PLATE + '")',
    '[Details](https://example.invalid/a\n"' + PLATE + '")',
    '[Details](https://example.invalid/a "x) ' + PLATE + '")'
  ]) {
    const f = fixture({ searches: [[record(URLS.trust, '# Vehicle\n' + link + '\nEncar ID: ' + ID)], []] }), report = safe(await run(f)); assert.notEqual(report.code, 'FOUND', link);
  }
});

test('hidden HTML and recommendations cannot supply the primary plate or original ID', async () => {
  for (const raw of [
    '# Vehicle\n<div hidden>' + labelled() + '</div>',
    '# Vehicle\nUnknown primary\n## Similar vehicles\n' + PLATE + '\nEncar ID: ' + ID,
    '# Vehicle\nUnknown primary\n## Other vehicles\n' + PLATE + '\nEncar ID: ' + ID,
    '# Vehicle\nUnknown primary\n## You may also like\n' + PLATE + '\nEncar ID: ' + ID,
    '# Vehicle\n' + OTHER + '\nEncar ID: ' + SECOND + '\n## 추천 차량\n' + PLATE + '\nEncar ID: ' + ID
  ]) { const f = fixture({ searches: [[record(URLS.trust, raw)], []] }); assert.notEqual(safe(await run(f)).code, 'FOUND', raw); }
});

test('raw full-plate and original-ID conflicts are rejected in either order and across ordinary headings', async () => {
  for (const raw of [
    explicit() + '\n' + OTHER, '# Vehicle\n' + OTHER + '\nLicense plate: ' + PLATE + '\nEncar ID: ' + ID,
    explicit() + '\n## More details\n' + OTHER, '# Vehicle\n' + OTHER + '\n## Advertisement\n' + PLATE + '\nEncar ID: ' + ID,
    explicit() + '\n## More details\nEncar ID: ' + SECOND, '# Vehicle\nEncar ID: ' + SECOND + '\n## Advertisement\n' + PLATE + '\nEncar ID: ' + ID
  ]) { const f = fixture({ searches: [[record(URLS.trust, raw)], []] }); assert.notEqual(safe(await run(f)).code, 'FOUND', raw); }
});

test('the same primary plate repeated is valid while related identities remain excluded', async () => {
  const raw = explicit() + '\n## Registration\nLicense plate: ' + PLATE + '\n## Similar vehicles\n' + OTHER + '\nEncar ID: ' + SECOND;
  const f = fixture({ searches: [[record(URLS.trust, raw)], []] }), report = safe(await run(f)); assert.equal(report.code, 'FOUND'); assert.equal(report.id, ID);
});

test('every observed requested-plate ID conflict suppresses FOUND, including a single weak source', async () => {
  for (const second of [explicit(PLATE, SECOND), gallery(PLATE, SECOND)]) {
    const f = fixture({ searches: [[record(URLS.trust)], [record(URLS.alokar, second)]] }), report = safe(await run(f));
    assert.equal(report.code, 'ENCAR_AMBIGUOUS'); assert.equal(Object.hasOwn(report, 'id'), false);
    assert.equal(report.counts.verifiedIds, 0); assert(report.checks.every(check => check.code === 'ENCAR_STATE_MISSING'));
  }
  const f = fixture({ searches: [[record(URLS.trust)], [record(URLS.alokar, explicit(OTHER, SECOND))]] }); assert.equal(safe(await run(f)).code, 'FOUND');
});

test('two distinct approved domains can agree on a sole raw primary CI association', async () => {
  const f = fixture({ searches: [[], [record(URLS.alokar, gallery()), record(URLS.makina, gallery())]] }), report = safe(await run(f));
  assert.equal(report.code, 'FOUND'); assert.equal(report.id, ID); assert.equal(report.counts.candidateIds, 1); assert.equal(f.calls.length, 2);
});

test('one domain, aliases, duplicate pages and unregistered domains cannot create CI consensus', async () => {
  for (const records of [
    [record(URLS.alokar, gallery())],
    [record(URLS.alokar, gallery()), record(URLS.alokar.replace('https://', 'https://www.'), gallery())],
    [record(URLS.alokar, gallery()), record('https://alokar-cars.com/apicars/car/27198073/', gallery())],
    [record(URLS.alokar, gallery()), record('https://gloar-data.com/en/lot/synthetic', gallery())]
  ]) { const f = fixture({ searches: [[], records] }); assert.notEqual(safe(await run(f)).code, 'FOUND'); }
});

test('CI references need sole plain primary plates on each domain and strict photo ID/bucket syntax', async () => {
  for (const raw of [
    '# Vehicle\n![' + PLATE + '](' + photo() + ')', '# Vehicle\n![\n' + PLATE + '\n](' + photo() + ')',
    gallery() + '\n' + OTHER, '# Vehicle\n' + PLATE + '\n## Similar vehicles\n![Photo](' + photo() + ')',
    gallery().replace('/pic4312/', '/pic9999/'), gallery().replace('ci.encar.com', 'ci.encar.com.evil.invalid'), gallery().replace('_002.jpg', '_2.jpg')
  ]) {
    const f = fixture({ searches: [[], [record(URLS.alokar, gallery()), record(URLS.makina, raw)]] }); assert.notEqual(safe(await run(f)).code, 'FOUND', raw);
  }
});

test('source extraction uses only observed canonical detail URLs once and can complete raw proof', async () => {
  const observed = URLS.alokar;
  const f = fixture({ searches: [[], [record(observed, null, { content: 'A source preview' })]], extraction: { results: [{ url: observed, raw_content: explicit() }], failed_results: [] } });
  const report = safe(await run(f)); assert.equal(report.code, 'FOUND'); assert.deepEqual(f.extractCalls[0].urls, [observed]); assert.equal(f.calls.length, 3);
});

test('unrequested extraction records and unassociated global images cannot substitute source evidence', async () => {
  for (const extraction of [
    { results: [{ url: URLS.makina, raw_content: explicit() }], failed_results: [] },
    { results: [], images: [photo()], failed_results: [] },
    { results: [{ url: URLS.alokar, raw_content: '# Vehicle\n' + PLATE }], images: [photo()], failed_results: [] }
  ]) {
    const f = fixture({ searches: [[], [record(URLS.alokar, null)]], extraction }); assert.notEqual(safe(await run(f)).code, 'FOUND');
  }
});

test('per-result extraction images can associate only with their requested primary source pages', async () => {
  const sources = [URLS.alokar, URLS.makina];
  const f = fixture({ searches: [[], sources.map(url => record(url, null))], extraction: { results: sources.map(url => ({ url, raw_content: '# Vehicle\nLicense plate: ' + PLATE, images: [photo() + '?crop=small'] })), failed_results: [] } });
  const report = safe(await run(f)); assert.equal(report.code, 'FOUND'); assert.equal(report.id, ID); assert.equal(f.extractCalls.length, 1);
  const wrong = fixture({ searches: [[], sources.map(url => record(url, null))], extraction: { results: [{ url: URLS.alokar, raw_content: '# Vehicle\nLicense plate: ' + PLATE, images: [photo()] }, { url: 'https://foreign.invalid/car', raw_content: '# Vehicle\nLicense plate: ' + PLATE, images: [photo()] }], failed_results: [] } });
  assert.notEqual(safe(await run(wrong)).code, 'FOUND');
});

test('repeated unscoped image metadata cannot create a verified foreign association', async () => {
  const sources = [URLS.alokar, URLS.makina];
  const f = fixture({ searches: [[], sources.map(url => record(url, null))], extraction: { results: [
    { url: URLS.alokar, raw_content: '# Vehicle\nLicense plate: ' + PLATE, images: [...Array(150).fill(photo()), photo(SECOND)] },
    { url: URLS.makina, raw_content: '# Vehicle\nLicense plate: ' + PLATE, images: [photo()] }
  ], failed_results: [] } });
  const report = safe(await run(f)); assert.notEqual(report.code, 'FOUND'); assert.equal(Object.hasOwn(report, 'id'), false);
});

test('unscoped metadata distinguishes a primary gallery from single-view recommendation thumbnails', async () => {
  const sources = [URLS.alokar, URLS.makina], secondView = id => photo(id).replace('_002.jpg', '_003.jpg');
  const thumbnails = Array.from({ length: 4 }, (_, index) => photo(String(43999000 + index)));
  const metadata = [photo(), secondView(), ...thumbnails, thumbnails[0] + '?crop=small'];
  const extraction = images => ({ results: [
    { url: URLS.alokar, raw_content: '# Vehicle\nLicense plate: ' + PLATE, images },
    { url: URLS.makina, raw_content: '# Vehicle\nLicense plate: ' + PLATE, images: [photo(), secondView()] }
  ], failed_results: [] });
  const f = fixture({ searches: [[], sources.map(url => record(url, null))], extraction: extraction(metadata) }), report = safe(await run(f));
  assert.equal(report.code, 'FOUND'); assert.equal(report.id, ID);
  const conflict = fixture({ searches: [[], sources.map(url => record(url, null))], extraction: extraction([...metadata, photo(SECOND), secondView(SECOND)]) });
  const ambiguous = safe(await run(conflict)); assert.equal(ambiguous.code, 'ENCAR_AMBIGUOUS'); assert.equal(ambiguous.counts.verifiedIds, 0); assert(ambiguous.checks.every(check => check.code === 'ENCAR_STATE_MISSING'));
});

test('incomplete source extraction cannot promote snippets or one-domain CI hints to FOUND', async () => {
  const f = fixture({ searches: [[], [record(URLS.alokar, null, { content: labelled() }), record(URLS.makina, null, { content: labelled() })]], extraction: { results: [{ url: URLS.alokar, raw_content: gallery() }], failed_results: [{ url: URLS.makina, error: 'PRIVATE_SOURCE ' + KEY }] } });
  const report = safe(await run(f)); assert.notEqual(report.code, 'FOUND'); assert.equal(f.extractCalls.length, 1);
});

test('duplicate source URLs are extracted once and extraction never exceeds five observed URLs', async () => {
  const urls = Array.from({ length: 6 }, (_, index) => 'https://encar.spb.ru/auto/' + String(43123456 + index) + '/');
  const f = fixture({ searches: [[...urls.map(url => record(url, null)), record(urls[0], null), record('https://unknown.invalid/auto/' + ID, null)], []] });
  const report = safe(await run(f)); assert.notEqual(report.code, 'FOUND'); assert.equal(f.extractCalls.length, 1); assert.equal(f.extractCalls[0].urls.length, 5);
  assert(f.extractCalls[0].urls.every(url => urls.includes(url)));
});

test('six unique reviewed IDs bound both explicit and CI observations across both search batches', async () => {
  const records = Array.from({ length: 8 }, (_, index) => record('https://encar.spb.ru/auto/' + String(43123456 + index) + '/', explicit(PLATE, String(43123456 + index))));
  const f = fixture({ searches: [records, []] }), report = safe(await run(f)); assert.equal(report.code, 'ENCAR_AMBIGUOUS'); assert.equal(report.counts.candidateIds, 6); assert.equal(report.checks.length, 6); assert.equal(report.counts.verifiedIds, 0); assert(report.checks.every(check => check.code === 'ENCAR_STATE_MISSING'));
});

test('configuration, malformed plate and pre-abort checks perform no external work', async () => {
  assert.equal(overseasLookupConfigured({ TAVILY_API_KEY: KEY }), true);
  for (const key of [undefined, '', 'private key', 'x'.repeat(4097)]) assert.equal(overseasLookupConfigured({ TAVILY_API_KEY: key }), false);
  const f = fixture(); assert.equal(safe(await run(f, { plate: 'not a plate' })).code, 'INVALID_PLATE');
  assert.equal(safe(await run(f, { env: {} })).code, 'SEARCH_NOT_CONFIGURED');
  const controller = new AbortController(); controller.abort(); assert.equal(safe(await run(f, { signal: controller.signal })).code, 'REQUEST_ABORTED'); assert.equal(f.calls.length, 0);
});

test('search HTTP authentication and quota failures are safe and cannot trigger another service', async () => {
  for (const [status, code] of [[401, 'SEARCH_AUTH_FAILED'], [403, 'SEARCH_AUTH_FAILED'], [429, 'SEARCH_RATE_LIMITED']]) {
    const f = fixture({ searches: [new Response('PRIVATE_SOURCE ' + KEY, { status }), []] }), report = safe(await run(f));
    assert.equal(report.code, code); assert.equal(report.upstreamStatus, status); assert.equal(f.extractCalls.length, 0); assert(f.calls.length <= 2);
  }
});

test('malformed and oversized search bodies never become proof or launch extraction', async () => {
  for (const response of [
    new Response('{broken PRIVATE_SOURCE', { headers: { 'Content-Type': 'application/json' } }), new Response('{}', { headers: { 'Content-Type': 'text/html' } }),
    new Response('{}', { headers: { 'Content-Type': 'application/json', 'Content-Length': String(2 * 1024 * 1024 + 1) } }), Response.json({ results: [], padding: 'x'.repeat(2 * 1024 * 1024) }),
    Response.json({ results: Array.from({ length: 9 }, () => record()) })
  ]) { const f = fixture({ searches: [response, []] }), report = safe(await run(f)); assert.equal(report.code, 'SEARCH_UNAVAILABLE'); assert.equal(f.extractCalls.length, 0); }
});

test('malformed and oversized extraction bodies remain bounded and cannot promote source previews', async () => {
  for (const extraction of [
    new Response('{broken PRIVATE_SOURCE', { headers: { 'Content-Type': 'application/json' } }), new Response('{}', { headers: { 'Content-Type': 'text/html' } }),
    new Response('{}', { headers: { 'Content-Type': 'application/json', 'Content-Length': String(2 * 1024 * 1024 + 1) } }), Response.json({ results: [], padding: 'x'.repeat(2 * 1024 * 1024) })
  ]) {
    const f = fixture({ searches: [[record(URLS.trust, null, { content: labelled() })], []], extraction }), report = safe(await run(f));
    assert.notEqual(report.code, 'FOUND'); assert.equal(f.extractCalls.length, 1); assert.equal(f.calls.length, 3);
  }
});

test('caller cancellation during parallel search or extraction ignores late source matches', async () => {
  for (const phase of ['search', 'extract']) {
    const controller = new AbortController(), started = deferred(), late = deferred();
    const f = fixture(phase === 'search' ? { searches: [() => { started.resolve(); return late.promise; }, []] } : { searches: [[record(URLS.trust, null)], []], extraction: () => { started.resolve(); return late.promise; } });
    const pending = run(f, { signal: controller.signal }); await startedBeforeCompletion(started, pending); controller.abort(); const report = safe(await pending); assert.equal(report.code, 'REQUEST_ABORTED'); const snapshot = JSON.stringify(report);
    late.resolve(Response.json(phase === 'search' ? { results: [record()] } : { results: [{ url: URLS.trust, raw_content: explicit() }] })); await setImmediate(); assert.equal(JSON.stringify(report), snapshot);
  }
});

test('whole request and stage deadlines settle uncooperative external work', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const started = deferred(), late = deferred();
  const f = fixture({ searches: [() => { started.resolve(); return late.promise; }, []] }), pending = run(f); await startedBeforeCompletion(started, pending); t.mock.timers.tick(10000);
  assert.equal(safe(await pending).code, 'SEARCH_UNAVAILABLE'); late.resolve(Response.json({ results: [record()] })); await setImmediate();
});

test('extraction has its own fifteen-second deadline and no retry', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const started = deferred(), late = deferred();
  const f = fixture({ searches: [[record(URLS.trust, null)], []], extraction: () => { started.resolve(); return late.promise; } }), pending = run(f); await startedBeforeCompletion(started, pending); t.mock.timers.tick(15000);
  const report = safe(await pending); assert.notEqual(report.code, 'FOUND'); assert.equal(f.extractCalls.length, 1); late.resolve(Response.json({ results: [{ url: URLS.trust, raw_content: explicit() }] })); await setImmediate();
});

test('the forty-five-second guard returns an immutable timeout instead of a late source match', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const started = deferred(), late = deferred();
  const f = fixture({ searches: [() => { started.resolve(); return late.promise; }, []] }), pending = run(f); await startedBeforeCompletion(started, pending); t.mock.timers.tick(45000);
  const report = safe(await pending); assert.equal(report.code, 'REQUEST_TIMEOUT'); const snapshot = JSON.stringify(report);
  late.resolve(Response.json({ results: [record()] })); await setImmediate(); assert.equal(JSON.stringify(report), snapshot);
});

test('a synchronously aborted rejected body read is handled and releases its reader', async () => {
  const controller = new AbortController(); let released = 0;
  const response = { ok: true, status: 200, headers: new Headers({ 'Content-Type': 'application/json' }), body: { getReader: () => ({ read: () => { controller.abort(); return Promise.reject(Error('PRIVATE_SOURCE')); }, cancel: async () => {}, releaseLock: () => { released++; } }) } };
  const f = fixture({ searches: [() => response, []] }), report = safe(await run(f, { signal: controller.signal })); assert.equal(report.code, 'REQUEST_ABORTED'); assert.equal(released, 1); await setImmediate();
});

test('missing overseas evidence throws a safe non-NOT_FOUND error in the application lookup', async () => {
  const f = fixture({ searches: [[], []] });
  await assert.rejects(findOverseasEncarAdvertisement({ plate: PLATE, env: { TAVILY_API_KEY: KEY }, fetchImpl: f.fetchImpl }), error => error.code === 'SEARCH_NO_CANDIDATE' && error.code !== 'NOT_FOUND' && !error.message.includes(KEY));
});
