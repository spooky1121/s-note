import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash, createHmac } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { smsMaintenanceProbe as productionProbe } from '../functions/_shared/sms-maintenance-probe.mjs';
import { operatorBalanceProbe } from '../functions/_shared/operator-services.js';
import { onRequest, onRequestGet, onRequestPost } from '../functions/api/customer-intake.js';

// No production credentials or nonce are available to this test. Only the exact
// immutable hash/deadline literals are substituted in isolated in-memory module
// copies; the shipped files, crypto implementation and provider transport stay real.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GUARD_PATH = path.join(ROOT, 'functions/_shared/sms-maintenance-probe.mjs');
const API_PATH = path.join(ROOT, 'functions/api/customer-intake.js');
const GUARD_SOURCE = fs.readFileSync(GUARD_PATH, 'utf8'), API_SOURCE = fs.readFileSync(API_PATH, 'utf8');
const HASH = '0aa20de66cb159fb82ae675e92fc601f069891ff8f28df7681bf67d7c1ed7fb3';
const PROOF_PIN = GUARD_SOURCE.match(/const MAINTENANCE_PROOF_HASH = '([^']+)';/)?.[1];
assert.equal(PROOF_PIN, '1f88a0c5e9f2c4f863db9666c9d1672f7a4fa5ef3a09839ad3c354c2abd3d893');
const EXPIRY = '1796203308469';
const NONCE = 'synthetic-maintenance-nonce-for-isolated-tests-only-256-bits';
const NONCE_HASH = createHash('sha256').update(NONCE).digest('hex');
const URL = 'https://s-note.pages.dev/api/customer-intake?diagnostic=sms';
const PROOF = createHmac('sha256', 'synthetic-native-attestor-only-key').update('synthetic-purpose\nsynthetic-project\n' + URL + '\n' + NONCE_HASH + '\n' + EXPIRY).digest('hex');
const PROOF_HASH = createHash('sha256').update(PROOF).digest('hex');
const jwt = role => [Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url'), Buffer.from(JSON.stringify({ role, ref: 'synthetic-project' })).toString('base64url'), 'synthetic_signature_without_real_authority'].join('.');
const SERVICE = jwt('service_role'), USER = jwt('authenticated');
const ENV = { SUPABASE_SERVICE_ROLE_KEY: SERVICE, SOLAPI_API_KEY: '  SYNTHETIC_API_KEY  ', SOLAPI_API_SECRET: '  SyntheticProviderSecretValue999999  ', OTHER_SERVER_SECRET: 'OtherServerSecretValueABCDEF' };
const EMPTY = { httpStatus: null, contentType: 'other', fields: [], errorIdentifier: null };
let sequence = 0;
function imports(source, filename) {
  return source.replace(/(from\s*|import\s*)['"](\.[^'"]+)['"]/g, (_, start, specifier) => start + JSON.stringify(pathToFileURL(path.resolve(path.dirname(filename), specifier)).href));
}
function moduleUrl(source) { return 'data:text/javascript;base64,' + Buffer.from(source + '\n// isolated synthetic module ' + ++sequence).toString('base64'); }
async function isolated({ expired = false } = {}) {
  assert.equal(GUARD_SOURCE.split(HASH).length, 2); assert.equal(GUARD_SOURCE.split(PROOF_PIN).length, 2); assert.equal(GUARD_SOURCE.split(EXPIRY).length, 2);
  const source = GUARD_SOURCE.replace(HASH, NONCE_HASH).replace(PROOF_PIN, PROOF_HASH).replace(EXPIRY, String(Date.now() + (expired ? -60000 : 60000)));
  const guardUrl = moduleUrl(imports(source, GUARD_PATH)), guard = await import(guardUrl);
  const specifier = "'../_shared/sms-maintenance-probe.mjs'"; assert.equal(API_SOURCE.split(specifier).length, 2);
  const api = await import(moduleUrl(imports(API_SOURCE.replace(specifier, JSON.stringify(guardUrl)), API_PATH)));
  return { guard, api };
}
const json = (data, status = 200, type = 'application/json') => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': type } });
function request({ url = URL, method = 'GET', bearer = null, nonce = NONCE, proof = PROOF, headers = {} } = {}) {
  const values = { ...headers };
  if (bearer !== null) values.Authorization = 'Bearer ' + bearer;
  if (nonce !== null) values['x-snote-maintenance'] = nonce;
  if (proof !== null) values['x-snote-maintenance-proof'] = proof;
  return new Request(url, { method, headers: values });
}
async function intercepted(run, reply = () => json({ balance: 987654321, point: 123456789 })) {
  const previous = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, options) => { const call = { url: String(url), options }; calls.push(call); return reply(call); };
  try { return { value: await run(), calls }; }
  finally { globalThis.fetch = previous; }
}
async function denied(run) {
  const result = await intercepted(run, () => { throw Error('Rejected request must not reach any provider, Supabase, or SMS endpoint'); });
  assert.equal(result.value.status, 403); assert.deepEqual(await result.value.json(), { ok: false }); assert.equal(result.calls.length, 0);
}
function oneBalanceCall(calls) {
  assert.equal(calls.length, 1); const call = calls[0];
  assert.equal(call.url, 'https://api.solapi.com/cash/v1/balance'); assert.equal(call.options.method, 'GET'); assert.equal(call.options.redirect, 'manual'); assert.equal(call.options.cache, 'no-store'); assert.equal(Object.hasOwn(call.options, 'body'), false);
  const auth = /^HMAC-SHA256 apiKey=(.*), date=(.*), salt=(.*), signature=(.*)$/.exec(call.options.headers.Authorization);
  assert(auth); assert.equal(auth[1], ENV.SOLAPI_API_KEY.trim()); assert.equal(auth[4], createHmac('sha256', ENV.SOLAPI_API_SECRET.trim()).update(auth[2] + auth[3]).digest('hex'));
}

