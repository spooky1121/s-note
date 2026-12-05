import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createHash, randomUUID } from 'node:crypto';
import { onRequest } from '../functions/api/scanner-save.js';
import { onRequest as scannerRequest } from '../functions/api/scanner.js';
import { issueScannerDraftProof, SCANNER_DRAFT_TTL_MS } from '../functions/_shared/scanner-draft-proof.mjs';
import { registrationFilename, scannerDocumentFilename } from '../functions/_shared/scanner-registration.mjs';

const require = createRequire(import.meta.url);
const { installScannerPage2Schema } = require('./scanner-page2-schema.cjs');
const { createLinkFixture, COMPANY, FOREIGN, ACCOUNTANT, ADMIN, OWNER } = require('./scanner-draft-link.sql.cjs');
const ENV = { SUPABASE_URL: 'https://save-fixture.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'synthetic-public', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service' }, ORIGIN = 'https://save-fixture.example';
const dir = new URL('./fixtures/scanner-registration-v2260/', import.meta.url), IMAGE = fs.readFileSync(new URL('original.png', dir)), OTHER = fs.readFileSync(new URL('original-landscape.png', dir));
const sha = bytes => createHash('sha256').update(bytes).digest('hex'), reply = (body, status = 200) => Response.json(body, { status });
const groups = { registration: 'registration', 'performance-1': 'inspection1', 'performance-2': 'inspection2' };
const labels = { registration: '자동차 등록증', 'performance-1': '자동차 성능지 1장', 'performance-2': '자동차 성능지 2장', unclassified: '미분류' };
let f, originalFetch, state, turn = Promise.resolve();
const rpc = work => { const task = turn.then(work); turn = task.catch(() => {}); return task; };
const token = (actor = ACCOUNTANT, session) => Buffer.from('{"alg":"HS256"}').toString('base64url') + '.' + Buffer.from(JSON.stringify({ sub: actor, session_id: session || f.sessions.get(actor) })).toString('base64url') + '.synthetic';
const analysis = (documentType = 'registration', patch = {}) => ({ documentType, label: labels[documentType], rotation: 0, orientation: 'square', needsReview: false, plate: '123가4567', plateNeedsReview: false, plateStatus: 'ready', ...patch });
const source = (bytes = IMAGE) => ({ sha256: sha(bytes), width: 1000, height: 1000, mimeType: 'image/png' });

