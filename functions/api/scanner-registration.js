import { hardenAPIResponse, readBoundedBytes, sameOriginRequest } from '../_shared/api-security.js';
import { inspectOfficeImage } from '../_shared/office-image.js';
import { createServiceTelemetry } from '../_shared/service-telemetry.mjs';
import { extractScannerRegistration } from '../_shared/scanner-registration.mjs';
import { openScannerImage } from './scanner.js';
import { getScannerAnalysisRecord, saveScannerAnalysis, scannerVisionKey, readScannerVision } from './scanner-analysis.js';
import { scannerAnalysisForRequest } from '../_shared/scanner-analysis-format.mjs';

const MAX_FILE = 5 * 1024 * 1024, MAX_BODY = MAX_FILE + 65536, MAX_INFLIGHT = 2;
const pending = new Map();
const ERRORS = {
  UNAUTHORIZED: [401, '다시 로그인해 주세요.'],
  FORBIDDEN: [403, '스캔 문서 이용 권한을 확인해 주세요.'],
  INVALID_REQUEST: [400, '자동차등록증의 상단 30% 이미지를 확인해 주세요.'],
  CONFLICT: [409, '등록증 분류와 문서 방향을 확인한 뒤 다시 시도해 주세요.'],
  PAYLOAD_TOO_LARGE: [413, '상단 분석 이미지는 5MB 이하로 준비해 주세요.'],
  UNSUPPORTED_MEDIA_TYPE: [415, '분석 이미지를 확인한 뒤 다시 시도해 주세요.'],
  SETUP_REQUIRED: [503, '스캔 문서 분석 저장 기능을 확인해 주세요.'],
  NETWORK: [502, '등록증 분석 결과를 저장하지 못했습니다. 다시 시도해 주세요.'],
  OCR_SETUP_REQUIRED: [503, 'Google OCR 연결 설정을 확인해 주세요.'],
  OCR_RATE_LIMITED: [429, '분석 요청이 많습니다. 잠시 후 다시 시도해 주세요.'],
  OCR_UPSTREAM: [502, '차량번호를 분석하지 못했습니다. 다시 시도해 주세요.'],
  METHOD_NOT_ALLOWED: [405, '지원하지 않는 요청 방식입니다.']
};
const fail = code => { throw Object.assign(Error(code), { code }); };
const json = (body, status = 200) => hardenAPIResponse(Response.json(body, { status }));
const canReadPlate = analysis => analysis?.documentType === 'registration' && analysis.needsReview === false && analysis.orientation !== 'unknown';

async function classifyHeader(source, analysis, crop, key, telemetry, details) {
  const identity = [source.companyId, source.id, source.revision, source.sha256].join(':');
  if (pending.has(identity)) return pending.get(identity);
  if (pending.size >= MAX_INFLIGHT) fail('OCR_RATE_LIMITED');
  const task = (async () => {
    const original = details || await source.read();
    const swapped = analysis.rotation % 180 !== 0;
    const width = swapped ? original.height : original.width;
    const height = Math.max(1, Math.ceil((swapped ? original.width : original.height) * .3));
    if (crop.width !== width || crop.height !== height) fail('INVALID_REQUEST');
    let plate;
    try {
      plate = await readScannerVision(crop, key, telemetry, annotation => extractScannerRegistration(annotation, { width: crop.width, height: crop.height }));
    } catch (error) {
      if (error?.code === 'OCR_UPSTREAM') {
        await source.check();
        // Persist only the fixed failed state, so reload does not silently
        // repeat a paid header request. No provider message or OCR text enters SQL.
        await saveScannerAnalysis(source, {
          documentType: analysis.documentType, label: analysis.label,
          rotation: analysis.rotation, orientation: analysis.orientation, needsReview: analysis.needsReview,
          plate: null, plateNeedsReview: true, plateStatus: 'error'
        });
      }
      throw error;
    }
    await source.check();
    const stored = await saveScannerAnalysis(source, {
      documentType: analysis.documentType, label: analysis.label,
      rotation: analysis.rotation, orientation: analysis.orientation, needsReview: analysis.needsReview,
      plate: plate.plate, plateNeedsReview: plate.plateNeedsReview,
      plateStatus: plate.plate && !plate.plateNeedsReview ? 'ready' : 'review'
    });
    return stored;
  })();
  pending.set(identity, task);
  try { return await task; } finally { if (pending.get(identity) === task) pending.delete(identity); }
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
    const contentType = request.headers.get('Content-Type') || '';
    if (!/^multipart\/form-data(?:;|$)/i.test(contentType)) fail('UNSUPPORTED_MEDIA_TYPE');
    const bearer = request.headers.get('Authorization') || '';
    if (!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i.test(bearer) || bearer.length > 8200) fail('UNAUTHORIZED');
    const body = await readBoundedBytes(request, MAX_BODY);
    let form; try { form = await new Response(body, { headers: { 'Content-Type': contentType } }).formData(); } catch { fail('INVALID_REQUEST'); }
    const keys = ['companyId', 'id', 'revision', 'file'];
    if ([...form.keys()].length !== keys.length || keys.some(key => !form.has(key))) fail('INVALID_REQUEST');
    const revision = form.get('revision');
    if (typeof revision !== 'string' || !/^[1-9][0-9]{0,8}$/.test(revision)) fail('INVALID_REQUEST');
    const file = form.get('file');
    if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function' || file.type !== 'image/jpeg') fail('UNSUPPORTED_MEDIA_TYPE');
    if (file.size < 1 || file.size > MAX_FILE) fail('PAYLOAD_TOO_LARGE');
    const bytes = new Uint8Array(await file.arrayBuffer()), info = inspectOfficeImage(bytes, file.type);
    telemetry.stage('auth');
    const source = await openScannerImage(env, bearer.slice(7), { companyId: form.get('companyId'), id: form.get('id'), revision: Number(revision) });
    telemetry.authorized({ userId: source.actorId });
    const metadata = await getScannerAnalysisRecord(source), analysis = metadata.analysis;
    if (!canReadPlate(analysis)) fail('CONFLICT');
    // A persisted, confirmed result is reusable without reading or sending the
    // original again. Every caller still rechecks the live image permission.
    const result = analysis.plateStatus === 'ready' ? analysis : await classifyHeader(source, analysis, { bytes, ...info }, scannerVisionKey(env), telemetry, metadata.source);
    await source.check();
    if (request.signal.aborted) fail('NETWORK');
    telemetry.stage('complete');
    return respond({ ok: true, analysis: scannerAnalysisForRequest(request, result, source.createdAt) });
  } catch (error) {
    const code = Object.hasOwn(ERRORS, error?.code) ? error.code : 'NETWORK', [status, message] = ERRORS[code];
    return respond({ ok: false, code, error: message }, status);
  }
}
