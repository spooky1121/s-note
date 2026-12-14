// v2.363: first lookup route. Search Encar's public general listing with the vehicle's own
// year/mileage/maker (never the plate, VIN, credentials or free text), rank the original
// listings locally, then confirm one candidate on its public detail page by the full plate,
// identical vehicle ID, non-dummy state and an active advertisement. Anything less falls back.
export const ENCAR_LIST_LIMITS = Object.freeze({ candidates: 6, concurrency: 2, listMs: 4000, verifyMs: 6000, totalMs: 10000, listBytes: 1024 * 1024, detailBytes: 3 * 1024 * 1024, kmWindow: 100, yearWindow: 1, resultCount: 60 });
const LIST_ORIGIN = 'https://api.encar.com', LIST_PATH = '/search/car/list/general';
const DETAIL_ORIGIN = 'https://fem.encar.com', DETAIL_PATH = '/cars/detail/';
const ID = /^[1-9][0-9]{5,11}$/u;
const PLATE = /^(?:(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주))?[0-9]{2,3}[가-힣][0-9]{4}$/u;
const HINT_KEYS = ['make', 'group', 'year', 'km'];
// Encar's Manufacturer facet names. Aliases map common S-NOTE spellings onto them; anything
// else is not sent (the search still runs on year and mileage only).
const MAKES = new Set(['현대', '기아', '제네시스', '쉐보레(GM대우)', '르노코리아(삼성)', 'KG모빌리티(쌍용)', '벤츠', 'BMW', '아우디', '폭스바겐', '볼보', '렉서스', '토요타', '혼다', '포르쉐', '미니', '랜드로버', '지프', '포드', '테슬라', '링컨', '캐딜락', '닛산', '푸조', '재규어', '마세라티', '벤틀리', '롤스로이스', '람보르기니', '페라리', '인피니티', '크라이슬러', '폴스타', '쉐보레']);
const MAKE_ALIASES = Object.freeze({ '현대자동차': '현대', '기아자동차': '기아', 'GM대우': '쉐보레(GM대우)', '한국GM': '쉐보레(GM대우)', '르노삼성': '르노코리아(삼성)', '르노코리아': '르노코리아(삼성)', '르노': '르노코리아(삼성)', '쌍용': 'KG모빌리티(쌍용)', 'KG모빌리티': 'KG모빌리티(쌍용)', 'KGM': 'KG모빌리티(쌍용)', '메르세데스-벤츠': '벤츠', '메르세데스벤츠': '벤츠', 'Mercedes-Benz': '벤츠', '도요타': '토요타' });
const fail = (code, status) => Object.assign(new Error(code), { code, ...(Number.isInteger(status) ? { upstreamStatus: status } : {}) });
export const normalizeEncarPlate = value => typeof value === 'string' && value.length <= 40 ? value.normalize('NFKC').replace(/[\s\-‐-―·.]+/gu, '') : '';
const compact = value => String(value ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

// Validates the optional request object. Returns null when absent, a frozen object otherwise;
// throws INVALID_REQUEST for any malformed shape so callers reject it like other bad input.
export function normalizeEncarListHints(value) {
  if (value === undefined) return null;
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) throw fail('INVALID_REQUEST');
  const keys = Object.keys(value);
  if (keys.length > HINT_KEYS.length || keys.some(key => !HINT_KEYS.includes(key))) throw fail('INVALID_REQUEST');
  const out = {};
  if (Object.hasOwn(value, 'make')) { if (typeof value.make !== 'string' || value.make.length > 40) throw fail('INVALID_REQUEST'); const make = value.make.normalize('NFKC').trim(); if (make) out.make = make; }
  if (Object.hasOwn(value, 'group')) { if (typeof value.group !== 'string' || value.group.length > 60) throw fail('INVALID_REQUEST'); const group = value.group.normalize('NFKC').trim(); if (group) out.group = group; }
  if (Object.hasOwn(value, 'year')) { const year = typeof value.year === 'string' && /^[0-9]{4}$/u.test(value.year) ? Number(value.year) : value.year; if (!Number.isSafeInteger(year) || year < 1980 || year > 2100) throw fail('INVALID_REQUEST'); out.year = year; }
  if (Object.hasOwn(value, 'km')) { const km = typeof value.km === 'string' && /^[0-9][0-9,]{0,9}$/u.test(value.km) ? Number(value.km.replace(/,/gu, '')) : value.km; if (!Number.isSafeInteger(km) || km < 0 || km > 2000000) throw fail('INVALID_REQUEST'); out.km = km; }
  return Object.freeze(out);
}
export function encarListMake(make) {
  if (typeof make !== 'string') return '';
  const value = make.normalize('NFKC').trim(), mapped = MAKE_ALIASES[value] || value;
  return MAKES.has(mapped) ? mapped : '';
}
export const encarListUsable = hints => !!hints && Number.isSafeInteger(hints.year) && Number.isSafeInteger(hints.km);

