// Saved scanner images are transferred only after an explicit user selection.
// Public metadata never includes storage paths, image hashes, or raw OCR text.
import { scannerLinkConfiguration, scannerLinkRequest, validateScannerLinkPlan } from './scanner-link.mjs';
import { isRegistrationPlate, scannerDocumentFilename } from './scanner-registration.mjs';
import { openScannerImage } from '../api/scanner.js';

const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const GROUPS = Object.freeze({ registration: 'registration', 'performance-1': 'inspection1', 'performance-2': 'inspection2' });
const TYPES = new Set([...Object.keys(GROUPS), 'unclassified']);
const STATUSES = new Set(['ready', 'linked', 'existing', 'unmatched', 'ambiguous', 'review', 'not-applicable']);
const KEYS = ['id', 'revision', 'documentType', 'group', 'plate', 'dealerName', 'status', 'targetOwnerId', 'carId'];
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value);
const exact = (value, keys) => plain(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const fail = code => { throw Object.assign(Error(code), { code }); };
const digest = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(value => value.toString(16).padStart(2, '0')).join('');

export function publicScannerTransferItem(value) {
  if (!exact(value, KEYS) || !UUID.test(value.id || '') || !Number.isInteger(value.revision) || value.revision < 1 || value.revision >= 2147483647 || !TYPES.has(value.documentType) || !STATUSES.has(value.status)) fail('NETWORK');
  // PostgreSQL btrim removes ASCII spaces; older operator profiles may contain
  // only other Unicode whitespace. Normalize this display value, not the row.
  if (typeof value.dealerName === 'string' && !value.dealerName.trim()) value = { ...value, dealerName: '이전 직원' };
  if (!(value.group === null || value.group === GROUPS[value.documentType]) || !(value.plate === null || isRegistrationPlate(value.plate)) || !(value.dealerName === null || typeof value.dealerName === 'string' && value.dealerName.trim() && value.dealerName.length <= 120 && !/[\u0000-\u001f\u007f]/u.test(value.dealerName))) fail('NETWORK');
  if (!(value.targetOwnerId === null && value.carId === null || UUID.test(value.targetOwnerId || '') && typeof value.carId === 'string' && value.carId.length >= 1 && value.carId.length <= 200 && !/[\u0000-\u001f\u007f]/u.test(value.carId))) fail('NETWORK');
  if (['ready', 'linked', 'existing'].includes(value.status) && (!value.plate || !value.group || !value.targetOwnerId || !value.carId || !value.dealerName)) fail('NETWORK');
  if (value.status === 'ready' && !['registration', 'performance-1'].includes(value.documentType)) fail('NETWORK');
  return Object.freeze(Object.fromEntries(KEYS.map(key => [key, value[key]])));
}

async function action(config, scope, name, payload) {
  const { data } = await scannerLinkRequest(config, '/rest/v1/rpc/snote_scanner_transfer_v1', {
    body: { p_actor: scope.actorId, p_session: scope.sessionId, p_company: scope.companyId, p_action: name, p_payload: payload }
  });
  if (!plain(data) || data.ok !== true || data.companyId !== scope.companyId) fail('NETWORK');
  return data;
}

export async function listScannerTransfers(env, scope, items) {
  const config = scannerLinkConfiguration(env);
  await scope.check();
  const value = await action(config, scope, 'list', { items });
  if (!exact(value, ['ok', 'companyId', 'items']) || !Array.isArray(value.items) || value.items.length !== items.length) fail('NETWORK');
  const expected = new Map(items.map(item => [item.id, item.revision])), seen = new Set();
  const rows = value.items.map(item => {
    const row = publicScannerTransferItem(item);
    if (expected.get(row.id) !== row.revision || seen.has(row.id)) fail('NETWORK');
    seen.add(row.id); return row;
  });
  await scope.check();
  return Object.freeze({ ok: true, companyId: scope.companyId, items: Object.freeze(rows) });
}

function result(value, scope, input) {
  if (value.requestId !== input.requestId || typeof value.duplicate !== 'boolean' || !['prepared', 'linked', 'skipped'].includes(value.status)) fail('NETWORK');
  const item = publicScannerTransferItem(value.item), source = value.source;
  if (item.id !== input.id || item.revision !== input.revision || item.documentType !== input.documentType || item.plate !== input.plate || item.targetOwnerId !== input.targetOwnerId || item.carId !== input.carId) fail('NETWORK');
  if (!exact(source, ['id', 'revision', 'sha256', 'mimeType', 'size', 'width', 'height']) || source.id !== input.id || source.revision !== input.revision || !/^[a-f0-9]{64}$/.test(source.sha256 || '') || !['image/jpeg', 'image/png', 'image/webp'].includes(source.mimeType) || !Number.isInteger(source.size) || source.size < 1 || source.size > 5 * 1024 * 1024 || ![source.width, source.height].every(number => Number.isInteger(number) && number >= 1 && number <= 16384) || source.width * source.height > 40000000) fail('NETWORK');
  if (value.status === 'prepared' && item.status !== 'ready' || value.status === 'linked' && item.status !== 'linked' || value.status === 'skipped' && !['existing', 'linked'].includes(item.status)) fail('NETWORK');
  return { ...value, item, source };
}

export async function transferScannerDocument(env, jwt, scope, input) {
  const config = scannerLinkConfiguration(env);
  await scope.check();
  const prepared = result(await action(config, scope, 'prepare', input), scope, input);
  if (prepared.status !== 'prepared') {
    await scope.check();
    return Object.freeze({ ok: true, companyId: scope.companyId, requestId: input.requestId, item: prepared.item, duplicate: prepared.duplicate });
  }
  const source = await openScannerImage(env, jwt, { companyId: scope.companyId, id: input.id, revision: input.revision });
  if (source.actorId !== scope.actorId || source.sha256 !== prepared.source.sha256) fail('CONFLICT');
  const group = GROUPS[input.documentType];
  const plan = validateScannerLinkPlan({ status: 'prepared', plan: prepared.plan }, scope, prepared.source, group);
  if (plan.ownerId !== input.targetOwnerId || plan.carId !== input.carId || plan.plate !== input.plate || plan.filename !== scannerDocumentFilename(source.createdAt, input.plate, input.documentType, prepared.source.mimeType)) fail('NETWORK');
  await scope.check();
  const original = await source.read();
  if (original.mimeType !== prepared.source.mimeType || original.bytes.length !== prepared.source.size || original.width !== prepared.source.width || original.height !== prepared.source.height) fail('CONFLICT');
  await scope.check();
  let verifyCopy = false;
  try {
    const copied = await scannerLinkRequest(config, plan.objectURL, { body: original.bytes, mimeType: original.mimeType, allowMissing: true });
    if (copied.status < 200 || copied.status >= 300) verifyCopy = true;
  } catch (error) { if (error?.code !== 'NETWORK') throw error; verifyCopy = true; }
  if (verifyCopy) {
    const copied = await scannerLinkRequest(config, plan.objectURL, { method: 'GET', binary: true });
    if (copied.mimeType !== prepared.source.mimeType || copied.bytes.length !== prepared.source.size || await digest(copied.bytes) !== prepared.source.sha256) fail('CONFLICT');
  }
  await scope.check();
  await source.check();
  let finished;
  try { finished = await action(config, scope, 'finish', { requestId: input.requestId }); }
  catch (error) { if (error?.code !== 'NETWORK') throw error; finished = await action(config, scope, 'status', { requestId: input.requestId }); }
  const final = result(finished, scope, input);
  if (final.status === 'prepared') fail('NETWORK');
  await scope.check();
  return Object.freeze({ ok: true, companyId: scope.companyId, requestId: input.requestId, item: final.item, duplicate: final.duplicate });
}
