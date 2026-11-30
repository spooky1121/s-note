// Current scanner/vehicle SQL plus additive insurance metadata, with synthetic
// HTTP, Vision annotations and private Storage bytes. No hosted service is used.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { createFixture as dealerFixture, ENV, ORIGIN, IMAGE, COMPANY, FOREIGN, OWNER, ACCOUNTANT, ADMIN, sha } from './dealer-scanner-documents-fixture-v2281.mjs';
import { issueScannerDraftProof } from '../functions/_shared/scanner-draft-proof.mjs';
import { inspectOfficeImage } from '../functions/_shared/office-image.js';
import { onRequest as saveScanner } from '../functions/api/scanner-save.js';
export { ENV, ORIGIN, IMAGE, COMPANY, FOREIGN, OWNER, ACCOUNTANT, ADMIN, sha };
export const INSURANCE_TYPE = 'performance-insurance', INSURANCE_LABEL = '성능기록부 보험확인서';
export const FILE = '20261130114350_scanner_performance_insurance_analysis.sql';
export const SQL = fs.readFileSync(new URL('../supabase/migrations/' + FILE, import.meta.url), 'utf8');
export const migrationSha256 = createHash('sha256').update(SQL).digest('hex');
const reply = (value, status = 200) => Response.json(value, { status });
const LABELS = { registration: '자동차 등록증', 'performance-1': '자동차 성능지 1장', 'performance-2': '자동차 성능지 2장', 'performance-insurance': INSURANCE_LABEL, unclassified: '미분류' };
const word = (text, x, y, width, confidence = .99) => ({ confidence, symbols: [...text].map(text => ({ text, confidence })), boundingBox: { vertices: [{ x, y }, { x: x + width, y }, { x: x + width, y: y + 30 }, { x, y: y + 30 }] } });
export function annotation({ insurance = true, plate = '123가4567', confidence = .99, registrationMention = true, omittedPhrase = null } = {}) {
  const words = insurance ? [['자동차성능', 40, 40, 260], ['상태점검책임보험', 40, 100, 360], ['보험가입확인서', 40, 160, 330]].filter(row => row[0] !== omittedPhrase).map(row => word(...row)) : [word('자동차성능 상태점검기록부', 40, 40, 600)];
  if (registrationMention && insurance) words.push(word('자동차등록증', 40, 220, 320));
  words.push(word('자동차등록번호', 40, 400, 230), word(plate, 400, 400, 160, confidence));
  return { text: 'PRIVATE SYNTHETIC OCR', pages: [{ width: 1000, height: 1000, blocks: [{ paragraphs: [{ words }] }] }] };
}

