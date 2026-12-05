import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { onRequest as save } from '../functions/api/scanner-save.js';
import { onRequest as transfer } from '../functions/api/scanner-transfer.js';
import { onRequest as scanner } from '../functions/api/scanner.js';
import { onRequest as analyze } from '../functions/api/scanner-analysis.js';
import { createFixture, ENV, COMPANY, FOREIGN, ACCOUNTANT, ADMIN, OWNER, IMAGE, sha } from './scanner-transfer-fixture-v2280.mjs';
import { scannerDocumentFilename, registrationFilename } from '../functions/_shared/scanner-registration.mjs';
import { scannerAnalysisForRequest } from '../functions/_shared/scanner-analysis-format.mjs';

let f, originalFetch;
before(async () => { f = await createFixture(); originalFetch = globalThis.fetch; globalThis.fetch = f.transport; });
after(async () => { globalThis.fetch = originalFetch; await f.close(); });
beforeEach(async () => { await f.reset(); });
const invoke = async (route, request) => { const response = await route({ env: ENV, request }); const body = await response.json(); return { status: response.status, response, body }; };
const stored = async (type = 'registration', modern = true, patch = {}) => {
  const result = await invoke(save, f.saveRequest(await f.proof(type, patch), modern));
  assert.equal(result.status, 200, JSON.stringify({ body: result.body, errors: f.state().sqlErrors }));
  return result.body;
};
const list = (items, options = {}) => invoke(transfer, f.request('/api/scanner-transfer', { action: 'list', companyId: COMPANY, items: items.map(item => ({ id: item.id, revision: item.revision })) }, options));
const input = (item, patch = {}) => ({ action: 'transfer', companyId: COMPANY, id: item.id, revision: item.revision, requestId: randomUUID(), targetOwnerId: item.targetOwnerId, carId: item.carId, documentType: item.documentType, plate: item.plate, ...patch });
const send = (value, options = {}) => invoke(transfer, f.request('/api/scanner-transfer', value, options));
const candidate = async body => { const result = await list([body.item]); assert.equal(result.status, 200, JSON.stringify(result.body)); return result.body.items[0]; };
const media = () => f.db.query('select * from public.zc_media order by id').then(result => result.rows);
function noPrivateLeak(result) {
  const text = JSON.stringify(result.body);
  for (const word of ['sha256', 'plan', 'source', 'file_path', 'proof', '/storage/', ENV.SUPABASE_SERVICE_ROLE_KEY, ENV.SUPABASE_URL]) assert(!text.includes(word), word);
  assert.match(result.response.headers.get('Cache-Control'), /private/); assert.match(result.response.headers.get('Cache-Control'), /no-store/); assert.equal(result.response.headers.get('X-Content-Type-Options'), 'nosniff');
}

test('registration and performance-one saves preserve originals and canonical metadata without any automatic vehicle write', async () => {
  for (const type of ['registration', 'performance-1']) {
    const body = await stored(type);
    assert.deepEqual(body.linkage, { status: 'not-applicable' });
    assert.equal(body.item.filename, 'synthetic-original.png'); assert.equal(body.item.mimeType, 'image/png'); assert.equal(body.item.size, IMAGE.length);
    assert.equal(body.analysis.plate, '123가4567'); assert.equal(body.analysis.filename, scannerDocumentFilename(body.item.createdAt, '123가4567', type, 'image/png'));
    assert.equal(sha([...f.state().bytes.values()].at(-1).bytes), sha(IMAGE));
  }
  assert.equal(f.state().privatePosts, 0); assert.equal((await media()).length, 0); assert.equal(await f.value('select count(*)::int from snote_scanner_private.vehicle_links'), 0);
});

test('candidate lookup is read-only and returns exactly safe server-derived dealer and plate metadata', async () => {
  const body = await stored(), before = await f.value("select jsonb_build_object('links',(select count(*) from snote_scanner_private.vehicle_links),'transfers',(select count(*) from snote_scanner_private.transfer_requests),'objects',(select count(*) from storage.objects))");
  const result = await list([body.item]); assert.equal(result.status, 200); noPrivateLeak(result);
  const row = result.body.items[0]; assert.deepEqual(Object.keys(row).sort(), ['id', 'revision', 'documentType', 'group', 'plate', 'dealerName', 'status', 'targetOwnerId', 'carId'].sort());
  assert.equal(row.status, 'ready'); assert.equal(row.plate, '123가4567'); assert.equal(row.targetOwnerId, OWNER); assert.equal(row.carId, 'target'); assert(row.dealerName);
  assert.deepEqual(await f.value("select jsonb_build_object('links',(select count(*) from snote_scanner_private.vehicle_links),'transfers',(select count(*) from snote_scanner_private.transfer_requests),'objects',(select count(*) from storage.objects))"), before);
  assert(!f.state().events.includes('snote-scanner-inbox:GET'));
});

