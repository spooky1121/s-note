import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { onRequest } from '../functions/api/scanner-registration.js';
import { onRequest as scannerRequest } from '../functions/api/scanner.js';
import { registrationFilename } from '../functions/_shared/scanner-registration.mjs';
import { API_POLICIES, API_OBSERVATION_PATHS } from '../functions/_shared/api-security.js';

const require = createRequire(import.meta.url);
const { installScannerPage2Schema } = require('./scanner-page2-schema.cjs');
const { createAnalysisFixture, COMPANY, FOREIGN, ACCOUNTANT, ADMIN, OWNER, classification } = require('./scanner-analysis-metadata.sql.cjs');
const ENV = { SUPABASE_URL: 'https://scanner-fixture.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'synthetic-public', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service', GOOGLE_VISION_API_KEY: 'synthetic-vision' }, ORIGIN = 'https://scanner-fixture.example';
const dir = new URL('./fixtures/scanner-registration-v2260/', import.meta.url);
const ORIGINAL = fs.readFileSync(new URL('original.png', dir)), HEADER = fs.readFileSync(new URL('header.jpg', dir)), WHOLE = fs.readFileSync(new URL('uncropped.jpg', dir)), LANDSCAPE = fs.readFileSync(new URL('original-landscape.png', dir)), ROTATED_HEADER = fs.readFileSync(new URL('rotated-header.jpg', dir));
let f, originalFetch, state, files = new Map(), turn = Promise.resolve();
const rpc = work => { const task = turn.then(work); turn = task.catch(() => {}); return task; };
const reply = (data, status = 200) => Response.json(data, { status });
const token = actor => Buffer.from('{"alg":"HS256"}').toString('base64url') + '.' + Buffer.from(JSON.stringify({ sub: actor, session_id: f.sessions.get(actor) })).toString('base64url') + '.synthetic';
function annotation({ plate = '123가4567', confidence = .99, label = true, width = 1000, height = 300 } = {}) {
  const word = (text, x, w) => ({ confidence, symbols: [...text].map(text => ({ text, confidence })), boundingBox: { vertices: [{ x, y: 100 }, { x: x + w, y: 100 }, { x: x + w, y: 135 }, { x, y: 135 }] } });
  return { text: 'private entire OCR text', pages: [{ width, height, blocks: [{ paragraphs: [{ words: [...(label ? [word('자동차등록번호', 40, 230)] : []), word(plate, 400, 160)] }] }] }] };
}
before(async () => {
  f = await createAnalysisFixture(); await installScannerPage2Schema(f.db); originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input), headers = new Headers(init.headers);
    assert.equal(init.redirect, 'manual'); assert.equal(init.cache, 'no-store');
    if (url.origin === 'https://vision.googleapis.com') {
      state.google++; assert.equal(url.pathname, '/v1/images:annotate'); assert.equal(url.searchParams.get('key'), ENV.GOOGLE_VISION_API_KEY);
      const body = JSON.parse(init.body); assert.deepEqual(body.requests[0].features, [{ type: 'DOCUMENT_TEXT_DETECTION' }]);
      state.sent.push(Buffer.from(body.requests[0].image.content, 'base64'));
      assert(!init.body.includes(COMPANY)); assert(!init.body.includes('synthetic.png'));
      if (state.held) await state.held;
      if (state.hook) await state.hook();
      if (state.raw) return new Response(state.raw);
      return reply(state.providerBody || { responses: [{ fullTextAnnotation: annotation(state.annotation) }] }, state.status || 200);
    }
    assert.equal(url.origin, ENV.SUPABASE_URL, 'Synthetic services only');
    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      const body = JSON.parse(init.body);
      return rpc(async () => { try {
        if (url.pathname.endsWith('/snote_office_context')) {
          const actor = [ACCOUNTANT, ADMIN, OWNER].find(a => headers.get('authorization') === 'Bearer ' + token(a));
          if (!actor) return reply({ code: '42501' }, 403);
          return reply(await f.context(actor, body.p_company));
        }
        assert.equal(headers.get('authorization'), 'Bearer ' + ENV.SUPABASE_SERVICE_ROLE_KEY);
        if (url.pathname.endsWith('/snote_scanner_analysis_v1')) return reply(await f.analysis(body.p_action, body.p_payload, body.p_actor, body.p_company, { session: body.p_session }));
        assert(url.pathname.endsWith('/snote_scanner_action'));
        return reply(await f.act(body.p_action, body.p_payload, body.p_actor, body.p_company, { session: body.p_session }));
      } catch (e) { return reply({ code: e.code }, e.code === '42501' ? 403 : e.code === '40001' ? 409 : 400); } });
    }
    assert(url.pathname.startsWith('/storage/v1/object/snote-scanner-inbox/'));
    const key = decodeURIComponent(url.pathname.split('/snote-scanner-inbox/')[1]);
    if (init.method === 'POST') {
      const bytes = new Uint8Array(init.body), mime = headers.get('content-type'); files.set(key, { bytes, mime });
      await f.db.query('insert into storage.objects(bucket_id,name,metadata) values($1,$2,$3)', ['snote-scanner-inbox', key, JSON.stringify({ mimetype: mime, size: bytes.length })]);
      return reply({ Key: key });
    }
    assert.equal(init.method, 'GET'); state.storageReads++;
    const file = files.get(key); return file ? new Response(file.bytes, { headers: { 'Content-Type': file.mime } }) : reply({}, 404);
  };
});
after(async () => { globalThis.fetch = originalFetch; await f?.db.close(); });
beforeEach(async () => {
  await f.db.exec('truncate snote_scanner_private.scans,snote_scanner_private.requests cascade;truncate storage.objects');
  await f.db.query('update public.zc_members set active=true where user_id=$1', [ACCOUNTANT]);
  files.clear(); state = { google: 0, storageReads: 0, sent: [] };
});
async function save({ data = ORIGINAL, metadata = classification() } = {}) {
  const form = new FormData(); for (const [k, v] of Object.entries({ action: 'upload', companyId: COMPANY, requestId: randomUUID() })) form.append(k, v);
  form.append('file', new Blob([data], { type: 'image/png' }), 'synthetic.png');
  const request = new Request(ORIGIN + '/api/scanner', { method: 'POST', headers: { Origin: ORIGIN, Authorization: 'Bearer ' + token(ACCOUNTANT) }, body: form });
  const response = await scannerRequest({ request, env: ENV }), body = await response.json(); assert.equal(response.status, 200, JSON.stringify(body));
  const sha256 = await f.value('select sha256 from snote_scanner_private.scans where id=$1', [body.item.id]), source = { id: body.item.id, revision: 1, sha256 };
  if (metadata) await f.analysis('save', { ...source, analysis: metadata });
  return { row: body.item, source };
}
async function call(row, { data = HEADER, type = 'image/jpeg', actor = ACCOUNTANT, company = COMPANY, env = ENV, headers = {}, extra, duplicate = false, method = 'POST', body } = {}) {
  const form = new FormData(); form.append('companyId', company); form.append('id', row.id); form.append('revision', String(row.revision)); form.append('file', new Blob([data], { type }), 'private-original-name.jpg');
  if (extra) form.append(extra, 'https://forbidden.invalid/source'); if (duplicate) form.append('file', new Blob([data], { type }), 'second.jpg');
  const response = await onRequest({ request: new Request(ORIGIN + '/api/scanner-registration', { method, headers: { Origin: ORIGIN, Authorization: 'Bearer ' + token(actor), ...headers }, ...(method === 'POST' ? { body: body || form } : {}) }), env });
  return { response, status: response.status, body: await response.json() };
}
function privateResponse(r) {
  assert.match(r.response.headers.get('Cache-Control'), /private/); assert.match(r.response.headers.get('Cache-Control'), /no-store/);
  const raw = JSON.stringify(r.body); for (const value of [ENV.GOOGLE_VISION_API_KEY, ENV.SUPABASE_SERVICE_ROLE_KEY, 'private entire OCR text', 'fullTextAnnotation', 'boundingBox', 'file_path', 'private-original-name']) assert(!raw.includes(value));
}
const waitFor = async check => { for (let i = 0; i < 500; i++) { if (check()) return; await new Promise(r => setTimeout(r, 2)); } assert.fail('Provider barrier not reached'); };

