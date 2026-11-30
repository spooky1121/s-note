import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { onRequest as draft } from '../functions/api/scanner-draft.js';
import { onRequest as save } from '../functions/api/scanner-save.js';
import { onRequest as analyze, publicScannerAnalysis } from '../functions/api/scanner-analysis.js';
import { onRequest as scanner } from '../functions/api/scanner.js';
import { onRequest as officeTransfer } from '../functions/api/scanner-transfer.js';
import { onRequest as dealerImport } from '../functions/api/dealer-scanner-documents.js';
import { verifyScannerDraftProof } from '../functions/_shared/scanner-draft-proof.mjs';
import { createFixture, annotation, INSURANCE_TYPE, INSURANCE_LABEL, ENV, ORIGIN, IMAGE, COMPANY, OWNER, ACCOUNTANT, sha } from './scanner-insurance-fixture-v2282.mjs';

let f, originalFetch;
before(async () => { f = await createFixture(); originalFetch = globalThis.fetch; globalThis.fetch = f.transport; });
after(async () => { globalThis.fetch = originalFetch; await f.close(); });
beforeEach(async () => { await f.reset(); });
const call = async (route, request) => { const response = await route({ env: ENV, request }); return { status: response.status, response, body: await response.json() }; };
const saved = async (type = INSURANCE_TYPE, patch = {}, options = {}) => {
  const signed = await f.signed(type, patch), result = await call(save, f.saveRequestSigned(signed, options));
  assert.equal(result.status, 200, JSON.stringify({ body: result.body, errors: f.state().sqlErrors })); return { ...result.body, signed };
};
const source = body => ({ companyId: COMPANY, id: body.item.id, revision: body.item.revision });
const modernAnalysis = body => f.legacyAnalysis('get', { id: body.item.id, revision: 1, sha256: sha(body.signed.data), format: 'v2282' }).then(result => result.analysis);
const media = () => f.db.query('select * from public.zc_media').then(result => result.rows);
const listInsurance = (body, format = 'v2282') => call(scanner, f.requestScanner('/api/scanner', { action: 'list', companyId: COMPANY, cursor: null }, { format }));
function privateResponse(result) {
  assert.match(result.response.headers.get('Cache-Control'), /no-store/); assert.match(result.response.headers.get('Cache-Control'), /private/);
  assert.equal(result.response.headers.get('X-Content-Type-Options'), 'nosniff');
  const text = JSON.stringify(result.body); for (const secret of ['PRIVATE SYNTHETIC OCR', 'fullTextAnnotation', ENV.SUPABASE_SERVICE_ROLE_KEY, ENV.SUPABASE_URL, 'file_path', 'scannerSourceSha256']) assert(!text.includes(secret), secret);
}

test('one original OCR recognizes all three insurance phrases before a registration mention and returns a confirmed plate', async () => {
  f.state().visionAnnotation = annotation(); const result = await call(draft, f.draftRequest());
  assert.equal(result.status, 200, JSON.stringify(result.body)); assert.equal(result.body.analysis.documentType, INSURANCE_TYPE); assert.equal(result.body.analysis.label, INSURANCE_LABEL);
  assert.equal(result.body.analysis.plate, '123가4567'); assert.equal(result.body.analysis.plateStatus, 'ready'); assert.equal(f.state().visionCalls, 1);
  assert.equal(f.state().privatePosts, 0); assert.equal(f.state().inboxPosts, 0); privateResponse(result);
});

test('missing any signature phrase does not create the insurance classification', async () => {
  for (const omittedPhrase of ['자동차성능', '상태점검책임보험', '보험가입확인서']) {
    f.state().visionAnnotation = annotation({ omittedPhrase }); const result = await call(draft, f.draftRequest());
    assert.equal(result.status, 200, JSON.stringify(result.body)); assert.notEqual(result.body.analysis.documentType, INSURANCE_TYPE);
  }
  assert.equal(f.state().visionCalls, 3); assert.equal(f.state().inboxPosts, 0);
});