test('blank Unicode dealer display values use a safe fallback without changing the stored profile', async () => {
  const original = '\u00a0\u3000'; await f.db.query('update public.zc_members set display_name=$1 where user_id=$2', [original, OWNER]);
  try {
    const body = await stored(), row = await candidate(body); assert.equal(row.dealerName, '이전 직원');
    const sent = await send(input(row)); assert.equal(sent.status, 200, JSON.stringify(sent.body)); assert.equal(sent.body.item.dealerName, '이전 직원');
    assert.equal(await f.value('select display_name from public.zc_members where user_id=$1', [OWNER]), original);
  } finally { await f.db.query('update public.zc_members set display_name=$1 where user_id=$2', ['Synthetic dealer', OWNER]); }
});

for (const [type, group] of [['registration', 'registration'], ['performance-1', 'inspection1']]) test(type + ' explicit confirmation copies the original to only its empty canonical vehicle slot', async () => {
  const body = await stored(type), row = await candidate(body), result = await send(input(row));
  assert.equal(result.status, 200, JSON.stringify({ body: result.body, errors: f.state().sqlErrors })); assert.equal(result.body.item.status, 'linked'); noPrivateLeak(result);
  const rows = await media(); assert.equal(rows.length, 1); assert.equal(rows[0].group_name, group); assert.equal(rows[0].owner_id, ACCOUNTANT); assert.equal(rows[0].car_id, 'target');
  assert.equal(rows[0].original_name, body.analysis.filename); assert.equal(rows[0].mime_type, 'image/png'); assert.equal(rows[0].meta.scannerSourceSha256, sha(IMAGE));
  assert.equal(sha(f.state().bytes.get('zc-vehicle-private/' + rows[0].file_path).bytes), sha(IMAGE));
  assert.equal((await candidate(body)).status, 'linked'); assert.deepEqual((await f.act('read', { id: body.item.id, revision: 1 })).item, body.item);
});

test('lost private-copy and finish acknowledgements recover under the same UUID without duplicate images or media', async () => {
  const body = await stored(), row = await candidate(body), value = input(row); f.state().losePrivateAck = true; f.state().loseFinishAck = true;
  const first = await send(value), again = await send(value); assert.equal(first.status, 200, JSON.stringify(first.body)); assert.equal(again.status, 200); assert.equal(again.body.duplicate, true);
  assert.equal(first.body.item.status, 'linked'); assert.equal(again.body.item.status, 'linked'); assert.equal(f.state().privatePosts, 1); assert.equal((await media()).length, 1);
  assert(f.state().events.includes('snote_scanner_transfer_v1:status')); assert(f.state().events.includes('zc-vehicle-private:GET'));
});

test('two tabs confirming the same saved scan with different UUIDs report its actual existing transfer without another copy', async () => {
  const body = await stored(), row = await candidate(body), a = input(row), b = input(row);
  assert.equal((await send(a)).body.item.status, 'linked'); const second = await send(b);
  assert.equal(second.status, 200, JSON.stringify(second.body)); assert.equal(second.body.item.status, 'linked'); assert.equal(f.state().privatePosts, 1); assert.equal((await media()).length, 1);
});

test('a different saved scan with the same occupied slot remains existing and never receives a transmitted check', async () => {
  const first = await stored(), firstRow = await candidate(first); await send(input(firstRow)); const before = await media();
  const second = await stored(), secondRow = await candidate(second); assert.equal(secondRow.status, 'existing');
  const result = await send(input(secondRow)); assert.equal(result.status, 200); assert.equal(result.body.item.status, 'existing'); assert.deepEqual(await media(), before); assert.equal(f.state().privatePosts, 1);
  const both = await list([first.item, second.item]); assert.deepEqual(both.body.items.map(row => row.status), ['linked', 'existing']);
});

test('a competing document inserted during copy wins the slot and leaves the scanner original intact', async () => {
  const body = await stored(), row = await candidate(body); f.state().occupyBeforeFinish = true;
  const result = await send(input(row)); assert.equal(result.status, 200, JSON.stringify(result.body)); assert.equal(result.body.item.status, 'existing');
  const rows = await media(); assert.equal(rows.length, 1); assert.equal(rows[0].id, 'competing-media'); assert.equal((await f.act('read', { id: body.item.id, revision: 1 })).item.id, body.item.id);
});

test('popup owner, vehicle, document type and plate guards reject changed targets before copying', async () => {
  const body = await stored(), row = await candidate(body);
  for (const patch of [{ targetOwnerId: ADMIN }, { carId: 'other' }, { documentType: 'performance-1' }, { plate: '88나9999' }]) {
    const result = await send(input(row, patch)); assert.equal(result.status, 409, JSON.stringify(result.body)); noPrivateLeak(result);
  }
  assert.equal(f.state().privatePosts, 0); assert.equal((await media()).length, 0);
});