test('upright upper-30% JPEG alone reaches Google; plate and Korean-date filename persist separately from original metadata', async () => {
  const { row, source } = await save(), before = (await f.act('read', { id: row.id, revision: 1 })).item, r = await call(row);
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(state.google, 1); assert.deepEqual(state.sent[0], HEADER); assert.notDeepEqual(state.sent[0], ORIGINAL);
  assert.equal(state.storageReads, 0, 'Trusted source dimensions avoid another original image download');
  assert.equal(r.body.analysis.plate, '123가4567'); assert.equal(r.body.analysis.plateStatus, 'ready'); assert.equal(r.body.analysis.filename, registrationFilename(row.createdAt, '123가4567'));
  assert.deepEqual((await f.analysis('get', source)).analysis, r.body.analysis); assert.deepEqual((await f.act('read', { id: row.id, revision: 1 })).item, before); privateResponse(r);
});
test('confirmed results are reused without Google and still require a live authorized image', async () => {
  const { row } = await save(); assert.equal((await call(row)).status, 200); assert.equal((await call(row, { actor: ADMIN, env: { ...ENV, GOOGLE_VISION_API_KEY: '' } })).status, 200); assert.equal(state.google, 1);
  await f.db.query('update public.zc_members set active=false where user_id=$1', [ACCOUNTANT]); assert.equal((await call(row)).status, 403); assert.equal(state.google, 1);
});
test('only current registration classifications with a confirmed direction can trigger header OCR', async () => {
  for (const metadata of [null, classification({ documentType: 'performance-1', label: '자동차 성능지 1장' }), classification({ documentType: 'unclassified', label: '미분류' }), classification({ needsReview: true }), classification({ orientation: 'unknown' })]) {
    const { row } = await save({ metadata }); const r = await call(row); assert.equal(r.status, 409, JSON.stringify(r.body));
  } assert.equal(state.google, 0);
});
test('uncropped pages and resized headers are rejected; orientation swaps the expected crop dimensions', async () => {
  const { row } = await save(); assert.equal((await call(row, { data: WHOLE })).status, 400); assert.equal((await call(row, { data: ROTATED_HEADER })).status, 400); assert.equal(state.google, 0);
  const rotated = await save({ data: LANDSCAPE, metadata: classification({ rotation: 90, orientation: 'portrait' }) });
  assert.equal((await call(rotated.row)).status, 400); state.annotation = { width: 700, height: 300 }; const r = await call(rotated.row, { data: ROTATED_HEADER }); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(state.google, 1);
});
test('missing label, ambiguous Hangul and weak confidence remain review without a plate or invented filename', async () => {
  for (const annotation of [{ label: false }, { plate: '123X4567' }, { confidence: .5 }]) {
    const { row } = await save(); state.annotation = annotation; const r = await call(row); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.analysis.plate, null); assert.equal(r.body.analysis.filename, null); assert.equal(r.body.analysis.plateStatus, 'review'); privateResponse(r);
  }
});
test('concurrent requests for the same immutable image share one cropped Google call', async () => {
  const { row } = await save(); let release; state.held = new Promise(r => { release = r; });
  const a = call(row); await waitFor(() => state.google === 1); const b = call(row); release(); const results = await Promise.all([a, b]); assert(results.every(r => r.status === 200), JSON.stringify(results.map(r => r.body))); assert.equal(state.google, 1);
});
test('permission revocation or a changed source during crop OCR cannot publish a plate', async () => {
  const { row, source } = await save(); state.hook = () => f.db.query('update public.zc_members set active=false where user_id=$1', [ACCOUNTANT]);
  const r = await call(row); assert.equal(r.status, 403); assert.equal(r.body.analysis, undefined);
  await f.db.query('update public.zc_members set active=true where user_id=$1', [ACCOUNTANT]); assert.equal((await f.analysis('get', source)).analysis.plate, null);
  state.hook = () => f.db.query('update snote_scanner_private.scans set sha256=$1 where id=$2', ['b'.repeat(64), row.id]); assert.equal((await call(row)).status, 409);
});
test('dealer, other company, arbitrary ID/revision and deleted source never reach Google', async () => {
  const { row } = await save(); for (const args of [{ actor: OWNER }, { company: FOREIGN }, { actor: ACCOUNTANT, company: FOREIGN }]) assert.equal((await call(row, args)).status, 403);
  assert.equal((await call({ ...row, id: randomUUID() })).status, 409); assert.equal((await call({ ...row, revision: 2 })).status, 409);
  await f.act('delete', { id: row.id, expectedRevision: 1, requestId: randomUUID() }); assert.equal((await call(row)).status, 409); assert.equal(state.google, 0);
});
test('strict multipart/method/origin/token/image/size boundaries reject before a provider request', async () => {
  const { row } = await save(); assert.equal((await call(row, { method: 'GET' })).status, 405);
  for (const headers of [{ Origin: 'https://foreign.invalid' }, { 'Sec-Fetch-Site': 'cross-site' }, { 'Content-Encoding': 'gzip' }]) assert.equal((await call(row, { headers })).status, 403);
  assert.equal((await call(row, { headers: { Authorization: '' } })).status, 401);
  for (const args of [{ extra: 'url' }, { duplicate: true }, { body: '{}' }]) assert([400, 415].includes((await call(row, args)).status));
  assert.equal((await call(row, { data: ORIGINAL, type: 'image/png' })).status, 415); assert.equal((await call(row, { data: Buffer.from('bad jpeg') })).status, 415); assert.equal((await call(row, { data: Buffer.alloc(5 * 1024 * 1024 + 1) })).status, 413); assert.equal(state.google, 0);
});
test('provider failure stores a fixed failed status and an explicit retry can confirm the plate', async () => {
  const { row, source } = await save(); state.status = 503; const r = await call(row); assert.equal(r.status, 502); assert.equal(r.body.code, 'OCR_UPSTREAM'); privateResponse(r);
  assert.equal((await f.analysis('get', source)).analysis.plateStatus, 'error'); state.status = 200; assert.equal((await call(row)).body.analysis.plateStatus, 'ready'); assert.equal(state.google, 2);
});
test('provider malformed and oversized JSON cannot become a successful plate or leak text', async () => {
  for (const response of [{ responses: [] }, { responses: [{ error: { code: 13, message: 'private entire OCR text' } }] }, { responses: [{ fullTextAnnotation: [] }] }]) {
    const { row } = await save(); state.providerBody = response; const r = await call(row); assert.equal(r.status, 502); privateResponse(r);
  }
  const { row } = await save(); state.raw = 'x'.repeat(4 * 1024 * 1024 + 1); assert.equal((await call(row)).body.code, 'OCR_UPSTREAM');
});
test('header API is explicitly authorized, size-bounded and excluded from generic observations', () => {
  const policy = API_POLICIES['/api/scanner-registration']; assert.deepEqual(policy.methods, ['POST']); assert.equal(policy.maximum, 5 * 1024 * 1024 + 65536); assert.deepEqual(policy.contentTypes, ['multipart/form-data']); assert.equal(API_OBSERVATION_PATHS.includes('/api/scanner-registration'), false);
});
