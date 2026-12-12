'use strict';
// Synthetic gateway requests only. No Google account, Supabase project or live API.
const test = require('node:test');
const assert = require('node:assert/strict');
let proxyGoogleCalendar, security;
test.before(async () => {
  ({ proxyGoogleCalendar } = await import('../functions/_shared/google-calendar-proxy.mjs'));
  security = await import('../functions/_shared/api-security.js');
});
const ORIGIN = 'https://s-note.kr';
const UPSTREAM = 'https://synthetic-calendar.supabase.co';
const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJzeW50aGV0aWMifQ.c2lnbmF0dXJl';
const ENV = { SUPABASE_URL: UPSTREAM, SUPABASE_ANON_KEY: 'synthetic-public-key', GOOGLE_CALENDAR_CLIENT_SECRET: 'never-forward-this-synthetic-value' };
const request = (path, options = {}) => new Request(ORIGIN + '/api/google-calendar' + path, options);
const post = (path = '', headers = {}, body = '{}') => request(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + JWT, ...headers }, body });
const context = (req, env = ENV) => ({ request: req, env });
let rejectedFetches = 0;
const noFetch = () => { rejectedFetches++; throw new Error('unexpected synthetic dispatch'); };
test.afterEach(() => { const count = rejectedFetches; rejectedFetches = 0; assert.equal(count, 0, 'a rejected request reached the service'); });

test('the gateway permits only configured HTTPS Supabase roots and known routes', async () => {
  for (const url of [undefined, 'http://synthetic-calendar.supabase.co', 'https://synthetic-calendar.supabase.co.attacker.invalid', 'https://user@synthetic-calendar.supabase.co', UPSTREAM + ':8443', UPSTREAM + '/nested', UPSTREAM + '/?unexpected=1', UPSTREAM + '/#fragment']) {
    const response = await proxyGoogleCalendar(context(post(), { SUPABASE_URL: url }), 'api', noFetch);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'GOOGLE_CALENDAR_SETUP_REQUIRED');
  }
  assert.equal((await proxyGoogleCalendar(context(post()), 'invented', noFetch)).status, 404);
  const failure = await proxyGoogleCalendar(context(request('-callback?code=synthetic'), {}), 'callback', noFetch);
  assert.equal(failure.status, 303);
  assert.equal(new URL(failure.headers.get('Location')).origin, ORIGIN);
  assert.equal(new URL(failure.headers.get('Location')).searchParams.get('google_calendar_error'), 'GOOGLE_SETUP_REQUIRED');
  assert.match(failure.headers.get('Set-Cookie'), /Max-Age=0/);
});