test('corrupt original bytes cannot be copied or linked after a valid candidate was shown', async () => {
  const body = await stored(), row = await candidate(body); f.state().corruptOriginal = true;
  const result = await send(input(row)); assert.equal(result.status, 502); assert.equal(f.state().privatePosts, 0); assert.equal((await media()).length, 0); noPrivateLeak(result);
});

test('analysis mutation or office revocation during the private copy prevents vehicle publication', async () => {
  let body = await stored(), row = await candidate(body); f.state().changeAnalysisBeforeFinish = body.item.id;
  let result = await send(input(row)); assert.equal(result.status, 409, JSON.stringify(result.body)); assert.equal((await media()).length, 0);
  await f.reset(); body = await stored(); row = await candidate(body); f.state().revokeBeforeFinish = true;
  result = await send(input(row)); assert.equal(result.status, 403, JSON.stringify(result.body)); assert.equal((await media()).length, 0);
});

test('same-company later authorized sessions can read linked evidence while another actor cannot reuse a mutation UUID', async () => {
  const body = await stored(), row = await candidate(body), value = input(row); assert.equal((await send(value)).status, 200);
  const metadata = await list([body.item], { actor: ADMIN }); assert.equal(metadata.status, 200); assert.equal(metadata.body.items[0].status, 'linked');
  const retry = await send(value, { actor: ADMIN }); assert.equal(retry.status, 403); assert.equal((await media()).length, 1);
});

test('deleted vehicle media removes the transmitted check and an old mutation cannot recreate it', async () => {
  const body = await stored(), row = await candidate(body), value = input(row); await send(value);
  await f.db.query('delete from public.zc_media where car_id=$1', ['target']); assert.equal((await candidate(body)).status, 'ready');
  const retry = await send(value); assert.equal(retry.status, 409); assert.equal((await media()).length, 0);
});

test('legacy tabs receive original registration names and plate-free performance-one metadata while DB stays canonical', async () => {
  const registration = await stored('registration', false), performance = await stored('performance-1', false);
  assert.equal(registration.analysis.filename, registrationFilename(registration.item.createdAt, '123가4567')); assert.equal(performance.analysis.plateStatus, 'not-applicable'); assert.equal(performance.analysis.plate, null);
  const modern = await invoke(scanner, f.request('/api/scanner', { action: 'list', companyId: COMPANY, cursor: null })); assert.equal(modern.status, 200);
  assert.equal(modern.body.analyses[performance.item.id].plate, '123가4567'); assert.match(modern.body.analyses[performance.item.id].filename, /^성능기록부 1장123가4567\(스캔\d{4}-\d\d-\d\d\)\.png$/);
  const legacy = await invoke(scanner, f.request('/api/scanner', { action: 'list', companyId: COMPANY, cursor: null }, { modern: false })); assert.equal(legacy.status, 200);
  assert.equal(legacy.body.analyses[performance.item.id].filename, null); assert.equal(legacy.body.analyses[registration.item.id].filename, registration.analysis.filename);
  const source = modern.body.analyses[performance.item.id]; assert.equal(scannerAnalysisForRequest(new Request('https://synthetic.invalid', { headers: { 'X-Snote-Scanner-Format': 'v9999' } }), source, performance.item.createdAt).plateStatus, 'not-applicable');
});

test('unmatched, ambiguous and uncertain documents produce no eligible target and no private write', async () => {
  const body = await stored(); await f.cars([]); assert.equal((await candidate(body)).status, 'unmatched');
  await f.cars([{ id: 'a', plate: '123가4567' }, { id: 'b', plate: '123가4567' }]); assert.equal((await candidate(body)).status, 'ambiguous');
  const uncertain = await stored('performance-1', true, { plate: null, plateNeedsReview: true, plateStatus: 'review' }); assert.equal((await candidate(uncertain)).status, 'review'); assert.equal(f.state().privatePosts, 0);
});

test('forged upstream paths and canonical filenames are rejected without reading or copying the source', async () => {
  for (const forgePlan of [{ path: FOREIGN + '/forged.png' }, { filename: 'wrong.png' }]) {
    await f.reset(); const body = await stored(), row = await candidate(body); f.state().forgePlan = forgePlan;
    const result = await send(input(row)); assert.equal(result.status, 502, JSON.stringify(result.body)); assert.equal(f.state().privatePosts, 0); assert.equal((await media()).length, 0); noPrivateLeak(result);
  }
});