test('older transient clients see a safe unknown document while the same valid HMAC retains its actual insurance authority', async () => {
  const requestId = randomUUID(); f.state().visionAnnotation = annotation();
  const old = await call(draft, f.draftRequest({ requestId, format: null })); assert.equal(old.status, 200);
  assert.deepEqual(old.body.analysis, { documentType: 'unclassified', label: '미분류', rotation: 0, orientation: 'square', needsReview: true, plate: null, plateNeedsReview: false, plateStatus: 'not-applicable' });
  const proof = await verifyScannerDraftProof(ENV, { actorId: ACCOUNTANT, sessionId: f.sessions.get(ACCOUNTANT), companyId: COMPANY, check: async () => {} }, old.body.proof, { requestId });
  assert.equal(proof.analysis.documentType, INSURANCE_TYPE); assert.equal(proof.analysis.plate, '123가4567');
  const modern = await call(draft, f.draftRequest({ requestId, format: 'v2282' })); assert.equal(modern.status, 200); assert.equal(modern.body.analysis.documentType, INSURANCE_TYPE);
  assert.equal(modern.body.proof, old.body.proof); assert.equal(f.state().visionCalls, 1, 'Wire formatting must not duplicate provider work or replace the cached proof');
  const stored = await call(save, f.saveRequestSigned({ requestId, proof: old.body.proof, data: IMAGE, mimeType: 'image/png' }, { format: null })); assert.equal(stored.status, 200); assert.equal(stored.body.analysis.documentType, 'unclassified');
  const fresh = await listInsurance(stored.body); assert.equal(fresh.body.analyses[stored.body.item.id].documentType, INSURANCE_TYPE);
});

test('insurance saves its classification and plate separately without renaming or attaching the original', async () => {
  const body = await saved(); assert.equal(body.analysis.documentType, INSURANCE_TYPE); assert.equal(body.analysis.label, INSURANCE_LABEL); assert.equal(body.analysis.plate, '123가4567');
  assert.equal(body.analysis.filename, null); assert.equal(body.item.filename, 'original scan.png'); assert.equal(body.item.mimeType, 'image/png'); assert.deepEqual(body.linkage, { status: 'not-applicable' });
  assert.deepEqual((await f.act('read', { id: body.item.id, revision: 1 })).item, body.item); await f.clearClaims(); assert.equal((await media()).length, 0); assert.equal(f.state().privatePosts, 0);
  const original = [...f.state().bytes.values()][0]; assert.equal(sha(original.bytes), sha(IMAGE));
});

test('JPG, PNG and WebP insurance originals keep their exact uploaded name, MIME and bytes', async () => {
  const values = [['image/png', IMAGE, '고객 원본.png'], ['image/jpeg', fs.readFileSync(new URL('./fixtures/scanner-registration-v2260/uncropped.jpg', import.meta.url)), '고객 원본.jpeg'], ['image/webp', fs.readFileSync(new URL('../assets/vehicle-placeholder.webp', import.meta.url)), '고객 원본.webp']];
  for (const [mimeType, data, filename] of values) {
    const body = await saved(INSURANCE_TYPE, { mimeType, data }, { filename });
    assert.equal(body.item.filename, filename); assert.equal(body.item.mimeType, mimeType); assert.equal(body.analysis.filename, null); assert.equal(body.analysis.documentType, INSURANCE_TYPE);
    const file = [...f.state().bytes.values()].at(-1); assert.equal(file.mimeType, mimeType); assert.equal(sha(file.bytes), sha(data));
  }
  assert.equal(f.state().privatePosts, 0); assert.equal((await media()).length, 0);
});

test('new and old saved list/analyze/save responses project only the supported classification without changing canonical data', async () => {
  const body = await saved();
  for (const format of ['v2282', 'v2280', null, 'unsupported']) {
    const list = await listInsurance(body, format), direct = await call(analyze, f.requestScanner('/api/scanner-analysis', source(body), { format }));
    assert.equal(list.status, 200); assert.equal(direct.status, 200); privateResponse(list); privateResponse(direct);
    for (const meta of [list.body.analyses[body.item.id], direct.body.analysis]) {
      assert.equal(meta.documentType, format === 'v2282' ? INSURANCE_TYPE : 'unclassified'); assert.equal(meta.filename, null);
      assert.equal(meta.plate, format === 'v2282' ? '123가4567' : null); assert.equal(meta.plateStatus, format === 'v2282' ? 'ready' : 'not-applicable');
    }
  }
  assert.equal((await modernAnalysis(body)).documentType, INSURANCE_TYPE); assert.equal(f.state().visionCalls || 0, 0);
});

