import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createHash, randomUUID } from 'node:crypto';
import { onRequest } from '../functions/api/scanner-draft.js';
import { openScannerScope } from '../functions/api/scanner.js';
import { issueScannerDraftProof, verifyScannerDraftProof, publicScannerDraftAnalysis, SCANNER_DRAFT_TTL_MS } from '../functions/_shared/scanner-draft-proof.mjs';
import { API_POLICIES, API_OBSERVATION_PATHS } from '../functions/_shared/api-security.js';

const require = createRequire(import.meta.url);
const { createAnalysisFixture, COMPANY, FOREIGN, ACCOUNTANT, ADMIN, OWNER } = require('./scanner-analysis-metadata.sql.cjs');
const ENV = { SUPABASE_URL: 'https://draft-fixture.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'synthetic-public', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service', GOOGLE_VISION_API_KEY: 'synthetic-google' }, ORIGIN = 'https://draft-fixture.example';
const fixture = new URL('./fixtures/scanner-registration-v2260/', import.meta.url);
const ORIGINAL = fs.readFileSync(new URL('original.png', fixture)), HEADER = fs.readFileSync(new URL('header.jpg', fixture)), WHOLE = fs.readFileSync(new URL('uncropped.jpg', fixture));
const LANDSCAPE = fs.readFileSync(new URL('original-landscape.png', fixture)), ROTATED = fs.readFileSync(new URL('rotated-header.jpg', fixture));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
let f, originalFetch, state, turn = Promise.resolve();
const rpc = work => { const task = turn.then(work); turn = task.catch(() => {}); return task; };
const token = actor => Buffer.from('{"alg":"HS256"}').toString('base64url') + '.' + Buffer.from(JSON.stringify({ sub: actor, session_id: f.sessions.get(actor) })).toString('base64url') + '.synthetic';
const reply = (body, status = 200) => Response.json(body, { status });
const word = (text, x, y, width, confidence = .99) => ({ confidence, symbols: [...text].map(text => ({ text, confidence })), boundingBox: { vertices: [{ x, y }, { x: x + width, y }, { x: x + width, y: y + 30 }, { x, y: y + 30 }] } });
function annotation({ type = 'registration', plate = '123가4567', label = true, width = 1000, height = 1000, header = false, confidence = .99, turned = false } = {}) {
  const title = word(({ registration: '자동차등록증', 'performance-1': '자동차성능 상태점검기록부', 'performance-2': '상태 고지자', unclassified: '합성 문서' })[type], 100, 40, 500);
  if (turned) title.boundingBox.vertices = [{ x: 900, y: 100 }, { x: 900, y: 400 }, { x: 850, y: 400 }, { x: 850, y: 100 }];
  const y = type.startsWith('performance') && !header ? 500 : 170;
  const words = [title, ...(label ? [word(type === 'registration' ? '자동차등록번호' : '차량번호', 40, y, 230)] : []), ...(plate ? [word(plate, 400, y, 160, confidence)] : [])];
  return { text: 'PRIVATE FULL OCR ADDRESS AND ID MUST NOT PERSIST', pages: [{ width, height, blocks: [{ paragraphs: [{ words }] }] }] };
}
before(async () => {
  f = await createAnalysisFixture(); originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input), headers = new Headers(init.headers);
    assert.equal(init.redirect, 'manual'); assert.equal(init.cache, 'no-store');
    if (url.origin === 'https://vision.googleapis.com') {
      state.google++; assert.equal(url.pathname, '/v1/images:annotate'); assert.equal(url.searchParams.get('key'), ENV.GOOGLE_VISION_API_KEY);
      const body = JSON.parse(init.body), sent = Buffer.from(body.requests[0].image.content, 'base64'); state.sent.push(sent);
      assert.deepEqual(body.requests[0].features, [{ type: 'DOCUMENT_TEXT_DETECTION' }]);
      assert(!init.body.includes(COMPANY)); assert(!init.body.includes('private-client-name'));
      if (state.held) await state.held;
      if (state.hook) await state.hook();
      if (state.networkFailure) throw Error('PRIVATE PROVIDER DETAIL');
      if (state.raw) return new Response(state.raw);
      const chosen = sent.equals(HEADER) || sent.equals(ROTATED) ? state.header : state.original;
      return reply(state.provider || { responses: [{ fullTextAnnotation: chosen || annotation() }] }, state.status || 200);
    }
    assert.equal(url.origin, ENV.SUPABASE_URL, 'Synthetic services only');
    assert.equal(url.pathname, '/rest/v1/rpc/snote_office_context', 'Draft analysis may ONLY read office authorization, never scanner/Storage/telemetry');
    assert.equal(headers.get('apikey'), ENV.SUPABASE_PUBLISHABLE_KEY);
    state.auth++;
    const body = JSON.parse(init.body), actor = [ACCOUNTANT, ADMIN, OWNER].find(value => headers.get('authorization') === 'Bearer ' + token(value));
    if (!actor) return reply({ code: '42501' }, 403);
    return rpc(async () => { try { return reply(await f.context(actor, body.p_company)); } catch (error) { return reply({ code: error.code }, 403); } });
  };
});
after(async () => { globalThis.fetch = originalFetch; await f?.db.close(); });
beforeEach(async () => {
  await f.db.query('update public.zc_members set active=true where user_id=$1', [ACCOUNTANT]);
  await f.db.exec('update auth.sessions set not_after=null');
  state = { google: 0, auth: 0, sent: [], original: annotation(), header: annotation({ height: 300, header: true }), waitUntilCalls: 0 };
});
async function call({ phase = 'analyze', requestId = randomUUID(), proof, data = phase === 'registration' ? HEADER : ORIGINAL, type = data === ORIGINAL || data === LANDSCAPE ? 'image/png' : 'image/jpeg', actor = ACCOUNTANT, companyId = COMPANY, env = ENV, headers = {}, extra, duplicate, method = 'POST', rawBody, query = '' } = {}) {
  const form = new FormData(); form.append('phase', phase); form.append('companyId', companyId); form.append('requestId', requestId);
  if (phase === 'registration') form.append('proof', proof || 'invalid');
  form.append('file', new Blob([data], { type }), 'private-client-name.png');
  if (extra) form.append(extra, 'https://forbidden.invalid/source'); if (duplicate) form.append('file', new Blob([data], { type }), 'second.png');
  const request = new Request(ORIGIN + '/api/scanner-draft' + query, { method, headers: { Origin: ORIGIN, Authorization: 'Bearer ' + token(actor), ...headers }, ...(method === 'POST' ? { body: rawBody || form } : {}) });
  const response = await onRequest({ request, env, waitUntil() { state.waitUntilCalls++; } });
  return { response, status: response.status, body: await response.json(), requestId };
}
const source = () => ({ sha256: sha(ORIGINAL), width: 1000, height: 1000, mimeType: 'image/png' });
const noWrites = async () => {
  assert.equal(state.waitUntilCalls, 0);
  for (const table of ['snote_scanner_private.scans', 'snote_scanner_private.requests', 'snote_scanner_private.analyses', 'storage.objects']) assert.equal(await f.value('select count(*)::int from ' + table), 0, table);
};
function privateResponse(result) {
  assert.match(result.response.headers.get('Cache-Control'), /no-store/); assert.match(result.response.headers.get('Cache-Control'), /private/);
  const text = JSON.stringify(result.body); for (const sensitive of [ENV.SUPABASE_SERVICE_ROLE_KEY, ENV.GOOGLE_VISION_API_KEY, 'PRIVATE FULL OCR', 'PRIVATE PROVIDER DETAIL', 'private-client-name', 'fullTextAnnotation', 'boundingBox']) assert(!text.includes(sensitive));
}
const waitFor = async check => { for (let i = 0; i < 500; i++) { if (check()) return; await new Promise(resolve => setTimeout(resolve, 2)); } assert.fail('Provider barrier not reached'); };