before(async () => {
  f = await createLinkFixture(); await installScannerPage2Schema(f.db); originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input), headers = new Headers(init.headers);
    if (url.origin !== ENV.SUPABASE_URL) { state.unexpected.push(url.origin); throw Error('External requests are forbidden in this save-only test'); }
    assert.equal(init.redirect, 'manual'); assert.equal(init.cache, 'no-store');
    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      const body = JSON.parse(init.body);
      return rpc(async () => {
        try {
          if (url.pathname.endsWith('/snote_office_context')) {
            assert.equal(headers.get('apikey'), ENV.SUPABASE_PUBLISHABLE_KEY); state.events.push('auth');
            let jwt; try { jwt = JSON.parse(Buffer.from((headers.get('authorization') || '').split('.')[1], 'base64url')); } catch { return reply({ code: '42501' }, 403); }
            if (![ACCOUNTANT, ADMIN, OWNER].includes(jwt.sub)) return reply({ code: '42501' }, 403);
            return reply(await f.context(jwt.sub, body.p_company, { session: jwt.session_id }));
          }
          assert.equal(headers.get('apikey'), ENV.SUPABASE_SERVICE_ROLE_KEY); assert.equal(headers.get('authorization'), 'Bearer ' + ENV.SUPABASE_SERVICE_ROLE_KEY);
          if (url.pathname.endsWith('/snote_scanner_link_v1')) {
            assert.deepEqual(Object.keys(body).sort(), ['p_actor', 'p_company', 'p_session', 'p_action', 'p_payload'].sort());
            await f.context(body.p_actor, body.p_company, { session: body.p_session }); state.events.push('link:' + body.p_action);
            const value = body.p_payload, base = { ok: true, companyId: body.p_company, draftId: value.draftId };
            if (body.p_action === 'cleanup_claim') return reply({ ok: true, companyId: body.p_company, files: [] });
            if (state.linkFail) return reply({ code: 'PRIVATE_LINK_PROVIDER_FAILURE', message: 'private target and plate must stay private' }, 500);
            if (body.p_action === 'prepare') {
              state.linkPrepares.push(body);
              if (state.linkReason) return reply({ ...base, status: 'skipped', reason: state.linkReason });
              if (state.linked.has(value.draftId)) return reply({ ...base, status: 'linked' });
              assert.deepEqual(Object.keys(value).sort(), ['draftId', 'sha256', 'width', 'height', 'mimeType', 'size', 'documentType', 'plate', 'filename'].sort());
              assert.equal(value.sha256, sha(IMAGE)); assert.equal(value.plate, '123가4567'); assert.equal(value.size, IMAGE.length);
              let plan = state.plans.get(value.draftId);
              if (!plan) {
                const mediaId = randomUUID(), carId = 'synthetic-car-1';
                plan = { mediaId, ownerId: OWNER, uploaderId: body.p_actor, carId, group: groups[value.documentType], bucket: 'zc-vehicle-private', mimeType: value.mimeType, size: value.size, sha256: value.sha256, path: COMPANY + '/' + body.p_actor + '/' + encodeURIComponent(carId) + '/' + mediaId + '.png' };
                state.plans.set(value.draftId, plan);
              }
              return reply({ ...base, status: 'prepared', plan: state.forgedPlan ? { ...plan, path: FOREIGN + '/forged.png' } : plan });
            }
            if (body.p_action === 'finish') {
              const plan = state.plans.get(value.draftId), stored = state.privateFiles.get(plan?.path);
              assert(stored); assert.equal(sha(stored.bytes), value.sha256); state.linked.add(value.draftId);
              if (state.revokeAfterLink) await f.db.query('update public.zc_members set active=false where user_id=$1', [body.p_actor]);
              if (state.finishLost) { state.finishLost = false; throw Object.assign(Error('Synthetic lost private finish ACK'), { transport: true }); }
              return reply({ ...base, status: 'linked' });
            }
            if (body.p_action === 'status') return reply({ ...base, status: state.linked.has(value.draftId) ? 'linked' : 'skipped', reason: 'expired' });
            assert.fail('Unexpected synthetic link action: ' + body.p_action);
          }
          if (url.pathname.endsWith('/snote_scanner_analysis_v1')) {
            state.events.push('analysis:' + body.p_action);
            if (body.p_action === 'save') { state.analysisWrites.push(body.p_payload.analysis); if (state.analysisFail) return reply({ code: 'PRIVATE_ANALYSIS_FAILURE' }, 500); }
            return reply(await f.analysis(body.p_action, body.p_payload, body.p_actor, body.p_company, { session: body.p_session }));
          }
          assert(url.pathname.endsWith('/snote_scanner_action')); state.events.push('inbox:' + body.p_action);
          const result = await f.act(body.p_action, body.p_payload, body.p_actor, body.p_company, { session: body.p_session });
          if (body.p_action === 'publish' && state.inboxPublishLost) { state.inboxPublishLost = false; throw Object.assign(Error('Synthetic lost inbox publish ACK'), { transport: true }); }
          return reply(result);
        } catch (error) { if (error.transport) throw error; return reply({ code: error.code }, error.code === '42501' ? 403 : error.code === '40001' ? 409 : 400); }
      });
    }
    assert.equal(headers.get('authorization'), 'Bearer ' + ENV.SUPABASE_SERVICE_ROLE_KEY);
    if (url.pathname.startsWith('/storage/v1/object/zc-vehicle-private/')) {
      const key = decodeURIComponent(url.pathname.split('/zc-vehicle-private/')[1]); state.events.push('private:' + init.method);
      if (init.method === 'POST') {
        assert.equal(headers.get('x-upsert'), 'false'); state.privatePosts++;
        let bytes = new Uint8Array(init.body), mime = headers.get('content-type');
        if (state.privateMode === 'mismatch') { bytes = bytes.slice(); bytes[bytes.length - 1] ^= 1; }
        if (state.privateMode === 'length') bytes = bytes.slice(0, -1);
        if (state.privateMode === 'mime') mime = 'image/jpeg';
        state.privateFiles.set(key, { bytes, mime });
        if (state.privateMode === 'lost') throw Error('Synthetic lost private upload ACK');
        return reply({}, ['collision', 'mismatch', 'length', 'mime'].includes(state.privateMode) ? 409 : 200);
      }
      assert.equal(init.method, 'GET'); state.privateGets++;
      const file = state.privateFiles.get(key); return file ? new Response(file.bytes, { headers: { 'Content-Type': file.mime } }) : reply({}, 404);
    }
    assert(url.pathname.startsWith('/storage/v1/object/snote-scanner-inbox/'));
    const key = decodeURIComponent(url.pathname.split('/snote-scanner-inbox/')[1]); state.events.push('inbox-storage:' + init.method);
    if (init.method === 'POST') {
      assert.equal(headers.get('x-upsert'), 'false'); if (state.inboxFiles.has(key)) return reply({}, 409);
      const bytes = new Uint8Array(init.body), mime = headers.get('content-type'); state.inboxFiles.set(key, { bytes, mime }); state.inboxPosts++;
      await f.db.query('insert into storage.objects(bucket_id,name,metadata) values($1,$2,$3)', ['snote-scanner-inbox', key, JSON.stringify({ mimetype: mime, size: bytes.length })]);
      if (state.inboxUploadLost) { state.inboxUploadLost = false; throw Error('Synthetic lost inbox upload ACK'); }
      return reply({ Key: key });
    }
    assert.equal(init.method, 'GET'); const file = state.inboxFiles.get(key); return file ? new Response(file.bytes, { headers: { 'Content-Type': file.mime } }) : reply({}, 404);
  };
});
after(async () => { globalThis.fetch = originalFetch; await f?.db.close(); });
beforeEach(async () => {
  await f.db.exec('truncate snote_scanner_private.scans,snote_scanner_private.requests cascade;truncate storage.objects;update auth.sessions set not_after=null');
  await f.db.query('update public.zc_members set active=true where user_id=$1', [ACCOUNTANT]);
  state = { events: [], unexpected: [], plans: new Map(), linked: new Set(), privateFiles: new Map(), inboxFiles: new Map(), privatePosts: 0, privateGets: 0, inboxPosts: 0, linkPrepares: [], analysisWrites: [] };
});
async function draft({ requestId = randomUUID(), actorId = ACCOUNTANT, sessionId = f.sessions.get(actorId), companyId = COMPANY, metadata = analysis(), sourcePatch = {}, originalPlate = metadata.documentType === 'registration' && metadata.plateStatus === 'ready' ? metadata.plate : null } = {}) {
  const result = await issueScannerDraftProof(ENV, { actorId, sessionId, companyId, check: async () => {} }, { requestId, source: { ...source(), ...sourcePatch }, analysis: metadata, originalPlate });
  return { ...result, requestId };
}
async function call(value, { actor = ACCOUNTANT, companyId = COMPANY, requestId = value.requestId, data = IMAGE, proof = value.proof, filename = 'synthetic-original.png', headers = {}, method = 'POST', query = '', extra, duplicate, session } = {}) {
  const form = new FormData(); form.append('companyId', companyId); form.append('requestId', requestId); form.append('proof', proof); form.append('file', new Blob([data], { type: 'image/png' }), filename);
  if (extra) form.append(extra, 'untrusted'); if (duplicate) form.append('proof', proof);
  const request = new Request(ORIGIN + '/api/scanner-save' + query, { method, headers: { Origin: ORIGIN, Authorization: 'Bearer ' + token(actor, session), ...headers }, ...(method === 'POST' ? { body: form } : {}) });
  const response = await onRequest({ request, env: ENV });
  return { response, status: response.status, body: await response.json() };
}
async function noWrites() {
  assert.equal(state.privatePosts, 0); assert.equal(state.inboxPosts, 0); assert.equal(state.linkPrepares.length, 0);
  for (const table of ['snote_scanner_private.scans', 'snote_scanner_private.requests', 'snote_scanner_private.analyses', 'storage.objects']) assert.equal(await f.value('select count(*)::int from ' + table), 0, table);
}
function privateResponse(result) {
  assert.match(result.response.headers.get('Cache-Control'), /private/); assert.match(result.response.headers.get('Cache-Control'), /no-store/); assert.equal(result.response.headers.get('X-Content-Type-Options'), 'nosniff');
  const text = JSON.stringify(result.body); for (const secret of [ENV.SUPABASE_SERVICE_ROLE_KEY, ENV.SUPABASE_URL, 'storage/v1', 'private target', 'PRIVATE_', 'sha256', 'fullTextAnnotation', 'proof']) assert(!text.includes(secret), secret);
  assert.deepEqual(state.unexpected, [], 'Saving a signed result never invokes Google or another external OCR');
}
const inboxAck = body => Object.fromEntries(['ok', 'companyId', 'item', 'duplicate'].map(key => [key, body[key]]));

