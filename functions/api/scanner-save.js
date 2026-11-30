import { hardenAPIResponse, readBoundedBytes, sameOriginRequest } from '../_shared/api-security.js';
import { inspectOfficeImage } from '../_shared/office-image.js';
import { verifyScannerDraftProof } from '../_shared/scanner-draft-proof.mjs';
import { linkScannerDraft, cleanupScannerLinks } from '../_shared/scanner-link.mjs';
import { onRequest as scannerRequest, openScannerScope, openScannerImage } from './scanner.js';
import { saveScannerAnalysis } from './scanner-analysis.js';
import { scannerAnalysisForRequest } from '../_shared/scanner-analysis-format.mjs';

const MAX_FILE = 5 * 1024 * 1024, MAX_BODY = 6 * 1024 * 1024;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value);
const fail = code => { throw Object.assign(Error(code), { code }); };
const ERRORS = {
  UNAUTHORIZED: [401, '다시 로그인해 주세요.'], FORBIDDEN: [403, '스캔 이미지 이용 권한을 확인해 주세요.'],
  INVALID_REQUEST: [400, '선택한 이미지와 분석 결과를 확인해 주세요.'], CONFLICT: [409, '이미지와 분석 결과가 변경되었습니다. 다시 분석해 주세요.'],
  DRAFT_EXPIRED: [409, '분석 결과의 유효 시간이 지났습니다. 다시 분석한 뒤 저장해 주세요.'],
  PAYLOAD_TOO_LARGE: [413, '스캔 이미지는 5MB 이하로 선택해 주세요.'], UNSUPPORTED_MEDIA_TYPE: [415, 'JPG·PNG·WebP 이미지를 확인해 주세요.'],
  SETUP_REQUIRED: [503, '스캔 이미지 저장 설정을 확인해 주세요.'], BUSY: [429, '처리 중인 이미지가 있습니다. 잠시 후 다시 시도해 주세요.'],
  NETWORK: [502, '저장 결과를 확인하지 못했습니다. 같은 이미지로 다시 저장해 주세요.'], METHOD_NOT_ALLOWED: [405, '지원하지 않는 요청 방식입니다.']
};
const json = (body, status = 200) => hardenAPIResponse(Response.json(body, { status }));
const digest = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(value => value.toString(16).padStart(2, '0')).join('');

export async function onRequest(context) {
  try {
    const { request, env } = context;
    if (request.method !== 'POST') fail('METHOD_NOT_ALLOWED');
    if (!sameOriginRequest(request) || request.headers.get('Content-Encoding') && request.headers.get('Content-Encoding') !== 'identity') fail('FORBIDDEN');
    if (new URL(request.url).search) fail('INVALID_REQUEST');
    const type = request.headers.get('Content-Type') || '';
    if (!/^multipart\/form-data(?:;|$)/i.test(type)) fail('UNSUPPORTED_MEDIA_TYPE');
    const bearer = request.headers.get('Authorization') || '';
    if (!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i.test(bearer) || bearer.length > 8200) fail('UNAUTHORIZED');
    const body = await readBoundedBytes(request, MAX_BODY);
    let form; try { form = await new Response(body, { headers: { 'Content-Type': type } }).formData(); } catch { fail('INVALID_REQUEST'); }
    const fields = ['companyId', 'requestId', 'file', 'proof'];
    if ([...form.keys()].length !== fields.length || fields.some(key => !form.has(key))) fail('INVALID_REQUEST');
    const companyId = form.get('companyId'), requestId = form.get('requestId'), proof = form.get('proof'), file = form.get('file');
    if (typeof companyId !== 'string' || !UUID.test(companyId) || typeof requestId !== 'string' || !UUID.test(requestId) || typeof proof !== 'string' || !proof || proof.length > 4096) fail('INVALID_REQUEST');
    if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function' || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) fail('UNSUPPORTED_MEDIA_TYPE');
    if (file.size < 1 || file.size > MAX_FILE) fail('PAYLOAD_TOO_LARGE');
    if (typeof file.name !== 'string' || !file.name.trim() || [...file.name].length > 180 || /[\u0000-\u001f\u007f/\\]/.test(file.name)) fail('INVALID_REQUEST');
    const bytes = new Uint8Array(await file.arrayBuffer()), info = inspectOfficeImage(bytes, file.type), sha256 = await digest(bytes);
    const scope = await openScannerScope(env, bearer.slice(7), companyId);
    const verified = await verifyScannerDraftProof(env, scope, proof, { requestId, sha256, width: info.width, height: info.height, mimeType: file.type });
    if (request.signal.aborted) fail('NETWORK');
    // Registration and performance-page-one originals are saved first. Their
    // vehicle slots are filled only by a later, explicitly selected transfer.
    // Page two keeps its established automatic-link behavior.
    let linkage = { status: 'not-applicable' };
    if (verified.analysis.documentType === 'performance-2') {
      try { linkage = await linkScannerDraft(env, scope, { requestId, source: verified.source, analysis: verified.analysis, bytes, filename: file.name }); }
      catch (error) { if (['FORBIDDEN', 'UNAUTHORIZED'].includes(error?.code)) throw error; linkage = { status: 'error' }; }
    }
    await scope.check();
    if (request.signal.aborted) fail('NETWORK');
    const original = new FormData(); original.append('action', 'upload'); original.append('companyId', companyId); original.append('requestId', requestId); original.append('file', file, file.name);
    const headers = new Headers(request.headers); headers.delete('Content-Type'); headers.delete('Content-Length');
    const forwarded = new Request(new URL('/api/scanner', request.url), { method: 'POST', headers, body: original, signal: request.signal });
    const response = await scannerRequest({ ...context, env, request: forwarded, ...(typeof context.waitUntil === 'function' ? { waitUntil: context.waitUntil.bind(context) } : {}) });
    if (!response.ok) return response;
    let ack; try { ack = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await readBoundedBytes(response, 65536))); } catch { fail('NETWORK'); }
    if (!plain(ack) || ack.ok !== true || ack.companyId !== companyId || !plain(ack.item) || !UUID.test(ack.item.id || '') || typeof ack.duplicate !== 'boolean' || ack.item.filename !== file.name || ack.item.mimeType !== file.type || ack.item.size !== bytes.length) fail('NETWORK');
    let analysis;
    try {
      const source = await openScannerImage(env, bearer.slice(7), { companyId, id: ack.item.id, revision: ack.item.revision });
      if (source.sha256 !== sha256) fail('CONFLICT');
      const { documentType, label, rotation, orientation, needsReview, plate, plateNeedsReview, plateStatus } = verified.analysis;
      const value = { documentType, label, rotation, orientation, needsReview };
      if (['registration', 'performance-1', 'performance-insurance'].includes(documentType)) Object.assign(value, { plate, plateNeedsReview, plateStatus });
      analysis = await saveScannerAnalysis(source, value);
    } catch (error) { if (['FORBIDDEN', 'UNAUTHORIZED'].includes(error?.code)) throw error; /* The original ACK remains durable; analysis can be retried explicitly. */ }
    await scope.check();
    if (typeof context.waitUntil === 'function') context.waitUntil(cleanupScannerLinks(env, scope));
    return json({ ...ack, ...(analysis ? { analysis: scannerAnalysisForRequest(request, analysis, ack.item.createdAt) } : {}), linkage });
  } catch (error) {
    const code = Object.hasOwn(ERRORS, error?.code) ? error.code : 'NETWORK', [status, message] = ERRORS[code];
    return json({ ok: false, code, error: message }, status);
  }
}
