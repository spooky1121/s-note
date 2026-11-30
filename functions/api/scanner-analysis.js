import { hardenAPIResponse, readBoundedBytes, sameOriginRequest } from '../_shared/api-security.js';
import { createServiceTelemetry } from '../_shared/service-telemetry.mjs';
import { analyzeScannerDocument } from '../_shared/scanner-ocr.mjs';
import { isRegistrationPlate, extractScannerDocumentPlate } from '../_shared/scanner-registration.mjs';
import { openScannerImage } from './scanner.js';
import { scannerAnalysisForRequest } from '../_shared/scanner-analysis-format.mjs';

const ERRORS = {
  UNAUTHORIZED: [401, '다시 로그인해 주세요.'],
  FORBIDDEN: [403, '스캔 문서 분석 권한을 확인해 주세요.'],
  INVALID_REQUEST: [400, '분석할 스캔 문서를 확인해 주세요.'],
  CONFLICT: [409, '문서가 변경되었습니다. 다시 불러온 뒤 확인해 주세요.'],
  PAYLOAD_TOO_LARGE: [413, '분석 요청 크기를 확인해 주세요.'],
  UNSUPPORTED_MEDIA_TYPE: [415, '지원하는 스캔 이미지 형식을 확인해 주세요.'],
  SETUP_REQUIRED: [503, '스캔 문서 저장소 설정을 확인해 주세요.'],
  NETWORK: [502, '스캔 문서를 확인하지 못했습니다. 다시 시도해 주세요.'],
  OCR_SETUP_REQUIRED: [503, 'Google Vision API 연결 설정을 확인해 주세요.'],
  OCR_RATE_LIMITED: [429, '문서 분석 요청이 많습니다. 잠시 후 다시 시도해 주세요.'],
  OCR_UPSTREAM: [502, '문서를 분석하지 못했습니다. 다시 시도해 주세요.'],
  METHOD_NOT_ALLOWED: [405, '지원하지 않는 요청 방식입니다.']
};
const CACHE_LIMIT = 64, CACHE_TTL_MS = 15 * 60 * 1000, MAX_INFLIGHT = 2;
const cache = new Map(), inflight = new Map();
let blockedUntil = 0, providerActive = 0;
const fail = code => { throw Object.assign(new Error(code), { code }); };
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value);
const json = (body, status = 200) => hardenAPIResponse(Response.json(body, { status }));

