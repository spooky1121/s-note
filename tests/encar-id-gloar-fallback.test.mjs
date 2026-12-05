import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { findGloarAdvertisementWithIndexedFallback, gloarIndexedFallbackConfigured } from '../functions/_shared/encar-id-gloar-fallback.mjs';
import { searchExternalAdvertisements } from '../functions/_shared/encar-id-search.mjs';

const PLATE = '28오6877', OTHER = '12가3456', ID = '43123456';
const DETAIL = 'https://gloar-data.com/en/lot/synthetic-vehicle-opaque-fixture';
const ENV = { TAVILY_API_KEY: 'synthetic-index-key' };
const found = (extras = {}) => ({ status: 'found', plate: PLATE, id: ID, sourceUrl: DETAIL, ...extras });
const primaryFailure = (code = 'GLOAR_SEARCH_UNCONFIRMED') => Object.assign(new Error('Private primary detail'), { code });
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const rejectWith = error => async () => { throw error; };
const run = options => findGloarAdvertisementWithIndexedFallback({ plate: PLATE, env: ENV, ...options });

test('indexed configuration reports valid key presence only, without any external operation', () => {
  for (const key of [undefined, null, 7, '', ' \n\t ', 'private key', 'private\nkey', 'é', 'x'.repeat(4097)]) assert.equal(gloarIndexedFallbackConfigured({ TAVILY_API_KEY: key }), false);
  for (const key of ['synthetic-index-key', '  synthetic-index-key  ', 'x'.repeat(4096)]) assert.equal(gloarIndexedFallbackConfigured({ TAVILY_API_KEY: key }), true);
  assert.equal(gloarIndexedFallbackConfigured(), false); assert.equal(gloarIndexedFallbackConfigured(null), false);
});

test('browser success and confirmed absence do not invoke indexed search', async () => {
  for (const result of [found({ provider: 'gloar' }), { status: 'not_found', plate: PLATE, provider: 'gloar', code: 'NOT_FOUND' }]) {
    let primaryCalls = 0, searchCalls = 0;
    const actual = await run({ primary: async () => { primaryCalls++; return result; }, search: async () => { searchCalls++; throw Error('Unrequested search'); } });
    assert.deepEqual(actual, result); assert.equal(primaryCalls, 1); assert.equal(searchCalls, 0);
  }
});

test('only recoverable interface failures invoke one fixed GLOAR indexed search after the browser', async () => {
  for (const code of ['GLOAR_ACCESS_BLOCKED', 'GLOAR_SEARCH_UNCONFIRMED', 'GLOAR_INPUT_MISSING', 'GLOAR_INPUT_UNAVAILABLE', 'GLOAR_INPUT_UNCONFIRMED', 'GLOAR_FOCUS_FAILED', 'GLOAR_ENTER_FAILED', 'GLOAR_UNAVAILABLE']) {
    const original = primaryFailure(code), order = [], controller = new AbortController(), waitUntil = () => {};
    const actual = await run({ env: { TAVILY_API_KEY: '  synthetic-index-key  ' }, signal: controller.signal, waitUntil,
      primary: async args => { order.push('browser'); assert.equal(args.plate, PLATE); assert.equal(args.signal, controller.signal); assert.equal(args.waitUntil, waitUntil); throw original; },
      search: async (provider, args) => {
        order.push('index'); assert.deepEqual(provider, { id: 'gloar', host: 'gloar-data.com', url: 'https://gloar-data.com/en/catalog' }); assert.equal(Object.isFrozen(provider), true);
        assert.deepEqual(args, { plate: PLATE, signal: controller.signal, apiKey: ENV.TAVILY_API_KEY });
        return found({ privateDetail: 'must not leave wrapper' });
      }
    });
    assert.deepEqual(order, ['browser', 'index'], code); assert.deepEqual(actual, found({ provider: 'gloar' }));
  }
});

test('proof, navigation, authentication, browser quota and unknown failures never invoke fallback', async () => {
  for (const code of ['GLOAR_ID_UNVERIFIED', 'GLOAR_AMBIGUOUS', 'GLOAR_NAVIGATION_BLOCKED', 'BROWSER_UNAVAILABLE', 'BROWSER_AUTH_FAILED', 'BROWSER_BUSY', 'UPSTREAM_RATE_LIMITED', 'BROWSER_DAILY_LIMIT', 'LOOKUP_NOT_CONFIGURED', 'INVALID_PLATE', 'ABORTED', 'UNKNOWN']) {
    const original = primaryFailure(code); let calls = 0;
    await assert.rejects(run({ primary: rejectWith(original), search: async () => { calls++; return found(); } }), error => error === original);
    assert.equal(calls, 0, code);
  }
  const original = Object.assign(primaryFailure('GLOAR_UNAVAILABLE'), { name: 'AbortError' }); let calls = 0;
  await assert.rejects(run({ primary: rejectWith(original), search: async () => { calls++; return found(); } }), error => error === original); assert.equal(calls, 0);
});