export async function createFixture() {
  const f = await dealerFixture(); await f.db.exec(SQL);
  const previousTransport = f.transport;
  let turn = Promise.resolve();
  const serial = work => { const result = turn.then(work); turn = result.catch(() => {}); return result; };
  const transport = async (input, init = {}) => {
    const url = new URL(input), headers = new Headers(init.headers);
    if (url.origin === ENV.SUPABASE_URL && url.pathname === '/rest/v1/rpc/snote_scanner_analysis_v1') {
      const body = JSON.parse(init.body); assert.equal(headers.get('apikey'), ENV.SUPABASE_SERVICE_ROLE_KEY); assert.equal(headers.get('authorization'), 'Bearer ' + ENV.SUPABASE_SERVICE_ROLE_KEY);
      return serial(async () => {
        try {
          f.state().events.push('insurance-analysis:' + body.p_action);
          if (body.p_action === 'save' && typeof f.state().beforeAnalysisSave === 'function') await f.state().beforeAnalysisSave(body);
          return reply(await f.legacyAnalysis(body.p_action, body.p_payload, body.p_actor, body.p_company, { session: body.p_session }));
        } catch (error) { f.state().sqlErrors.push({ code: error.code }); return reply({ code: error.code }, error.code === '42501' ? 403 : ['40001', '23505'].includes(error.code) ? 409 : 400); }
        finally { await f.clearClaims(); }
      });
    }
    const storage = /^\/storage\/v1\/object\/snote-scanner-inbox\/(.+)$/.exec(url.pathname);
    if (url.origin === ENV.SUPABASE_URL && storage) {
      assert.equal(headers.get('authorization'), 'Bearer ' + ENV.SUPABASE_SERVICE_ROLE_KEY);
      const path = decodeURIComponent(storage[1]), key = 'snote-scanner-inbox/' + path; f.state().events.push('snote-scanner-inbox:' + init.method);
      if (init.method === 'POST') {
        assert.equal(headers.get('x-upsert'), 'false'); if (f.state().bytes.has(key)) return reply({}, 409);
        const bytes = new Uint8Array(init.body), mimeType = headers.get('content-type'); inspectOfficeImage(bytes, mimeType);
        f.state().bytes.set(key, { bytes, mimeType }); f.state().inboxPosts++;
        await f.db.query('insert into storage.objects(bucket_id,name,metadata) values($1,$2,$3)', ['snote-scanner-inbox', path, JSON.stringify({ mimetype: mimeType, size: bytes.length })]);
        return reply({ Key: path });
      }
      assert.equal(init.method, 'GET'); const file = f.state().bytes.get(key); if (!file) return reply({}, 404);
      let bytes = file.bytes; if (f.state().corruptOriginal) { bytes = bytes.slice(); bytes[bytes.length - 1] ^= 1; }
      return new Response(bytes, { headers: { 'Content-Type': file.mimeType } });
    }
    return previousTransport(input, init);
  };
  const requestScanner = (path, value, { format = 'v2282', actor = ACCOUNTANT, headers: extra = {}, ...options } = {}) => new Request(ORIGIN + path, { method: 'POST', headers: { Origin: ORIGIN, Authorization: 'Bearer ' + f.token(actor), 'Content-Type': 'application/json', ...(format ? { 'X-Snote-Scanner-Format': format } : {}), ...extra }, body: JSON.stringify(value), ...options });
  const draftRequest = ({ requestId = randomUUID(), format = 'v2282', data = IMAGE, mimeType = 'image/png', filename = 'original scan.png' } = {}) => {
    const body = new FormData(); body.append('phase', 'analyze'); body.append('companyId', COMPANY); body.append('requestId', requestId); body.append('file', new Blob([data], { type: mimeType }), filename);
    return new Request(ORIGIN + '/api/scanner-draft', { method: 'POST', headers: { Origin: ORIGIN, Authorization: 'Bearer ' + f.token(ACCOUNTANT), ...(format ? { 'X-Snote-Scanner-Format': format } : {}) }, body });
  };
  const signed = async (documentType = INSURANCE_TYPE, { requestId = randomUUID(), data = IMAGE, mimeType = 'image/png', ...patch } = {}) => {
    const dimensions = inspectOfficeImage(data, mimeType), analysis = { documentType, label: LABELS[documentType], rotation: 0, orientation: dimensions.width === dimensions.height ? 'square' : dimensions.width > dimensions.height ? 'landscape' : 'portrait', needsReview: false, plate: '123가4567', plateNeedsReview: false, plateStatus: 'ready', ...patch };
    const value = await issueScannerDraftProof(ENV, { actorId: ACCOUNTANT, sessionId: f.sessions.get(ACCOUNTANT), companyId: COMPANY, check: async () => {} }, { requestId, source: { sha256: sha(data), width: dimensions.width, height: dimensions.height, mimeType }, analysis, originalPlate: documentType === 'registration' && analysis.plateStatus === 'ready' ? analysis.plate : null });
    return { ...value, requestId, data, mimeType, analysis };
  };
  const saveRequestSigned = (value, { format = 'v2282', filename = 'original scan.png' } = {}) => {
    const body = new FormData(); body.append('companyId', COMPANY); body.append('requestId', value.requestId); body.append('proof', value.proof); body.append('file', new Blob([value.data || IMAGE], { type: value.mimeType || 'image/png' }), filename);
    return new Request(ORIGIN + '/api/scanner-save', { method: 'POST', headers: { Origin: ORIGIN, Authorization: 'Bearer ' + f.token(ACCOUNTANT), ...(format ? { 'X-Snote-Scanner-Format': format } : {}) }, body });
  };
  const seedInsurance = async (patch = {}, options = {}) => {
    const value = await signed(INSURANCE_TYPE, patch), previous = globalThis.fetch; globalThis.fetch = transport;
    try { const response = await saveScanner({ env: ENV, request: saveRequestSigned(value, options) }), body = await response.json(); assert.equal(response.status, 200, JSON.stringify({ body, errors: f.state().sqlErrors })); return { ...body, signed: value }; }
    finally { globalThis.fetch = previous; await f.clearClaims(); }
  };
  return { ...f, transport, requestScanner, draftRequest, signed, saveRequestSigned, seedInsurance, insuranceMigrationSha256: migrationSha256 };
}