function cached(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.until <= Date.now()) { cache.delete(key); return null; }
  cache.delete(key); cache.set(key, entry);
  return entry.analysis;
}
function remember(key, analysis) {
  const now = Date.now();
  for (const [id, value] of cache) if (value.until <= now) cache.delete(id);
  cache.delete(key); cache.set(key, { until: now + CACHE_TTL_MS, analysis });
  while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
}
export function scannerVisionKey(env) {
  const key = env?.GOOGLE_VISION_API_KEY;
  if (typeof key !== 'string' || !key.trim() || key.length > 4096 || /[^\x21-\x7e]/.test(key)) fail('OCR_SETUP_REQUIRED');
  return key;
}
function base64(bytes) {
  let binary = '';
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(binary);
}
// Browser decoders may already apply EXIF, while Vision's documented bounding
// boxes don't specify an EXIF coordinate contract. Avoid applying it twice.
export function exifNeedsReview(bytes, mime) {
  const ascii = (at, text) => [...text].every((c, i) => bytes[at + i] === c.charCodeAt(0));
  function tiff(start, end) {
    if (end - start >= 6 && ascii(start, 'Exif\0\0')) start += 6;
    const little = ascii(start, 'II'), big = ascii(start, 'MM');
    if ((!little && !big) || end - start < 8) return true;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const u16 = at => view.getUint16(at, little), u32 = at => view.getUint32(at, little);
    if (u16(start + 2) !== 42) return true;
    const offset = u32(start + 4), at = start + offset;
    if (offset < 8 || at + 2 > end) return true;
    const count = u16(at);
    if (count > 256 || at + 2 + count * 12 > end) return true;
    for (let i = 0; i < count; i++) {
      const entry = at + 2 + i * 12;
      if (u16(entry) !== 0x112) continue;
      if (u16(entry + 2) !== 3 || u32(entry + 4) !== 1) return true;
      return u16(entry + 8) !== 1;
    }
    return false;
  }
  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (mime === 'image/jpeg') {
      for (let at = 2, count = 0; at + 4 <= bytes.length && count++ < 4096;) {
        if (bytes[at++] !== 255) return true;
        while (bytes[at] === 255) at++;
        const marker = bytes[at++];
        if (marker === 218 || marker === 217) break;
        const length = view.getUint16(at, false), end = at + length;
        if (length < 2 || end > bytes.length) return true;
        if (marker === 225 && length >= 8 && ascii(at + 2, 'Exif\0\0') && tiff(at + 2, end)) return true;
        at = end;
      }
    } else if (mime === 'image/png') {
      for (let at = 8, count = 0; at + 12 <= bytes.length && count++ < 4096;) {
        const size = view.getUint32(at, false), end = at + 8 + size;
        if (end + 4 > bytes.length) return true;
        if (ascii(at + 4, 'eXIf') && tiff(at + 8, end)) return true;
        at = end + 4;
      }
    } else if (mime === 'image/webp') {
      for (let at = 12, count = 0; at + 8 <= bytes.length && count++ < 1024;) {
        const size = view.getUint32(at + 4, true), end = at + 8 + size;
        if (end > bytes.length) return true;
        if (ascii(at, 'EXIF') && tiff(at + 8, end)) return true;
        at = end + (size & 1);
      }
    }
  } catch { return true; }
  return false;
}
export async function readScannerVision(image, key, telemetry, parse) {
  if (blockedUntil > Date.now() || providerActive >= MAX_INFLIGHT) fail('OCR_RATE_LIMITED');
  providerActive++;
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 45000);
  try {
    telemetry.stage('provider');
    telemetry.bytes({ requestBytes: image.bytes.length });
    const response = await fetch('https://vision.googleapis.com/v1/images:annotate?key=' + encodeURIComponent(key), {
      method: 'POST', redirect: 'manual', cache: 'no-store', signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requests: [{ image: { content: base64(image.bytes) }, features: [{ type: 'DOCUMENT_TEXT_DETECTION' }], imageContext: { languageHints: ['ko', 'en'] } }] })
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      if (response.status === 429) { blockedUntil = Date.now() + 30000; fail('OCR_RATE_LIMITED'); }
      if ([400, 401, 403].includes(response.status)) fail('OCR_SETUP_REQUIRED');
      fail('OCR_UPSTREAM');
    }
    telemetry.stage('parse');
    const bytes = await readBoundedBytes(response, 4 * 1024 * 1024, { timeoutMs: 45000 });
    telemetry.bytes({ responseBytes: bytes.length });
    let result;
    try { result = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); } catch { fail('OCR_UPSTREAM'); }
    if (!plain(result) || !Array.isArray(result.responses) || result.responses.length !== 1 || !plain(result.responses[0])) fail('OCR_UPSTREAM');
    const entry = result.responses[0];
    if (entry.error) {
      if (entry.error.code === 8) { blockedUntil = Date.now() + 30000; fail('OCR_RATE_LIMITED'); }
      if ([7, 16].includes(entry.error.code)) fail('OCR_SETUP_REQUIRED');
      fail('OCR_UPSTREAM');
    }
    if (entry.fullTextAnnotation !== undefined && !plain(entry.fullTextAnnotation)) fail('OCR_UPSTREAM');
    // An empty result is a successful OCR of a document with no readable text.
    // Provider errors above are never represented as an unclassified document.
    const annotation = entry.fullTextAnnotation || {};
    return parse(annotation);
  } catch (error) {
    if (ERRORS[error?.code] && error.code.startsWith('OCR_')) throw error;
    fail('OCR_UPSTREAM');
  } finally { clearTimeout(timer); providerActive--; }
}
async function googleAnalysis(image, key, telemetry) {
  return readScannerVision(image, key, telemetry, annotation => {
    const analysis = analyzeScannerDocument(annotation, { width: image.width, height: image.height });
    const value = exifNeedsReview(image.bytes, image.mimeType) ? { ...analysis, rotation: 0, orientation: 'unknown', needsReview: true } : analysis;
    if (!['performance-1', 'performance-insurance'].includes(value.documentType)) return Object.freeze(value);
    const plate = !value.needsReview && value.orientation !== 'unknown'
      ? extractScannerDocumentPlate(annotation, image, { documentType: value.documentType, scope: 'full-page', rotation: value.rotation })
      : { plate: null, plateNeedsReview: true };
    return Object.freeze({ ...value, plate: plate.plate, plateNeedsReview: plate.plateNeedsReview, plateStatus: plate.plate && !plate.plateNeedsReview ? 'ready' : 'review' });
  });
}

