// A dealer may import verified scans for one canonical vehicle they own.
// This does not grant access to the office scanner inbox or its image reader.
import { readBoundedBytes } from './api-security.js';
import { inspectOfficeImage } from './office-image.js';
import { isRegistrationPlate, registrationFilename } from './scanner-registration.mjs';
import { scannerLinkConfiguration, scannerLinkRequest, validateScannerLinkPlan } from './scanner-link.mjs';

const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const GROUPS = Object.freeze({ registration: 'registration', 'performance-1': 'inspection1', 'performance-2': 'inspection2' });
const PREFIXES = Object.freeze({ registration: '자동차등록증', 'performance-1': '성능기록부 1장', 'performance-2': '성능기록부 2장' });
const EXTENSIONS = Object.freeze({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' });
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value);
const exact = (value, keys) => plain(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const fail = code => { throw Object.assign(Error(code), { code }); };
const digest = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(value => value.toString(16).padStart(2, '0')).join('');
const timestamp = value => typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(value) && Number.isFinite(Date.parse(value));
const sameSource = (left, right) => ['id', 'revision', 'path', 'sha256', 'mimeType', 'size', 'width', 'height', 'createdAt'].every(key => left[key] === right[key]);

export function dealerScannerFilename(createdAt, plate, documentType, mimeType) {
  const dated = registrationFilename(createdAt, plate), prefix = PREFIXES[documentType], extension = EXTENSIONS[mimeType];
  if (!dated || !prefix || !extension) return null;
  const day = dated.slice(3, 11);
  return prefix + plate + '(스캔' + day.slice(0, 4) + '-' + day.slice(4, 6) + '-' + day.slice(6, 8) + ').' + extension;
}

function upstreamError(status, value) {
  if (status === 401) fail('UNAUTHORIZED');
  if (status === 403 || value?.code === '42501') fail('FORBIDDEN');
  if (status === 409 || ['40001', '23505'].includes(value?.code)) fail('CONFLICT');
  if (value?.code === '54000') fail('BUSY');
  if (value?.code === '22023') fail('INVALID_REQUEST');
  if (['PGRST202', '42P01', '42883', '55000'].includes(value?.code)) fail('SETUP_REQUIRED');
  fail('NETWORK');
}

async function dealerContext(config, publishable, jwt, companyId) {
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 18000);
  try {
    const response = await fetch(config.url + '/rest/v1/rpc/snote_scanner_vehicle_context', {
      method: 'POST', redirect: 'manual', cache: 'no-store', signal: controller.signal,
      headers: { apikey: publishable, Authorization: 'Bearer ' + jwt, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_company: companyId })
    });
    if (response.status >= 300 && response.status < 400) { void response.body?.cancel().catch(() => {}); fail('NETWORK'); }
    let value;
    try { value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await readBoundedBytes(response, 65536, { timeoutMs: 18000 }))); }
    catch { fail('NETWORK'); }
    if (!response.ok) upstreamError(response.status, value);
    if (!exact(value, ['ok', 'companyId', 'actorId', 'sessionId']) || value.ok !== true || value.companyId !== companyId || !UUID.test(value.actorId || '') || !UUID.test(value.sessionId || '')) fail('NETWORK');
    return value;
  } catch (error) {
    if (['UNAUTHORIZED', 'FORBIDDEN', 'CONFLICT', 'BUSY', 'INVALID_REQUEST', 'SETUP_REQUIRED'].includes(error?.code)) throw error;
    fail('NETWORK');
  } finally { clearTimeout(timer); }
}

export async function openDealerScannerScope(env, jwt, companyId) {
  const config = scannerLinkConfiguration(env), publishable = env.SUPABASE_PUBLISHABLE_KEY;
  if (typeof publishable !== 'string' || !publishable || publishable === config.key || publishable.length > 8192 || /[\r\n]/.test(publishable)) fail('SETUP_REQUIRED');
  const initial = await dealerContext(config, publishable, jwt, companyId);
  return Object.freeze({ companyId, actorId: initial.actorId, sessionId: initial.sessionId,
    async check() {
      const current = await dealerContext(config, publishable, jwt, companyId);
      if (current.actorId !== initial.actorId || current.sessionId !== initial.sessionId) fail('FORBIDDEN');
    }
  });
}

