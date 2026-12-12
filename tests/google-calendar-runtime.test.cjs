'use strict';
// Isolated native-fetch/API orchestration. All identities, secrets and Google
// responses are synthetic. No live Google or Supabase requests are permitted.
const test = require('node:test');
const assert = require('node:assert/strict');
let R, G;
test.before(async () => { R = await import('../functions/_shared/google-calendar-runtime.mjs'); G = await import('../functions/_shared/google-calendar-google.mjs'); });
const COMPANY = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OWNER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const CONNECTION = '33333333-3333-4333-8333-333333333333';
const CALENDAR_KEY = '44444444-4444-4444-8444-444444444444';
const SESSION = '55555555-5555-4555-8555-555555555555';
const COMPLETION = '66666666-6666-4666-8666-666666666666';
const CHANNEL = '77777777-7777-4777-8777-777777777777';
const MAPPING = '88888888-8888-4888-8888-888888888888';
const ORIGIN = 'https://s-note.kr';
const NOW = Date.parse('2026-12-08T17:00:00Z');
const TOKEN = 'synthetic.header.signature';
const ENV = {
  GOOGLE_CALENDAR_CLIENT_ID: 'synthetic-calendar.apps.googleusercontent.com', GOOGLE_CALENDAR_CLIENT_SECRET: 'synthetic-client-secret-not-real',
  GOOGLE_CALENDAR_ENCRYPTION_KEY: Buffer.alloc(32, 19).toString('base64'), GOOGLE_CALENDAR_WORKER_SECRET: 'synthetic_worker_secret_not_real_1234567890',
  GOOGLE_CALENDAR_PUBLIC_ORIGIN: ORIGIN, GOOGLE_CALENDAR_REDIRECT_URI: ORIGIN + '/api/google-calendar-callback', GOOGLE_CALENDAR_WEBHOOK_URL: ORIGIN + '/api/google-calendar-webhook'
};
const actor = { userId: OWNER, sessionId: SESSION };
const connection = extra => ({ id: CONNECTION, companyId: COMPANY, ownerId: OWNER, generation: 2, revision: 3, googleEmail: 'synthetic@example.invalid', googleSub: 'synthetic-google-sub', calendarKey: CALENDAR_KEY, calendarId: 'synthetic@group.calendar.google.com', calendarName: 'S-NOTE 업무 일정', enabled: true, mode: 'bidirectional', topics: ['personal'], includeNotes: false, includeLocation: false, status: 'connected', lastSyncAt: null, pendingCount: 0, ...extra });
const status = extra => ({ companyId: COMPANY, ownerId: OWNER, actorRole: 'dealer', connection: connection(), conflicts: [], ...extra });
const req = (route, body = {}, headers = {}) => new Request('https://synthetic.supabase.co/functions/v1/google-calendar-sync/' + route, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Snote-Public-Origin': ORIGIN, Origin: ORIGIN, Authorization: 'Bearer ' + TOKEN, ...headers }, body: JSON.stringify(body) });
const api = (action, payload = {}, headers = {}) => req('api', { companyId: COMPANY, action, payload }, headers);
let unexpectedFetches = 0;
const rejectFetch = () => { unexpectedFetches++; throw new Error('unexpected synthetic network access'); };
test.afterEach(() => { const count = unexpectedFetches; unexpectedFetches = 0; assert.equal(count, 0, 'a rejected action made a network request'); });
function repository({ raw = status(), user, rpc } = {}) {
  const calls = [];
  return { calls,
    authenticate: async token => { calls.push(['authenticate', token]); assert.equal(token, TOKEN); return actor; },
    user: async (token, companyId, action, payload = {}) => { calls.push(['user', action, payload]); assert.equal(token, TOKEN); assert.equal(companyId, COMPANY); return user ? user(action, payload) : raw; },
    rpc: async (action, payload = {}) => { calls.push(['rpc', action, payload]); if (rpc) return rpc(action, payload); throw Error('unexpected RPC ' + action); }
  };
}
const run = (request, repo, options = {}, env = ENV) => R.handleGoogleCalendarRequest(request, env, { repository: repo, fetchImpl: rejectFetch, now: () => NOW, ...options });

test('configuration requires actual canonical OAuth setup and status remains safe when setup is absent', async () => {
  assert.equal(R.calendarConfiguration(ENV).configured, true);
  for (const env of [{}, { ...ENV, GOOGLE_CALENDAR_REDIRECT_URI: 'https://s-note.pages.dev/api/google-calendar-callback' }, { ...ENV, GOOGLE_CALENDAR_ENCRYPTION_KEY: 'invalid' }, { ...ENV, GOOGLE_CALENDAR_WORKER_SECRET: 'short' }]) assert.equal(R.calendarConfiguration(env).configured, false);
  const repo = repository();
  const response = await run(api('status'), repo, {}, {});
  assert.equal(response.status, 200);
  assert.equal((await response.json()).configured, false);
  const blocked = await run(api('connect'), repo, {}, {});
  assert.equal(blocked.status, 503);
  assert.equal(repo.calls.some(call => call[0] === 'rpc'), false);
});

test('user metadata validates owner/tenant and never returns credentials, sync cursors or raw conflicts', async () => {
  const privateRaw = status({ connection: connection({ tokensCipher: { ciphertext: 'synthetic-private-cipher' }, syncToken: 'synthetic-private-cursor', googleSub: 'synthetic-private-sub' }), conflicts: [{ remoteSnapshot: { private: 'do-not-return' } }] });
  const response = await run(api('status'), repository({ raw: privateRaw }));
  assert.equal(response.status, 200);
  const body = await response.text();
  for (const forbidden of ['synthetic-private-cipher', 'synthetic-private-cursor', 'synthetic-private-sub', 'do-not-return', 'tokensCipher']) assert.equal(body.includes(forbidden), false);
  assert.equal(JSON.parse(body).connection.email, 'synthetic@example.invalid');
  assert.match(response.headers.get('Cache-Control'), /no-store/);
  for (const raw of [status({ companyId: OTHER }), status({ ownerId: OTHER })]) {
    const blocked = await run(api('status'), repository({ raw }));
    assert.equal(blocked.status, 403);
    assert.equal((await blocked.json()).code, 'GCAL_CONTEXT_CHANGED');
  }
});

test('cross-origin and missing bearer requests are rejected before user authentication', async () => {
  for (const headers of [{ Origin: 'https://attacker.invalid' }, { 'X-Snote-Public-Origin': 'https://attacker.invalid' }, { Authorization: '' }]) {
    const repo = repository();
    const response = await run(api('status', {}, headers), repo);
    assert.ok([401, 403].includes(response.status));
    assert.equal(repo.calls.length, 0);
  }
  const repo = repository();
  const wrongDomain = await run(api('connect', {}, { Origin: 'https://s-note.pages.dev', 'X-Snote-Public-Origin': 'https://s-note.pages.dev' }), repo);
  assert.equal(wrongDomain.status, 409);
  assert.equal(repo.calls.some(call => call[0] === 'rpc'), false);
});

test('OAuth start binds one state/nonce/PKCE/browser proof to the verified active user session', async () => {
  let begun;
  const repo = repository({ rpc: async (action, payload) => { assert.equal(action, 'oauth_begin'); begun = payload; return { connectionId: CONNECTION }; } });
  const response = await run(api('connect', { replace: true }), repo);
  assert.equal(response.status, 200);
  const body = await response.json(), authorization = new URL(body.authorizationUrl);
  assert.equal(authorization.origin, 'https://accounts.google.com');
  assert.equal(authorization.searchParams.get('redirect_uri'), ENV.GOOGLE_CALENDAR_REDIRECT_URI);
  assert.deepEqual(authorization.searchParams.get('scope').split(' '), G.GOOGLE_SCOPES);
  assert.equal(authorization.searchParams.get('code_challenge_method'), 'S256');
  assert.deepEqual([begun.companyId, begun.ownerId, begun.sessionId], [COMPANY, OWNER, SESSION]);
  assert.equal(begun.stateHash, await G.sha256(authorization.searchParams.get('state')));
  assert.equal(begun.nonceHash, await G.sha256(authorization.searchParams.get('nonce')));
  const browserCookie = /__Secure-snote_gcal=([^;]+)/.exec(response.headers.get('Set-Cookie'))[1];
  assert.equal(begun.browserHash, await G.sha256(browserCookie));
  const proof = await G.decryptJSON(begun.pkceCipher, ENV.GOOGLE_CALENDAR_ENCRYPTION_KEY, G.oauthAAD({ companyId: COMPANY, ownerId: OWNER }, begun.stateHash));
  const challenge = G.base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(proof.verifier))));
  assert.equal(challenge, authorization.searchParams.get('code_challenge'));
  assert.match(response.headers.get('Set-Cookie'), /HttpOnly; Secure; SameSite=Lax/);
  assert.equal(JSON.stringify(body).includes(proof.verifier), false);
});