const DOCUMENT_LABELS = Object.freeze({ registration: '자동차 등록증', 'performance-1': '자동차 성능지 1장', 'performance-2': '자동차 성능지 2장', 'performance-insurance': '성능기록부 보험확인서', unclassified: '미분류' });
const PLATE_STATUS = new Set(['pending', 'ready', 'review', 'error', 'not-applicable']);
export function publicScannerAnalysis(value) {
  if (!plain(value) || typeof value.documentType !== 'string' || !Object.hasOwn(DOCUMENT_LABELS, value.documentType) || value.label !== DOCUMENT_LABELS[value.documentType] || ![0, 90, 180, 270].includes(value.rotation) || !['portrait', 'landscape', 'square', 'unknown'].includes(value.orientation) || typeof value.needsReview !== 'boolean' || typeof value.plateNeedsReview !== 'boolean' || !PLATE_STATUS.has(value.plateStatus) || !(value.plate === null || isRegistrationPlate(value.plate)) || !(value.filename === null || typeof value.filename === 'string' && value.filename.length <= 180 && !/[\\/\u0000-\u001f\u007f]/u.test(value.filename))) fail('NETWORK');
  const insurance = value.documentType === 'performance-insurance', numbered = ['registration', 'performance-1', 'performance-insurance'].includes(value.documentType);
  if (insurance && (!['ready', 'review', 'error'].includes(value.plateStatus) || value.filename !== null || value.plateStatus === 'ready' && (value.needsReview || value.orientation === 'unknown'))) fail('NETWORK');
  if (value.plateStatus === 'ready' && (!numbered || !value.plate || value.plateNeedsReview || !insurance && !value.filename)) fail('NETWORK');
  if (value.plateStatus !== 'ready' && (value.plate !== null || value.filename !== null)) fail('NETWORK');
  if (numbered && value.plateStatus !== 'ready' && value.plateStatus !== 'not-applicable' && !value.plateNeedsReview) fail('NETWORK');
  if (value.documentType === 'registration' && value.plateStatus === 'not-applicable') fail('NETWORK');
  if ((!numbered || value.plateStatus === 'not-applicable') && (value.plate !== null || value.filename !== null || value.plateStatus !== 'not-applicable' || value.plateNeedsReview)) fail('NETWORK');
  return Object.freeze(Object.fromEntries(['documentType', 'label', 'rotation', 'orientation', 'needsReview', 'plate', 'plateNeedsReview', 'plateStatus', 'filename'].map(key => [key, value[key]])));
}
export async function getScannerAnalysisRecord(source) {
  const value = await source.analysis('get', { id: source.id, revision: source.revision, sha256: source.sha256 });
  if (!plain(value) || value.ok !== true || value.companyId !== source.companyId || !Object.hasOwn(value, 'analysis')) fail('NETWORK');
  const details = value.source;
  if (details !== undefined && (!plain(details) || !Number.isSafeInteger(details.width) || !Number.isSafeInteger(details.height) || details.width < 1 || details.height < 1 || details.width > 16384 || details.height > 16384 || details.width * details.height > 40000000 || !['image/jpeg', 'image/png', 'image/webp'].includes(details.mimeType) || typeof details.createdAt !== 'string' || details.createdAt !== source.createdAt)) fail('NETWORK');
  return { analysis: value.analysis === null ? null : publicScannerAnalysis(value.analysis), source: details ? { width: details.width, height: details.height, mimeType: details.mimeType, createdAt: details.createdAt } : null };
}
export async function getScannerAnalysis(source) { return (await getScannerAnalysisRecord(source)).analysis; }
export async function saveScannerAnalysis(source, analysis, { reclassify = false } = {}) {
  const value = await source.analysis('save', { id: source.id, revision: source.revision, sha256: source.sha256, analysis, ...(reclassify ? { reclassify: true } : {}) });
  if (!plain(value) || value.ok !== true || value.companyId !== source.companyId) fail('NETWORK');
  return publicScannerAnalysis(value.analysis);
}

