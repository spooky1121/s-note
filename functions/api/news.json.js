import { API_POLICIES, hardenAPIResponse, inspectAPIRequest, readBoundedBytes, securityResponse } from '../_shared/api-security.js';
import { newsDocument } from '../_shared/car-news.mjs';
import { onRequest as automotiveColumns } from './automotive-columns.js';
import { automotiveHeadlines } from '../_shared/automotive-headlines.mjs';

const PATH = '/api/news.json';
const MAX_BYTES = API_POLICIES[PATH].maximum;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const validId = value => typeof value === 'string' && UUID.test(value) && value !== '00000000-0000-0000-0000-000000000000';
const reply = (data, status = 200) => hardenAPIResponse(Response.json(data, { status }));
const conflict = () => reply({ ok: false, code: 'CONFLICT', error: '뉴스가 변경되었습니다. 다시 불러온 뒤 수정해 주세요.' }, 409);
const unavailable = () => reply({ ok: false, code: 'UPSTREAM_ERROR', error: '뉴스를 확인하지 못했습니다. 다시 불러와 주세요.' }, 502);

function config(env) {
  const pub = env.SUPABASE_PUBLISHABLE_KEY, service = env.SUPABASE_SERVICE_ROLE_KEY;
  if ([pub, service].some(key => typeof key !== 'string' || !/^[!-~]{1,8192}$/.test(key)) ||
      pub === service || pub.startsWith('sb_secret_') || service.startsWith('sb_publishable_')) return null;
  let url;
  try { url = new URL(env.SUPABASE_URL); } catch { return null; }
  if (url.protocol !== 'https:' || !/^[a-z0-9-]+\.supabase\.co$/.test(url.hostname) ||
      url.username || url.password || url.port || url.pathname !== '/' || url.search || url.hash) return null;
  return { origin: url.origin, pub, service };
}

function decode(bytes) {
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}

