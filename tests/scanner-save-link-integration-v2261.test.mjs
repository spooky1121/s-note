// Full save handler + real HMAC + real PostgreSQL link/inbox/analysis RPCs.
// Only HTTP transport and Storage bytes are synthetic. No hosted services.
import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createHash, randomUUID } from 'node:crypto';
import { onRequest } from '../functions/api/scanner-save.js';
import { issueScannerDraftProof } from '../functions/_shared/scanner-draft-proof.mjs';

const require = createRequire(import.meta.url);
const { createLinkFixture, COMPANY, ACCOUNTANT, ADMIN, OWNER } = require('./scanner-draft-link.sql.cjs');
const ENV = { SUPABASE_URL: 'https://real-sql-fixture.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'synthetic-public', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service' };
const ORIGIN = 'https://real-sql-fixture.example', IMAGE = fs.readFileSync(new URL('./fixtures/scanner-registration-v2260/original.png', import.meta.url));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const reply = (body, status = 200) => Response.json(body, { status });
const labels = { registration: '자동차 등록증', 'performance-1': '자동차 성능지 1장', 'performance-2': '자동차 성능지 2장' };
let f, originalFetch, state, turn = Promise.resolve();
const rpc = work => { const task = turn.then(work); turn = task.catch(() => {}); return task; };
const token = actor => Buffer.from('{"alg":"HS256"}').toString('base64url') + '.' + Buffer.from(JSON.stringify({ sub: actor, session_id: f.sessions.get(actor) })).toString('base64url') + '.synthetic';

before(async () => {
  f = await createLinkFixture(); originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input), headers = new Headers(init.headers);
    assert.equal(url.origin, ENV.SUPABASE_URL, 'Save cannot contact Google or another external service');
    assert.equal(init.redirect, 'manual'); assert.equal(init.cache, 'no-store');
    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      const body = JSON.parse(init.body);
      return rpc(async () => {
        try {
          if (url.pathname.endsWith('/snote_office_context')) {
            assert.equal(headers.get('apikey'), ENV.SUPABASE_PUBLISHABLE_KEY);
            const jwt = JSON.parse(Buffer.from((headers.get('authorization') || '').split('.')[1], 'base64url'));
            state.events.push('office:context');
            return reply(await f.context(jwt.sub, body.p_company, { session: jwt.session_id }));
          }
          assert.equal(headers.get('apikey'), ENV.SUPABASE_SERVICE_ROLE_KEY);
          assert.equal(headers.get('authorization'), 'Bearer ' + ENV.SUPABASE_SERVICE_ROLE_KEY);
          if (url.pathname.endsWith('/snote_scanner_link_v1')) {
            state.events.push('link:' + body.p_action);
            const result = await f.link(body.p_action, body.p_payload, body.p_actor, body.p_company, { session: body.p_session });
            if (body.p_action === 'prepare' && result.plan) state.plans.set(result.plan.path, result.plan);
            if (body.p_action === 'finish' && state.loseFinishAck) { state.loseFinishAck = false; throw Object.assign(Error('Synthetic lost committed link ACK'), { transport: true }); }
            return reply(result);
          }
          if (url.pathname.endsWith('/snote_scanner_analysis_v1')) {
            state.events.push('analysis:' + body.p_action);
            return reply(await f.analysis(body.p_action, body.p_payload, body.p_actor, body.p_company, { session: body.p_session }));
          }
          assert(url.pathname.endsWith('/snote_scanner_action'));
          state.events.push('inbox:' + body.p_action);
          return reply(await f.act(body.p_action, body.p_payload, body.p_actor, body.p_company, { session: body.p_session }));
        } catch (error) {
          if (error.transport) throw error;
          state.sqlErrors.push({ code: error.code, message: error.message });
          return reply({ code: error.code }, error.code === '42501' ? 403 : error.code === '40001' ? 409 : 400);
        }
      });
    }
    assert.equal(headers.get('authorization'), 'Bearer ' + ENV.SUPABASE_SERVICE_ROLE_KEY);
    const match = /^\/storage\/v1\/object\/(zc-vehicle-private|snote-scanner-inbox)\/(.+)$/.exec(url.pathname);
    assert(match, 'Only the two existing private image buckets may be used');
    const [, bucket, encoded] = match, path = decodeURIComponent(encoded), key = bucket + '/' + path;
    state.events.push(bucket + ':' + init.method);
    if (init.method === 'POST') {
      assert.equal(headers.get('x-upsert'), 'false');
      if (state.bytes.has(key)) return reply({}, 409);
      const bytes = new Uint8Array(init.body), mimeType = headers.get('content-type');
      assert.equal(sha(bytes), sha(IMAGE)); assert.equal(mimeType, 'image/png');
      state.bytes.set(key, { bytes, mimeType });
      if (bucket === 'zc-vehicle-private') {
        state.privatePosts++;
        const plan = state.plans.get(path); assert(plan); assert.equal(plan.sha256, sha(bytes));
        assert.equal(plan.size, bytes.length); assert.equal(plan.mimeType, mimeType);
        await f.copy(plan);
        if (state.losePrivateAck) { state.losePrivateAck = false; throw Error('Synthetic lost private copy ACK'); }
      } else {
        state.inboxPosts++;
        await f.db.query('insert into storage.objects(bucket_id,name,metadata) values($1,$2,$3)', [bucket, path, JSON.stringify({ mimetype: mimeType, size: bytes.length })]);
      }
      return reply({ Key: path });
    }
    assert.equal(init.method, 'GET');
    const file = state.bytes.get(key);
    return file ? new Response(file.bytes, { headers: { 'Content-Type': file.mimeType } }) : reply({}, 404);
  };
});
after(async () => { globalThis.fetch = originalFetch; await f?.db.close(); });
beforeEach(async () => {
  await f.db.query("select set_config('request.jwt.claim.sub','',false)");
  await f.db.exec('truncate snote_scanner_private.vehicle_links,snote_scanner_private.scans,snote_scanner_private.requests,public.zc_media,storage.objects cascade');
  await f.db.query("delete from public.zc_datasets where dataset='cars'");
  await f.cars([{ id: 'synthetic car / 1', plate: '１２３ 가-４５６７', status: '판매중', model: 'Synthetic vehicle' }]);
  state = { bytes: new Map(), plans: new Map(), events: [], sqlErrors: [], privatePosts: 0, inboxPosts: 0 };
});