test('a missing or invalid existing key preserves the primary failure without indexed requests', async () => {
  for (const key of [undefined, null, '', ' \n ', 'private key', 'private\nkey', 'x'.repeat(4097)]) {
    const original = primaryFailure(); let calls = 0;
    await assert.rejects(run({ env: { TAVILY_API_KEY: key }, primary: rejectWith(original), search: async () => { calls++; return found(); } }), error => error === original);
    assert.equal(calls, 0);
  }
});

test('index misses, ambiguous evidence and search errors preserve the original browser failure', async () => {
  for (const result of [undefined, null, [], { status: 'not_found' }, { status: 'ambiguous', code: 'AMBIGUOUS' }, { status: 'error', code: 'AD_ID_UNVERIFIED' }]) {
    const original = primaryFailure(); let calls = 0;
    await assert.rejects(run({ primary: rejectWith(original), search: async () => { calls++; return result; } }), error => error === original); assert.equal(calls, 1);
  }
  for (const code of ['SEARCH_AUTH_FAILED', 'SEARCH_RATE_LIMITED', 'SEARCH_NOT_CONFIGURED', 'SEARCH_UNAVAILABLE', 'ABORTED', undefined]) {
    const original = primaryFailure('GLOAR_ACCESS_BLOCKED'); let calls = 0;
    await assert.rejects(run({ primary: rejectWith(original), search: async () => { calls++; throw Object.assign(new Error('Private search failure'), { code }); } }), error => error === original); assert.equal(calls, 1);
  }
});

test('fallback rejects mismatched plates, non-original IDs and noncanonical or foreign source URLs', async () => {
  const results = [
    found({ plate: OTHER }), found({ plate: '28 오6877' }), found({ plate: '6877' }), found({ id: Number(ID) }), found({ id: '043123456' }), found({ id: 'opaque-uuid' }), found({ provider: 'trust' }),
    ...['https://foreign.invalid/en/lot/car', 'http://gloar-data.com/en/lot/car', 'https://GLOAR-DATA.COM/en/lot/car', 'https://gloar-data.com:443/en/lot/car', 'https://user@gloar-data.com/en/lot/car', 'https://gloar-data.com/en/catalog', 'https://gloar-data.com/en/lot/%2Fcar', 'https://gloar-data.com/en/x/../lot/car', DETAIL + '?utm_source=fixture', DETAIL + '#source', DETAIL + '/more', DETAIL + '\n'].map(sourceUrl => found({ sourceUrl }))
  ];
  for (const result of results) {
    const original = primaryFailure(); await assert.rejects(run({ primary: rejectWith(original), search: async () => result }), error => error === original);
  }
  let searches = 0;
  await assert.rejects(run({ primary: async () => found({ provider: 'gloar', plate: OTHER }), search: async () => { searches++; return found(); } }), { code: 'GLOAR_ID_UNVERIFIED' }); assert.equal(searches, 0);
});

// Representative public-document shape, with synthetic vehicle identity. The
// tuple's arbitrary number is not an ID; only the explicit original link is.
function markdown({ plate = PLATE, source = true, related = false } = {}) {
  return '# 2025 Example Vehicle\n\nGeneration • Synthetic trim\n\nSYNTHETICVIN000001 ' + plate + ' 99999999\n\n' +
    (source ? '[Source ↗](https://fem.encar.com/cars/detail/' + ID + ')\n\n' : '') +
    '## Vehicle Technical Specifications\n\nBody type: SUV\n\n## Similar vehicles in stock\n\n' +
    (related ? OTHER + '\n\n[Source](https://fem.encar.com/cars/detail/43999999)' : '');
}
function indexedTransport(raw, { status = 200, results } = {}) {
  const requests = [];
  const search = (provider, options) => searchExternalAdvertisements(provider, { ...options, fetchImpl: async (url, init) => {
    const body = JSON.parse(init.body); requests.push({ url, body });
    assert.equal(init.headers.Authorization, 'Bearer ' + ENV.TAVILY_API_KEY);
    if (url === 'https://api.tavily.com/search') {
      assert.equal(body.query, '"' + PLATE + '" site:gloar-data.com'); assert.deepEqual(body.include_domains, ['gloar-data.com']); assert.equal(body.exact_match, true);
      return Response.json({ results: results ?? [{ url: DETAIL, title: 'Synthetic vehicle', raw_content: raw }] }, { status });
    }
    assert.equal(url, 'https://api.tavily.com/extract'); assert.deepEqual(body.urls, [DETAIL]);
    return Response.json({ results: [{ url: DETAIL, raw_content: raw }] });
  } });
  return { search, requests };
}

