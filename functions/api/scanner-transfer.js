import { hardenAPIResponse, readBoundedBytes, sameOriginRequest } from '../_shared/api-security.js';
import { isRegistrationPlate } from '../_shared/scanner-registration.mjs';
import { listScannerTransfers, transferScannerDocument } from '../_shared/scanner-transfer.mjs';
import { cleanupScannerLinks } from '../_shared/scanner-link.mjs';
import { openScannerScope } from './scanner.js';

const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i, ZERO = '00000000-0000-0000-0000-000000000000';
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value);
const exact = (value, keys) => plain(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const fail = code => { throw Object.assign(Error(code), { code }); };
const validUUID = value => typeof value === 'string' && value !== ZERO && UUID.test(value);
const validRevision = value => Number.isInteger(value) && value >= 1 && value < 2147483647;
const ERRORS = {
  UNAUTHORIZED: [401, '다시 로그인해 주세요.'], FORBIDDEN: [403, '스캔 문서 전송 권한을 확인해 주세요.'],
  INVALID_REQUEST: [400, '전송할 문서와 차량을 확인해 주세요.'], CONFLICT: [409, '문서 또는 차량이 변경되었습니다. 목록을 다시 확인해 주세요.'],
  BUSY: [429, '처리 중인 문서가 있습니다. 잠시 후 다시 시도해 주세요.'],
  NETWORK: [502, '전송 결과를 확인하지 못했습니다. 같은 문서로 다시 시도해 주세요.'],
  SETUP_REQUIRED: [503, '스캔 문서 전송 설정을 확인해 주세요.'], PAYLOAD_TOO_LARGE: [413, '한 번에 조회할 문서 수를 확인해 주세요.'],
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
    try { body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await readBoundedBytes(request, 16384))); }
    catch (error) { if (error?.code === 'PAYLOAD_TOO_LARGE') throw error; fail('INVALID_REQUEST'); }
    if (!plain(body) || !validUUID(body.companyId)) fail('INVALID_REQUEST');
    let input;
    if (body.action === 'list') {
      if (!exact(body, ['action', 'companyId', 'items']) || !Array.isArray(body.items) || body.items.length > 30) fail('INVALID_REQUEST');
      const seen = new Set();
      input = body.items.map(item => {
        if (!exact(item, ['id', 'revision']) || !validUUID(item.id) || !validRevision(item.revision) || seen.has(item.id.toLowerCase())) fail('INVALID_REQUEST');
        seen.add(item.id.toLowerCase()); return { id: item.id.toLowerCase(), revision: item.revision };
      });
    } else if (body.action === 'transfer') {
      if (!exact(body, ['action', 'companyId', 'id', 'revision', 'requestId', 'targetOwnerId', 'carId', 'documentType', 'plate']) || !validUUID(body.id) || !validUUID(body.requestId) || !validUUID(body.targetOwnerId) || !validRevision(body.revision) || typeof body.carId !== 'string' || !body.carId || body.carId.length > 200 || /[\u0000-\u001f\u007f]/u.test(body.carId) || !['registration', 'performance-1'].includes(body.documentType) || !isRegistrationPlate(body.plate)) fail('INVALID_REQUEST');
      input = Object.fromEntries(['id', 'revision', 'requestId', 'targetOwnerId', 'carId', 'documentType', 'plate'].map(key => [key, ['id', 'requestId', 'targetOwnerId'].includes(key) ? body[key].toLowerCase() : body[key]]));
    } else fail('INVALID_REQUEST');
    const jwt = authorization.slice(7), scope = await openScannerScope(env, jwt, body.companyId.toLowerCase());
    if (request.signal.aborted) fail('NETWORK');
    const value = body.action === 'list' ? await listScannerTransfers(env, scope, input) : await transferScannerDocument(env, jwt, scope, input);
    await scope.check();
    if (request.signal.aborted) fail('NETWORK');
    if (body.action === 'transfer' && typeof context.waitUntil === 'function') context.waitUntil(cleanupScannerLinks(env, scope));
    return json(value);
  } catch (error) {
    const code = Object.hasOwn(ERRORS, error?.code) ? error.code : 'NETWORK', [status, errorMessage] = ERRORS[code];
    return json({ ok: false, code, error: errorMessage }, status);
  }
}