test('insurance forward metadata stays an unclassified non-transfer DTO and never appears in dealer candidates', async () => {
  const body = await saved();
  const office = await call(officeTransfer, f.requestScanner('/api/scanner-transfer', { action: 'list', companyId: COMPANY, items: [{ id: body.item.id, revision: 1 }] }));
  assert.equal(office.status, 200); assert.deepEqual(office.body.items[0], { id: body.item.id, revision: 1, documentType: 'unclassified', group: null, plate: null, dealerName: null, status: 'not-applicable', targetOwnerId: null, carId: null });
  const dealer = await call(dealerImport, f.requestScanner('/api/dealer-scanner-documents', { action: 'candidates', companyId: COMPANY, carId: 'target', plate: '123가4567' }, { actor: OWNER }));
  assert.equal(dealer.status, 200); assert.deepEqual(dealer.body.candidates, []);
  const attempted = await call(dealerImport, f.requestScanner('/api/dealer-scanner-documents', { action: 'import', companyId: COMPANY, carId: 'target', plate: '123가4567', requestId: randomUUID(), id: body.item.id, revision: 1, documentType: INSURANCE_TYPE, group: 'inspection1' }, { actor: OWNER }));
  assert.equal(attempted.status, 400); assert.equal((await media()).length, 0);
});

test('uncertain insurance numbers remain review/null and never become transfer candidates', async () => {
  f.state().visionAnnotation = annotation({ plate: '123X4567' }); const transient = await call(draft, f.draftRequest()); assert.equal(transient.status, 200); assert.equal(transient.body.analysis.documentType, INSURANCE_TYPE); assert.equal(transient.body.analysis.plate, null); assert.equal(transient.body.analysis.plateStatus, 'review');
  const result = await call(save, f.saveRequestSigned({ requestId: transient.body.requestId, proof: transient.body.proof })); assert.equal(result.status, 200); assert.equal(result.body.analysis.plate, null); assert.equal(result.body.analysis.filename, null);
  assert.equal((await media()).length, 0); assert.equal(f.state().visionCalls, 1);
});

test('explicit reclassification upgrades a previously confirmed performance-one record using exactly one original OCR', async () => {
  const body = await saved('performance-1'); f.state().visionAnnotation = annotation();
  const reused = await call(analyze, f.requestScanner('/api/scanner-analysis', source(body))); assert.equal(reused.body.analysis.documentType, 'performance-1'); assert.equal(f.state().visionCalls || 0, 0);
  const explicit = await call(analyze, f.requestScanner('/api/scanner-analysis', { ...source(body), reclassify: true })); assert.equal(explicit.status, 200, JSON.stringify(explicit.body)); assert.equal(explicit.body.analysis.documentType, INSURANCE_TYPE); assert.equal(f.state().visionCalls, 1);
  assert.deepEqual((await f.act('read', { id: body.item.id, revision: 1 })).item, body.item); await f.clearClaims();
  const after = await call(analyze, f.requestScanner('/api/scanner-analysis', source(body))); assert.equal(after.body.analysis.documentType, INSURANCE_TYPE); assert.equal(f.state().visionCalls, 1);
});