async function action(config, scope, name, payload) {
  const { data } = await scannerLinkRequest(config, '/rest/v1/rpc/snote_scanner_vehicle_import_v1', {
    body: { p_actor: scope.actorId, p_session: scope.sessionId, p_company: scope.companyId, p_action: name, p_payload: payload }
  });
  if (!plain(data) || data.ok !== true || data.companyId !== scope.companyId) fail('NETWORK');
  return data;
}

function candidate(value, plate) {
  if (!exact(value, ['id', 'revision', 'documentType', 'group', 'plate', 'filename', 'mimeType', 'size', 'createdAt']) || !UUID.test(value.id || '') || !Number.isInteger(value.revision) || value.revision < 1 || value.revision >= 2147483647 || !Object.hasOwn(GROUPS, value.documentType) || value.group !== GROUPS[value.documentType] || value.plate !== plate || !Object.hasOwn(EXTENSIONS, value.mimeType) || !Number.isInteger(value.size) || value.size < 1 || value.size > 5 * 1024 * 1024 || !timestamp(value.createdAt) || value.filename !== dealerScannerFilename(value.createdAt, plate, value.documentType, value.mimeType)) fail('NETWORK');
  return Object.freeze({ ...value });
}

export async function dealerScannerCandidates(env, scope, input) {
  const config = scannerLinkConfiguration(env);
  await scope.check();
  const value = await action(config, scope, 'list', input);
  if (!exact(value, ['ok', 'companyId', 'ownerId', 'carId', 'plate', 'candidates', 'existingGroups', 'truncated']) || value.ownerId !== scope.actorId || value.carId !== input.carId || value.plate !== input.plate || !Array.isArray(value.candidates) || value.candidates.length > 15 || !Array.isArray(value.existingGroups) || value.existingGroups.length > 3 || typeof value.truncated !== 'boolean') fail('NETWORK');
  if (new Set(value.existingGroups).size !== value.existingGroups.length || value.existingGroups.some(group => !Object.values(GROUPS).includes(group))) fail('NETWORK');
  const seen = new Set(), counts = new Map();
  const rows = value.candidates.map(raw => {
    const item = candidate(raw, input.plate), count = (counts.get(item.group) || 0) + 1;
    if (seen.has(item.id) || value.existingGroups.includes(item.group) || count > 5) fail('NETWORK');
    seen.add(item.id); counts.set(item.group, count); return item;
  });
  await scope.check();
  return Object.freeze({ ok: true, companyId: scope.companyId, ownerId: scope.actorId, carId: input.carId, plate: input.plate,
    candidates: Object.freeze(rows), existingGroups: Object.freeze([...value.existingGroups]), truncated: value.truncated });
}

function source(value, scope, input) {
  if (!exact(value, ['id', 'revision', 'path', 'sha256', 'mimeType', 'size', 'width', 'height', 'createdAt']) || value.id !== input.id || value.revision !== input.revision || !/^[a-f0-9]{64}$/.test(value.sha256 || '') || !Object.hasOwn(EXTENSIONS, value.mimeType) || !Number.isInteger(value.size) || value.size < 1 || value.size > 5 * 1024 * 1024 || ![value.width, value.height].every(number => Number.isInteger(number) && number >= 1 && number <= 16384) || value.width * value.height > 40000000 || !timestamp(value.createdAt)) fail('NETWORK');
  const expected = scope.companyId + '/inbox/' + value.id + '.' + EXTENSIONS[value.mimeType];
  if (value.path !== expected) fail('NETWORK');
  return { ...value, objectURL: '/storage/v1/object/snote-scanner-inbox/' + expected.split('/').map(encodeURIComponent).join('/') };
}

function result(value, scope, input) {
  const keys = ['ok', 'companyId', 'ownerId', 'carId', 'plate', 'requestId', 'id', 'revision', 'documentType', 'group', 'status', 'reason', 'duplicate', 'plan', 'source'];
  if (!exact(value, keys) || value.ownerId !== scope.actorId || value.carId !== input.carId || value.plate !== input.plate || value.requestId !== input.requestId || value.id !== input.id || value.revision !== input.revision || value.documentType !== input.documentType || value.group !== input.group || typeof value.duplicate !== 'boolean' || !['prepared', 'linked', 'skipped'].includes(value.status) || value.status === 'skipped' && value.reason !== 'existing-document' || value.status !== 'skipped' && value.reason !== null) fail('NETWORK');
  return { ...value, source: source(value.source, scope, input) };
}

