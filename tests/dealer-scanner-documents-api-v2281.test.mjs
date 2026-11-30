import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { onRequest } from '../functions/api/dealer-scanner-documents.js';
import { onRequest as officeScanner } from '../functions/api/scanner.js';
import { onRequest as officeTransfer } from '../functions/api/scanner-transfer.js';
import { createFixture, ENV, COMPANY, FOREIGN, OWNER, ACCOUNTANT, ADMIN, IMAGE, sha } from './dealer-scanner-documents-fixture-v2281.mjs';
import { dealerScannerFilename } from '../functions/_shared/dealer-scanner-documents.mjs';

let f, originalFetch;
before(async () => { f = await createFixture(); originalFetch = globalThis.fetch; globalThis.fetch = f.transport; });
after(async () => { globalThis.fetch = originalFetch; await f.close(); });
beforeEach(async () => { await f.reset(); });
const invoke = async (route, request) => { const response = await route({ env: ENV, request }); return { status: response.status, response, body: await response.json() }; };
const target = { companyId: COMPANY, carId: 'target', plate: '123가4567' };
const candidates = (patch = {}, options = {}) => invoke(onRequest, f.request({ action: 'candidates', ...target, ...patch }, options));
const input = (row, patch = {}) => ({ action: 'import', ...target, requestId: randomUUID(), id: row.id, revision: row.revision, documentType: row.documentType, group: row.group, ...patch });
const send = (value, options = {}) => invoke(onRequest, f.request(value, options));
const media = () => f.db.query('select * from public.zc_media order by group_name,id').then(result => result.rows);
const officeStates = bodies => invoke(officeTransfer, new Request('https://transfer-fixture.example/api/scanner-transfer', { method: 'POST', headers: { Origin: 'https://transfer-fixture.example', Authorization: 'Bearer ' + f.token(ACCOUNTANT), 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'list', companyId: COMPANY, items: bodies.map(body => ({ id: body.item.id, revision: 1 })) }) }));
const rowFor = async type => { const result = await candidates(); assert.equal(result.status, 200, JSON.stringify({ body: result.body, errors: f.state().sqlErrors })); return result.body.candidates.find(row => row.documentType === type); };
function noPrivateLeak(result) {
  const text = JSON.stringify(result.body);
  for (const secret of ['sha256', 'source', 'plan', 'basis', 'path', 'proof', 'uploader', '/storage/', 'synthetic-original.png', ENV.SUPABASE_SERVICE_ROLE_KEY, ENV.SUPABASE_URL, ACCOUNTANT]) assert(!text.includes(secret), secret);
  assert.match(result.response.headers.get('Cache-Control'), /no-store/); assert.match(result.response.headers.get('Cache-Control'), /private/); assert.equal(result.response.headers.get('X-Content-Type-Options'), 'nosniff');
}

test('dealer candidates expose only three verified document types matching one owned canonical vehicle, without image reads or writes', async () => {
  for (const type of ['registration', 'performance-1', 'performance-2']) await f.seed(type);
  f.state().events.length = 0;
  const result = await candidates(); assert.equal(result.status, 200, JSON.stringify(result.body)); noPrivateLeak(result);
  assert.deepEqual(Object.keys(result.body).sort(), ['ok', 'companyId', 'ownerId', 'carId', 'plate', 'candidates', 'existingGroups', 'truncated'].sort());
  assert.equal(result.body.ownerId, OWNER); assert.equal(result.body.carId, 'target'); assert.equal(result.body.plate, '123가4567');
  assert.deepEqual(result.body.candidates.map(row => row.group), ['registration', 'inspection1', 'inspection2']);
  for (const row of result.body.candidates) {
    assert.deepEqual(Object.keys(row).sort(), ['id', 'revision', 'documentType', 'group', 'plate', 'filename', 'mimeType', 'size', 'createdAt'].sort());
    assert.equal(row.filename, dealerScannerFilename(row.createdAt, row.plate, row.documentType, row.mimeType)); assert.equal(row.size, IMAGE.length);
  }
  assert.deepEqual(result.body.existingGroups, []); assert.equal(result.body.truncated, false);
  assert.equal(f.state().privatePosts, 0); assert.equal((await media()).length, 0); assert.equal(await f.value('select count(*)::int from snote_scanner_vehicle_private.imports'), 0);
  assert(!f.state().events.some(event => /GET|snote_scanner_action|snote_scanner_analysis/.test(event)));
});

