import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { API_POLICIES, API_OBSERVATION_PATHS, createBurstLimiter, inspectAPIRequest, readBoundedBytes } from '../functions/_shared/api-security.js';
import { onRequest } from '../functions/api/_middleware.js';
const ORIGIN = 'https://s-note.example';
const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.c2lnbmF0dXJl';
const request = (path = '/api/ocr', options = {}) => new Request(ORIGIN + path, options);
const post = (headers = {}) => request('/api/ocr', { method: 'POST', headers: { 'Content-Type': 'image/png', Authorization: 'Bearer ' + JWT, ...headers }, body: 'image' });
test('every deployed API has an explicit middleware policy', () => {
  const names = readdirSync(new URL('../functions/api/', import.meta.url)).filter(n => n.endsWith('.js') && n !== '_middleware.js').map(n => '/api/' + n.slice(0, -3));
  assert.deepEqual(names.sort(), Object.keys(API_POLICIES).sort());
});
test('scanner transfer dispatch is authenticated, bounded JSON and excluded from observed API events', async () => {
  const make = (headers = {}) => request('/api/scanner-transfer', { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', Authorization: 'Bearer ' + JWT, ...headers }, body: '{}' });
  let called = false;
  const response = await onRequest({ request: make(), next: () => { called = true; return Response.json({ ok: true }); } });
  assert.equal(called, true); assert.equal(response.status, 200); assert.equal(API_OBSERVATION_PATHS.includes('/api/scanner-transfer'), false);
  assert.equal(inspectAPIRequest(make({ Authorization: '' })).response.status, 401);
  assert.equal(inspectAPIRequest(make({ Origin: 'https://foreign.invalid' })).response.status, 403);
  assert.equal(inspectAPIRequest(make({ 'Content-Type': 'multipart/form-data; boundary=untrusted' })).response.status, 415);
  assert.equal(inspectAPIRequest(make({ 'Content-Length': '16385' })).response.status, 413);
  assert.equal(inspectAPIRequest(request('/api/scanner-transfer')).response.status, 405);
});
test('dealer scanner imports dispatch through an isolated authenticated JSON policy without observation', async () => {
  const make = (headers = {}) => request('/api/dealer-scanner-documents', { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', Authorization: 'Bearer ' + JWT, ...headers }, body: '{}' });
  let dispatched = false;
  const response = await onRequest({ request: make(), next: () => { dispatched = true; return Response.json({ ok: true }); } });
  assert.equal(dispatched, true); assert.equal(response.status, 200); assert.equal(API_OBSERVATION_PATHS.includes('/api/dealer-scanner-documents'), false);
  assert.equal(inspectAPIRequest(make({ Authorization: '' })).response.status, 401);
  assert.equal(inspectAPIRequest(make({ Origin: 'https://foreign.invalid' })).response.status, 403);
  assert.equal(inspectAPIRequest(make({ 'Content-Length': '8193' })).response.status, 413);
  assert.equal(inspectAPIRequest(make({ 'Content-Type': 'multipart/form-data; boundary=unsupported' })).response.status, 415);
  assert.equal(inspectAPIRequest(request('/api/dealer-scanner-documents')).response.status, 405);
});
test('reject cross-origin and same-site subdomains before dispatch', async () => {
  for (const headers of [{ Origin: 'https://attacker.example' }, { Origin: 'null' }, { 'Sec-Fetch-Site': 'cross-site' }, { 'Sec-Fetch-Site': 'same-site' }]) {
    let called = false;
    const res = await onRequest({ request: post(headers), next: () => { called = true; } });
    assert.equal(res.status, 403); assert.equal(called, false);
  }
  assert.equal(inspectAPIRequest(post({ Origin: ORIGIN, 'Sec-Fetch-Site': 'same-origin' })).response, undefined);
  assert.equal(inspectAPIRequest(post()).response, undefined); // Non-browser clients still undergo Auth checks downstream.
});
test('only configuration-only status policies permit external top-level document GET navigation', async () => {
  assert.deepEqual(Object.entries(API_POLICIES).filter(([,p])=>p.publicNavigationGet).map(([path])=>path).sort(),['/api/encar-auto-price','/api/encar-id']);
  for(const site of ['cross-site','same-site']) {
    const headers={'Sec-Fetch-Site':site,'Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'document'};
    let called=false;const res=await onRequest({request:request('/api/encar-auto-price',{headers}),next:()=>{called=true;return Response.json({ok:true,configured:true});}});
    assert.equal(called,true);assert.equal(res.status,200);assert.equal(res.headers.get('Access-Control-Allow-Origin'),null);
    assert.match(res.headers.get('Cache-Control'),/no-store/);assert.equal(res.headers.get('X-Frame-Options'),'DENY');
    assert.equal(inspectAPIRequest(request('/api/ocr',{headers})).response.status,403);
    assert.equal(inspectAPIRequest(request('/api/vehicle-taxonomy-probe',{headers})).response.status,403);
  }
});
test('configuration navigation never grants cross-origin script, iframe, explicit Origin or POST access', async () => {
  const base={'Sec-Fetch-Site':'cross-site','Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'document'};
  const cases=[{headers:{...base,'Sec-Fetch-Mode':'cors','Sec-Fetch-Dest':'empty'}},{headers:{...base,'Sec-Fetch-Dest':'iframe'}},{headers:{...base,Origin:'https://attacker.example'}},{headers:{...base,Origin:'null'}},{headers:{'Sec-Fetch-Site':'cross-site'}},
    {method:'POST',headers:{...base,'Content-Type':'application/json',Authorization:'Bearer '+JWT},body:'{}'},
    {method:'OPTIONS',headers:base},{method:'HEAD',headers:base}];
  for(const options of cases){let called=false;const res=await onRequest({request:request('/api/encar-auto-price',options),next:()=>{called=true;return Response.json({ok:true});}});assert.equal(res.status,403);assert.equal(called,false);}
});
test('method, auth, length, encoding and media type are checked before providers', () => {
  assert.equal(inspectAPIRequest(request('/api/missing')).response.status, 404);
  assert.equal(inspectAPIRequest(request('/api/ocr', { method: 'DELETE' })).response.status, 405);
  assert.equal(inspectAPIRequest(post({ Authorization: 'Bearer forged' })).response.status, 401);
  for (const length of ['-1', 'NaN', '6291457']) assert.equal(inspectAPIRequest(post({ 'Content-Length': length })).response.status, 413);
  assert.equal(inspectAPIRequest(post({ 'Content-Type': 'text/plain' })).response.status, 415);
  assert.equal(inspectAPIRequest(post({ 'Content-Encoding': 'gzip' })).response.status, 415);
  assert.equal(inspectAPIRequest(request('/api/customer-intake', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).response, undefined);
  assert.equal(inspectAPIRequest(request('/api/vehicle-taxonomy-probe?companyId=example')).response.status, 401);
});
test('registration dispatch permits its public JSON and two-image multipart flow without weakening other routes', async () => {
  for (const contentType of ['application/json', 'multipart/form-data; boundary=synthetic-registration']) {
    let called = false;
    const response = await onRequest({ request: request('/api/registration', {
      method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': contentType }, body: 'synthetic'
    }), next: () => { called = true; return Response.json({ ok: true }); } });
    assert.equal(called, true);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('Cache-Control'), /no-store/);
  }
  const candidate = headers => request('/api/registration', { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'multipart/form-data; boundary=synthetic', ...headers }, body: 'synthetic' });
  assert.equal(inspectAPIRequest(candidate({ Origin: 'https://foreign.example' })).response.status, 403);
  assert.equal(inspectAPIRequest(candidate({ 'Content-Length': String(12 * 1024 * 1024 + 1) })).response.status, 413);
  assert.equal(inspectAPIRequest(candidate({ 'Content-Encoding': 'gzip' })).response.status, 415);
  assert.equal(inspectAPIRequest(candidate({ 'Content-Type': 'text/plain' })).response.status, 415);
  assert.equal(inspectAPIRequest(request('/api/customer-intake', { method: 'POST', headers: { 'Content-Type': 'multipart/form-data; boundary=synthetic' }, body: 'synthetic' })).response.status, 415);
  assert.equal(inspectAPIRequest(request('/api/customer-identity', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).response.status, 401);
});
test('limited byte reader stops chunked oversize without trusting Content-Length', async () => {
  let cancelled = false;
  const stream = new ReadableStream({ start(c) { c.enqueue(new Uint8Array(4)); c.enqueue(new Uint8Array(4)); }, cancel() { cancelled = true; } });
  const message = new Response(stream, { headers: { 'Content-Length': '1' } });
  await assert.rejects(readBoundedBytes(message, 6), e => e.code === 'PAYLOAD_TOO_LARGE');
  assert.equal(cancelled, true);
  assert.deepEqual([...await readBoundedBytes(new Response(new Uint8Array([1, 2, 3])), 3)], [1, 2, 3]);
});
test('slow body times out and cancels instead of retaining a reader', async () => {
  let cancelled = false;
  await assert.rejects(readBoundedBytes(new Response(new ReadableStream({ cancel() { cancelled = true; } })), 10, { timeoutMs: 5 }), e => e.code === 'REQUEST_TIMEOUT');
  assert.equal(cancelled, true);
});
test('burst brake cannot be bypassed by changing JWT/query; resets and caps memory', async () => {
  let now = 0; const limiter = createBurstLimiter({ now: () => now, maxEntries: 2 }), policy = { limit: 2 };
  const req = (ip, suffix = '') => request('/api/weather' + suffix, { headers: { 'CF-Connecting-IP': ip } });
  assert.equal(limiter(req('192.0.2.1'), '/api/weather', policy), null);
  assert.equal(limiter(req('192.0.2.1', '?refresh=1'), '/api/weather', policy), null);
  const blocked = limiter(req('192.0.2.1', '?random=2'), '/api/weather', policy);
  assert.equal(blocked.status, 429); assert.equal(blocked.headers.get('Retry-After'), '60');
  assert.equal(limiter(req('192.0.2.2'), '/api/weather', policy), null);
  assert.equal(limiter(req('192.0.2.3'), '/api/weather', policy), null, 'Saturated tracking never denies unrelated new clients');
  now = 60001; assert.equal(limiter(req('192.0.2.3'), '/api/weather', policy), null);
});
test('ID lookups have no application minute quota while origin and authentication checks remain', async () => {
  const policy=API_POLICIES['/api/encar-id'],limiter=createBurstLimiter(),headers={Origin:ORIGIN,'Content-Type':'application/json',Authorization:'Bearer '+JWT,'CF-Connecting-IP':'192.0.2.123'};
  assert.equal(policy.limit,null);
  for(let i=0;i<120;i++){const req=request('/api/encar-id',{method:'POST',headers,body:'{"plate":"12가3456"}'});assert.equal(inspectAPIRequest(req).response,undefined);assert.equal(limiter(req,'/api/encar-id',policy),null);}
  assert.equal(inspectAPIRequest(request('/api/encar-id',{method:'POST',headers:{...headers,Origin:'https://foreign.invalid'},body:'{}'})).response.status,403);
  assert.equal(inspectAPIRequest(request('/api/encar-id',{method:'POST',headers:{...headers,Authorization:''},body:'{}'})).response.status,401);
});
test('API success, provider errors and exceptions all receive security headers', async () => {
  for (const next of [() => new Response('ok', { status: 200, headers: { 'Retry-After': '20' } }), () => new Response('{}', { status: 503 }), () => { throw Error('secret-provider-key'); }]) {
    const res = await onRequest({ request: request('/api/weather'), next });
    assert.equal(res.headers.get('X-Frame-Options'), 'DENY');
    assert.equal(res.headers.get('Cross-Origin-Resource-Policy'), 'same-origin');
    assert.match(res.headers.get('Cache-Control'), /no-store/);
    assert.match(res.headers.get('Content-Security-Policy'), /default-src 'none'/);
    assert.equal((await res.text()).includes('secret-provider-key'), false);
  }
});
test('static browser baseline preserves stricter customer/popup policies and avoids permissive script CSP', () => {
  const headers = readFileSync(new URL('../_headers', import.meta.url), 'utf8');
  assert.match(headers, /\/\*\n  X-Content-Type-Options: nosniff\n  Content-Security-Policy: object-src 'none'; base-uri 'self'; frame-ancestors 'self'/);
  assert.match(headers, /\/operator\*[\s\S]*script-src 'self' https:\/\/cdn\.jsdelivr\.net/);
  assert.match(headers, /\/monthly\*[\s\S]*frame-ancestors 'self'/);
  assert.match(headers, /\/customer\*[\s\S]*frame-ancestors 'none'/);
  assert.equal(headers.includes("script-src 'self' 'unsafe-inline'"), false);
});

test('missing edge IP never trusts a caller-controlled forwarded IP or creates a shared denial bucket', () => {
  const limiter = createBurstLimiter(), policy = { limit: 1 };
  for (let i = 0; i < 3; i++) {
    const req = request('/api/weather', { headers: { 'X-Forwarded-For': '192.0.2.1' } });
    assert.equal(limiter(req, '/api/weather', policy), null);
  }
});
