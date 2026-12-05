// Request-memory OCR before any inbox upload. No Storage, scanner mutation,
// analysis persistence, cleanup or service-event telemetry is invoked here.
import { hardenAPIResponse, readBoundedBytes, sameOriginRequest } from '../_shared/api-security.js';
import { inspectOfficeImage } from '../_shared/office-image.js';
import { analyzeScannerDocument } from '../_shared/scanner-ocr.mjs';
import { extractScannerDocumentPlate, isRegistrationPlate, scannerDocumentPlateIsMissing } from '../_shared/scanner-registration.mjs';
import { issueScannerDraftProof, verifyScannerDraftProof } from '../_shared/scanner-draft-proof.mjs';
import { openScannerScope } from './scanner.js';
import { exifNeedsReview, readScannerVision, scannerVisionKey } from './scanner-analysis.js';

const MAX_FILE = 5 * 1024 * 1024, MAX_BODY = MAX_FILE + 65536, CACHE_LIMIT = 64, MAX_INFLIGHT = 2;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/iu;
const cache = new Map(), pending = new Map();
const telemetry = Object.freeze({ stage() {}, bytes() {} });
const ERRORS = {
  UNAUTHORIZED: [401, '다시 로그인해 주세요.'], FORBIDDEN: [403, '스캔 분석 권한을 확인해 주세요.'],
  INVALID_REQUEST: [400, '분석할 이미지와 입력값을 확인해 주세요.'], CONFLICT: [409, '분석한 이미지가 변경되었습니다. 다시 분석해 주세요.'],
  DRAFT_EXPIRED: [409, '임시 분석 시간이 만료되었습니다. 다시 분석해 주세요.'], PAYLOAD_TOO_LARGE: [413, '이미지는 한 장당 5MB 이하로 선택해 주세요.'],
  UNSUPPORTED_MEDIA_TYPE: [415, 'JPG·PNG·WebP 이미지를 확인해 주세요.'], SETUP_REQUIRED: [503, '스캔 분석 연결 설정을 확인해 주세요.'],
  NETWORK: [502, '분석 권한을 확인하지 못했습니다. 다시 시도해 주세요.'], OCR_SETUP_REQUIRED: [503, 'Google OCR 연결 설정을 확인해 주세요.'],
  OCR_RATE_LIMITED: [429, '분석 요청이 많습니다. 잠시 후 다시 시도해 주세요.'], OCR_UPSTREAM: [502, '이미지를 분석하지 못했습니다. 다시 시도해 주세요.'],
  METHOD_NOT_ALLOWED: [405, '지원하지 않는 요청 방식입니다.']
};
const fail = code => { throw Object.assign(new Error(code), { code }); };
const json = (body, status = 200) => hardenAPIResponse(Response.json(body, { status }));
const uuid = value => { if (typeof value !== 'string' || !UUID.test(value)) fail('INVALID_REQUEST'); return value.toLowerCase(); };
const confirmedDirection = analysis => !analysis.needsReview && analysis.orientation !== 'unknown';
async function hash(bytes) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(value => value.toString(16).padStart(2, '0')).join(''); }

function cached(identity) {
  const value = cache.get(identity);
  if (!value) return null;
  if (Date.parse(value.expiresAt) <= Date.now()) { cache.delete(identity); return null; }
  cache.delete(identity); cache.set(identity, value); return value;
}
function remember(identity, response) {
  for (const [key, value] of cache) if (Date.parse(value.expiresAt) <= Date.now()) cache.delete(key);
  cache.set(identity, response); while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
}
async function shared(identity, work) {
  const hit = cached(identity); if (hit) return hit;
  if (pending.has(identity)) return pending.get(identity);
  if (pending.size >= MAX_INFLIGHT) fail('OCR_RATE_LIMITED');
  const task = work(); pending.set(identity, task);
  try { const result = await task; remember(identity, result); return result; } finally { if (pending.get(identity) === task) pending.delete(identity); }
}
async function result(env, scope, requestId, source, analysis, originalPlate = null) {
  await scope.check();
  const signed = await issueScannerDraftProof(env, scope, { requestId, source, analysis, originalPlate });
  return Object.freeze({ ok: true, requestId, source: Object.freeze(source), analysis: Object.freeze(analysis), ...signed });
}

