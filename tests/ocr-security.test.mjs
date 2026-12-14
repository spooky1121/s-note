import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost, OCR_UPLOAD_TIMEOUT_MS, OCR_REQUEST_TIMEOUT_MS } from '../functions/api/ocr.js';
const ORIGIN = 'https://s-note.example';
const ENV = { SUPABASE_URL: 'https://ocr-test.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'test-only-public-key', GOOGLE_VISION_API_KEY: 'test-only-vision-key' };
const USER = '11111111-1111-4111-8111-111111111111';
const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.c2lnbmF0dXJl';
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
function request(body = png, headers = {}) { return new Request(ORIGIN + '/api/ocr', { method: 'POST', headers: { Origin: ORIGIN, Authorization: 'Bearer ' + JWT, 'Content-Type': 'image/png', ...headers }, body, duplex: 'half' }); }
function fixture(t, hook) {
  const calls = []; const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    const target = new URL(url); calls.push({ target, options });
    assert.equal(options.redirect, 'manual'); assert(options.signal instanceof AbortSignal);
    if (hook) { const value = hook(target); if (value) return value; }
    if (target.pathname === '/auth/v1/user') return Response.json({ id: USER });
    if (target.pathname === '/rest/v1/zc_members') { assert.equal(target.searchParams.get('active'), 'eq.true'); return Response.json([{ user_id: USER }]); }
    assert.equal(target.origin, 'https://vision.googleapis.com');
    return Response.json({ responses: [{ fullTextAnnotation: { text: '검증용' } }] });
  };
  t.after(() => { globalThis.fetch = original; }); return calls;
}
test('OCR preserves successful authenticated PNG handling with bounded provider responses', async t => {
  const calls = fixture(t); const res = await onRequestPost({ request: request(), env: ENV });
  assert.equal(res.status, 200); assert.equal((await res.json()).engine, 'google-vision'); assert.equal(calls.length, 3);
});
test('OCR rejects cross-origin uploads before any Auth or billed provider request', async t => {
  const calls = fixture(t); const res = await onRequestPost({ request: request(png, { Origin: 'https://attacker.example' }), env: ENV });
  assert.equal(res.status, 403); assert.equal(calls.length, 0);
});
test('OCR rejects chunked images over 6 MiB before billed provider request and cancels stream', async t => {
  const calls = fixture(t); let cancelled = false;
  const body = new ReadableStream({ start(c) { c.enqueue(new Uint8Array(6 * 1024 * 1024)); c.enqueue(new Uint8Array(1)); }, cancel() { cancelled = true; } });
  const res = await onRequestPost({ request: request(body), env: ENV });
  assert.equal(res.status, 413); assert.equal(cancelled, true); assert.equal(calls.length, 2);
});
test('OCR never follows an Auth redirect with credentials', async t => {
  const calls = fixture(t, url => url.pathname === '/auth/v1/user' && new Response(null, { status: 302, headers: { Location: 'https://attacker.example' } }));
  const res = await onRequestPost({ request: request(), env: ENV });
  assert.equal(res.status, 401); assert.equal(calls.length, 1); assert.equal(calls[0].target.origin, ENV.SUPABASE_URL);
});
test('OCR rejects oversized provider data as upstream error, not as invalid user upload', async t => {
  const calls = fixture(t, url => url.pathname === '/auth/v1/user' && new Response('x'.repeat(65537)));
  const res = await onRequestPost({ request: request(), env: ENV });
  assert.equal(res.status, 502); assert.equal(calls.length, 1); assert.equal((await res.text()).includes(ENV.GOOGLE_VISION_API_KEY), false);
});

