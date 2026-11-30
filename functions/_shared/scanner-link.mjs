// Confirmed scanner saves may fill an empty vehicle document slot. Never log
// the plate, filenames, storage paths, provider bodies, or image bytes.
import { readBoundedBytes } from './api-security.js';

const MAX_FILE = 5 * 1024 * 1024;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const GROUPS = Object.freeze({ registration: 'registration', 'performance-1': 'inspection1', 'performance-2': 'inspection2' });
const EXTENSIONS = Object.freeze({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' });
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value);
const fail = code => { throw Object.assign(Error(code), { code }); };
const digest = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(value => value.toString(16).padStart(2, '0')).join('');

function configuration(env) {
  let url; try { url = new URL(env.SUPABASE_URL); } catch { fail('SETUP_REQUIRED'); }
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (url.protocol !== 'https:' || !/^[a-z0-9-]+\.supabase\.co$/.test(url.hostname) || url.pathname !== '/' || url.search || url.hash || url.username || url.password || url.port || typeof key !== 'string' || !key || key.length > 8192 || /[\r\n]/.test(key)) fail('SETUP_REQUIRED');
  return { url: url.origin, key };
}
function upstreamError(status, data) {
  if ([401, 403].includes(status) || data?.code === '42501') fail('FORBIDDEN');
  if (['PGRST202', '42P01', '42883', '55000'].includes(data?.code)) fail('SETUP_REQUIRED');
  if (data?.code === '54000') fail('BUSY');
  if (['23505', '40001'].includes(data?.code)) fail('CONFLICT');
  fail('NETWORK');
}
async function request(config, path, { method = 'POST', body, mimeType, binary = false, allowMissing = false } = {}) {
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 18000);
  try {
    const response = await fetch(config.url + path, {
      method, redirect: 'manual', cache: 'no-store', signal: controller.signal,
      headers: { apikey: config.key, Authorization: 'Bearer ' + config.key,
        ...(body === undefined ? {} : { 'Content-Type': mimeType || 'application/json' }),
        ...(mimeType && method === 'POST' ? { 'x-upsert': 'false' } : {}) },
      ...(body === undefined ? {} : { body: mimeType ? body : JSON.stringify(body) })
    });
    if (response.status >= 300 && response.status < 400) { void response.body?.cancel().catch(() => {}); fail('NETWORK'); }
    const bytes = await readBoundedBytes(response, binary && response.ok ? MAX_FILE : 65536, { timeoutMs: 18000 });
    if (binary && response.ok) return { status: response.status, bytes, mimeType: (response.headers.get('Content-Type') || '').split(';')[0].toLowerCase() };
    let data; try { data = bytes.length ? JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) : null; } catch { fail('NETWORK'); }
    if (!response.ok && !(allowMissing && [400, 404, 409].includes(response.status))) upstreamError(response.status, data);
    return { status: response.status, data };
  } catch (error) { if (['FORBIDDEN', 'SETUP_REQUIRED', 'BUSY', 'CONFLICT'].includes(error?.code)) throw error; fail('NETWORK'); }
  finally { clearTimeout(timer); }
}
async function action(config, scope, name, payload) {
  const { data } = await request(config, '/rest/v1/rpc/snote_scanner_link_v1', { body: { p_actor: scope.actorId, p_session: scope.sessionId, p_company: scope.companyId, p_action: name, p_payload: payload } });
  if (!plain(data) || data.ok !== true || data.companyId !== scope.companyId) fail('NETWORK');
  return data;
}
function statusResult(value, group) {
  if (value.status === 'linked') return Object.freeze({ status: 'linked', group });
  if (value.status === 'abandoned' && value.reason === 'expired') return Object.freeze({ status: 'error', group });
  if (value.status !== 'skipped') fail('NETWORK');
  const status = ({ 'existing-document': 'existing', 'not-found': 'unmatched', ambiguous: 'ambiguous', 'invalid-target': 'unmatched', 'vehicle-changed': 'unmatched', expired: 'error' })[value.reason];
  if (!status) fail('NETWORK');
  return Object.freeze({ status, group });
}
function validatedPlan(value, scope, source, group) {
  const plan = value.plan;
  if (value.status !== 'prepared' || !plain(plan) || !UUID.test(plan.mediaId || '') || !UUID.test(plan.ownerId || '') || plan.uploaderId !== scope.actorId || typeof plan.carId !== 'string' || !plan.carId || plan.carId.length > 200 || /[\u0000-\u001f\u007f]/.test(plan.carId) || plan.group !== group || plan.bucket !== 'zc-vehicle-private' || plan.mimeType !== source.mimeType || plan.size !== source.size || plan.sha256 !== source.sha256) fail('NETWORK');
  const path = scope.companyId + '/' + scope.actorId + '/' + encodeURIComponent(plan.carId) + '/' + plan.mediaId + '.' + EXTENSIONS[source.mimeType];
  if (plan.path !== path) fail('NETWORK');
  return { ...plan, objectURL: '/storage/v1/object/zc-vehicle-private/' + path.split('/').map(encodeURIComponent).join('/') };
}