async function analyze(env, scope, requestId, image, previousProof = null) {
  const source = { sha256: await hash(image.bytes), width: image.width, height: image.height, mimeType: image.mimeType };
  let previous = null;
  if (previousProof !== null) {
    previous = await verifyScannerDraftProof(env, scope, previousProof);
    if (previous.requestId === requestId || previous.source.sha256 === source.sha256 || previous.analysis.documentType !== 'performance-1' || previous.analysis.plateStatus !== 'ready' || previous.analysis.plateNeedsReview || !confirmedDirection(previous.analysis) || !isRegistrationPlate(previous.analysis.plate)) fail('CONFLICT');
    if (Date.parse(previous.expiresAt) <= Date.now()) fail('DRAFT_EXPIRED');
  }
  // The same image may be retried after its preceding first page is resolved.
  // Each attestation is verified before cache access and belongs to this scope.
  const previousIdentity = previousProof === null ? 'none' : await hash(new TextEncoder().encode(previousProof));
  const identity = ['analyze', scope.actorId, scope.sessionId, scope.companyId, requestId, source.sha256, previousIdentity].join(':');
  const response = await shared(identity, async () => {
    const parsed = await readScannerVision(image, scannerVisionKey(env), telemetry, annotation => {
      let classification = analyzeScannerDocument(annotation, source);
      if (exifNeedsReview(image.bytes, image.mimeType)) classification = { ...classification, rotation: 0, orientation: 'unknown', needsReview: true };
      const eligible = classification.documentType !== 'unclassified', direction = confirmedDirection(classification);
      const plate = eligible && direction ? extractScannerDocumentPlate(annotation, source, { documentType: classification.documentType, scope: 'full-page', rotation: classification.rotation }) : { plate: null, plateNeedsReview: true };
      const registration = classification.documentType === 'registration';
      const analysis = { ...classification, plate: registration ? null : plate.plate, plateNeedsReview: eligible, plateStatus: eligible ? registration && direction ? 'pending' : 'review' : 'not-applicable' };
      if (!registration && eligible && plate.plate && !plate.plateNeedsReview) Object.assign(analysis, { plate: plate.plate, plateNeedsReview: false, plateStatus: 'ready' });
      const missingPerformancePlate = analysis.documentType === 'performance-2' && analysis.plate === null && direction && scannerDocumentPlateIsMissing(annotation, source, { documentType: analysis.documentType, scope: 'full-page', rotation: analysis.rotation });
      return { analysis, originalPlate: registration ? plate.plate : null, missingPerformancePlate };
    });
    if (previous && parsed.missingPerformancePlate) {
      if (Date.parse(previous.expiresAt) <= Date.now()) fail('DRAFT_EXPIRED');
      Object.assign(parsed.analysis, { plate: previous.analysis.plate, plateNeedsReview: false, plateStatus: 'ready' });
    }
    return result(env, scope, requestId, source, parsed.analysis, parsed.originalPlate);
  });
  if (previous && Date.parse(previous.expiresAt) <= Date.now()) fail('DRAFT_EXPIRED');
  return response;
}
async function registration(env, scope, requestId, proof, image) {
  const verified = await verifyScannerDraftProof(env, scope, proof, { requestId }), { source, analysis, originalPlate } = verified;
  if (analysis.documentType !== 'registration' || !confirmedDirection(analysis)) fail('CONFLICT');
  const swapped = analysis.rotation % 180 !== 0, width = swapped ? source.height : source.width, height = Math.max(1, Math.ceil((swapped ? source.width : source.height) * .3));
  if (image.mimeType !== 'image/jpeg' || image.width !== width || image.height !== height) fail('INVALID_REQUEST');
  if (analysis.plateStatus === 'ready') return Object.freeze({ ok: true, requestId, source, analysis, proof, expiresAt: verified.expiresAt });
  // Without an independently readable original field no crop can establish
  // provenance. Keep review without making a paid request that cannot confirm.
  if (originalPlate === null) return result(env, scope, requestId, source, { ...analysis, plate: null, plateNeedsReview: true, plateStatus: 'review' });
  // A crop is a browser derivative. The original's independently anchored OCR
  // reading must agree, so unrelated same-size pixels cannot establish a link.
  const identity = ['registration', scope.actorId, scope.sessionId, scope.companyId, requestId, source.sha256, analysis.rotation, originalPlate || 'none', await hash(image.bytes)].join(':');
  return shared(identity, async () => {
    const plate = await readScannerVision(image, scannerVisionKey(env), telemetry, annotation => extractScannerDocumentPlate(annotation, { width, height }, { documentType: 'registration', scope: 'upper30-crop', rotation: 0 }));
    const confirmed = plate.plate === originalPlate && !plate.plateNeedsReview;
    const next = { ...analysis, plate: confirmed ? originalPlate : null, plateNeedsReview: !confirmed, plateStatus: confirmed ? 'ready' : 'review' };
    return result(env, scope, requestId, source, next, originalPlate);
  });
}