test('the actual indexed transport and strict parser accept a primary plate tuple plus explicit Encar source', async () => {
  const indexed = indexedTransport(markdown({ related: true }));
  const result = await run({ primary: rejectWith(primaryFailure()), search: indexed.search });
  assert.deepEqual(result, found({ provider: 'gloar' })); assert.equal(indexed.requests.length, 1); assert.equal(result.id, ID); assert.notEqual(result.id, '99999999');
});

test('tuple numbers, recommendations and another full plate cannot rescue an unconfirmed browser search', async () => {
  for (const raw of [markdown({ source: false }), markdown({ source: false, related: true }), markdown({ plate: OTHER })]) {
    const original = primaryFailure(), indexed = indexedTransport(raw);
    await assert.rejects(run({ primary: rejectWith(original), search: indexed.search }), error => error === original);
    assert(indexed.requests.length >= 1 && indexed.requests.length <= 2); assert.equal(indexed.requests.filter(request => request.url.endsWith('/search')).length, 1);
  }
});

test('conflicting indexed records or mixed primary plates preserve the browser failure through the real parser', async () => {
  const first = { url: DETAIL, title: 'Synthetic vehicle', raw_content: markdown() };
  for (const results of [
    [first, { ...first, url: DETAIL + '-other', raw_content: markdown().replace('/' + ID + ')', '/43999999)') }],
    [{ ...first, raw_content: '# Synthetic vehicle\n\n' + OTHER + '\n\nLicense plate: ' + PLATE + '\n\n[Source](https://fem.encar.com/cars/detail/' + ID + ')' }]
  ]) {
    const original = primaryFailure(), indexed = indexedTransport('', { results });
    await assert.rejects(run({ primary: rejectWith(original), search: indexed.search }), error => error === original); assert.equal(indexed.requests.length, 1);
  }
});

test('actual indexed authentication and quota failures preserve the browser diagnosis without retries', async () => {
  for (const status of [401, 429]) {
    const original = primaryFailure(), indexed = indexedTransport(markdown(), { status });
    await assert.rejects(run({ primary: rejectWith(original), search: indexed.search }), error => error === original); assert.equal(indexed.requests.length, 1);
  }
});

test('the indexed transport keeps its existing eight-second limit and preserves the browser failure on timeout', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const original = primaryFailure(), started = deferred(); let calls = 0;
  const search = (provider, options) => searchExternalAdvertisements(provider, { ...options, fetchImpl: () => { calls++; started.resolve(); return new Promise(() => {}); } });
  const pending = run({ primary: rejectWith(original), search }); await started.promise; t.mock.timers.tick(8000);
  await assert.rejects(pending, error => error === original); assert.equal(calls, 1);
});

test('invalid plates and pre-cancelled callers cannot start a browser or indexed request', async () => {
  let calls = 0; const operation = () => { calls++; };
  await assert.rejects(run({ plate: 'not a plate', primary: operation, search: operation }), { code: 'INVALID_PLATE' });
  const controller = new AbortController(); controller.abort();
  await assert.rejects(run({ signal: controller.signal, primary: operation, search: operation }), { code: 'ABORTED', name: 'AbortError' }); assert.equal(calls, 0);
});

test('caller cancellation interrupts uncooperative primary or indexed operations and ignores late success', async () => {
  for (const phase of ['browser', 'index']) {
    const controller = new AbortController(), started = deferred(), late = deferred(), order = [];
    const pending = run({ signal: controller.signal,
      primary: async () => { order.push('browser'); if (phase === 'browser') { started.resolve(); return late.promise; } throw primaryFailure(); },
      search: async () => { order.push('index'); started.resolve(); return late.promise; }
    });
    await started.promise; controller.abort(); await assert.rejects(pending, { code: 'ABORTED', name: 'AbortError' });
    late.resolve(found({ provider: 'gloar' })); await setImmediate(); assert.deepEqual(order, phase === 'browser' ? ['browser'] : ['browser', 'index']);
  }
});

test('cancellation between browser failure and fallback, or during indexed success, cannot return a match', async () => {
  const before = new AbortController(); let searches = 0;
  await assert.rejects(run({ signal: before.signal, primary: async () => { before.abort(); throw primaryFailure(); }, search: async () => { searches++; return found(); } }), { code: 'ABORTED', name: 'AbortError' }); assert.equal(searches, 0);
  const after = new AbortController();
  await assert.rejects(run({ signal: after.signal, primary: rejectWith(primaryFailure()), search: async () => { after.abort(); return found(); } }), { code: 'ABORTED', name: 'AbortError' });
});
