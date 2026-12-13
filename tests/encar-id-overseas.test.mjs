import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { findOverseasEncarAdvertisement, overseasLookupConfigured, validatedOverseasSourceUrl, validatedSenatSearchUrl, probeOverseasEncarLookup, OVERSEAS_PUBLISHERS } from '../functions/_shared/encar-id-overseas.mjs';

// Synthetic public-source-shaped responses only. These tests never call Tavily,
// native Encar, browsers, images, production data or a paid external service.
const PLATE = '28오6877', OTHER = '12가3456', ID = '43123456', SECOND = '43999999', KEY = 'synthetic-overseas-key';
const SEARCH = 'https://api.tavily.com/search', EXTRACT = 'https://api.tavily.com/extract';
const BATCHES = [['encar.spb.ru', 'senatcars.ru', 'autopotok.kg'], ['alokar-cars.com', 'makinakorea.com']];
const HOSTS = OVERSEAS_PUBLISHERS.slice(0, 7).map(row => row.host);
const SOURCES = OVERSEAS_PUBLISHERS.map(row => row.id);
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
const photoView = (id = ID, view = '003') => photo(id).replace('_002.jpg', '_' + view + '.jpg');
const photoProxy = (url, alphabet = 'base64url') => 'https://autopotok.kg/api/img/960/' + Buffer.from(url, 'utf8').toString(alphabet).replace(/=+$/u, '') + '.webp';
const explicit = (plate = PLATE, id = ID) => '# Synthetic vehicle\n\nLicense plate: ' + plate + '\n\n[Original Encar](' + source(id) + ')';
const labelled = (plate = PLATE, id = ID) => '# Synthetic vehicle\n\nLicense plate: ' + plate + '\n\nEncar ID: ' + id;
const gallery = (plate = PLATE, id = ID) => '# Synthetic vehicle\n\nLicense plate: ' + plate + '\n\n![Vehicle photo](' + photo(id) + '?crop=small)';
const senatDoc = (type, leaf = 'synthetic-model-' + ID) => 'https://senatcars.ru/korean/documentation/' + type + '/' + leaf;
const documentRaw = (plate = PLATE) => '# Synthetic vehicle document\n\nНомер регистрации: ' + plate;
const autoListing = (id = ID) => 'https://autopotok.kg/catalog/korea/' + id;
const autoOrigin = 'Объявление с корейской площадки Encar';
const autoRaw = (plate = '') => '# Synthetic vehicle\n\n' + autoOrigin + '\n\nMileage 2000' + (plate ? '\n\n' + plate : '');
const record = (url = URLS.trust, raw_content = explicit(), extra = {}) => ({ url, title: 'Synthetic vehicle', content: 'Synthetic source preview', raw_content, ...extra });

function fixture({ searches = [[record()], []], hostReplies, extraction = { results: [], failed_results: [] }, queryPlate = PLATE } = {}) {
  const calls = [], searchCalls = [], extractCalls = [], nativeExtractCalls = [];
  // Existing scenarios describe source records, not request order. Route their
  // facts to the corresponding singleton-host response; hostReplies can inject
  // a deliberately misbound upstream result for the source-binding regression.
  const prepared = (async () => {
    if (hostReplies) return Object.fromEntries(HOSTS.map(host => [host, hostReplies[host] ?? []]));
    const groups = Object.fromEntries(HOSTS.map(host => [host, { records: [] }]));
    const hostFor = (item, fallback) => { try { const host = new URL(item?.url).hostname.replace(/^www\./u, ''); return HOSTS.includes(host) ? host : fallback; } catch { return fallback; } };
    for (let index = 0; index < searches.length; index++) {
      const fallback = index === 0 ? HOSTS[0] : HOSTS[3], reply = searches[index];
      if (Array.isArray(reply)) { for (const item of reply) groups[hostFor(item, fallback)].records.push(item); continue; }
      if (reply instanceof Response && reply.ok && /application\/json/iu.test(reply.headers.get('Content-Type') || '')) {
        let data; try { data = await reply.clone().json(); } catch {}
        if (Array.isArray(data?.results)) {
          const selected = new Set();
          for (const item of data.results) { const host = hostFor(item, fallback); selected.add(host); groups[host].records.push(item); }
          if (!selected.size) selected.add(fallback);
          for (const host of selected) { groups[host].metadata = data; groups[host].response = reply; }
          continue;
        }
      }
      groups[fallback].direct = reply;
    }
    return Object.fromEntries(HOSTS.map(host => {
      const group = groups[host];
      return [host, group.direct ?? (group.metadata ? new Response(JSON.stringify({ ...group.metadata, results: group.records }), { status: group.response.status, headers: group.response.headers }) : group.records)];
    }));
  })();
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    assert([SEARCH, EXTRACT].includes(url), 'Only Tavily Search/Extract may be fetched; never native, browser, foreign page or image URLs');
    assert.equal(options.method, 'POST'); assert.equal(options.redirect, 'manual'); assert.equal(options.cache, 'no-store');
    assert.equal(options.headers.Authorization, 'Bearer ' + KEY); assert.equal(options.headers['Content-Type'], 'application/json');
    const body = JSON.parse(options.body);
    if (url === SEARCH) {
      if (body.include_domains?.length > 1) { searchCalls.push({ host: null, body }); assert(searchCalls.length <= 9); assert.equal(body.chunks_per_source, 3); return Response.json({ results: [] }); }
      const host = body.include_domains?.[0];
      assert(HOSTS.includes(host) && body.include_domains.length === 1, 'Each Search is bound to one approved host'); assert(!searchCalls.some(call => call.host === host), 'Each approved host is searched once');
      searchCalls.push({ host, body }); assert(searchCalls.length <= 9);
      assert.deepEqual(body, { query: '"' + queryPlate + '" site:' + host, include_domains: [host], include_domains_mode: 'restrict', exact_match: true, search_depth: 'advanced', chunks_per_source: 3, max_results: 3, include_raw_content: 'markdown', include_images: true, auto_parameters: false, include_answer: false });
      const reply = (await prepared)[host];
      return typeof reply === 'function' ? reply(options) : reply instanceof Response ? reply : Response.json({ results: reply });
    }
    if (body.urls?.every(url => /^https:\/\/fem\.encar\.com\/cars\/detail\/[1-9][0-9]{5,11}$/u.test(url))) { nativeExtractCalls.push(body); assert(nativeExtractCalls.length <= 2); assert.equal(body.include_images, false); return Response.json({ results: [] }); }
    extractCalls.push(body); assert(extractCalls.length <= 1, 'At most one observed-source extraction batch');
    assert.deepEqual(Object.keys(body).sort(), ['urls', 'extract_depth', 'format', 'include_images', 'timeout'].sort());
    assert.equal(body.extract_depth, 'advanced'); assert.equal(body.format, 'markdown'); assert.equal(body.include_images, true); assert(Number.isInteger(body.timeout) && body.timeout >= 1 && body.timeout <= 20);
    assert(Array.isArray(body.urls) && body.urls.length > 0 && body.urls.length <= 5); assert.equal(new Set(body.urls).size, body.urls.length);
    for (const target of body.urls) assert.equal(validatedOverseasSourceUrl(target), target, 'Extract only canonical observed detail URLs');
    return typeof extraction === 'function' ? extraction(body, options) : extraction instanceof Response ? extraction : Response.json(extraction);
  };
  return { calls, searchCalls, extractCalls, nativeExtractCalls, fetchImpl };
}
const run = async (f, options = {}) => {
  const report = await probeOverseasEncarLookup({ plate: PLATE, env: { TAVILY_API_KEY: KEY }, fetchImpl: f.fetchImpl, ...options });
  assert(f.calls.every(call => [SEARCH, EXTRACT].includes(call.url)), 'Caught upstream failures must not hide forbidden native/browser/image fetch attempts');
  return report;
};
const startedBeforeCompletion = (started, pending) => Promise.race([started.promise, pending.then(() => { throw Error('Probe completed before the expected external stage started'); })]);
function safe(report) {
  assert(CODES.has(report.code)); assert(['configuration', 'search', 'verification', 'complete'].includes(report.stage));
  assert.deepEqual(Object.keys(report).sort(), ['code', 'stage', 'counts', 'checks', ...(Object.hasOwn(report, 'sources') ? ['sources'] : []), ...(Object.hasOwn(report, 'observations') ? ['observations'] : []), ...(Object.hasOwn(report, 'searches') ? ['searches'] : []), ...(Object.hasOwn(report, 'candidates') ? ['candidates'] : []), ...(Object.hasOwn(report, 'sourceLinks') ? ['sourceLinks'] : []), ...(Object.hasOwn(report, 'upstreamStatus') ? ['upstreamStatus'] : []), ...(Object.hasOwn(report, 'id') ? ['id'] : [])].sort());
  assert.deepEqual(Object.keys(report.counts).sort(), ['searchRequests', 'searchResults', 'candidateIds', 'nativeRequests', 'verifiedIds'].sort());
  for (const [name, max] of Object.entries({ searchRequests: 9, searchResults: 27, candidateIds: 6, nativeRequests: 6, verifiedIds: 6 })) assert(Number.isInteger(report.counts[name]) && report.counts[name] >= 0 && report.counts[name] <= max);
  assert(report.counts.candidateIds >= report.counts.nativeRequests, 'Preview IDs may enlarge the bounded union while nativeRequests remains strict reviewed IDs');
  assert(report.counts.verifiedIds <= report.counts.nativeRequests);
  assert(Array.isArray(report.checks) && report.checks.length <= 6); assert.equal(report.checks.length, report.counts.nativeRequests);
  assert.equal(new Set(report.checks.map(value => value.id)).size, report.checks.length);
  for (const check of report.checks) {
    assert.deepEqual(Object.keys(check).sort(), ['id', 'code', 'stateShape', 'preloadedMarker', 'nextDataMarker', ...(Object.hasOwn(check, 'upstreamStatus') ? ['upstreamStatus'] : [])].sort());
    assert(/^[1-9][0-9]{5,11}$/u.test(check.id)); assert(['FOUND', 'ENCAR_STATE_MISSING'].includes(check.code));
    assert(['overseas_page', 'official_page'].includes(check.stateShape)); assert.equal(check.preloadedMarker, false); assert.equal(check.nextDataMarker, false);
    if (Object.hasOwn(check, 'upstreamStatus')) assert(Number.isInteger(check.upstreamStatus) && check.upstreamStatus >= 100 && check.upstreamStatus <= 599);
  }
  if (Object.hasOwn(report, 'upstreamStatus')) assert(Number.isInteger(report.upstreamStatus) && report.upstreamStatus >= 100 && report.upstreamStatus <= 599);
  if (Object.hasOwn(report, 'sources')) {
    assert.equal(report.sources.length, SOURCES.length); assert.deepEqual(report.sources.map(value => value.source), SOURCES);
    for (const row of report.sources) {
      assert.deepEqual(Object.keys(row).sort(), ['source', 'pages', 'rawPages', 'plateMatchedPages', 'explicitIdPages', 'photoIdPages', 'extractedPages', 'failedExtractPages'].sort());
      for (const field of ['pages', 'rawPages', 'plateMatchedPages', 'explicitIdPages', 'photoIdPages']) assert(Number.isInteger(row[field]) && row[field] >= 0 && row[field] <= 27);
      for (const field of ['extractedPages', 'failedExtractPages']) assert(Number.isInteger(row[field]) && row[field] >= 0 && row[field] <= 5);
      assert(row.rawPages <= row.pages && row.plateMatchedPages <= row.rawPages && row.explicitIdPages <= row.plateMatchedPages && row.photoIdPages <= row.plateMatchedPages);
    }
  }
  if (Object.hasOwn(report, 'observations')) {
    assert(Array.isArray(report.observations) && report.observations.length <= 32);
    for (const row of report.observations) {
      assert.deepEqual(Object.keys(row).sort(), ['source', 'pageIndex', 'phase', 'rawPlate', 'indexedPlate', 'indexedFieldMatched', 'indexedStandaloneMatched', 'rawContentPresent', 'indexedContentPresent', 'origin', 'publisherIdHint', 'imageArrayPresent', 'ciImagesPresent', 'multiViewPresent', 'reason', ...(Object.hasOwn(row, 'urlId') ? ['urlId'] : [])].sort());
      assert(SOURCES.includes(row.source)); assert(Number.isInteger(row.pageIndex) && row.pageIndex >= 0 && row.pageIndex <= 26); assert(['search', 'extract'].includes(row.phase));
      assert(['missing', 'target', 'other', 'multiple'].includes(row.rawPlate)); assert(['missing', 'target', 'other', 'multiple'].includes(row.indexedPlate)); assert(['encar', 'other', 'missing', 'conflicting'].includes(row.origin));
      for (const field of ['indexedFieldMatched', 'indexedStandaloneMatched', 'rawContentPresent', 'indexedContentPresent', 'publisherIdHint', 'imageArrayPresent', 'ciImagesPresent', 'multiViewPresent']) assert.equal(typeof row[field], 'boolean');
      assert(['no_body', 'raw_plate_conflict', 'indexed_plate_missing', 'indexed_field_unmatched', 'origin_missing', 'origin_conflict', 'gallery_missing', 'id_missing', 'matched', 'page_conflict'].includes(row.reason));
      if (Object.hasOwn(row, 'urlId')) assert(/^[1-9][0-9]{5,11}$/u.test(row.urlId));
    }
  }
  if (Object.hasOwn(report, 'searches')) {
    assert(Array.isArray(report.searches) && report.searches.length <= SOURCES.length); assert.equal(new Set(report.searches.map(row => row.source)).size, report.searches.length);
    assert.deepEqual(report.searches.map(row => row.source), SOURCES.filter(source => report.searches.some(row => row.source === source)));
    for (const row of report.searches) {
      assert.deepEqual(Object.keys(row).sort(), ['source', 'outcome', 'results', 'elapsedMs', ...(Object.hasOwn(row, 'upstreamStatus') ? ['upstreamStatus'] : [])].sort());
      assert(SOURCES.includes(row.source)); assert(['complete', 'timeout', 'network_error', 'http_error', 'invalid_response', 'aborted'].includes(row.outcome));
      assert(Number.isInteger(row.results) && row.results >= 0 && row.results <= 9); assert(Number.isInteger(row.elapsedMs) && row.elapsedMs >= 0 && row.elapsedMs <= 45000);
      if (row.outcome !== 'complete') assert.equal(row.results, 0);
      if (Object.hasOwn(row, 'upstreamStatus')) { assert(Number.isInteger(row.upstreamStatus) && row.upstreamStatus >= 100 && row.upstreamStatus <= 599); if (row.outcome === 'complete') assert(row.upstreamStatus >= 200 && row.upstreamStatus < 300); }
    }
  }
  if (Object.hasOwn(report, 'candidates')) {
    assert(Array.isArray(report.candidates) && report.candidates.length > 0 && report.candidates.length <= 6); assert.equal(new Set(report.candidates.map(row => row.id)).size, report.candidates.length);
    for (const row of report.candidates) { assert.deepEqual(Object.keys(row).sort(), ['id', 'source']); assert(/^[1-9][0-9]{5,11}$/u.test(row.id)); assert(SOURCES.includes(row.source)); }
    assert(report.candidates.length <= report.counts.candidateIds);
  }
  if (Object.hasOwn(report, 'sourceLinks')) {
    assert(Array.isArray(report.sourceLinks) && report.sourceLinks.length <= 3); assert.equal(new Set(report.sourceLinks.map(row => row.url)).size, report.sourceLinks.length);
    for (const row of report.sourceLinks) { assert.deepEqual(Object.keys(row).sort(), ['source', 'url']); assert.equal(row.source, 'senat'); assert.equal(validatedSenatSearchUrl(row.url), row.url); }
  }
  if (report.code === 'FOUND') { assert.equal(report.stage, 'complete'); assert(/^[1-9][0-9]{5,11}$/u.test(report.id)); } else assert.equal(Object.hasOwn(report, 'id'), false);
  const privateReport = { ...report, ...(report.sourceLinks ? { sourceLinks: report.sourceLinks.map(row => ({ source: row.source, url: '[validated public source link]' })) } : {}) };
  for (const secret of [PLATE, OTHER, KEY, 'PRIVATE_SOURCE', 'https://', 'http://']) assert.equal(JSON.stringify(privateReport).includes(secret), false);
  return report;
}