test('user requests preserve bearer and JSON while rejecting unrelated headers, cookies and env secrets', async () => {
  const req = post('?ignored=synthetic', { Origin: ORIGIN, 'X-Snote-Public-Origin': 'https://attacker.invalid', 'X-Untrusted': 'never-forward', Cookie: 'other=private; __Secure-snote_gcal=synthetic-browser-proof; analytics=private' }, '{"action":"status"}');
  const response = await proxyGoogleCalendar(context(req), 'api', async (url, init) => {
    assert.equal(String(url), UPSTREAM + '/functions/v1/google-calendar-sync/api');
    assert.equal(init.method, 'POST');
    assert.equal(new TextDecoder().decode(init.body), '{"action":"status"}');
    assert.equal(init.headers.get('Authorization'), 'Bearer ' + JWT);
    assert.equal(init.headers.get('apikey'), ENV.SUPABASE_ANON_KEY);
    assert.equal(init.headers.get('X-Snote-Public-Origin'), ORIGIN);
    assert.equal(init.headers.get('X-Untrusted'), null);
    assert.equal(init.headers.get('Cookie'), '__Secure-snote_gcal=synthetic-browser-proof');
    assert.equal(JSON.stringify([...init.headers]).includes(ENV.GOOGLE_CALENDAR_CLIENT_SECRET), false);
    assert.equal(init.redirect, 'manual');
    assert.equal(init.cache, 'no-store');
    return Response.json({ ok: true });
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.match(response.headers.get('Cache-Control'), /no-store/);
  assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
});

test('ambiguous browser-proof cookies are not forwarded', async () => {
  for (const cookie of ['__Secure-snote_gcal=one; __Secure-snote_gcal=two', '__Secure-snote_gcal=' + 'x'.repeat(513), 'unrelated=private']) {
    const response = await proxyGoogleCalendar(context(post('', { Cookie: cookie })), 'api', async (_url, init) => {
      assert.equal(init.headers.get('Cookie'), null);
      return Response.json({ ok: true });
    });
    assert.equal(response.status, 200);
  }
});

const browserProof = 'b'.repeat(43);
const ownCookie = '__Secure-snote_gcal=' + browserProof + '; Path=/api/; Max-Age=600; HttpOnly; Secure; SameSite=Lax';
const clearCookie = '__Secure-snote_gcal=; Path=/api/; Max-Age=0; HttpOnly; Secure; SameSite=Lax';
const gatewayCookie = '__cf_bm=synthetic-gateway-value; HttpOnly; SameSite=None; Partitioned; Secure; Path=/; Domain=supabase.co; Expires=Sat, 12 Dec 2026 16:08:56 GMT';
function cookieResponse(cookies, mode='native', callback=false) {
  const headers=new Headers(callback?{Location:ORIGIN+'/?google_calendar=connected#page=dashboard'}:{'Content-Type':'application/json'});
  for(const value of cookies)headers.append('Set-Cookie',value);
  const response=new Response(callback?null:JSON.stringify({authorizationUrl:'https://accounts.google.com/o/oauth2/v2/auth?state=synthetic'}),{status:callback?303:200,headers});
  if(mode==='native')return response;
  const shim={get:key=>headers.get(key)};
  if(mode==='getAll')shim.getAll=key=>{assert.equal(key,'Set-Cookie');return cookies;};
  return {status:response.status,body:response.body,headers:shim};
}
test('real gateway cookie combinations forward only the canonical host-owned binding in every Headers API', async()=>{
  for(const mode of ['native','getAll','combined'])for(const reversed of [false,true]){
    const cookies=reversed?[gatewayCookie,ownCookie]:[ownCookie,gatewayCookie];
    const response=await proxyGoogleCalendar(context(post('',{},JSON.stringify({action:'connect'}))),'api',async()=>cookieResponse(cookies,mode));
    assert.equal(response.status,200,mode);
    assert.equal(response.headers.get('Set-Cookie'),ownCookie,mode);
    assert.equal(response.headers.get('Set-Cookie').includes('__cf_bm'),false);
    assert.equal(response.headers.get('Set-Cookie').includes('Domain='),false);
    assert.equal(response.headers.get('Set-Cookie').includes('Expires='),false);
    const cleared=await proxyGoogleCalendar(context(request('-callback?state='+browserProof+'&code=synthetic')),'callback',async()=>cookieResponse(reversed?[gatewayCookie,clearCookie]:[clearCookie,gatewayCookie],mode,true));
    assert.equal(cleared.status,303);assert.equal(cleared.headers.get('Set-Cookie'),clearCookie);
  }
});
test('upstream cookie attributes and quoted unrelated cookies cannot change the public binding policy', async()=>{
  const unusual='__Secure-snote_gcal='+browserProof+'; Domain=supabase.co; Path=/foreign; Max-Age=86400; SameSite=None; Partitioned';
  const quoted='foreign="synthetic,__Secure-snote_gcal=untrusted"; Path=/';
  for(const mode of ['native','getAll','combined']){
    const response=await proxyGoogleCalendar(context(post('',{},JSON.stringify({action:'connect'}))),'api',async()=>cookieResponse([quoted,unusual,gatewayCookie],mode));
    assert.equal(response.status,200);assert.equal(response.headers.get('Set-Cookie'),ownCookie);
  }
});
test('missing, clearing, malformed or duplicate binding cookies fail before returning a connect URL', async()=>{
  const invalid=[[],[gatewayCookie],[clearCookie,gatewayCookie],[ownCookie,ownCookie],[ownCookie,clearCookie],['__Secure-snote_gcal=short; Secure'],['__Secure-snote_gcal="'+browserProof+'"; Secure'],['__Secure-snote_gcal='+'b'.repeat(129)+'; Secure']];
  for(const mode of ['native','getAll','combined'])for(const cookies of invalid){
    const response=await proxyGoogleCalendar(context(post('',{},JSON.stringify({action:'connect'}))),'api',async()=>cookieResponse(cookies,mode));
    assert.equal(response.status,502);assert.equal(response.headers.get('Set-Cookie'),null);
    assert.equal((await response.text()).includes('authorizationUrl'),false);
  }
  const normal=await proxyGoogleCalendar(context(post('',{},JSON.stringify({action:'status'}))),'api',async()=>cookieResponse([gatewayCookie],'combined'));
  assert.equal(normal.status,200);assert.equal(normal.headers.get('Set-Cookie'),null);
});

test('OAuth codes go in a server POST body and never an Edge URL or unrelated query', async () => {
  const req = request('-callback?code=synthetic-code&state=synthetic-state&error=synthetic-error&returnUrl=https%3A%2F%2Fattacker.invalid&access_token=do-not-forward', { headers: { Cookie: '__Secure-snote_gcal=synthetic-browser-proof' } });
  const response = await proxyGoogleCalendar(context(req), 'callback', async (url, init) => {
    assert.equal(String(url), UPSTREAM + '/functions/v1/google-calendar-sync/callback');
    assert.equal(new URL(url).search, '');
    assert.equal(init.method, 'POST');
    assert.equal(init.headers.get('Content-Type'), 'application/json');
    assert.deepEqual(JSON.parse(new TextDecoder().decode(init.body)), { code: 'synthetic-code', state: 'synthetic-state', error: 'synthetic-error' });
    return new Response(null, { status: 303, headers: { Location: ORIGIN + '/?google_calendar=connected#page=settings', 'Set-Cookie': '__Secure-snote_gcal=; Path=/api/; Max-Age=0; HttpOnly; Secure; SameSite=Lax' } });
  });
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('Location'), ORIGIN + '/?google_calendar=connected#page=settings');
  assert.match(response.headers.get('Set-Cookie'), /HttpOnly; Secure; SameSite=Lax/);
});

test('duplicated or oversized OAuth response parameters fail before code exchange', async () => {
  for (const query of ['?code=one&code=two', '?state=one&state=two', '?error=one&error=two', '?code=' + 'x'.repeat(2049)]) {
    const response = await proxyGoogleCalendar(context(request('-callback' + query)), 'callback', noFetch);
    assert.equal(response.status, 303);
    assert.match(response.headers.get('Location'), /google_calendar=unavailable/);
    assert.equal(new URL(response.headers.get('Location')).searchParams.get('google_calendar_error'), 'GOOGLE_OAUTH_RESPONSE_INVALID');
    assert.equal(new URL(response.headers.get('Location')).searchParams.has('code'), false);
  }
});

test('only same-origin root OAuth redirects are followed by the browser', async () => {
  for (const location of ['https://attacker.invalid/', '//attacker.invalid/', ORIGIN + '/unexpected', ORIGIN + '/api/google-calendar-callback?code=leak']) {
    const response = await proxyGoogleCalendar(context(request('-callback?code=synthetic')), 'callback', async () => new Response(null, { status: 302, headers: { Location: location } }));
    assert.equal(response.status, 502);
    assert.equal(response.headers.get('Location'), null);
  }
  const response = await proxyGoogleCalendar(context(post()), 'api', async () => new Response(null, { status: 302, headers: { Location: ORIGIN + '/' } }));
  assert.equal(response.status, 502);
});

test('non-JSON and oversized upstream replies fail closed while safe JSON status and retry metadata survive', async () => {
  for (const result of [new Response('<h1>synthetic upstream error</h1>', { status: 502, headers: { 'Content-Type': 'text/html' } }), new Response('x'.repeat(192 * 1024 + 1), { headers: { 'Content-Type': 'application/json', 'Content-Length': '1' } })]) {
    const response = await proxyGoogleCalendar(context(post()), 'api', async () => result);
    assert.equal(response.status, 502);
    assert.match((await response.json()).code, /^GOOGLE_CALENDAR_(?:UPSTREAM|UNAVAILABLE)$/);
  }
  const limited = await proxyGoogleCalendar(context(post()), 'api', async () => Response.json({ ok: false, code: 'GOOGLE_RATE_LIMIT' }, { status: 429, headers: { 'Retry-After': '17', 'X-Untrusted': 'discard' } }));
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('Retry-After'), '17');
  assert.equal(limited.headers.get('X-Untrusted'), null);
});