test('reclassification bypasses the prior provider cache and only explicit modern intent may replace current insurance', async () => {
  const body = await saved('performance-1'); f.state().visionAnnotation = annotation({ insurance: false });
  assert.equal((await call(analyze, f.requestScanner('/api/scanner-analysis', { ...source(body), reclassify: true }))).body.analysis.documentType, 'performance-1');
  f.state().visionAnnotation = annotation(); assert.equal((await call(analyze, f.requestScanner('/api/scanner-analysis', { ...source(body), reclassify: true }))).body.analysis.documentType, INSURANCE_TYPE);
  f.state().visionAnnotation = annotation({ insurance: false }); const replaced = await call(analyze, f.requestScanner('/api/scanner-analysis', { ...source(body), reclassify: true }));
  assert.equal(replaced.status, 200); assert.equal(replaced.body.analysis.documentType, 'performance-1'); assert.equal(f.state().visionCalls, 3);
});

test('reclassify is strict true, modern-only and rejects unknown body keys before OCR', async () => {
  const body = await saved();
  for (const format of ['v2280', null, 'unsupported']) assert.equal((await call(analyze, f.requestScanner('/api/scanner-analysis', { ...source(body), reclassify: true }, { format }))).status, 400);
  for (const value of [false, 1, 'true', null]) assert.equal((await call(analyze, f.requestScanner('/api/scanner-analysis', { ...source(body), reclassify: value }))).status, 400);
  assert.equal((await call(analyze, f.requestScanner('/api/scanner-analysis', { ...source(body), reclassify: true, extra: true }))).status, 400); assert.equal(f.state().visionCalls || 0, 0);
});

test('a stale signed performance-one save cannot downgrade canonical insurance under either browser wire format', async () => {
  const requestId = randomUUID(), stale = await f.signed('performance-1', { requestId }); const body = await saved(INSURANCE_TYPE, { requestId });
  for (const format of ['v2282', 'v2280', null]) {
    const retry = await call(save, f.saveRequestSigned(stale, { format })); assert.equal(retry.status, 200, JSON.stringify(retry.body)); assert.equal(retry.body.duplicate, true);
    assert.equal(retry.body.analysis.documentType, format === 'v2282' ? INSURANCE_TYPE : 'unclassified'); assert.equal((await modernAnalysis(body)).documentType, INSURANCE_TYPE);
  }
  assert.equal((await media()).length, 0); assert.equal(f.state().privatePosts, 0);
});

test('a stale signed performance-two save is blocked before automatic attachment and still preserves its inbox ACK', async () => {
  const requestId = randomUUID(), stale = await f.signed('performance-2', { requestId }); const body = await saved(INSURANCE_TYPE, { requestId });
  const retry = await call(save, f.saveRequestSigned(stale)); assert.equal(retry.status, 200, JSON.stringify(retry.body)); assert.equal(retry.body.duplicate, true); assert.equal(retry.body.analysis.documentType, INSURANCE_TYPE);
  assert.equal((await modernAnalysis(body)).documentType, INSURANCE_TYPE); assert.equal((await media()).length, 0); assert.equal(f.state().privatePosts, 0);
});

test('an older worker metadata save receives only its legacy projection and cannot erase current insurance', async () => {
  const body = await saved(), analysis = { documentType: 'performance-1', label: '자동차 성능지 1장', rotation: 0, orientation: 'square', needsReview: false };
  for (const format of [null, 'v2280']) {
    const value = await f.legacyAnalysis('save', { id: body.item.id, revision: 1, sha256: sha(IMAGE), analysis, ...(format ? { format } : {}) }); assert.equal(value.analysis.documentType, 'unclassified');
    assert.equal((await modernAnalysis(body)).documentType, INSURANCE_TYPE);
  }
});

test('public insurance validation enforces its plate confidence, known direction and absent filename', () => {
  const valid = { documentType: INSURANCE_TYPE, label: INSURANCE_LABEL, rotation: 0, orientation: 'square', needsReview: false, plate: '123가4567', plateNeedsReview: false, plateStatus: 'ready', filename: null };
  assert.deepEqual(publicScannerAnalysis(valid), valid);
  for (const patch of [{ filename: 'renamed.png' }, { needsReview: true }, { orientation: 'unknown' }, { plate: null }, { plate: '123X4567' }, { plateNeedsReview: true }, { plateStatus: 'pending' }, { plateStatus: 'not-applicable' }]) assert.throws(() => publicScannerAnalysis({ ...valid, ...patch }), error => error.code === 'NETWORK');
});
