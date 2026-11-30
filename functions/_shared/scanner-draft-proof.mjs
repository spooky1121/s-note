// Short-lived, stateless attestation of server OCR. No image/OCR text storage.
import { isRegistrationPlate } from './scanner-registration.mjs';

export const SCANNER_DRAFT_TTL_MS = 30 * 60 * 1000;
const PURPOSE = 'snote-scanner-draft:v1', MAX_PROOF = 4096;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/u;
const LABELS = Object.freeze({ registration: '자동차 등록증', 'performance-1': '자동차 성능지 1장', 'performance-2': '자동차 성능지 2장', 'performance-insurance': '성능기록부 보험확인서', unclassified: '미분류' });
const ANALYSIS_KEYS = ['documentType', 'label', 'rotation', 'orientation', 'needsReview', 'plate', 'plateNeedsReview', 'plateStatus'];
const SOURCE_KEYS = ['sha256', 'width', 'height', 'mimeType'];
const fail = code => { throw Object.assign(new Error(code), { code }); };
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value);
const exact = (value, keys) => plain(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const validUUID = value => typeof value === 'string' && UUID.test(value);
const encoder = new TextEncoder();

export function publicScannerDraftAnalysis(value) {
  if (!exact(value, ANALYSIS_KEYS) || !Object.hasOwn(LABELS, value.documentType) || value.label !== LABELS[value.documentType] || ![0, 90, 180, 270].includes(value.rotation) || !['portrait', 'landscape', 'square', 'unknown'].includes(value.orientation) || typeof value.needsReview !== 'boolean' || typeof value.plateNeedsReview !== 'boolean' || !['pending', 'ready', 'review', 'error', 'not-applicable'].includes(value.plateStatus) || !(value.plate === null || isRegistrationPlate(value.plate))) fail('INVALID_REQUEST');
  if (value.documentType === 'unclassified') {
    if (value.plate !== null || value.plateNeedsReview || value.plateStatus !== 'not-applicable') fail('INVALID_REQUEST');
  } else if (value.plateStatus === 'ready') {
    if (!value.plate || value.plateNeedsReview || value.needsReview || value.orientation === 'unknown') fail('INVALID_REQUEST');
  } else if (value.plate !== null || !value.plateNeedsReview || !['pending', 'review', 'error'].includes(value.plateStatus) || value.plateStatus === 'pending' && value.documentType !== 'registration') fail('INVALID_REQUEST');
  return Object.freeze(Object.fromEntries(ANALYSIS_KEYS.map(key => [key, value[key]])));
}

function sourceValue(value) {
  if (!exact(value, SOURCE_KEYS) || typeof value.sha256 !== 'string' || !/^[a-f0-9]{64}$/u.test(value.sha256) || !Number.isSafeInteger(value.width) || !Number.isSafeInteger(value.height) || value.width < 1 || value.height < 1 || value.width > 16384 || value.height > 16384 || value.width * value.height > 40000000 || !['image/jpeg', 'image/png', 'image/webp'].includes(value.mimeType)) fail('INVALID_REQUEST');
  return Object.freeze(Object.fromEntries(SOURCE_KEYS.map(key => [key, value[key]])));
}
function encode(bytes) {
  let text = ''; for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(text).replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/u, '');
}
function decode(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/u.test(value)) fail('INVALID_REQUEST');
  let bytes; try { bytes = Uint8Array.from(atob(value.replace(/-/gu, '+').replace(/_/gu, '/')), char => char.charCodeAt(0)); } catch { fail('INVALID_REQUEST'); }
  if (encode(bytes) !== value) fail('INVALID_REQUEST');
  return bytes;
}
async function keyFor(env) {
  const secret = env?.SUPABASE_SERVICE_ROLE_KEY, origin = env?.SUPABASE_URL;
  if (typeof secret !== 'string' || !secret || secret.length > 8192 || /[^\x21-\x7e]/u.test(secret) || typeof origin !== 'string' || !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/u.test(origin)) fail('SETUP_REQUIRED');
  const master = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const derived = await crypto.subtle.sign('HMAC', master, encoder.encode(PURPOSE + ':' + origin.replace(/\/$/u, '')));
  return crypto.subtle.importKey('raw', derived, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
function scopeValue(scope) {
  if (!validUUID(scope?.actorId) || !validUUID(scope?.sessionId) || !validUUID(scope?.companyId) || typeof scope.check !== 'function') fail('FORBIDDEN');
}
function originalValue(plate) { if (!(plate === null || isRegistrationPlate(plate))) fail('INVALID_REQUEST'); return plate; }

export async function issueScannerDraftProof(env, scope, { requestId, source, analysis, originalPlate = null }) {
  scopeValue(scope); if (!validUUID(requestId)) fail('INVALID_REQUEST');
  const issuedAt = Date.now(), expiresAt = issuedAt + SCANNER_DRAFT_TTL_MS;
  const payload = { version: 1, purpose: PURPOSE, actorId: scope.actorId, sessionId: scope.sessionId, companyId: scope.companyId, requestId, source: sourceValue(source), analysis: publicScannerDraftAnalysis(analysis), originalPlate: originalValue(originalPlate), issuedAt, expiresAt };
  if (payload.analysis.documentType !== 'registration' && payload.originalPlate !== null || payload.analysis.documentType === 'registration' && payload.analysis.plateStatus === 'ready' && payload.analysis.plate !== payload.originalPlate) fail('INVALID_REQUEST');
  const encoded = encode(encoder.encode(JSON.stringify(payload))), signature = await crypto.subtle.sign('HMAC', await keyFor(env), encoder.encode(encoded));
  const proof = encoded + '.' + encode(new Uint8Array(signature));
  if (proof.length > MAX_PROOF) fail('INVALID_REQUEST');
  return { proof, expiresAt: new Date(expiresAt).toISOString() };
}

export async function verifyScannerDraftProof(env, scope, proof, expected = {}) {
  scopeValue(scope);
  if (typeof proof !== 'string' || proof.length > MAX_PROOF || proof.split('.').length !== 2) fail('INVALID_REQUEST');
  const [encoded, signed] = proof.split('.'), signature = decode(signed);
  if (signature.length !== 32 || !await crypto.subtle.verify('HMAC', await keyFor(env), signature, encoder.encode(encoded))) fail('FORBIDDEN');
  let payload; try { payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(decode(encoded))); } catch { fail('INVALID_REQUEST'); }
  const keys = ['version', 'purpose', 'actorId', 'sessionId', 'companyId', 'requestId', 'source', 'analysis', 'originalPlate', 'issuedAt', 'expiresAt'];
  if (!exact(payload, keys) || payload.version !== 1 || payload.purpose !== PURPOSE || !validUUID(payload.requestId) || !Number.isSafeInteger(payload.issuedAt) || !Number.isSafeInteger(payload.expiresAt) || payload.expiresAt - payload.issuedAt !== SCANNER_DRAFT_TTL_MS || payload.issuedAt > Date.now() + 30000 || payload.expiresAt <= Date.now()) fail('DRAFT_EXPIRED');
  if (payload.actorId !== scope.actorId || payload.sessionId !== scope.sessionId || payload.companyId !== scope.companyId) fail('FORBIDDEN');
  const source = sourceValue(payload.source), analysis = publicScannerDraftAnalysis(payload.analysis), originalPlate = originalValue(payload.originalPlate);
  if (analysis.documentType !== 'registration' && originalPlate !== null || analysis.documentType === 'registration' && analysis.plateStatus === 'ready' && analysis.plate !== originalPlate) fail('FORBIDDEN');
  if (!plain(expected) || Object.keys(expected).some(key => !['requestId', ...SOURCE_KEYS].includes(key))) fail('INVALID_REQUEST');
  if (expected.requestId !== undefined && expected.requestId !== payload.requestId || SOURCE_KEYS.some(key => expected[key] !== undefined && expected[key] !== source[key])) fail('CONFLICT');
  await scope.check();
  return Object.freeze({ requestId: payload.requestId, source, analysis, expiresAt: new Date(payload.expiresAt).toISOString(), originalPlate });
}