test('oversized request streams are cancelled before dispatch and callback failures clear browser proof', async () => {
  let cancelled = false;
  const stream = new ReadableStream({ start(c) { c.enqueue(new Uint8Array(32769)); }, cancel() { cancelled = true; } });
  const req = new Request(ORIGIN + '/api/google-calendar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: stream, duplex: 'half' });
  assert.equal((await proxyGoogleCalendar(context(req), 'api', noFetch)).status, 502);
  assert.equal(cancelled, true);
  const response = await proxyGoogleCalendar(context(request('-callback?code=synthetic')), 'callback', async () => { throw new Error('synthetic secret must not escape'); });
  assert.equal(response.status, 303);
  assert.match(response.headers.get('Set-Cookie'), /Max-Age=0/);
  assert.equal((await response.text()).includes('synthetic secret'), false);
});

test('one deadline bounds stalled input, fetch and response bodies even when transport ignores abort', { timeout: 1500 }, async () => {
  let inputCancelled = false, outputCancelled = false, abortedSignal;
  const input = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('{')); }, cancel() { inputCancelled = true; } });
  const inputRequest = new Request(ORIGIN + '/api/google-calendar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: input, duplex: 'half' });
  const inputFailure = await proxyGoogleCalendar(context(inputRequest), 'api', noFetch, { timeoutMs: 15 });
  assert.equal(inputFailure.status, 502);
  assert.equal(inputCancelled, true);
  const fetchFailure = await proxyGoogleCalendar(context(post()), 'api', (_url, init) => { abortedSignal = init.signal; return new Promise(() => {}); }, { timeoutMs: 15 });
  assert.equal(fetchFailure.status, 502);
  assert.equal(abortedSignal.aborted, true);
  const output = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('{')); }, cancel() { outputCancelled = true; } });
  const outputFailure = await proxyGoogleCalendar(context(post()), 'api', async () => new Response(output, { headers: { 'Content-Type': 'application/json' } }), { timeoutMs: 15 });
  assert.equal(outputFailure.status, 502);
  assert.equal(outputCancelled, true);
  for (const response of [inputFailure, fetchFailure, outputFailure]) assert.equal((await response.json()).code, 'GOOGLE_CALENDAR_UNAVAILABLE');
});

