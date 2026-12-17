/** Separate purchase attestation. Customer details are encrypted on the server;
 * vehicle, sales-customer and accounting records are never changed here. */
import { sameOriginRequest } from '../_shared/api-security.js';
import { inspectConfiguration, configuration, invitationOrigin, publicOriginMatches, sameOrigin, json, errorResponse,
  fail, object, whitelist, phone, token, uuid, signature, boundedJson,
  randomToken, sha, hmac, randomCode, rpc, fetchJson, auth, sendMessage, getResidentEncryptionKeys } from './customer-intake.js';
import { PHOTO_LIMIT, hasPhotoHeader } from '../_shared/intake-limits.mjs';
import { PURCHASE_SLOTS, sealPurchasePhotos, openPurchasePhoto } from '../_shared/purchase-photos.mjs';

const LEGACY_FLOW = 'purchase-v1';
const FLOW = 'purchase-v2';
const CUSTOMER_POLICY_VERSION = 'purchase-owner-split-v1';
// 2026-12-17: personal owners give a resident number and skip the tax notice; sole proprietors give
// both numbers and confirm the notice. 2026-12-09 records stay readable exactly as signed.
const TAX_NOTICE_VERSION = '2026-12-17';
const PREVIOUS_TAX_NOTICE_VERSION = '2026-12-09';
const FLOWS = new Set([LEGACY_FLOW, FLOW]);
const MAX_WON = 1000000000000;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const STATUSES = new Set(['pending', 'completed', 'revoked', 'expired']);
const DELIVERIES = new Set(['pending', 'sent', 'failed', 'unknown']);
const ACTIONS = Object.freeze({
  create: ['requestId', 'customerName', 'plate', 'amountWon', 'phone'],
  list: ['status', 'cursor', 'archived'], read: ['id'], 'read-document': ['id', 'slot'], revoke: ['id'],
  trash: ['id', 'expectedVersion'], restore: ['id', 'expectedVersion'],
  info: ['token'], 'send-code': ['token', 'phone'], verify: ['token', 'challengeId', 'code'],
  submit: ['token', 'session', 'submissionId', 'vehicleConfirmed', 'amountConfirmed', 'consent', 'signature', 'identityConsent', 'customer', 'documents']
});
function origin(request, config) {
  if (!sameOriginRequest(request)) fail('ORIGIN_NOT_ALLOWED');
  sameOrigin(request, config);
}
function failure(error) {
  if (error?.code === 'ARCHIVE_CONFLICT') return json({ code: 'CONFLICT', error: '자료 상태가 변경되었습니다. 목록을 새로 확인해 주세요.' }, 409);
  if (error?.code === 'CUSTOMER_FORM_UPDATED') return json({ code: 'CUSTOMER_FORM_UPDATED', error: '고객 입력 양식이 변경되었습니다. 받으신 문자의 원래 링크를 다시 열어 처음부터 입력해 주세요.' }, 409);
  if (error?.code === 'BANK_HOLDER_MISMATCH') return json({ code: 'BANK_HOLDER_MISMATCH', error: '차량 소유주와 동일한 명의의 수령 계좌를 입력해 주세요.' }, 400);
  if (error?.code === 'CUSTOMER_DATA_UNAVAILABLE') return json({ code: 'CUSTOMER_DATA_UNAVAILABLE', error: '고객정보 암호화 설정을 확인해 주세요. 담당자에게 문의해 주세요.' }, 503);
  if (error?.code === 'REQUEST_REUSED') return json({ code: 'REQUEST_REUSED', error: '이미 사용한 요청번호의 내용이 달라졌습니다. 새 요청으로 다시 확인해 주세요.' }, 409);
  return errorResponse(error);
}
// Only the new creation operation adds an idempotency-conflict code. Keep the
// existing sales RPC helper and its error behavior unchanged.
async function createRequest(config, args, jwt, version) {
  let result;
  try { result = await fetchJson(`${config.supabase}/rest/v1/rpc/${version === FLOW ? 'snote_purchase_create_v2' : 'snote_purchase_create'}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', apikey: config.publishable, Authorization: `Bearer ${jwt}` }, body: JSON.stringify(args)
  }, 15000); } catch { fail('UPSTREAM_ERROR'); }
  const { response, data } = result;
  if (!response.ok) {
    if (['PGRST202', 'PGRST204', '42P01', '42703', '42883'].includes(data?.code)) fail('DB_SETUP_REQUIRED');
    if (response.status === 401) fail('UNAUTHORIZED');
    if (response.status === 403) fail('FORBIDDEN');
    fail('UPSTREAM_ERROR');
  }
  if (data?.ok === false) {
    if (data.code === 'REQUEST_REUSED') fail('REQUEST_REUSED');
    fail(['FORBIDDEN', 'RATE_LIMITED', 'VALIDATION_ERROR'].includes(data.code) ? data.code : 'UPSTREAM_ERROR', data.retryAfter);
  }
  return requireOk(data);
}
function plain(value, maximum, required = true) {
  if (typeof value !== 'string' || /[\u0000-\u001f\u007f]/.test(value)) fail('VALIDATION_ERROR');
  const normalized = value.normalize('NFC').trim();
  if ((required && !normalized) || normalized.length > maximum) fail('VALIDATION_ERROR');
  return normalized;
}
function plate(value) {
  const raw = plain(value, 60), result = raw.normalize('NFKC').toUpperCase().replace(/[\s-]/g, '');
  if (!/^[A-Z0-9가-힣]{4,20}$/.test(result) || !/[0-9]/.test(result)) fail('VALIDATION_ERROR');
  return result;
}
function amount(value) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > MAX_WON) fail('VALIDATION_ERROR');
  return value;
}
function snapshot(value, upstream = false) {
  try {
    whitelist(value, ['customerName', 'plate', 'amountWon', 'phone']);
    return { customerName: plain(value.customerName, 60), plate: plate(value.plate), amountWon: amount(value.amountWon), phone: phone(value.phone) };
  } catch (error) { if (upstream) fail('UPSTREAM_ERROR'); throw error; }
}
const CUSTOMER_FIELDS = ['ownerName', 'companyName', 'identityKind', 'identityNumber', 'addressBase', 'addressDetail', 'bankName', 'bankAccount', 'bankHolder'];
const POLICY_FIELDS = ['ownerType', 'taxNoticeVersion', 'taxAcknowledgements'];
const VEHICLE_DETAIL_FIELDS = ['carYear', 'carMileageKm', 'carColor'];
const TAX_ACKNOWLEDGEMENTS = ['issuance', 'exceptions', 'penalties'];
function residentNumber(value) {
  const digits = plain(value, 20).replace('-', '');
  if (!/^\d{13}$/.test(digits) || !/^[1-8]$/.test(digits[6])) fail('VALIDATION_ERROR');
  const year = Number(digits.slice(0, 2)) + ('1256'.includes(digits[6]) ? 1900 : 2000), month = Number(digits.slice(2, 4)), day = Number(digits.slice(4, 6));
  const birth = new Date(Date.UTC(year, month - 1, day)), now = new Date(Date.now() + 9 * 3600000);
  if (birth.getUTCFullYear() !== year || birth.getUTCMonth() !== month - 1 || birth.getUTCDate() !== day || birth.getTime() > Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())) fail('VALIDATION_ERROR');
  return digits;
}
function businessNumber(value) {
  const digits = plain(value, 20).replace(/[- ]/g, '');
  if (!/^\d{10}$/.test(digits) || /^0+$/.test(digits)) fail('VALIDATION_ERROR');
  const numbers = [...digits].map(Number), weights = [1, 3, 7, 1, 3, 7, 1, 3, 5];
  const sum = weights.reduce((total, weight, index) => total + weight * numbers[index], 0) + Math.floor(numbers[8] * 5 / 10);
  if ((10 - sum % 10) % 10 !== numbers[9]) fail('VALIDATION_ERROR');
  return digits;
}
function customerBase(value, { fields = CUSTOMER_FIELDS, holderLimit = 60, companyRequired } = {}) {
  whitelist(value, fields);
  if (!['resident', 'business'].includes(value.identityKind)) fail('VALIDATION_ERROR');
  const bankAccount = plain(value.bankAccount, 80).normalize('NFKC').replace(/[ -]/g, '');
  if (!/^\d{6,32}$/.test(bankAccount)) fail('VALIDATION_ERROR');
  return { ownerName: plain(value.ownerName, 60), companyName: plain(value.companyName ?? '', 100, companyRequired ?? value.identityKind === 'business'),
    identityKind: value.identityKind, identityNumber: value.identityKind === 'resident' ? residentNumber(value.identityNumber) : businessNumber(value.identityNumber),
    addressBase: plain(value.addressBase, 240), addressDetail: plain(value.addressDetail ?? '', 240, false),
    bankName: plain(value.bankName, 80), bankAccount, bankHolder: plain(value.bankHolder, holderLimit) };
}
function ownerComparison(value) { return value.normalize('NFKC').normalize('NFC').replace(/\p{White_Space}/gu, ''); }
function customerVehicleDetails(value) {
  // Append only provided keys, in this order. Older signed profiles must keep
  // their exact canonical JSON/HMAC; explicit blanks are not legacy absence.
  const details = {};
  if (Object.hasOwn(value, 'carYear')) {
    const year = plain(value.carYear, 7, false);
    if (year && (!/^[0-9]{4}(?:-(?:0[1-9]|1[0-2]))?$/.test(year) || Number(year.slice(0, 4)) < 1970 || Number(year.slice(0, 4)) > 2035)) fail('VALIDATION_ERROR');
    details.carYear = year;
  }
  if (Object.hasOwn(value, 'carMileageKm')) {
    const mileage = value.carMileageKm;
    if (mileage !== null && (typeof mileage !== 'number' || !Number.isInteger(mileage) || mileage < 0 || mileage > 9999999)) fail('VALIDATION_ERROR');
    details.carMileageKm = mileage;
  }
  if (Object.hasOwn(value, 'carColor')) details.carColor = plain(value.carColor, 60, false);
  return details;
}
function customer(value) {
  const fields = [...CUSTOMER_FIELDS, ...POLICY_FIELDS, 'carModel', ...VEHICLE_DETAIL_FIELDS];
  if (!object(value)) fail('VALIDATION_ERROR');
  if (value.taxNoticeVersion === PREVIOUS_TAX_NOTICE_VERSION) return { value: previousCustomer(value, fields), current: false };
  whitelist(value, [...fields, 'residentNumber']);
  if (!POLICY_FIELDS.every(key => Object.hasOwn(value, key)) || value.taxNoticeVersion !== TAX_NOTICE_VERSION) fail('CUSTOMER_FORM_UPDATED');
  if (!['personal', 'sole_business', 'corporation'].includes(value.ownerType)) fail('VALIDATION_ERROR');
  const business = value.ownerType !== 'personal';
  if (value.identityKind !== (business ? 'business' : 'resident')) fail('VALIDATION_ERROR');
  // The tax notice applies only to business owners; a personal owner sends no acknowledgement at all.
  if (business) {
    whitelist(value.taxAcknowledgements, TAX_ACKNOWLEDGEMENTS);
    if (!TAX_ACKNOWLEDGEMENTS.every(key => value.taxAcknowledgements[key] === true)) fail('VALIDATION_ERROR');
  } else if (value.taxAcknowledgements !== null) fail('VALIDATION_ERROR');
  if ((value.ownerType === 'sole_business') !== Object.hasOwn(value, 'residentNumber')) fail('VALIDATION_ERROR');
  const base = customerBase({ ...value, companyName: value.companyName ?? '' }, { fields: [...fields, 'residentNumber'], holderLimit: 100, companyRequired: value.ownerType === 'corporation' });
  if (value.ownerType === 'personal' && base.companyName) fail('VALIDATION_ERROR');
  const legalOwner = value.ownerType === 'corporation' ? base.companyName : base.ownerName;
  if (ownerComparison(base.bankHolder) !== ownerComparison(legalOwner)) fail('BANK_HOLDER_MISMATCH');
  return { value: { ...base, ownerType: value.ownerType, taxNoticeVersion: TAX_NOTICE_VERSION,
    taxAcknowledgements: business ? { issuance: true, exceptions: true, penalties: true } : null,
    ...(value.ownerType === 'sole_business' ? { residentNumber: residentNumber(value.residentNumber) } : {}),
    ...(Object.hasOwn(value, 'carModel') ? { carModel: plain(value.carModel, 200) } : {}), ...customerVehicleDetails(value) }, current: true };
}
// The 2026-12-09 form: every owner confirmed the tax notice and gave one identity number. Kept byte-for-byte for stored evidence.
function previousCustomer(value, fields) {
  whitelist(value, fields);
  if (!POLICY_FIELDS.every(key => Object.hasOwn(value, key))) fail('CUSTOMER_FORM_UPDATED');
  if (!['personal', 'sole_business', 'corporation'].includes(value.ownerType)) fail('VALIDATION_ERROR');
  whitelist(value.taxAcknowledgements, TAX_ACKNOWLEDGEMENTS);
  if (!TAX_ACKNOWLEDGEMENTS.every(key => value.taxAcknowledgements[key] === true)) fail('VALIDATION_ERROR');
  if (value.identityKind !== (value.ownerType === 'personal' ? 'resident' : 'business')) fail('VALIDATION_ERROR');
  const base = customerBase(value, { fields, holderLimit: 100 });
  const legalOwner = value.ownerType === 'corporation' ? base.companyName : base.ownerName;
  if (ownerComparison(base.bankHolder) !== ownerComparison(legalOwner)) fail('BANK_HOLDER_MISMATCH');
  return { ...base, ownerType: value.ownerType, taxNoticeVersion: PREVIOUS_TAX_NOTICE_VERSION,
    taxAcknowledgements: { issuance: true, exceptions: true, penalties: true },
    ...(Object.hasOwn(value, 'carModel') ? { carModel: plain(value.carModel, 200) } : {}), ...customerVehicleDetails(value) };
}
function customerCandidate(value) {
  if (!object(value)) fail('VALIDATION_ERROR');
  // Keep the exact old canonical field order and values. It is used only for
  // old completed evidence and its atomic exact retry, never a pending submit.
  const legacy = !POLICY_FIELDS.some(key => Object.hasOwn(value, key));
  const parsed = legacy ? { value: customerBase(value), current: false } : customer(value);
  return { value: parsed.value, legacy, current: parsed.current, hasCarModel: Object.hasOwn(value, 'carModel') };
}
function flow(value) { if (value == null) return LEGACY_FLOW; if (!FLOWS.has(value)) fail('UPSTREAM_ERROR'); return value; }
function hex(bytes) { return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join(''); }
function unhex(value) { return Uint8Array.from(value.match(/../g), pair => Number.parseInt(pair, 16)); }
function customerAad(tokenHash) { if (!/^[a-f0-9]{64}$/.test(tokenHash || '')) fail('UPSTREAM_ERROR'); return new TextEncoder().encode(`snote-purchase-customer:v2:${tokenHash}`); }
async function customerKey(raw, usage) {
  // Keep the purchase-customer encryption domain separate from legacy resident
  // number encryption, even when both use the same existing server key source.
  const material = await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new TextEncoder().encode('snote-purchase-customer:v2:hkdf-salt'),
    info: new TextEncoder().encode('snote-purchase-customer:v2:aes-256-gcm') }, material, { name: 'AES-GCM', length: 256 }, false, [usage]);
}
async function customerDigest(config, value) { return hmac(config.otpSecret, `snote-purchase-customer:v2:${JSON.stringify(value)}`); }
async function encryptCustomer(keys, tokenHash, value) {
  if (!keys?.key) fail('CUSTOMER_DATA_UNAVAILABLE');
  const iv = crypto.getRandomValues(new Uint8Array(12)), plaintext = new TextEncoder().encode(JSON.stringify(value));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: customerAad(tokenHash), tagLength: 128 }, await customerKey(keys.key, 'encrypt'), plaintext);
  const envelope = `spc2.${hex(iv)}.${hex(new Uint8Array(encrypted))}`;
  if (envelope.length > 16384) fail('VALIDATION_ERROR'); return envelope;
}
async function decryptCustomer(keys, config, value, expectedPhone) {
  if (!keys?.keys?.length) fail('CUSTOMER_DATA_UNAVAILABLE');
  const envelope = value.customerCipher;
  if (typeof envelope !== 'string' || envelope.length > 16384 || !/^spc2\.[a-f0-9]{24}\.(?:[a-f0-9]{2}){16,8160}$/.test(envelope) || !/^[a-f0-9]{64}$/.test(value.customerHash || '')) fail('UPSTREAM_ERROR');
  const [, iv, ciphertext] = envelope.split('.'), aad = customerAad(value.tokenHash);
  for (const candidate of keys.keys) {
    try {
      const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unhex(iv), additionalData: aad, tagLength: 128 }, await customerKey(candidate, 'decrypt'), unhex(ciphertext));
      const parsed = customerCandidate(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plaintext))).value;
      if (await customerDigest(config, parsed) !== value.customerHash) continue;
      // A sole proprietor's extra resident number is verified inside the HMAC above but never leaves the server.
      const { residentNumber, ...shown } = parsed;
      return { ...shown, ...(residentNumber ? { residentNumberOnFile: true } : {}), phone: expectedPhone };
    } catch { /* Bounded existing key candidates only; never expose partial PII. */ }
  }
  fail('UPSTREAM_ERROR');
}
function date(value, nullable = false) {
  if (nullable && value == null) return null;
  if (typeof value !== 'string' || value.length > 64 || !Number.isFinite(Date.parse(value))) fail('UPSTREAM_ERROR');
  return value;
}
function id(value) { if (typeof value !== 'string' || !UUID.test(value)) fail('UPSTREAM_ERROR'); return value; }
function label(value) { if (typeof value !== 'string' || value.length > 200 || /[\u0000-\u001f\u007f]/.test(value)) fail('UPSTREAM_ERROR'); return value; }
function status(value) { if (!STATUSES.has(value)) fail('UPSTREAM_ERROR'); return value; }
function deliveryStatus(value) { if (!DELIVERIES.has(value)) fail('UPSTREAM_ERROR'); return value; }
function requestInfo(value) {
  if (!object(value)) fail('UPSTREAM_ERROR');
  return { id: id(value.id), status: status(value.status), deliveryStatus: deliveryStatus(value.deliveryStatus),
    expiresAt: date(value.expiresAt), companyName: label(value.companyName), ownerName: label(value.ownerName), flowVersion: flow(value.flowVersion) };
}
function record(value, detail = false) {
  if (!object(value)) fail('UPSTREAM_ERROR');
  const fields = snapshot(Object.fromEntries(['customerName', 'plate', 'amountWon', 'phone'].map(key => [key, value[key]])), true);
  const safe = { id: id(value.id), requestId: id(value.requestId), ...fields,
    status: status(value.status), deliveryStatus: deliveryStatus(value.deliveryStatus),
    companyName: label(value.companyName), ownerName: label(value.ownerName), createdAt: date(value.createdAt),
    expiresAt: date(value.expiresAt), submittedAt: date(value.submittedAt, true), revokedAt: date(value.revokedAt, true),
    flowVersion: flow(value.flowVersion ?? value.consentVersion),
    consentVersion: value.consentVersion == null ? null : FLOWS.has(value.consentVersion) ? value.consentVersion : fail('UPSTREAM_ERROR'),
    archivedAt: date(value.archivedAt, true), archiveVersion: archiveVersion(value.archiveVersion === undefined ? 0 : value.archiveVersion, true) };
  if (safe.status === 'completed' && (!safe.submittedAt || !FLOWS.has(safe.consentVersion) || safe.consentVersion !== safe.flowVersion)) fail('UPSTREAM_ERROR');
  if (detail) {
    try { safe.signature = signature(value.signature); } catch { fail('UPSTREAM_ERROR'); }
    const proof = value.proof;
    if (!object(proof) || proof.version !== 1 || proof.purpose !== 'purchase_confirmation' || proof.consentVersion !== safe.consentVersion ||
      typeof proof.snapshotHash !== 'string' || !/^[a-f0-9]{64}$/.test(proof.snapshotHash)) fail('UPSTREAM_ERROR');
    safe.proof = { version: 1, purpose: 'purchase_confirmation', consentVersion: safe.consentVersion, snapshotHash: proof.snapshotHash,
      verifiedAt: date(proof.verifiedAt), signedAt: date(proof.signedAt), submissionId: id(proof.submissionId) };
  }
  return safe;
}
function documentContext(value) {
  whitelist(value, ['company', 'vehicle', 'dealer']);
  const companyFields = ['name', 'business_number', 'representative_name', 'business_phone', 'business_address', 'business_address_detail'];
  const vehicleFields = ['plate', 'model', 'make', 'year', 'km', 'vin', 'color', 'vehicleType'];
  whitelist(value.company, companyFields); whitelist(value.vehicle, vehicleFields);
  const clean = (source, fields) => Object.fromEntries(fields.map(key => [key, plain(source[key] == null ? '' : typeof source[key] === 'number' && Number.isFinite(source[key]) ? String(source[key]) : source[key], 300, false)]));
  const context = { company: clean(value.company, companyFields), vehicle: clean(value.vehicle, vehicleFields) };
  if (Object.hasOwn(value, 'dealer')) {
    whitelist(value.dealer, ['phone']);
    const number = plain(value.dealer.phone, 11, false);
    if (number && !/^(?:010\d{8}|01[16789]\d{7,8})$/.test(number)) fail('VALIDATION_ERROR');
    context.dealer = { phone: number };
  }
  return context;
}
function info(value) {
  if (!object(value) || value.ok !== true) fail('UPSTREAM_ERROR');
  const masked = label(value.phoneMasked);
  if (!masked.includes('*') || /\d{7}/.test(masked.replace(/[- ]/g, ''))) fail('UPSTREAM_ERROR');
  const safe = { ok: true, status: status(value.status), companyName: label(value.companyName), ownerName: label(value.ownerName),
    phoneMasked: masked, expiresAt: date(value.expiresAt), flowVersion: flow(value.flowVersion) };
  if (safe.flowVersion === FLOW) safe.customerPolicyVersion = CUSTOMER_POLICY_VERSION;
  if (value.submittedAt != null) safe.submittedAt = date(value.submittedAt);
  return safe;
}
function requireOk(value) { if (!object(value) || value.ok !== true) fail('UPSTREAM_ERROR'); return value; }
function archiveVersion(value, upstream = false) {
  if (!Number.isInteger(value) || value < 0 || value > 2147483647) fail(upstream ? 'UPSTREAM_ERROR' : 'VALIDATION_ERROR');
  return value;
}
async function archiveRequest(config, args, jwt) {
  let result;
  try { result = await fetchJson(`${config.supabase}/rest/v1/rpc/snote_purchase_archive`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', apikey: config.publishable, Authorization: `Bearer ${jwt}` }, body: JSON.stringify(args)
  }, 15000); } catch { fail('UPSTREAM_ERROR'); }
  const { response, data } = result;
  if (!response.ok) {
    if (['PGRST202', 'PGRST204', '42P01', '42703', '42883'].includes(data?.code)) fail('DB_SETUP_REQUIRED');
    if (response.status === 401) fail('UNAUTHORIZED');
    if (response.status === 403) fail('FORBIDDEN');
    fail('UPSTREAM_ERROR');
  }
  if (data?.ok === false) {
    if (data.code === 'CONFLICT') fail('ARCHIVE_CONFLICT');
    fail(['FORBIDDEN', 'VALIDATION_ERROR'].includes(data.code) ? data.code : 'UPSTREAM_ERROR');
  }
  return requireOk(data);
}
async function markDelivery(config, requestId, kind, challengeId, next) {
  requireOk(await rpc(config, 'snote_purchase_delivery', { p_id: requestId, p_kind: kind, p_challenge_id: challengeId, p_status: next }));
}
async function perform(request, config, body, env) {
  if (!object(body) || typeof body.action !== 'string' || !Object.hasOwn(ACTIONS, body.action)) fail('INVALID_REQUEST');
  if (body.flowVersion !== undefined && !FLOWS.has(body.flowVersion)) fail('INVALID_REQUEST');
  const action = body.action;
  whitelist(body, ['action', 'flowVersion', ...ACTIONS[action]]);
  const jwt = ['create', 'list', 'read', 'read-document', 'revoke', 'trash', 'restore'].includes(action) ? auth(request) : undefined;
  if (action === 'read-document') {
    // Owner-scoped: the SQL function re-runs read_v2 authorization. 'list' names the stored slots only.
    const requested = uuid(body.id), slot = body.slot;
    if (slot !== 'list' && !PURCHASE_SLOTS.includes(slot)) fail('VALIDATION_ERROR');
    const data = requireOk(await rpc(config, 'snote_purchase_read_document', { p_id: requested, p_slot: slot }, jwt));
    if (slot === 'list') {
      if (!Array.isArray(data.slots) || data.slots.some(item => !PURCHASE_SLOTS.includes(item))) fail('UPSTREAM_ERROR');
      return { ok: true, slots: data.slots };
    }
    if (data.slot !== slot || typeof data.ciphertext !== 'string') fail('UPSTREAM_ERROR');
    const keys = await getResidentEncryptionKeys(env); if (!keys?.keys?.length) fail('CUSTOMER_DATA_UNAVAILABLE');
    let image; try { image = await openPurchasePhoto(data.ciphertext, data.tokenHash, slot, keys.keys); } catch { fail('UPSTREAM_ERROR'); }
    return { ok: true, slot, image };
  }
  if (action === 'create') {
    const version = body.flowVersion ?? LEGACY_FLOW;
    if (version === FLOW && !(await getResidentEncryptionKeys(env)).key) fail('CUSTOMER_DATA_UNAVAILABLE');
    const requestId = uuid(body.requestId), immutable = snapshot(Object.fromEntries(['customerName', 'plate', 'amountWon', 'phone'].map(key => [key, body[key]])));
    const rawToken = randomToken();
    const data = await createRequest(config, { p_request_id: requestId, p_token_hash: await sha(rawToken), p_snapshot: immutable }, jwt, version);
    if (typeof data.created !== 'boolean') fail('UPSTREAM_ERROR');
    const details = requestInfo(data);
    if (details.flowVersion !== version) fail('UPSTREAM_ERROR');
    // Idempotent creation never reissues the raw token or resends an invitation.
    if (!data.created) return { ok: true, created: false, request: details };
    const link = `${invitationOrigin(request, config)}/purchase-confirmation.html#${rawToken}`;
    const outcome = await sendMessage(config, immutable.phone,
      `[S-NOTE] 차량 매입 확인 안내\n${details.companyName}\n${version === FLOW ? '1. 휴대전화 인증\n2. 소유주 정보 입력\n3. 세금계산서 안내 확인\n4. 차량대금 수령계좌 입력\n5. 서명 및 개인정보 수집 동의\n6. 완료' : '휴대전화 확인 후 매입 내용을 확인하고 서명해 주세요.'}\n${link}\n24시간 이내 사용 가능합니다.`, true);
    let sent = outcome.status;
    try { await markDelivery(config, details.id, 'invitation', null, sent); } catch { sent = 'unknown'; }
    return { ok: true, created: true, request: { ...details, deliveryStatus: sent }, link,
      ...(sent === 'failed' ? { deliveryFailure: outcome.failure } : {}),
      ...(sent === 'sent' ? {} : { warning: sent === 'failed' ? '안내 문자가 접수되지 않았습니다. 링크를 직접 전달하거나 발송 상태를 확인해 주세요.' : '문자 접수 여부를 확인하지 못했습니다. 자동 재전송하지 않습니다. 발송 상태를 먼저 확인해 주세요.' }) };
  }
  if (action === 'list') {
    const requested = body.status === undefined ? 'completed' : body.status;
    if (!['all', 'completed', 'pending'].includes(requested)) fail('VALIDATION_ERROR');
    const cursor = body.cursor == null ? null : uuid(body.cursor);
    const archived = body.archived === undefined ? false : body.archived;
    if (typeof archived !== 'boolean') fail('VALIDATION_ERROR');
    const data = requireOk(await rpc(config, 'snote_purchase_list_archive', { p_status: requested, p_cursor: cursor, p_archived: archived }, jwt));
    if (!Array.isArray(data.records) || data.records.length > 50) fail('UPSTREAM_ERROR');
    const records = data.records.map(value => record(value));
    if (records.some(value => (value.archivedAt !== null) !== archived)) fail('UPSTREAM_ERROR');
    return { ok: true, archived, records, nextCursor: data.nextCursor == null ? null : id(data.nextCursor) };
  }
  if (action === 'read') {
    const requested = uuid(body.id), data = requireOk(await rpc(config, 'snote_purchase_read_v2', { p_id: requested }, jwt));
    const safe = record(data.record, data.record?.status === 'completed');
    if (safe.id !== requested && safe.requestId !== requested) fail('UPSTREAM_ERROR');
    safe.customer = safe.status === 'completed' && safe.flowVersion === FLOW ? await decryptCustomer(await getResidentEncryptionKeys(env), config, data.record, safe.phone) : null;
    if (safe.status === 'completed' && data.record.documentContext != null) {
      try { safe.documentContext = documentContext(data.record.documentContext); } catch { fail('UPSTREAM_ERROR'); }
    }
    return { ok: true, record: safe };
  }
  if (action === 'revoke') { requireOk(await rpc(config, 'snote_purchase_revoke', { p_id: uuid(body.id) }, jwt)); return { ok: true }; }
  if (action === 'trash' || action === 'restore') {
    const requested = uuid(body.id), archived = action === 'trash';
    const data = await archiveRequest(config, { p_id: requested, p_archived: archived, p_expected_version: archiveVersion(body.expectedVersion) }, jwt);
    const archivedAt = date(data.archivedAt, true), version = archiveVersion(data.archiveVersion, true);
    if (id(data.id) !== requested || data.archived !== archived || (archivedAt !== null) !== archived) fail('UPSTREAM_ERROR');
    return { ok: true, id: requested, archived, archivedAt, archiveVersion: version };
  }
  const tokenHash = await sha(token(body.token));
  if (action === 'info') return info(await rpc(config, 'snote_purchase_info', { p_token_hash: tokenHash }));
  if (action === 'send-code') {
    const recipient = phone(body.phone), challengeId = crypto.randomUUID(), code = randomCode();
    const data = requireOk(await rpc(config, 'snote_purchase_challenge', { p_token_hash: tokenHash, p_phone: recipient,
      p_challenge_id: challengeId, p_otp_hash: await hmac(config.otpSecret, `${LEGACY_FLOW}:${challengeId}:${code}`) }));
    if (data.challengeId !== challengeId || data.phone !== recipient) fail('UPSTREAM_ERROR');
    const requestId = id(data.id), expiresAt = date(data.expiresAt);
    let sent = (await sendMessage(config, recipient, `[S-NOTE] 매입 확인 인증번호: ${code} (5분 내 입력)`, false)).status;
    try { await markDelivery(config, requestId, 'otp', challengeId, sent); } catch {
      sent = 'unknown';
      try { await markDelivery(config, requestId, 'otp', challengeId, 'unknown'); } catch { /* Failed acknowledgement cannot issue a session. */ }
    }
    if (sent !== 'sent') fail(sent === 'failed' ? 'SMS_SEND_FAILED' : 'SMS_SEND_UNKNOWN', 60);
    return { ok: true, challengeId, expiresAt, retryAfter: 60 };
  }
  if (action === 'verify') {
    const challengeId = uuid(body.challengeId);
    if (typeof body.code !== 'string' || !/^\d{6}$/.test(body.code)) fail('VALIDATION_ERROR');
    const session = randomToken();
    const data = requireOk(await rpc(config, 'snote_purchase_verify', { p_token_hash: tokenHash, p_challenge_id: challengeId,
      p_otp_hash: await hmac(config.otpSecret, `${LEGACY_FLOW}:${challengeId}:${body.code}`), p_session_hash: await sha(session) }));
    const version = flow(data.flowVersion);
    return { ok: true, session, sessionExpiresAt: date(data.sessionExpiresAt), snapshot: snapshot(data.snapshot, true), flowVersion: version,
      ...(version === FLOW ? { customerPolicyVersion: CUSTOMER_POLICY_VERSION } : {}) };
  }
  if (action === 'submit') {
    const version = body.flowVersion ?? LEGACY_FLOW;
    if (body.vehicleConfirmed !== true || body.amountConfirmed !== true || body.consent !== true) fail('VALIDATION_ERROR');
    if (version === LEGACY_FLOW && (Object.hasOwn(body, 'customer') || Object.hasOwn(body, 'identityConsent'))) fail('VALIDATION_ERROR');
    if (version === FLOW && body.identityConsent !== true) fail('VALIDATION_ERROR');
    const candidate = version === FLOW ? customerCandidate(body.customer) : null;
    if (typeof body.session !== 'string' || !/^[a-f0-9]{64}$/.test(body.session)) fail('SESSION_EXPIRED');
    const session = body.session, submissionId = uuid(body.submissionId), drawing = signature(body.signature);
    const sessionHash = await sha(session);
    // Revalidate the live OTP session before committing the immutable snapshot.
    let context = null;
    try {
      context = requireOk(await rpc(config, 'snote_purchase_context', { p_token_hash: tokenHash, p_session_hash: sessionHash }));
      id(context.id); snapshot(context.snapshot, true);
      if (flow(context.flowVersion) !== version) fail('VALIDATION_ERROR');
    } catch (error) {
      // A completed row intentionally has no editable context. Let the atomic
      // submit RPC validate an exact retry against its stored evidence/session.
      if (error?.code !== 'ALREADY_SUBMITTED') throw error;
    }
    // A valid old payload may only ask the atomic RPC to prove an already
    // completed exact retry. No pending link can skip the owner/tax/model rules.
    if (candidate && (candidate.legacy || !candidate.current || !candidate.hasCarModel) && context) fail('CUSTOMER_FORM_UPDATED');
    // The 2026-12-17 form attaches an ID card and the vehicle registration; business owners add the business registration.
    const documents = body.documents;
    if (documents !== undefined) {
      if (!candidate?.current || !object(documents)) fail('VALIDATION_ERROR');
      const business = candidate.value.ownerType !== 'personal', keys = Object.keys(documents);
      const expected = ['identity', 'vehicle', ...(business ? ['business'] : [])];
      if (keys.length !== expected.length || !expected.every(slot => Object.hasOwn(documents, slot))) fail('VALIDATION_ERROR');
    } else if (candidate?.current) fail('VALIDATION_ERROR'); // every 2026-12-17 submission, including an exact retry, carries its photos
    const details = candidate?.value ?? null;
    const args = { p_token_hash: tokenHash, p_session_hash: sessionHash, p_submission_id: submissionId, p_signature: drawing, p_consent_version: version };
    if (details) {
      args.p_customer_cipher = await encryptCustomer(await getResidentEncryptionKeys(env), tokenHash, details);
      args.p_customer_hash = await customerDigest(config, details);
    }
    if (documents !== undefined) {
      try { args.p_documents = await sealPurchasePhotos(documents, tokenHash, (await getResidentEncryptionKeys(env)).key); } catch { fail('VALIDATION_ERROR'); }
      // Keyed digests of the plain photos let SQL accept only an identical retry; ciphertext differs per attempt.
      args.p_document_hashes = {};
      for (const slot of Object.keys(documents)) args.p_document_hashes[slot] = await hmac(config.otpSecret, `snote-purchase-document:v1:${slot}:${documents[slot]}`);
    }
    const data = requireOk(await rpc(config, documents !== undefined ? 'snote_purchase_submit_v3' : details ? 'snote_purchase_submit_v2' : 'snote_purchase_submit', args));
    const requestId = id(data.id), recordId = id(data.recordId);
    if ((context && requestId !== context.id) || typeof data.alreadySubmitted !== 'boolean' || (!context && data.alreadySubmitted !== true)) fail('UPSTREAM_ERROR');
    return { ok: true, id: requestId, recordId, submittedAt: date(data.submittedAt), alreadySubmitted: data.alreadySubmitted };
  }
  fail('INVALID_REQUEST');
}
export async function onRequestGet({ request, env }) {
  try {
    const { config, issues } = inspectConfiguration(env); origin(request, config);
    const encryption = await getResidentEncryptionKeys(env);
    return json({ service: 'snote-purchase-confirmation', configured: !!config, configurationIssues: issues,
      originMatches: config ? publicOriginMatches(config, new URL(request.url).origin) : null, flowVersion: FLOW, customerDataConfigured: !!encryption.key,
      customerPolicyVersion: CUSTOMER_POLICY_VERSION });
  } catch (error) { return failure(error); }
}
export async function onRequestPost({ request, env }) {
  try {
    origin(request); const config = configuration(env); if (!config) fail('SERVICE_UNAVAILABLE'); origin(request, config);
    if (!publicOriginMatches(config, new URL(request.url).origin)) fail('ORIGIN_NOT_ALLOWED');
    const { body } = await boundedJson(request, hasPhotoHeader(request) ? PHOTO_LIMIT : undefined); return json(await perform(request, config, body, env));
  } catch (error) { return failure(error); }
}
export function onRequest(context) {
  if (context.request.method === 'GET') return onRequestGet(context);
  if (context.request.method === 'POST') return onRequestPost(context);
  try { fail('METHOD_NOT_ALLOWED'); } catch (error) { return failure(error); }
}
