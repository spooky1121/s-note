/* Native-fetch Supabase boundary. Error payloads, credentials and SQL details
 * never cross the public response boundary. */
export class CalendarRepositoryError extends Error {
  constructor(code, status = 503) { super(code); this.name = 'CalendarRepositoryError'; this.code = code; this.status = status; }
}
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
// Only literal, documented application error identifiers may leave this
// boundary. A matching prefix alone is not proof that a message is safe.
const DATABASE_ERRORS = new Set([
  'GCAL_CALENDAR_ATTEMPT_CHANGED', 'GCAL_CALENDAR_CHANGED', 'GCAL_CHANNEL_CHANGED',
  'GCAL_CONFLICT', 'GCAL_CONTEXT_CHANGED', 'GCAL_CREDENTIAL_CHANGED', 'GCAL_DISABLED',
  'GCAL_DISPATCH_NOT_CONFIGURED', 'GCAL_DISCONNECT_PENDING', 'GCAL_INVALID_CALENDAR', 'GCAL_INVALID_CALENDAR_RECOVERY',
  'GCAL_INVALID_ERROR_CODE', 'GCAL_INVALID_OAUTH', 'GCAL_INVALID_PAYLOAD', 'GCAL_INVALID_PREFERENCES', 'GCAL_INVALID_STATE',
  'GCAL_INVALID_CURSOR', 'GCAL_LEASE_CHANGED', 'GCAL_MAPPING_CONFLICT', 'GCAL_NOT_CONNECTED', 'GCAL_OAUTH_RATE_LIMIT',
  'GCAL_PROJECT_OPERATOR_ONLY', 'GCAL_QUEUE_CHANGED', 'GCAL_RANGE_CHANGED', 'GCAL_RANGE_UNAVAILABLE',
  'GCAL_SERVER_ONLY', 'GCAL_SNAPSHOT_CHANGED', 'GCAL_SNAPSHOT_REQUIRED', 'GCAL_SOURCE_UNAVAILABLE', 'GCAL_UNKNOWN_ACTION',
  'SCHEDULE_CLIENT_UPDATE_REQUIRED', 'SCHEDULE_CONFLICT', 'SCHEDULE_CONTEXT_CHANGED',
  'SCHEDULE_EVENT_UNAVAILABLE', 'SCHEDULE_INVALID_EVENT', 'SCHEDULE_INVALID_EXTENDED',
  'SCHEDULE_INVALID_MONTH', 'SCHEDULE_INVALID_REVISION', 'SCHEDULE_LIMIT',
  'SCHEDULE_OCCURRENCE_UNAVAILABLE', 'SCHEDULE_READ_ONLY_METADATA',
]);
const fail = (code, status) => { throw new CalendarRepositoryError(code, status); };
const cleanKey = value => typeof value === 'string' && value.length > 0 && value.length <= 16384 && !/[\s\u0000-\u001f\u007f]/.test(value);
// Keep the existing project's legacy credentials until an operator explicitly
// removes them. New Edge defaults are named JSON dictionaries, not JWTs.
export function resolveCalendarSupabaseKeys(env = {}) {
  function select(legacyName, namedName, prefix) {
    const legacy = env[legacyName];
    if (legacy !== undefined && legacy !== null && legacy !== '') {
      if (!cleanKey(legacy) || legacy.startsWith('sb_') && !legacy.startsWith(prefix)) fail('GOOGLE_SETUP_REQUIRED', 503);
      return legacy;
    }
    const raw = env[namedName];
    if (typeof raw !== 'string' || !raw || raw.length > 65536) fail('GOOGLE_SETUP_REQUIRED', 503);
    let keys;
    try { keys = JSON.parse(raw); } catch { fail('GOOGLE_SETUP_REQUIRED', 503); }
    // Never guess the first/only named key. A missing default is an operator
    // configuration error, even when some other name has a usable credential.
    if (!object(keys) || !Object.hasOwn(keys, 'default') || !Object.values(keys).every(value => cleanKey(value) && value.startsWith(prefix) && value.length > prefix.length && /^[A-Za-z0-9_-]+$/.test(value))) fail('GOOGLE_SETUP_REQUIRED', 503);
    // This is a flat string dictionary. Reject duplicate (also escaped) names
    // instead of silently accepting JSON.parse's last credential for a name.
    const strings = raw.match(/"(?:\\.|[^"\\])*"/g) || [], names = new Set();
    for (let i = 0; i < strings.length; i += 2) {
      const name = JSON.parse(strings[i]);
      if (names.has(name)) fail('GOOGLE_SETUP_REQUIRED', 503);
      names.add(name);
    }
    return keys.default;
  }
  return {
    publicKey: select('SUPABASE_ANON_KEY', 'SUPABASE_PUBLISHABLE_KEYS', 'sb_publishable_'),
    serviceKey: select('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEYS', 'sb_secret_')
  };
}
function jwtClaims(token) {
  try { const pieces = token.split('.'); if (pieces.length !== 3) throw Error(); const data = pieces[1].replace(/-/g, '+').replace(/_/g, '/'); const claims = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(data), c => c.charCodeAt(0)))); if (!object(claims)) throw Error(); return claims; }
  catch { fail('GCAL_AUTH_REQUIRED', 401); }
}
export function createCalendarRepository({ url, serviceKey, publicKey, fetchImpl = fetch, now = Date.now, deadline = Infinity }) {
  let base;
  try { base = new URL(url); if (base.protocol !== 'https:' || !base.hostname.endsWith('.supabase.co') || base.pathname !== '/' || base.search || base.hash || base.username || base.password || base.port) throw Error(); }
  catch { fail('GOOGLE_SETUP_REQUIRED', 503); }
  if (!cleanKey(serviceKey) || !cleanKey(publicKey) || publicKey.startsWith('sb_secret_') || serviceKey.startsWith('sb_publishable_')) fail('GOOGLE_SETUP_REQUIRED', 503);
  async function request(path, token, apiKey, body) {
    const controller = new AbortController(); let reader, rejectTimeout;
    const timeout = new Promise((_, reject) => { rejectTimeout = reject; });
    const timer = setTimeout(() => { controller.abort(); void reader?.cancel().catch(() => {}); rejectTimeout(new CalendarRepositoryError('GCAL_DATABASE_TIMEOUT', 503)); }, Math.max(1, Math.min(8000, deadline - now())));
    try {
      if (deadline <= now()) fail('GCAL_DATABASE_TIMEOUT', 503);
      const response = await Promise.race([fetchImpl(new URL(path, base).href, { method: body === undefined ? 'GET' : 'POST', redirect: 'manual', cache: 'no-store', signal: controller.signal, headers: { apikey: apiKey, ...(token ? { Authorization: 'Bearer ' + token } : {}), Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), timeout]);
      if (response.status >= 300 && response.status < 400) { void response.body?.cancel().catch(() => {}); fail('GCAL_DATABASE_UNAVAILABLE', 503); }
      if (response.ok && !/^application\/(?:json|[a-z0-9!#$&^_.+-]+\+json)(?:\s*;|$)/i.test(response.headers.get('Content-Type') || '')) { void response.body?.cancel().catch(() => {}); fail('GCAL_DATABASE_RESPONSE', 503); }
      const maximum = 2 * 1024 * 1024, declared = response.headers.get('Content-Length');
      if (declared && (!/^\d+$/.test(declared) || +declared > maximum)) { void response.body?.cancel().catch(() => {}); fail('GCAL_DATABASE_RESPONSE', 503); }
      reader = response.body?.getReader(); const chunks = []; let length = 0;
      if (reader) try { for (;;) { const part = await Promise.race([reader.read(), timeout]); if (part.done) break; length += part.value.byteLength; if (length > maximum) { void reader.cancel().catch(() => {}); fail('GCAL_DATABASE_RESPONSE', 503); } chunks.push(part.value); } } finally { reader.releaseLock(); reader = null; }
      const bytes = new Uint8Array(length); let offset = 0; for (const part of chunks) { bytes.set(part, offset); offset += part.byteLength; }
      let value; try { value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); } catch { fail('GCAL_DATABASE_RESPONSE', 503); }
      if (!response.ok) {
        const match = typeof value?.message === 'string' && DATABASE_ERRORS.has(value.message) ? value.message : null;
        if (match) fail(match, /CONFLICT|CHANGED/.test(match) ? 409 : /AUTH|SESSION|CONTEXT|SERVER_ONLY|MEMBER|FORBIDDEN/.test(match) ? 403 : 400);
        fail(response.status === 401 ? 'GCAL_AUTH_REQUIRED' : response.status === 403 ? 'GCAL_FORBIDDEN' : 'GCAL_DATABASE_UNAVAILABLE', response.status === 401 ? 401 : response.status === 403 ? 403 : 503);
      }
      if (!object(value)) fail('GCAL_DATABASE_RESPONSE', 503);
      return value;
    } catch (error) { if (error instanceof CalendarRepositoryError) throw error; fail('GCAL_DATABASE_UNAVAILABLE', 503); }
    finally { clearTimeout(timer); }
  }
  return {
    async authenticate(token) {
      if (typeof token !== 'string' || token.length > 16384 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) fail('GCAL_AUTH_REQUIRED', 401);
      // Claims are read only AFTER Supabase has authenticated the JWT.
      const user = await request('/auth/v1/user', token, publicKey);
      const claims = jwtClaims(token);
      if (!UUID.test(user.id || '') || claims.sub !== user.id || claims.role !== 'authenticated' || !UUID.test(claims.session_id || '') || !Number.isFinite(claims.exp) || claims.exp * 1000 <= now()) fail('GCAL_AUTH_REQUIRED', 401);
      return { userId: user.id, sessionId: claims.session_id };
    },
    user(token, companyId, action, payload = {}) { return request('/rest/v1/rpc/snote_google_calendar_v1', token, publicKey, { p_expected_company_id: companyId, p_action: action, p_payload: payload }); },
    // A modern secret is an API key only. The gateway maps it to service_role;
    // forwarding it as a user JWT would fail downstream JWT verification.
    rpc(action, payload = {}) { return request('/rest/v1/rpc/snote_google_calendar_worker_v1', serviceKey.startsWith('sb_secret_') ? null : serviceKey, serviceKey, { p_action: action, p_payload: payload }); }
  };
}
