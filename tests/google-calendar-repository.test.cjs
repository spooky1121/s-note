'use strict';
// Boundary tests use injected fetch and synthetic JWTs/keys only. The fake Auth
// server decides authentication; these are not cryptographically signed tokens.
const test = require('node:test');
const assert = require('node:assert/strict');
let API;
test.before(async () => { API = await import('../functions/_shared/google-calendar-repository.mjs'); });
const OWNER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const SESSION = '33333333-3333-4333-8333-333333333333';
const COMPANY = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const NOW = Date.parse('2026-12-08T12:00:00Z');
const BASE = 'https://synthetic-project.supabase.co';
const SERVICE = 'synthetic-server-only-key';
const PUBLIC = 'synthetic-public-key';
const token = extra => [Buffer.from(JSON.stringify({ alg: 'synthetic' })).toString('base64url'), Buffer.from(JSON.stringify({ sub: OWNER, role: 'authenticated', session_id: SESSION, exp: NOW / 1000 + 3600, ...extra })).toString('base64url'), 'syntheticsignature'].join('.');
const rawToken = value => ['syntheticheader', Buffer.from(JSON.stringify(value)).toString('base64url'), 'syntheticsignature'].join('.');
const json = (value, status = 200, headers = {}) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers } });
function fixture({ respond = () => json({ id: OWNER }), ...options } = {}) {
  const calls = [];
  const repo = API.createCalendarRepository({ url: BASE, serviceKey: SERVICE, publicKey: PUBLIC, now: () => NOW, fetchImpl: async (url, init) => { calls.push({ url, init }); return respond(url, init, calls.length); }, ...options });
  return { repo, calls };
}
const rejectCode = (promise, code, status) => assert.rejects(promise, error => {
  assert(error instanceof API.CalendarRepositoryError);
  assert.equal(error.code, code);
  if (status !== undefined) assert.equal(error.status, status);
  return true;
});

test('only a clean fixed HTTPS Supabase base and configured separate keys are accepted', () => {
  for (const url of ['http://synthetic-project.supabase.co', 'https://supabase.co.evil.test', 'https://user:pass@synthetic-project.supabase.co', 'https://synthetic-project.supabase.co/path', 'https://synthetic-project.supabase.co?secret=x', 'https://synthetic-project.supabase.co#fragment', 'https://synthetic-project.supabase.co:444']) {
    assert.throws(() => fixture({ url }), { code: 'GOOGLE_SETUP_REQUIRED' });
  }
  for (const options of [{ publicKey: '' }, { serviceKey: '' }, { publicKey: null }, { serviceKey: null }]) assert.throws(() => fixture(options), { code: 'GOOGLE_SETUP_REQUIRED' });
  for (const options of [{ publicKey: 'sb_secret_wrong_role' }, { serviceKey: 'sb_publishable_wrong_role' }, { publicKey: PUBLIC + '\r\nX-Injected: true' }, { serviceKey: SERVICE + ' ' }]) assert.throws(() => fixture(options), { code: 'GOOGLE_SETUP_REQUIRED' });
});

test('legacy runtime keys stay preferred even if unused named dictionaries are malformed', () => {
  assert.deepEqual(API.resolveCalendarSupabaseKeys({ SUPABASE_ANON_KEY: PUBLIC, SUPABASE_SERVICE_ROLE_KEY: SERVICE, SUPABASE_PUBLISHABLE_KEYS: '{malformed', SUPABASE_SECRET_KEYS: '{malformed' }), { publicKey: PUBLIC, serviceKey: SERVICE });
});

test('missing legacy entries use only the explicit default named key and support gradual migration', () => {
  const named = { SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ web: 'sb_publishable_another', default: 'sb_publishable_synthetic' }), SUPABASE_SECRET_KEYS: JSON.stringify({ billing: 'sb_secret_another', default: 'sb_secret_synthetic' }) };
  assert.deepEqual(API.resolveCalendarSupabaseKeys(named), { publicKey: 'sb_publishable_synthetic', serviceKey: 'sb_secret_synthetic' });
  assert.deepEqual(API.resolveCalendarSupabaseKeys({ ...named, SUPABASE_ANON_KEY: PUBLIC }), { publicKey: PUBLIC, serviceKey: 'sb_secret_synthetic' });
  assert.deepEqual(API.resolveCalendarSupabaseKeys({ ...named, SUPABASE_SERVICE_ROLE_KEY: SERVICE }), { publicKey: 'sb_publishable_synthetic', serviceKey: SERVICE });
});

