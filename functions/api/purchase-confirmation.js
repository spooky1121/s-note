/** Separate purchase attestation: phone possession, immutable terms and a drawn
 * signature. No resident ID, address, vehicle status or accounting write. */
import { sameOriginRequest } from '../_shared/api-security.js';
import { inspectConfiguration, configuration, invitationOrigin, publicOriginMatches, sameOrigin, json, errorResponse,
  fail, object, whitelist, phone, token, uuid, signature, boundedJson,
  randomToken, sha, hmac, randomCode, rpc, fetchJson, auth, sendMessage } from './customer-intake.js';

const FLOW = 'purchase-v1';
const MAX_WON = 1000000000000;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const STATUSES = new Set(['pending', 'completed', 'revoked', 'expired']);
const DELIVERIES = new Set(['pending', 'sent', 'failed', 'unknown']);
const ACTIONS = Object.freeze({
  create: ['requestId', 'customerName', 'plate', 'amountWon', 'phone'],
  list: ['status', 'cursor'], read: ['id'], revoke: ['id'],
  info: ['token'], 'send-code': ['token', 'phone'], verify: ['token', 'challengeId', 'code'],
  submit: ['token', 'session', 'submissionId', 'vehicleConfirmed', 'amountConfirmed', 'consent', 'signature']
});
function origin(request, config) {
  if (!sameOriginRequest(request)) fail('ORIGIN_NOT_ALLOWED');
  sameOrigin(request, config);
}
function failure(error) {
  if (error?.code === 'REQUEST_REUSED') return json({ code: 'REQUEST_REUSED', error: '이미 사용한 요청번호의 내용이 달라졌습니다. 새 요청으로 다시 확인해 주세요.' }, 409);
  return errorResponse(error);
}
// Only the new creation operation adds an idempotency-conflict code. Keep the
// existing sales RPC helper and its error behavior unchanged.
async function createRequest(config, args, jwt) {
  let result;
  try { result = await fetchJson(`${config.supabase}/rest/v1/rpc/snote_purchase_create`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', apikey: config.publishable, Authorization: `Bearer ${jwt}` }, body: JSON.stringify(args)
  }, 15000); } catch { fail('UPSTREAM_ERROR'); }
  const { response, data } = result;
  if (!response.ok) {
    if (['PGRST202', 'PGRST204', '42P01', '42703', '42883'].includes(data?.code)) fail('DB_SETUP_REQUIRED');
    if (response.status === 401) fail('UNAUTHORIZED');
    if (response.status === 403) fail('FORBIDDEN');
    fail('UPSTREAM_ERROR');
  }
  if (data?.ok === false) {
    if (data.code === 'REQUEST_REUSED') fail('REQUEST_REUSED');
    fail(['FORBIDDEN', 'RATE_LIMITED', 'VALIDATION_ERROR'].includes(data.code) ? data.code : 'UPSTREAM_ERROR', data.retryAfter);
  }
  return requireOk(data);
}
function plain(value, maximum, required = true) {
  if (typeof value !== 'string' || /[\u0000-\u001f\u007f]/.test(value)) fail('VALIDATION_ERROR');
  const normalized = value.normalize('NFC').trim();
  if ((required && !normalized) || normalized.length > maximum) fail('VALIDATION_ERROR');
  return normalized;
}
function plate(value) {
  const raw = plain(value, 60), result = raw.normalize('NFKC').toUpperCase().replace(/[\s-]/g, '');
  if (!/^[A-Z0-9가-힣]{4,20}$/.test(result) || !/[0-9]/.test(result)) fail('VALIDATION_ERROR');
  return result;
}
function amount(value) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > MAX_WON) fail('VALIDATION_ERROR');
  return value;
}
function snapshot(value, upstream = false) {
  try {
    whitelist(value, ['customerName', 'plate', 'amountWon', 'phone']);
    return { customerName: plain(value.customerName, 60), plate: plate(value.plate), amountWon: amount(value.amountWon), phone: phone(value.phone) };
  } catch (error) { if (upstream) fail('UPSTREAM_ERROR'); throw error; }
}
function date(value, nullable = false) {
  if (nullable && value == null) return null;
  if (typeof value !== 'string' || value.length > 64 || !Number.isFinite(Date.parse(value))) fail('UPSTREAM_ERROR');
  return value;
}
function id(value) { if (typeof value !== 'string' || !UUID.test(value)) fail('UPSTREAM_ERROR'); return value; }
function label(value) { if (typeof value !== 'string' || value.length > 200 || /[\u0000-\u001f\u007f]/.test(value)) fail('UPSTREAM_ERROR'); return value; }
function status(value) { if (!STATUSES.has(value)) fail('UPSTREAM_ERROR'); return value; }
function deliveryStatus(value) { if (!DELIVERIES.has(value)) fail('UPSTREAM_ERROR'); return value; }
function requestInfo(value) {
  if (!object(value)) fail('UPSTREAM_ERROR');
  return { id: id(value.id), status: status(value.status), deliveryStatus: deliveryStatus(value.deliveryStatus),
    expiresAt: date(value.expiresAt), companyName: label(value.companyName), ownerName: label(value.ownerName) };
}
function record(value, detail = false) {
  if (!object(value)) fail('UPSTREAM_ERROR');
  const fields = snapshot(Object.fromEntries(['customerName', 'plate', 'amountWon', 'phone'].map(key => [key, value[key]])), true);
  const safe = { id: id(value.id), requestId: id(value.requestId), ...fields,
    status: status(value.status), deliveryStatus: deliveryStatus(value.deliveryStatus),
    companyName: label(value.companyName), ownerName: label(value.ownerName), createdAt: date(value.createdAt),
    expiresAt: date(value.expiresAt), submittedAt: date(value.submittedAt, true), revokedAt: date(value.revokedAt, true),
    consentVersion: value.consentVersion == null ? null : value.consentVersion === FLOW ? FLOW : fail('UPSTREAM_ERROR') };
  if (safe.status === 'completed' && (!safe.submittedAt || safe.consentVersion !== FLOW)) fail('UPSTREAM_ERROR');
  if (detail) {
    try { safe.signature = signature(value.signature); } catch { fail('UPSTREAM_ERROR'); }
    const proof = value.proof;
    if (!object(proof) || proof.version !== 1 || proof.purpose !== 'purchase_confirmation' || proof.consentVersion !== FLOW ||
      typeof proof.snapshotHash !== 'string' || !/^[a-f0-9]{64}$/.test(proof.snapshotHash)) fail('UPSTREAM_ERROR');
    safe.proof = { version: 1, purpose: 'purchase_confirmation', consentVersion: FLOW, snapshotHash: proof.snapshotHash,
      verifiedAt: date(proof.verifiedAt), signedAt: date(proof.signedAt), submissionId: id(proof.submissionId) };
  }
  return safe;
}
function info(value) {
  if (!object(value) || value.ok !== true) fail('UPSTREAM_ERROR');
  const masked = label(value.phoneMasked);
  if (!masked.includes('*') || /\d{7}/.test(masked.replace(/[- ]/g, ''))) fail('UPSTREAM_ERROR');
  const safe = { ok: true, status: status(value.status), companyName: label(value.companyName), ownerName: label(value.ownerName),
    phoneMasked: masked, expiresAt: date(value.expiresAt) };
  if (value.submittedAt != null) safe.submittedAt = date(value.submittedAt);
  return safe;
}
function requireOk(value) { if (!object(value) || value.ok !== true) fail('UPSTREAM_ERROR'); return value; }
async function markDelivery(config, requestId, kind, challengeId, next) {
  requireOk(await rpc(config, 'snote_purchase_delivery', { p_id: requestId, p_kind: kind, p_challenge_id: challengeId, p_status: next }));
}
async function perform(request, config, body) {
  if (!object(body) || typeof body.action !== 'string' || !Object.hasOwn(ACTIONS, body.action)) fail('INVALID_REQUEST');
  if (body.flowVersion !== undefined && body.flowVersion !== FLOW) fail('INVALID_REQUEST');
  const action = body.action;
  whitelist(body, ['action', 'flowVersion', ...ACTIONS[action]]);
  const jwt = ['create', 'list', 'read', 'revoke'].includes(action) ? auth(request) : undefined;
  if (action === 'create') {
    const requestId = uuid(body.requestId), immutable = snapshot(Object.fromEntries(['customerName', 'plate', 'amountWon', 'phone'].map(key => [key, body[key]])));
    const rawToken = randomToken();
    const data = await createRequest(config, { p_request_id: requestId, p_token_hash: await sha(rawToken), p_snapshot: immutable }, jwt);
    if (typeof data.created !== 'boolean') fail('UPSTREAM_ERROR');
    const details = requestInfo(data);
    // Idempotent creation never reissues the raw token or resends an invitation.
    if (!data.created) return { ok: true, created: false, request: details };
    const link = `${invitationOrigin(request, config)}/purchase-confirmation.html#${rawToken}`;
    const outcome = await sendMessage(config, immutable.phone,
      `[S-NOTE] 차량 매입 확인 안내\n${details.companyName}\n휴대전화 확인 후 매입 내용을 확인하고 서명해 주세요.\n${link}\n24시간 이내 사용 가능합니다.`, true);
    let sent = outcome.status;
    try { await markDelivery(config, details.id, 'invitation', null, sent); } catch { sent = 'unknown'; }
    return { ok: true, created: true, request: { ...details, deliveryStatus: sent }, link,
      ...(sent === 'failed' ? { deliveryFailure: outcome.failure } : {}),
      ...(sent === 'sent' ? {} : { warning: sent === 'failed' ? '안내 문자가 접수되지 않았습니다. 링크를 직접 전달하거나 발송 상태를 확인해 주세요.' : '문자 접수 여부를 확인하지 못했습니다. 자동 재전송하지 않습니다. 발송 상태를 먼저 확인해 주세요.' }) };
  }
  if (action === 'list') {
    const requested = body.status === undefined ? 'completed' : body.status;
    if (!['all', 'completed', 'pending'].includes(requested)) fail('VALIDATION_ERROR');
    const cursor = body.cursor == null ? null : uuid(body.cursor);
    const data = requireOk(await rpc(config, 'snote_purchase_list', { p_status: requested, p_cursor: cursor }, jwt));
    if (!Array.isArray(data.records) || data.records.length > 50) fail('UPSTREAM_ERROR');
    return { ok: true, records: data.records.map(value => record(value)), nextCursor: data.nextCursor == null ? null : id(data.nextCursor) };
  }
  if (action === 'read') {
    const requested = uuid(body.id), data = requireOk(await rpc(config, 'snote_purchase_read', { p_id: requested }, jwt));
    const safe = record(data.record, true); if (safe.id !== requested) fail('UPSTREAM_ERROR');
    return { ok: true, record: safe };
  }
  if (action === 'revoke') { requireOk(await rpc(config, 'snote_purchase_revoke', { p_id: uuid(body.id) }, jwt)); return { ok: true }; }
  const tokenHash = await sha(token(body.token));
  if (action === 'info') return info(await rpc(config, 'snote_purchase_info', { p_token_hash: tokenHash }));
  if (action === 'send-code') {
    const recipient = phone(body.phone), challengeId = crypto.randomUUID(), code = randomCode();
    const data = requireOk(await rpc(config, 'snote_purchase_challenge', { p_token_hash: tokenHash, p_phone: recipient,
      p_challenge_id: challengeId, p_otp_hash: await hmac(config.otpSecret, `${FLOW}:${challengeId}:${code}`) }));
    if (data.challengeId !== challengeId || data.phone !== recipient) fail('UPSTREAM_ERROR');
    const requestId = id(data.id), expiresAt = date(data.expiresAt);
    let sent = (await sendMessage(config, recipient, `[S-NOTE] 매입 확인 인증번호: ${code} (5분 내 입력)`, false)).status;
    try { await markDelivery(config, requestId, 'otp', challengeId, sent); } catch {
      sent = 'unknown';
      try { await markDelivery(config, requestId, 'otp', challengeId, 'unknown'); } catch { /* Failed acknowledgement cannot issue a session. */ }
    }
    if (sent !== 'sent') fail(sent === 'failed' ? 'SMS_SEND_FAILED' : 'SMS_SEND_UNKNOWN', 60);
    return { ok: true, challengeId, expiresAt, retryAfter: 60 };
  }
  if (action === 'verify') {
    const challengeId = uuid(body.challengeId);
    if (typeof body.code !== 'string' || !/^\d{6}$/.test(body.code)) fail('VALIDATION_ERROR');
    const session = randomToken();
    const data = requireOk(await rpc(config, 'snote_purchase_verify', { p_token_hash: tokenHash, p_challenge_id: challengeId,
      p_otp_hash: await hmac(config.otpSecret, `${FLOW}:${challengeId}:${body.code}`), p_session_hash: await sha(session) }));
    return { ok: true, session, sessionExpiresAt: date(data.sessionExpiresAt), snapshot: snapshot(data.snapshot, true) };
  }
  if (action === 'submit') {
    if (body.vehicleConfirmed !== true || body.amountConfirmed !== true || body.consent !== true) fail('VALIDATION_ERROR');
    if (typeof body.session !== 'string' || !/^[a-f0-9]{64}$/.test(body.session)) fail('SESSION_EXPIRED');
    const session = body.session, submissionId = uuid(body.submissionId), drawing = signature(body.signature);
    const sessionHash = await sha(session);
    // Revalidate the live OTP session before committing the immutable snapshot.
    let context = null;
    try {
      context = requireOk(await rpc(config, 'snote_purchase_context', { p_token_hash: tokenHash, p_session_hash: sessionHash }));
      id(context.id); snapshot(context.snapshot, true);
    } catch (error) {
      // A completed row intentionally has no editable context. Let the atomic
      // submit RPC validate an exact retry against its stored evidence/session.
      if (error?.code !== 'ALREADY_SUBMITTED') throw error;
    }
    const data = requireOk(await rpc(config, 'snote_purchase_submit', { p_token_hash: tokenHash, p_session_hash: sessionHash,
      p_submission_id: submissionId, p_signature: drawing, p_consent_version: FLOW }));
    const requestId = id(data.id), recordId = id(data.recordId);
    if ((context && requestId !== context.id) || typeof data.alreadySubmitted !== 'boolean' || (!context && data.alreadySubmitted !== true)) fail('UPSTREAM_ERROR');
    return { ok: true, id: requestId, recordId, submittedAt: date(data.submittedAt), alreadySubmitted: data.alreadySubmitted };
  }
  fail('INVALID_REQUEST');
}
export async function onRequestGet({ request, env }) {
  try {
    const { config, issues } = inspectConfiguration(env); origin(request, config);
    return json({ service: 'snote-purchase-confirmation', configured: !!config, configurationIssues: issues,
      originMatches: config ? publicOriginMatches(config, new URL(request.url).origin) : null, flowVersion: FLOW });
  } catch (error) { return failure(error); }
}
export async function onRequestPost({ request, env }) {
  try {
    origin(request); const config = configuration(env); if (!config) fail('SERVICE_UNAVAILABLE'); origin(request, config);
    if (!publicOriginMatches(config, new URL(request.url).origin)) fail('ORIGIN_NOT_ALLOWED');
    const { body } = await boundedJson(request); return json(await perform(request, config, body));
  } catch (error) { return failure(error); }
}
export function onRequest(context) {
  if (context.request.method === 'GET') return onRequestGet(context);
  if (context.request.method === 'POST') return onRequestPost(context);
  try { fail('METHOD_NOT_ALLOWED'); } catch (error) { return failure(error); }
}
