import { extractEncarBase, verifyEncarBase } from './encar-ad-price.mjs';

// Diagnostic only: historical search candidates are hints, never identity proof.
// Only fixed native Encar HTML can establish the original ID and full plate.
const SEARCH = 'https://api.tavily.com/search';
const DETAIL = 'https://fem.encar.com/cars/detail/';
const DOMAINS = Object.freeze(['encar.com', 'encar.spb.ru', 'trust-encar.ru', 'encar.msk.ru', 'encar.cbg.ru', 'carsbat.com', 'deffcars.ru']);
const ID = /^[1-9][0-9]{5,11}$/u;
const PLATE = /^(?:(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주))?[0-9]{2,3}[가-힣][0-9]{4}$/u;
const MAX_JSON = 512 * 1024, MAX_HTML = 3 * 1024 * 1024, MAX_CANDIDATES = 6;
const safeFailure = (code, status) => Object.assign(new Error(code), { code, ...(Number.isInteger(status) && status >= 100 && status <= 599 ? { upstreamStatus: status } : {}) });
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
    }
  }
}

export async function probeSimpleEncarLookup({ plate: input, env = {}, signal, fetchImpl = fetch } = {}) {
  const counts = { searchRequests: 0, searchResults: 0, candidateIds: 0, nativeRequests: 0, verifiedIds: 0 };
  let stage = 'configuration';
  const report = (code, upstreamStatus, id) => ({ code, stage: code === 'FOUND' ? 'complete' : stage, counts: { ...counts }, ...(Number.isInteger(upstreamStatus) && upstreamStatus >= 100 && upstreamStatus <= 599 ? { upstreamStatus } : {}), ...(code === 'FOUND' ? { id } : {}) });
  const plate = typeof input === 'string' && input.length <= 40 ? input.normalize('NFKC').replace(/[\s-]+/gu, '') : '';
  if (!PLATE.test(plate)) return report('INVALID_PLATE');
  if (signal?.aborted) return report('REQUEST_ABORTED');
  const key = typeof env?.TAVILY_API_KEY === 'string' ? env.TAVILY_API_KEY.trim() : '';
  if (!key || key.length > 4096 || /[^\x21-\x7e]/u.test(key)) return report('SEARCH_NOT_CONFIGURED');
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
  async function request(url, init, maximum, milliseconds, jsonResponse) {
    check(); const local = new AbortController(), stop = () => local.abort();
    controller.signal.addEventListener('abort', stop, { once: true }); if (controller.signal.aborted) stop();
    const timer = setTimeout(stop, milliseconds); let response, reader;
    const unavailable = jsonResponse ? 'SEARCH_UNAVAILABLE' : 'ENCAR_UNAVAILABLE';
    try {
      const pending = Promise.resolve().then(() => { check(); if (local.signal.aborted) throw safeFailure(unavailable); return fetchImpl(url, { ...init, redirect: 'manual', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: local.signal }); });
      void pending.then(value => { if (local.signal.aborted) cancel(value); }, () => {});
      response = await race(() => pending, local.signal); check();
      const status = response.status;
      if (!response.ok) {
        cancel(response);
        if (jsonResponse) throw safeFailure([401, 403].includes(status) ? 'SEARCH_AUTH_FAILED' : [429, 432, 433, 434].includes(status) ? 'SEARCH_RATE_LIMITED' : unavailable, status);
        throw safeFailure([401, 403].includes(status) ? 'ENCAR_ACCESS_BLOCKED' : status === 429 ? 'ENCAR_RATE_LIMITED' : [404, 410].includes(status) ? 'ENCAR_ID_UNVERIFIED' : unavailable, status);
      }
      const length = response.headers.get('Content-Length'), mime = response.headers.get('Content-Type') || '';
      if (length !== null && (!/^\d+$/u.test(length) || Number(length) > maximum) || !(jsonResponse ? /^application\/(?:[a-z0-9!#$&^_.+-]+\+)?json(?:\s*;|$)/iu : /^(?:text\/html|application\/xhtml\+xml)(?:\s*;|$)/iu).test(mime)) { cancel(response); throw safeFailure(unavailable, status); }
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
      if (!jsonResponse) return { text, status };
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
  async function verify(id) {
    check(); counts.nativeRequests++;
    try {
      const response = await request(DETAIL + id, { method: 'GET', headers: { Accept: 'text/html' } }, MAX_HTML, 5000, false);
      const title = /<title\b[^>]*>([\s\S]{0,512}?)<\/title\s*>/iu.exec(response.text)?.[1] || '';
      if (/just a moment|access denied|attention required|verify you are human|performing security verification/iu.test(title) || /<iframe\b[^>]*\bsrc\s*=\s*["']https:\/\/challenges\.cloudflare\.com\//iu.test(response.text)) return { code: 'ENCAR_ACCESS_BLOCKED', status: response.status };
      try {
        if (verifyEncarBase(extractEncarBase(response.text), id, plate)) { verified.set(id, response.status); counts.verifiedIds = verified.size; return { code: 'FOUND', status: response.status }; }
      } catch { /* A mismatched, dummy, sold or unknown-state listing is unverified. */ }
      return { code: 'ENCAR_ID_UNVERIFIED', status: response.status };
    } catch (error) { check(); return { code: ['ENCAR_ACCESS_BLOCKED', 'ENCAR_RATE_LIMITED', 'ENCAR_UNAVAILABLE'].includes(error?.code) ? error.code : 'ENCAR_ID_UNVERIFIED', status: error?.upstreamStatus }; }
  }
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      check(); stage = 'search'; counts.searchRequests++;
      const body = { query: attempt ? plate : '"' + plate + '"', ...(!attempt ? { exact_match: true } : {}), search_depth: 'basic', max_results: 8, auto_parameters: false, include_answer: false, include_raw_content: !!attempt, ...(attempt ? { include_domains: [...DOMAINS] } : {}) };
      const response = await request(SEARCH, { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) }, MAX_JSON, 8000, true);
      lastSearchStatus = response.status;
      if (!Array.isArray(response.data?.results) || response.data.results.length > 8) return report('SEARCH_UNAVAILABLE', response.status);
      counts.searchResults += response.data.results.length;
      collectCandidates(response.data.results, plate, selected); counts.candidateIds = selected.size;
      const candidates = [...selected].filter(id => !checked.has(id));
      if (candidates.length) {
        stage = 'verification'; let next = 0;
        await Promise.all(Array.from({ length: Math.min(3, candidates.length) }, async () => {
          while (next < candidates.length && !nativeRestriction) {
            check(); const id = candidates[next++]; checked.add(id); const issue = await verify(id); issues.push(issue);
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