async function oauthFixture({ invalidIdentity = false, omittedRefresh = false, omittedCalendarScope = false, consumeErrorCode = '' } = {}) {
  const state = 's'.repeat(43), browser = 'b'.repeat(43), nonce = 'n'.repeat(43), verifier = 'v'.repeat(64), stateHash = await G.sha256(state);
  const key = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = { ...await crypto.subtle.exportKey('jwk', key.publicKey), kid: 'synthetic-calendar-key', alg: 'RS256' };
  const encode = data => G.base64url(new TextEncoder().encode(JSON.stringify(data)));
  const signing = encode({ alg: 'RS256', kid: jwk.kid }) + '.' + encode({ iss: 'https://accounts.google.com', aud: ENV.GOOGLE_CALENDAR_CLIENT_ID, sub: 'synthetic-google-sub', email: 'synthetic@example.invalid', email_verified: true, nonce: invalidIdentity ? 'wrong-synthetic-nonce' : nonce, iat: NOW / 1000, exp: NOW / 1000 + 3600 });
  const idToken = signing + '.' + G.base64url(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key.privateKey, new TextEncoder().encode(signing))));
  const prior = connection({ accessExpiresAt: new Date(NOW + 3600000).toISOString() });
  prior.tokensCipher = await G.encryptJSON({ accessToken: 'prior-synthetic-access', refreshToken: 'prior-synthetic-refresh' }, ENV.GOOGLE_CALENDAR_ENCRYPTION_KEY, G.credentialAAD(prior));
  const consumed = { stateHash, companyId: COMPANY, ownerId: OWNER, sessionId: SESSION, connectionId: CONNECTION, completionToken: COMPLETION, generation: 2, credentialVersion: 1, nonceHash: await G.sha256(nonce), redirectUri: ENV.GOOGLE_CALENDAR_REDIRECT_URI, connection: prior, pkceCipher: await G.encryptJSON({ verifier }, ENV.GOOGLE_CALENDAR_ENCRYPTION_KEY, G.oauthAAD({ companyId: COMPANY, ownerId: OWNER }, stateHash)) };
  const calls = []; let used = false, connected;
  const repo = repository({ rpc: async (action, payload) => {
    calls.push([action, payload]);
    if (action === 'oauth_consume') { if (consumeErrorCode) throw Object.assign(Error('synthetic private database detail'), { code: consumeErrorCode, status: 403 }); if (used || payload.stateHash !== stateHash || payload.browserHash !== await G.sha256(browser)) throw Object.assign(Error('state rejected'), { code: 'GCAL_INVALID_STATE', status: 403 }); used = true; return consumed; }
    if (action === 'oauth_target') return { generation: 2, calendarKey: CALENDAR_KEY };
    if (action === 'connect') { connected = payload; return connection(); }
    if (action === 'oauth_fail') return { ok: true };
    throw Error('unexpected RPC ' + action);
  } });
  const fetchCalls = [];
  const fetchImpl = async (url, init = {}) => {
    fetchCalls.push(String(url));
    if (String(url) === 'https://oauth2.googleapis.com/token') {
      const data = new URLSearchParams(init.body);
      assert.equal(data.get('code_verifier'), verifier);
      assert.equal(data.get('client_secret'), ENV.GOOGLE_CALENDAR_CLIENT_SECRET);
      return Response.json({ access_token: 'synthetic-new-access', ...(omittedRefresh ? {} : { refresh_token: 'synthetic-new-refresh' }), token_type: 'Bearer', expires_in: 3600, id_token: idToken, scope: omittedCalendarScope ? 'openid email' : G.GOOGLE_SCOPES.join(' ') });
    }
    if (String(url) === 'https://www.googleapis.com/oauth2/v3/certs') return Response.json({ keys: [jwk] });
    throw Error('unexpected synthetic Google request');
  };
  const request = overrides => req('callback', { state, code: 'synthetic-code', ...overrides }, { Origin: '', Authorization: '', Cookie: '__Secure-snote_gcal=' + browser });
  return { repo, calls, fetchCalls, fetchImpl, request, consumed, connected: () => connected };
}