test('strict input, cross-origin and unauthorized roles cannot expose candidates or start storage writes', async () => {
  const body = await stored(), row = await candidate(body);
  for (const value of [{ action: 'list', companyId: COMPANY, items: Array(31).fill({ id: body.item.id, revision: 1 }) }, { action: 'list', companyId: COMPANY, items: [{ id: body.item.id, revision: 1 }, { id: body.item.id, revision: 1 }] }, input(row, { path: 'arbitrary' }), input(row, { documentType: 'performance-2' })]) assert.equal((await send(value)).status, 400);
  assert.equal((await list([body.item], { headers: { Origin: 'https://foreign.invalid' } })).status, 403); assert.equal((await list([body.item], { actor: OWNER })).status, 403);
  assert.equal((await invoke(transfer, f.request('/api/scanner-transfer', { action: 'list', companyId: FOREIGN, items: [] }))).status, 403);
  assert.equal(f.state().privatePosts, 0); assert.equal((await media()).length, 0);
});

test('performance-page-two keeps its established automatic empty-slot linking behavior', async () => {
  const body = await stored('performance-2'); assert.deepEqual(body.linkage, { status: 'linked', group: 'inspection2' }); assert.equal((await media())[0].group_name, 'inspection2');
  assert.equal(body.analysis.plateStatus, 'not-applicable'); assert.equal(body.analysis.plate, null); assert.equal(f.state().privatePosts, 1);
});

test('canonical display names keep each original MIME and the immutable Korean scan date', () => {
  for (const [mime, extension] of [['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp']]) {
    assert.equal(scannerDocumentFilename('2026-11-28T15:30:00.000123Z', '123가4567', 'registration', mime), '자동차등록증123가4567(스캔2026-11-29).' + extension);
    assert.equal(scannerDocumentFilename('2026-11-28T15:30:00.000123Z', '서울2나1234', 'performance-1', mime), '성능기록부 1장서울2나1234(스캔2026-11-29).' + extension);
    assert.equal(scannerDocumentFilename('2026-11-28T15:30:00.000123Z', '서울2나1234', 'performance-2', mime), '성능기록부 2장서울2나1234(스캔2026-11-29).' + extension);
  }
  for (const args of [['bad-date', '123가4567', 'registration', 'image/png'], ['2026-02-30T00:00:00Z', '123가4567', 'registration', 'image/png'], ['2026-11-28T00:00:00Z', '123X4567', 'registration', 'image/png'], ['2026-11-28T00:00:00Z', '123가4567', 'unclassified', 'image/png'], ['2026-11-28T00:00:00Z', '123가4567', 'registration', 'image/gif']]) assert.equal(scannerDocumentFilename(...args), null);
});

test('explicit unresolved performance-one analysis upgrades every legacy/error state and bypasses only unresolved provider cache', async () => {
  const word = (text, x, y, width, confidence = .99) => ({ confidence, symbols: [...text].map(text => ({ text, confidence })), boundingBox: { vertices: [{ x, y }, { x: x + width, y }, { x: x + width, y: y + 30 }, { x, y: y + 30 }] } });
  const annotation = confidence => ({ text: 'PRIVATE SYNTHETIC OCR', pages: [{ width: 1000, height: 1000, blocks: [{ paragraphs: [{ words: [word('자동차성능 상태점검기록부', 100, 40, 500), word('자동차등록번호', 40, 500, 230), word('123가4567', 400, 500, 160, confidence)] }] }] }] });
  for (const state of ['pending', 'review', 'error', 'not-applicable']) {
    const body = await stored('performance-1', true, { plate: null, plateNeedsReview: true, plateStatus: 'review' });
    await f.db.query('update snote_scanner_private.analyses set plate_status=$1,plate_needs_review=$2 where scan_id=$3', [state, state !== 'not-applicable', body.item.id]);
    const before = f.state().visionCalls || 0;
    f.state().visionAnnotation = annotation(.5);
    const value = { companyId: COMPANY, id: body.item.id, revision: 1 };
    const uncertain = await invoke(analyze, f.request('/api/scanner-analysis', value)); assert.equal(uncertain.status, 200, JSON.stringify(uncertain.body)); assert.equal(uncertain.body.analysis.plateStatus, 'review');
    f.state().visionAnnotation = annotation(.99);
    const retried = await invoke(analyze, f.request('/api/scanner-analysis', value)); assert.equal(retried.status, 200, JSON.stringify(retried.body)); assert.equal(retried.body.analysis.plate, '123가4567'); assert.equal(retried.body.analysis.plateStatus, 'ready');
    const ready = await invoke(analyze, f.request('/api/scanner-analysis', value)); assert.equal(ready.status, 200); assert.equal(ready.body.analysis.plate, '123가4567'); assert.equal(f.state().visionCalls, before + 2, 'A ready result is reused; unresolved results retry only when this explicit endpoint is called');
  }
});