test('explicit raw Encar source proof from an approved foreign page resolves without native traffic', async () => {
  for (const url of Object.values(URLS)) {
    const f = fixture({ searches: [[record(url)], []] }), report = safe(await run(f));
    assert.equal(report.code, 'FOUND', url); assert.equal(report.id, ID); assert.equal(report.counts.searchRequests, 7); assert.equal(report.counts.candidateIds, 1); assert.equal(report.counts.verifiedIds, 1);
    assert.equal(f.extractCalls.length, 0); assert.equal(f.calls.length, 7);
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
  assert.deepEqual(result, { status: 'found', plate, id, provider: 'overseas', sourceUrl: url }); assert.equal(f.calls.length, 7);
});

test('all seven initial singleton hosts are searched in parallel', async () => {
  const started = HOSTS.map(() => deferred()), release = deferred();
  const hostReplies = Object.fromEntries(HOSTS.map((host, index) => [host, () => { started[index].resolve(); return release.promise.then(() => Response.json({ results: [] })); }]));
  const f = fixture({ hostReplies });
  const pending = run(f); await startedBeforeCompletion({ promise: Promise.all(started.map(value => value.promise)) }, pending); assert.equal(f.searchCalls.length, 7);
  release.resolve(); const report = safe(await pending); assert.equal(report.code, 'SEARCH_NO_CANDIDATE'); assert.equal(f.extractCalls.length, 0);
  assert.equal(report.searches.length, 7); assert(report.searches.every(row => row.outcome === 'complete' && row.results === 0));
});

test('a registered result from the wrong requested host is ignored while its returned record is counted', async () => {
  const f = fixture({ hostReplies: { 'encar.spb.ru': [record(URLS.alokar, explicit())] } }), report = safe(await run(f));
  assert.notEqual(report.code, 'FOUND'); assert.equal(report.counts.searchResults, 1); assert.equal(report.counts.candidateIds, 0); assert.equal(f.extractCalls.length, 0); assert(report.sources.every(row => row.pages === 0));
});

test('fulfilled source proof survives peer HTTP failures after all searches are collected', async () => {
  for (const status of [401, 429, 503]) {
    const f = fixture({ hostReplies: { 'encar.spb.ru': [record()], 'autopotok.kg': new Response('PRIVATE_SOURCE', { status }) } }), report = safe(await run(f));
    assert.equal(report.code, 'FOUND'); assert.equal(report.id, ID); assert.equal(report.counts.searchRequests, 7); assert.equal(report.counts.searchResults, 1); assert.equal(f.extractCalls.length, 0);
    assert.equal(report.sources.find(row => row.source === 'trust').explicitIdPages, 1); assert(report.observations.some(row => row.source === 'trust' && row.rawPlate === 'target'));
    const failed = report.searches.find(row => row.source === 'autopotok'); assert.equal(failed.outcome, 'http_error'); assert.equal(failed.upstreamStatus, status); assert.equal(failed.results, 0);
  }
});

test('conflicting fulfilled IDs take precedence over a failed peer without choosing an ID', async () => {
  const f = fixture({ hostReplies: { 'encar.spb.ru': [record()], 'senatcars.ru': [record(URLS.senat, explicit(PLATE, SECOND))], 'autopotok.kg': new Response('PRIVATE_SOURCE', { status: 401 }) } }), report = safe(await run(f));
  assert.equal(report.code, 'ENCAR_AMBIGUOUS'); assert.equal(report.counts.candidateIds, 2); assert.equal(report.counts.verifiedIds, 0); assert.equal(Object.hasOwn(report, 'id'), false);
  assert.equal(report.searches.filter(row => row.outcome === 'complete').length, 6); assert.equal(report.searches.find(row => row.source === 'autopotok').upstreamStatus, 401);
});

test('a valid source waits for a fourteen-second peer timeout and ignores its late conflicting result', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const started = deferred(), late = deferred();
  const f = fixture({ hostReplies: { 'encar.spb.ru': [record()], 'autopotok.kg': () => { started.resolve(); return late.promise; } } });
  const pending = run(f); let settled = false; void pending.then(() => { settled = true; }); await startedBeforeCompletion(started, pending); await setImmediate(); assert.equal(settled, false);
  t.mock.timers.tick(13999); await setImmediate(); assert.equal(settled, false); t.mock.timers.tick(1);
  const report = safe(await pending); assert.equal(report.code, 'FOUND'); assert.equal(report.id, ID); assert.equal(report.counts.searchResults, 1); assert.equal(report.searches.find(row => row.source === 'autopotok').outcome, 'timeout');
  const snapshot = JSON.stringify(report); late.resolve(Response.json({ results: [record(autoListing(SECOND), explicit(PLATE, SECOND))] })); await setImmediate(); assert.equal(JSON.stringify(report), snapshot);
});

test('failed searches expose safe failure kinds and never convert incomplete coverage into no candidate', async () => {
  const cases = [
    [() => { throw Error('PRIVATE_SOURCE ' + KEY); }, 'network_error', 'SEARCH_UNAVAILABLE', undefined],
    [() => new Response('PRIVATE_SOURCE', { status: 401 }), 'http_error', 'SEARCH_AUTH_FAILED', 401],
    [() => new Response('PRIVATE_SOURCE', { status: 429 }), 'http_error', 'SEARCH_RATE_LIMITED', 429],
    [() => new Response('PRIVATE_SOURCE', { status: 503 }), 'http_error', 'SEARCH_UNAVAILABLE', 503],
    [() => new Response('{broken PRIVATE_SOURCE', { headers: { 'Content-Type': 'application/json' } }), 'invalid_response', 'SEARCH_UNAVAILABLE', 200],
    [() => new Response('{}', { headers: { 'Content-Type': 'text/html' } }), 'invalid_response', 'SEARCH_UNAVAILABLE', 200],
    [() => Response.json({ results: {} }), 'invalid_response', 'SEARCH_UNAVAILABLE', 200],
    [() => Response.json({ results: Array(4).fill(record()) }), 'invalid_response', 'SEARCH_UNAVAILABLE', 200]
  ];
  for (const [reply, outcome, code, status] of cases) {
    const f = fixture({ hostReplies: { 'encar.spb.ru': reply } }), report = safe(await run(f)); assert.equal(report.code, code); assert.notEqual(report.code, 'SEARCH_NO_CANDIDATE'); assert.equal(f.extractCalls.length, 0);
    const failed = report.searches.find(row => row.source === 'trust'); assert.equal(failed.outcome, outcome); assert.equal(failed.results, 0); assert.equal(failed.upstreamStatus, status); assert.equal(report.searches.length, 7);
  }
  const allFailed = fixture({ hostReplies: Object.fromEntries(HOSTS.map(host => [host, () => { throw Error('PRIVATE_SOURCE'); }])) }), report = safe(await run(allFailed));
  assert.equal(report.code, 'SEARCH_UNAVAILABLE'); assert(report.searches.every(row => row.outcome === 'network_error')); assert.equal(report.counts.searchResults, 0);
});