test('OAuth completion verifies signed identity, commits only encrypted credentials, and cannot replay state', async () => {
  const fixture = await oauthFixture(), background = [];
  let jobs = 0;
  const response = await run(fixture.request(), fixture.repo, { fetchImpl: fixture.fetchImpl, waitUntil: promise => background.push(promise), worker: async () => { jobs++; return {}; } });
  assert.equal(response.status, 303);
  assert.match(response.headers.get('Location'), /google_calendar=connected/);
  assert.match(response.headers.get('Set-Cookie'), /Max-Age=0/);
  assert.equal(fixture.calls.some(call => call[0] === 'oauth_fail'), false);
  const committed = fixture.connected();
  assert.equal(committed.googleSub, 'synthetic-google-sub');
  assert.equal(committed.googleEmail, 'synthetic@example.invalid');
  assert.equal(JSON.stringify(committed.tokensCipher).includes('synthetic-new-refresh'), false);
  assert.deepEqual(await G.decryptJSON(committed.tokensCipher, ENV.GOOGLE_CALENDAR_ENCRYPTION_KEY, G.credentialAAD({ id: CONNECTION, companyId: COMPANY, ownerId: OWNER, generation: 2 })), { accessToken: 'synthetic-new-access', refreshToken: 'synthetic-new-refresh' });
  await Promise.all(background); assert.equal(jobs, 1);
  const previousRequests = fixture.fetchCalls.length;
  const replay = await run(fixture.request(), fixture.repo, { fetchImpl: fixture.fetchImpl });
  assert.match(replay.headers.get('Location'), /google_calendar=unavailable/);
  assert.equal(fixture.fetchCalls.length, previousRequests);
});

