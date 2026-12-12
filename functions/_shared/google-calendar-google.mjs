/* Google Calendar/OIDC primitives. Secrets stay in the server runtime. */
export const GOOGLE_SCOPES = Object.freeze(['openid', 'email', 'https://www.googleapis.com/auth/calendar.app.created']);
const GOOGLE = Object.freeze({ authorize: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', revoke: 'https://oauth2.googleapis.com/revoke', jwks: 'https://www.googleapis.com/oauth2/v3/certs', calendar: 'https://www.googleapis.com/calendar/v3/' });
const encoder = new TextEncoder(), decoder = new TextDecoder('utf-8', { fatal: true });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EVENT_FIELDS = 'id,status,etag,updated,summary,description,location,start,end,endTimeUnspecified,recurrence,recurringEventId,originalStartTime,reminders,colorId,extendedProperties/private';
const jwksByFetch = new WeakMap();
export class GoogleCalendarError extends Error {
  constructor(code, { status = 0, retryable = false, retryAfterMs = null } = {}) { super(code); this.name = 'GoogleCalendarError'; this.code = code; this.status = status; this.retryable = retryable; this.retryAfterMs = retryAfterMs; }
}
const fail = (code, details) => { throw new GoogleCalendarError(code, details); };
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value);
function required(value, max = 8192) { if (typeof value !== 'string' || !value || value.length > max || /[\r\n\u0000]/.test(value)) fail('GOOGLE_INVALID_ARGUMENT'); return value; }
export function base64url(bytes) { let text = ''; for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function unbase64(value, max = 32768) { if (typeof value !== 'string' || value.length > max || !/^[A-Za-z0-9_+\/-]*={0,2}$/.test(value)) fail('GOOGLE_INVALID_ARGUMENT'); try { const raw = atob(value.replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(raw, c => c.charCodeAt(0)); } catch { fail('GOOGLE_INVALID_ARGUMENT'); } }
export function randomToken(bytes = 32) { if (!Number.isInteger(bytes) || bytes < 16 || bytes > 128) fail('GOOGLE_INVALID_ARGUMENT'); return base64url(crypto.getRandomValues(new Uint8Array(bytes))); }
export async function sha256(value) { const bytes = typeof value === 'string' ? encoder.encode(value) : value; return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(v => v.toString(16).padStart(2, '0')).join(''); }
export function equalSecret(left, right) { if (typeof left !== 'string' || typeof right !== 'string') return false; const a = encoder.encode(left), b = encoder.encode(right); let difference = a.length ^ b.length; const length = Math.max(a.length, b.length); for (let i = 0; i < length; i++) difference |= (a[i] || 0) ^ (b[i] || 0); return difference === 0; }
export async function createOAuthProof() {
  const state = randomToken(), nonce = randomToken(), verifier = randomToken(48), browser = randomToken();
  return { state, nonce, verifier, browser, stateHash: await sha256(state), nonceHash: await sha256(nonce), browserHash: await sha256(browser), challenge: base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(verifier)))) };
}
export function buildAuthorizationURL({ clientId, redirectUri }, proof) {
  required(clientId, 1024); const redirect = new URL(required(redirectUri, 2048)); if (redirect.protocol !== 'https:' || redirect.username || redirect.password || redirect.hash) fail('GOOGLE_INVALID_ARGUMENT');
  for (const key of ['state', 'nonce', 'challenge']) if (!/^[A-Za-z0-9_-]{43,128}$/.test(proof?.[key] || '')) fail('GOOGLE_INVALID_ARGUMENT');
  const url = new URL(GOOGLE.authorize); for (const [name, value] of Object.entries({ client_id: clientId, redirect_uri: redirect.href, response_type: 'code', scope: GOOGLE_SCOPES.join(' '), state: proof.state, nonce: proof.nonce, code_challenge: proof.challenge, code_challenge_method: 'S256', access_type: 'offline', prompt: 'consent select_account' })) url.searchParams.set(name, value); return url.href;
}
export function oauthAAD(scope, stateHash) { const owner = scope?.ownerId || scope?.actorId; if (!UUID.test(scope?.companyId || '') || !UUID.test(owner || '') || !/^[a-f0-9]{64}$/.test(stateHash || '')) fail('GOOGLE_INVALID_ARGUMENT'); return JSON.stringify(['snote-google-calendar', 'oauth', scope.companyId, owner, stateHash]); }
export function credentialAAD(connection) { const id = connection?.connectionId || connection?.id; if (![id, connection?.companyId, connection?.ownerId].every(value => UUID.test(value || '')) || !Number.isSafeInteger(connection?.generation) || connection.generation < 1) fail('GOOGLE_INVALID_ARGUMENT'); return JSON.stringify(['snote-google-calendar', 'tokens', connection.companyId, connection.ownerId, id, connection.generation]); }
async function aesKey(secret) { const bytes = unbase64(required(secret, 128)); if (bytes.length !== 32) fail('GOOGLE_SETUP_REQUIRED'); return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']); }
export async function encryptJSON(value, secret, aad) {
  required(aad, 2048); const plaintext = encoder.encode(JSON.stringify(value)); if (plaintext.length > 32768) fail('GOOGLE_INVALID_ARGUMENT');
  const iv = crypto.getRandomValues(new Uint8Array(12)), encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(aad), tagLength: 128 }, await aesKey(secret), plaintext);
  return { v: 1, iv: base64url(iv), ciphertext: base64url(new Uint8Array(encrypted)) };
}
export async function decryptJSON(envelope, secret, aad) {
  try { required(aad, 2048); if (!plain(envelope) || envelope.v !== 1 || Object.keys(envelope).some(k => !['v', 'iv', 'ciphertext'].includes(k))) fail('GOOGLE_CREDENTIAL_ERROR'); const iv = unbase64(envelope.iv), data = unbase64(envelope.ciphertext, 65536); if (iv.length !== 12 || data.length < 17) fail('GOOGLE_CREDENTIAL_ERROR'); const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(aad), tagLength: 128 }, await aesKey(secret), data); if (raw.byteLength > 32768) fail('GOOGLE_CREDENTIAL_ERROR'); return JSON.parse(decoder.decode(raw)); } catch { fail('GOOGLE_CREDENTIAL_ERROR'); }
}
export function retryDelay(attempt, retryAfterMs = null, random = Math.random) { const n = Math.max(0, Math.min(12, Number.isSafeInteger(attempt) ? attempt : 0)); return Math.min(3600000, Math.max(Number.isFinite(retryAfterMs) ? retryAfterMs : 0, Math.round(Math.min(900000, 2000 * 2 ** n) * (0.5 + random() * 0.5)))); }
function retryHeader(response, now) { const value = response.headers.get('Retry-After'); if (!value) return null; if (/^\d+$/.test(value)) return Math.min(3600000, Number(value) * 1000); const at = Date.parse(value); return Number.isFinite(at) ? Math.max(0, Math.min(3600000, at - now())) : null; }
function googleFailure(response, payload, now, token = false) {
  const status = response.status, reason = typeof payload?.error === 'string' ? payload.error : payload?.error?.errors?.[0]?.reason;
  if (token && ['invalid_grant', 'invalid_client', 'unauthorized_client'].includes(reason)) fail(reason === 'invalid_grant' ? 'GOOGLE_RECONNECT_REQUIRED' : 'GOOGLE_SETUP_REQUIRED', { status });
  if (status === 401) fail('GOOGLE_RECONNECT_REQUIRED', { status });
  if (status === 429 || status === 403 && ['rateLimitExceeded', 'userRateLimitExceeded', 'quotaExceeded', 'calendarUsageLimitsExceeded'].includes(reason)) fail('GOOGLE_RATE_LIMIT', { status, retryable: true, retryAfterMs: retryHeader(response, now) });
  if (status >= 500) fail('GOOGLE_UNAVAILABLE', { status, retryable: true, retryAfterMs: retryHeader(response, now) });
  const code = ({ 403: 'GOOGLE_PERMISSION_REQUIRED', 404: 'GOOGLE_NOT_FOUND', 409: 'GOOGLE_ALREADY_EXISTS', 410: 'GOOGLE_GONE', 412: 'GOOGLE_ETAG_CONFLICT' })[status] || 'GOOGLE_REQUEST_REJECTED'; fail(code, { status });
}
async function requestJSON(url, { fetchImpl = fetch, now = Date.now, deadline = Infinity, signal, maximum = 2 * 1024 * 1024, token = false, allowEmpty = false, ...init } = {}) {
  if (deadline - now() < 100) fail('GOOGLE_BUDGET_EXHAUSTED', { retryable: true });
  if (signal?.aborted) fail('GOOGLE_TIMEOUT', { retryable: true });
  const controller = new AbortController(); let reader = null, rejectTimeout;
  const timeout = new Promise((_, reject) => { rejectTimeout = reject; });
  const abort = () => { rejectTimeout(new GoogleCalendarError('GOOGLE_TIMEOUT', { retryable: true })); controller.abort(); if (reader) void reader.cancel().catch(() => {}); };
  signal?.addEventListener('abort', abort, { once: true }); const timer = setTimeout(abort, Math.max(1, Math.min(10000, deadline - now())));
  let response;
  try {
    response = await Promise.race([fetchImpl(url, { ...init, redirect: 'manual', cache: 'no-store', signal: controller.signal }), timeout]);
    if (response.status >= 300 && response.status < 400) { void response.body?.cancel().catch(() => {}); fail('GOOGLE_INVALID_RESPONSE', { status: response.status, retryable: true }); }
    const declared = response.headers.get('Content-Length'); if (declared && (!/^\d+$/.test(declared) || Number(declared) > maximum)) { void response.body?.cancel().catch(() => {}); fail('GOOGLE_RESPONSE_TOO_LARGE'); }
    const chunks = []; reader = response.body?.getReader(); let count = 0;
    if (reader) try { while (true) { const item = await Promise.race([reader.read(), timeout]); if (item.done) break; count += item.value.byteLength; if (count > maximum) { void reader.cancel().catch(() => {}); fail('GOOGLE_RESPONSE_TOO_LARGE'); } chunks.push(item.value); } } finally { reader.releaseLock(); }
    if (controller.signal.aborted) fail('GOOGLE_TIMEOUT', { retryable: true });
    const bytes = new Uint8Array(count); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    let body = null; try { if (count) body = JSON.parse(decoder.decode(bytes)); } catch { fail('GOOGLE_INVALID_RESPONSE', { status: response.status, retryable: true }); }
    if (!response.ok) googleFailure(response, body, now, token);
    if (response.status !== 204 && !(allowEmpty && count === 0) && !plain(body)) fail('GOOGLE_INVALID_RESPONSE', { status: response.status, retryable: true }); return { data: body, response };
  } catch (error) { if (error instanceof GoogleCalendarError) throw error; fail(controller.signal.aborted ? 'GOOGLE_TIMEOUT' : 'GOOGLE_UNAVAILABLE', { retryable: true }); }
  finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
}
function oauthOptions(options) { const { clientId, clientSecret } = options; required(clientId, 1024); required(clientSecret, 4096); return { client_id: clientId, client_secret: clientSecret }; }
function tokenValue(body, { requireIdentity = false } = {}) {
  if (!plain(body) || typeof body.access_token !== 'string' || !body.access_token || body.access_token.length > 8192 || /\s/.test(body.access_token) || typeof body.expires_in !== 'number' || !Number.isSafeInteger(body.expires_in) || body.expires_in < 1 || body.expires_in > 86400 || body.token_type?.toLowerCase() !== 'bearer') fail('GOOGLE_INVALID_RESPONSE');
  if (body.refresh_token !== undefined && (typeof body.refresh_token !== 'string' || !body.refresh_token || body.refresh_token.length > 8192 || /\s/.test(body.refresh_token))) fail('GOOGLE_INVALID_RESPONSE');
  if (requireIdentity && (typeof body.id_token !== 'string' || body.id_token.length > 32768)) fail('GOOGLE_INVALID_RESPONSE');
  return { accessToken: body.access_token, expiresIn: body.expires_in, ...(body.refresh_token ? { refreshToken: body.refresh_token } : {}), ...(body.id_token ? { idToken: body.id_token } : {}), scope: typeof body.scope === 'string' ? body.scope.split(/\s+/).filter(Boolean) : [] };
}
export async function exchangeAuthorizationCode(options) {
  const { code, verifier, redirectUri } = options; required(code, 4096); if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier || '')) fail('GOOGLE_INVALID_ARGUMENT'); required(redirectUri, 2048);
  const values = { ...oauthOptions(options), redirect_uri: redirectUri, code, code_verifier: verifier, grant_type: 'authorization_code' };
  const { data } = await requestJSON(GOOGLE.token, { fetchImpl: options.fetchImpl, now: options.now, deadline: options.deadline, signal: options.signal, maximum: 65536, method: 'POST', token: true, headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams(values).toString() });
  const result = tokenValue(data, { requireIdentity: true }); if (!result.scope.includes(GOOGLE_SCOPES[2])) fail('GOOGLE_PERMISSION_REQUIRED'); return result;
}
export async function refreshAccessToken(options) {
  required(options.refreshToken); const body = new URLSearchParams({ ...oauthOptions(options), refresh_token: options.refreshToken, grant_type: 'refresh_token' }).toString();
  const { data } = await requestJSON(GOOGLE.token, { fetchImpl: options.fetchImpl, now: options.now, deadline: options.deadline, signal: options.signal, maximum: 65536, method: 'POST', token: true, headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body }); return tokenValue(data);
}
export async function revokeGoogleToken(options) {
  required(options.token); const result = await requestJSON(GOOGLE.revoke, { fetchImpl: options.fetchImpl, now: options.now, deadline: options.deadline, signal: options.signal, maximum: 4096, method: 'POST', token: true, allowEmpty: true, headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams({ token: options.token }).toString() }); return result.response.ok;
}
async function googleKeys(fetchImpl, now, deadline) {
  const prior = jwksByFetch.get(fetchImpl); if (prior && prior.expires > now()) return prior.keys;
  const { data, response } = await requestJSON(GOOGLE.jwks, { fetchImpl, now, deadline, maximum: 65536 });
  if (!Array.isArray(data.keys) || data.keys.length < 1 || data.keys.length > 16) fail('GOOGLE_IDENTITY_INVALID');
  const maxAge = /(?:^|,)\s*max-age=(\d+)/i.exec(response.headers.get('Cache-Control') || ''); jwksByFetch.set(fetchImpl, { keys: data.keys, expires: now() + Math.min(3600, maxAge ? Number(maxAge[1]) : 300) * 1000 }); return data.keys;
}
export async function verifyGoogleIdentity(idToken, { clientId, nonceHash, fetchImpl = fetch, now = Date.now, deadline = Infinity } = {}) {
  try {
    required(clientId, 1024); if (typeof idToken !== 'string' || idToken.length > 32768 || !/^[a-f0-9]{64}$/.test(nonceHash || '')) fail('GOOGLE_IDENTITY_INVALID');
    const parts = idToken.split('.'); if (parts.length !== 3) fail('GOOGLE_IDENTITY_INVALID'); const header = JSON.parse(decoder.decode(unbase64(parts[0]))), claims = JSON.parse(decoder.decode(unbase64(parts[1])));
    if (!plain(header) || header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid || header.kid.length > 256 || !plain(claims)) fail('GOOGLE_IDENTITY_INVALID');
    const validAudience = claims.aud === clientId || Array.isArray(claims.aud) && claims.aud.includes(clientId) && claims.azp === clientId;
    if (!['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss) || !validAudience || claims.azp !== undefined && claims.azp !== clientId || !Number.isSafeInteger(claims.exp) || claims.exp * 1000 <= now() - 30000 || !Number.isSafeInteger(claims.iat) || claims.iat * 1000 > now() + 60000 || typeof claims.nonce !== 'string' || !equalSecret(await sha256(claims.nonce), nonceHash) || typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 255 || /[\u0000-\u0020\u007f]/.test(claims.sub) || claims.email_verified !== true || typeof claims.email !== 'string' || claims.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(claims.email)) fail('GOOGLE_IDENTITY_INVALID');
    let keys = await googleKeys(fetchImpl, now, deadline), jwk = keys.find(key => key.kid === header.kid && key.kty === 'RSA' && (!key.alg || key.alg === 'RS256'));
    if (!jwk) { jwksByFetch.delete(fetchImpl); keys = await googleKeys(fetchImpl, now, deadline); jwk = keys.find(key => key.kid === header.kid && key.kty === 'RSA' && (!key.alg || key.alg === 'RS256')); }
    if (!jwk) fail('GOOGLE_IDENTITY_INVALID'); const key = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, unbase64(parts[2]), encoder.encode(parts[0] + '.' + parts[1]))) fail('GOOGLE_IDENTITY_INVALID'); return { sub: claims.sub, email: claims.email };
  } catch (error) { if (error instanceof GoogleCalendarError && ['GOOGLE_UNAVAILABLE', 'GOOGLE_TIMEOUT', 'GOOGLE_BUDGET_EXHAUSTED'].includes(error.code)) throw error; fail('GOOGLE_IDENTITY_INVALID'); }
}
export async function deterministicEventId(connectionId, calendarKey, sourceKey, incarnation = 0) { if (!UUID.test(connectionId || '') || !UUID.test(calendarKey || '') || !Number.isSafeInteger(incarnation) || incarnation < 0) fail('GOOGLE_INVALID_ARGUMENT'); required(sourceKey, 512); return 'snote' + await sha256(JSON.stringify([connectionId, calendarKey, sourceKey, incarnation])); }
export class GoogleCalendarClient {
  constructor({ accessToken, fetchImpl = fetch, deadline = Infinity, now = Date.now, signal } = {}) { this.accessToken = required(accessToken); this.fetchImpl = fetchImpl; this.deadline = deadline; this.now = now; this.signal = signal; this.calls = 0; }
  async request(path, { method = 'GET', body, query, etag } = {}) { if (this.calls++ >= 12) fail('GOOGLE_BUDGET_EXHAUSTED', { retryable: true }); const url = new URL(path, GOOGLE.calendar); if (!url.href.startsWith(GOOGLE.calendar)) fail('GOOGLE_INVALID_ARGUMENT'); for (const [key, value] of Object.entries(query || {})) if (value !== null && value !== undefined) url.searchParams.set(key, String(value)); const headers = { Authorization: 'Bearer ' + this.accessToken, Accept: 'application/json' }; if (body !== undefined) headers['Content-Type'] = 'application/json'; if (etag !== undefined) { if (typeof etag !== 'string' || !etag || etag.length > 1024 || /[\r\n]/.test(etag)) fail('GOOGLE_INVALID_ARGUMENT'); headers['If-Match'] = etag; } const result = await requestJSON(url.href, { fetchImpl: this.fetchImpl, deadline: this.deadline, now: this.now, signal: this.signal, method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); return result.data; }
  getCalendar(id) { return this.request('calendars/' + encodeURIComponent(required(id, 1024))); }
  createCalendar() { return this.request('calendars', { method: 'POST', body: { summary: 'S-NOTE 업무 일정', timeZone: 'Asia/Seoul' } }); }
  listEvents(calendarId, { syncToken, pageToken } = {}) { return this.request('calendars/' + encodeURIComponent(required(calendarId, 1024)) + '/events', { query: { maxResults: 25, showDeleted: true, singleEvents: false, fields: 'nextPageToken,nextSyncToken,items(' + EVENT_FIELDS + ')', ...(syncToken ? { syncToken: required(syncToken) } : {}), ...(pageToken ? { pageToken: required(pageToken) } : {}) } }); }
  getEvent(calendarId, eventId) { return this.request('calendars/' + encodeURIComponent(required(calendarId, 1024)) + '/events/' + encodeURIComponent(required(eventId, 1024)), { query: { fields: EVENT_FIELDS } }); }
  insertEvent(calendarId, event) { return this.request('calendars/' + encodeURIComponent(required(calendarId, 1024)) + '/events', { method: 'POST', body: event, query: { sendUpdates: 'none', fields: EVENT_FIELDS } }); }
  patchEvent(calendarId, eventId, event, etag) { if (!etag) fail('GOOGLE_ETAG_REQUIRED'); return this.request('calendars/' + encodeURIComponent(required(calendarId, 1024)) + '/events/' + encodeURIComponent(required(eventId, 1024)), { method: 'PATCH', body: event, etag, query: { sendUpdates: 'none', fields: EVENT_FIELDS } }); }
  deleteEvent(calendarId, eventId, etag) { if (!etag) fail('GOOGLE_ETAG_REQUIRED'); return this.request('calendars/' + encodeURIComponent(required(calendarId, 1024)) + '/events/' + encodeURIComponent(required(eventId, 1024)), { method: 'DELETE', etag, query: { sendUpdates: 'none' } }); }
  instances(calendarId, eventId, { pageToken, timeMin, timeMax, originalStart } = {}) { return this.request('calendars/' + encodeURIComponent(required(calendarId, 1024)) + '/events/' + encodeURIComponent(required(eventId, 1024)) + '/instances', { query: { maxResults: 25, showDeleted: true, fields: 'nextPageToken,items(' + EVENT_FIELDS + ')', pageToken, timeMin, timeMax, originalStart } }); }
  watchEvents(calendarId, { id, token, address, expiration }) { if (!UUID.test(id || '') || !/^[A-Za-z0-9_-]{43,128}$/.test(token || '')) fail('GOOGLE_INVALID_ARGUMENT'); const destination = new URL(required(address, 2048)); if (destination.protocol !== 'https:' || destination.username || destination.password || destination.hash) fail('GOOGLE_INVALID_ARGUMENT'); return this.request('calendars/' + encodeURIComponent(required(calendarId, 1024)) + '/events/watch', { method: 'POST', body: { id, type: 'web_hook', address: destination.href, token, expiration: String(expiration) } }); }
  stopChannel({ id, resourceId }) { return this.request('channels/stop', { method: 'POST', body: { id: required(id, 256), resourceId: required(resourceId, 1024) } }); }
}