test('original analysis is temporary, typed and bound to live office scope without any persistence', async () => {
  const result = await call(); assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.deepEqual(Object.keys(result.body), ['ok', 'requestId', 'source', 'analysis', 'proof', 'expiresAt']);
  assert.deepEqual(result.body.source, source()); assert.equal(result.body.analysis.documentType, 'registration'); assert.equal(result.body.analysis.plateStatus, 'pending'); assert.equal(result.body.analysis.plate, null);
  assert.deepEqual(Object.keys(result.body.analysis), ['documentType', 'label', 'rotation', 'orientation', 'needsReview', 'plate', 'plateNeedsReview', 'plateStatus']);
  assert.equal(state.google, 1); assert.deepEqual(state.sent[0], ORIGINAL); assert(state.auth >= 3); privateResponse(result); await noWrites();
});
test('registration crop confirms only the matching original independently anchored plate', async () => {
  const first = await call(), crop = await call({ phase: 'registration', requestId: first.requestId, proof: first.body.proof });
  assert.equal(crop.status, 200, JSON.stringify(crop.body)); assert.equal(crop.body.analysis.plate, '123가4567'); assert.equal(crop.body.analysis.plateStatus, 'ready'); assert.equal(state.google, 2); assert.deepEqual(state.sent[1], HEADER);
  const scope = await openScannerScope(ENV, token(ACCOUNTANT), COMPANY), verified = await verifyScannerDraftProof(ENV, scope, crop.body.proof, { requestId: first.requestId, ...source() });
  assert.equal(verified.analysis.plate, '123가4567'); assert.equal(verified.originalPlate, '123가4567'); privateResponse(crop); await noWrites();
});
test('unrelated same-size crop or missing original anchor never earns a trusted plate', async () => {
  for (const missing of [false, true]) {
    state.original = annotation({ label: !missing }); state.header = annotation({ height: 300, plate: missing ? '123가4567' : '45나6789' });
    const first = await call(), beforeCrop = state.google, crop = await call({ phase: 'registration', requestId: first.requestId, proof: first.body.proof });
    assert.equal(crop.status, 200, JSON.stringify(crop.body)); assert.equal(crop.body.analysis.plateStatus, 'review'); assert.equal(crop.body.analysis.plate, null); assert.equal(crop.body.analysis.plateNeedsReview, true);
    assert.equal(state.google - beforeCrop, missing ? 0 : 1, 'An absent original field cannot be confirmed, so skip the redundant paid crop request');
  }
  await noWrites();
});
test('performance pages use full original OCR once and keep plates only in draft attestations', async () => {
  for (const type of ['performance-1', 'performance-2']) {
    state.original = annotation({ type }); const result = await call(); assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(result.body.analysis.documentType, type); assert.equal(result.body.analysis.plate, '123가4567'); assert.equal(result.body.analysis.plateStatus, 'ready');
    const scope = await openScannerScope(ENV, token(ACCOUNTANT), COMPANY); assert.equal((await verifyScannerDraftProof(ENV, scope, result.body.proof)).originalPlate, null);
    const crop = await call({ phase: 'registration', requestId: result.requestId, proof: result.body.proof }); assert.equal(crop.status, 409);
  }
  assert.equal(state.google, 2); await noWrites();
});
test('ambiguous or low-confidence performance plate becomes review; unreadable content stays unclassified', async () => {
  state.original = annotation({ type: 'performance-1', confidence: .4 }); let result = await call(); assert.equal(result.body.analysis.plateStatus, 'review'); assert.equal(result.body.analysis.plate, null);
  state.original = annotation({ type: 'unclassified', plate: null, label: false }); result = await call(); assert.equal(result.body.analysis.documentType, 'unclassified'); assert.equal(result.body.analysis.plateStatus, 'not-applicable'); assert.equal(result.body.analysis.plateNeedsReview, false); await noWrites();
});
test('concurrent repeated analysis shares one provider task and every cached return reauthorizes', async () => {
  let release; state.held = new Promise(resolve => { release = resolve; }); const requestId = randomUUID();
  const a = call({ requestId }); await waitFor(() => state.google === 1); const b = call({ requestId }); await new Promise(resolve => setTimeout(resolve, 10)); release();
  const [one, two] = await Promise.all([a, b]); assert.equal(one.status, 200); assert.equal(two.status, 200); assert.equal(state.google, 1); assert.equal(one.body.proof, two.body.proof);
  const cached = await call({ requestId, env: { ...ENV, GOOGLE_VISION_API_KEY: '' } }); assert.equal(cached.status, 200); assert.equal(state.google, 1);
  await f.db.query('update public.zc_members set active=false where user_id=$1', [ACCOUNTANT]); assert.equal((await call({ requestId })).status, 403); await noWrites();
});
test('permission revoked during OCR prevents a result and leaves no temporary database objects', async () => {
  state.hook = () => f.db.query('update public.zc_members set active=false where user_id=$1', [ACCOUNTANT]);
  const result = await call(); assert.equal(result.status, 403); assert(!result.body.proof); await noWrites();
});
test('proof signatures reject plaintext edits, actor/company/session reuse and service-key changes', async () => {
  const first = await call(), scope = await openScannerScope(ENV, token(ACCOUNTANT), COMPANY), parts = first.body.proof.split('.');
  const payload = JSON.parse(Buffer.from(parts[0], 'base64url')); payload.analysis.plate = '45나6789';
  const tampered = Buffer.from(JSON.stringify(payload)).toString('base64url') + '.' + parts[1];
  await assert.rejects(() => verifyScannerDraftProof(ENV, scope, tampered), error => error.code === 'FORBIDDEN');
  for (const patch of [{ actorId: ADMIN }, { companyId: FOREIGN }, { sessionId: randomUUID() }]) await assert.rejects(() => verifyScannerDraftProof(ENV, { ...scope, ...patch }, first.body.proof), error => error.code === 'FORBIDDEN');
  await assert.rejects(() => verifyScannerDraftProof({ ...ENV, SUPABASE_SERVICE_ROLE_KEY: 'different-key' }, scope, first.body.proof), error => error.code === 'FORBIDDEN'); await noWrites();
});
test('confirmation proof binds exact original bytes, dimensions, MIME and idempotent request ID', async () => {
  const first = await call(), scope = await openScannerScope(ENV, token(ACCOUNTANT), COMPANY);
  for (const expected of [{ requestId: randomUUID() }, { sha256: sha(HEADER) }, { width: 999 }, { height: 999 }, { mimeType: 'image/jpeg' }]) await assert.rejects(() => verifyScannerDraftProof(ENV, scope, first.body.proof, expected), error => error.code === 'CONFLICT');
  const verified = await verifyScannerDraftProof(ENV, scope, first.body.proof, { requestId: first.requestId, ...source() }); assert.deepEqual(verified.source, source()); await noWrites();
});
test('expired proof and expired authentication session cannot be saved or reused', async () => {
  const first = await call(), scope = await openScannerScope(ENV, token(ACCOUNTANT), COMPANY), now = Date.now;
  try { Date.now = () => now() + SCANNER_DRAFT_TTL_MS + 1; await assert.rejects(() => verifyScannerDraftProof(ENV, scope, first.body.proof), error => error.code === 'DRAFT_EXPIRED'); } finally { Date.now = now; }
  await f.db.query("update auth.sessions set not_after=clock_timestamp()-interval'1 second' where id=$1", [f.sessions.get(ACCOUNTANT)]);
  await assert.rejects(() => verifyScannerDraftProof(ENV, scope, first.body.proof), error => error.code === 'FORBIDDEN'); await noWrites();
});
test('crop must be exact upright thirty percent JPEG and dimensions swap after rotation', async () => {
  const first = await call(); assert.equal((await call({ phase: 'registration', requestId: first.requestId, proof: first.body.proof, data: WHOLE })).status, 400);
  assert.equal((await call({ phase: 'registration', requestId: first.requestId, proof: first.body.proof, data: ORIGINAL })).status, 400); assert.equal(state.google, 1);
  state.original = annotation({ width: 1000, height: 700, turned: true, label: false, plate: null });
  const rotated = await call({ data: LANDSCAPE }); assert.equal(rotated.body.analysis.rotation, 270, JSON.stringify(rotated.body));
  assert.equal((await call({ phase: 'registration', requestId: rotated.requestId, proof: rotated.body.proof })).status, 400);
  state.header = annotation({ width: 700, height: 300 }); const accepted = await call({ phase: 'registration', requestId: rotated.requestId, proof: rotated.body.proof, data: ROTATED }); assert.equal(accepted.status, 200, JSON.stringify(accepted.body)); await noWrites();
});
test('dealer, foreign company and malformed multipart inputs are denied before provider use', async () => {
  assert.equal((await call({ actor: OWNER })).status, 403); assert.equal((await call({ companyId: FOREIGN })).status, 403);
  for (const options of [{ extra: 'url' }, { duplicate: true }, { requestId: 'not-a-uuid' }, { phase: 'save' }, { query: '?url=https://forbidden.invalid' }]) assert.equal((await call(options)).status, 400);
  assert.equal((await call({ headers: { Origin: 'https://foreign.invalid' } })).status, 403);
  assert.equal((await call({ headers: { 'Content-Encoding': 'gzip' } })).status, 403);
  assert.equal((await call({ headers: { Authorization: '' } })).status, 401);
  assert.equal((await call({ data: Buffer.alloc(5 * 1024 * 1024 + 1), type: 'image/jpeg' })).status, 413);
  assert.equal((await call({ data: Buffer.from('not an image'), type: 'image/jpeg' })).status, 415);
  assert.equal((await call({ method: 'GET' })).status, 405); assert.equal(state.google, 0); await noWrites();
});
test('provider errors are sanitized and explicit retry succeeds without writes or fallback', async () => {
  const requestId = randomUUID(); state.status = 500; let result = await call({ requestId }); assert.equal(result.status, 502); assert.equal(result.body.code, 'OCR_UPSTREAM'); privateResponse(result);
  state.status = 200; result = await call({ requestId }); assert.equal(result.status, 200); assert.equal(state.google, 2);
  state.raw = '{broken'; result = await call(); assert.equal(result.status, 502); privateResponse(result);
  state.raw = null; state.provider = { responses: [{ error: { code: 7, message: 'PRIVATE PROVIDER DETAIL' } }] }; result = await call(); assert.equal(result.status, 503); privateResponse(result); await noWrites();
});
test('draft proof validator is a distinct strict eight-field contract without durable filename relaxation', async () => {
  const pending = { documentType: 'registration', label: '자동차 등록증', rotation: 0, orientation: 'portrait', needsReview: false, plate: null, plateNeedsReview: true, plateStatus: 'pending' };
  const scope = await openScannerScope(ENV, token(ACCOUNTANT), COMPANY);
  assert.throws(() => publicScannerDraftAnalysis({ ...pending, filename: null }));
  assert.throws(() => publicScannerDraftAnalysis({ ...pending, plate: '123가4567' }));
  assert.throws(() => publicScannerDraftAnalysis({ ...pending, plate: '123가4567', plateNeedsReview: false, plateStatus: 'ready', needsReview: true }));
  await assert.rejects(() => issueScannerDraftProof(ENV, scope, { requestId: randomUUID(), source: source(), analysis: { ...pending, plate: '123가4567', plateNeedsReview: false, plateStatus: 'ready' }, originalPlate: '45나6789' }), error => error.code === 'INVALID_REQUEST');
  for (const proof of ['', 'x', 'x.y.z', 'x'.repeat(4097)]) await assert.rejects(() => verifyScannerDraftProof(ENV, scope, proof)); await noWrites();
});
test('draft endpoint has strict limits and is excluded from persistent HTTP observations', async () => {
  assert.deepEqual(API_POLICIES['/api/scanner-draft'], { methods: ['POST'], limit: 60, maximum: 5 * 1024 * 1024 + 65536, contentTypes: ['multipart/form-data'] }); assert(!API_OBSERVATION_PATHS.includes('/api/scanner-draft')); await noWrites();
});