test('missing, malformed, duplicate and ambiguous named keysets fail safely without guessing a credential', () => {
  const valid = { SUPABASE_PUBLISHABLE_KEYS: '{"default":"sb_publishable_synthetic"}', SUPABASE_SECRET_KEYS: '{"default":"sb_secret_synthetic"}' };
  const invalid = [undefined, '', '{}', '{private-invalid', 'null', '[]', '{"default":null}', '{"default":17}', '{"worker":"sb_secret_synthetic"}', '{"default":"sb_publishable_wrong_role"}', '{"default":"sb_secret_"}', '{"default":"sb_secret_bad value"}', '{"default":"sb_secret_bad\\nvalue"}', '{"default":"sb_secret_first","default":"sb_secret_second"}', '{"de\\u0066ault":"sb_secret_first","default":"sb_secret_second"}', '{"default":"sb_secret_synthetic","other":{}}', ' '.repeat(65537)];
  for (const value of invalid) {
    assert.throws(() => API.resolveCalendarSupabaseKeys({ ...valid, SUPABASE_SECRET_KEYS: value }), error => {
      assert.equal(error.code, 'GOOGLE_SETUP_REQUIRED');
      assert.equal(error.status, 503);
      assert.equal(error.message, 'GOOGLE_SETUP_REQUIRED');
      return true;
    });
  }
  for (const value of [undefined, '', '{"default":"sb_secret_wrong_role"}', '{"web":"sb_publishable_synthetic"}']) assert.throws(() => API.resolveCalendarSupabaseKeys({ ...valid, SUPABASE_PUBLISHABLE_KEYS: value }), { code: 'GOOGLE_SETUP_REQUIRED' });
});

test('syntactically bad/oversized/missing bearer credentials never reach Auth', async () => {
  const f = fixture();
  for (const value of [null, '', 'not-a-jwt', 'a.b.c.d', 'Bearer a.b.c', 'a.b.' + 's'.repeat(17000), 'a.b.c\n']) await rejectCode(f.repo.authenticate(value), 'GCAL_AUTH_REQUIRED', 401);
  assert.equal(f.calls.length, 0);
});

test('Supabase Auth authenticates the token before untrusted claims are decoded', async () => {
  // The payload cannot be decoded as JSON, but the Auth request still happens.
  const invalidPayload = 'syntheticheader.invalidpayload.syntheticsignature';
  const denied = fixture({ respond: () => json({ message: 'bad credential, synthetic-private-detail' }, 401) });
  await rejectCode(denied.repo.authenticate(invalidPayload), 'GCAL_AUTH_REQUIRED', 401);
  assert.equal(denied.calls.length, 1);
  assert.equal(denied.calls[0].url, BASE + '/auth/v1/user');
  const accepted = fixture();
  await rejectCode(accepted.repo.authenticate(invalidPayload), 'GCAL_AUTH_REQUIRED', 401);
  assert.equal(accepted.calls.length, 1);
});

test('only authenticated exact sub/session/role and non-expired claims produce an actor', async () => {
  const f = fixture();
  assert.deepEqual(await f.repo.authenticate(token()), { userId: OWNER, sessionId: SESSION });
  assert.equal(new Headers(f.calls[0].init.headers).get('apikey'), PUBLIC);
  assert.equal(new Headers(f.calls[0].init.headers).get('Authorization'), 'Bearer ' + token());
  assert.equal(f.calls[0].init.method, 'GET');
  for (const claims of [{ sub: OTHER }, { sub: null }, { role: 'service_role' }, { role: 'anon' }, { session_id: null }, { session_id: 'local-session' }, { exp: NOW / 1000 }, { exp: NOW / 1000 - 1 }, { exp: '99999999999' }, { exp: null }]) await rejectCode(f.repo.authenticate(token(claims)), 'GCAL_AUTH_REQUIRED', 401);
  const wrongAuthUser = fixture({ respond: () => json({ id: OTHER, email: 'private@example.test' }) });
  await rejectCode(wrongAuthUser.repo.authenticate(token()), 'GCAL_AUTH_REQUIRED', 401);
});

test('JSON primitive/array/null claims fail with a safe auth error after verified Auth', async () => {
  for (const value of [null, [], ['authenticated'], 'private@example.test', 17, true]) {
    const f = fixture();
    await rejectCode(f.repo.authenticate(rawToken(value)), 'GCAL_AUTH_REQUIRED', 401);
    assert.equal(f.calls.length, 1);
  }
});

