'use strict';
// The actual compiled Pages router and workerd; provider traffic is synthetic.
// NODE_PATH=<wrangler node_modules> node tests/google-calendar.workerd.cjs <bundle>
const assert = require('node:assert/strict'), { readFileSync } = require('node:fs');
const { Miniflare, Response: WorkerResponse, convertV4MiniflareOptions } = require('miniflare');
const ORIGIN = 'https://s-note.kr', JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.c2lnbmF0dXJl';
const companyId = '11111111-1111-4111-8111-111111111111', proof = 'x'.repeat(43), seen = [];
const bindingCookie='__Secure-snote_gcal='+proof+'; Path=/api/; Max-Age=600; HttpOnly; Secure; SameSite=Lax';
const clearCookie='__Secure-snote_gcal=; Path=/api/; Max-Age=0; HttpOnly; Secure; SameSite=Lax';
const gatewayCookie='__cf_bm=synthetic-gateway; Domain=supabase.co; Expires=Sat, 12 Dec 2026 16:08:56 GMT; Path=/; Secure; HttpOnly; SameSite=None; Partitioned';
function gatewayResponse(response){response.headers.append('Set-Cookie',gatewayCookie);return response;}
(async () => {
 const options = { modules: true, script: readFileSync(process.argv[2], 'utf8'), compatibilityDate: '2026-10-26', cf: false,
  bindings: { SUPABASE_URL: 'https://calendar-synthetic.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'synthetic-public-key' },
  serviceBindings: { ASSETS: () => new WorkerResponse('static-synthetic') },
  outboundService: async request => {
   const url = new URL(request.url), body = await request.text();
   assert.equal(url.origin, 'https://calendar-synthetic.supabase.co'); assert.equal(url.search, '');
   seen.push({ path: url.pathname, body, headers: Object.fromEntries(request.headers) });
   if (url.pathname.endsWith('/callback')) {
    assert.deepEqual(JSON.parse(body), { code: 'synthetic-code', state: proof });
    assert.equal(request.method, 'POST'); assert.equal(request.headers.get('Cookie'), '__Secure-snote_gcal=' + proof);
    return gatewayResponse(new WorkerResponse(null, { status: 303, headers: { Location: ORIGIN + '/?google_calendar=connected#page=dashboard', 'Set-Cookie': clearCookie } }));
   }
   if (url.pathname.endsWith('/webhook')) { assert.equal(request.headers.get('X-Goog-Channel-Token'), proof); return new WorkerResponse(null, { status: 204 }); }
   if (url.pathname.endsWith('/worker')) return WorkerResponse.json({ ok: false, code: 'GCAL_WORKER_FORBIDDEN' }, { status: 403 });
   assert(url.pathname.endsWith('/api')); assert.equal(request.headers.get('Authorization'), 'Bearer ' + JWT); assert.equal(request.headers.get('Cookie'), null);
   const value=JSON.parse(body);
   if(value.action==='connect'){
    assert.deepEqual(value,{companyId,action:'connect',payload:{}});
    return gatewayResponse(WorkerResponse.json({authorizationUrl:'https://accounts.google.com/o/oauth2/v2/auth?state=synthetic'},{headers:{'Set-Cookie':bindingCookie}}));
   }
   assert.deepEqual(value, { companyId, action: 'status', payload: {} });
   return gatewayResponse(WorkerResponse.json({ companyId, userId: companyId, configured: false, connection: null, availableTopics: [] }));
  }
 };
 const runtime = new Miniflare(typeof convertV4MiniflareOptions === 'function' ? { ...convertV4MiniflareOptions(options), telemetry: { enabled: false } } : options);
 const send = (path, init = {}) => runtime.dispatchFetch(ORIGIN + path, init);
 try {
  const headers = { Origin: ORIGIN, Authorization: 'Bearer ' + JWT, 'Content-Type': 'application/json', Cookie: 'unrelated-private-cookie=synthetic' };
  const status = await send('/api/google-calendar', { method: 'POST', headers, body: JSON.stringify({ companyId, action: 'status', payload: {} }) });
  assert.equal(status.status, 200); assert.equal((await status.json()).configured, false); assert.equal(seen.length, 1); assert.equal(seen[0].headers['x-snote-public-origin'], ORIGIN);
  assert.match(status.headers.get('Cache-Control'), /no-store/); assert.equal(status.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal(status.headers.get('Set-Cookie'),null);
  const before = seen.length;
  assert.equal((await send('/api/google-calendar', { method: 'POST', headers: { ...headers, Origin: 'https://foreign.invalid' }, body: '{}' })).status, 403);
  assert.equal((await send('/api/google-calendar', { method: 'POST', headers: { ...headers, Authorization: '' }, body: '{}' })).status, 401); assert.equal(seen.length, before);
  const connected=await send('/api/google-calendar',{method:'POST',headers,body:JSON.stringify({companyId,action:'connect',payload:{}})});
  assert.equal(connected.status,200);assert.equal(connected.headers.get('Set-Cookie'),bindingCookie);
  assert.equal(connected.headers.get('Set-Cookie').includes('__cf_bm'),false);assert.equal(connected.headers.get('Set-Cookie').includes('Domain='),false);
  // This HTTP transport overwrites Sec-Fetch-Mode with "cors". The exact
  // cross-site browser-navigation admission is separately tested against the
  // shipped policy in google-calendar-proxy.test.cjs; exercise callback routing
  // here with a same-origin request rather than changing production policy.
  const callback = await send('/api/google-calendar-callback?code=synthetic-code&state=' + proof + '&unrelated=discard', { redirect: 'manual', headers: { 'Sec-Fetch-Site': 'same-origin', Cookie: 'unrelated=discard; __Secure-snote_gcal=' + proof } });
  assert.equal(callback.status, 303); assert.equal(callback.headers.get('Location'), ORIGIN + '/?google_calendar=connected#page=dashboard'); assert.match(callback.headers.get('Set-Cookie'), /Max-Age=0/);
  assert.equal(callback.headers.get('Set-Cookie'),clearCookie);
  assert.equal((await send('/api/google-calendar-callback', { headers: { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'iframe' } })).status, 403);
  const webhook = await send('/api/google-calendar-webhook', { method: 'POST', headers: { 'X-Goog-Channel-Id': companyId, 'X-Goog-Channel-Token': proof, 'X-Goog-Resource-Id': 'synthetic-resource', 'X-Goog-Resource-State': 'exists', 'X-Goog-Message-Number': '2' } }); assert.equal(webhook.status, 204);
  assert.equal((await send('/api/google-calendar-worker', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 403);
  assert.equal(await (await send('/assets/synthetic.js')).text(), 'static-synthetic');
  assert.equal(seen.length, 5);
  console.log('PASS actual Pages/workerd: 4 calendar routes, protected dispatch, gateway multi-cookie issue/clear isolation, OAuth navigation/cookie/code POST, webhook header, server worker denial and static isolation; synthetic network only.');
 } finally { await runtime.dispose(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
