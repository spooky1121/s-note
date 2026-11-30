import { hardenAPIResponse, readBoundedBytes, sameOriginRequest } from '../_shared/api-security.js';
import { isRegistrationPlate } from '../_shared/scanner-registration.mjs';
import { openDealerScannerScope, dealerScannerCandidates, importDealerScannerDocument, cleanupDealerScannerDocuments } from '../_shared/dealer-scanner-documents.mjs';

const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i, ZERO = '00000000-0000-0000-0000-000000000000';
const GROUPS = Object.freeze({ registration: 'registration', 'performance-1': 'inspection1', 'performance-2': 'inspection2' });
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value);
const exact = (value, keys) => plain(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const uuid = value => typeof value === 'string' && value !== ZERO && UUID.test(value);
const fail = code => { throw Object.assign(Error(code), { code }); };
const ERRORS = {
  UNAUTHORIZED: [401, '다시 로그인해 주세요.'], FORBIDDEN: [403, '본인 차량의 서류 가져오기 권한을 확인해 주세요.'],
  INVALID_REQUEST: [400, '차량과 가져올 서류를 확인해 주세요.'], CONFLICT: [409, '차량 또는 서류가 변경되었습니다. 다시 확인해 주세요.'],
  BUSY: [429, '처리 중인 서류가 있습니다. 잠시 후 다시 시도해 주세요.'],
  NETWORK: [502, '서류를 가져온 결과를 확인하지 못했습니다. 같은 서류로 다시 시도해 주세요.'],
  SETUP_REQUIRED: [503, '차량 서류 가져오기 설정을 확인해 주세요.'], PAYLOAD_TOO_LARGE: [413, '요청 크기를 확인해 주세요.'],
  UNSUPPORTED_MEDIA_TYPE: [415, '지원하는 요청 형식을 확인해 주세요.'], METHOD_NOT_ALLOWED: [405, '지원하지 않는 요청 방식입니다.']
};
const json = (body, status = 200) => hardenAPIResponse(Response.json(body, { status }));

export async function onRequest(context) {
  try {
    const { request, env } = context;
    if (request.method !== 'POST') fail('METHOD_NOT_ALLOWED');
    if (!sameOriginRequest(request) || request.headers.get('Content-Encoding') && request.headers.get('Content-Encoding') !== 'identity') fail('FORBIDDEN');
    if (new URL(request.url).search) fail('INVALID_REQUEST');
    if ((request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase() !== 'application/json') fail('UNSUPPORTED_MEDIA_TYPE');
    const authorization = request.headers.get('Authorization') || '';
    if (!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i.test(authorization) || authorization.length > 8200) fail('UNAUTHORIZED');
    let body;
    try { body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await readBoundedBytes(request, 8192))); }
    catch (error) { if (error?.code === 'PAYLOAD_TOO_LARGE') throw error; fail('INVALID_REQUEST'); }
    if (!plain(body) || !uuid(body.companyId) || typeof body.carId !== 'string' || !body.carId.trim() || ['.', '..'].includes(body.carId) || body.carId.length > 200 || /[\u0000-\u001f\u007f]/u.test(body.carId) || !isRegistrationPlate(body.plate)) fail('INVALID_REQUEST');
    let input;
    if (body.action === 'candidates') {
      if (!exact(body, ['action', 'companyId', 'carId', 'plate'])) fail('INVALID_REQUEST');
      input = { carId: body.carId, plate: body.plate };
    } else if (body.action === 'import') {
      if (!exact(body, ['action', 'companyId', 'carId', 'plate', 'requestId', 'id', 'revision', 'documentType', 'group']) || !uuid(body.requestId) || !uuid(body.id) || !Number.isInteger(body.revision) || body.revision < 1 || body.revision >= 2147483647 || !Object.hasOwn(GROUPS, body.documentType) || body.group !== GROUPS[body.documentType]) fail('INVALID_REQUEST');
      input = { requestId: body.requestId.toLowerCase(), carId: body.carId, plate: body.plate, id: body.id.toLowerCase(), revision: body.revision, documentType: body.documentType, group: body.group };
    } else fail('INVALID_REQUEST');
    const scope = await openDealerScannerScope(env, authorization.slice(7), body.companyId.toLowerCase());
    if (request.signal.aborted) fail('NETWORK');
    const value = body.action === 'candidates' ? await dealerScannerCandidates(env, scope, input) : await importDealerScannerDocument(env, scope, input);
    await scope.check();
    if (request.signal.aborted) fail('NETWORK');
    if (body.action === 'import' && typeof context.waitUntil === 'function') context.waitUntil(cleanupDealerScannerDocuments(env, scope));
    return json(value);
  } catch (error) {
    const code = Object.hasOwn(ERRORS, error?.code) ? error.code : 'NETWORK', [status, errorMessage] = ERRORS[code];
    return json({ ok: false, code, error: errorMessage }, status);
  }
}
