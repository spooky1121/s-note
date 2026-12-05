// These five foreign publishers establish a plate-to-advertisement association.
// This module never claims native Encar availability, status or current price.
const SOURCES = Object.freeze([
  ['trust', 'encar.spb.ru'], ['senat', 'senatcars.ru'], ['autopotok', 'autopotok.kg'],
  ['alokar', 'alokar-cars.com'], ['makina', 'makinakorea.com']
]);
const HOSTS = new Set(SOURCES.map(([, host]) => host));
const SEARCH = 'https://api.tavily.com/search', EXTRACT = 'https://api.tavily.com/extract';
const MAX_BYTES = 2 * 1024 * 1024;
const ID = /^[1-9][0-9]{5,11}$/u;
const PLATE = /^(?:(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주))?[0-9]{2,3}[가-힣][0-9]{4}$/u;
const PLATES = /(?<![0-9가-힣])(?:(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)[ \t\u00a0-]*)?[0-9]{2,3}[ \t\u00a0-]*[가-힣][ \t\u00a0-]*[0-9]{4}(?![0-9가-힣])/gu;
const RELATED = /^(?:similar|related|recommended|recommendations|other\s+vehicles|you\s+may\s+also|похожие|рекомендуемые|другие\s+(?:автомобили|машины|авто)|смотрите\s+также|(?:추천|유사|관련|다른)\s*(?:차량|매물|자동차))(?=$|[^\p{L}\p{N}_])/iu;
const ENCAR_LABEL = /^(?:original\s+)?encar\s*(?:(?:advertisement|listing|ad|source|lot)\s*)?(?:id|number|no\.?|#)\s*[:：#№|/–—-]?\s*(.*)$/iu;
const LOT_LABEL = /^(?:лот(?:\s+объявления)?|номер\s+лота|lot(?:\s*(?:id|number|no\.?|#))?)\s*[:：#№|/–—-]?\s*(.*)$/iu;
const INDEXED_PLATE_LABELS = Object.freeze({
  'encar.spb.ru': '(?:Номер\\s+автомобиля|Номер\\s+авто)',
  'autopotok.kg': '(?:Номер\\s+автомобиля|Номер\\s+авто)',
  'senatcars.ru': 'Номер\\s+регистрации',
  'alokar-cars.com': 'رقم\\s+اللوحة',
  'makinakorea.com': '(?:Targa\\s+në\\s+Kore|Госномер\\s+в\\s+Корее)'
});
const failure = (code, status) => Object.assign(new Error(code), { code, ...(Number.isInteger(status) && status >= 100 && status <= 599 ? { upstreamStatus: status } : {}) });
const normalizePlate = value => typeof value === 'string' && value.length <= 40 ? value.normalize('NFKC').replace(/[\s-]+/gu, '') : '';
const keyOf = env => { const key = typeof env?.TAVILY_API_KEY === 'string' ? env.TAVILY_API_KEY.trim() : ''; return key && key.length <= 4096 && !/[^\x21-\x7e]/u.test(key) ? key : ''; };
export function overseasLookupConfigured(env = {}) { return !!keyOf(env); }
function parsedURL(value) {
  if (typeof value !== 'string' || value.length > 2048 || /[\s\\\u007f-\u009f]/u.test(value)) return null;
  try {
    const url = new URL(value), authority = /^https?:\/\/([^/?#]+)/iu.exec(value)?.[1];
    if (!authority || /[^\x00-\x7f]/u.test(authority) || authority.toLowerCase() !== url.hostname || url.username || url.password || url.port || url.hash || url.pathname.includes('%') || /(?:^|\/)\.{1,2}(?:\/|$)/u.test(value.split(/[?#]/u, 1)[0])) return null;
    return url;
  } catch { return null; }
}
export function validatedOverseasSourceUrl(value) {
  const url = parsedURL(value); if (!url || url.protocol !== 'https:') return '';
  const host = url.hostname.replace(/^www\./u, ''); if (!HOSTS.has(host)) return '';
  const path = url.pathname.replace(/\/$/u, '');
  const valid = host === 'encar.spb.ru' ? /^\/auto\/[1-9][0-9]{5,11}$/u.test(path)
    : host === 'senatcars.ru' ? /^\/korean\/(?:car|documentation\/(?:passport|certificate))\/[A-Za-z0-9][A-Za-z0-9._-]{0,300}$/u.test(path)
    : host === 'autopotok.kg' ? /^\/catalog\/korea\/[1-9][0-9]{0,11}$/u.test(path)
    : host === 'alokar-cars.com' ? /^\/apicars\/car\/[1-9][0-9]{0,11}$/u.test(path)
    : /^\/(?:al\/makina|ru\/avto)\/[A-Za-z0-9][A-Za-z0-9-]{0,300}$/u.test(path);
  if (!valid) return '';
  for (const [name, value] of url.searchParams) if (!/^(?:utm_[a-z_]+|gclid|fbclid|srsltid)$/iu.test(name) && !(host === 'senatcars.ru' && /^\/korean\/documentation\/(?:passport|certificate)\//u.test(path) && name === 'id' && value.length <= 512 && !/[\u0000-\u001f\u007f-\u009f]/u.test(value))) return '';
  return 'https://' + host + path + (host === 'encar.spb.ru' || host === 'alokar-cars.com' ? '/' : '');
}
const SENSITIVE_SEARCH_KEYS = new Set(['token', 'access_token', 'refresh_token', 'api_key', 'apikey', 'secret', 'api_secret', 'authorization', 'password', 'jwt', 'session', 'sessionid', 'signature', 'sig']);
/** Display-only original search result; never vehicle identity or a fetch target. */
export function validatedSenatSearchUrl(value) {
  if (typeof value !== 'string' || value.length > 2048 || /[\u0000-\u001f\u007f-\u009f\\]/u.test(value) || /%(?![0-9a-f]{2})/iu.test(value)) return '';
  const authority = /^https?:\/\/([^/?#]*)/iu.exec(value)?.[1];
  if (!authority || !/^(?:www\.)?senatcars\.ru$/iu.test(authority)) return '';
  try {
    const url = new URL(value), href = url.href;
    if (!['http:', 'https:'].includes(url.protocol) || !['senatcars.ru', 'www.senatcars.ru'].includes(url.hostname) || url.username || url.password || url.port || href.length > 2048 || /[^\x21-\x7e]/u.test(href)) return '';
    for (const name of url.searchParams.keys()) if (SENSITIVE_SEARCH_KEYS.has(name.toLowerCase())) return '';
    return href;
  } catch { return ''; }
}
function originalId(value) {
  const url = parsedURL(value.replace(/&amp;/gu, '&')); if (!url || !['http:', 'https:'].includes(url.protocol) || !['encar.com', 'www.encar.com', 'fem.encar.com', 'm.encar.com'].includes(url.hostname)) return '';
  const direct = /^\/cars\/detail\/([1-9][0-9]{5,11})\/?$/u.exec(url.pathname)?.[1];
  if (direct) return direct;
  if (!/(?:^|\/)(?:dc_)?cardetail(?:view)?\.do$/iu.test(url.pathname)) return '';
  const values = [...url.searchParams].filter(([name]) => name.toLowerCase() === 'carid').map(([, id]) => id);
  return values.length && values.every(value => ID.test(value)) && new Set(values).size === 1 ? values[0] : '';
}
function photoId(value) {
  const url = parsedURL(value); if (!url || url.protocol !== 'https:' || url.hostname !== 'ci.encar.com') return '';
  const match = /^\/carpicture[0-9]{2}\/pic([0-9]{4})\/([1-9][0-9]{5,11})_[0-9]{3}\.jpg$/u.exec(url.pathname);
  return match && match[1] === match[2].slice(0, 4) ? match[2] : '';
}
function sourcePhotoUrl(value, sourceUrl) {
  if (photoId(value)) return value;
  if (new URL(sourceUrl).hostname !== 'autopotok.kg') return '';
  const url = parsedURL(value);
  if (!url || url.protocol !== 'https:' || url.hostname !== 'autopotok.kg' || url.search || value !== 'https://autopotok.kg' + url.pathname) return '';
  const encoded = /^\/api\/img\/960\/((?:[A-Za-z0-9_-]+|[A-Za-z0-9+/]+))\.webp$/u.exec(url.pathname)?.[1];
  if (!encoded || encoded.length > 2048 || encoded.length % 4 === 1) return '';
  try {
    const urlSafe = /[-_]/u.test(encoded), standard = encoded.replace(/-/gu, '+').replace(/_/gu, '/');
    const decoded = atob(standard + '='.repeat((4 - standard.length % 4) % 4));
    let canonical = btoa(decoded).replace(/=+$/u, ''); if (urlSafe) canonical = canonical.replace(/\+/gu, '-').replace(/\//gu, '_');
    if (canonical !== encoded || /[^\x21-\x7e]/u.test(decoded) || !photoId(decoded)) return '';
    const original = parsedURL(decoded);
    return original && decoded === 'https://ci.encar.com' + original.pathname + original.search ? decoded : '';
  } catch { return ''; }
}
function endOf(text, at, open, close) {
  let depth = 1, quote = '';
  for (let i = at + 1; i < text.length; i++) {
    if (text[i] === '\\') { i++; continue; }
    if (open === '(') {
      if (quote) { if (text[i] === quote) quote = ''; continue; }
      if (text[i] === '"' || text[i] === "'") { quote = text[i]; continue; }
    }
    if (text[i] === open) depth++;
    else if (text[i] === close && --depth === 0) return i + 1;
  }
  return text.length;
}
function withoutLinkDestinations(text) {
  let plain = '', at = 0;
  while (at < text.length) {
    const from = text.indexOf('[', at);
    if (from < 0) { plain += text.slice(at); break; }
    plain += text.slice(at, from);
    const labelEnd = endOf(text, from, '[', ']');
    if (text[labelEnd - 1] !== ']') { plain += text.slice(from); break; }
    let to = labelEnd; while (/\s/u.test(text[to] || '')) to++;
    if (text[to] === '(' || text[to] === '[') {
      // Destinations, titles and reference identifiers are not visible fields.
      // Keep the visible label and consume an unfinished destination as well.
      plain += text.slice(from + 1, labelEnd - 1) + '\n';
      at = endOf(text, to, text[to], text[to] === '(' ? ')' : ']');
    } else { plain += text.slice(from, labelEnd); at = labelEnd; }
  }
  return plain;
}
function withoutImages(text, images = []) {
  let plain = '', at = 0;
  while (at < text.length) {
    const image = text.indexOf('![', at);
    if (image < 0) { plain += text.slice(at); break; }
    plain += text.slice(at, image) + '\n'; at = endOf(text, image + 1, '[', ']');
    let to = at; while (/\s/u.test(text[to] || '')) to++;
    if (text[to] === '(') {
      at = endOf(text, to, '(', ')');
      const value = text.slice(to + 1, at - 1).trim().match(/^<?(https?:\/\/[^\s>]+)>?(?:\s+["'][\s\S]*["'])?$/iu)?.[1];
      if (value) images.push(value);
    } else if (text[to] === '[') at = endOf(text, to, '[', ']');
  }
  return plain;
}
function withoutCode(text) {
  const kept = []; let fence = '', size = 0;
  for (const line of text.split(/\r?\n/u)) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/u.exec(line);
    if (fence) {
      if (marker && marker[1][0] === fence && marker[1].length >= size && !marker[2].trim()) { fence = ''; size = 0; }
      kept.push(''); continue;
    }
    if (marker) { fence = marker[1][0]; size = marker[1].length; kept.push(''); continue; }
    let indent = 0;
    for (const char of line) { if (char === ' ') indent++; else if (char === '\t') indent += 4 - indent % 4; else break; if (indent >= 4) break; }
    kept.push(indent >= 4 ? '' : line);
  }
  const value = kept.join('\n'); let plain = '', at = 0;
  while (at < value.length) {
    const from = value.indexOf('`', at); if (from < 0) { plain += value.slice(at); break; }
    let to = from; while (value[to] === '`') to++;
    const length = to - from; let close = to;
    while (true) {
      close = value.indexOf('`', close); if (close < 0) break;
      let end = close; while (value[end] === '`') end++;
      if (end - close === length) break; close = end;
    }
    plain += value.slice(at, from) + '\n'; if (close < 0) break; at = close + length;
  }
  return plain;
}
function primaryRaw(raw) {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > MAX_BYTES) return null;
  let text = withoutCode(raw.replace(/<!--[\s\S]*?(?:-->|$)/gu, '\n'));
  const html = /<\/?[A-Za-z][A-Za-z0-9-]*(?=[\s/>])/u.exec(text); if (html) text = text.slice(0, html.index);
  const lines = text.split(/\r?\n/u), start = lines.findIndex(line => /^#\s+/u.test(line));
  const prefix = start > 0 ? lines.slice(0, start).join('\n') : '';
  const kept = prefix && !withoutImages(prefix).trim() ? [prefix] : []; let first = false;
  for (const line of lines.slice(start < 0 ? 0 : start)) {
    const heading = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/u.exec(line), label = (heading ? heading[1] : line).replace(/[*_]/gu, '').trim();
    if (RELATED.test(label) && (heading || label.length < 100)) break;
    if (/^#\s+/u.test(line)) { if (first) break; first = true; }
    kept.push(line);
  }
  return kept.join('\n');
}
function cleanLine(value) { return value.replace(/^\s*(?:[-*+]\s+|\d+[.)]\s+)?/u, '').replace(/\*/gu, '').replace(/^\|\s*|\s*\|$/gu, '').trim().replace(/^_+|_+$/gu, ''); }
function labelledIds(lines, pattern) {
  const ids = [];
  for (let at = 0; at < lines.length; at++) {
    const match = pattern.exec(cleanLine(lines[at])); if (!match) continue;
    let value = match[1].trim().replace(/^_+|_+$/gu, ''), next = at;
    if (!value) { while (++next < lines.length && !cleanLine(lines[next])) {} value = cleanLine(lines[next] || ''); }
    if (ID.test(value)) ids.push(value);
  }
  return ids;
}
function plainFields(visible) {
  return withoutLinkDestinations(visible.replace(/^\s{0,3}\[[^\]\n]+\]:[^\n]*$/gmu, '\n')).replace(/https?:\/\/[^\s<>"'\\\[\]]+/giu, '\n').normalize('NFKC');
}
function visibleEmphasis(text, depth = 0, work = { remaining: 131072, exhausted: false }) {
  if (depth >= 3) return text;
  const spend = amount => { work.remaining -= amount; if (work.remaining < 0) work.exhausted = true; return !work.exhausted; };
  const escaped = at => { let count = 0; while (at > 0 && text[--at] === '\\') count++; return count % 2 === 1; };
  let output = '', at = 0;
  while (at < text.length) {
    if (!spend(1)) return text;
    const char = text[at];
    if (!['*', '_'].includes(char) || escaped(at) || /[\p{L}\p{N}_]/u.test(text[at - 1] || '')) { output += char; at++; continue; }
    let end = at; while (text[end] === char) end++;
    const marker = text.slice(at, end);
    if (!spend(marker.length)) return text;
    if (marker.length > 3 || !text[end] || /\s/u.test(text[end])) { output += marker; at = end; continue; }
    let close = end;
    while (close < text.length) {
      // Limit both unsuccessful delimiter scans and recursive formatting work.
      // Exhaustion preserves the entire original field rather than partial edits.
      const window = text.slice(close, close + Math.max(0, work.remaining));
      const offset = window.indexOf(marker);
      if (!spend(offset < 0 ? window.length : offset + marker.length)) return text;
      if (offset < 0) {
        if (close + window.length < text.length) { work.exhausted = true; return text; }
        close = -1; break;
      }
      close += offset;
      if (!escaped(close) && text[close - 1] !== char && text[close + marker.length] !== char && !/\s/u.test(text[close - 1]) && !/[\p{L}\p{N}_]/u.test(text[close + marker.length] || '')) break;
      close += marker.length;
    }
    if (close >= text.length) close = -1;
    if (close < 0) { output += marker; at = end; continue; }
    const inner = text.slice(end, close);
    // Formatting cannot assemble a plate from separate numeric/Hangul pieces.
    const completePlate = [...inner.matchAll(PLATES)].length > 0;
    output += /[0-9가-힣]/u.test(inner) && !completePlate ? text.slice(at, close + marker.length) : visibleEmphasis(inner, depth + 1, work);
    if (work.exhausted) return text;
    at = close + marker.length;
  }
  return output;
}
function indexedPlain(content) {
  const primary = primaryRaw(content); return primary?.trim() ? visibleEmphasis(plainFields(withoutImages(primary))) : '';
}
function plateState(plain, plate) {
  const plates = new Set([...plain.matchAll(PLATES)].map(match => normalizePlate(match[0])));
  return plates.size > 1 ? 'multiple' : plates.size === 1 ? plates.has(plate) ? 'target' : 'other' : 'missing';
}
function indexedPlateMatches(content, sourceUrl, plate) {
  const plain = indexedPlain(content), matches = [...plain.matchAll(PLATES)];
  if (!matches.length || matches.some(match => normalizePlate(match[0]) !== plate)) return false;
  const label = INDEXED_PLATE_LABELS[new URL(sourceUrl).hostname];
  const prefix = new RegExp('(?:^|[\\n.;|·])\\s*' + label + '\\s*[:：.]?\\s*$', 'iu');
  return matches.some(match => prefix.test(plain.slice(0, match.index)) && /^[ \t]*(?:$|[\n.,;|·])/u.test(plain.slice(match.index + match[0].length)));
}
function indexedStandaloneMatches(content, plate) {
  const plain = indexedPlain(content), matches = [...plain.matchAll(PLATES)];
  if (!matches.length || matches.some(match => normalizePlate(match[0]) !== plate)) return false;
  if (matches.some(match => /^[ \t]*(?:\.{2,}|…)/u.test(plain.slice(match.index + match[0].length)))) return false;
  return matches.some(match => /(?:^|\n)[ \t]*$/u.test(plain.slice(0, match.index)) && /^[ \t]*(?:$|[\n.,;|·])/u.test(plain.slice(match.index + match[0].length)));
}
function autopotokOrigin(sourceUrl, plain) {
  if (new URL(sourceUrl).hostname !== 'autopotok.kg') return 'missing';
  const origin = visibleEmphasis(plain).replace(/\s+/gu, ' ').trim();
  const platforms = [...origin.matchAll(/(?:^|[^\p{L}\p{N}_])Объявление с корейской площадки ([\p{L}\p{N}_]+)/giu)].map(match => match[1].toLowerCase());
  if (!platforms.length) return 'missing';
  return platforms.every(platform => platform === 'encar') ? 'encar' : platforms.some(platform => platform === 'encar') ? 'conflicting' : 'other';
}
function senatDocument(sourceUrl) {
  const url = new URL(sourceUrl); if (url.hostname !== 'senatcars.ru') return null;
  const match = /^\/korean\/documentation\/(passport|certificate)\/([A-Za-z0-9][A-Za-z0-9._-]*)-([1-9][0-9]{5,11})$/u.exec(url.pathname);
  return match ? { type: match[1], leaf: match[2] + '-' + match[3], id: match[3] } : null;
}
function autopotokPublisherId(sourceUrl, plain, plates, rawMatch, content, plate) {
  const url = new URL(sourceUrl); if (url.hostname !== 'autopotok.kg') return '';
  const id = /^\/catalog\/korea\/([1-9][0-9]{5,11})$/u.exec(url.pathname)?.[1]; if (!id) return '';
  if (autopotokOrigin(sourceUrl, plain) !== 'encar') return '';
  if (rawMatch) return id;
  if (plates.size) return '';
  const indexed = indexedPlain(content), matches = [...indexed.matchAll(PLATES)];
  if (!matches.length || matches.some(match => normalizePlate(match[0]) !== plate)) return '';
  if (matches.some(match => /^[ \t]*(?:\.{2,}|…)/u.test(indexed.slice(match.index + match[0].length)))) return '';
  if (indexedPlateMatches(content, sourceUrl, plate)) return id;
  return indexedStandaloneMatches(content, plate) ? id : '';
}
function primaryFacts(result, sourceUrl) {
  const primary = primaryRaw(result?.raw_content);
  const raw = !!primary?.trim(), images = [], visible = raw ? withoutImages(primary, images) : '';
  // URLs and reference definitions are not visible plate fields. Extract
  // explicit source targets separately before removing their destinations.
  const plain = plainFields(visible);
  const strong = new Set(labelledIds(plain.split(/\r?\n/u), ENCAR_LABEL));
  if (new URL(sourceUrl).hostname === 'encar.spb.ru') for (const id of labelledIds(plain.split(/\r?\n/u), LOT_LABEL)) strong.add(id);
  for (const match of visible.matchAll(/\[[^\]\n]*\]\(\s*(https?:\/\/[^\s<>()[\]]+)\s*(?:["'][^\n]*["']\s*)?\)/giu)) { const id = originalId(match[1]); if (id) strong.add(id); }
  for (const line of visible.split(/\r?\n/u)) {
    const match = /^(?:(?:source|original(?:\s+encar)?|encar)\s*[:：]?\s*)?(https?:\/\/\S+)\s*$/iu.exec(line.trim());
    if (match) { const id = originalId(match[1]); if (id) strong.add(id); }
  }
  const photos = new Set(), views = new Map(); let ciImagesPresent = false;
  const addView = (id, value) => {
    let paths = views.get(id); if (!paths) { paths = new Set(); views.set(id, paths); }
    paths.add(new URL(value).pathname);
  };
  for (const value of images) { const original = sourcePhotoUrl(value, sourceUrl), id = photoId(original); if (id) { ciImagesPresent = true; photos.add(id); addView(id, original); } }
  // Per-result image metadata has no document position and may include single
  // recommendation thumbnails. With mixed IDs require distinct gallery views;
  // raw primary Markdown images above retain their exact section association.
  const associatedImages = Array.isArray(result?.images) ? result.images.map(image => typeof image === 'string' ? image : typeof image?.url === 'string' ? image.url : '') : [];
  const galleries = new Map();
  for (const value of associatedImages) {
    const original = sourcePhotoUrl(value, sourceUrl), id = photoId(original); if (!id) continue;
    ciImagesPresent = true;
    let paths = galleries.get(id); if (!paths) { paths = new Set(); galleries.set(id, paths); }
    paths.add(new URL(original).pathname);
  }
  // Inspect the whole byte-bounded list before deciding; duplicate URLs and
  // crop variants cannot turn a single thumbnail into multiple gallery views.
  for (const [id, paths] of galleries) if (galleries.size === 1 || paths.size >= 2) {
    photos.add(id); for (const path of paths) addView(id, 'https://ci.encar.com' + path);
  }
  const multiView = [...views].filter(([, paths]) => paths.size >= 2).map(([id]) => id);
  return { raw, plain, strong: [...strong], photos: [...photos], multiView, ciImagesPresent, imageArrayPresent: Array.isArray(result?.images) };
}
function evidence(result, sourceUrl, plate, facts = primaryFacts(result, sourceUrl)) {
  if (!facts.raw) return { sourceUrl, raw: false, matching: false, strong: [], photos: [], multiView: [] };
  const { plain, strong, photos, multiView } = facts;
  const plates = new Set([...plain.matchAll(PLATES)].map(match => normalizePlate(match[0])));
  const rawMatch = plates.size === 1 && plates.has(plate);
  const indexedMatch = !plates.size && indexedPlateMatches(result?.content, sourceUrl, plate);
  const publisherId = autopotokPublisherId(sourceUrl, plain, plates, rawMatch, result?.content, plate);
  if (!rawMatch && !indexedMatch && !publisherId) return { sourceUrl, raw: true, matching: false, strong: [], photos: [], multiView: [], rawPlateConflict: plates.size > 0 };
  // Other indexed plate fields still require a same-page multi-view gallery.
  // Autopotok additionally publishes its Encar identifier with an explicit
  // primary Encar-origin assertion and a complete same-page plate identity.
  if (!rawMatch && !multiView.length && !publisherId) return { sourceUrl, raw: true, matching: false, strong: [], photos: [], multiView: [] };
  return { sourceUrl, raw: true, matching: true, strong: [...strong], photos: [...photos], multiView, indexed: !rawMatch, document: rawMatch ? senatDocument(sourceUrl) : null, publisherId };
}
function observation(result, sourceUrl, plate, proof, phase, pageIndex, facts = primaryFacts(result, sourceUrl)) {
  const host = new URL(sourceUrl).hostname, plain = facts.plain;
  const indexed = indexedPlain(result?.content), rawPlate = plateState(plain, plate), indexedPlate = plateState(indexed, plate);
  const indexedFieldMatched = indexedPlateMatches(result?.content, sourceUrl, plate);
  const indexedStandaloneMatched = host === 'autopotok.kg' && indexedStandaloneMatches(result?.content, plate);
  const origin = autopotokOrigin(sourceUrl, plain);
  const urlId = host === 'encar.spb.ru' ? /^https:\/\/encar\.spb\.ru\/auto\/([1-9][0-9]{5,11})\/$/u.exec(sourceUrl)?.[1]
    : host === 'autopotok.kg' ? /^https:\/\/autopotok\.kg\/catalog\/korea\/([1-9][0-9]{5,11})$/u.exec(sourceUrl)?.[1] : senatDocument(sourceUrl)?.id;
  const ciImagesPresent = facts.ciImagesPresent, multiViewPresent = facts.multiView.length > 0;
  let reason = 'id_missing';
  if (!proof.raw) reason = 'no_body';
  else if (rawPlate === 'other' || rawPlate === 'multiple') reason = 'raw_plate_conflict';
  else if (proof.matching && (proof.strong.length || proof.photos.length || proof.document || proof.publisherId)) reason = 'matched';
  else if (host === 'autopotok.kg' && urlId && origin === 'missing') reason = 'origin_missing';
  else if (host === 'autopotok.kg' && urlId && origin !== 'encar') reason = 'origin_conflict';
  else if (rawPlate !== 'target' && indexedPlate === 'missing') reason = 'indexed_plate_missing';
  else if (rawPlate !== 'target' && !indexedFieldMatched && !indexedStandaloneMatched) reason = 'indexed_field_unmatched';
  else if (rawPlate !== 'target' && !multiViewPresent) reason = 'gallery_missing';
  const present = value => typeof value === 'string' && value.length <= MAX_BYTES && !!value.trim();
  return {
    source: SOURCES.find(([, value]) => value === host)[0], pageIndex, phase, rawPlate, indexedPlate, indexedFieldMatched, indexedStandaloneMatched,
    rawContentPresent: present(result?.raw_content),
    // Indexed fields describe the effective same-page content, including a preserved Search snippet.
    indexedContentPresent: present(result?.content), origin, publisherIdHint: !!urlId,
    imageArrayPresent: facts.imageArrayPresent, ciImagesPresent, multiViewPresent, reason, ...(urlId ? { urlId } : {})
  };
}
function usableProofs(page) {
  // A later extraction or duplicate record cannot erase an observed primary
  // plate contradiction and reuse its index field or published identifier.
  return page.proofs.some(proof => proof.rawPlateConflict)
    ? page.proofs.filter(proof => !proof.indexed).map(proof => proof.document || proof.publisherId ? { ...proof, document: null, publisherId: '' } : proof)
    : page.proofs;
}
function summarize(pages) {
  const ids = new Map();
  const itemFor = id => {
    let item = ids.get(id);
    if (!item) { item = { id, strong: new Set(), photos: new Map(), multiView: new Set(), documents: new Map(), publishers: new Set() }; ids.set(id, item); }
    return item;
  };
  for (const page of pages.values()) for (const proof of usableProofs(page)) {
    if (!proof.matching) continue;
    for (const [type, values] of [['strong', proof.strong], ['photo', proof.photos]]) for (const id of values) {
      const item = itemFor(id);
      if (type === 'strong') item.strong.add(proof.sourceUrl);
      else { item.photos.set(new URL(proof.sourceUrl).hostname, proof.sourceUrl); if (proof.multiView?.includes(id)) item.multiView.add(proof.sourceUrl); }
    }
    if (proof.document) {
      const item = itemFor(proof.document.id);
      let types = item.documents.get(proof.document.leaf);
      if (!types) { types = new Map(); item.documents.set(proof.document.leaf, types); }
      types.set(proof.document.type, proof.sourceUrl);
    }
    if (proof.publisherId) itemFor(proof.publisherId).publishers.add(proof.sourceUrl);
  }
  const ambiguous = ids.size > 1;
  const only = ids.size === 1 ? [...ids.values()][0] : null;
  // Senat publishes one advertisement leaf in two distinct technical document
  // routes. Both must independently contain the requested raw primary plate.
  const documentPair = only ? [...only.documents.values()].find(types => types.has('passport') && types.has('certificate')) : null;
  const accepted = !ambiguous && only && (only.strong.size > 0 || only.publishers.size > 0 || only.multiView.size > 0 || only.photos.size >= 2 || documentPair) ? only : null;
  return { ids, ambiguous, accepted, sourceUrl: accepted ? [...accepted.strong][0] || [...accepted.publishers][0] || [...accepted.photos.values()][0] || documentPair?.get('passport') || '' : '' };
}
function cancel(response) { try { void response?.body?.cancel().catch(() => {}); } catch {} }

async function resolveOverseas({ plate: input, env = {}, signal, deadlineAt, fetchImpl = fetch } = {}) {
  const ownDeadline = Date.now() + 45000;
  const deadline = Number.isSafeInteger(deadlineAt) ? Math.min(ownDeadline, deadlineAt) : ownDeadline;
  const remaining = () => Math.max(0, deadline - Date.now());
  const counts = { searchRequests: 0, searchResults: 0, candidateIds: 0, nativeRequests: 0, verifiedIds: 0 };
  const pages = new Map();
  const observations = [];
  const searches = [];
  const sourceLinks = [], sourceLinkUrls = new Set();
  const sourceCounters = () => SOURCES.map(([source, host]) => {
    const selected = [...pages.values()].filter(page => new URL(page.url).hostname === host);
    return {
      source, pages: selected.length,
      rawPages: selected.filter(page => page.proofs.some(proof => proof.raw)).length,
      plateMatchedPages: selected.filter(page => usableProofs(page).some(proof => proof.matching)).length,
      explicitIdPages: selected.filter(page => usableProofs(page).some(proof => proof.matching && (proof.strong.length || proof.document || proof.publisherId))).length,
      photoIdPages: selected.filter(page => usableProofs(page).some(proof => proof.matching && proof.photos.length)).length,
      extractedPages: selected.filter(page => page.extracted).length,
      failedExtractPages: selected.filter(page => page.failedExtract).length
    };
  });
  let stage = 'configuration', checks = [], candidates = [], upstreamStatus, selectedSource = '';
  const report = (code, id) => ({ code, stage: code === 'FOUND' ? 'complete' : stage, counts: { ...counts }, checks: checks.map(value => ({ ...value })), ...(candidates.length ? { candidates: candidates.map(value => ({ ...value })) } : {}), ...(sourceLinks.length ? { sourceLinks: sourceLinks.map(value => ({ ...value })) } : {}), sources: sourceCounters(), searches: searches.filter(Boolean).map(value => ({ ...value })), observations: observations.map(({ row, proof, page }) => ({ ...row, ...(page.proofs.some(value => value.rawPlateConflict) && (proof.indexed || proof.document || proof.publisherId) ? { reason: 'page_conflict' } : {}) })), ...(Number.isInteger(upstreamStatus) && upstreamStatus >= 100 && upstreamStatus <= 599 ? { upstreamStatus } : {}), ...(code === 'FOUND' ? { id } : {}) });
  const output = (code, id) => ({ report: report(code, id), sourceUrl: code === 'FOUND' ? selectedSource : '' });
  const plate = normalizePlate(input); if (!PLATE.test(plate)) return output('INVALID_PLATE');
  if (signal?.aborted) return output('REQUEST_ABORTED');
  const apiKey = keyOf(env); if (!apiKey) return output('SEARCH_NOT_CONFIGURED');
  if (typeof fetchImpl !== 'function') return output('SEARCH_UNAVAILABLE');
  const record = (result, page, phase) => {
    const facts = primaryFacts(result, page.url), proof = evidence(result, page.url, plate, facts); page.proofs.push(proof);
    const row = observation(result, page.url, plate, proof, phase, page.index, facts);
    // Preview links remain unverified, including source-bound metadata galleries
    // when no usable body exists. Known contrary identities block the whole page.
    page.previewBlocked ||= ['other', 'multiple'].includes(row.rawPlate) || ['other', 'multiple'].includes(row.indexedPlate) || row.source === 'autopotok' && ['other', 'conflicting'].includes(row.origin);
    page.previewIds ||= new Set(); for (const id of [...facts.strong, ...facts.multiView, ...(proof.matching ? facts.photos : [])]) page.previewIds.add(id);
    observations.push({ row, proof, page });
  };
  const controller = new AbortController(); let aborted = '';
  const abort = () => { if (!aborted) aborted = remaining() <= 0 ? 'REQUEST_TIMEOUT' : 'REQUEST_ABORTED'; controller.abort(); };
  signal?.addEventListener('abort', abort, { once: true }); if (signal?.aborted) abort();
  const expire = () => { if (!aborted) aborted = 'REQUEST_TIMEOUT'; controller.abort(); };
  const overall = setTimeout(expire, remaining());
  const check = () => { if (remaining() <= 0) expire(); if (controller.signal.aborted) throw failure(aborted || 'REQUEST_ABORTED'); };
  const transportFailure = (code, status, outcome) => Object.assign(failure(code, status), { searchOutcome: outcome });
  async function race(operation, local) {
    check(); if (local.aborted) throw failure('SEARCH_UNAVAILABLE'); let stop;
    const stopped = new Promise((resolve, reject) => { stop = () => reject(failure(controller.signal.aborted ? aborted : 'SEARCH_UNAVAILABLE')); local.addEventListener('abort', stop, { once: true }); if (local.aborted) stop(); });
    try { return await Promise.race([Promise.resolve().then(() => { check(); if (local.aborted) throw failure('SEARCH_UNAVAILABLE'); return operation(); }), stopped]); }
    finally { local.removeEventListener('abort', stop); }
  }
  async function request(url, body, milliseconds) {
    check(); const local = new AbortController(), stop = () => local.abort();
    controller.signal.addEventListener('abort', stop, { once: true }); if (controller.signal.aborted) stop();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; stop(); }, Math.max(1, Math.min(milliseconds, remaining()))); let response, reader;
    try {
      const pending = Promise.resolve().then(() => { check(); if (local.signal.aborted) throw failure('SEARCH_UNAVAILABLE'); return fetchImpl(url, { method: 'POST', headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body), redirect: 'manual', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: local.signal }); });
      void pending.then(value => { if (local.signal.aborted) cancel(value); }, () => {});
      response = await race(() => pending, local.signal); check();
      const status = response.status;
      if (!response.ok) { cancel(response); throw transportFailure([401, 403].includes(status) ? 'SEARCH_AUTH_FAILED' : [429, 432, 433, 434].includes(status) ? 'SEARCH_RATE_LIMITED' : 'SEARCH_UNAVAILABLE', status, 'http_error'); }
      const length = response.headers.get('Content-Length');
      if (length !== null && (!/^\d+$/u.test(length) || Number(length) > MAX_BYTES) || !/^application\/(?:[a-z0-9!#$&^_.+-]+\+)?json(?:\s*;|$)/iu.test(response.headers.get('Content-Type') || '')) { cancel(response); throw transportFailure('SEARCH_UNAVAILABLE', status, 'invalid_response'); }
      reader = response.body?.getReader(); if (!reader) throw transportFailure('SEARCH_UNAVAILABLE', status, 'invalid_response');
      const chunks = []; let size = 0;
      while (true) { const part = await race(() => reader.read(), local.signal); check(); if (part.done) break; size += part.value.byteLength; if (size > MAX_BYTES) throw transportFailure('SEARCH_UNAVAILABLE', status, 'invalid_response'); chunks.push(part.value); }
      const bytes = new Uint8Array(size); let at = 0; for (const chunk of chunks) { bytes.set(chunk, at); at += chunk.byteLength; }
      try { return { data: JSON.parse(new TextDecoder().decode(bytes)), status }; } catch { throw transportFailure('SEARCH_UNAVAILABLE', status, 'invalid_response'); }
    } catch (error) {
      if (reader) try { void reader.cancel().catch(() => {}); } catch {} check();
      throw transportFailure(['SEARCH_AUTH_FAILED', 'SEARCH_RATE_LIMITED'].includes(error?.code) ? error.code : 'SEARCH_UNAVAILABLE', error?.upstreamStatus ?? response?.status, timedOut ? 'timeout' : ['http_error', 'invalid_response'].includes(error?.searchOutcome) ? error.searchOutcome : 'network_error');
    } finally { clearTimeout(timer); controller.signal.removeEventListener('abort', stop); if (reader) try { reader.releaseLock(); } catch {} local.abort(); }
  }
  const update = () => {
    const summary = summarize(pages), strictIds = [...summary.ids.keys()].slice(0, 6), preview = new Map();
    for (const page of pages.values()) if (!page.previewBlocked) for (const id of page.previewIds || []) {
      if (!preview.has(id) && preview.size < 6) preview.set(id, SOURCES.find(([, host]) => new URL(page.url).hostname === host)[0]);
    }
    const union = new Set([...new Set([...strictIds, ...preview.keys()])].slice(0, 6));
    counts.candidateIds = union.size; counts.nativeRequests = strictIds.length; counts.verifiedIds = summary.accepted ? 1 : 0;
    checks = strictIds.map(id => ({ id, code: summary.accepted?.id === id ? 'FOUND' : 'ENCAR_STATE_MISSING', stateShape: 'overseas_page', preloadedMarker: false, nextDataMarker: false }));
    candidates = [...preview].filter(([id]) => union.has(id)).map(([id, source]) => ({ id, source }));
    selectedSource = summary.sourceUrl; return summary;
  };
  try {
    check(); stage = 'search';
    const settled = await Promise.allSettled(SOURCES.map(async ([source, host], index) => {
      counts.searchRequests++;
      const started = Date.now(); let response;
      const row = (outcome, results, status) => ({ source, outcome, results, elapsedMs: Math.max(0, Math.min(45000, Math.round(Date.now() - started))), ...(Number.isInteger(status) && status >= 100 && status <= 599 ? { upstreamStatus: status } : {}) });
      try {
        response = await request(SEARCH, { query: '"' + plate + '" site:' + host, exact_match: true, search_depth: 'advanced', chunks_per_source: 5, max_results: 3, auto_parameters: false, include_answer: false, include_raw_content: 'markdown', include_images: true, include_domains: [host], include_domains_mode: 'restrict' }, Math.min(20000, remaining()));
        if (!Array.isArray(response.data?.results) || response.data.results.length > 3) throw transportFailure('SEARCH_UNAVAILABLE', response.status, 'invalid_response');
        searches[index] = row('complete', response.data.results.length, response.status);
        return { ...response, host };
      } catch (error) {
        const outcome = controller.signal.aborted || ['REQUEST_ABORTED', 'REQUEST_TIMEOUT'].includes(error?.code) ? 'aborted' : ['timeout', 'http_error', 'invalid_response'].includes(error?.searchOutcome) ? error.searchOutcome : 'network_error';
        searches[index] = row(outcome, 0, error?.upstreamStatus ?? response?.status); throw error;
      }
    }));
    const failures = settled.filter(value => value.status === 'rejected').map(value => value.reason);
    const searchFailure = failures.find(value => value?.code === 'SEARCH_AUTH_FAILED') || failures.find(value => value?.code === 'SEARCH_RATE_LIMITED') || failures[0];
    const failedOutput = () => { if (Number.isInteger(searchFailure?.upstreamStatus)) upstreamStatus = searchFailure.upstreamStatus; return output(['SEARCH_AUTH_FAILED', 'SEARCH_RATE_LIMITED'].includes(searchFailure?.code) ? searchFailure.code : 'SEARCH_UNAVAILABLE'); };
    for (const value of settled) {
      if (value.status !== 'fulfilled') continue;
      const batch = value.value;
      upstreamStatus = batch.status; counts.searchResults += batch.data.results.length;
      for (const result of batch.data.results) {
        if (batch.host === 'senatcars.ru') {
          const url = validatedSenatSearchUrl(result?.url);
          if (url && sourceLinks.length < 3 && !sourceLinkUrls.has(url)) { sourceLinkUrls.add(url); sourceLinks.push({ source: 'senat', url }); }
        }
        const url = validatedOverseasSourceUrl(result?.url); if (!url || new URL(url).hostname !== batch.host) continue;
        let page = pages.get(url); if (!page) { page = { url, index: pages.size, proofs: [], extracted: false, failedExtract: false, content: undefined }; pages.set(url, page); }
        if (page.content === undefined && typeof result?.content === 'string' && result.content.trim()) page.content = result.content;
        record(result, page, 'search');
      }
    }
    check(); stage = 'verification'; let summary = update(); check();
    if (summary.ambiguous) return output('ENCAR_AMBIGUOUS');
    if (summary.accepted) return output('FOUND', summary.accepted.id);
    if (candidates.length) {
      if (searchFailure && ['SEARCH_AUTH_FAILED', 'SEARCH_RATE_LIMITED'].includes(searchFailure.code)) stage = 'search';
      return searchFailure ? failedOutput() : output('ENCAR_ID_UNVERIFIED');
    }
    if (searchFailure && ['SEARCH_AUTH_FAILED', 'SEARCH_RATE_LIMITED'].includes(searchFailure.code)) { stage = 'search'; return failedOutput(); }
    if (!pages.size) { stage = 'search'; return searchFailure ? failedOutput() : output('SEARCH_NO_CANDIDATE'); }
    // Prefer one observed detail per publisher, then fill remaining slots.
    const ordered = [...pages.values()].sort((a, b) => Number(usableProofs(b).some(value => value.matching)) - Number(usableProofs(a).some(value => value.matching)));
    const urls = [], domains = new Set();
    for (const page of ordered) { const host = new URL(page.url).hostname; if (!domains.has(host)) { domains.add(host); urls.push(page.url); } if (urls.length === 5) break; }
    for (const page of ordered) if (urls.length < 5 && !urls.includes(page.url)) urls.push(page.url);
    const extractMs = Math.min(25000, remaining() - 250), extractTimeout = Math.min(20, Math.floor((extractMs - 500) / 1000));
    if (remaining() < 1500 || extractTimeout < 1) { expire(); check(); }
    const extracted = await request(EXTRACT, { urls, extract_depth: 'advanced', format: 'markdown', include_images: true, timeout: extractTimeout }, extractMs); check(); upstreamStatus = extracted.status;
    if (!Array.isArray(extracted.data?.results) || extracted.data.results.length > 5 || extracted.data.failed_results !== undefined && !Array.isArray(extracted.data.failed_results)) throw failure('SEARCH_UNAVAILABLE', extracted.status);
    for (const result of extracted.data.results) {
      const url = validatedOverseasSourceUrl(result?.url); if (!url || !urls.includes(url)) continue;
      const page = pages.get(url); page.extracted = true;
      record(typeof result?.content === 'string' && result.content.trim() ? result : { ...result, content: page.content }, page, 'extract');
    }
    for (const result of extracted.data.failed_results || []) {
      const url = validatedOverseasSourceUrl(result?.url); if (url && urls.includes(url)) pages.get(url).failedExtract = true;
    }
    summary = update(); check();
    return summary.ambiguous ? output('ENCAR_AMBIGUOUS') : summary.accepted ? output('FOUND', summary.accepted.id) : searchFailure ? failedOutput() : output('ENCAR_ID_UNVERIFIED');
  } catch (error) {
    if (Number.isInteger(error?.upstreamStatus)) upstreamStatus = error.upstreamStatus;
    return output(controller.signal.aborted ? aborted || 'REQUEST_ABORTED' : ['SEARCH_AUTH_FAILED', 'SEARCH_RATE_LIMITED'].includes(error?.code) ? error.code : 'SEARCH_UNAVAILABLE');
  } finally { clearTimeout(overall); signal?.removeEventListener('abort', abort); controller.abort(); }
}

export async function probeOverseasEncarLookup(options = {}) { return (await resolveOverseas(options)).report; }
export async function findOverseasEncarAdvertisement(options = {}) {
  const result = await resolveOverseas(options), plate = normalizePlate(options.plate);
  if (options.signal?.aborted) throw Object.assign(failure('REQUEST_ABORTED'), { name: 'AbortError', report: result.report });
  if (result.report.code === 'FOUND' && ID.test(result.report.id) && PLATE.test(plate) && result.sourceUrl && validatedOverseasSourceUrl(result.sourceUrl) === result.sourceUrl) return { status: 'found', plate, id: result.report.id, provider: 'overseas', sourceUrl: result.sourceUrl };
  const error = Object.assign(failure(result.report.code, result.report.upstreamStatus), { report: result.report }); if (result.report.code === 'REQUEST_ABORTED') error.name = 'AbortError'; throw error;
}