for (const [type, group] of [['registration', 'registration'], ['performance-1', 'inspection1'], ['performance-2', 'inspection2']]) test(type + ' copies exact private source bytes into the recipient dealer-owned media slot only after confirmation', async () => {
  const saved = await f.seed(type), row = await rowFor(type), result = await send(input(row));
  assert.equal(result.status, 200, JSON.stringify({ body: result.body, errors: f.state().sqlErrors })); assert.equal(result.body.status, 'linked'); noPrivateLeak(result);
  assert.deepEqual(Object.keys(result.body).sort(), ['ok', 'companyId', 'ownerId', 'carId', 'plate', 'requestId', 'id', 'revision', 'documentType', 'group', 'status', 'duplicate'].sort());
  const rows = await media(); assert.equal(rows.length, 1); const [photo] = rows;
  assert.equal(photo.owner_id, OWNER); assert.equal(photo.group_name, group); assert.equal(photo.original_name, row.filename); assert.equal(photo.meta.scannerSourceUploaderId, ACCOUNTANT);
  assert.equal(sha(f.state().bytes.get('zc-vehicle-private/' + photo.file_path).bytes), sha(IMAGE));
  const visible = await f.as('authenticated', OWNER, f.sessions.get(OWNER), () => f.db.query('select id from public.zc_media where company_id=$1 and owner_id=$2 and car_id=$3', [COMPANY, OWNER, 'target']));
  assert.deepEqual(visible.rows.map(item => item.id), [photo.id]);
  const readable = await f.as('authenticated', OWNER, f.sessions.get(OWNER), () => f.db.query('select name from storage.objects where bucket_id=$1 and name=$2', ['zc-vehicle-private', photo.file_path]));
  assert.deepEqual(readable.rows.map(item => item.name), [photo.file_path]); await f.clearClaims();
  assert.deepEqual((await f.act('read', { id: saved.item.id, revision: 1 })).item, saved.item); await f.clearClaims();
  const remaining = await candidates(); assert.deepEqual(remaining.body.existingGroups, [group]); assert.equal(remaining.body.candidates.length, 0);
});

test('performance-two uses a matching signed save receipt and never expands its durable analysis contract', async () => {
  const saved = await f.seed('performance-2');
  assert.deepEqual(saved.linkage, { status: 'unmatched', group: 'inspection2' }); assert.equal(saved.analysis.plate, null); assert.equal(saved.analysis.plateStatus, 'not-applicable');
  assert(await rowFor('performance-2'));
  await f.db.query("update snote_scanner_private.vehicle_links set source=jsonb_set(source,'{width}','999') where draft_id=(select request_id from snote_scanner_private.scans where id=$1)", [saved.item.id]);
  assert.equal((await candidates()).body.candidates.length, 0); assert.equal(f.state().privatePosts, 0);
});

test('lost copy and publication acknowledgements recover under one UUID without duplicate media', async () => {
  await f.seed(); const row = await rowFor('registration'), value = input(row); f.state().losePrivateAck = true; f.state().loseDealerFinishAck = true;
  const first = await send(value), retry = await send(value); assert.equal(first.status, 200, JSON.stringify(first.body)); assert.equal(retry.status, 200); assert.equal(retry.body.duplicate, true);
  assert.equal(first.body.status, 'linked'); assert.equal(retry.body.status, 'linked'); assert.equal(f.state().privatePosts, 1); assert.equal((await media()).length, 1); assert(f.state().events.includes('dealer:status'));
});

test('a different tab or source never overwrites a filled slot and reports existing', async () => {
  await f.seed(); await f.seed(); const list = await candidates(), [a, b] = list.body.candidates;
  assert.equal((await send(input(a))).body.status, 'linked'); const before = await media();
  const duplicateTab = await send(input(a)), otherSource = await send(input(b)); assert.equal(duplicateTab.status, 200); assert.equal(duplicateTab.body.status, 'existing'); assert.equal(otherSource.body.status, 'existing');
  assert.deepEqual(await media(), before); assert.equal(f.state().privatePosts, 1);
});