test('webhook proof is forwarded without a user token and empty Google acknowledgement is allowed', async () => {
  const req = post('-webhook', { Authorization: '', 'X-Goog-Channel-Id': 'synthetic-channel', 'X-Goog-Channel-Token': 'synthetic-proof', 'X-Goog-Resource-Id': 'synthetic-resource', 'X-Goog-Resource-State': 'exists', 'X-Goog-Message-Number': '42' });
  const response = await proxyGoogleCalendar(context(req), 'webhook', async (url, init) => {
    assert.equal(String(url), UPSTREAM + '/functions/v1/google-calendar-sync/webhook');
    assert.equal(init.headers.get('Authorization'), null);
    for (const [name, expected] of [['X-Goog-Channel-Id', 'synthetic-channel'], ['X-Goog-Channel-Token', 'synthetic-proof'], ['X-Goog-Resource-Id', 'synthetic-resource'], ['X-Goog-Resource-State', 'exists'], ['X-Goog-Message-Number', '42']]) assert.equal(init.headers.get(name), expected);
    return new Response(null, { status: 204 });
  });
  assert.equal(response.status, 204);
  assert.equal(await response.text(), '');
});

test('Google user API remains authenticated and same-origin; special public paths grant no cross-origin script access', () => {
  const inspect = req => security.inspectAPIRequest(req);
  assert.equal(inspect(post()).response, undefined);
  assert.equal(inspect(post('', { Authorization: '' })).response.status, 401);
  assert.equal(inspect(post('', { Origin: 'https://attacker.invalid' })).response.status, 403);
  const navigation = { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' };
  assert.equal(inspect(request('-callback', { headers: navigation })).response, undefined);
  for (const headers of [{ ...navigation, 'Sec-Fetch-Mode': 'cors' }, { ...navigation, 'Sec-Fetch-Dest': 'iframe' }, { ...navigation, Origin: 'https://attacker.invalid' }]) assert.equal(inspect(request('-callback', { headers })).response.status, 403);
  for (const type of ['', 'application/json', 'application/octet-stream', 'text/plain']) {
    const req = request('-webhook', { method: 'POST', headers: type ? { 'Content-Type': type } : {}, body: type ? '{}' : undefined });
    assert.equal(inspect(req).response, undefined);
  }
  assert.equal(inspect(post('-webhook', { Authorization: '', Origin: 'https://attacker.invalid' })).response.status, 403);
  assert.equal(inspect(post('-worker', { Authorization: '' })).response, undefined);
  assert.equal(inspect(new Request(ORIGIN + '/api/ocr', { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: 'synthetic' })).response.status, 401);
});

test('calendar entry points have bounded policies and never enter observed API telemetry', () => {
  for (const path of ['', '-callback', '-webhook', '-worker']) {
    const full = '/api/google-calendar' + path;
    assert.ok(security.API_POLICIES[full]);
    assert.ok(security.API_POLICIES[full].maximum <= 32768);
    assert.equal(security.API_OBSERVATION_PATHS.includes(full), false);
  }
});