test('OCR upload and provider deadlines preserve the existing 60s browser budget', async t => {
  fixture(t); const original = globalThis.setTimeout, delays = [];
  globalThis.setTimeout = (callback, delay, ...args) => { delays.push(delay); return original(callback, delay, ...args); };
  t.after(() => { globalThis.setTimeout = original; });
  const res = await onRequestPost({ request: request(), env: ENV });
  assert.equal(res.status, 200);
  assert.equal(OCR_UPLOAD_TIMEOUT_MS, 55000); assert.equal(OCR_REQUEST_TIMEOUT_MS, 58000);
  assert(OCR_UPLOAD_TIMEOUT_MS > 6 * 1024 * 1024 * 8 / 1000000 * 1000, 'A 6 MiB upload at 1 Mbps fits the upload budget');
  assert(OCR_REQUEST_TIMEOUT_MS < 60000); assert(delays.includes(OCR_UPLOAD_TIMEOUT_MS)); assert(delays.includes(OCR_REQUEST_TIMEOUT_MS));
});

test('one authorized Vision request returns exactly five registration fields and discards personal document text', async t => {
  const annotation = { text: '차명 쏘나타\n형식 및 제작연월 DN8N-J35 / 2020.03\n최초등록일 2021-04-05\n자동차등록번호 123가4567\n차대번호 KNALK412BFA123456\n소유자 PRIVATE_OWNER_TEXT\n주소 PRIVATE_ADDRESS_TEXT\n주민등록번호 PRIVATE_IDENTITY_TEXT' };
  const calls = fixture(t, url => url.origin === 'https://vision.googleapis.com' && Response.json({ responses: [{ fullTextAnnotation: annotation }] }));
  const response = await onRequestPost({ request: request(), env: ENV }), data = await response.json();
  assert.equal(response.status, 200); assert.equal(data.engine, 'google-vision');
  assert.deepEqual(data.fields, { plate: '123가4567', model: '쏘나타', year: '2021', vin: 'KNALK412BFA123456', registrationFormat: 'DN8N-J35', manufactureYearMonth: '2020-03' }); // current split since v2.34x
  // v2.365: the bounded extra object is the only addition; it never carries owner or identity text.
  assert.deepEqual(Object.keys(data).sort(), ['engine', 'extra', 'fields', 'ok']);
  assert.equal(data.extra.firstRegistrationDate, '2021-04-05'); assert.equal(Object.hasOwn(data.extra, 'text'), false);
  assert.equal(data.extra.meta.source.registrationFormat, undefined, 'Nothing is filled when the six fields already have values'); assert.equal(data.extra.meta.source.year, undefined);
  assert.deepEqual(Object.keys(data.extra.meta).sort(), ['confidence', 'source', 'warnings'], 'No new meta keys');
  for (const secret of ['PRIVATE_OWNER_TEXT', 'PRIVATE_ADDRESS_TEXT', 'PRIVATE_IDENTITY_TEXT', ENV.GOOGLE_VISION_API_KEY]) assert(!JSON.stringify(data).includes(secret));
  const provider = calls.filter(call => call.target.origin === 'https://vision.googleapis.com');
  assert.equal(calls.length, 3); assert.equal(provider.length, 1, 'All five fields share one billed provider request');
  const body = JSON.parse(provider[0].options.body); assert.equal(body.requests.length, 1); assert.deepEqual(body.requests[0].features, [{ type: 'DOCUMENT_TEXT_DETECTION' }]);
});

test('missing or conflicting registration formats stay empty while other recognized fields remain usable', async t => {
  let text = '차명 K5\n최초등록일 2024-01-01\n원동기 형식 G4KJ';
  fixture(t, url => url.origin === 'https://vision.googleapis.com' && Response.json({ responses: [{ fullTextAnnotation: { text } }] }));
  for (const suffix of ['', '\n형식 DL3\n형식 DN8', '\n형식 및 제작연월\n성명 PRIVATE_OWNER_TEXT', '\n형식 및 제작연월 900101-1234567']) {
    const original = text; text += suffix;
    const response = await onRequestPost({ request: request(), env: ENV }), data = await response.json();
    assert.equal(response.status, 200); assert.equal(data.fields.registrationFormat, ''); assert.equal(data.fields.model, 'K5'); assert.equal(data.fields.year, '2024'); assert(!JSON.stringify(data).includes('PRIVATE_OWNER_TEXT')); text = original;
  }
});