test('OAuth identity errors cannot switch accounts and omitted refresh tokens reuse only the same Google subject', async () => {
  const invalid = await oauthFixture({ invalidIdentity: true });
  const failure = await run(invalid.request(), invalid.repo, { fetchImpl: invalid.fetchImpl });
  assert.match(failure.headers.get('Location'), /google_calendar=unavailable/);
  assert.equal(invalid.calls.some(call => ['oauth_target', 'connect'].includes(call[0])), false);
  assert.ok(invalid.calls.some(call => call[0] === 'oauth_fail' && call[1].errorCode === 'GOOGLE_IDENTITY_INVALID'));
  const omitted = await oauthFixture({ omittedRefresh: true });
  const success = await run(omitted.request(), omitted.repo, { fetchImpl: omitted.fetchImpl });
  assert.match(success.headers.get('Location'), /google_calendar=connected/);
  const restored = await G.decryptJSON(omitted.connected().tokensCipher, ENV.GOOGLE_CALENDAR_ENCRYPTION_KEY, G.credentialAAD({ id: CONNECTION, companyId: COMPANY, ownerId: OWNER, generation: 2 }));
  assert.equal(restored.refreshToken, 'prior-synthetic-refresh');
  const another = await oauthFixture({ omittedRefresh: true });
  another.consumed.connection.googleSub = 'another-synthetic-google-sub';
  const rejected = await run(another.request(), another.repo, { fetchImpl: another.fetchImpl });
  assert.match(rejected.headers.get('Location'), /google_calendar=unavailable/);
  assert.equal(another.connected(), undefined);
});