test('production module keeps both proof pins and deadline immutable and rejects synthetic capabilities without I/O', async () => {
  assert(GUARD_SOURCE.includes("const MAINTENANCE_HASH = '" + HASH + "';")); assert(GUARD_SOURCE.includes('const MAINTENANCE_EXPIRES_AT = ' + EXPIRY + ';'));
  assert(GUARD_SOURCE.includes("const MAINTENANCE_PROOF_HASH = '" + PROOF_PIN + "';"));
  await denied(() => productionProbe(request(), ENV));
  assert(!GUARD_SOURCE.includes(NONCE)); assert(!GUARD_SOURCE.includes(PROOF));
  assert(!GUARD_SOURCE.includes('Authorization')); assert(!GUARD_SOURCE.includes('SUPABASE_SERVICE_ROLE_KEY')); assert(!GUARD_SOURCE.includes('serviceRoleKey'));
});
test('both pinned maintenance capabilities are required and malformed or mismatching values deny before every outbound request', async () => {
  const { guard } = await isolated();
  for (const options of [{ nonce: null }, { nonce: 'wrong-nonce-with-enough-synthetic-characters' }, { nonce: 'short' }, { nonce: 'x'.repeat(257) }, { proof: null }, { proof: '0'.repeat(64) }, { proof: 'a'.repeat(63) }, { proof: 'g'.repeat(64) }, { proof: 'a'.repeat(65) }, { nonce: null, proof: null }]) await denied(() => guard.smsMaintenanceProbe(request(options), ENV));
  for (const bearer of [null, SERVICE, USER, jwt('operator'), 'sb_secret_synthetic_only']) {
    await denied(() => guard.smsMaintenanceProbe(request({ bearer, nonce: null }), ENV));
    await denied(() => guard.smsMaintenanceProbe(request({ bearer, proof: null }), ENV));
  }
});
test('method, exact host/path/query, foreign Origin and cross-site requests never reach provider I/O', async () => {
  const { guard, api } = await isolated();
  const bad = [
    ...['POST', 'HEAD', 'PUT', 'DELETE', 'OPTIONS'].map(method => ({ method })),
    ...['https://s-note.kr/api/customer-intake?diagnostic=sms', 'http://s-note.pages.dev/api/customer-intake?diagnostic=sms', 'https://s-note.pages.dev:444/api/customer-intake?diagnostic=sms', 'https://s-note.pages.dev/api/customer-intake/?diagnostic=sms', 'https://s-note.pages.dev/api/customer-intake?diagnostic=SMS', URL + '&extra=1', URL + '&diagnostic=sms', 'https://s-note.pages.dev/api/customer-intake?%64iagnostic=sms'].map(url => ({ url })),
    { headers: { Origin: 'https://foreign.invalid' } }, { headers: { Origin: 'null' } }, { headers: { 'Sec-Fetch-Site': 'cross-site' } }, { headers: { 'Sec-Fetch-Site': 'same-site' } }
  ];
  for (const options of bad) await denied(() => guard.smsMaintenanceProbe(request(options), ENV));
  for (const method of ['POST', 'PUT', 'OPTIONS']) await denied(() => api.onRequest({ request: request({ method }), env: ENV }));
  await denied(() => api.onRequestPost({ request: request({ method: 'POST' }), env: ENV }));
});
test('expired capability denies all entry points without reaching the balance endpoint', async () => {
  const { guard, api } = await isolated({ expired: true });
  await denied(() => guard.smsMaintenanceProbe(request(), ENV));
  await denied(() => api.onRequest({ request: request(), env: ENV }));
  await denied(() => api.onRequestGet({ request: request(), env: ENV }));
});
test('a real SHA-256 operation completing after the deadline cannot start provider I/O', { timeout: 5000 }, async () => {
  const originalNow = Date.now, subtle = crypto.subtle, originalDigest = subtle.digest, descriptor = Object.getOwnPropertyDescriptor(subtle, 'digest');
  let clock = originalNow(), release, started;
  const gate = new Promise(resolve => { release = resolve; }), entered = new Promise(resolve => { started = resolve; });
  Date.now = () => clock;
  Object.defineProperty(subtle, 'digest', { configurable: true, value: async function (...args) {
    const actual = await originalDigest.apply(this, args); // Real algorithm/result, deferred delivery only.
    started(); await gate; return actual;
  } });
  try {
    const { guard } = await isolated();
    await denied(async () => {
      const pending = guard.smsMaintenanceProbe(request(), ENV);
      await entered; clock += 120000; release(); return pending;
    });
  } finally {
    release(); Date.now = originalNow;
    if (descriptor) Object.defineProperty(subtle, 'digest', descriptor); else delete subtle.digest;
  }
});
test('a real HMAC operation completing after the deadline cannot start provider I/O', { timeout: 5000 }, async () => {
  const originalNow = Date.now, subtle = crypto.subtle, originalSign = subtle.sign, descriptor = Object.getOwnPropertyDescriptor(subtle, 'sign');
  let clock = originalNow(), release, started;
  const gate = new Promise(resolve => { release = resolve; }), entered = new Promise(resolve => { started = resolve; });
  Date.now = () => clock;
  Object.defineProperty(subtle, 'sign', { configurable: true, value: async function (...args) {
    const actual = await originalSign.apply(this, args); // Real HMAC/result, deferred delivery only.
    started(); await gate; return actual;
  } });
  try {
    const { guard } = await isolated();
    await denied(async () => {
      const pending = guard.smsMaintenanceProbe(request(), ENV);
      await entered; clock += 120000; release(); return pending;
    });
  } finally {
    release(); Date.now = originalNow;
    if (descriptor) Object.defineProperty(subtle, 'sign', descriptor); else delete subtle.sign;
  }
});
test('an HTTP response arriving after capability expiry discards even sanitized provider metadata', async () => {
  const originalNow = Date.now; let clock = originalNow(); Date.now = () => clock;
  try {
    const { guard } = await isolated();
    const result = await intercepted(() => guard.smsMaintenanceProbe(request(), ENV), () => { clock += 120000; return json({ errorCode: 'LatePrivateResult' }, 403); });
    oneBalanceCall(result.calls); assert.equal(result.value.status, 403); assert.deepEqual(await result.value.json(), { ok: false });
  } finally { Date.now = originalNow; }
});
test('valid dual-secret guard performs exactly one existing HMAC-signed balance GET and returns only private metadata', async () => {
  const { guard } = await isolated();
  const result = await intercepted(() => guard.smsMaintenanceProbe(request(), ENV), () => json({ balance: 987654321, point: 123456789, messageId: 'PRIVATE_MESSAGE_ID', token: 'PRIVATE_TOKEN', accountId: 'PRIVATE_ACCOUNT' }));
  oneBalanceCall(result.calls); assert.equal(result.value.status, 200); assert.equal(result.value.headers.get('Cache-Control'), 'no-store, private, max-age=0'); assert.equal(result.value.headers.has('Access-Control-Allow-Origin'), false);
  assert.deepEqual(await result.value.json(), { ok: true, provider: { httpStatus: 200, contentType: 'json', fields: [], errorIdentifier: null } });
});
test('successful provider responses never expose account-looking code or name values as error identifiers', async () => {
  const { guard } = await isolated();
  for (const status of [200, 201, 202]) {
    const result = await intercepted(() => guard.smsMaintenanceProbe(request(), ENV), () => json({ balance: 987654321, point: 123456789, name: 'PrivateAccountName', code: 'PrivateAccountCode' }, status));
    oneBalanceCall(result.calls);
    const body = await result.value.json();
    assert.deepEqual(body, { ok: true, provider: { httpStatus: status, contentType: 'json', fields: ['code', 'name'], errorIdentifier: null } });
    assert(!JSON.stringify(body).includes('PrivateAccount')); assert(!JSON.stringify(body).includes('987654321')); assert(!JSON.stringify(body).includes('123456789'));
  }
});
test('the separate maintenance capability never reads bearer or configured service keys and cannot be granted by role headers', async () => {
  const { guard } = await isolated();
  for (const configured of [undefined, USER, 'sb_secret_synthetic_only', '\n' + SERVICE + '\t']) {
    const result = await intercepted(() => guard.smsMaintenanceProbe(request({ bearer: USER }), { ...ENV, SUPABASE_SERVICE_ROLE_KEY: configured }));
    oneBalanceCall(result.calls); assert.equal(result.value.status, 200); assert.equal((await result.value.json()).ok, true);
  }
  const headers = request().headers, protectedRequest = { method: 'GET', url: URL, headers: { get(name) { assert.notEqual(name.toLowerCase(), 'authorization'); return headers.get(name); } } };
  const environment = { SOLAPI_API_KEY: ENV.SOLAPI_API_KEY, SOLAPI_API_SECRET: ENV.SOLAPI_API_SECRET };
  Object.defineProperty(environment, 'SUPABASE_SERVICE_ROLE_KEY', { get() { throw Error('Guard must not read normal service key'); } });
  const result = await intercepted(() => guard.smsMaintenanceProbe(protectedRequest, environment)); oneBalanceCall(result.calls); assert.equal(result.value.status, 200);
});
test('actual customer-intake dispatcher and method-specific GET export share the same protected read-only probe', async () => {
  const { api } = await isolated();
  for (const entry of [api.onRequest, api.onRequestGet]) {
    const result = await intercepted(() => entry({ request: request({ headers: { Origin: 'https://s-note.pages.dev', 'Sec-Fetch-Site': 'same-origin' } }), env: ENV }), () => json({ errorCode: 'UnknownProviderPolicy', errorMessage: 'PRIVATE_ERROR_MESSAGE', statusCode: 9001, error: { code: 'NestedProviderError' }, unexpected: 'PRIVATE_UNKNOWN' }, 403));
    oneBalanceCall(result.calls); assert.deepEqual(await result.value.json(), { ok: true, provider: { httpStatus: 403, contentType: 'json', fields: ['errorCode', 'errorMessage', 'statusCode', 'error'], errorIdentifier: 'UnknownProviderPolicy' } });
  }
});
test('provider error field names and safe nested identifiers are bounded without reflecting values or response headers', async () => {
  const data = { errorMessage: 'PRIVATE_MESSAGE', message: 'PRIVATE_MESSAGE_2', error: { code: 'NestedCodeAllowed', phone: '01099999999' }, errors: ['PRIVATE_ERRORS'], name: 'Error', balance: 987654321, point: 123456789, phone: '01099999999', token: 'PRIVATE_TOKEN', messageId: 'PRIVATE_MESSAGE_ID' };
  const result = await intercepted(() => operatorBalanceProbe(ENV), () => json(data, 401, 'application/problem+json'));
  oneBalanceCall(result.calls); assert.deepEqual(result.value, { httpStatus: 401, contentType: 'json', fields: ['errorMessage', 'message', 'error', 'errors', 'name'], errorIdentifier: 'NestedCodeAllowed' });
  const serialized = JSON.stringify(result.value); for (const privateValue of ['PRIVATE_', '987654321', '123456789', '01099999999', 'Authorization', 'Bearer']) assert(!serialized.includes(privateValue));
});
test('all environment values, full secrets and their case-insensitive first/last six characters are redacted', async () => {
  const extra = { ...ENV, LONG_PRIVATE: 'ABCDEFGHIJKL', SHORT_PRIVATE: 'ShortValueZ' };
  const blocked = [ENV.SOLAPI_API_KEY.trim(), 'Error' + ENV.SOLAPI_API_SECRET.trim(), 'ErrorSynthe', 'Error999999', 'ErrorOtherS', 'ErrorABCDEF', 'Errorabcdef', 'Errorghijkl', 'ErrorShortValueZ'];
  for (const errorCode of blocked) {
    const result = await intercepted(() => operatorBalanceProbe(extra), () => json({ errorCode, errorMessage: 'PRIVATE_MESSAGE' }, 403));
    oneBalanceCall(result.calls); assert.equal(result.value.errorIdentifier, null);
  }
  const small = await intercepted(() => operatorBalanceProbe(extra), () => json({ errorCode: 'ErrorShortV' }, 403));
  assert.equal(small.value.errorIdentifier, 'ErrorShortV', 'Only values of at least twelve characters contribute prefix/suffix fragments');
});
test('invalid, long, phone-like, token-like and reflected private identifiers cannot escape the lexical boundary', async () => {
  for (const errorCode of ['has spaces', '악성오류', '<script>', 'A'.repeat(81), '12', '01099999999', 'Error01099999999', 'PRIVATE_MESSAGE_ID', 'PRIVATE_TOKEN']) {
    const result = await intercepted(() => operatorBalanceProbe(ENV), () => json({ errorCode, messageId: 'PRIVATE_MESSAGE_ID', token: 'PRIVATE_TOKEN' }, 400));
    assert.equal(result.value.errorIdentifier, null);
  }
  for (const data of [{ errorCode: 4030 }, { statusCode: '4030' }]) {
    const result = await intercepted(() => operatorBalanceProbe(ENV), () => json(data, 400)); assert.equal(result.value.errorIdentifier, '4030');
  }
});
test('HTML, text, malformed JSON and oversized upstream errors retain only HTTP/content class without body values', async () => {
  for (const [type, expected, body] of [['text/html', 'html', '<html>PRIVATE_BODY</html>'], ['text/plain', 'text', 'PRIVATE_BODY'], ['application/octet-stream', 'other', 'PRIVATE_BODY'], ['application/json', 'json', 'PRIVATE_INVALID_JSON'], ['application/json', 'json', JSON.stringify({ errorCode: 'TooLargeError', errorMessage: 'PRIVATE_BODY'.repeat(2000) })]]) {
    const result = await intercepted(() => operatorBalanceProbe(ENV), () => new Response(body, { status: 403, headers: { 'Content-Type': type, 'X-Private-Key': ENV.SOLAPI_API_SECRET } }));
    oneBalanceCall(result.calls); assert.deepEqual(result.value, { httpStatus: 403, contentType: expected, fields: [], errorIdentifier: null });
  }
});
test('provider redirects are never followed and network failure has a fixed empty private shape', async () => {
  const redirect = await intercepted(() => operatorBalanceProbe(ENV), () => new Response(null, { status: 302, headers: { Location: 'https://foreign.invalid/private', 'Content-Type': 'text/plain' } }));
  oneBalanceCall(redirect.calls); assert.deepEqual(redirect.value, { httpStatus: 302, contentType: 'text', fields: [], errorIdentifier: null });
  const failed = await intercepted(() => operatorBalanceProbe(ENV), () => { throw Error('PRIVATE_NETWORK_ERROR'); }); oneBalanceCall(failed.calls); assert.deepEqual(failed.value, EMPTY);
});
test('ordinary public readiness and anonymous POST retain existing authentication and do not enter maintenance reads', async () => {
  for (const entry of [onRequest, onRequestGet]) {
    const result = await intercepted(() => entry({ request: new Request('https://s-note.pages.dev/api/customer-intake'), env: {} }), () => { throw Error('No outbound request permitted'); });
    assert.equal(result.value.status, 200); const body = await result.value.json(); assert.equal(body.service, 'snote-customer-intake'); assert.equal(Object.hasOwn(body, 'provider'), false); assert.equal(result.calls.length, 0);
  }
  const result = await intercepted(() => onRequestPost({ request: new Request('https://s-note.pages.dev/api/customer-intake', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://s-note.pages.dev' }, body: '{}' }), env: {} }), () => { throw Error('No outbound request permitted'); });
  assert.equal(result.value.status, 503); assert.equal(result.calls.length, 0);
});
