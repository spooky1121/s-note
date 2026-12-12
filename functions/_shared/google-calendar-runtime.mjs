/* Supabase Edge entry logic. No Google credentials are returned to Pages or JS. */
import { createCalendarRepository, CalendarRepositoryError } from './google-calendar-repository.mjs';
import { GOOGLE_SCOPES, createOAuthProof, buildAuthorizationURL, oauthAAD, credentialAAD, encryptJSON, decryptJSON, sha256, equalSecret, exchangeAuthorizationCode, verifyGoogleIdentity, revokeGoogleToken, refreshAccessToken, GoogleCalendarClient } from './google-calendar-google.mjs';
import { AVAILABLE_TOPICS, UNAVAILABLE_TOPICS } from './google-calendar-model.mjs';
import { runGoogleCalendarWorker } from './google-calendar-engine.mjs';

const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const PROOF = /^[A-Za-z0-9_-]{43,128}$/;
const ORIGINS = new Set(['https://s-note.kr', 'https://s-note.pages.dev']);
// Return only documented failure identifiers. Provider responses, OAuth codes,
// state/browser proofs and database details never enter the browser URL.
const CALLBACK_ERRORS = new Set([
  'GOOGLE_SETUP_REQUIRED', 'GOOGLE_OAUTH_STATE_INVALID', 'GOOGLE_OAUTH_BROWSER_REQUIRED',
  'GOOGLE_OAUTH_RESPONSE_INVALID', 'GCAL_INVALID_STATE', 'GCAL_CONTEXT_CHANGED',
  'GCAL_AUTH_REQUIRED', 'GCAL_FORBIDDEN', 'GCAL_DATABASE_UNAVAILABLE',
  'GCAL_DATABASE_TIMEOUT', 'GCAL_DATABASE_RESPONSE', 'GOOGLE_PERMISSION_REQUIRED',
  'GOOGLE_RECONNECT_REQUIRED', 'GOOGLE_IDENTITY_INVALID', 'GOOGLE_CREDENTIAL_ERROR',
  'GOOGLE_RATE_LIMIT', 'GOOGLE_UNAVAILABLE', 'GOOGLE_TIMEOUT'
]);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const noCache = { 'Cache-Control': 'no-store, private, max-age=0', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
const cookie = value => '__Secure-snote_gcal=' + value + '; Path=/api/; Max-Age=' + (value ? '600' : '0') + '; HttpOnly; Secure; SameSite=Lax';
const fail = (code, status = 400) => { throw new CalendarRepositoryError(code, status); };
function json(value, status = 200, headers = {}) { return new Response(JSON.stringify(value), { status, headers: { ...noCache, 'Content-Type': 'application/json; charset=utf-8', ...headers } }); }
function safeCode(error) { return typeof error?.code === 'string' && /^[A-Z0-9_]{1,80}$/.test(error.code) ? error.code : 'GOOGLE_CALENDAR_UNAVAILABLE'; }
function errorResponse(error) {
  const code = safeCode(error), status = Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599 ? error.status : /SETUP_REQUIRED/.test(code) ? 503 : /RECONNECT/.test(code) ? 409 : 503;
  const message = /AUTH|SESSION|FORBIDDEN|CONTEXT/.test(code) ? '로그인 상태를 다시 확인해 주세요.' : /SETUP_REQUIRED/.test(code) ? 'Google 캘린더 연결 설정을 준비하고 있습니다.' : /CONFLICT|CHANGED/.test(code) ? '변경된 내용을 다시 불러와 주세요.' : /RECONNECT/.test(code) ? 'Google 계정에 다시 연결해 주세요.' : 'Google 캘린더 요청을 완료하지 못했습니다.';
  return json({ ok: false, code, error: message }, status);
}
export function calendarConfiguration(env) {
  const get = name => typeof env?.[name] === 'string' ? env[name].trim() : '';
  const publicOrigin = get('GOOGLE_CALENDAR_PUBLIC_ORIGIN') || 'https://s-note.kr';
  const config = { clientId: get('GOOGLE_CALENDAR_CLIENT_ID'), clientSecret: get('GOOGLE_CALENDAR_CLIENT_SECRET'), encryptionKey: get('GOOGLE_CALENDAR_ENCRYPTION_KEY'), workerSecret: get('GOOGLE_CALENDAR_WORKER_SECRET'), publicOrigin, redirectUri: get('GOOGLE_CALENDAR_REDIRECT_URI') || publicOrigin + '/api/google-calendar-callback', webhookUrl: get('GOOGLE_CALENDAR_WEBHOOK_URL') || publicOrigin + '/api/google-calendar-webhook' };
  let keyValid = false; try { keyValid = atob(config.encryptionKey).length === 32; } catch { /* Empty/invalid setup remains disabled. */ }
  const urlsValid = publicOrigin === 'https://s-note.kr' && config.redirectUri === publicOrigin + '/api/google-calendar-callback' && config.webhookUrl === publicOrigin + '/api/google-calendar-webhook';
  return { ...config, configured: urlsValid && /^[A-Za-z0-9_.-]+\.apps\.googleusercontent\.com$/.test(config.clientId) && config.clientSecret.length >= 16 && config.clientSecret.length <= 4096 && keyValid && /^[A-Za-z0-9_-]{32,256}$/.test(config.workerSecret) };
}
function publicOrigin(request) {
  const value = request.headers.get('X-Snote-Public-Origin') || '';
  if (!ORIGINS.has(value)) fail('GCAL_ORIGIN_REJECTED', 403);
  return value;
}
function redirect(config, result, errorCode) {
  const location = new URL('/?google_calendar=' + result + '#page=dashboard', config.publicOrigin);
  if (result === 'unavailable') location.searchParams.set('google_calendar_error', CALLBACK_ERRORS.has(errorCode) ? errorCode : 'GOOGLE_CALENDAR_UNAVAILABLE');
  return new Response(null, { status: 303, headers: { ...noCache, 'Set-Cookie': cookie(''), Location: location.href } });
}
async function bodyJSON(request, maximum = 32768, { now = Date.now, deadline = now() + 5000 } = {}) {
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || '')) fail('GCAL_JSON_REQUIRED', 415);
  const declared = request.headers.get('Content-Length'); if (declared && (!/^\d+$/.test(declared) || +declared > maximum)) fail('GCAL_PAYLOAD_TOO_LARGE', 413);
  const reader = request.body?.getReader(), chunks = []; let count = 0, timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => { reject(new CalendarRepositoryError('GCAL_REQUEST_TIMEOUT', 408)); void reader?.cancel().catch(() => {}); }, Math.max(1, Math.min(5000, deadline - now()))); });
  if (reader) try { for (;;) { const part = await Promise.race([reader.read(), timeout]); if (part.done) break; count += part.value.byteLength; if (count > maximum) { void reader.cancel().catch(() => {}); fail('GCAL_PAYLOAD_TOO_LARGE', 413); } chunks.push(part.value); } } finally { clearTimeout(timer); reader.releaseLock(); }
  else clearTimeout(timer);
  const data = new Uint8Array(count); let at = 0; for (const part of chunks) { data.set(part, at); at += part.byteLength; }
  let value; try { value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data)); } catch { fail('GCAL_INVALID_PAYLOAD'); }
  if (!object(value)) fail('GCAL_INVALID_PAYLOAD'); return value;
}
function onlyKeys(value, keys) { if (!object(value) || Object.keys(value).some(key => !keys.includes(key))) fail('GCAL_INVALID_PAYLOAD'); }
function revision(value) { if (!Number.isSafeInteger(value) || value < 1 || value >= 2147483647) fail('GCAL_INVALID_REVISION'); return value; }
function ownerResult(raw, actor, companyId) { if (!object(raw) || raw.companyId !== companyId || (raw.ownerId || raw.userId) !== actor.userId) fail('GCAL_CONTEXT_CHANGED', 403); return raw; }
function topicsFor(raw) {
  const role = raw.actorRole || raw.role || 'accountant';
  return [...AVAILABLE_TOPICS.map(topic => ({ id: topic.id, label: topic.label, available: topic.roles.includes(role), ...(!topic.roles.includes(role) ? { reason: '이 계정은 개인 일정만 연동합니다.' } : {}) })), ...UNAVAILABLE_TOPICS];
}
function metadata(raw, actor, companyId, config) {
  ownerResult(raw, actor, companyId);
  const input = raw.connection, active = object(input) && input.status !== 'disconnected' && typeof input.googleEmail === 'string' && input.googleEmail;
  let connection = null;
  if (active) {
    if (!UUID.test(input.id || '') || !Number.isSafeInteger(input.revision) || input.revision < 1 || !['bidirectional', 'to_google', 'from_google'].includes(input.mode) || !Array.isArray(input.topics)) fail('GCAL_DATABASE_RESPONSE', 503);
    const code = typeof input.lastErrorCode === 'string' && /^[A-Z0-9_]{1,80}$/.test(input.lastErrorCode) ? input.lastErrorCode : '';
    connection = { id: input.id, email: input.googleEmail, calendarId: input.calendarId || null, calendarName: input.calendarName || 'S-NOTE 업무 일정', enabled: input.enabled === true, direction: input.mode, topics: input.topics.filter(id => AVAILABLE_TOPICS.some(topic => topic.id === id)), revision: input.revision, status: input.pendingCount > 0 && input.enabled && !code && input.status === 'connected' ? 'queued' : input.status, includeDescriptions: input.includeNotes === true, includeLocations: input.includeLocation === true, lastSyncAt: input.lastSyncAt || null, lastError: code, conflictCount: Number.isSafeInteger(raw.conflictCount) ? raw.conflictCount : Number.isSafeInteger(input.conflictCount) ? input.conflictCount : Array.isArray(raw.conflicts) ? raw.conflicts.length : 0 };
  }
  return { companyId, userId: actor.userId, configured: config.configured, connection, availableTopics: topicsFor(raw) };
}
function safeConflicts(raw, actor, companyId) {
  ownerResult(raw, actor, companyId); const input = raw.items || raw.conflicts;
  if (!Array.isArray(input) || input.length > 100) fail('GCAL_DATABASE_RESPONSE', 503);
  return { companyId, userId: actor.userId, items: input.map(item => {
    const id = item.mappingId || item.id; if (!UUID.test(id || '') || !Number.isSafeInteger(item.version) || item.version < 1) fail('GCAL_DATABASE_RESPONSE', 503);
    return { mappingId: id, version: item.version, title: typeof item.title === 'string' ? Array.from(item.title).slice(0, 200).join('') : '일정', localUpdatedAt: item.localUpdatedAt || null, googleUpdatedAt: item.googleUpdatedAt || null };
  }) };
}
async function callback(request, { repo, config, fetchImpl, now, deadline, kick }) {
  let consumed;
  try {
    if (publicOrigin(request) !== config.publicOrigin || !config.configured) return redirect(config, 'unavailable', 'GOOGLE_SETUP_REQUIRED');
    const value = await bodyJSON(request, 8192, { now, deadline }); onlyKeys(value, ['code', 'state', 'error']);
    if (!PROOF.test(value.state || '')) fail('GOOGLE_OAUTH_STATE_INVALID');
    const bindings = (request.headers.get('Cookie') || '').split(';').map(s => s.trim()).filter(s => s.startsWith('__Secure-snote_gcal='));
    const browser = bindings.length === 1 ? bindings[0].slice('__Secure-snote_gcal='.length) : '';
    if (!PROOF.test(browser)) fail('GOOGLE_OAUTH_BROWSER_REQUIRED');
    const stateHash = await sha256(value.state);
    consumed = await repo.rpc('oauth_consume', { stateHash, browserHash: await sha256(browser) });
    if (!UUID.test(consumed.companyId || '') || !UUID.test(consumed.ownerId || '') || !UUID.test(consumed.connectionId || '') || !UUID.test(consumed.completionToken || '') || consumed.redirectUri !== config.redirectUri || consumed.stateHash !== stateHash) fail('GOOGLE_OAUTH_STATE_INVALID');
    if (value.error !== undefined) { if (typeof value.error !== 'string' || value.error.length > 100) fail('GOOGLE_OAUTH_RESPONSE_INVALID'); await repo.rpc('oauth_fail', { stateHash, completionToken: consumed.completionToken, errorCode: 'GOOGLE_OAUTH_CANCELLED' }); return redirect(config, 'cancelled'); }
    if (typeof value.code !== 'string' || !value.code || value.code.length > 4096 || /[\u0000-\u001f]/.test(value.code)) fail('GOOGLE_OAUTH_RESPONSE_INVALID');
    const proof = await decryptJSON(consumed.pkceCipher, config.encryptionKey, oauthAAD(consumed, stateHash));
    const response = await exchangeAuthorizationCode({ clientId: config.clientId, clientSecret: config.clientSecret, redirectUri: config.redirectUri, verifier: proof.verifier, code: value.code, fetchImpl, now, deadline });
    const identity = await verifyGoogleIdentity(response.idToken, { clientId: config.clientId, nonceHash: consumed.nonceHash, fetchImpl, now, deadline });
    const target = await repo.rpc('oauth_target', { stateHash, completionToken: consumed.completionToken, googleSub: identity.sub });
    if (!Number.isSafeInteger(target.generation) || target.generation < 1 || !UUID.test(target.calendarKey || '')) fail('GOOGLE_OAUTH_STATE_INVALID');
    let refreshToken = response.refreshToken;
    const prior = consumed.connection;
    if (!refreshToken && prior?.googleSub === identity.sub && prior.tokensCipher) { const old = await decryptJSON(prior.tokensCipher, config.encryptionKey, credentialAAD(prior)); refreshToken = old.refreshToken; }
    if (typeof refreshToken !== 'string' || !refreshToken) fail('GOOGLE_RECONNECT_REQUIRED', 409);
    const bound = { id: consumed.connectionId, companyId: consumed.companyId, ownerId: consumed.ownerId, generation: target.generation };
    await repo.rpc('connect', { stateHash, completionToken: consumed.completionToken, googleSub: identity.sub, googleEmail: identity.email, tokensCipher: await encryptJSON({ accessToken: response.accessToken, refreshToken }, config.encryptionKey, credentialAAD(bound)), accessExpiresAt: new Date(now() + response.expiresIn * 1000).toISOString(), scopes: response.scope });
    kick(); return redirect(config, 'connected');
  } catch (error) {
    if (consumed?.stateHash && consumed.completionToken) { try { await repo.rpc('oauth_fail', { stateHash: consumed.stateHash, completionToken: consumed.completionToken, errorCode: safeCode(error) }); } catch { /* A stale attempt cannot overwrite a later connection. */ } }
    return redirect(config, 'unavailable', safeCode(error));
  }
}
async function disconnect(repo, actor, companyId, expectedRevision, config, { fetchImpl, now, deadline }) {
  const prepared = await repo.rpc('disconnect_prepare', { companyId, ownerId: actor.userId, sessionId: actor.sessionId, expectedRevision });
  const previous = prepared.connection; let cleanupVerified = false;
  // Local disabling and lease/state fencing happen atomically BEFORE remote I/O.
  if (previous?.tokensCipher && config.configured) try {
    const tokens = await decryptJSON(previous.tokensCipher, config.encryptionKey, credentialAAD(previous));
    if (tokens.accessToken) {
      const client = new GoogleCalendarClient({ accessToken: tokens.accessToken, fetchImpl, now, deadline });
      const watches = prepared.watches || (previous.watch ? [previous.watch] : []);
      for (const watch of watches.slice(0, 8)) if (watch.channelId && watch.resourceId && deadline - now() > 1500) try { await client.stopChannel({ id: watch.channelId, resourceId: watch.resourceId }); } catch { /* Channels are already locally invalidated and expire remotely. */ }
    }
    if (tokens.refreshToken || tokens.accessToken) { await revokeGoogleToken({ token: tokens.refreshToken || tokens.accessToken, fetchImpl, now, deadline }); cleanupVerified = true; }
  } catch { /* Disconnect remains effective when Google is unavailable. */ }
  await repo.rpc('disconnect_finish', { companyId, ownerId: actor.userId, sessionId: actor.sessionId, cleanupToken: prepared.cleanupToken, revision: prepared.revision, cleanupVerified });
}
async function recoverCalendar(repo, actor, companyId, raw, calendarId, config, options) {
  if (typeof calendarId !== 'string' || !calendarId || calendarId.length > 1024 || /[\s\u0000-\u001f\u007f]/.test(calendarId)) fail('GCAL_INVALID_CALENDAR_RECOVERY');
  // The client cannot grant access to arbitrary personal calendars: this token
  // carries only calendar.app.created and the service verifies the target.
  const prepared = await repo.rpc('recover_calendar_prepare', { companyId, ownerId: actor.userId, sessionId: actor.sessionId, expectedRevision: raw.connection.revision });
  const connection = prepared.connection;
  let tokens = await decryptJSON(connection.tokensCipher, config.encryptionKey, credentialAAD(connection)), renewed = {};
  if (!Number.isFinite(Date.parse(connection.accessExpiresAt || '')) || Date.parse(connection.accessExpiresAt) <= options.now() + 60000) {
    const fresh = await refreshAccessToken({ clientId: config.clientId, clientSecret: config.clientSecret, refreshToken: tokens.refreshToken, ...options });
    tokens = { accessToken: fresh.accessToken, refreshToken: fresh.refreshToken || tokens.refreshToken };
    renewed = { expectedCredentialVersion: connection.credentialVersion, tokensCipher: await encryptJSON(tokens, config.encryptionKey, credentialAAD(connection)), accessExpiresAt: new Date(options.now() + fresh.expiresIn * 1000).toISOString() };
  }
  const target = await new GoogleCalendarClient({ accessToken: tokens.accessToken, ...options }).getCalendar(calendarId);
  if (target?.id !== calendarId || target.summary !== 'S-NOTE 업무 일정') fail('GCAL_INVALID_CALENDAR_RECOVERY');
  await repo.rpc('recover_calendar', { companyId, ownerId: actor.userId, sessionId: actor.sessionId, expectedRevision: raw.connection.revision, calendarId, ...renewed });
}
export async function handleGoogleCalendarRequest(request, env, { fetchImpl = fetch, now = Date.now, waitUntil, repository, worker = runGoogleCalendarWorker } = {}) {
  const config = calendarConfiguration(env), deadline = now() + 18000;
  let repo;
  try { repo = repository || createCalendarRepository({ url: env.SUPABASE_URL, serviceKey: env.SUPABASE_SERVICE_ROLE_KEY, publicKey: env.SUPABASE_ANON_KEY, fetchImpl, now, deadline: deadline + 1000 }); }
  catch (error) { return errorResponse(error); }
  // A deferred job has its own deadline. It is intentionally detached from page
  // rendering and is coalesced/lease-fenced again in the database.
  const kick = () => {
    if (!config.configured || typeof waitUntil !== 'function') return;
    try { waitUntil(Promise.resolve().then(() => worker({ repo: repository || createCalendarRepository({ url: env.SUPABASE_URL, serviceKey: env.SUPABASE_SERVICE_ROLE_KEY, publicKey: env.SUPABASE_ANON_KEY, fetchImpl, now, deadline: now() + 20000 }), config, fetchImpl, now, deadline: now() + 18000, batchLimit: 1 })).catch(() => {})); }
    catch { /* Durable queued work will be picked up by Cron. */ }
  };
  const path = new URL(request.url).pathname.replace(/\/$/, ''), route = path.split('/').pop();
  try {
    if (!['api', 'callback', 'webhook', 'worker'].includes(route)) fail('NOT_FOUND', 404);
    if (request.method !== 'POST') fail('METHOD_NOT_ALLOWED', 405);
    if (route === 'callback') return await callback(request, { repo, config, fetchImpl, now, deadline, kick });
    if (route === 'worker') {
      const supplied = request.headers.get('X-Snote-Calendar-Worker');
      if (!config.workerSecret || !equalSecret(supplied || '', config.workerSecret)) fail('GCAL_WORKER_FORBIDDEN', 403);
      if (!config.configured) fail('GOOGLE_SETUP_REQUIRED', 503);
      const result = await worker({ repo, config, fetchImpl, now, deadline: deadline - 1000, batchLimit: 2 });
      return json({ ok: true, ...Object.fromEntries(['claimed', 'completed', 'deferred', 'failed', 'received', 'sent'].map(key => [key, Number.isSafeInteger(result?.[key]) && result[key] >= 0 ? result[key] : 0])) });
    }
    if (route === 'webhook') {
      const channelId = request.headers.get('X-Goog-Channel-Id') || '', token = request.headers.get('X-Goog-Channel-Token') || '', resourceId = request.headers.get('X-Goog-Resource-Id') || '', messageNumber = request.headers.get('X-Goog-Message-Number') || '', resourceState = request.headers.get('X-Goog-Resource-State') || '';
      if (!config.configured || !UUID.test(channelId) || !PROOF.test(token) || !resourceId || resourceId.length > 1024 || /[\r\n\u0000]/.test(resourceId) || !/^\d{1,30}$/.test(messageNumber) || !['sync', 'exists', 'not_exists'].includes(resourceState)) fail('GCAL_CHANNEL_REJECTED', 403);
      const result = await repo.rpc('webhook', { channelId, resourceId, tokenHash: await sha256(token), messageNumber, resourceState });
      if (result.accepted && result.queued) kick();
      return new Response(null, { status: 204, headers: noCache });
    }
    const origin = publicOrigin(request);
    if (request.headers.get('Origin') !== origin) fail('GCAL_ORIGIN_REJECTED', 403);
    const token = /^Bearer ([A-Za-z0-9_.-]+)$/i.exec(request.headers.get('Authorization') || '')?.[1];
    if (!token) fail('GCAL_AUTH_REQUIRED', 401);
    const value = await bodyJSON(request, 32768, { now, deadline }); onlyKeys(value, ['companyId', 'action', 'payload']);
    if (!UUID.test(value.companyId || '') || !object(value.payload || {})) fail('GCAL_INVALID_PAYLOAD');
    const { companyId, action } = value, payload = value.payload || {}, actor = await repo.authenticate(token);
    const raw = ownerResult(await repo.user(token, companyId, 'status'), actor, companyId);
    if (action === 'status') { onlyKeys(payload, []); return json(metadata(raw, actor, companyId, config)); }
    if (action === 'conflicts') { onlyKeys(payload, []); return json(safeConflicts(await repo.user(token, companyId, 'conflicts'), actor, companyId)); }
    if (action === 'connect') {
      onlyKeys(payload, ['replace']); if (payload.replace !== undefined && typeof payload.replace !== 'boolean') fail('GCAL_INVALID_PAYLOAD');
      if (!config.configured) fail('GOOGLE_SETUP_REQUIRED', 503);
      if (origin !== config.publicOrigin) fail('GCAL_CANONICAL_DOMAIN_REQUIRED', 409);
      const proof = await createOAuthProof();
      await repo.rpc('oauth_begin', { companyId, ownerId: actor.userId, sessionId: actor.sessionId, stateHash: proof.stateHash, browserHash: proof.browserHash, nonceHash: proof.nonceHash, pkceCipher: await encryptJSON({ verifier: proof.verifier }, config.encryptionKey, oauthAAD({ companyId, ownerId: actor.userId }, proof.stateHash)), redirectUri: config.redirectUri });
      return json({ authorizationUrl: buildAuthorizationURL(config, proof) }, 200, { 'Set-Cookie': cookie(proof.browser) });
    }
    if (action === 'configure') {
      onlyKeys(payload, ['enabled', 'direction', 'topics', 'includeDescriptions', 'includeLocations', 'expectedRevision']);
      const allowed = topicsFor(raw).filter(t => t.available).map(t => t.id);
      if (typeof payload.enabled !== 'boolean' || !['bidirectional', 'to_google', 'from_google'].includes(payload.direction) || !Array.isArray(payload.topics) || payload.topics.length > allowed.length || new Set(payload.topics).size !== payload.topics.length || payload.topics.some(id => !allowed.includes(id)) || typeof payload.includeDescriptions !== 'boolean' || typeof payload.includeLocations !== 'boolean') fail('GCAL_INVALID_PREFERENCES');
      const result = await repo.user(token, companyId, 'preferences', { expectedRevision: revision(payload.expectedRevision), enabled: payload.enabled, mode: payload.direction, topics: payload.topics, includeNotes: payload.includeDescriptions, includeLocation: payload.includeLocations });
      if (payload.enabled) kick(); return json(metadata(result, actor, companyId, config));
    }
    if (action === 'disconnect') { onlyKeys(payload, ['expectedRevision']); await disconnect(repo, actor, companyId, revision(payload.expectedRevision), config, { fetchImpl, now, deadline }); return json(metadata(await repo.user(token, companyId, 'status'), actor, companyId, config)); }
    if (!config.configured) fail('GOOGLE_SETUP_REQUIRED', 503);
    if (action === 'sync') {
      onlyKeys(payload, ['month']); if (payload.month !== undefined && !/^(?:19|20|21)\d{2}-(?:0[1-9]|1[0-2])$/.test(payload.month)) fail('GCAL_INVALID_MONTH');
      await repo.user(token, companyId, 'enqueue', payload); kick();
    } else if (action === 'resolveConflict') {
      onlyKeys(payload, ['mappingId', 'expectedVersion', 'resolution']); if (!UUID.test(payload.mappingId || '') || !['local', 'google'].includes(payload.resolution)) fail('GCAL_INVALID_CONFLICT'); revision(payload.expectedVersion);
      await repo.user(token, companyId, 'resolve_conflict', payload); kick();
    } else if (action === 'recoverCalendar') {
      onlyKeys(payload, ['calendarId', 'expectedRevision']); if (!raw.connection) fail('GCAL_NOT_CONNECTED');
      if (payload.expectedRevision !== undefined && revision(payload.expectedRevision) !== raw.connection.revision) fail('GCAL_CONFLICT', 409);
      await recoverCalendar(repo, actor, companyId, raw, payload.calendarId, config, { fetchImpl, now, deadline }); kick();
    } else fail('GCAL_UNKNOWN_ACTION');
    return json(metadata(await repo.user(token, companyId, 'status'), actor, companyId, config));
  } catch (error) { return errorResponse(error); }
}