test('cancelled or unbound OAuth attempts never exchange a code', async () => {
  const fixture = await oauthFixture();
  const response = await run(fixture.request({ code: undefined, error: 'access_denied' }), fixture.repo);
  assert.match(response.headers.get('Location'), /google_calendar=cancelled/);
  assert.ok(fixture.calls.some(call => call[0] === 'oauth_fail' && call[1].errorCode === 'GOOGLE_OAUTH_CANCELLED'));
  const repo = repository();
  const unbound = req('callback', { state: 's'.repeat(43), code: 'synthetic-code' }, { Cookie: '', Origin: '', Authorization: '' });
  const rejected = await run(unbound, repo);
  assert.match(rejected.headers.get('Location'), /google_calendar=unavailable/);
  assert.equal(repo.calls.length, 0);
});

test('OAuth return distinguishes setup, missing browser proof and rejected state without weakening the checks', async () => {
  const setup = await run(req('callback', {}), repository(), {}, {});
  assert.equal(new URL(setup.headers.get('Location')).searchParams.get('google_calendar_error'), 'GOOGLE_SETUP_REQUIRED');
  const repo = repository();
  const unbound = await run(req('callback', { state: 's'.repeat(43), code: 'synthetic-code' }, { Cookie: '', Origin: '', Authorization: '' }), repo);
  assert.equal(new URL(unbound.headers.get('Location')).searchParams.get('google_calendar_error'), 'GOOGLE_OAUTH_BROWSER_REQUIRED');
  assert.equal(repo.calls.length, 0);
  const stale = await oauthFixture({ consumeErrorCode: 'GCAL_INVALID_STATE' });
  const rejected = await run(stale.request(), stale.repo, { fetchImpl: stale.fetchImpl });
  assert.equal(new URL(rejected.headers.get('Location')).searchParams.get('google_calendar_error'), 'GCAL_INVALID_STATE');
  assert.equal(stale.fetchCalls.length, 0);
  assert.equal(stale.connected(), undefined);
});

test('unchecked Calendar permission returns a safe actionable error and never connects the account', async () => {
  const fixture = await oauthFixture({ omittedCalendarScope: true });
  const response = await run(fixture.request(), fixture.repo, { fetchImpl: fixture.fetchImpl });
  const destination = new URL(response.headers.get('Location'));
  assert.equal(destination.searchParams.get('google_calendar'), 'unavailable');
  assert.equal(destination.searchParams.get('google_calendar_error'), 'GOOGLE_PERMISSION_REQUIRED');
  assert.equal(fixture.connected(), undefined);
  assert.equal(fixture.calls.some(call => call[0] === 'oauth_target'), false);
  assert.ok(fixture.calls.some(call => call[0] === 'oauth_fail' && call[1].errorCode === 'GOOGLE_PERMISSION_REQUIRED'));
});

test('OAuth return exposes no arbitrary error code, provider payload or proof material in its URL', async () => {
  const fixture = await oauthFixture({ consumeErrorCode: 'GCAL_PRIVATE_SYNTHETIC_TOKEN' });
  const response = await run(fixture.request(), fixture.repo, { fetchImpl: fixture.fetchImpl });
  const destination = new URL(response.headers.get('Location'));
  assert.deepEqual([...destination.searchParams.keys()], ['google_calendar', 'google_calendar_error']);
  assert.equal(destination.searchParams.get('google_calendar_error'), 'GOOGLE_CALENDAR_UNAVAILABLE');
  for (const forbidden of ['GCAL_PRIVATE_SYNTHETIC_TOKEN', 'synthetic private database detail', 'synthetic-code', 's'.repeat(43), 'b'.repeat(43), 'synthetic-new-access', 'synthetic-new-refresh']) assert.equal(destination.href.includes(forbidden), false);
  assert.equal(fixture.fetchCalls.length, 0);
});