test('unverified partial coverage can extract once while authentication or quota failures stop extraction', async () => {
  for (const [status, code, extracts] of [[503, 'SEARCH_UNAVAILABLE', 1], [401, 'SEARCH_AUTH_FAILED', 0], [429, 'SEARCH_RATE_LIMITED', 0]]) {
    const f = fixture({ hostReplies: { 'senatcars.ru': [record(senatDoc('passport'), documentRaw())], 'autopotok.kg': new Response('PRIVATE_SOURCE', { status }) } }), report = safe(await run(f));
    assert.equal(report.code, code); assert.equal(report.counts.candidateIds, 1); assert.equal(f.extractCalls.length, extracts); assert.equal(report.sources.find(row => row.source === 'senat').explicitIdPages, 1);
  }
});

test('a search body timeout is distinct from invalid JSON and retains the observed HTTP status', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const started = deferred(), body = deferred(); let cancelled = 0, released = 0;
  const response = { ok: true, status: 200, headers: new Headers({ 'Content-Type': 'application/json' }), body: { getReader: () => ({ read: () => { started.resolve(); return body.promise; }, cancel: async () => { cancelled++; }, releaseLock: () => { released++; } }) } };
  const f = fixture({ hostReplies: { 'encar.spb.ru': () => response } }), pending = run(f); await startedBeforeCompletion(started, pending); t.mock.timers.tick(14000);
  const report = safe(await pending), failed = report.searches.find(row => row.source === 'trust'); assert.equal(report.code, 'SEARCH_UNAVAILABLE'); assert.equal(failed.outcome, 'timeout'); assert.equal(failed.upstreamStatus, 200); assert(cancelled >= 1); assert.equal(released, 1); body.resolve({ done: true });
});

test('caller cancellation overrides already fulfilled proof while a peer is still pending', async () => {
  const controller = new AbortController(), started = deferred(), late = deferred();
  const f = fixture({ hostReplies: { 'encar.spb.ru': [record()], 'autopotok.kg': () => { started.resolve(); return late.promise; } } }), pending = run(f, { signal: controller.signal });
  await startedBeforeCompletion(started, pending); await setImmediate(); controller.abort(); const report = safe(await pending); assert.equal(report.code, 'REQUEST_ABORTED'); assert.equal(report.searches.find(row => row.source === 'autopotok').outcome, 'aborted');
  const snapshot = JSON.stringify(report); late.resolve(Response.json({ results: [record(autoListing(), explicit())] })); await setImmediate(); assert.equal(JSON.stringify(report), snapshot);
});

test('finite caller deadlines cannot be extended or turn a late fulfilled source into FOUND', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1700000000000 });
  const expired = fixture(); assert.equal(safe(await run(expired, { deadlineAt: Date.now() - 1 })).code, 'REQUEST_TIMEOUT'); assert.equal(expired.calls.length, 0);
  const started = deferred(), late = deferred(), f = fixture({ hostReplies: { 'encar.spb.ru': [record()], 'autopotok.kg': () => { started.resolve(); return late.promise; } } });
  const pending = run(f, { deadlineAt: Date.now() + 5000 }); await startedBeforeCompletion(started, pending); t.mock.timers.tick(5000);
  const report = safe(await pending); assert.equal(report.code, 'REQUEST_TIMEOUT'); assert.equal(Object.hasOwn(report, 'id'), false); const snapshot = JSON.stringify(report);
  late.resolve(Response.json({ results: [record(autoListing(), explicit())] })); await setImmediate(); assert.equal(JSON.stringify(report), snapshot);
});

test('Extract respects the remaining caller budget and skips unusable provider-timeout edges', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1700000000000 });
  const short = fixture({ searches: [[record(URLS.trust, null)], []] }), skipped = safe(await run(short, { deadlineAt: Date.now() + 1500 }));
  assert.equal(skipped.code, 'REQUEST_TIMEOUT'); assert.equal(short.extractCalls.length, 0);
  const edge = fixture({ searches: [[record(URLS.trust, null)], []], extraction: { results: [{ url: URLS.trust, raw_content: explicit() }], failed_results: [] } }), found = safe(await run(edge, { deadlineAt: Date.now() + 1750 }));
  assert.equal(found.code, 'FOUND'); assert.equal(edge.extractCalls[0].timeout, 1);
  const started = deferred(), late = deferred(), f = fixture({ searches: [[record(URLS.trust, null)], []], extraction: () => { started.resolve(); return late.promise; } });
  const pending = run(f, { deadlineAt: Date.now() + 3750 }); await startedBeforeCompletion(started, pending); assert.equal(f.extractCalls[0].timeout, 1, 'The short caller budget reserves time for official confirmation'); t.mock.timers.tick(3500);
  const report = safe(await pending); assert.notEqual(report.code, 'FOUND'); const snapshot = JSON.stringify(report); late.resolve(Response.json({ results: [{ url: URLS.trust, raw_content: explicit() }] })); await setImmediate(); assert.equal(JSON.stringify(report), snapshot);
});

test('a farther caller deadline still retains the original forty-five-second maximum', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1700000000000 }); const started = deferred(), late = deferred();
  const f = fixture({ hostReplies: { 'encar.spb.ru': () => { started.resolve(); return late.promise; } } }), pending = run(f, { deadlineAt: Date.now() + 60000 }); await startedBeforeCompletion(started, pending); t.mock.timers.tick(45000);
  assert.equal(safe(await pending).code, 'REQUEST_TIMEOUT'); late.resolve(Response.json({ results: [record()] })); await setImmediate();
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

test('public Senat search-link validation preserves canonical public routes without granting detail proof', () => {
  for (const url of [
    'http://senatcars.ru/', 'http://www.senatcars.ru/?search=synthetic#results',
    'https://senatcars.ru/search?q=Jeep%20Wrangler&view=all#photo%201',
    'https://senatcars.ru/china/car/synthetic-fixture', 'https://senatcars.ru/?tokenize=public&session_title=public#token=section',
    'https://senatcars.ru/%D0%BF%D0%BE%D0%B8%D1%81%D0%BA?q=%25#section', 'https://senatcars.ru/поиск?q=тест#раздел',
    'HTTPS://WWW.SENATCARS.RU/search?q=synthetic#results'
  ]) assert.equal(validatedSenatSearchUrl(url), new URL(url).href, url);
  assert.equal(validatedOverseasSourceUrl('http://senatcars.ru/?search=synthetic'), '');
});

test('public Senat links reject raw-authority tricks, sensitive query keys and malformed escapes', () => {
  for (const url of [
    'https://senatcars.ru.evil.invalid/', 'https://evil.invalid/https://senatcars.ru/', 'https://user@senatcars.ru/',
    'https://senatcars.ru@evil.invalid/', 'https://senatcars.ru:443/', 'http://senatcars.ru:80/', 'https://www.senatcars.ru./',
    'https://%73enatcars.ru/', 'https://senatcars.ru%2e.evil.invalid/', 'https://senatcars.ru\\@evil.invalid/',
    ' https://senatcars.ru/', 'https://senatcars.ru/\nsearch', 'https://senatcars.ru/\u0000search',
    'https://senatcars.ru/%', 'https://senatcars.ru/%0', 'https://senatcars.ru/%GG', 'https://senatcars.ru/?q=%G0', 'https://senatcars.ru/#bad%'
  ]) assert.equal(validatedSenatSearchUrl(url), '', url);
  for (const key of ['token', 'access_token', 'refresh_token', 'api_key', 'apikey', 'secret', 'api_secret', 'authorization', 'password', 'jwt', 'session', 'sessionid', 'signature', 'sig']) {
    assert.equal(validatedSenatSearchUrl('https://senatcars.ru/?' + key + '=private'), '', key);
    assert.equal(validatedSenatSearchUrl('https://senatcars.ru/?' + key.toUpperCase() + '=private'), '', key);
  }
  assert.equal(validatedSenatSearchUrl('https://senatcars.ru/?%74oken=private'), '');
  assert.equal(validatedSenatSearchUrl('https://senatcars.ru/?api%5Fkey=private'), '');
});

test('public Senat link length limits apply to the canonical ASCII URL', () => {
  const prefix = 'https://senatcars.ru/', exact = prefix + 'a'.repeat(2048 - prefix.length);
  assert.equal(validatedSenatSearchUrl(exact), exact); assert.equal(Buffer.byteLength(exact), 2048);
  assert.equal(validatedSenatSearchUrl(exact + 'a'), ''); assert.equal(validatedSenatSearchUrl(prefix + '가'.repeat(300)), '');
  for (const value of [null, undefined, 42, {}, ['https://senatcars.ru/']]) assert.equal(validatedSenatSearchUrl(value), '');
});

test('an actual Senat Search home result remains a display-only source link without proof or extraction', async () => {
  const url = 'http://www.senatcars.ru/?search=synthetic#results';
  const f = fixture({ hostReplies: { 'senatcars.ru': [record(url, '# Public search result')] } }), report = safe(await run(f));
  assert.equal(report.code, 'SEARCH_NO_CANDIDATE'); assert.equal(report.counts.searchResults, 1); assert.equal(report.counts.candidateIds, 0); assert.equal(report.sources.find(row => row.source === 'senat').pages, 0);
  assert.deepEqual(report.sourceLinks, [{ source: 'senat', url }]); assert.equal(f.extractCalls.length, 0); assert.equal(f.calls.length, 9);
  const wrong = fixture({ hostReplies: { 'encar.spb.ru': [record(url, '# Public search result')] } }), ignored = safe(await run(wrong));
  assert.equal(ignored.counts.searchResults, 1); assert.deepEqual(ignored.sourceLinks || [], []); assert.equal(wrong.extractCalls.length, 0);
});

test('Senat display links are deduplicated, bounded and collected only from the requested Search source', async () => {
  const duplicate = fixture({ hostReplies: { 'senatcars.ru': [record('HTTPS://SENATCARS.RU/search?q=synthetic'), record('https://senatcars.ru/search?q=synthetic'), record('https://senatcars.ru/?token=private')] } }), deduplicated = safe(await run(duplicate));
  assert.deepEqual(deduplicated.sourceLinks, [{ source: 'senat', url: 'https://senatcars.ru/search?q=synthetic' }]); assert.equal(duplicate.extractCalls.length, 0);
  const urls = ['http://senatcars.ru/', 'https://senatcars.ru/china', 'https://www.senatcars.ru/search?q=synthetic#results'];
  const f = fixture({ hostReplies: { 'senatcars.ru': urls.map(url => record(url, '# Public search result')) } }), report = safe(await run(f));
  assert.deepEqual(report.sourceLinks, urls.map(url => ({ source: 'senat', url }))); assert.equal(f.calls.length, 9); assert.equal(report.counts.candidateIds, 0);
  const extracted = fixture({ searches: [[record(URLS.trust, null)], []], extraction: { results: [{ url: 'https://senatcars.ru/search?q=unrequested', raw_content: '# Public page' }], failed_results: [] } }), fromExtract = safe(await run(extracted));
  assert.deepEqual(fromExtract.sourceLinks || [], []);
});

