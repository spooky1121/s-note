import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { onRequest } from '../functions/api/customer-intake.js';

// Synthetic HTTP only. Never supply actual provider credentials or contact data.
const ENV = {
  SUPABASE_URL: 'https://sms-fixture.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'synthetic-publishable',
  SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service-role', CUSTOMER_INTAKE_PUBLIC_ORIGIN: 'https://sms-fixture.example',
  SOLAPI_API_KEY: 'synthetic-api-key', SOLAPI_API_SECRET: 'synthetic-api-secret',
  CUSTOMER_INTAKE_OTP_SECRET: 'synthetic-otp-secret-at-least-32-characters'
};
const ID = '12345678-1234-4234-8234-123456789abc';
const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJzeW50aGV0aWMifQ.c3ludGhldGljLXNpZ25hdHVyZQ';
const TOKEN = 'a'.repeat(64), PHONE = '01000000001', MESSAGE_ID = 'M4V_PRIVATE_PROVIDER_ID';
const MARKERS = ['PRIVATE_PROVIDER_MESSAGE', 'PRIVATE_PROVIDER_ERROR', 'PRIVATE_PHONE_01099999999', 'PRIVATE_PROVIDER_TOKEN', MESSAGE_ID, ENV.SOLAPI_API_SECRET, ENV.SUPABASE_SERVICE_ROLE_KEY];
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
const provider = (statusCode, patch = {}) => ({ statusCode, messageId: MESSAGE_ID,
  errorMessage: MARKERS[0], errorCode: MARKERS[1], to: MARKERS[2], token: MARKERS[3], ...patch });