test('verified registration saves immutable inbox bytes and analysis while deferring vehicle media until explicit selection', async () => {
  const value = await draft(), result = await call(value); assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.deepEqual(result.body.linkage, { status: 'not-applicable' });
  assert.equal(state.linkPrepares.length, 0); assert.equal(state.privatePosts, 0); assert(!state.events.includes('link:finish'));
  const row = result.body.item, read = await f.act('read', { id: row.id, revision: row.revision });
  assert.deepEqual(row, read.item); assert.equal(row.filename, 'synthetic-original.png'); assert.equal(row.mimeType, 'image/png'); assert.equal(row.size, IMAGE.length); assert.equal(result.body.duplicate, false);
  assert.deepEqual([...state.inboxFiles.values()][0].bytes, new Uint8Array(IMAGE)); assert.equal(state.privateFiles.size, 0);
  assert.deepEqual(Object.keys(result.body.analysis).sort(), ['documentType', 'label', 'rotation', 'orientation', 'needsReview', 'plate', 'plateNeedsReview', 'plateStatus', 'filename'].sort());
  assert.equal(result.body.analysis.filename, registrationFilename(row.createdAt, '123가4567')); assert.equal(result.body.analysis.plateStatus, 'ready');
  assert.deepEqual(inboxAck(result.body), { ok: true, companyId: COMPANY, item: row, duplicate: false }); privateResponse(result);
});
test('repeated verified save and lost inbox acknowledgements retain one original item without duplicate private uploads', async () => {
  state.inboxUploadLost = true; state.inboxPublishLost = true;
  const value = await draft({ metadata: analysis('performance-2') }), first = await call(value), repeated = await call(value);
  assert.equal(first.status, 200, JSON.stringify(first.body)); assert.equal(repeated.status, 200, JSON.stringify(repeated.body)); assert.equal(repeated.body.duplicate, true);
  assert.deepEqual(repeated.body.item, first.body.item); assert.equal(state.inboxPosts, 1); assert.equal(state.privatePosts, 1); assert.equal(state.linked.size, 1);
  assert.equal(await f.value('select count(*)::int from snote_scanner_private.scans'), 1); privateResponse(repeated);
});
test('no match, existing document and ambiguous targets skip private media but still save the selected original', async () => {
  for (const [reason, status] of [['not-found', 'unmatched'], ['existing-document', 'existing'], ['ambiguous', 'ambiguous'], ['invalid-target', 'unmatched'], ['vehicle-changed', 'unmatched']]) {
    state.linkReason = reason; const result = await call(await draft({ metadata: analysis('performance-2') })); assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.deepEqual(result.body.linkage, { status, group: 'inspection2' }); privateResponse(result);
  }
  assert.equal(state.privatePosts, 0); assert.equal(state.inboxPosts, 5);
});
test('actor, company, session, source bytes/dimensions and tampered proof cannot cause either write', async () => {
  const value = await draft();
  const attempts = [
    [await draft({ actorId: ADMIN }), {}, 403], [await draft({ companyId: FOREIGN }), {}, 403], [await draft({ sessionId: randomUUID() }), {}, 403],
    [value, { actor: OWNER }, 403], [value, { companyId: FOREIGN }, 403], [value, { session: randomUUID() }, 403],
    [value, { requestId: randomUUID() }, 409], [value, { data: OTHER }, 409], [await draft({ sourcePatch: { width: 999 } }), {}, 409], [await draft({ sourcePatch: { mimeType: 'image/jpeg' } }), {}, 409]
  ];
  const [encoded, signature] = value.proof.split('.'), payload = JSON.parse(Buffer.from(encoded, 'base64url')); payload.analysis.plate = '45나6789';
  attempts.push([value, { proof: Buffer.from(JSON.stringify(payload)).toString('base64url') + '.' + signature }, 403]);
  for (const [proof, options, status] of attempts) { const result = await call(proof, options); assert.equal(result.status, status, JSON.stringify(result.body)); privateResponse(result); }
  await noWrites();
});
test('expired result and expired or deactivated office login are denied before private preparation', async () => {
  const value = await draft(), now = Date.now;
  try { Date.now = () => now() + SCANNER_DRAFT_TTL_MS + 1; const result = await call(value); assert.equal(result.status, 409); assert.equal(result.body.code, 'DRAFT_EXPIRED'); } finally { Date.now = now; }
  await f.db.query("update auth.sessions set not_after=clock_timestamp()-interval'1 second' where id=$1", [f.sessions.get(ACCOUNTANT)]); assert.equal((await call(value)).status, 403);
  await f.db.exec('update auth.sessions set not_after=null'); await f.db.query('update public.zc_members set active=false where user_id=$1', [ACCOUNTANT]); assert.equal((await call(value)).status, 403); await noWrites();
});
test('private object collision and lost upload or finish ACK require exact byte verification before linking', async () => {
  for (const mode of ['collision', 'lost']) {
    state.privateMode = mode; state.finishLost = true; const result = await call(await draft({ metadata: analysis('performance-2') })); assert.equal(result.status, 200, JSON.stringify(result.body)); assert.equal(result.body.linkage.status, 'linked'); privateResponse(result);
  }
  assert.equal(state.privateGets, 2); assert.equal(state.events.filter(value => value === 'link:status').length, 2); assert.equal(state.linked.size, 2);
});
test('mismatched private SHA, byte length, MIME and forged target path never finish a link while inbox ACK stays durable', async () => {
  for (const mode of ['mismatch', 'length', 'mime', 'forged']) {
    state.privateMode = mode; state.forgedPlan = mode === 'forged'; const result = await call(await draft({ metadata: analysis('performance-2') })); assert.equal(result.status, 200, JSON.stringify(result.body)); assert.deepEqual(result.body.linkage, { status: 'error' }); privateResponse(result);
  }
  assert.equal(state.linked.size, 0); assert.equal(state.events.filter(value => value === 'link:finish').length, 0); assert.equal(state.inboxPosts, 4); assert.equal(state.privatePosts, 3);
});
test('partial link or analysis failures preserve the already committed original ACK without leaking backend errors', async () => {
  state.linkFail = true; const first = await call(await draft({ metadata: analysis('performance-2') })); assert.equal(first.status, 200, JSON.stringify(first.body)); assert.deepEqual(first.body.linkage, { status: 'error' }); assert(first.body.analysis); privateResponse(first);
  state.linkFail = false; state.analysisFail = true; const second = await call(await draft({ metadata: analysis('performance-2') })); assert.equal(second.status, 200, JSON.stringify(second.body)); assert.equal(second.body.linkage.status, 'linked'); assert(!Object.hasOwn(second.body, 'analysis'));
  assert.deepEqual((await f.act('read', { id: second.body.item.id, revision: 1 })).item, second.body.item); privateResponse(second);
});
test('authority revoked after private link aborts inbox persistence and does not return its bytes or a success ACK', async () => {
  state.revokeAfterLink = true; const result = await call(await draft({ metadata: analysis('performance-2') })); assert.equal(result.status, 403, JSON.stringify(result.body)); assert.equal(result.body.ok, false); assert(!result.body.item);
  assert.equal(state.linked.size, 1); assert.equal(state.inboxPosts, 0); assert(!state.events.includes('inbox:prepare')); assert.equal(await f.value('select count(*)::int from snote_scanner_private.scans'), 0); privateResponse(result);
});
test('performance page one defers transfer while page two retains automatic linking and old browser response compatibility', async () => {
  for (const type of ['performance-1', 'performance-2']) {
    const result = await call(await draft({ metadata: analysis(type) })); assert.equal(result.status, 200, JSON.stringify(result.body)); assert.deepEqual(result.body.linkage, type === 'performance-1' ? { status: 'not-applicable' } : { status: 'linked', group: groups[type] });
    assert.deepEqual(state.analysisWrites.at(-1), { documentType: type, label: labels[type], rotation: 0, orientation: 'square', needsReview: false, plate: '123가4567', plateNeedsReview: false, plateStatus: 'ready' });
    assert.equal(result.body.analysis.documentType, type); assert.equal(result.body.analysis.plate, null); assert.equal(result.body.analysis.filename, null); assert.equal(result.body.analysis.plateStatus, 'not-applicable'); assert.equal(result.body.analysis.plateNeedsReview, false); privateResponse(result);
  }
});
test('page-two signed plate persists through modern save and list while older tabs receive their original projection', async () => {
  const value = await draft({ metadata: analysis('performance-2') });
  const saved = await call(value, { headers: { 'X-Snote-Scanner-Format': 'v2302' } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.equal(saved.body.analysis.plate, '123가4567');
  assert.equal(saved.body.analysis.plateStatus, 'ready');
  assert.equal(saved.body.analysis.filename, scannerDocumentFilename(saved.body.item.createdAt, '123가4567', 'performance-2', 'image/png'));
  assert.deepEqual(saved.body.linkage, { status: 'linked', group: 'inspection2' });
  const list = async format => {
    const request = new Request(ORIGIN + '/api/scanner', { method: 'POST', headers: { Origin: ORIGIN, Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json', ...(format ? { 'X-Snote-Scanner-Format': format } : {}) }, body: JSON.stringify({ action: 'list', companyId: COMPANY, cursor: null }) });
    const response = await scannerRequest({ request, env: ENV }), body = await response.json();
    assert.equal(response.status, 200, JSON.stringify(body)); assert.equal(body.analysisAvailable, true);
    return body.analyses[saved.body.item.id];
  };
  assert.deepEqual(await list('v2302'), saved.body.analysis);
  for (const format of ['v2280', null]) {
    const legacy = await list(format);
    assert.deepEqual(legacy, { ...saved.body.analysis, plate: null, plateNeedsReview: false, plateStatus: 'not-applicable', filename: null });
  }
  const repeated = await call(value);
  assert.equal(repeated.status, 200); assert.equal(repeated.body.duplicate, true); assert.equal(repeated.body.analysis.plate, null);
  assert.deepEqual(await list('v2302'), saved.body.analysis);
  assert.deepEqual((await f.act('read', { id: saved.body.item.id, revision: 1 })).item, saved.body.item);
  assert.equal(state.inboxPosts, 1); assert.equal(state.privatePosts, 1); privateResponse(saved);
});
test('review and unclassified proofs save original scans without attempting a vehicle slot', async () => {
  const cases = [analysis('registration', { plate: null, plateNeedsReview: true, plateStatus: 'review' }), analysis('performance-2', { plate: null, plateNeedsReview: true, plateStatus: 'review' }), analysis('unclassified', { plate: null, plateNeedsReview: false, plateStatus: 'not-applicable', needsReview: true })];
  for (const metadata of cases) { const result = await call(await draft({ metadata })); assert.equal(result.status, 200, JSON.stringify(result.body)); assert.equal(result.body.linkage.status, metadata.documentType === 'performance-2' ? 'review' : 'not-applicable'); privateResponse(result); }
  assert.equal(state.linkPrepares.length, 0); assert.equal(state.privatePosts, 0); assert.equal(state.inboxPosts, 3);
});
test('cross-origin, malformed, duplicate and unsafe filename save requests fail before any persistence', async () => {
  const value = await draft();
  for (const [options, status] of [[{ headers: { Origin: 'https://foreign.invalid' } }, 403], [{ headers: { Authorization: '' } }, 401], [{ headers: { 'Content-Encoding': 'gzip' } }, 403], [{ extra: 'url' }, 400], [{ duplicate: true }, 400], [{ query: '?url=https://foreign.invalid' }, 400], [{ filename: '../scan.png' }, 400], [{ method: 'GET' }, 405]]) {
    const result = await call(value, options); assert.equal(result.status, status, JSON.stringify(result.body)); privateResponse(result);
  }
  await noWrites();
});
