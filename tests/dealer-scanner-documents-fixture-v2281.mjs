// Dealer import tests reuse the real scanner save/HMAC and isolated SQL fixture.
// Every outbound service and private Storage byte is synthetic and allowlisted.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { onRequest as saveScanner } from '../functions/api/scanner-save.js';
import { createFixture as officeFixture, ENV, ORIGIN, IMAGE, COMPANY, FOREIGN, OWNER, ACCOUNTANT, ADMIN, sha } from './scanner-transfer-fixture-v2280.mjs';
export { ENV, ORIGIN, IMAGE, COMPANY, FOREIGN, OWNER, ACCOUNTANT, ADMIN, sha };
export const FILE = '20261130090826_dealer_scanner_document_import.sql';
export const SQL = fs.readFileSync(new URL('../supabase/migrations/' + FILE, import.meta.url), 'utf8');
export const migrationSha256 = createHash('sha256').update(SQL).digest('hex');
const reply = (value, status = 200) => Response.json(value, { status });

export async function createFixture() {
  const f = await officeFixture(); await f.db.exec(SQL);
  let turn = Promise.resolve();
  const serial = work => { const result = turn.then(work); turn = result.catch(() => {}); return result; };
  const context = (actor = OWNER, company = COMPANY, options = {}) => f.as(options.role || 'authenticated', actor, options.session === undefined ? f.sessions.get(actor) : options.session, () => f.value('select public.snote_scanner_vehicle_context($1)', [company]), options.claims);
  const action = (name, payload = {}, actor = OWNER, company = COMPANY, options = {}) => f.as(options.role || 'service_role', null, null, () => f.value('select public.snote_scanner_vehicle_import_v1($1,$2,$3,$4,$5)', [actor, options.session === undefined ? f.sessions.get(actor) : options.session, company, name, JSON.stringify(payload)]), options.claims);
  const clearClaims = async () => {
    await f.db.query("select set_config('request.jwt.claim.sub','',false)");
    await f.db.query("select set_config('request.jwt.claims','{}',false)");
  };
  const transport = async (input, init = {}) => {
    const url = new URL(input), headers = new Headers(init.headers);
    if (url.origin === ENV.SUPABASE_URL && ['/rest/v1/rpc/snote_scanner_vehicle_context', '/rest/v1/rpc/snote_scanner_vehicle_import_v1'].includes(url.pathname)) {
      const body = JSON.parse(init.body); assert.equal(init.redirect, 'manual'); assert.equal(init.cache, 'no-store');
      return serial(async () => {
        try {
          let value;
          if (url.pathname.endsWith('/snote_scanner_vehicle_context')) {
            assert.equal(headers.get('apikey'), ENV.SUPABASE_PUBLISHABLE_KEY);
            const claims = JSON.parse(Buffer.from((headers.get('authorization') || '').split('.')[1], 'base64url'));
            f.state().events.push('dealer:context'); value = await context(claims.sub, body.p_company, { session: claims.session_id });
          } else {
            assert.equal(headers.get('apikey'), ENV.SUPABASE_SERVICE_ROLE_KEY); assert.equal(headers.get('authorization'), 'Bearer ' + ENV.SUPABASE_SERVICE_ROLE_KEY);
            f.state().events.push('dealer:' + body.p_action); value = await action(body.p_action, body.p_payload, body.p_actor, body.p_company, { session: body.p_session });
            if (value.plan) f.state().plans.set(value.plan.path, value.plan);
            if (body.p_action === 'finish' && f.state().loseDealerFinishAck) { f.state().loseDealerFinishAck = false; throw Object.assign(Error('Synthetic lost committed import acknowledgement'), { transport: true }); }
            if (value.plan && f.state().forgeDealerPlan) value = { ...value, plan: { ...value.plan, ...f.state().forgeDealerPlan } };
            if (value.source && f.state().forgeDealerSource) value = { ...value, source: { ...value.source, ...f.state().forgeDealerSource } };
          }
          return reply(value);
        } catch (error) {
          if (error.transport) throw error;
          f.state().sqlErrors.push({ code: error.code });
          return reply({ code: error.code }, error.code === '42501' ? 403 : ['40001', '23505'].includes(error.code) ? 409 : error.code === '54000' ? 429 : 400);
        } finally { await clearClaims(); }
      });
    }
    if (url.origin === ENV.SUPABASE_URL && url.pathname === '/storage/v1/object/zc-vehicle-private' && init.method === 'DELETE') {
      assert.equal(headers.get('authorization'), 'Bearer ' + ENV.SUPABASE_SERVICE_ROLE_KEY);
      const body = JSON.parse(init.body);
      for (const path of body.prefixes) { f.state().bytes.delete('zc-vehicle-private/' + path); await f.db.query("delete from storage.objects where bucket_id='zc-vehicle-private' and name=$1", [path]); }
      return reply({});
    }
    const privateCopy = url.origin === ENV.SUPABASE_URL && url.pathname.startsWith('/storage/v1/object/zc-vehicle-private/') && init.method === 'POST';
    try { return await f.transport(input, init); }
    finally {
      if (privateCopy && typeof f.state().afterDealerCopy === 'function') {
        const callback = f.state().afterDealerCopy; f.state().afterDealerCopy = null; await clearClaims(); await callback();
      }
    }
  };
  const reset = async () => { await clearClaims(); await f.db.exec('truncate snote_scanner_vehicle_private.imports'); await f.reset(); };
  const request = (value, { actor = OWNER, session = f.sessions.get(actor), headers: extra = {}, ...options } = {}) => new Request(ORIGIN + '/api/dealer-scanner-documents', { method: 'POST', headers: { Origin: ORIGIN, Authorization: 'Bearer ' + f.token(actor, session), 'Content-Type': 'application/json', ...extra }, body: JSON.stringify(value), ...options });
  const seed = async (documentType = 'registration', patch = {}) => {
    // Page-two keeps its existing scanner auto-link path. Save before the
    // target is present to establish a signed not-found receipt for later pull.
    const original = documentType === 'performance-2' ? await f.value("select payload from public.zc_datasets where company_id=$1 and owner_id=$2 and dataset='cars'", [COMPANY, OWNER]) : null;
    await clearClaims(); if (original) await f.cars([]);
    const previous = globalThis.fetch;
    globalThis.fetch = transport;
    try {
      const response = await saveScanner({ env: ENV, request: f.saveRequest(await f.proof(documentType, patch)) }), body = await response.json();
      assert.equal(response.status, 200, JSON.stringify({ body, errors: f.state().sqlErrors }));
      return body;
    } finally { globalThis.fetch = previous; await clearClaims(); if (original) await f.cars(original); }
  };
  await reset();
  return { ...f, context, action, transport, request, seed, reset, clearClaims, migrationSha256 };
}
