// Real isolated SQL and image validation; HTTP/Storage transport is synthetic.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash, randomUUID } from 'node:crypto';
import { issueScannerDraftProof } from '../functions/_shared/scanner-draft-proof.mjs';
const require = createRequire(import.meta.url);
const SQL = require('./scanner-document-transfer.sql.cjs');
const { SQL: page2SQL } = require('./scanner-page2-schema.cjs');
export const { COMPANY, FOREIGN, ACCOUNTANT, ADMIN, OWNER } = SQL;
export const ENV = { SUPABASE_URL: 'https://transfer-fixture.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'synthetic-public', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service', GOOGLE_VISION_API_KEY: 'synthetic-google' };
export const ORIGIN = 'https://transfer-fixture.example';
export const IMAGE = fs.readFileSync(new URL('./fixtures/scanner-registration-v2260/original.png', import.meta.url));
export const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const reply = (value, status = 200) => Response.json(value, { status });
const labels = { registration: '자동차 등록증', 'performance-1': '자동차 성능지 1장', 'performance-2': '자동차 성능지 2장', unclassified: '미분류' };

export async function createFixture() {
  const f = await SQL.createTransferFixture();
  await f.db.exec(page2SQL());
  let state, turn = Promise.resolve();
  const serial = task => { const next = turn.then(task); turn = next.catch(() => {}); return next; };
  const token = (actor = ACCOUNTANT, session = f.sessions.get(actor)) => Buffer.from('{"alg":"HS256"}').toString('base64url') + '.' + Buffer.from(JSON.stringify({ sub: actor, session_id: session })).toString('base64url') + '.synthetic';
  const reset = async () => {
    await f.db.query("select set_config('request.jwt.claim.sub','',false)");
    await f.db.exec('truncate snote_scanner_private.transfer_requests,snote_scanner_private.vehicle_links,snote_scanner_private.scans,snote_scanner_private.requests,public.zc_media,storage.objects cascade');
    await f.db.exec('update public.zc_members set active=true;update auth.sessions set not_after=null');
    await f.db.query("delete from public.zc_datasets where dataset='cars'");
    await f.cars([{ id: 'target', plate: '123가4567', status: '판매중' }]);
    state = { bytes: new Map(), plans: new Map(), events: [], privatePosts: 0, inboxPosts: 0, sqlErrors: [], unexpected: [] };
  };
  const transport = async (input, init = {}) => {
    const url = new URL(input), headers = new Headers(init.headers);
    if (url.origin === 'https://vision.googleapis.com' && state.visionAnnotation) {
      assert.equal(url.pathname, '/v1/images:annotate'); assert.equal(url.searchParams.get('key'), ENV.GOOGLE_VISION_API_KEY);
      const body = JSON.parse(init.body); assert.equal(sha(Buffer.from(body.requests[0].image.content, 'base64')), sha(IMAGE));
      state.visionCalls = (state.visionCalls || 0) + 1;
      return reply({ responses: [{ fullTextAnnotation: state.visionAnnotation }] });
    }
    assert.equal(url.origin, ENV.SUPABASE_URL, 'No external OCR or production service may be called');
    assert.equal(init.redirect, 'manual'); assert.equal(init.cache, 'no-store');
    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      const body = JSON.parse(init.body);
      return serial(async () => {
        try {
          if (url.pathname.endsWith('/snote_office_context')) {
            assert.equal(headers.get('apikey'), ENV.SUPABASE_PUBLISHABLE_KEY);
            const claims = JSON.parse(Buffer.from((headers.get('authorization') || '').split('.')[1], 'base64url'));
            state.events.push('auth');
            return reply(await f.context(claims.sub, body.p_company, { session: claims.session_id }));
          }
          assert.equal(headers.get('apikey'), ENV.SUPABASE_SERVICE_ROLE_KEY);
          assert.equal(headers.get('authorization'), 'Bearer ' + ENV.SUPABASE_SERVICE_ROLE_KEY);
          const route = url.pathname.split('/').at(-1), options = { session: body.p_session };
          state.events.push(route + ':' + body.p_action);
          let value;
          if (route === 'snote_scanner_transfer_v1') value = await f.transfer(body.p_action, body.p_payload, body.p_actor, body.p_company, options);
          else if (route === 'snote_scanner_link_v1') value = await f.link(body.p_action, body.p_payload, body.p_actor, body.p_company, options);
          else if (route === 'snote_scanner_analysis_v1') value = await f.legacyAnalysis(body.p_action, body.p_payload, body.p_actor, body.p_company, options);
          else { assert.equal(route, 'snote_scanner_action'); value = await f.act(body.p_action, body.p_payload, body.p_actor, body.p_company, options); }
          if (value.plan) state.plans.set(value.plan.path, value.plan);
          if (route === 'snote_scanner_transfer_v1' && body.p_action === 'finish' && state.loseFinishAck) { state.loseFinishAck = false; throw Object.assign(Error('Synthetic lost finish acknowledgement'), { transport: true }); }
          if (route === 'snote_scanner_transfer_v1' && body.p_action === 'prepare' && state.forgePlan && value.plan) value = { ...value, plan: { ...value.plan, ...state.forgePlan } };
          return reply(value);
        } catch (error) {
          if (error.transport) throw error;
          state.sqlErrors.push({ code: error.code });
          return reply({ code: error.code }, error.code === '42501' ? 403 : ['40001', '23505'].includes(error.code) ? 409 : error.code === '54000' ? 429 : 400);
        } finally {
          // Each synthetic HTTP request has its own JWT context. Do not let
          // the single test connection retain the previous office-read JWT.
          await f.db.query("select set_config('request.jwt.claim.sub','',false)");
          await f.db.query("select set_config('request.jwt.claims','{}',false)");
        }
      });
    }
    assert.equal(headers.get('authorization'), 'Bearer ' + ENV.SUPABASE_SERVICE_ROLE_KEY);
    const match = /^\/storage\/v1\/object\/(zc-vehicle-private|snote-scanner-inbox)\/(.+)$/.exec(url.pathname);
    assert(match, 'Only existing private image buckets may be accessed');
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
        const plan = state.plans.get(path); assert(plan); await f.copy(plan);
        if (state.revokeBeforeFinish) await f.db.query('update public.zc_members set active=false where user_id=$1', [ACCOUNTANT]);
        if (state.changeAnalysisBeforeFinish) await f.db.query("update snote_scanner_private.analyses set needs_review=true where scan_id=$1", [state.changeAnalysisBeforeFinish]);
        if (state.occupyBeforeFinish) await f.db.query("insert into public.zc_media(company_id,owner_id,id,car_id,file_path,original_name,mime_type,file_size,group_name) values($1,$2,'competing-media','target','synthetic-competing.png','other.png','image/png',1,$3)", [COMPANY, OWNER, plan.group]);
        if (state.losePrivateAck) { state.losePrivateAck = false; throw Error('Synthetic lost copy acknowledgement'); }
      } else {
        state.inboxPosts++;
        await f.db.query('insert into storage.objects(bucket_id,name,metadata) values($1,$2,$3)', [bucket, path, JSON.stringify({ mimetype: mimeType, size: bytes.length })]);
      }
      return reply({ Key: path });
    }
    assert.equal(init.method, 'GET');
    const value = state.bytes.get(key);
    if (!value) return reply({}, 404);
    let bytes = value.bytes;
    if (state.corruptOriginal && bucket === 'snote-scanner-inbox') { bytes = bytes.slice(); bytes[bytes.length - 1] ^= 1; }
    return new Response(bytes, { headers: { 'Content-Type': value.mimeType } });
  };
  const proof = async (documentType = 'registration', patch = {}) => {
    const requestId = randomUUID(), analysis = { documentType, label: labels[documentType], rotation: 0, orientation: 'square', needsReview: false, plate: '123가4567', plateNeedsReview: false, plateStatus: 'ready', ...patch };
    const signed = await issueScannerDraftProof(ENV, { companyId: COMPANY, actorId: ACCOUNTANT, sessionId: f.sessions.get(ACCOUNTANT), check: async () => {} }, { requestId, source: { sha256: sha(IMAGE), width: 1000, height: 1000, mimeType: 'image/png' }, analysis, originalPlate: documentType === 'registration' && analysis.plateStatus === 'ready' ? analysis.plate : null });
    return { requestId, proof: signed.proof };
  };
  const headers = (actor = ACCOUNTANT, modern = true) => ({ Origin: ORIGIN, Authorization: 'Bearer ' + token(actor), ...(modern ? { 'X-Snote-Scanner-Format': 'v2280' } : {}) });
  const saveRequest = (signed, modern = true) => {
    const body = new FormData(); body.append('companyId', COMPANY); body.append('requestId', signed.requestId); body.append('proof', signed.proof); body.append('file', new Blob([IMAGE], { type: 'image/png' }), 'synthetic-original.png');
    return new Request(ORIGIN + '/api/scanner-save', { method: 'POST', headers: headers(ACCOUNTANT, modern), body });
  };
  const request = (path, value, { actor = ACCOUNTANT, modern = true, headers: extra = {}, ...options } = {}) => new Request(ORIGIN + path, { method: 'POST', headers: { ...headers(actor, modern), 'Content-Type': 'application/json', ...extra }, body: JSON.stringify(value), ...options });
  await reset();
  return { ...f, token, headers, proof, saveRequest, request, transport, reset, state: () => state, close: () => f.db.close() };
}