export async function onRequest({ request, env }) {
  try {
    if (request.method !== 'POST') fail('METHOD_NOT_ALLOWED');
    if (!sameOriginRequest(request) || request.headers.get('Content-Encoding') && request.headers.get('Content-Encoding') !== 'identity') fail('FORBIDDEN');
    if (new URL(request.url).search) fail('INVALID_REQUEST');
    const type = request.headers.get('Content-Type') || '';
    if (!/^multipart\/form-data(?:;|$)/iu.test(type)) fail('UNSUPPORTED_MEDIA_TYPE');
    const authorization = request.headers.get('Authorization') || '';
    if (authorization.length > 8200 || !/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/iu.test(authorization)) fail('UNAUTHORIZED');
    let form; const bytes = await readBoundedBytes(request, MAX_BODY);
    try { form = await new Response(bytes, { headers: { 'Content-Type': type } }).formData(); } catch { fail('INVALID_REQUEST'); }
    const phase = form.get('phase'), keys = phase === 'analyze' ? ['phase', 'companyId', 'requestId', 'file', ...(form.has('previousProof') ? ['previousProof'] : [])] : phase === 'registration' ? ['phase', 'companyId', 'requestId', 'proof', 'file'] : null;
    if (!keys || [...form.keys()].length !== keys.length || keys.some(key => !form.has(key))) fail('INVALID_REQUEST');
    const previousProof = phase === 'analyze' && form.has('previousProof') ? form.get('previousProof') : null;
    if (previousProof !== null && (typeof previousProof !== 'string' || !previousProof || previousProof.length > 4096)) fail('INVALID_REQUEST');
    const companyId = uuid(form.get('companyId')), requestId = uuid(form.get('requestId')), file = form.get('file');
    if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function' || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) fail('UNSUPPORTED_MEDIA_TYPE');
    if (file.size < 1 || file.size > MAX_FILE) fail('PAYLOAD_TOO_LARGE');
    const scope = await openScannerScope(env, authorization.slice(7), companyId);
    const data = new Uint8Array(await file.arrayBuffer()), image = { bytes: data, ...inspectOfficeImage(data, file.type) };
    const response = phase === 'analyze' ? await analyze(env, scope, requestId, image, previousProof) : await registration(env, scope, requestId, form.get('proof'), image);
    // Every cache/join caller rechecks their own still-current session.
    await scope.check(); if (request.signal.aborted) fail('NETWORK');
    return json(response);
  } catch (error) {
    const code = Object.hasOwn(ERRORS, error?.code) ? error.code : 'NETWORK', [status, message] = ERRORS[code];
    return json({ ok: false, code, error: message }, status);
  }
}