export async function linkScannerDraft(env, scope, value) {
  const group = GROUPS[value.analysis.documentType];
  if (!group) return Object.freeze({ status: 'not-applicable' });
  if (value.analysis.needsReview || value.analysis.orientation === 'unknown' || value.analysis.plateStatus !== 'ready' || !value.analysis.plate || value.analysis.plateNeedsReview) return Object.freeze({ status: 'review', group });
  const config = configuration(env), source = { ...value.source, size: value.bytes.length };
  await scope.check();
  const prepared = await action(config, scope, 'prepare', { draftId: value.requestId, ...source, documentType: value.analysis.documentType, plate: value.analysis.plate, filename: value.filename });
  if (prepared.draftId !== value.requestId) fail('NETWORK');
  if (prepared.status !== 'prepared') { await scope.check(); return statusResult(prepared, group); }
  const plan = validatedPlan(prepared, scope, source, group);
  await scope.check();
  let needsVerification = false;
  try {
    const written = await request(config, plan.objectURL, { body: value.bytes, mimeType: source.mimeType, allowMissing: true });
    if (written.status < 200 || written.status >= 300) needsVerification = true;
  } catch (error) { if (error?.code !== 'NETWORK') throw error; needsVerification = true; }
  if (needsVerification) {
    const stored = await request(config, plan.objectURL, { method: 'GET', binary: true });
    if (stored.mimeType !== source.mimeType || stored.bytes?.length !== source.size || await digest(stored.bytes) !== source.sha256) fail('CONFLICT');
  }
  await scope.check();
  let finished;
  try { finished = await action(config, scope, 'finish', { draftId: value.requestId, sha256: source.sha256 }); }
  catch (error) { if (error?.code !== 'NETWORK') throw error; finished = await action(config, scope, 'status', { draftId: value.requestId, sha256: source.sha256 }); }
  if (finished.draftId !== value.requestId) fail('NETWORK');
  await scope.check();
  return statusResult(finished, group);
}

export async function cleanupScannerLinks(env, scope) {
  try {
    await scope.check();
    const config = configuration(env), claimed = await action(config, scope, 'cleanup_claim', {});
    if (!Array.isArray(claimed.files) || claimed.files.length > 5) return;
    for (const file of claimed.files) {
      if (!plain(file) || !UUID.test(file.draftId || '') || !UUID.test(file.token || '') || typeof file.path !== 'string' || !new RegExp('^' + scope.companyId + '/[a-f0-9-]{36}/[^/]+/[a-f0-9-]{36}\\.(jpg|png|webp)$').test(file.path)) continue;
      let success = false;
      try {
        await scope.check();
        const removed = await request(config, '/storage/v1/object/zc-vehicle-private', { method: 'DELETE', body: { prefixes: [file.path] }, allowMissing: true });
        success = removed.status === 200 || removed.status === 404;
      } catch { /* An unconfirmed deletion remains eligible after its lease. */ }
      try { await action(config, scope, 'cleanup_finish', { draftId: file.draftId, token: file.token, success }); } catch { /* Retry with a later scoped cleanup. */ }
    }
  } catch { /* Cleanup cannot change an acknowledged save into a failure. */ }
}

// Shared only by server-side scanner transfer routes. No credentials or
// private object plans are exposed in their public response envelopes.
export { configuration as scannerLinkConfiguration, request as scannerLinkRequest, validatedPlan as validateScannerLinkPlan };