async function draft(documentType = 'registration') {
  const requestId = randomUUID(), metadata = { documentType, label: labels[documentType], rotation: 0, orientation: 'square', needsReview: false, plate: '123가4567', plateNeedsReview: false, plateStatus: 'ready' };
  const result = await issueScannerDraftProof(ENV, { actorId: ACCOUNTANT, sessionId: f.sessions.get(ACCOUNTANT), companyId: COMPANY, check: async () => {} }, {
    requestId, source: { sha256: sha(IMAGE), width: 1000, height: 1000, mimeType: 'image/png' }, analysis: metadata, originalPlate: documentType === 'registration' ? metadata.plate : null
  });
  return { requestId, proof: result.proof };
}
async function save(value) {
  const form = new FormData(); form.append('companyId', COMPANY); form.append('requestId', value.requestId); form.append('proof', value.proof); form.append('file', new Blob([IMAGE], { type: 'image/png' }), 'synthetic-selected.png');
  const response = await onRequest({ env: ENV, request: new Request(ORIGIN + '/api/scanner-save', { method: 'POST', headers: { Origin: ORIGIN, Authorization: 'Bearer ' + token(ACCOUNTANT) }, body: form }) });
  const body = await response.json(); assert.equal(response.status, 200, JSON.stringify({ body, sqlErrors: state.sqlErrors }));
  assert.deepEqual(state.sqlErrors, []);
  const text = JSON.stringify(body);
  for (const privateValue of ['proof', 'sha256', 'file_path', '/storage/v1', ENV.SUPABASE_SERVICE_ROLE_KEY]) assert(!text.includes(privateValue));
  return body;
}
const mediaRows = () => f.db.query('select * from public.zc_media order by group_name,id').then(result => result.rows);