test('role-aware preferences enforce topic selection and CAS while conflict metadata stays minimal', async () => {
  let preferences;
  const repo = repository({ user: async (action, payload) => {
    if (action === 'preferences') { preferences = payload; return status(); }
    if (action === 'conflicts') return status({ conflicts: [{ id: MAPPING, version: 4, title: '합성 일정', remoteSnapshot: { notes: 'private synthetic value' }, sourceKey: 'do-not-return' }] });
    return status();
  } });
  const response = await run(api('configure', { enabled: true, direction: 'to_google', topics: ['personal', 'car_sale'], includeDescriptions: true, includeLocations: false, expectedRevision: 3 }), repo);
  assert.equal(response.status, 200);
  assert.deepEqual(preferences, { expectedRevision: 3, enabled: true, mode: 'to_google', topics: ['personal', 'car_sale'], includeNotes: true, includeLocation: false });
  const denied = await run(api('configure', { enabled: true, direction: 'bidirectional', topics: ['car_sale'], includeDescriptions: false, includeLocations: false, expectedRevision: 3 }), repository({ raw: status({ actorRole: 'accountant' }) }));
  assert.equal(denied.status, 400);
  const conflicts = await run(api('conflicts'), repo);
  assert.deepEqual((await conflicts.json()).items, [{ mappingId: MAPPING, version: 4, title: '합성 일정', localUpdatedAt: null, googleUpdatedAt: null }]);
});

test('sync and conflict decisions only enqueue user-scoped work after payload validation', async () => {
  const repo = repository();
  assert.equal((await run(api('sync', { month: '2026-12' }), repo)).status, 200);
  assert.ok(repo.calls.some(call => call[0] === 'user' && call[1] === 'enqueue' && call[2].month === '2026-12'));
  assert.equal((await run(api('resolveConflict', { mappingId: MAPPING, expectedVersion: 4, resolution: 'google' }), repo)).status, 200);
  for (const [action, payload] of [['sync', { month: '2026-13' }], ['resolveConflict', { mappingId: MAPPING, expectedVersion: 0, resolution: 'local' }], ['status', { ownerId: OTHER }]]) {
    const isolated = repository(); const response = await run(api(action, payload), isolated);
    assert.equal(response.status, 400);
    assert.equal(isolated.calls.some(call => call[0] === 'rpc' || call[0] === 'user' && call[1] !== 'status'), false);
  }
});

test('worker authentication is independent from user bearer and validates configuration before invoking work', async () => {
  const repo = repository(); let jobs = 0;
  const worker = async options => { jobs++; assert.equal(options.batchLimit, 2); return { claimed: 1, completed: 1, failed: 0, private: 'never return a synthetic worker detail' }; };
  assert.equal((await run(req('worker', {}, { 'X-Snote-Calendar-Worker': 'wrong' }), repo, { worker })).status, 403);
  const safe = await run(req('worker', {}, { Authorization: '', 'X-Snote-Calendar-Worker': ENV.GOOGLE_CALENDAR_WORKER_SECRET }), repo, { worker });
  assert.equal(safe.status, 200);
  assert.deepEqual(await safe.json(), { ok: true, claimed: 1, completed: 1, deferred: 0, failed: 0, received: 0, sent: 0 });
  assert.equal(jobs, 1);
  const unavailable = await run(req('worker', {}, { 'X-Snote-Calendar-Worker': ENV.GOOGLE_CALENDAR_WORKER_SECRET }), repo, { worker }, { GOOGLE_CALENDAR_WORKER_SECRET: ENV.GOOGLE_CALENDAR_WORKER_SECRET });
  assert.equal(unavailable.status, 503); assert.equal(jobs, 1);
  assert.equal(repo.calls.length, 0);
});