async function scenario(reply, { action = 'create', deliveryFails = false, extra = {}, authorized = true, method = 'POST' } = {}) {
  const original = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, options) => {
    const call = { url: String(url), options, body: JSON.parse(options.body) }; calls.push(call);
    if (call.url.endsWith('/snote_intake_create')) return json({ ok: true, id: ID, car: { model: '합성 차량', plate: '123가4567', sell: 1000000, moneyUnit: 'KRW' }, companyName: '합성 상사', expiresAt: '2026-12-03T00:00:00Z' });
    if (call.url.endsWith('/snote_intake_challenge')) return json({ ok: true, id: ID, phone: PHONE, challengeId: call.body.p_challenge_id, expiresAt: '2026-12-02T01:00:00Z' });
    if (call.url.startsWith('https://api.solapi.com/')) return reply(call);
    if (call.url.endsWith('/snote_intake_delivery')) return deliveryFails ? json({ error: 'PRIVATE_DB_FAILURE' }, 500) : json({ ok: true });
    throw Error('Unexpected synthetic request');
  };
  try {
    const headers = { 'Content-Type': 'application/json', Origin: ENV.CUSTOMER_INTAKE_PUBLIC_ORIGIN };
    if (action === 'create' && authorized) headers.Authorization = 'Bearer ' + JWT;
    const body = action === 'create' ? { action, carId: 'synthetic-car', phone: PHONE, ...extra } : { action, token: TOKEN, ...extra };
    const request = new Request(ENV.CUSTOMER_INTAKE_PUBLIC_ORIGIN + '/api/customer-intake', { method, headers, ...(method === 'GET' ? {} : { body: JSON.stringify(body) }) });
    const response = await onRequest({ request, env: ENV });
    const result = { status: response.status, body: await response.json(), calls };
    const serialized = JSON.stringify(result.body);
    for (const marker of MARKERS) assert(!serialized.includes(marker), 'Raw provider metadata or credentials must never be returned: ' + marker);
    return result;
  } finally { globalThis.fetch = original; }
}
const smsCalls = result => result.calls.filter(call => call.url.startsWith('https://api.solapi.com/'));
function invite(result, status, failure, storedStatus = status) {
  assert.equal(result.status, 200); assert.equal(result.body.ok, true); assert.equal(result.body.request.deliveryStatus, status);
  assert.match(result.body.link, /^https:\/\/sms-fixture\.example\/customer\.html#[a-f0-9]{64}$/);
  assert.equal(smsCalls(result).length, 1); assert.equal(result.calls.at(-1).body.p_status, storedStatus);
  if (failure) assert.deepEqual(result.body.deliveryFailure, failure);
  else assert(!Object.hasOwn(result.body, 'deliveryFailure'));
}

test('accepted, carrier-processing and delivered acknowledgements preserve one authenticated invitation and its exact HMAC payload', async () => {
  for (const code of ['2000', '3000', '4000', 2000, 3000, 4000]) {
    const result = await scenario(() => json(provider(code))); invite(result, 'sent');
    const call = smsCalls(result)[0], message = call.body.message;
    assert.equal(message.to, PHONE); assert.equal(message.from, '01096669997'); assert.equal(message.type, 'LMS'); assert.equal(message.subject, '고객정보 입력 안내');
    assert(message.text.includes(result.body.link)); assert.equal(call.options.redirect, 'manual');
    const auth = /^HMAC-SHA256 apiKey=(.*), date=(.*), salt=(.*), signature=(.*)$/.exec(call.options.headers.Authorization);
    assert(auth); assert.equal(auth[1], ENV.SOLAPI_API_KEY); assert.equal(auth[4], createHmac('sha256', ENV.SOLAPI_API_SECRET).update(auth[2] + auth[3]).digest('hex'));
    assert.equal(result.calls[0].options.headers.Authorization, 'Bearer ' + JWT);
  }
});
test('accepted statuses without a bounded valid message identifier remain uncertain and are never retried', async () => {
  for (const code of ['2000', '3000', '4000']) for (const id of [undefined, null, '', 'short', 'private\nid', 'https://private.invalid/id', 'a'.repeat(101)]) {
    const result = await scenario(() => json(provider(code, { messageId: id }))); invite(result, 'unknown');
  }
});
test('HTTP rejection cannot be overridden by an accepted-looking message body or expose a normal lifecycle code as a failure', async () => {
  for (const http of [400, 401, 403, 404, 409, 413, 422, 429]) for (const code of ['2000', '3000', '4000']) {
    const result = await scenario(() => json(provider(code), http));
    invite(result, 'failed', { reason: [401, 403].includes(http) ? 'credentials' : http === 429 ? 'rate-limited' : 'provider-rejected', providerCode: null });
  }
});
test('server errors remain uncertain even when their body contains an accepted or rejected status', async () => {
  for (const http of [500, 502, 503, 599]) for (const code of ['1030', '2000', '3000', '4000']) {
    const result = await scenario(() => json(provider(code), http)); invite(result, 'unknown');
  }
});
test('malformed and unknown status formats do not invent a definite failure or expose raw provider text', async () => {
  for (const code of [undefined, null, '02000', '2000 ', '9999', '4001', '0000', '2e3', true, {}, [], Infinity]) {
    const result = await scenario(() => json(provider(code))); invite(result, 'unknown');
  }
});
test('known provider rejection statuses map only to the approved fixed reason and four-digit code', async () => {
  const groups = {
    balance: ['1030', '2230'], 'sender-unregistered': ['1062', '2062'],
    'sender-blocked': ['1060', '1064', '2064', '3112', '3113'], recipient: ['3010', '3032'],
    message: ['1010', '1011', '1013', '1014', '1025', '1027', '1028', '1029', '1031'], 'provider-rejected': ['1000', '1999', '2001', '3999']
  };
  let numeric = false;
  for (const [reason, codes] of Object.entries(groups)) for (const code of codes) {
    numeric = !numeric;
    const result = await scenario(() => json(provider(numeric ? Number(code) : code))); invite(result, 'failed', { reason, providerCode: code });
    assert.deepEqual(Object.keys(result.body.deliveryFailure).sort(), ['providerCode', 'reason']);
  }
});
test('HTTP authentication and rate-limit diagnostics take precedence while arbitrary provider error names stay private', async () => {
  for (const [http, reason] of [[401, 'credentials'], [403, 'credentials'], [429, 'rate-limited'], [400, 'provider-rejected']]) {
    const result = await scenario(() => json(provider('PRIVATE_PROVIDER_ERROR'), http)); invite(result, 'failed', { reason, providerCode: null });
  }
  const result = await scenario(() => json(provider('1030'), 403)); invite(result, 'failed', { reason: 'credentials', providerCode: '1030' });
});
test('the exact HTTP 400 expired-key rejection identifies credentials without exposing provider details or retrying', async () => {
  for (const http of [400, 401, 403, 422, 429]) {
    const result = await scenario(() => json({ errorCode: 'ExpiredApiKey', errorMessage: MARKERS[0], apiKey: ENV.SOLAPI_API_KEY, token: MARKERS[3], phone: MARKERS[2] }, http));
    invite(result, 'failed', { reason: 'credentials', providerCode: null });
    assert(!JSON.stringify(result.body).includes('ExpiredApiKey')); assert.equal(Object.keys(result.body.deliveryFailure).length, 2);
  }
  const mixed = await scenario(() => json(provider('1030', { errorCode: 'ExpiredApiKey' }), 400));
  invite(mixed, 'failed', { reason: 'credentials', providerCode: null });
});
test('untrusted expired-key lookalikes and messages cannot invent a credential diagnostic', async () => {
  for (const data of [
    { errorCode: 'expiredapikey' }, { errorCode: ' ExpiredApiKey ' }, { errorCode: ['ExpiredApiKey'] },
    { errorCode: { name: 'ExpiredApiKey' } }, { code: 'ExpiredApiKey' }, { errorMessage: 'ExpiredApiKey ' + MARKERS[0] }
  ]) {
    const result = await scenario(() => json(data, 400)); invite(result, 'failed', { reason: 'provider-rejected', providerCode: null });
    assert(!JSON.stringify(result.body).includes('ExpiredApiKey'));
  }
});
test('unconfirmed expired-key bodies remain unknown on HTTP 200 or server failure and do not return private failure details', async () => {
  for (const http of [200, 500, 502, 503]) {
    const result = await scenario(() => json({ errorCode: 'ExpiredApiKey', errorMessage: MARKERS[0] }, http)); invite(result, 'unknown');
  }
  const otp = await scenario(() => json({ errorCode: 'ExpiredApiKey', errorMessage: MARKERS[0] }, 400), { action: 'send-code' });
  assert.equal(otp.body.code, 'SMS_SEND_FAILED'); assert.equal(Object.hasOwn(otp.body, 'deliveryFailure'), false); assert.equal(smsCalls(otp).length, 1);
  assert(!JSON.stringify(otp.body).includes('ExpiredApiKey')); assert(!JSON.stringify(otp.body).includes('credentials'));
});
test('a lost delivery acknowledgement suppresses failure details and keeps the durable invitation uncertain', async () => {
  const result = await scenario(() => json(provider('1030')), { deliveryFails: true }); invite(result, 'unknown', undefined, 'failed');
  assert.equal(result.calls.at(-1).body.p_status, 'failed', 'The failed acknowledgement must not pretend the DB stored uncertainty');
});
test('OTP accepts all three confirmed lifecycle states and never returns invitation diagnostic details', async () => {
  for (const code of ['2000', '3000', '4000']) {
    const result = await scenario(() => json(provider(code)), { action: 'send-code' });
    assert.equal(result.status, 200); assert.equal(result.body.ok, true); assert.equal(Object.hasOwn(result.body, 'deliveryFailure'), false);
    assert.equal(Object.hasOwn(result.body, 'link'), false); assert.equal(smsCalls(result).length, 1); assert.equal(smsCalls(result)[0].body.message.type, 'SMS');
    assert.equal(smsCalls(result)[0].body.message.to, PHONE); assert.equal(result.calls.at(-1).body.p_status, 'sent');
  }
  for (const [code, http, error] of [['1030', 200, 'SMS_SEND_FAILED'], ['1062', 400, 'SMS_SEND_FAILED'], ['3000', 503, 'SMS_SEND_UNKNOWN']]) {
    const result = await scenario(() => json(provider(code), http), { action: 'send-code' });
    assert.equal(result.body.code, error); assert.equal(Object.hasOwn(result.body, 'deliveryFailure'), false); assert.equal(Object.hasOwn(result.body, 'providerCode'), false);
    assert.equal(Object.hasOwn(result.body, 'reason'), false); assert.equal(result.body.retryAfter, 60); assert.equal(smsCalls(result).length, 1);
  }
});
test('anonymous create and client-supplied diagnostics fail before provider access; public readiness has no failure details', async () => {
  const anonymous = await scenario(() => { throw Error('Must not call provider'); }, { authorized: false }); assert.equal(anonymous.status, 401); assert.equal(anonymous.calls.length, 0);
  const injected = await scenario(() => { throw Error('Must not call provider'); }, { extra: { deliveryFailure: { reason: 'balance', providerCode: '1030' } } }); assert.equal(injected.status, 400); assert.equal(injected.calls.length, 0);
  const readiness = await scenario(() => { throw Error('Must not call provider'); }, { method: 'GET', authorized: false }); assert.equal(readiness.status, 200); assert.equal(readiness.calls.length, 0); assert.equal(Object.hasOwn(readiness.body, 'deliveryFailure'), false);
});
test('redirects are not followed and never become a definite failure or a successful acknowledgement', async () => {
  for (const http of [301, 302, 307, 308]) {
    const result = await scenario(() => json(provider('3000'), http, { Location: 'https://private-provider.invalid/redirect' })); invite(result, 'unknown');
    assert.equal(smsCalls(result)[0].options.redirect, 'manual'); assert(!result.calls.some(call => call.url.startsWith('https://private-provider.invalid/')));
  }
});
test('transport failure, non-JSON and bounded oversized responses remain unknown without retrying', async () => {
  for (const reply of [() => { throw Error('PRIVATE_TRANSPORT_ERROR'); }, () => new Response('PRIVATE_INVALID_JSON', { status: 200 }), () => json({ statusCode: '1030', errorMessage: 'PRIVATE_PROVIDER_MESSAGE'.repeat(1000) })]) {
    const result = await scenario(reply); invite(result, 'unknown');
  }
});