test('office transmitted checks follow the exact successful dealer import without marking another source, stale analysis or deleted media', async () => {
  for (const type of ['registration', 'performance-1']) {
    await f.reset(); const first = await f.seed(type), second = await f.seed(type), rows = (await candidates()).body.candidates;
    const row = rows.find(item => item.id === first.item.id); assert.equal((await send(input(row))).body.status, 'linked');
    let states = await officeStates([first, second]); assert.equal(states.status, 200, JSON.stringify(states.body)); assert.deepEqual(states.body.items.map(item => item.status), ['linked', 'existing']);
    await f.db.query('update snote_scanner_private.analyses set needs_review=true where scan_id=$1', [first.item.id]);
    states = await officeStates([first]); assert.equal(states.body.items[0].status, 'review');
    await f.db.query('update snote_scanner_private.analyses set needs_review=false where scan_id=$1', [first.item.id]);
    await f.db.query('delete from public.zc_media where car_id=$1', ['target']);
    states = await officeStates([first, second]); assert.deepEqual(states.body.items.map(item => item.status), ['ready', 'ready']);
  }
  await f.reset(); const back = await f.seed('performance-2'), row = await rowFor('performance-2'); await send(input(row));
  const unchanged = await officeStates([back]); assert.equal(unchanged.status, 200); assert.equal(unchanged.body.items[0].status, 'not-applicable'); assert.equal(unchanged.body.items[0].plate, null);
});

test('a document arriving during the private copy wins without being replaced', async () => {
  await f.seed(); const row = await rowFor('registration'); f.state().occupyBeforeFinish = true;
  const result = await send(input(row)); assert.equal(result.status, 200, JSON.stringify(result.body)); assert.equal(result.body.status, 'existing');
  const rows = await media(); assert.equal(rows.length, 1); assert.equal(rows[0].id, 'competing-media');
});

test('other owners, ambiguous company plates or car IDs cannot expose source metadata', async () => {
  await f.seed(); assert.equal((await candidates({ carId: 'not-owned' })).status, 409);
  await f.cars([{ id: 'other-owner', plate: '123가4567' }], ADMIN); assert.equal((await candidates()).status, 409);
  await f.cars([{ id: 'target', plate: '88나9999' }], ADMIN); assert.equal((await candidates()).status, 409);
  await f.cars([], ADMIN); await f.cars([{ id: 'target', plate: '88나9999' }]); assert.equal((await candidates()).status, 409);
  assert.equal(f.state().privatePosts, 0); assert.equal((await media()).length, 0);
});

test('office/admin actors cannot use dealer import and dealers still cannot browse or transfer through office scanner APIs', async () => {
  await f.seed(); for (const actor of [ACCOUNTANT, ADMIN]) { const result = await candidates({}, { actor }); assert.equal(result.status, 403); }
  const scanList = await invoke(officeScanner, new Request('https://transfer-fixture.example/api/scanner', { method: 'POST', headers: { Origin: 'https://transfer-fixture.example', 'Content-Type': 'application/json', Authorization: 'Bearer ' + f.token(OWNER) }, body: JSON.stringify({ action: 'list', companyId: COMPANY, cursor: null }) }));
  assert.equal(scanList.status, 403);
  const office = await invoke(officeTransfer, new Request('https://transfer-fixture.example/api/scanner-transfer', { method: 'POST', headers: { Origin: 'https://transfer-fixture.example', 'Content-Type': 'application/json', Authorization: 'Bearer ' + f.token(OWNER) }, body: JSON.stringify({ action: 'list', companyId: COMPANY, items: [] }) }));
  assert.equal(office.status, 403); assert.equal(f.state().privatePosts, 0);
});

test('displayed source revision, type, group and plate cannot be reinterpreted at confirmation', async () => {
  await f.seed(); const row = await rowFor('registration');
  for (const patch of [{ revision: 2 }, { documentType: 'performance-1', group: 'inspection1' }, { plate: '88나9999' }, { id: randomUUID() }]) { const result = await send(input(row, patch)); assert.equal(result.status, 409, JSON.stringify(result.body)); }
  assert.equal((await send(input(row, { group: 'inspection1' }))).status, 400); assert.equal(f.state().privatePosts, 0);
});