test('webhooks hash the channel proof and invoke background work only after repository validation', async () => {
  const headers = { Authorization: '', Origin: '', 'X-Snote-Public-Origin': '', 'X-Goog-Channel-Id': CHANNEL, 'X-Goog-Channel-Token': 't'.repeat(43), 'X-Goog-Resource-Id': 'synthetic-resource', 'X-Goog-Resource-State': 'exists', 'X-Goog-Message-Number': '42' };
  let queued = false, jobs = 0; const background = [];
  const repo = repository({ rpc: async (action, payload) => { assert.equal(action, 'webhook'); assert.equal(payload.channelId, CHANNEL); assert.equal(payload.resourceId, 'synthetic-resource'); assert.equal(payload.tokenHash, await G.sha256('t'.repeat(43))); assert.equal('token' in payload, false); return { accepted: true, queued }; } });
  const opts = { worker: async () => { jobs++; return {}; }, waitUntil: promise => background.push(promise) };
  assert.equal((await run(req('webhook', {}, headers), repo, opts)).status, 204);
  assert.equal(background.length, 0);
  queued = true;
  assert.equal((await run(req('webhook', {}, headers), repo, opts)).status, 204);
  await Promise.all(background); assert.equal(jobs, 1);
  const calls = repo.calls.length;
  assert.equal((await run(req('webhook', {}, { ...headers, 'X-Goog-Channel-Token': 'forged' }), repo, opts)).status, 403);
  assert.equal(repo.calls.length, calls);
});

test('calendar recovery verifies an app-created dedicated calendar before binding its ID', async () => {
  const current = connection({ status: 'calendar_uncertain', calendarId: null, accessExpiresAt: new Date(NOW + 3600000).toISOString() });
  current.tokensCipher = await G.encryptJSON({ accessToken: 'synthetic-recovery-access', refreshToken: 'synthetic-recovery-refresh' }, ENV.GOOGLE_CALENDAR_ENCRYPTION_KEY, G.credentialAAD(current));
  let saved = false;
  const repo = repository({ raw: status({ connection: current }), rpc: async (action, payload) => {
    if (action === 'recover_calendar_prepare') return { connection: current };
    if (action === 'recover_calendar') { assert.equal(payload.ownerId, OWNER); assert.equal(payload.sessionId, SESSION); assert.equal(payload.expectedRevision, 3); assert.equal(payload.calendarId, 'synthetic-recovered@group.calendar.google.com'); saved = true; return connection(); }
    throw Error('unexpected recovery action');
  } });
  const response = await run(api('recoverCalendar', { calendarId: 'synthetic-recovered@group.calendar.google.com', expectedRevision: 3 }), repo, { fetchImpl: async (url, init) => { assert.match(String(url), /calendars\/synthetic-recovered%40group.calendar.google.com$/); assert.equal(init.headers.Authorization, 'Bearer synthetic-recovery-access'); return Response.json({ id: 'synthetic-recovered@group.calendar.google.com', summary: 'S-NOTE 업무 일정' }); } });
  assert.equal(response.status, 200); assert.equal(saved, true);
  saved = false;
  assert.equal((await run(api('recoverCalendar', { calendarId: 'synthetic-recovered@group.calendar.google.com', expectedRevision: 2 }), repo)).status, 409);
  assert.equal(saved, false);
  const bad = await run(api('recoverCalendar', { calendarId: 'synthetic-recovered@group.calendar.google.com' }), repo, { fetchImpl: async () => Response.json({ id: 'synthetic-recovered@group.calendar.google.com', summary: '개인 캘린더' }) });
  assert.equal(bad.status, 400); assert.equal(saved, false);
});