async function analysisFor(source, key, telemetry, fresh = false) {
  // Neither IDs nor checksums are logged or returned to the provider. The key
  // identifies exactly one immutable stored document, within its company.
  const id = [source.companyId, source.id, source.revision, source.sha256].join(':');
  const hit = fresh ? null : cached(id);
  if (hit) return hit;
  if (inflight.has(id)) return inflight.get(id);
  if (blockedUntil > Date.now() || inflight.size >= MAX_INFLIGHT) fail('OCR_RATE_LIMITED');
  const pending = (async () => {
    telemetry.stage('lookup');
    const image = await source.read();
    const analysis = await googleAnalysis(image, key, telemetry);
    // Do not retain results for an object deleted or access revoked during OCR.
    await source.check();
    remember(id, analysis);
    return analysis;
  })();
  inflight.set(id, pending);
  try { return await pending; } finally { if (inflight.get(id) === pending) inflight.delete(id); }
}

export async function onRequest(context) {
  const telemetry = createServiceTelemetry(context, { service: 'vision' });
  const respond = (body, status = 200) => telemetry.finish(json(body, status));
  try {
    const { request, env } = context;
    telemetry.stage('validation');
    if (request.method !== 'POST') fail('METHOD_NOT_ALLOWED');
    if (!sameOriginRequest(request) || request.headers.get('Content-Encoding') && request.headers.get('Content-Encoding') !== 'identity') fail('FORBIDDEN');
    if (new URL(request.url).search) fail('INVALID_REQUEST');
    if ((request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase() !== 'application/json') fail('UNSUPPORTED_MEDIA_TYPE');
    const bearer = request.headers.get('Authorization') || '';
    if (!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i.test(bearer) || bearer.length > 8200) fail('UNAUTHORIZED');
    let body;
    const bytes = await readBoundedBytes(request, 4096);
    try { body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); } catch { fail('INVALID_REQUEST'); }
    const reclassify = plain(body) && Object.hasOwn(body, 'reclassify');
    if (!plain(body) || Object.keys(body).length !== (reclassify ? 4 : 3) || !['companyId', 'id', 'revision'].every(key => Object.hasOwn(body, key)) || reclassify && (body.reclassify !== true || request.headers.get('X-Snote-Scanner-Format') !== 'v2282')) fail('INVALID_REQUEST');
    telemetry.stage('auth');
    const source = await openScannerImage(env, bearer.slice(7), { companyId: body.companyId, id: body.id, revision: body.revision });
    telemetry.authorized({ userId: source.actorId });
    const stored = await getScannerAnalysis(source);
    // The UI requests another analysis of a stored, unresolved page-one image
    // only after an explicit click. Do not reuse an unresolved provider cache.
    const retryPlate = stored?.documentType === 'performance-1' && stored.plateStatus !== 'ready';
    const reusable = stored && !retryPlate && !reclassify;
    const analysis = reusable ? stored : await saveScannerAnalysis(source, await analysisFor(source, scannerVisionKey(env), telemetry, retryPlate || reclassify), { reclassify });
    // All callers, including cache hits and joined requests, must still possess
    // the live office permission and unchanged document at response time.
    await source.check();
    if (request.signal.aborted) fail('NETWORK');
    telemetry.stage('complete');
    return respond({ ok: true, analysis: scannerAnalysisForRequest(request, analysis, source.createdAt) });
  } catch (error) {
    const code = ERRORS[error?.code] ? error.code : 'NETWORK';
    const [status, message] = ERRORS[code];
    return respond({ ok: false, code, error: message }, status);
  }
}