test('Auth response returns only actor IDs and never email/metadata', async () => {
  const f = fixture({ respond: () => json({ id: OWNER, email: 'private@example.test', user_metadata: { phone: '010-0000-0000' }, app_metadata: { token: 'synthetic-secret' } }) });
  const actor = await f.repo.authenticate(token());
  assert.deepEqual(Object.keys(actor).sort(), ['sessionId', 'userId']);
  for (const secret of ['private@example.test', '010-0000-0000', 'synthetic-secret']) assert(!JSON.stringify(actor).includes(secret));
});

test('user and service RPCs use distinct fixed endpoints and credential headers', async () => {
  const f = fixture({ respond: () => json({ ok: true }) });
  const userToken = token();
  await f.repo.user(userToken, COMPANY, 'status', { nested: { value: 1 } });
  await f.repo.rpc('claim_jobs', { limit: 1 });
  const [user, worker] = f.calls;
  assert.equal(user.url, BASE + '/rest/v1/rpc/snote_google_calendar_v1');
  assert.equal(worker.url, BASE + '/rest/v1/rpc/snote_google_calendar_worker_v1');
  assert.equal(new Headers(user.init.headers).get('Authorization'), 'Bearer ' + userToken);
  assert.equal(new Headers(user.init.headers).get('apikey'), PUBLIC);
  assert.equal(new Headers(worker.init.headers).get('Authorization'), 'Bearer ' + SERVICE);
  assert.equal(new Headers(worker.init.headers).get('apikey'), SERVICE);
  assert(!user.init.body.includes(SERVICE));
  assert.deepEqual(JSON.parse(user.init.body), { p_expected_company_id: COMPANY, p_action: 'status', p_payload: { nested: { value: 1 } } });
  assert.deepEqual(JSON.parse(worker.init.body), { p_action: 'claim_jobs', p_payload: { limit: 1 } });
  for (const call of f.calls) { assert.equal(call.init.method, 'POST'); assert.equal(call.init.redirect, 'manual'); assert.equal(call.init.cache, 'no-store'); }
});

test('modern service RPC sends the secret on apikey only while user Auth and RPC keep the exact user JWT', async () => {
  const keys = API.resolveCalendarSupabaseKeys({ SUPABASE_PUBLISHABLE_KEYS: '{"default":"sb_publishable_synthetic"}', SUPABASE_SECRET_KEYS: '{"default":"sb_secret_synthetic"}' });
  const f = fixture({ ...keys, respond: url => json(url.endsWith('/auth/v1/user') ? { id: OWNER } : { ok: true }) });
  const userToken = token();
  await f.repo.authenticate(userToken);
  await f.repo.user(userToken, COMPANY, 'status');
  await f.repo.rpc('claim_jobs', { limit: 1 });
  for (const call of f.calls.slice(0, 2)) {
    const headers = new Headers(call.init.headers);
    assert.equal(headers.get('Authorization'), 'Bearer ' + userToken);
    assert.equal(headers.get('apikey'), keys.publicKey);
    assert(!JSON.stringify(call).includes(keys.serviceKey));
  }
  const worker = f.calls[2], headers = new Headers(worker.init.headers);
  assert.equal(worker.url, BASE + '/rest/v1/rpc/snote_google_calendar_worker_v1');
  assert.equal(headers.get('apikey'), keys.serviceKey);
  assert.equal(headers.has('Authorization'), false);
  assert(!worker.url.includes(keys.serviceKey));
  assert(!worker.init.body.includes(keys.serviceKey));
});

test('RPC action stays structured data and cannot redirect the database endpoint', async () => {
  const f = fixture({ respond: () => json({ ok: true }) });
  await f.repo.rpc('../../auth/v1/user?token=private', { text: 'line1\nline2' });
  assert.equal(f.calls[0].url, BASE + '/rest/v1/rpc/snote_google_calendar_worker_v1');
  assert.equal(JSON.parse(f.calls[0].init.body).p_action, '../../auth/v1/user?token=private');
});

test('redirects are never followed and their URLs cannot leave in errors', async () => {
  let cancelled = false;
  const body = new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode('private body')); }, cancel() { cancelled = true; } });
  const f = fixture({ respond: () => new Response(body, { status: 302, headers: { Location: 'https://evil.test/?secret=synthetic-private-detail' } }) });
  await rejectCode(f.repo.rpc('status'), 'GCAL_DATABASE_UNAVAILABLE', 503);
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].init.redirect, 'manual');
  assert.equal(cancelled, true);
});