test('source deletion and reclassification after display both prevent copying', async () => {
  let saved = await f.seed(), row = await rowFor('registration');
  await f.db.query('update snote_scanner_private.analyses set needs_review=true where scan_id=$1', [saved.item.id]); assert.equal((await send(input(row))).status, 409);
  await f.reset(); saved = await f.seed(); row = await rowFor('registration'); await f.act('delete', { id: saved.item.id, expectedRevision: 1, requestId: randomUUID() }); await f.clearClaims();
  assert.equal((await send(input(row))).status, 409); assert.equal(f.state().privatePosts, 0);
});

test('post-copy role revocation, source changes and vehicle ownership changes prevent publication', async () => {
  for (const mutation of [async () => f.db.query('update public.zc_members set active=false where user_id=$1', [OWNER]), async id => f.db.query('update snote_scanner_private.analyses set needs_review=true where scan_id=$1', [id]), async () => { await f.cars([]); await f.cars([{ id: 'target', plate: '123가4567' }], ADMIN); }]) {
    await f.reset(); const saved = await f.seed(), row = await rowFor('registration'); f.state().afterDealerCopy = () => mutation(saved.item.id);
    const result = await send(input(row)); assert([403, 409].includes(result.status), JSON.stringify(result.body)); assert.equal((await media()).length, 0);
  }
});

test('a new dealer session can list candidates but cannot reuse the old session mutation UUID', async () => {
  await f.seed(); const row = await rowFor('registration'), value = input(row); assert.equal((await send(value)).status, 200);
  const session = randomUUID(); await f.db.query('insert into auth.sessions(id,user_id) values($1,$2)', [session, OWNER]);
  assert.equal((await candidates({}, { session })).status, 200); assert.equal((await send(value, { session })).status, 403); assert.equal((await media()).length, 1);
});

test('corrupted source bytes and forged server-only private plans cannot copy unrelated data', async () => {
  for (const mode of ['bytes', 'target-path', 'source-path']) {
    await f.reset(); await f.seed(); const row = await rowFor('registration');
    if (mode === 'bytes') f.state().corruptOriginal = true;
    if (mode === 'target-path') f.state().forgeDealerPlan = { path: FOREIGN + '/forged.png' };
    if (mode === 'source-path') f.state().forgeDealerSource = { path: FOREIGN + '/inbox/' + row.id + '.png' };
    const result = await send(input(row)); assert([409, 502].includes(result.status), JSON.stringify(result.body)); assert.equal(f.state().privatePosts, 0); assert.equal((await media()).length, 0); noPrivateLeak(result);
  }
});

test('candidate lists are bounded to five per empty slot and omit occupied groups', async () => {
  const saved = []; for (let i = 0; i < 6; i++) saved.push(await f.seed());
  await f.seed('performance-1'); const result = await candidates(); assert.equal(result.status, 200); assert.equal(result.body.truncated, true);
  assert.equal(result.body.candidates.filter(row => row.group === 'registration').length, 5); assert(!result.body.candidates.some(row => row.id === saved[0].item.id));
  const registration = result.body.candidates.find(row => row.group === 'registration'); await send(input(registration));
  const remaining = await candidates(); assert.deepEqual(remaining.body.existingGroups, ['registration']); assert.equal(remaining.body.candidates.length, 1); assert.equal(remaining.body.candidates[0].group, 'inspection1');
});

test('deleted recipient media is not recreated by an old acknowledgement retry', async () => {
  await f.seed(); const row = await rowFor('registration'), value = input(row); await send(value);
  await f.db.query('delete from public.zc_media where car_id=$1', ['target']); assert.equal((await send(value)).status, 409); assert.equal((await media()).length, 0);
});

test('strict input, foreign companies, origins and methods cannot reveal scanner contents', async () => {
  for (const patch of [{ companyId: FOREIGN }, { companyId: randomUUID() }]) assert.equal((await candidates(patch)).status, 403);
  for (const patch of [{ carId: '' }, { carId: '   ' }, { carId: '.' }, { carId: '..' }, { path: 'arbitrary' }, { plate: '123X4567' }]) assert.equal((await candidates(patch)).status, 400);
  assert.equal((await candidates({}, { headers: { Origin: 'https://foreign.invalid' } })).status, 403);
  assert.equal((await invoke(onRequest, new Request('https://transfer-fixture.example/api/dealer-scanner-documents'))).status, 405);
  assert.equal(f.state().privatePosts, 0); assert.equal((await media()).length, 0);
});