// Builds the fixed public list URL. Only allowlisted maker, year range and mileage range enter it.
export function buildEncarListUrl(hints) {
  if (!encarListUsable(hints)) return '';
  const make = encarListMake(hints.make), from = hints.year - ENCAR_LIST_LIMITS.yearWindow, to = hints.year + ENCAR_LIST_LIMITS.yearWindow;
  const low = Math.max(0, hints.km - ENCAR_LIST_LIMITS.kmWindow), high = hints.km + ENCAR_LIST_LIMITS.kmWindow;
  const q = '(And.Hidden.N._.' + (make ? 'Manufacturer.' + make + '._.' : '') + 'Year.range(' + from + '01..' + to + '12)._.Mileage.range(' + low + '..' + high + ').)';
  return LIST_ORIGIN + LIST_PATH + '?q=' + encodeURIComponent(q) + '&sr=' + encodeURIComponent('|ModifiedDate|0|' + ENCAR_LIST_LIMITS.resultCount) + '&count=true';
}

// Ranking measured on real stock: ① model contains the group (spaces/symbols removed),
// ② FormYear equals the S-NOTE year, ③ smallest mileage difference. Duplicates are dropped.
export function rankEncarListResults(results, hints, excludeIds = []) {
  if (!Array.isArray(results) || !encarListUsable(hints)) return [];
  const excluded = new Set(excludeIds), group = compact(hints.group), seen = new Set(), rows = [];
  for (const row of results.slice(0, 200)) {
    if (!row || typeof row !== 'object') continue;
    const id = typeof row.Id === 'string' ? row.Id : Number.isSafeInteger(row.Id) ? String(row.Id) : '';
    if (!ID.test(id) || seen.has(id) || excluded.has(id) || row.ServiceCopyCar !== 'ORIGINAL') continue;
    const mileage = typeof row.Mileage === 'number' && Number.isFinite(row.Mileage) ? row.Mileage : NaN;
    if (!Number.isFinite(mileage) || Math.abs(mileage - hints.km) > ENCAR_LIST_LIMITS.kmWindow) continue;
    const formYear = Number.parseInt(String(row.FormYear ?? ''), 10);
    if (Number.isFinite(formYear) && Math.abs(formYear - hints.year) > ENCAR_LIST_LIMITS.yearWindow) continue;
    seen.add(id);
    rows.push({ id, model: group && compact(row.Model).includes(group) ? 1 : 0, year: formYear === hints.year ? 1 : 0, distance: Math.abs(mileage - hints.km) });
  }
  rows.sort((a, b) => b.model - a.model || b.year - a.year || a.distance - b.distance || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return rows.slice(0, ENCAR_LIST_LIMITS.candidates);
}

// Reads only `__PRELOADED_STATE__ = {JSON}` from the detail HTML with JSON.parse. No evaluation.
export function readEncarPreloadedState(html) {
  if (typeof html !== 'string') return null;
  const marker = html.indexOf('__PRELOADED_STATE__');
  if (marker < 0) return null;
  const equals = html.indexOf('=', marker + 19), end = html.indexOf('</script>', marker);
  if (equals < 0 || end < 0 || equals > end) return null;
  const text = html.slice(equals + 1, end).trim().replace(/;\s*$/u, '');
  if (!text.startsWith('{')) return null;
  try { const value = JSON.parse(text); return value && typeof value === 'object' && !Array.isArray(value) ? value : null; } catch { return null; }
}
// Returns { code } with FOUND only when every identity and status condition holds.
export function verifyEncarDetailState(state, { id, plate }) {
  const base = state?.cars?.base;
  if (!base || typeof base !== 'object') return { code: 'ENCAR_STATE_MISSING' };
  const vehicleNo = normalizeEncarPlate(base.vehicleNo);
  if (!PLATE.test(vehicleNo)) return { code: 'ENCAR_STATE_MISSING' };
  if (vehicleNo !== plate) return { code: 'ENCAR_PLATE_MISMATCH' };
  if (typeof base.vehicleId !== 'number' || !Number.isSafeInteger(base.vehicleId) || String(base.vehicleId) !== id) return { code: 'ENCAR_ID_MISMATCH' };
  if (base.manage?.dummy !== false) return { code: 'ENCAR_DUMMY' };
  if (base.advertisement?.status !== 'ADVERTISE') return { code: 'ENCAR_NOT_ADVERTISING' };
  return { code: 'FOUND' };
}

async function boundedText(response, limit, signal) {
  const length = response.headers.get('Content-Length');
  if (length !== null && (!/^[0-9]+$/u.test(length) || Number(length) > limit)) { try { await response.body?.cancel(); } catch {} throw fail('TOO_LARGE'); }
  const reader = response.body?.getReader(); if (!reader) throw fail('UNREADABLE');
  const chunks = []; let size = 0;
  try {
    while (true) {
      if (signal.aborted) throw fail('ABORTED');
      const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength; if (size > limit) throw fail('TOO_LARGE'); chunks.push(value);
    }
  } catch (error) { try { await reader.cancel(); } catch {} throw error; }
  const bytes = new Uint8Array(size); let at = 0; for (const chunk of chunks) { bytes.set(chunk, at); at += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}
function scoped(parent, ms) {
  const controller = new AbortController(), stop = () => controller.abort();
  if (parent?.aborted) stop(); else parent?.addEventListener('abort', stop, { once: true });
  const timer = setTimeout(stop, Math.max(0, ms));
  return { signal: controller.signal, dispose() { clearTimeout(timer); parent?.removeEventListener('abort', stop); } };
}
async function get(fetchImpl, url, accept, limit, parent, ms) {
  const scope = scoped(parent, ms);
  try {
    let response;
    try { response = await fetchImpl(url, { method: 'GET', headers: { Accept: accept }, redirect: 'error', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: scope.signal }); }
    catch { throw fail(parent?.aborted ? 'ABORTED' : scope.signal.aborted ? 'TIMEOUT' : 'UNAVAILABLE'); }
    if ([401, 403, 429].includes(response.status)) { try { await response.body?.cancel(); } catch {} throw fail(response.status === 429 ? 'ENCAR_RATE_LIMITED' : 'ENCAR_ACCESS_BLOCKED', response.status); }
    if (!response.ok) { try { await response.body?.cancel(); } catch {} throw fail('UNAVAILABLE', response.status); }
    return await boundedText(response, limit, scope.signal);
  } catch (error) { if (scope.signal.aborted && !error?.code) throw fail(parent?.aborted ? 'ABORTED' : 'TIMEOUT'); throw error; }
  finally { scope.dispose(); }
}

// Main entry. Never throws for ordinary misses: returns
//   { status:'found', plate, id, provider:'encar', sourceUrl }
//   { status:'ambiguous' | 'not_found' | 'blocked' | 'skipped' | 'aborted', code, counts }
export async function findEncarListAdvertisement({ plate: input, hints, excludeIds = [], signal, deadlineAt, fetchImpl = fetch } = {}) {
  const counts = { listRequests: 0, listResults: 0, candidates: 0, detailRequests: 0, verified: 0 };
  const plate = normalizeEncarPlate(input), url = buildEncarListUrl(hints);
  if (!PLATE.test(plate) || !url || typeof fetchImpl !== 'function') return { status: 'skipped', code: 'HINTS_UNUSABLE', counts };
  const started = Date.now(), end = Math.min(started + ENCAR_LIST_LIMITS.totalMs, Number.isSafeInteger(deadlineAt) ? deadlineAt : Infinity);
  const left = () => end - Date.now();
  const stopped = error => error?.code === 'ABORTED' || signal?.aborted ? { status: 'aborted', code: 'REQUEST_ABORTED', counts } : null;
  let data;
  try {
    if (left() < 1500) return { status: 'skipped', code: 'NO_TIME', counts };
    counts.listRequests++;
    const text = await get(fetchImpl, url, 'application/json', ENCAR_LIST_LIMITS.listBytes, signal, Math.min(ENCAR_LIST_LIMITS.listMs, left()));
    data = JSON.parse(text);
  } catch (error) {
    return stopped(error) || { status: ['ENCAR_ACCESS_BLOCKED', 'ENCAR_RATE_LIMITED'].includes(error?.code) ? 'blocked' : 'not_found', code: error?.code === 'ENCAR_ACCESS_BLOCKED' || error?.code === 'ENCAR_RATE_LIMITED' ? error.code : 'LIST_UNAVAILABLE', counts };
  }
  const results = Array.isArray(data?.SearchResults) ? data.SearchResults : null;
  if (!results) return { status: 'not_found', code: 'LIST_UNAVAILABLE', counts };
  counts.listResults = Math.min(results.length, 200);
  const ranked = rankEncarListResults(results, hints, excludeIds); counts.candidates = ranked.length;
  if (!ranked.length) return { status: 'not_found', code: 'NO_CANDIDATE', counts };
  const verifyEnd = Math.min(end, Date.now() + ENCAR_LIST_LIMITS.verifyMs), matches = [], queue = [...ranked];
  let blocked = '';
  const worker = async () => {
    while (queue.length && !blocked && !signal?.aborted) {
      const ms = verifyEnd - Date.now(); if (ms < 500) return;
      const { id } = queue.shift(); counts.detailRequests++;
      try {
        const html = await get(fetchImpl, DETAIL_ORIGIN + DETAIL_PATH + id, 'text/html', ENCAR_LIST_LIMITS.detailBytes, signal, ms);
        const fact = verifyEncarDetailState(readEncarPreloadedState(html), { id, plate });
        if (fact.code === 'FOUND') { counts.verified++; matches.push(id); }
      } catch (error) { if (['ENCAR_ACCESS_BLOCKED', 'ENCAR_RATE_LIMITED'].includes(error?.code)) blocked = error.code; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(ENCAR_LIST_LIMITS.concurrency, ranked.length) }, worker));
  if (signal?.aborted) return { status: 'aborted', code: 'REQUEST_ABORTED', counts };
  const unique = [...new Set(matches)];
  if (unique.length > 1) return { status: 'ambiguous', code: 'ENCAR_AMBIGUOUS', counts };
  if (unique.length === 1) return { status: 'found', plate, id: unique[0], provider: 'encar', sourceUrl: DETAIL_ORIGIN + DETAIL_PATH + unique[0], counts };
  if (blocked) return { status: 'blocked', code: blocked, counts };
  return { status: 'not_found', code: 'NOT_VERIFIED', counts };
}
