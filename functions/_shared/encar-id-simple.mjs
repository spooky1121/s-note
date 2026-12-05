import { verifyEncarBase } from './encar-ad-price.mjs';

// Historical search candidates are hints, never identity proof.
// Only fixed official Encar JSON can establish the original ID and full plate.
const SEARCH = 'https://api.tavily.com/search';
const IDENTITY = 'https://api.encar.com/v1/readside/vehicle/';
const DOMAINS = Object.freeze(['encar.com', 'encar.spb.ru', 'trust-encar.ru', 'encar.msk.ru', 'encar.cbg.ru', 'carsbat.com', 'deffcars.ru']);
const ID = /^[1-9][0-9]{5,11}$/u;
const PLATE = /^(?:(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주))?[0-9]{2,3}[가-힣][0-9]{4}$/u;
const MAX_JSON = 2 * 1024 * 1024, MAX_IDENTITY_JSON = 512 * 1024, MAX_CANDIDATES = 6;
const RELATED = /^(?:similar|related|recommended|recommendations|other\s+vehicles|you\s+may\s+also|похожие|рекомендуемые|другие\s+(?:автомобили|машины|авто)|смотрите\s+также|(?:추천|유사|관련|다른)\s*(?:차량|매물|자동차))(?=$|[^\p{L}\p{N}_])/iu;
const safeFailure = (code, status) => Object.assign(new Error(code), { code, ...(Number.isInteger(status) && status >= 100 && status <= 599 ? { upstreamStatus: status } : {}) });
const record = value => !!value && typeof value === 'object' && !Array.isArray(value);
function normalizePlate(value) { return typeof value === 'string' && value.length <= 40 ? value.normalize('NFKC').replace(/[\s-]+/gu, '') : ''; }
function searchKey(env) { const key = typeof env?.TAVILY_API_KEY === 'string' ? env.TAVILY_API_KEY.trim() : ''; return key && key.length <= 4096 && !/[^\x21-\x7e]/u.test(key) ? key : ''; }
export function simpleLookupConfigured(env = {}) { return !!searchKey(env); }
export function officialIdentityUrl(id) {
  if (typeof id !== 'string' || !ID.test(id)) throw safeFailure('INVALID_REQUEST');
  return IDENTITY + id + '?include=MANAGE,SPEC,CONDITION,ADVERTISEMENT';
}
function cancel(response) { try { void response?.body?.cancel().catch(() => {}); } catch {} }
function candidateURL(value) {
  if (typeof value !== 'string' || value.length > 2048 || /[\s\\\u007f-\u009f]/u.test(value)) return null;
  try {
    const url = new URL(value), authority = /^https?:\/\/([^/?#]+)/iu.exec(value)?.[1];
    if (!['https:', 'http:'].includes(url.protocol) || !authority || /[^\x00-\x7f]/u.test(authority) || authority.toLowerCase() !== url.hostname || url.port || url.username || url.password || url.hash || url.pathname.includes('%') || /(?:^|\/)\.{1,2}(?:\/|$)/u.test(value.split(/[?#]/u, 1)[0])) return null;
    return url;
  } catch { return null; }
}
function exportHost(host) { return ['encar.spb.ru', 'encar.msk.ru', 'encar.cbg.ru', 'trust-encar.ru'].includes(host) || /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+trust-encar\.ru$/u.test(host); }
function idFromURL(value) {
  const url = candidateURL(value); if (!url) return '';
  const host = url.hostname.replace(/^www\./u, ''); let id = '';
  if (host === 'fem.encar.com') id = /^\/cars\/detail\/([1-9][0-9]{5,11})\/?$/u.exec(url.pathname)?.[1] || '';
  else if (['encar.com', 'm.encar.com'].includes(host)) {
    const values = [...new Set([...url.searchParams].filter(([key, value]) => key.toLowerCase() === 'carid' && ID.test(value)).map(([, value]) => value))];
    if (values.length === 1 && /(?:^|\/)(?:dc_)?cardetail(?:view)?\.do$/iu.test(url.pathname)) id = values[0];
  } else if (exportHost(host)) id = /^\/auto\/([1-9][0-9]{5,11})\/?$/u.exec(url.pathname)?.[1] || '';
  else if (host === 'deffcars.ru') id = /(?:^|[\/_-])encar_([1-9][0-9]{5,11})(?![0-9])/iu.exec(url.pathname)?.[1] || '';
  return id;
}
function mentionsPlate(text, plate) {
  const pattern = Array.from(plate).join('[\\t\\p{Zs}-]*');
  return new RegExp('(?:^|[^0-9가-힣])' + pattern + '(?:$|[^0-9가-힣])', 'u').test(text.normalize('NFKC'));
}
function ciCandidateIds(result, plate) {
  // A gallery ID is only a hint. Its plate must come from plain primary text,
  // never a title/snippet, image alt text, URL, recommendation or code example.
  if (!candidateURL(result?.url) || typeof result?.raw_content !== 'string' || result.raw_content.length > MAX_JSON) return [];
  let raw = result.raw_content.replace(/<!--[\s\S]*?(?:-->|$)/gu, '\n').replace(/```[^\n]*\n[\s\S]*?(?:```|$)|~~~[^\n]*\n[\s\S]*?(?:~~~|$)/gu, '\n').replace(/`+[^`\n]*`+/gu, '\n').split(/\r?\n/u).filter(line => !/^(?: {4}|\t)/u.test(line)).join('\n');
  if (raw.length > MAX_JSON) return [];
  const html = /<\/?[A-Za-z][A-Za-z0-9-]*(?=[\s/>])/u.exec(raw); if (html) raw = raw.slice(0, html.index);
  const lines = raw.split(/\r?\n/u), start = lines.findIndex(line => /^#\s+/u.test(line));
  const withoutImages = value => {
    let plain = '', at = 0;
    const endOf = (from, open, close) => {
      let depth = 1;
      for (let index = from + 1; index < value.length; index++) {
        if (value[index] === '\\') { index++; continue; }
        if (value[index] === open) depth++;
        else if (value[index] === close && --depth === 0) return index + 1;
      }
      return value.length;
    };
    while (at < value.length) {
      const image = value.indexOf('![', at);
      if (image < 0) { plain += value.slice(at); break; }
      plain += value.slice(at, image) + '\n'; at = endOf(image + 1, '[', ']');
      let destination = at; while (/\s/u.test(value[destination] || '')) destination++;
      if (value[destination] === '(') at = endOf(destination, '(', ')');
      else if (value[destination] === '[') at = endOf(destination, '[', ']');
    }
    return plain;
  };
  const prefix = start > 0 ? lines.slice(0, start).join('\n') : '';
  const kept = prefix && !withoutImages(prefix).trim() ? [prefix] : []; let firstHeading = false;
  for (const line of lines.slice(start < 0 ? 0 : start)) {
    const heading = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/u.exec(line), label = (heading ? heading[1] : line).replace(/[*_`]/gu, '').trim();
    if (RELATED.test(label) && (heading || label.length < 100)) break;
    if (/^#\s+/u.test(line)) { if (firstHeading) break; firstHeading = true; }
    kept.push(line);
  }
  const primary = kept.join('\n'), plain = withoutImages(primary).replace(/https?:\/\/[^\s<>"'\\()[\]]+/giu, '\n').normalize('NFKC');
  const pattern = /(?<![0-9가-힣])(?:(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)[ \t\u00a0-]*)?[0-9]{2,3}[ \t\u00a0-]*[가-힣][ \t\u00a0-]*[0-9]{4}(?![0-9가-힣])/gu;
  const plates = new Set([...plain.matchAll(pattern)].map(match => match[0].replace(/[\s-]+/gu, '')));
  if (plates.size !== 1 || !plates.has(plate)) return [];
  const ids = new Set();
  for (const match of primary.matchAll(/https?:\/\/[^\s<>"'\\()[\]]+/giu)) {
    const url = candidateURL(match[0]);
    // Crop query parameters are ignored and never fetched or forwarded.
    if (!url || url.protocol !== 'https:' || url.hostname !== 'ci.encar.com') continue;
    const image = /^\/carpicture[0-9]{2}\/pic([0-9]{4})\/([1-9][0-9]{5,11})_[0-9]{3}\.jpg$/u.exec(url.pathname);
    if (image && image[1] === image[2].slice(0, 4)) ids.add(image[2]);
  }
  return [...ids].slice(0, MAX_CANDIDATES);
}
function collectCandidates(results, plate, selected) {
  const records = results.map(result => {
    const text = ['title', 'content', 'raw_content'].map(key => typeof result?.[key] === 'string' ? result[key] : '').join('\n');
    return { result, text, exact: mentionsPlate(text, plate) };
  });
  const add = id => { if (ID.test(id) && selected.size < MAX_CANDIDATES) selected.add(id); };
  for (const group of [records.filter(record => record.exact), records.filter(record => !record.exact)]) {
    for (const { result } of group) add(idFromURL(result?.url));
    for (const { result, text, exact } of group) {
      for (const match of text.matchAll(/https?:\/\/[^\s<>"'\\()[\]]+/giu)) add(idFromURL(match[0].replace(/[),.;\]}]+$/u, '')));
      const host = candidateURL(result?.url)?.hostname.replace(/^www\./u, '');
      if (host === 'carsbat.com') for (const match of text.matchAll(/(?:\bLot\s+(?:number|no\.?)|Номер\s+лота)\s*[:#–-]?\s*([1-9][0-9]{5,11})(?![0-9])/giu)) add(match[1]);
      if (exportHost(host || '')) for (const match of text.matchAll(/(?:Лот(?:\s+объявления)?|\bLot(?:\s+(?:number|no\.?))?)\s*[:：#№]\s*([1-9][0-9]{5,11})(?![0-9])/giu)) add(match[1]);
      if (exact) for (const match of text.matchAll(/(?:Encar\s+ID|엔카\s*매물\s*번호)\s*[:：#]\s*([1-9][0-9]{5,11})(?![0-9])/giu)) add(match[1]);
      for (const id of ciCandidateIds(result, plate)) add(id);
    }
  }
}

export async function probeSimpleEncarLookup({ plate: input, env = {}, signal, fetchImpl = fetch } = {}) {
  const counts = { searchRequests: 0, searchResults: 0, candidateIds: 0, nativeRequests: 0, verifiedIds: 0 };
  const checks = [];
  let stage = 'configuration';
  const report = (code, upstreamStatus, id) => ({ code, stage: code === 'FOUND' ? 'complete' : stage, counts: { ...counts }, checks: checks.map(value => ({ ...value })), ...(Number.isInteger(upstreamStatus) && upstreamStatus >= 100 && upstreamStatus <= 599 ? { upstreamStatus } : {}), ...(code === 'FOUND' ? { id } : {}) });
  const plate = normalizePlate(input);
  if (!PLATE.test(plate)) return report('INVALID_PLATE');
  if (signal?.aborted) return report('REQUEST_ABORTED');
  const key = searchKey(env);
  if (!key) return report('SEARCH_NOT_CONFIGURED');
  if (typeof fetchImpl !== 'function') return report('SEARCH_UNAVAILABLE');
  const controller = new AbortController(); let abortCode = '';
  const abort = () => { if (!abortCode) abortCode = 'REQUEST_ABORTED'; controller.abort(); };
  signal?.addEventListener('abort', abort, { once: true }); if (signal?.aborted) abort();
  const overallTimer = setTimeout(() => { if (!abortCode) abortCode = 'REQUEST_TIMEOUT'; controller.abort(); }, 45000);
  const check = () => { if (controller.signal.aborted) throw safeFailure(abortCode || 'REQUEST_ABORTED'); };
  async function race(operation, requestSignal) {
    check(); if (requestSignal.aborted) throw safeFailure(stage === 'search' ? 'SEARCH_UNAVAILABLE' : 'ENCAR_UNAVAILABLE');
    let stop;
    const stopped = new Promise((resolve, reject) => { stop = () => reject(safeFailure(controller.signal.aborted ? abortCode : stage === 'search' ? 'SEARCH_UNAVAILABLE' : 'ENCAR_UNAVAILABLE')); requestSignal.addEventListener('abort', stop, { once: true }); if (requestSignal.aborted) stop(); });
    try { return await Promise.race([Promise.resolve().then(() => { check(); if (requestSignal.aborted) throw safeFailure(stage === 'search' ? 'SEARCH_UNAVAILABLE' : 'ENCAR_UNAVAILABLE'); return operation(); }), stopped]); }
    finally { requestSignal.removeEventListener('abort', stop); }
  }
  async function request(url, init, maximum, milliseconds, searchResponse) {
    check(); const local = new AbortController(), stop = () => local.abort();
    controller.signal.addEventListener('abort', stop, { once: true }); if (controller.signal.aborted) stop();
    const timer = setTimeout(stop, milliseconds); let response, reader;
    const unavailable = searchResponse ? 'SEARCH_UNAVAILABLE' : 'ENCAR_UNAVAILABLE';
    try {
      const pending = Promise.resolve().then(() => { check(); if (local.signal.aborted) throw safeFailure(unavailable); return fetchImpl(url, { ...init, redirect: 'manual', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: local.signal }); });
      void pending.then(value => { if (local.signal.aborted) cancel(value); }, () => {});
      response = await race(() => pending, local.signal); check();
      const status = response.status;
      if (!response.ok) {
        cancel(response);
        if (searchResponse) throw safeFailure([401, 403].includes(status) ? 'SEARCH_AUTH_FAILED' : [429, 432, 433, 434].includes(status) ? 'SEARCH_RATE_LIMITED' : unavailable, status);
        throw safeFailure([401, 403].includes(status) ? 'ENCAR_ACCESS_BLOCKED' : status === 429 ? 'ENCAR_RATE_LIMITED' : [404, 410].includes(status) ? 'ENCAR_ID_UNVERIFIED' : unavailable, status);
      }
      const length = response.headers.get('Content-Length'), mime = response.headers.get('Content-Type') || '';
      if (length !== null && (!/^\d+$/u.test(length) || Number(length) > maximum) || searchResponse && !/^application\/(?:[a-z0-9!#$&^_.+-]+\+)?json(?:\s*;|$)/iu.test(mime)) { cancel(response); throw safeFailure(unavailable, status); }
      reader = response.body?.getReader(); if (!reader) throw safeFailure(unavailable, status);
      const chunks = []; let size = 0;
      while (true) {
        const part = await race(() => reader.read(), local.signal); check();
        if (part.done) break; size += part.value.byteLength;
        if (size > maximum) throw safeFailure(unavailable, status); chunks.push(part.value);
      }
      const bytes = new Uint8Array(size); let at = 0;
      for (const chunk of chunks) { bytes.set(chunk, at); at += chunk.byteLength; }
      const text = new TextDecoder().decode(bytes);
      try { return { data: JSON.parse(text), status }; } catch { throw safeFailure(unavailable, status); }
    } catch (error) {
      if (reader) try { void reader.cancel().catch(() => {}); } catch {}
      check();
      if (['SEARCH_AUTH_FAILED', 'SEARCH_RATE_LIMITED', 'SEARCH_UNAVAILABLE', 'ENCAR_ACCESS_BLOCKED', 'ENCAR_RATE_LIMITED', 'ENCAR_ID_UNVERIFIED', 'ENCAR_UNAVAILABLE'].includes(error?.code)) throw safeFailure(error.code, error.upstreamStatus ?? response?.status);
      throw safeFailure(unavailable, response?.status);
    } finally { clearTimeout(timer); controller.signal.removeEventListener('abort', stop); if (reader) try { reader.releaseLock(); } catch {} local.abort(); }
  }
  const selected = new Set(), checked = new Set(), verified = new Map(), issues = [];
  let lastSearchStatus, nativeRestriction;
  const observation = (id, code, status, parsed = false) => ({ id, code, ...(Number.isInteger(status) && status >= 100 && status <= 599 ? { upstreamStatus: status } : {}), stateShape: parsed ? 'official_json' : 'missing', preloadedMarker: false, nextDataMarker: false });
  async function verify(id) {
    check(); counts.nativeRequests++;
    try {
      const response = await request(officialIdentityUrl(id), { method: 'GET', headers: { Accept: 'application/json' } }, MAX_IDENTITY_JSON, 5000, false);
      const base = response.data; let code = 'ENCAR_STATE_MISSING';
      if (record(base) && ['vehicleId', 'vehicleNo', 'manage', 'advertisement'].every(key => Object.hasOwn(base, key))) {
        const typedId = typeof base.vehicleId === 'string' && ID.test(base.vehicleId) || typeof base.vehicleId === 'number' && Number.isSafeInteger(base.vehicleId) && ID.test(String(base.vehicleId));
        if (!typedId || String(base.vehicleId) !== id) code = 'ENCAR_ID_MISMATCH';
        else if (typeof base.vehicleNo !== 'string' || !PLATE.test(normalizePlate(base.vehicleNo)) || normalizePlate(base.vehicleNo) !== plate) code = 'ENCAR_PLATE_MISMATCH';
        else if (!record(base.manage) || !Object.hasOwn(base.manage, 'dummy') || typeof base.manage.dummy !== 'boolean') code = 'ENCAR_STATE_MISSING';
        else if (base.manage.dummy !== false) code = 'ENCAR_DUMMY';
        else if (!record(base.advertisement) || !Object.hasOwn(base.advertisement, 'status') || typeof base.advertisement.status !== 'string') code = 'ENCAR_STATE_MISSING';
        else if (base.advertisement.status === 'SOLD') code = 'ENCAR_NOT_ADVERTISING';
        else if (base.advertisement.status !== 'ADVERTISE') code = 'ENCAR_STATUS_UNVERIFIED';
        else try { if (verifyEncarBase(base, id, plate)) code = 'FOUND'; } catch { /* Never relax the existing identity verifier. */ }
      }
      return observation(id, code, response.status, record(base));
    } catch (error) { check(); return observation(id, ['ENCAR_ACCESS_BLOCKED', 'ENCAR_RATE_LIMITED'].includes(error?.code) ? error.code : 'ENCAR_UNAVAILABLE', error?.upstreamStatus); }
  }
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      check(); stage = 'search'; counts.searchRequests++;
      const body = { query: attempt ? plate : '"' + plate + '"', ...(!attempt ? { exact_match: true } : {}), search_depth: 'basic', max_results: 8, auto_parameters: false, include_answer: false, include_raw_content: true, ...(attempt ? { include_domains: [...DOMAINS] } : {}) };
      const response = await request(SEARCH, { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) }, MAX_JSON, 10000, true);
      lastSearchStatus = response.status;
      if (!Array.isArray(response.data?.results) || response.data.results.length > 8) return report('SEARCH_UNAVAILABLE', response.status);
      counts.searchResults += response.data.results.length;
      collectCandidates(response.data.results, plate, selected); counts.candidateIds = selected.size;
      const candidates = [...selected].filter(id => !checked.has(id));
      if (candidates.length) {
        stage = 'verification'; let next = 0;
        await Promise.all(Array.from({ length: Math.min(3, candidates.length) }, async () => {
          while (next < candidates.length && !nativeRestriction) {
            check(); const id = candidates[next++]; checked.add(id); const detail = await verify(id); check(); checks.push(detail);
            if (detail.code === 'FOUND') { verified.set(id, detail.upstreamStatus); counts.verifiedIds = verified.size; }
            const issue = { code: ['FOUND', 'ENCAR_ACCESS_BLOCKED', 'ENCAR_RATE_LIMITED', 'ENCAR_UNAVAILABLE'].includes(detail.code) ? detail.code : 'ENCAR_ID_UNVERIFIED', status: detail.upstreamStatus }; issues.push(issue);
            if (['ENCAR_ACCESS_BLOCKED', 'ENCAR_RATE_LIMITED'].includes(issue.code)) nativeRestriction ||= issue;
          }
        }));
        check();
        if (nativeRestriction) return report(nativeRestriction.code, nativeRestriction.status);
        if (verified.size > 1) return report('ENCAR_AMBIGUOUS');
        if (verified.size === 1) { const [id, status] = [...verified][0]; return report('FOUND', status, id); }
      }
      if (selected.size >= MAX_CANDIDATES) break;
    }
    if (!selected.size) { stage = 'search'; return report('SEARCH_NO_CANDIDATE', lastSearchStatus); }
    stage = 'verification';
    for (const code of ['ENCAR_ACCESS_BLOCKED', 'ENCAR_RATE_LIMITED', 'ENCAR_UNAVAILABLE', 'ENCAR_ID_UNVERIFIED']) {
      const issue = issues.find(value => value.code === code); if (issue) return report(code, issue.status);
    }
    return report('ENCAR_ID_UNVERIFIED');
  } catch (error) {
    return report(controller.signal.aborted ? abortCode || 'REQUEST_ABORTED' : ['SEARCH_AUTH_FAILED', 'SEARCH_RATE_LIMITED', 'SEARCH_UNAVAILABLE'].includes(error?.code) ? error.code : stage === 'search' ? 'SEARCH_UNAVAILABLE' : 'ENCAR_UNAVAILABLE', error?.upstreamStatus);
  } finally { clearTimeout(overallTimer); signal?.removeEventListener('abort', abort); controller.abort(); }
}

export async function findSimpleEncarAdvertisement(options = {}) {
  const report = await probeSimpleEncarLookup(options);
  if (options.signal?.aborted) throw Object.assign(safeFailure('REQUEST_ABORTED'), { name: 'AbortError' });
  const plate = normalizePlate(options.plate);
  if (report.code === 'FOUND' && PLATE.test(plate) && typeof report.id === 'string' && ID.test(report.id) && report.counts.verifiedIds === 1 && report.checks.some(value => value.code === 'FOUND' && value.id === report.id && value.stateShape === 'official_json')) {
    return { status: 'found', plate, id: report.id, provider: 'encar', sourceUrl: officialIdentityUrl(report.id) };
  }
  const error = safeFailure(report.code === 'FOUND' ? 'ENCAR_ID_UNVERIFIED' : report.code, report.upstreamStatus);
  if (report.code === 'REQUEST_ABORTED') error.name = 'AbortError';
  throw error;
}