test('real signed save executes real SQL link plan/copy/finish before real inbox publish and fills canonical registration slot', async () => {
  const value = await draft(), body = await save(value);
  assert.deepEqual(body.linkage, { status: 'linked', group: 'registration' });
  assert(state.events.indexOf('link:finish') < state.events.indexOf('inbox:prepare'));
  assert(state.events.indexOf('zc-vehicle-private:POST') < state.events.indexOf('snote-scanner-inbox:POST'));
  const rows = await mediaRows(); assert.equal(rows.length, 1);
  const [row] = rows, [plan] = state.plans.values();
  assert.equal(row.company_id, COMPANY); assert.equal(row.owner_id, ACCOUNTANT); assert.equal(plan.ownerId, OWNER);
  assert.equal(row.car_id, 'synthetic car / 1'); assert.equal(row.group_name, 'registration');
  assert.equal(row.id, plan.mediaId); assert.equal(row.file_path, plan.path); assert.equal(row.original_name, 'synthetic-selected.png');
  assert.equal(row.mime_type, 'image/png'); assert.equal(row.file_size, IMAGE.length);
  assert.equal(row.meta.scannerDraftId, value.requestId); assert.equal(row.meta.scannerSourceSha256, sha(IMAGE));
  assert.equal(sha(state.bytes.get('zc-vehicle-private/' + row.file_path).bytes), sha(IMAGE));
  assert.deepEqual((await f.act('read', { id: body.item.id, revision: 1 })).item, body.item);
  assert.equal(body.item.filename, 'synthetic-selected.png'); assert.equal(body.analysis.plateStatus, 'ready');
  assert.equal(await f.value('select count(*)::int from snote_scanner_private.vehicle_links where status=\'linked\''), 1);
});

test('real SQL receipts recover lost private upload and link ACKs and duplicate save never recopies or inserts a second item', async () => {
  state.losePrivateAck = true; state.loseFinishAck = true;
  const value = await draft(), first = await save(value), repeated = await save(value);
  assert.deepEqual(first.linkage, { status: 'linked', group: 'registration' }); assert.deepEqual(repeated.linkage, first.linkage);
  assert.equal(repeated.duplicate, true); assert.deepEqual(repeated.item, first.item);
  assert(state.events.includes('link:status')); assert(state.events.includes('zc-vehicle-private:GET'));
  assert.equal(state.privatePosts, 1); assert.equal(state.inboxPosts, 1); assert.equal((await mediaRows()).length, 1);
  assert.equal(await f.value('select count(*)::int from snote_scanner_private.vehicle_links'), 1);
  assert.equal(await f.value('select count(*)::int from snote_scanner_private.scans'), 1);
});

test('a new selected draft with an occupied document slot is skipped by real SQL without touching original vehicle media', async () => {
  const first = await save(await draft()), before = await mediaRows();
  const original = state.bytes.get('zc-vehicle-private/' + before[0].file_path).bytes.slice();
  const second = await save(await draft());
  assert.deepEqual(second.linkage, { status: 'existing', group: 'registration' });
  assert.notEqual(first.item.id, second.item.id); assert.equal(second.duplicate, false);
  assert.deepEqual(await mediaRows(), before); assert.deepEqual(state.bytes.get('zc-vehicle-private/' + before[0].file_path).bytes, original);
  assert.equal(state.privatePosts, 1); assert.equal(state.inboxPosts, 2);
  assert.equal(await f.value('select count(*)::int from snote_scanner_private.vehicle_links where reason=\'existing-document\''), 1);
});

test('real signed performance pages attach to separate canonical slots while legacy analysis9 stays classification only', async () => {
  for (const [type, group] of [['performance-1', 'inspection1'], ['performance-2', 'inspection2']]) {
    const body = await save(await draft(type));
    assert.deepEqual(body.linkage, { status: 'linked', group });
    assert.equal(body.analysis.documentType, type); assert.equal(body.analysis.plate, null);
    assert.equal(body.analysis.filename, null); assert.equal(body.analysis.plateStatus, 'not-applicable');
  }
  assert.deepEqual((await mediaRows()).map(row => row.group_name), ['inspection1', 'inspection2']);
  assert.equal(state.privatePosts, 2); assert.equal(state.inboxPosts, 2);
});