// The caller's token is used only with Auth and membership RLS. The service
// credential is used only for the fixed, server-derived private object path.
async function upstream(c, path, { jwt, body, headers } = {}) {
  const key = jwt ? c.pub : c.service, token = jwt || c.service;
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(c.origin + path, {
      method: body === undefined ? 'GET' : 'POST', cache: 'no-store', redirect: 'manual', signal: controller.signal,
      headers: { apikey: key, ...(token.startsWith('sb_secret_') ? {} : { Authorization: 'Bearer ' + token }),
        Accept: 'application/json', ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
    if (response.status >= 300 && response.status < 400) {
      void response.body?.cancel().catch(() => {});
      throw new Error('UNEXPECTED_REDIRECT');
    }
    const bytes = await readBoundedBytes(response, 65536, { timeoutMs: 8000 });
    return { response, data: bytes.length ? decode(bytes) : null };
  } finally { clearTimeout(timer); }
}

async function membership(c, jwt, write) {
  const { response, data: user } = await upstream(c, '/auth/v1/user', { jwt });
  if (!response.ok) return securityResponse([401, 403].includes(response.status) ? 'UNAUTHORIZED' : 'UPSTREAM_ERROR');
  if (!validId(user?.id) || user.is_anonymous === true || user.deleted_at ||
      Date.parse(user.banned_until) > Date.now()) return securityResponse('UNAUTHORIZED');
  const query = new URLSearchParams({ select: 'user_id,company_id,role,active', user_id: 'eq.' + user.id, active: 'eq.true', limit: '2' });
  const { response: result, data: members } = await upstream(c, '/rest/v1/zc_members?' + query, { jwt });
  if (!result.ok) return securityResponse(result.status === 401 ? 'UNAUTHORIZED' : result.status === 403 ? 'FORBIDDEN' : 'UPSTREAM_ERROR');
  const member = Array.isArray(members) && members.length === 1 ? members[0] : null;
  if (member?.user_id !== user.id || !validId(member.company_id) || member.active !== true ||
      !['admin', 'dealer', 'accountant'].includes(member.role) || (write && member.role !== 'admin')) return securityResponse('FORBIDDEN');
  return member.company_id.toLowerCase();
}

function missingObject(status, data) {
  // Storage also reports missing objects as HTTP 400 with embedded status 404.
  // A missing bucket, denied access or corrupt object must never look empty.
  return (status === 404 || (status === 400 && String(data?.statusCode) === '404')) &&
    (data?.code === 'NoSuchKey' || data?.error === 'NoSuchKey' || /^object not found$/i.test(data?.message || ''));
}

// The public feed is only a read-only supplement to a confirmed empty edition.
// Never pass the incoming request, company, user or private bindings to it.
async function emptyEdition(current, origin, env) {
  const { NAVER_NEWS_CLIENT_ID, NAVER_NEWS_CLIENT_SECRET } = env;
  let state = { columnsUnavailable: true };
  try {
    const response = await automotiveColumns({
      request: new Request(new URL('/api/automotive-columns', origin)),
      env: { NAVER_NEWS_CLIENT_ID, NAVER_NEWS_CLIENT_SECRET }
    });
    const { items, code } = await response.json();
    if (response.ok && items.length) return { ...current, columns: items };
    if (code === 'NEWS_NOT_CONFIGURED') state = { columnsConfigured: false };
    else if (response.ok) state = {};
  } catch { /* A provider outage must not block first-time publication. */ }
  // Keep general news separate from Naver's editorial-only columns and from
  // the company document. No user-provided URL or credentials reach the feed.
  const headlines = await automotiveHeadlines();
  return headlines.length ? { ...current, headlines } : { ...current, ...state };
}

async function access(c, company, edit, origin, env) {
  // zc_storage_read casts the first segment to UUID. This compact UUID is
  // outside the 36-character zc_storage_delete namespace, and snote-news can
  // never be the uploader UUID required by zc_storage_insert.
  const key = 'zc-vehicle-private/' + company.replaceAll('-', '') + '/snote-news/news.json';
  const path = '/storage/v1/object/' + key;
  const { response, data } = await upstream(c, path, { headers: { 'Cache-Control': 'no-cache' } });
  if (!response.ok && !missingObject(response.status, data)) return unavailable();
  const current = response.ok ? newsDocument(data, { stored: true }) : { updatedAt: null, items: [] };
  if (!edit) return reply(current.items.length ? current : await emptyEdition(current, origin, env));
  if (edit.updatedAt !== current.updatedAt) return conflict();

  const previous = current.updatedAt ? Date.parse(current.updatedAt) : 0;
  const saved = { updatedAt: new Date(Math.max(Date.now(), previous + 1)).toISOString(), items: edit.items };
  const etag = response.headers.get('ETag');
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=0', 'x-upsert': String(response.ok) };
  // Never overwrite a concurrent first creation. Also send the version
  // precondition when Storage supplies a strong ETag for an existing file.
  if (!response.ok) headers['If-None-Match'] = '*';
  else if (etag?.startsWith('"')) headers['If-Match'] = etag;
  const upload = await upstream(c, path, { body: saved, headers });
  if ([409, 412].includes(upload.response.status) ||
      (upload.response.status === 400 && (['409', '412'].includes(String(upload.data?.statusCode)) ||
        ['Duplicate', 'ResourceAlreadyExists', 'PreconditionFailed'].includes(upload.data?.code || upload.data?.error)))) return conflict();
  if (!upload.response.ok || upload.data?.Key !== key) return unavailable();
  return reply(saved);
}

export async function onRequest({ request, env = {} }) {
  const checked = inspectAPIRequest(request);
  if (checked.response) return checked.response;
  if (checked.path !== PATH || new URL(request.url).search) return securityResponse('INVALID_REQUEST');
  const c = config(env);
  if (!c) return reply({ ok: false, code: 'SETUP_REQUIRED', error: '뉴스 저장소 설정을 확인해 주세요.' }, 503);
  try {
    const write = request.method === 'POST';
    const company = await membership(c, request.headers.get('Authorization').slice(7), write);
    if (company instanceof Response) return company;
    let edit;
    if (write) {
      try { edit = newsDocument(decode(await readBoundedBytes(request, MAX_BYTES))); }
      catch (error) {
        if (['PAYLOAD_TOO_LARGE', 'REQUEST_TIMEOUT'].includes(error?.code)) return securityResponse(error.code);
        return reply({ ok: false, code: 'INVALID_REQUEST', error: '뉴스 항목과 중복 여부를 확인해 주세요.' }, 400);
      }
    }
    return await access(c, company, edit, new URL(request.url).origin, env);
  } catch { return unavailable(); }
}