test('calendar recovery atomically preserves rotated refresh credentials with a credential-version CAS', async () => {
  const current = connection({ status: 'calendar_uncertain', calendarId: null, credentialVersion: 7, accessExpiresAt: new Date(NOW - 1000).toISOString() });
  current.tokensCipher = await G.encryptJSON({ accessToken: 'expired-synthetic-access', refreshToken: 'old-synthetic-refresh' }, ENV.GOOGLE_CALENDAR_ENCRYPTION_KEY, G.credentialAAD(current));
  let committed;
  const repo = repository({ raw: status({ connection: current }), rpc: async (action, payload) => {
    if (action === 'recover_calendar_prepare') return { connection: current };
    assert.equal(action, 'recover_calendar'); committed = payload; return connection();
  } });
  const response = await run(api('recoverCalendar', { calendarId: 'synthetic-recovered@group.calendar.google.com', expectedRevision: 3 }), repo, { fetchImpl: async (url, init) => {
    if (String(url) === 'https://oauth2.googleapis.com/token') {
      assert.equal(new URLSearchParams(init.body).get('refresh_token'), 'old-synthetic-refresh');
      return Response.json({ access_token: 'renewed-synthetic-access', refresh_token: 'rotated-synthetic-refresh', token_type: 'Bearer', expires_in: 3600 });
    }
    assert.equal(init.headers.Authorization, 'Bearer renewed-synthetic-access');
    return Response.json({ id: 'synthetic-recovered@group.calendar.google.com', summary: 'S-NOTE 업무 일정' });
  } });
  assert.equal(response.status, 200);
  assert.equal(committed.expectedCredentialVersion, 7);
  assert.equal(committed.expectedRevision, 3);
  assert.equal(committed.accessExpiresAt, new Date(NOW + 3600000).toISOString());
  assert.deepEqual(await G.decryptJSON(committed.tokensCipher, ENV.GOOGLE_CALENDAR_ENCRYPTION_KEY, G.credentialAAD(current)), { accessToken: 'renewed-synthetic-access', refreshToken: 'rotated-synthetic-refresh' });
});

test('direct Edge JSON parsing has an absolute deadline and cancels a stalled request', { timeout: 1000 }, async () => {
  let cancelled = false, clockReads = 0;
  const stream = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('{')); }, cancel() { cancelled = true; } });
  const request = new Request('https://synthetic.supabase.co/functions/v1/google-calendar-sync/api', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Snote-Public-Origin': ORIGIN, Origin: ORIGIN, Authorization: 'Bearer ' + TOKEN }, body: stream, duplex: 'half' });
  const repo = repository();
  // Advance only the injected clock before body parsing: 15ms remains from the
  // original absolute deadline, without waiting five real seconds in the test.
  const response = await run(request, repo, { now: () => clockReads++ === 0 ? NOW : NOW + 17985 });
  assert.equal(response.status, 408);
  assert.equal((await response.json()).code, 'GCAL_REQUEST_TIMEOUT');
  assert.equal(cancelled, true);
  assert.equal(repo.calls.length, 0);
});

test('disconnect fences local work before remote revoke and stays disabled when Google is unavailable', async () => {
  for (const providerAvailable of [true, false]) {
    const old = connection({ watch: { channelId: CHANNEL, resourceId: 'synthetic-resource' } });
    old.tokensCipher = await G.encryptJSON({ accessToken: 'synthetic-disconnect-access', refreshToken: 'synthetic-disconnect-refresh' }, ENV.GOOGLE_CALENDAR_ENCRYPTION_KEY, G.credentialAAD(old));
    const order = []; let disabled = false, cleanup;
    const repo = repository({ user: async () => status({ connection: disabled ? null : old }), rpc: async (action, payload) => {
      order.push(action);
      if (action === 'disconnect_prepare') { disabled = true; assert.deepEqual([payload.ownerId, payload.sessionId, payload.expectedRevision], [OWNER, SESSION, 3]); return { connection: old, cleanupToken: COMPLETION, revision: 4 }; }
      if (action === 'disconnect_finish') { cleanup = payload; return { connection: null }; }
      throw Error('unexpected disconnect action');
    } });
    const response = await run(api('disconnect', { expectedRevision: 3 }), repo, { fetchImpl: async url => {
      assert.equal(disabled, true); order.push(String(url));
      if (!providerAvailable) return Response.json({ error: 'synthetic provider failure' }, { status: 503 });
      return new Response(null, { status: 200 });
    } });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).connection, null);
    assert.equal(order[0], 'disconnect_prepare'); assert.equal(order.at(-1), 'disconnect_finish');
    assert.equal(cleanup.cleanupVerified, providerAvailable);
    assert.equal(cleanup.revision, 4); assert.equal(cleanup.cleanupToken, COMPLETION);
  }
});