test('declared and streamed oversized responses are rejected and cancelled', async () => {
  const declared = fixture({ respond: () => json({ private: true }, 200, { 'Content-Length': String(2 * 1024 * 1024 + 1) }) });
  await rejectCode(declared.repo.rpc('status'), 'GCAL_DATABASE_RESPONSE', 503);
  let cancelled = false;
  const body = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(2 * 1024 * 1024 + 1)); }, cancel() { cancelled = true; } });
  const streamed = fixture({ respond: () => new Response(body, { headers: { 'Content-Type': 'application/json' } }) });
  await rejectCode(streamed.repo.rpc('status'), 'GCAL_DATABASE_RESPONSE', 503);
  assert.equal(cancelled, true);
  for (const length of ['-1', '+1', 'not-a-size']) {
    const invalid = fixture({ respond: () => json({ ok: true }, 200, { 'Content-Length': length }) });
    await rejectCode(invalid.repo.rpc('status'), 'GCAL_DATABASE_RESPONSE', 503);
  }
});

test('malformed JSON, invalid UTF-8 and non-object success payloads fail closed', async () => {
  for (const respond of [() => new Response('{private-invalid', { headers: { 'Content-Type': 'application/json' } }), () => new Response(new Uint8Array([255]), { headers: { 'Content-Type': 'application/json' } }), () => json(null), () => json([]), () => json('synthetic-private-detail'), () => new Response(null, { headers: { 'Content-Type': 'application/json' } })]) {
    const f = fixture({ respond });
    await rejectCode(f.repo.rpc('status'), 'GCAL_DATABASE_RESPONSE', 503);
  }
});

test('non-JSON success MIME cannot be treated as a database object', async () => {
  const f = fixture({ respond: () => new Response(JSON.stringify({ token: 'synthetic-private-detail' }), { headers: { 'Content-Type': 'text/html' } }) });
  await rejectCode(f.repo.rpc('status'), 'GCAL_DATABASE_RESPONSE', 503);
});

test('only documented database error identifiers are surfaced; details/hints remain private', async () => {
  const conflict = fixture({ respond: () => json({ code: '40001', message: 'GCAL_MAPPING_CONFLICT', details: 'synthetic-private-detail' }, 400) });
  await rejectCode(conflict.repo.rpc('status'), 'GCAL_MAPPING_CONFLICT', 409);
  const denied = fixture({ respond: () => json({ message: 'GCAL_CONTEXT_CHANGED', hint: 'synthetic-private-detail' }, 400) });
  await rejectCode(denied.repo.rpc('status'), 'GCAL_CONTEXT_CHANGED', 409);
  for (const message of ['database password=synthetic-private-detail', 'GCAL_SYNTHETIC_PRIVATE_DETAIL_01012345678', 'SCHEDULE_SYNTHETIC_PRIVATE_DETAIL_01012345678']) {
    const f = fixture({ respond: () => json({ message, details: 'synthetic-private-detail', hint: 'private@example.test' }, 500) });
    await assert.rejects(f.repo.rpc('status'), error => { assert(error instanceof API.CalendarRepositoryError); assert.equal(error.code, 'GCAL_DATABASE_UNAVAILABLE'); for (const secret of [message, 'synthetic-private-detail', 'private@example.test']) assert(!String(error).includes(secret)); return true; });
  }
});

test('network exceptions are sanitized and expired deadlines do not start a request', async () => {
  const broken = fixture({ respond: () => { throw new Error('synthetic-private-detail https://evil.test/?token=secret'); } });
  await rejectCode(broken.repo.rpc('status'), 'GCAL_DATABASE_UNAVAILABLE', 503);
  const expired = fixture({ deadline: NOW - 1 });
  await rejectCode(expired.repo.rpc('status'), 'GCAL_DATABASE_TIMEOUT', 503);
  assert.equal(expired.calls.length, 0);
});

test('a stalled transport is bounded by its request deadline even if fetch ignores abort', async () => {
  const f = fixture({ now: Date.now, deadline: Date.now() + 20, respond: () => new Promise(() => {}) });
  await rejectCode(f.repo.rpc('status'), 'GCAL_DATABASE_TIMEOUT', 503);
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].init.signal.aborted, true);
});