test('cancelled Search cannot append a late Senat display link to the returned report', async () => {
  const controller = new AbortController(), started = deferred(), late = deferred();
  const f = fixture({ hostReplies: { 'senatcars.ru': () => { started.resolve(); return late.promise; } } }), pending = run(f, { signal: controller.signal });
  await startedBeforeCompletion(started, pending); controller.abort(); const report = safe(await pending); assert.equal(report.code, 'REQUEST_ABORTED'); const snapshot = JSON.stringify(report);
  late.resolve(Response.json({ results: [record('http://senatcars.ru/?search=late', '# Public page')] })); await setImmediate(); assert.equal(JSON.stringify(report), snapshot); assert.deepEqual(report.sourceLinks || [], []);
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

test('matching Senat passport and certificate leaves can establish one publisher document identity', async () => {
  const passport = senatDoc('passport'), certificate = senatDoc('certificate');
  const f = fixture({ searches: [[record(passport, documentRaw()), record(certificate, documentRaw())], []] }), report = safe(await run(f));
  assert.equal(report.code, 'FOUND'); assert.equal(report.id, ID); assert.equal(report.counts.candidateIds, 1); assert.equal(report.counts.verifiedIds, 1); assert.equal(report.sources.find(row => row.source === 'senat').explicitIdPages, 2);
  const app = fixture({ searches: [[record(passport, documentRaw()), record(certificate, documentRaw())], []] });
  const result = await findOverseasEncarAdvertisement({ plate: PLATE, env: { TAVILY_API_KEY: KEY }, fetchImpl: app.fetchImpl });
  assert.equal(result.provider, 'overseas'); assert.equal(result.id, ID); assert([passport, certificate].includes(result.sourceUrl));
});

test('one Senat document type, duplicate aliases or unequal full leaves cannot confirm an ID', async () => {
  for (const records of [
    [record(senatDoc('passport'), documentRaw())],
    [record(senatDoc('certificate'), documentRaw())],
    [record(senatDoc('passport'), documentRaw()), record(senatDoc('passport').replace('https://', 'https://www.') + '?utm_source=duplicate', documentRaw())],
    [record(senatDoc('passport'), documentRaw()), record(senatDoc('certificate', 'other-model-' + ID), documentRaw())]
  ]) {
    const f = fixture({ searches: [records, []] }), report = safe(await run(f)); assert.notEqual(report.code, 'FOUND'); assert.equal(report.counts.candidateIds, 1); assert.equal(report.counts.verifiedIds, 0); assert(report.checks.every(check => check.code === 'ENCAR_STATE_MISSING'));
    assert.equal(report.sources.find(row => row.source === 'senat').explicitIdPages, new Set(records.map(item => validatedOverseasSourceUrl(item.url))).size);
  }
});

test('different observed publisher-document IDs stay ambiguous, including cross-proof conflicts', async () => {
  for (const records of [
    [record(senatDoc('passport'), documentRaw()), record(senatDoc('certificate', 'synthetic-model-' + SECOND), documentRaw())],
    [record(senatDoc('passport'), documentRaw()), record(URLS.trust, explicit(PLATE, SECOND))]
  ]) {
    const f = fixture({ searches: [records, []] }), report = safe(await run(f)); assert.equal(report.code, 'ENCAR_AMBIGUOUS'); assert.equal(report.counts.verifiedIds, 0); assert.equal(Object.hasOwn(report, 'id'), false); assert(report.checks.every(check => check.code === 'ENCAR_STATE_MISSING'));
  }
});

test('Senat document proof requires a numeric suffix on both allowed document types and matching raw identity', async () => {
  for (const [url, raw, content] of [
    [URLS.senat + '-' + ID, documentRaw(), 'Source preview'],
    [URLS.senat, documentRaw(), 'Source preview'],
    ['https://senatcars.ru/korean/documentation/passport/synthetic-fixture', documentRaw(), 'Source preview'],
    [senatDoc('passport', '-' + ID), documentRaw(), 'Source preview'],
    [senatDoc('passport', 'synthetic-model-12345'), documentRaw(), 'Source preview'],
    [senatDoc('passport', 'synthetic-model-1234567890123'), documentRaw(), 'Source preview'],
    ['https://senatcars.ru/korean/documentation/registration/synthetic-model-' + ID, documentRaw(), 'Source preview'],
    ['https://alokar-cars.com/korean/documentation/passport/synthetic-model-' + ID, documentRaw(), 'Source preview'],
    [senatDoc('passport'), '# Document\nNo primary plate', 'Номер регистрации: ' + PLATE],
    [senatDoc('passport'), documentRaw(OTHER), 'Номер регистрации: ' + PLATE],
    [senatDoc('passport'), documentRaw() + '\n' + OTHER, 'Номер регистрации: ' + PLATE]
  ]) {
    const f = fixture({ searches: [[record(url, raw, { content })], []] }), report = safe(await run(f)); assert.notEqual(report.code, 'FOUND', url); assert.equal(report.counts.candidateIds, 0, url);
  }
  const f = fixture({ searches: [[record(senatDoc('passport'), '# Document\nNo primary plate', { content: 'Номер регистрации: ' + PLATE }), record(senatDoc('certificate'), '# Document\nNo primary plate', { content: 'Номер регистрации: ' + PLATE })], []] });
  assert.notEqual(safe(await run(f)).code, 'FOUND');
});

test('same-canonical raw contradictions veto document pairing regardless of duplicate order', async () => {
  for (const contraryRaw of [documentRaw(OTHER), documentRaw() + '\n' + OTHER]) for (const reverse of [false, true]) {
    const matching = record(senatDoc('passport'), documentRaw()), contrary = record(senatDoc('passport'), contraryRaw);
    const records = [...(reverse ? [contrary, matching] : [matching, contrary]), record(senatDoc('certificate'), documentRaw())];
    const f = fixture({ searches: [records, []] }), report = safe(await run(f)); assert.notEqual(report.code, 'FOUND'); assert.equal(report.counts.verifiedIds, 0); assert.equal(report.sources.find(row => row.source === 'senat').explicitIdPages, 1);
  }
});

test('fresh Extract document text cannot erase an earlier same-page raw contradiction', async () => {
  const passport = senatDoc('passport'), certificate = senatDoc('certificate');
  const f = fixture({ searches: [[record(passport, documentRaw(OTHER)), record(certificate, documentRaw())], []], extraction: { results: [{ url: passport, raw_content: documentRaw() }], failed_results: [] } });
  const report = safe(await run(f)); assert.notEqual(report.code, 'FOUND'); assert.equal(report.counts.verifiedIds, 0); assert.equal(f.extractCalls.length, 1); assert.equal(report.sources.find(row => row.source === 'senat').explicitIdPages, 1);
});

test('an unrelated wrong-plate page cannot veto a valid matching document pair', async () => {
  const f = fixture({ searches: [[record(senatDoc('passport'), documentRaw()), record(senatDoc('certificate'), documentRaw())], [record(URLS.alokar, explicit(OTHER, SECOND))]] }), report = safe(await run(f));
  assert.equal(report.code, 'FOUND'); assert.equal(report.id, ID); assert.equal(report.sources.find(row => row.source === 'senat').explicitIdPages, 2);
});

test('an Autopotok Encar-origin publisher page can associate its path ID without images', async () => {
  for (const [raw, content] of [
    [autoRaw(), PLATE + '. Даты объявления. Регистрация. 2025.11.20. Изменения. 2025.11.22.'],
    [autoRaw(), 'Synthetic preview\n' + PLATE + '. Даты объявления. Регистрация.'],
    [autoRaw(), PLATE], [autoRaw(), 'Номер автомобиля. ' + PLATE],
    [autoRaw(PLATE), 'Source preview'],
    ['# Vehicle\n**Объявление** с корейской\nплощадки **Encar**\n' + PLATE, 'Source preview']
  ]) {
    const f = fixture({ searches: [[record(autoListing(), raw, { content })], []] }), report = safe(await run(f));
    assert.equal(report.code, 'FOUND', content); assert.equal(report.id, ID); assert.equal(report.counts.candidateIds, 1); assert.equal(f.extractCalls.length, 0); assert.equal(f.calls.length, 7);
  }
});

test('the Autopotok publisher origin phrase must be visible in accepted raw primary source text', async () => {
  for (const extra of [
    { raw_content: '# Vehicle\nMileage 2000' }, { raw_content: autoRaw().replace('Encar', 'Kcar') },
    { raw_content: '# Vehicle\nMileage 2000\n<div hidden>' + autoOrigin + '</div>' },
    { raw_content: '# Vehicle\n`' + autoOrigin + '`' }, { raw_content: '# Vehicle\n```example\n' + autoOrigin + '\n```' },
    { raw_content: '# Vehicle\n[Details](https://example.invalid/a "' + autoOrigin + '")' },
    { raw_content: '# Vehicle\n![' + autoOrigin + '](https://images.invalid/a.jpg)' },
    { raw_content: '# Vehicle\nMileage 2000', title: autoOrigin }, { raw_content: null, title: autoOrigin }
  ]) {
    const f = fixture({ searches: [[record(autoListing(), autoRaw(), { content: PLATE + '. Даты объявления. Регистрация.', ...extra })], []] });
    assert.notEqual(safe(await run(f)).code, 'FOUND', JSON.stringify(extra));
  }
});

test('Autopotok bare indexed publisher identity rejects hidden, partial, conflicting and fragmented plates', async () => {
  for (const [raw, content] of [
    [autoRaw(OTHER), PLATE + '. Даты объявления.'], [autoRaw(PLATE) + '\n' + OTHER, PLATE + '. Даты объявления.'],
    [autoRaw(), 'Vehicle: ' + PLATE], [autoRaw(), 'https://example.invalid/' + PLATE],
    [autoRaw(), '![' + PLATE + '](https://images.invalid/a.jpg)'], [autoRaw(), '`' + PLATE + '`'],
    [autoRaw(), '128오6877. Даты объявления.'], [autoRaw(), PLATE + '8. Даты объявления.'],
    [autoRaw(), PLATE + '... Даты объявления.'], [autoRaw(), '... ' + PLATE + '. Даты объявления.'],
    [autoRaw(), 'Номер автомобиля. ... ' + PLATE], [autoRaw(), PLATE + '. Даты объявления.\n' + OTHER]
  ]) {
    const f = fixture({ searches: [[record(autoListing(), raw, { content })], []] }); assert.notEqual(safe(await run(f)).code, 'FOUND', content);
  }
  const titleOnly = fixture({ searches: [[record(autoListing(), autoRaw(), { title: PLATE, content: 'Source preview' })], []] });
  assert.notEqual(safe(await run(titleOnly)).code, 'FOUND');
});

test('Autopotok publisher URL numbers do not broaden any other source or path', async () => {
  for (const url of [URLS.trust, URLS.senat + '-' + ID, 'https://alokar-cars.com/apicars/car/' + ID + '/', URLS.makina + '-' + ID, 'https://autopotok.kg/cars/' + ID]) {
    const f = fixture({ searches: [[record(url, autoRaw(PLATE), { content: PLATE + '. Даты объявления.' })], []] }); assert.notEqual(safe(await run(f)).code, 'FOUND', url);
  }
});

test('Autopotok publisher path identity conflicts with any other observed requested-plate ID', async () => {
  const f = fixture({ searches: [[record(autoListing(), autoRaw(PLATE)), record(URLS.trust, explicit(PLATE, SECOND))], []] }), report = safe(await run(f));
  assert.equal(report.code, 'ENCAR_AMBIGUOUS'); assert.equal(report.counts.verifiedIds, 0); assert.equal(Object.hasOwn(report, 'id'), false);
});

test('same-canonical raw contradictions veto even a raw-matching Autopotok publisher record', async () => {
  for (const matching of [record(autoListing(), autoRaw(PLATE)), record(autoListing(), autoRaw(), { content: PLATE + '. Даты объявления. Регистрация.' })]) for (const contraryRaw of [autoRaw(OTHER), autoRaw(PLATE) + '\n' + OTHER]) for (const reverse of [false, true]) {
    const contrary = record(autoListing(), contraryRaw);
    const f = fixture({ searches: [reverse ? [contrary, matching] : [matching, contrary], []] }); assert.notEqual(safe(await run(f)).code, 'FOUND');
  }
});

test('fresh Extract publisher text cannot erase a prior same-canonical Autopotok raw contradiction', async () => {
  const url = autoListing();
  const f = fixture({ searches: [[record(url, autoRaw(OTHER), { content: PLATE + '. Даты объявления. Регистрация.' })], []], extraction: { results: [{ url, raw_content: autoRaw(PLATE) }], failed_results: [] } });
  const report = safe(await run(f)); assert.notEqual(report.code, 'FOUND'); assert.equal(f.extractCalls.length, 1);
});

test('blank Extract content and an earlier blank Search duplicate preserve the same-page nonblank indexed field', async () => {
  const url = autoListing(), content = PLATE + '. Даты объявления. Регистрация.';
  for (const blank of ['', ' \n ']) for (const duplicate of [false, true]) {
    const records = [...(duplicate ? [record(url, null, { content: '' })] : []), record(url, null, { content })];
    const f = fixture({ searches: [records, []], extraction: { results: [{ url, raw_content: autoRaw(), content: blank }], failed_results: [] } }), report = safe(await run(f));
    assert.equal(report.code, 'FOUND'); assert.equal(report.id, ID); assert.equal(f.calls.length, 8);
    const row = report.observations.find(value => value.phase === 'extract'); assert.equal(row.indexedContentPresent, true); assert.equal(row.indexedPlate, 'target'); assert.equal(row.indexedStandaloneMatched, true);
  }
  const contrary = fixture({ searches: [[record(url, null, { content })], []], extraction: { results: [{ url, raw_content: autoRaw(), content: OTHER + '. Даты объявления.' }], failed_results: [] } });
  assert.notEqual(safe(await run(contrary)).code, 'FOUND');
});

test('balanced visible emphasis may wrap whole origin and indexed fields but never assemble split identity', async () => {
  for (const [raw, content] of [
    ['# Vehicle\n**' + autoOrigin + '**\nMileage 2000', '**Номер автомобиля.** **' + PLATE + '**'],
    ['# Vehicle\n__' + autoOrigin + '__\nMileage 2000', '__Номер автомобиля.__ __' + PLATE + '__'],
    [autoRaw(), '**' + PLATE + '**. Даты объявления. Регистрация.']
  ]) { const f = fixture({ searches: [[record(autoListing(), raw, { content })], []] }); assert.equal(safe(await run(f)).code, 'FOUND'); }
  for (const [raw, content] of [
    [autoRaw(), 'Номер автомобиля. 28**오**6877'], [autoRaw(), 'Номер автомобиля. 28__오__6877'],
    [autoRaw().replace('Encar', 'En**ca**r'), PLATE + '. Даты объявления.'],
    [autoRaw() + '\n28**오**6877', 'Source preview']
  ]) { const f = fixture({ searches: [[record(autoListing(), raw, { content })], []] }); assert.notEqual(safe(await run(f)).code, 'FOUND'); }
});

test('exhausted Markdown work budget cannot leave partially normalized indexed proof', async () => {
  const content = '*a '.repeat(4000) + '\n**Номер автомобиля**. **' + PLATE + '**';
  const f = fixture({ searches: [[record(autoListing(), autoRaw(), { content })], []] }), report = safe(await run(f));
  assert.notEqual(report.code, 'FOUND');
  const row = report.observations.find(value => value.phase === 'search'); assert.equal(row.origin, 'encar'); assert.equal(row.indexedContentPresent, true); assert.equal(row.indexedFieldMatched, false);
});

test('origin and identity cannot be merged from different raw phases of one source page', async () => {
  for (const [searchRaw, extractedRaw] of [[autoRaw(), '# Vehicle\n' + PLATE], ['# Vehicle\n' + PLATE, autoRaw()]]) {
    const f = fixture({ searches: [[record(autoListing(), searchRaw, { content: 'Source preview' })], []], extraction: { results: [{ url: autoListing(), raw_content: extractedRaw, content: 'Source preview' }], failed_results: [] } });
    const report = safe(await run(f)); assert.notEqual(report.code, 'FOUND'); assert.equal(f.extractCalls.length, 1);
  }
});

test('observations expose bounded safe failure states and path hints without treating hints as proof', async () => {
  const f = fixture({ searches: [
    [record(URLS.trust, null), record(senatDoc('passport'), null), record(autoListing(), null)],
    [record(URLS.alokar, null), record(URLS.makina + '-' + ID, null)]
  ] }), report = safe(await run(f));
  assert.notEqual(report.code, 'FOUND'); assert.equal(report.counts.candidateIds, 0); assert.equal(report.observations.length, 5);
  for (const row of report.observations) {
    assert.equal(row.reason, 'no_body'); assert.equal(row.rawContentPresent, false);
    if (['trust', 'senat', 'autopotok'].includes(row.source)) { assert.equal(row.publisherIdHint, true); assert.equal(row.urlId, ID); }
    else { assert.equal(Object.hasOwn(row, 'urlId'), false); assert.equal(row.publisherIdHint, false); }
  }
  const markup = fixture({ searches: [[record(autoListing(), '<div hidden>' + autoOrigin + ' ' + PLATE + '</div>', { content: '`' + PLATE + '`' })], []] }), hidden = safe(await run(markup));
  const row = hidden.observations.find(value => value.phase === 'search'); assert.equal(row.rawContentPresent, true); assert.equal(row.indexedContentPresent, true); assert.equal(row.rawPlate, 'missing'); assert.equal(row.indexedPlate, 'missing');
});

test('observation page indexes are stable across duplicates and extraction while all rows stay within the cap', async () => {
  const records = [record(URLS.trust, null), record(URLS.trust, null), record('https://encar.spb.ru/auto/43123457/', null),
    ...Array.from({ length: 3 }, (_, index) => record('https://senatcars.ru/korean/car/observation-' + index, null)),
    ...Array.from({ length: 3 }, (_, index) => record(autoListing(String(43123457 + index)), null)),
    ...Array.from({ length: 3 }, (_, index) => record('https://alokar-cars.com/apicars/car/' + String(27198072 + index) + '/', null)),
    ...Array.from({ length: 3 }, (_, index) => record('https://makinakorea.com/al/makina/observation-' + index, null))];
  const f = fixture({ searches: [records, []], extraction: body => Response.json({ results: body.urls.map(url => ({ url, raw_content: '# Vehicle\nNo identity data' })), failed_results: [] }) }), report = safe(await run(f));
  assert.equal(report.counts.searchResults, 15); assert.equal(report.observations.length, 20); assert.equal(report.observations.filter(row => row.phase === 'search').length, 15); assert.equal(report.observations.filter(row => row.phase === 'extract').length, 5);
  const duplicate = report.observations.filter(row => row.phase === 'search' && row.source === 'trust' && row.urlId === ID); assert.equal(duplicate.length, 2); assert.equal(duplicate[0].pageIndex, duplicate[1].pageIndex);
  for (const row of report.observations.filter(value => value.phase === 'extract' && value.urlId)) {
    const original = report.observations.find(value => value.phase === 'search' && value.source === row.source && value.urlId === row.urlId); assert(original); assert.equal(row.pageIndex, original.pageIndex);
  }
});

test('same-page veto is visible in observations and application errors retain the same safe run report', async () => {
  const matching = record(autoListing(), autoRaw(PLATE)), contrary = record(autoListing(), autoRaw(OTHER));
  const f = fixture({ searches: [[matching, contrary], []] }), report = safe(await run(f)); assert.notEqual(report.code, 'FOUND');
  assert(report.observations.some(row => row.reason === 'page_conflict')); assert(report.observations.some(row => row.rawPlate === 'other'));
  const empty = fixture({ searches: [[], []] }); let error;
  try { await findOverseasEncarAdvertisement({ plate: PLATE, env: { TAVILY_API_KEY: KEY }, fetchImpl: empty.fetchImpl }); } catch (caught) { error = caught; }
  assert(error); assert.equal(error.code, 'SEARCH_NO_CANDIDATE'); const sameRun = safe(error.report); assert.equal(sameRun.code, error.code); assert.equal(sameRun.counts.searchRequests, 9); assert.equal(empty.calls.length, 9); assert.equal(empty.extractCalls.length, 0);
});

test('a missing-plate official gallery uses bounded official confirmation without claiming verification', async () => {
  for (const raw of [autoRaw(), null]) {
    const f = fixture({ searches: [[record(URLS.auto, raw, { images: [photo(), photoView()] })], []] }), report = safe(await run(f));
    assert.equal(report.code, 'ENCAR_ID_UNVERIFIED'); assert.deepEqual(report.candidates, [{ id: ID, source: 'autopotok' }]); assert.equal(report.counts.candidateIds, 1); assert.equal(report.counts.nativeRequests, 1); assert.equal(report.counts.verifiedIds, 0); assert.equal(report.checks.length, 1); assert.equal(report.checks[0].stateShape, 'official_page'); assert.equal(report.checks[0].code, 'ENCAR_STATE_MISSING'); assert.equal(Object.hasOwn(report, 'id'), false); assert.equal(f.extractCalls.length, 0); assert.equal(f.calls.length, 10);
  }
  const f = fixture({ searches: [[record(URLS.auto, autoRaw(), { images: [photo(), photoView()] })], []] }); let error;
  try { await findOverseasEncarAdvertisement({ plate: PLATE, env: { TAVILY_API_KEY: KEY }, fetchImpl: f.fetchImpl }); } catch (caught) { error = caught; }
  assert(error); assert.equal(error.code, 'ENCAR_ID_UNVERIFIED'); assert.deepEqual(safe(error.report).candidates, [{ id: ID, source: 'autopotok' }]); assert.equal(f.calls.length, 10); assert.equal(f.extractCalls.length, 0);
});

test('one primary CI photo previews a strict matching-plate hint but never a missing-plate hint', async () => {
  const matching = fixture({ searches: [[record(autoListing(), '# Vehicle\n' + PLATE, { images: [photo()] })], []] }), report = safe(await run(matching));
  assert.equal(report.code, 'ENCAR_ID_UNVERIFIED'); assert.deepEqual(report.candidates, [{ id: ID, source: 'autopotok' }]); assert.equal(report.counts.candidateIds, 1); assert.equal(report.counts.nativeRequests, 1); assert.equal(report.counts.verifiedIds, 0); assert.equal(matching.extractCalls.length, 0);
  const missing = fixture({ searches: [[record(autoListing(), '# Vehicle\nMileage 2000', { images: [photo()] })], []] }), absent = safe(await run(missing));
  assert.notEqual(absent.code, 'FOUND'); assert.equal(Object.hasOwn(absent, 'candidates'), false); assert.equal(absent.counts.candidateIds, 0); assert.equal(missing.extractCalls.length, 1);
});

test('primary explicit Encar references and Trust lot fields can preview IDs without borrowing route IDs', async () => {
  for (const [url, raw, sourceName] of [
    ['https://encar.spb.ru/auto/' + SECOND + '/', '# Vehicle\n[Original Encar](' + source(ID) + ')', 'trust'],
    [URLS.makina, '# Vehicle\nEncar ID: ' + ID, 'makina'],
    ['https://encar.spb.ru/auto/' + SECOND + '/', '# Vehicle\nЛот: ' + ID, 'trust']
  ]) {
    const f = fixture({ searches: [[record(url, raw)], []] }), report = safe(await run(f)); assert.equal(report.code, 'ENCAR_ID_UNVERIFIED'); assert.deepEqual(report.candidates, [{ id: ID, source: sourceName }]); assert.equal(report.counts.nativeRequests, 1); assert.equal(report.checks.length, 1); assert.equal(report.checks[0].stateShape, 'official_page'); assert.equal(f.extractCalls.length, 0);
  }
});

test('route and document path hints alone never become preview rows', async () => {
  const urls = [URLS.trust, senatDoc('passport'), senatDoc('certificate'), URLS.auto, URLS.alokar, URLS.makina + '-' + ID];
  const f = fixture({ searches: [urls.map(url => record(url, '# Vehicle\nMileage 2000')), []] }), report = safe(await run(f));
  assert.notEqual(report.code, 'FOUND'); assert.equal(report.counts.candidateIds, 0); assert.equal(Object.hasOwn(report, 'candidates'), false);
  const documents = fixture({ searches: [[record(senatDoc('passport'), documentRaw()), record(senatDoc('certificate'), documentRaw())], []] }), strict = safe(await run(documents));
  assert.equal(strict.code, 'FOUND'); assert.equal(strict.counts.candidateIds, 1); assert.equal(strict.counts.nativeRequests, 1); assert.equal(Object.hasOwn(strict, 'candidates'), false);
});

test('known other or multiple source plates and other Auto origins block preview evidence', async () => {
  for (const extra of [
    { raw_content: '# Vehicle\n' + OTHER }, { raw_content: '# Vehicle\n' + PLATE + '\n' + OTHER },
    { content: OTHER }, { content: PLATE + '\n' + OTHER },
    { raw_content: autoRaw().replace('Encar', 'Kcar') }, { raw_content: autoRaw() + '\nОбъявление с корейской площадки Kcar' }
  ]) {
    const f = fixture({ searches: [[record(URLS.auto, autoRaw(), { images: [photo(), photoView()], ...extra })], []] }), report = safe(await run(f));
    assert.notEqual(report.code, 'FOUND'); assert.equal(report.counts.candidateIds, 0); assert.equal(Object.hasOwn(report, 'candidates'), false);
  }
});

test('same-canonical contradictions suppress previews in either Search order and across Extract records', async () => {
  const eligible = record(URLS.auto, autoRaw(), { images: [photo(), photoView()] });
  for (const contrary of [record(URLS.auto, '# Vehicle\n' + OTHER), record(URLS.auto, '# Vehicle\nMileage 2000', { content: OTHER })]) for (const reverse of [false, true]) {
    const f = fixture({ searches: [reverse ? [contrary, eligible] : [eligible, contrary], []] }), report = safe(await run(f)); assert.equal(report.counts.candidateIds, 0); assert.equal(Object.hasOwn(report, 'candidates'), false);
  }
  const rawConflict = fixture({ searches: [[record(URLS.auto, '# Vehicle\n' + OTHER)], []], extraction: { results: [{ url: URLS.auto, raw_content: autoRaw(), images: [photo(), photoView()] }], failed_results: [] } });
  const blocked = safe(await run(rawConflict)); assert.equal(blocked.counts.candidateIds, 0); assert.equal(Object.hasOwn(blocked, 'candidates'), false); assert.equal(rawConflict.extractCalls.length, 1);
  const lateConflict = fixture({ searches: [[record(URLS.auto, null)], []], extraction: { results: [{ url: URLS.auto, raw_content: autoRaw(), images: [photo(), photoView()] }, { url: URLS.auto, raw_content: '# Vehicle\n' + OTHER }], failed_results: [] } });
  const suppressed = safe(await run(lateConflict)); assert.equal(suppressed.counts.candidateIds, 0); assert.equal(Object.hasOwn(suppressed, 'candidates'), false);
});

test('single-view recommendations, crop aliases and hidden or arbitrary numbers cannot create previews', async () => {
  for (const [url, raw, extra] of [
    [URLS.auto, autoRaw(), { images: [photo(), photo() + '?crop=small', photoProxy(photo())] }],
    [URLS.auto, autoRaw(), { images: [photo(), photo(SECOND), photo('54987654')] }],
    [URLS.alokar, '# Vehicle\nID: ' + ID + '\nLot: ' + ID, {}],
    [URLS.trust, '# Vehicle\n```example\nEncar ID: ' + ID + '\n```', {}],
    [URLS.trust, '# Vehicle\n<div hidden>Encar ID: ' + ID + '</div>', {}],
    [URLS.trust, '# Vehicle\n![Encar ID: ' + ID + '](https://images.invalid/a.jpg)', {}],
    [URLS.trust, '# Vehicle\nUnknown primary\n## Similar vehicles\nEncar ID: ' + ID, {}],
    [URLS.trust, '# Vehicle\nMileage 2000', { title: 'Encar ID: ' + ID }]
  ]) {
    const f = fixture({ searches: [[record(url, raw, extra)], []] }), report = safe(await run(f)); assert.equal(report.counts.candidateIds, 0); assert.equal(Object.hasOwn(report, 'candidates'), false);
  }
});

test('preview-only IDs stay bounded and stable with bounded official checks', async () => {
  const rows = Array.from({ length: 8 }, (_, index) => {
    const id = String(44999000 + index), url = index < 3 ? 'https://encar.spb.ru/auto/' + id + '/' : index < 6 ? URLS.senat + '-preview-' + index : URLS.makina + '-preview-' + index;
    return record(url, '# Vehicle\nEncar ID: ' + id);
  });
  const f = fixture({ searches: [rows, []] }), report = safe(await run(f)); assert.equal(report.code, 'ENCAR_ID_UNVERIFIED'); assert.equal(report.counts.candidateIds, 6); assert.equal(report.counts.nativeRequests, 3); assert.equal(report.counts.verifiedIds, 0); assert.equal(report.checks.length, 3); assert(report.checks.every(check => check.stateShape === 'official_page' && check.code === 'ENCAR_STATE_MISSING')); assert.equal(report.candidates.length, 6); assert.equal(f.extractCalls.length, 0);
  const again = fixture({ searches: [rows, []] }); assert.deepEqual(safe(await run(again)).candidates, report.candidates);
});

test('strict publisher-document IDs retain priority in the bounded strict-plus-preview union', async () => {
  const previews = Array.from({ length: 6 }, (_, index) => {
    const id = String(44999000 + index), url = index < 3 ? 'https://encar.spb.ru/auto/' + id + '/' : 'https://alokar-cars.com/apicars/car/' + String(27198072 + index) + '/';
    return record(url, '# Vehicle\nEncar ID: ' + id);
  });
  const f = fixture({ searches: [[record(senatDoc('passport'), documentRaw()), record(senatDoc('certificate'), documentRaw()), ...previews], []] }), report = safe(await run(f));
  assert.equal(report.code, 'FOUND'); assert.equal(report.id, ID); assert.equal(report.counts.candidateIds, 6); assert.equal(report.counts.nativeRequests, 1); assert.equal(report.checks.length, 1); assert(report.candidates.length <= 5); assert(!report.candidates.some(row => row.id === ID));
});

test('preview fast paths retain partial search failures and never start an extra extraction', async () => {
  for (const [status, code] of [[401, 'SEARCH_AUTH_FAILED'], [429, 'SEARCH_RATE_LIMITED'], [503, 'SEARCH_UNAVAILABLE']]) {
    const f = fixture({ hostReplies: { 'encar.spb.ru': new Response('PRIVATE_SOURCE', { status }), 'autopotok.kg': [record(URLS.auto, autoRaw(), { images: [photo(), photoView()] })] } }), report = safe(await run(f));
    assert.equal(report.code, code); assert.deepEqual(report.candidates, [{ id: ID, source: 'autopotok' }]); assert.equal(report.counts.nativeRequests, 1); assert.equal(f.extractCalls.length, 0); assert.equal(f.calls.length, status === 503 ? 10 : 8);
  }
});

test('cancelled extraction cannot append a late preview to the returned safe report', async () => {
  const controller = new AbortController(), started = deferred(), late = deferred();
  const f = fixture({ searches: [[record(URLS.auto, null)], []], extraction: () => { started.resolve(); return late.promise; } }), pending = run(f, { signal: controller.signal });
  await startedBeforeCompletion(started, pending); controller.abort(); const report = safe(await pending); assert.equal(report.code, 'REQUEST_ABORTED'); const snapshot = JSON.stringify(report);
  late.resolve(Response.json({ results: [{ url: URLS.auto, raw_content: autoRaw(), images: [photo(), photoView()] }], failed_results: [] })); await setImmediate(); assert.equal(JSON.stringify(report), snapshot);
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
  assert.equal(report.code, 'FOUND'); assert.equal(report.id, ID); assert.equal(report.counts.candidateIds, 1); assert.equal(f.calls.length, 7);
});

test('one matching raw primary publisher can establish a gallery association with two distinct photo paths', async () => {
  const raw = gallery() + '\n\n![Second view](' + photo().replace('_002.jpg', '_003.jpg') + '?crop=large)';
  const f = fixture({ searches: [[], [record(URLS.alokar, raw)]] }), report = safe(await run(f));
  assert.equal(report.code, 'FOUND'); assert.equal(report.id, ID); assert.equal(f.extractCalls.length, 0);
});

test('Autopotok photo proxies normalize only source-bound canonical official galleries without fetching images', async () => {
  const images = [photoProxy(photo()), photoProxy(photoView())];
  for (const asRaw of [true, false]) {
    const raw = '# Vehicle\nLicense plate: ' + PLATE + (asRaw ? '\n' + images.map(url => '![View](' + url + ')').join('\n') : '');
    const f = fixture({ searches: [[record(autoListing(), raw, asRaw ? {} : { images })], []] }), report = safe(await run(f));
    assert.equal(report.code, 'FOUND'); assert.equal(report.id, ID); assert.equal(f.calls.length, 7); assert.equal(f.extractCalls.length, 0);
    const row = report.observations.find(value => value.phase === 'search'); assert.equal(row.origin, 'missing'); assert.equal(row.ciImagesPresent, true); assert.equal(row.multiViewPresent, true);
  }
  for (const alphabet of ['base64', 'base64url']) {
    const first = photo() + '?crop=~~', second = photoView() + '?crop=??';
    const f = fixture({ searches: [[record(autoListing(), '# Vehicle\n' + PLATE, { images: [photoProxy(first, alphabet), photoProxy(second, alphabet)] })], []] });
    assert.equal(safe(await run(f)).code, 'FOUND', alphabet);
  }
});

test('direct, crop and wrapped aliases of one canonical image path never manufacture multiple views', async () => {
  const f = fixture({ searches: [[record(autoListing(), '# Vehicle\n' + PLATE, { images: [photo(), photo() + '?crop=small', photoProxy(photo()), photoProxy(photo() + '?crop=large')] })], []] }), report = safe(await run(f));
  assert.notEqual(report.code, 'FOUND'); const row = report.observations.find(value => value.phase === 'search'); assert.equal(row.ciImagesPresent, true); assert.equal(row.multiViewPresent, false);
});

test('photo-proxy normalization never applies to another registered source', async () => {
  for (const url of [URLS.trust, URLS.senat, URLS.alokar, URLS.makina]) {
    const f = fixture({ searches: [[record(url, '# Vehicle\n' + PLATE, { images: [photoProxy(photo()), photoProxy(photoView())] })], []] }), report = safe(await run(f));
    assert.notEqual(report.code, 'FOUND'); assert.equal(report.counts.candidateIds, 0); assert.equal(report.observations.find(value => value.phase === 'search').ciImagesPresent, false);
  }
});

test('malformed proxy encodings, wrapper destinations and decoded CI paths cannot supply gallery IDs', async () => {
  const invalid = [
    url => photoProxy(url).replace('autopotok.kg', 'autopotok.kg.evil.invalid'), url => photoProxy(url).replace('https:', 'http:'),
    url => photoProxy(url).replace('/960/', '/640/'), url => photoProxy(url) + '?crop=small', url => photoProxy(url) + '#view',
    url => photoProxy(url).replace('autopotok.kg', 'user@autopotok.kg'), url => photoProxy(url).replace('autopotok.kg', 'autopotok.kg:443'),
    url => photoProxy(url).replace('/960/a', '/960/%61'), url => photoProxy(url).replace('.webp', '=.webp'),
    url => photoProxy(url).replace('.webp', '.jpg'), url => photoProxy(url).replace('/960/', '/960/../960/'),
    url => photoProxy(photoProxy(url)), url => photoProxy(url.replace('ci.encar.com', 'foreign.invalid')),
    url => photoProxy(url.replace('/pic4312/', '/pic9999/')),
    url => photoProxy(url.replace('ci.encar.com', 'ci.encar.com:443')), url => photoProxy(url.replace('/43123456_', '/%34' + ID.slice(1) + '_')),
    url => photoProxy(url.replace('/pic4312/', '/temporary/../pic4312/')), url => photoProxy(url + '?crop=한'),
    url => photoProxy(url).replace(/w\.webp$/u, 'x.webp'),
    url => { const token = Buffer.from(url + '?crop=~~~~~~~?~~').toString('base64').replace(/=+$/u, '').replace(/\//gu, '_'); assert(token.includes('+') && token.includes('_')); return 'https://autopotok.kg/api/img/960/' + token + '.webp'; }
  ];
  for (const make of invalid) {
    const f = fixture({ searches: [[record(autoListing(), '# Vehicle\n' + PLATE, { images: [make(photo()), make(photoView())] })], []] }), report = safe(await run(f));
    assert.notEqual(report.code, 'FOUND'); assert.equal(report.counts.candidateIds, 0); assert.equal(report.observations.find(value => value.phase === 'search').ciImagesPresent, false);
  }
});

test('wrapped metadata galleries preserve qualifying-ID conflicts and ignore one-view recommendations', async () => {
  const target = [photoProxy(photo()), photoProxy(photoView())], thumbnails = Array.from({ length: 4 }, (_, index) => photoProxy(photo(String(43999000 + index))));
  const f = fixture({ searches: [[record(autoListing(), '# Vehicle\n' + PLATE, { images: [...target, ...thumbnails] })], []] }); assert.equal(safe(await run(f)).code, 'FOUND');
  const conflict = fixture({ searches: [[record(autoListing(), '# Vehicle\n' + PLATE, { images: [...target, photoProxy(photo(SECOND)), photoProxy(photoView(SECOND))] })], []] }), report = safe(await run(conflict));
  assert.equal(report.code, 'ENCAR_AMBIGUOUS'); assert.equal(report.counts.verifiedIds, 0); assert.equal(Object.hasOwn(report, 'id'), false);
});

test('a complete publisher-specific indexed plate field can supplement accepted raw primary text without a plate', async () => {
  const images = Array.from({ length: 4 }, (_, index) => photo().replace('_002.jpg', '_' + String(index + 2).padStart(3, '0') + '.jpg'));
  for (const [url, content] of [
    [URLS.auto, 'Назначение. 2 · Год. 2025 · Номер автомобиля. ' + PLATE + ' · Тип автомобиля. 1 · Займ. 0 · Бизнес. 0 · Дата регистрации. 27.11.2026 · Открытые данные. Да.'], [URLS.auto, 'Номер авто: ' + PLATE],
    [URLS.trust, 'Номер автомобиля: ' + PLATE], [URLS.senat, 'Номер регистрации: ' + PLATE],
    [URLS.alokar, 'رقم اللوحة: ' + PLATE], [URLS.makina, 'Targa në Kore: ' + PLATE], [URLS.makina, 'Госномер в Корее: ' + PLATE]
  ]) {
    const f = fixture({ searches: [[record(url, '# Vehicle\nMileage 2000', { content, images })], []] }), report = safe(await run(f));
    assert.equal(report.code, 'FOUND', content); assert.equal(report.id, ID); assert.equal(f.extractCalls.length, 0);
    const row = report.sources.find(value => value.source === (url === URLS.auto ? 'autopotok' : url === URLS.trust ? 'trust' : url === URLS.senat ? 'senat' : url === URLS.alokar ? 'alokar' : 'makina'));
    assert.equal(row.rawPages, 1); assert.equal(row.plateMatchedPages, 1); assert.equal(row.photoIdPages, 1);
  }
});

test('indexed source identity cannot override raw conflicts or use fragments, markup or one photo path', async () => {
  const raw = '# Vehicle\nMileage 2000', content = 'Номер автомобиля. ' + PLATE, views = [photo(), photo().replace('_002.jpg', '_003.jpg')];
  for (const extra of [
    { raw_content: '# Vehicle\n' + OTHER }, { raw_content: '# Vehicle\n' + PLATE + '\n' + OTHER },
    { content: 'Номер автомобиля. ... ' + PLATE }, { content: 'Номер автомобиля.\n...\n' + PLATE },
    { content: 'Номер автомобиля. ![' + PLATE + '](https://images.invalid/a.jpg)' },
    { content: 'Номер автомобиля. `' + PLATE + '`' }, { content: 'Номер автомобиля. https://example.invalid/' + PLATE },
    { content: 'Номер регистрации: ' + PLATE }, { content: content + '\n' + OTHER },
    { images: [photo()] }, { images: [photo() + '?crop=small', photo() + '?crop=large'] }
  ]) {
    const f = fixture({ searches: [[record(URLS.auto, raw, { content, images: views, ...extra })], []] }), report = safe(await run(f));
    assert.notEqual(report.code, 'FOUND', JSON.stringify(extra));
  }
});

test('indexed plate evidence requires raw primary content and survives only same-source extraction', async () => {
  const content = 'Номер автомобиля. ' + PLATE, images = [photo(), photo().replace('_002.jpg', '_003.jpg')];
  const missing = fixture({ searches: [[record(URLS.auto, null, { content, images })], []] });
  assert.notEqual(safe(await run(missing)).code, 'FOUND');
  const f = fixture({ searches: [[record(URLS.auto, null, { content })], []], extraction: { results: [{ url: URLS.auto, raw_content: '# Vehicle\nMileage 2000', images }], failed_results: [] } }), report = safe(await run(f));
  assert.equal(report.code, 'FOUND'); assert.equal(report.id, ID); assert.equal(f.extractCalls.length, 1);
});

test('same-page raw contradictions veto indexed proof across duplicate Search records and fresh extraction', async () => {
  const content = 'Номер автомобиля. ' + PLATE, images = [photo(), photo().replace('_002.jpg', '_003.jpg')];
  const matching = record(URLS.auto, '# Vehicle\nMileage 2000', { content, images }), contrary = record(URLS.auto, '# Vehicle\n' + OTHER);
  for (const records of [[matching, contrary], [contrary, matching]]) {
    const f = fixture({ searches: [records, []] }); assert.notEqual(safe(await run(f)).code, 'FOUND');
  }
  const f = fixture({ searches: [[record(URLS.auto, '# Vehicle\n' + OTHER, { content })], []], extraction: { results: [{ url: URLS.auto, raw_content: '# Vehicle\nMileage 2000', images }], failed_results: [] } });
  const report = safe(await run(f)); assert.notEqual(report.code, 'FOUND'); assert.equal(f.extractCalls.length, 1);
});

test('source-bound Search images can establish agreement while global Search images cannot', async () => {
  const pages = [URLS.alokar, URLS.makina].map(url => record(url, '# Vehicle\nLicense plate: ' + PLATE, { images: [photo() + '?crop=small'] }));
  const f = fixture({ searches: [[], Response.json({ results: pages, images: [photo(SECOND)] })] }), report = safe(await run(f));
  assert.equal(report.code, 'FOUND'); assert.equal(report.id, ID); assert.equal(f.extractCalls.length, 0); assert.equal(f.calls.length, 7);
  const globalOnly = fixture({ searches: [[], Response.json({ results: pages.map(({ images, ...page }) => page), images: [photo()] })] });
  assert.notEqual(safe(await run(globalOnly)).code, 'FOUND');
});

test('per-source diagnostics count unique pages and bound extraction results without revealing source data', async () => {
  const wrong = 'https://encar.spb.ru/auto/43999998/', missing = 'https://encar.spb.ru/auto/43999997/';
  const f = fixture({ searches: [
    [record(URLS.trust, '# Vehicle\nLicense plate: ' + PLATE), record(wrong, explicit(OTHER, SECOND)), record(missing, null)],
    [record(URLS.alokar, '# Vehicle\nLicense plate: ' + PLATE), record(URLS.makina, null), record(URLS.makina + '?utm_source=duplicate', null)]
  ], extraction: {
    results: [{ url: missing, raw_content: explicit() }, { url: missing, raw_content: explicit() }, { url: URLS.alokar, raw_content: gallery() }, { url: URLS.senat, raw_content: explicit(PLATE, SECOND) }],
    failed_results: [{ url: URLS.makina, error: 'PRIVATE_SOURCE' }, { url: URLS.makina, error: 'PRIVATE_SOURCE' }, { url: URLS.senat, error: 'PRIVATE_SOURCE' }]
  } });
  const report = safe(await run(f)); assert.equal(report.code, 'FOUND'); assert.equal(report.id, ID); assert.equal(f.extractCalls.length, 1);
  const observed = new Set([URLS.trust, wrong, missing, URLS.alokar, URLS.makina]);
  assert(f.extractCalls[0].urls.every(url => observed.has(url))); assert(f.extractCalls[0].urls.includes(missing)); assert(f.extractCalls[0].urls.includes(URLS.makina));
  const row = (source, values = {}) => ({ source, pages: 0, rawPages: 0, plateMatchedPages: 0, explicitIdPages: 0, photoIdPages: 0, extractedPages: 0, failedExtractPages: 0, ...values });
  assert.deepEqual(report.sources, [
    row('trust', { pages: 3, rawPages: 3, plateMatchedPages: 2, explicitIdPages: 1, extractedPages: 1 }),
    row('senat'), row('autopotok'),
    row('alokar', { pages: 1, rawPages: 1, plateMatchedPages: 1, photoIdPages: 1, extractedPages: 1 }),
    row('makina', { pages: 1, failedExtractPages: 1 }), ...SOURCES.slice(5).map(source => row(source))
  ]);
  for (const secret of [PLATE, OTHER, KEY, 'PRIVATE_SOURCE', 'https://', 'http://', 'raw_content', 'utm_source']) assert.equal(JSON.stringify(report.sources).includes(secret), false);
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
  const report = safe(await run(f)); assert.equal(report.code, 'FOUND'); assert.deepEqual(f.extractCalls[0].urls, [observed]); assert.equal(f.calls.length, 10);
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
  const urls = [URLS.trust, 'https://encar.spb.ru/auto/' + SECOND + '/', URLS.senat, URLS.senat + '-second', autoListing(), URLS.alokar];
  const f = fixture({ searches: [[...urls.map(url => record(url, null)), record(urls[0], null)], [record('https://unknown.invalid/auto/' + ID, null)]] });
  const report = safe(await run(f)); assert.notEqual(report.code, 'FOUND'); assert.equal(f.extractCalls.length, 1); assert.equal(f.extractCalls[0].urls.length, 5);
  assert(f.extractCalls[0].urls.every(url => urls.includes(url)));
});

test('six unique reviewed IDs remain bounded across five singleton searches', async () => {
  const records = Array.from({ length: 8 }, (_, index) => {
    const id = String(43123456 + index), url = index < 3 ? 'https://encar.spb.ru/auto/' + id + '/' : index < 6 ? URLS.senat + '-' + index : 'https://alokar-cars.com/apicars/car/' + id + '/';
    return record(url, explicit(PLATE, id));
  });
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
    assert.equal(report.code, code); assert.equal(report.upstreamStatus, status); assert.equal(f.extractCalls.length, 0); assert(f.calls.length <= 9);
  }
});

test('malformed and oversized search bodies never become proof or launch extraction', async () => {
  for (const response of [
    new Response('{broken PRIVATE_SOURCE', { headers: { 'Content-Type': 'application/json' } }), new Response('{}', { headers: { 'Content-Type': 'text/html' } }),
    new Response('{}', { headers: { 'Content-Type': 'application/json', 'Content-Length': String(2 * 1024 * 1024 + 1) } }), Response.json({ results: [], padding: 'x'.repeat(2 * 1024 * 1024) }),
    Response.json({ results: Array.from({ length: 4 }, () => record()) })
  ]) { const f = fixture({ searches: [response, []] }), report = safe(await run(f)); assert.equal(report.code, 'SEARCH_UNAVAILABLE'); assert.equal(f.extractCalls.length, 0); }
});

test('malformed and oversized extraction bodies remain bounded and cannot promote source previews', async () => {
  for (const extraction of [
    new Response('{broken PRIVATE_SOURCE', { headers: { 'Content-Type': 'application/json' } }), new Response('{}', { headers: { 'Content-Type': 'text/html' } }),
    new Response('{}', { headers: { 'Content-Type': 'application/json', 'Content-Length': String(2 * 1024 * 1024 + 1) } }), Response.json({ results: [], padding: 'x'.repeat(2 * 1024 * 1024) })
  ]) {
    const f = fixture({ searches: [[record(URLS.trust, null, { content: labelled() })], []], extraction }), report = safe(await run(f));
    assert.notEqual(report.code, 'FOUND'); assert.equal(f.extractCalls.length, 1); assert.equal(f.calls.length, 8);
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
  const f = fixture({ searches: [() => { started.resolve(); return late.promise; }, []] }), pending = run(f); await startedBeforeCompletion(started, pending); t.mock.timers.tick(14000);
  assert.equal(safe(await pending).code, 'SEARCH_UNAVAILABLE'); late.resolve(Response.json({ results: [record()] })); await setImmediate();
});

test('extraction has its own twenty-five-second deadline and no retry', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const started = deferred(), late = deferred();
  const f = fixture({ searches: [[record(URLS.trust, null)], []], extraction: () => { started.resolve(); return late.promise; } }), pending = run(f); await startedBeforeCompletion(started, pending); t.mock.timers.tick(25000);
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

test('an exact-plate TLV detail-route ID survives a missing official body only as a selectable unverified candidate', async () => {
  const plate = '47저8554', id = '43251781', url = 'https://tlv-auto-korea.kg/catalog/' + id;
  const f = fixture({ queryPlate: plate, searches: [[record(url, '# Vehicle\n\nНомер автомобиля: ' + plate)], []] });
  const report = safe(await run(f, { plate }));
  assert.equal(report.code, 'ENCAR_ID_UNVERIFIED'); assert.deepEqual(report.candidates, [{ id, source: 'tlv' }]);
  assert.equal(report.counts.candidateIds, 1); assert.equal(report.counts.nativeRequests, 1); assert.equal(report.counts.verifiedIds, 0);
  assert.deepEqual(report.checks.map(({ id, code }) => ({ id, code })), [{ id, code: 'ENCAR_STATE_MISSING' }]);
  assert.equal(f.nativeExtractCalls.length, 1); assert.equal(Object.hasOwn(report, 'id'), false);
  assert(!JSON.stringify(report).includes(plate));
  const app = fixture({ queryPlate: plate, searches: [[record(url, '# Vehicle\n\nНомер автомобиля: ' + plate)], []] });
  await assert.rejects(findOverseasEncarAdvertisement({ plate, env: { TAVILY_API_KEY: KEY }, fetchImpl: app.fetchImpl }), error => error.code === 'ENCAR_ID_UNVERIFIED' && error.report?.candidates?.[0]?.id === id);
});

test('TLV route fallback uses the requested full plate from primary raw or indexed text without hardcoded vehicle identity', async () => {
  for (const [plate, id, indexed] of [['378더9436', '54987654', false], ['28오6877', '43123456', true]]) {
    const url = 'https://tlv-auto-korea.kg/catalog/' + id, raw = indexed ? null : '# Vehicle\nLicense plate: ' + plate;
    const f = fixture({ queryPlate: plate, searches: [[record(url, raw, indexed ? { content: '# Vehicle\n\n' + plate } : {})], []] });
    const report = safe(await run(f, { plate }));
    assert.equal(report.code, 'ENCAR_ID_UNVERIFIED'); assert.deepEqual(report.candidates, [{ id, source: 'tlv' }]); assert.equal(report.counts.verifiedIds, 0);
  }
});

test('TLV route fallback rejects missing, partial, conflicting, related-only and multiple full plates', async () => {
  const url = 'https://tlv-auto-korea.kg/catalog/' + ID;
  for (const [raw, content] of [
    ['# Vehicle\nNo plate', 'No plate'], ['# Vehicle\n6877', 'No plate'],
    ['# Vehicle\n' + OTHER, PLATE], ['# Vehicle\n' + PLATE, OTHER],
    ['# Vehicle\n' + PLATE + '\n' + OTHER, PLATE], ['# Vehicle', PLATE + '\n' + OTHER],
    ['# Vehicle\nNo primary plate\n## Similar vehicles\n' + PLATE, 'No plate']
  ]) {
    const f = fixture({ searches: [[record(url, raw, { content })], []] }), report = safe(await run(f));
    assert.notEqual(report.code, 'FOUND'); assert(!report.candidates?.some(row => row.id === ID)); assert(f.nativeExtractCalls.length <= 1, 'Existing discovery hints may still receive one bounded official check');
  }
});

test('TLV route fallback retains a conflict discovered by a higher-ranked search hit or later source extraction', async () => {
  const url = 'https://tlv-auto-korea.kg/catalog/' + ID, target = record(url, '# Vehicle\n' + PLATE), conflict = record(url, '# Vehicle\n' + OTHER);
  for (const records of [[target, conflict], [conflict, target]]) {
    const f = fixture({ searches: [records, []] }), report = safe(await run(f));
    assert(!report.candidates?.some(row => row.id === ID)); assert.equal(f.nativeExtractCalls.length, 0);
  }
  const f = fixture({ searches: [[target], []], extraction: { results: [conflict], failed_results: [] } }), report = safe(await run(f));
  assert(!report.candidates?.some(row => row.id === ID)); assert.equal(f.nativeExtractCalls.length, 0);
});

test('TLV route candidates honor rejection and do not expose an alias of a rejected canonical ID', async () => {
  const url = 'https://tlv-auto-korea.kg/catalog/' + ID, rows = [record(url, '# Vehicle\n' + PLATE)];
  const rejected = fixture({ searches: [rows, []] }), rejectedReport = await run(rejected, { excludeIds: [ID] });
  assert(!rejectedReport.candidates?.some(row => row.id === ID)); assert.equal(rejected.nativeExtractCalls.length, 0); assert(!JSON.stringify(rejectedReport).includes(ID));
  const alias = fixture({ searches: [rows, []] }), fetch = alias.fetchImpl;
  alias.fetchImpl = async (endpoint, options) => {
    const response = await fetch(endpoint, options), body = JSON.parse(options.body);
    if (endpoint === EXTRACT && body.urls.every(url => url.startsWith('https://fem.encar.com/'))) return Response.json({ results: [{ url: source(ID), raw_content: '차량번호: ' + PLATE + '\n등록번호: ' + SECOND }] });
    return response;
  };
  const aliasReport = await run(alias, { excludeIds: [SECOND] });
  assert(!aliasReport.candidates?.length); assert(!JSON.stringify(aliasReport).includes(ID)); assert(!JSON.stringify(aliasReport).includes(SECOND)); assert.equal(alias.nativeExtractCalls.length, 1);
});

test('a contrary official vehicle identity cannot be offered by the TLV route fallback', async () => {
  const url = 'https://tlv-auto-korea.kg/catalog/' + ID, f = fixture({ searches: [[record(url, '# Vehicle\n' + PLATE)], []] }), fetch = f.fetchImpl;
  f.fetchImpl = async (endpoint, options) => {
    const response = await fetch(endpoint, options), body = JSON.parse(options.body);
    if (endpoint === EXTRACT && body.urls.every(url => url.startsWith('https://fem.encar.com/'))) return Response.json({ results: [{ url: source(ID), raw_content: '차량번호: ' + OTHER + '\n등록번호: ' + ID }] });
    return response;
  };
  const report = await run(f); assert.notEqual(report.code, 'FOUND'); assert(!report.candidates?.some(row => row.id === ID)); assert.equal(report.checks[0].code, 'ENCAR_PLATE_MISMATCH');
});

test('unconfirmed route fallback does not generalize to other publisher inventory IDs or unapproved URL shapes', async () => {
  for (const url of ['https://vostokdrive.by/car/' + ID, 'https://autopotok.kg/catalog/korea/' + ID, 'https://tlv-auto-korea.kg/other/' + ID, 'https://unregistered.invalid/catalog/' + ID]) {
    const f = fixture({ searches: [[record(url, '# Vehicle\nLicense plate: ' + PLATE)], []] }), report = safe(await run(f));
    assert.notEqual(report.code, 'FOUND'); assert(!report.candidates?.some(row => row.id === ID));
  }
});

test('a matching TLV route candidate does not reuse a higher-ranked Trust listing with a contrary plate', async () => {
  const tlv = 'https://tlv-auto-korea.kg/catalog/' + ID;
  const f = fixture({ searches: [[record('https://encar.spb.ru/auto/' + SECOND + '/', explicit(OTHER, SECOND)), record(tlv, '# Vehicle\n' + PLATE)], []] });
  const report = safe(await run(f)); assert.equal(report.code, 'ENCAR_ID_UNVERIFIED'); assert.deepEqual(report.candidates, [{ id: ID, source: 'tlv' }]);
  assert.deepEqual(f.nativeExtractCalls.flatMap(call => call.urls), [source(ID)]); assert.equal(report.counts.verifiedIds, 0);
});

test('official read failure exposes only the unverified TLV route candidate and never manufactures FOUND', async () => {
  const f = fixture({ searches: [[record('https://tlv-auto-korea.kg/catalog/' + ID, '# Vehicle\n' + PLATE)], []] }), fetch = f.fetchImpl;
  f.fetchImpl = async (endpoint, options) => {
    const response = await fetch(endpoint, options), body = JSON.parse(options.body);
    return endpoint === EXTRACT && body.urls.every(url => url.startsWith('https://fem.encar.com/')) ? new Response('PRIVATE_SOURCE', { status: 503 }) : response;
  };
  const report = await run(f); assert.notEqual(report.code, 'FOUND'); assert.deepEqual(report.candidates, [{ id: ID, source: 'tlv' }]); assert.equal(report.counts.verifiedIds, 0); assert.equal(report.checks[0].code, 'ENCAR_UNAVAILABLE'); assert.equal(f.nativeExtractCalls.length, 1);
});

test('TLV canonical aliases remain hidden as route candidates when canonical verification is incomplete', async () => {
  const f = fixture({ searches: [[record('https://tlv-auto-korea.kg/catalog/' + ID, '# Vehicle\n' + PLATE)], []] }), fetch = f.fetchImpl;
  f.fetchImpl = async (endpoint, options) => {
    const response = await fetch(endpoint, options), body = JSON.parse(options.body);
    if (endpoint === EXTRACT && body.urls.includes(source(ID))) return Response.json({ results: [{ url: source(ID), raw_content: '차량번호: ' + PLATE + '\n등록번호: ' + SECOND }] });
    return response;
  };
  const report = await run(f); assert.notEqual(report.code, 'FOUND'); assert(!report.candidates?.length); assert.equal(f.nativeExtractCalls.length, 2); assert.equal(report.counts.verifiedIds, 0);
});

test('complete official TLV identity keeps the existing strict FOUND behavior', async () => {
  const url = 'https://tlv-auto-korea.kg/catalog/' + ID, f = fixture({ searches: [[record(url, '# Vehicle\n' + PLATE)], []] }), fetch = f.fetchImpl;
  f.fetchImpl = async (endpoint, options) => {
    const response = await fetch(endpoint, options), body = JSON.parse(options.body);
    if (endpoint === EXTRACT && body.urls.includes(source(ID))) return Response.json({ results: [{ url: source(ID), raw_content: '차량번호: ' + PLATE + '\n등록번호: ' + ID }] });
    return response;
  };
  const report = safe(await run(f)); assert.equal(report.code, 'FOUND'); assert.equal(report.id, ID); assert.equal(report.counts.verifiedIds, 1); assert.equal(f.nativeExtractCalls.length, 1);
});