function publicResult(value, scope, input) {
  if (value.status === 'prepared') fail('NETWORK');
  return Object.freeze({ ok: true, companyId: scope.companyId, ownerId: scope.actorId, carId: input.carId, plate: input.plate,
    requestId: input.requestId, id: input.id, revision: input.revision, documentType: input.documentType, group: input.group,
    status: value.status === 'linked' ? 'linked' : 'existing', duplicate: value.duplicate });
}

export async function importDealerScannerDocument(env, scope, input) {
  const config = scannerLinkConfiguration(env);
  await scope.check();
  const prepared = result(await action(config, scope, 'prepare', input), scope, input);
  if (prepared.status !== 'prepared') { await scope.check(); return publicResult(prepared, scope, input); }
  const plan = validateScannerLinkPlan({ status: 'prepared', plan: prepared.plan }, scope, prepared.source, input.group);
  if (plan.ownerId !== scope.actorId || plan.carId !== input.carId || plan.plate !== input.plate || plan.filename !== dealerScannerFilename(prepared.source.createdAt, input.plate, input.documentType, prepared.source.mimeType)) fail('NETWORK');
  const checked = result(await action(config, scope, 'source', { requestId: input.requestId }), scope, input);
  if (checked.status !== 'prepared') { await scope.check(); return publicResult(checked, scope, input); }
  if (!sameSource(checked.source, prepared.source)) fail('CONFLICT');
  await scope.check();
  const original = await scannerLinkRequest(config, checked.source.objectURL, { method: 'GET', binary: true });
  if (original.mimeType !== checked.source.mimeType || original.bytes.length !== checked.source.size || await digest(original.bytes) !== checked.source.sha256) fail('CONFLICT');
  const dimensions = inspectOfficeImage(original.bytes, original.mimeType);
  if (dimensions.width !== checked.source.width || dimensions.height !== checked.source.height) fail('CONFLICT');
  const beforeCopy = result(await action(config, scope, 'source', { requestId: input.requestId }), scope, input);
  if (beforeCopy.status !== 'prepared') { await scope.check(); return publicResult(beforeCopy, scope, input); }
  if (!sameSource(beforeCopy.source, prepared.source)) fail('CONFLICT');
  await scope.check();
  let verifyCopy = false;
  try {
    const copy = await scannerLinkRequest(config, plan.objectURL, { body: original.bytes, mimeType: original.mimeType, allowMissing: true });
    if (copy.status < 200 || copy.status >= 300) verifyCopy = true;
  } catch (error) { if (error?.code !== 'NETWORK') throw error; verifyCopy = true; }
  if (verifyCopy) {
    const copy = await scannerLinkRequest(config, plan.objectURL, { method: 'GET', binary: true });
    if (copy.mimeType !== prepared.source.mimeType || copy.bytes.length !== prepared.source.size || await digest(copy.bytes) !== prepared.source.sha256) fail('CONFLICT');
  }
  await scope.check();
  let finished;
  try { finished = await action(config, scope, 'finish', { requestId: input.requestId }); }
  catch (error) { if (error?.code !== 'NETWORK') throw error; finished = await action(config, scope, 'status', { requestId: input.requestId }); }
  const final = result(finished, scope, input);
  await scope.check();
  return publicResult(final, scope, input);
}

export async function cleanupDealerScannerDocuments(env, scope) {
  try {
    const config = scannerLinkConfiguration(env);
    await scope.check();
    const result = await action(config, scope, 'cleanup_claim', {});
    if (!Array.isArray(result.files) || result.files.length > 5) return;
    for (const file of result.files) {
      if (!exact(file, ['requestId', 'path', 'token']) || !UUID.test(file.requestId || '') || !UUID.test(file.token || '') || typeof file.path !== 'string' || file.path.length > 2048 || !new RegExp('^' + scope.companyId + '/' + scope.actorId + '/[^/]+/[a-f0-9-]{36}\\.(jpg|png|webp)$').test(file.path)) continue;
      let success = false;
      try {
        await scope.check();
        const removed = await scannerLinkRequest(config, '/storage/v1/object/zc-vehicle-private', { method: 'DELETE', body: { prefixes: [file.path] }, allowMissing: true });
        success = removed.status === 200 || removed.status === 404;
      } catch { /* An uncertain deletion remains eligible after its lease. */ }
      try { await action(config, scope, 'cleanup_finish', { requestId: file.requestId, token: file.token, success }); }
      catch { /* A later scoped cleanup may retry safely. */ }
    }
  } catch { /* Cleanup cannot change an acknowledged import into a failure. */ }
}
