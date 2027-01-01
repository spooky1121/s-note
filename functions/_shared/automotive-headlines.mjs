import { readBoundedBytes } from './api-security.js';

// Public ministry releases only. Never send credentials, reader data or search terms.
const ENDPOINT = 'https://www.molit.go.kr/dev/board/board_rss.jsp?rss_id=NEWS';
const ARTICLE = 'https://www.molit.go.kr/USR/NEWS/m_71/dtl.jsp?id=';
const TIMEOUT = 3500, MAX_BYTES = 1024 * 1024, MAX_AGE = 30 * 86400000;
const TOPIC = /리콜|중고차|자동차|현대차|전기차|수소차|수입차|국산차|신차|완성차|차량|자율주행|내연기관/u;
const names = {amp:'&', apos:"'", quot:'"', lt:'<', gt:'>', nbsp:' '};

function plain(value) {
  if (!value || value.length > 1024) return '';
  const text = value.replace(/&(amp|apos|quot|lt|gt|nbsp|#x[\da-fA-F]{1,6}|#\d{1,7});/g, (_, key) => {
    if (Object.hasOwn(names, key)) return names[key];
    const n = key[1] === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
    return n <= 0x10ffff ? String.fromCodePoint(n) : '\uFFFD';
  });
  if (/[<>\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ud800-\udfff\ufffd]/u.test(text)) return '';
  return text.replace(/\s+/gu, ' ').trim();
}

function publicationTime(item) {
  const date = /<pubDate>([^<>]{1,64})<\/pubDate>/i.exec(item)?.[1].trim();
  const offset = 9 * 3600000;
  if (date) {
    const time = Date.parse(date);
    const canonical = new Date(time + offset).toUTCString().replace(' GMT',' +0900');
    if (date === canonical || date === new Date(time).toUTCString()) return time;
  }
  const local = /<dc:date>\s*(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)\s*<\/dc:date>/.exec(item)?.[1];
  if (!local) return NaN;
  const iso = local.replace(' ', 'T') + '.000Z';
  const time = Date.parse(iso);
  return Number.isFinite(time) && new Date(time).toISOString() === iso ? time - offset : NaN;
}

function parseFeed(xml, now) {
  // Read only the ministry's flat metadata. In particular, ignore description HTML.
  if (!/^(?:<\?xml\s[^<>]*\?>\s*)?<rss(?:\s[^<>]*)?>\s*<channel>/i.test(xml) ||
      !/<\/channel>\s*<\/rss>$/.test(xml) || /<!DOCTYPE|<!ENTITY/i.test(xml)) return [];
  const rows = [];
  for (const section of xml.split('<item>', 101).slice(1)) {
    const end = section.indexOf('</item>');
    if (end < 0) continue;
    let item = section.slice(0, end);
    const description = item.indexOf('<description>');
    if (description >= 0) {
      const close = item.indexOf('</description>', description);
      if (close < 0) continue;
      item = item.slice(0, description) + item.slice(close + '</description>'.length);
    }
    item = item.replace(/(?:<!|&lt;!)\[CDATA\[([^<>]{0,1024})\]\](?:>|&gt;)/g, '$1');
    if (item.includes('<!') || item.includes('<description')) continue;
    const title = plain(/<title>([^<>]+)<\/title>/.exec(item)?.[1].trim());
    if (!TOPIC.test(title.replace(/\s/g,'')) || [...title].length > 180) continue;
    const link = /<link>([^<>]+)<\/link>/.exec(item)?.[1].trim() ||
      /<guid(?:\s[^<>]*)?>([^<>]+)<\/guid>/.exec(item)?.[1].trim() ||
      /<\/title>\s*(https:[^\s<>]+)\s*</.exec(item)?.[1];
    if (!link?.startsWith(ARTICLE)) continue;
    const id = /^([1-9]\d{7})(?:&(?:src=text|kw=\d{1,10}))*$/.exec(plain(link).slice(ARTICLE.length))?.[1];
    if (!id) continue;
    const time = publicationTime(item);
    if (!Number.isFinite(time) || time > now || now - time > MAX_AGE) continue;
    rows.push({title, url: ARTICLE + id, publishedAt: new Date(time).toISOString(), publisher: '국토교통부'});
  }
  rows.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  const titles = new Set(), links = new Set(), result = [];
  for (const row of rows) {
    const title = row.title.normalize('NFKC').replace(/\s/g, '').toLowerCase();
    if (titles.has(title) || links.has(row.url)) continue;
    titles.add(title);
    links.add(row.url);
    result.push(row);
    if (result.length === 10) break;
  }
  const keep = Math.max(2, result.filter(row => koreaDay(Date.parse(row.publishedAt)) === koreaDay(now)).length);
  if (result.length <= 5 || keep >= 5) return result.slice(0, 5);
  const pool = result.slice(keep), start = koreaDay(now) % pool.length;
  return result.slice(0, keep).concat(pool.filter((_, i) => (i - start + pool.length) % pool.length < 5 - keep));
}

async function readFeed(signal) {
  const response = await fetch(ENDPOINT, {
    // Workers supports manual or follow only. Reject all non-200s below.
    method: 'GET', redirect: 'manual', credentials: 'omit', signal,
    headers: { Accept: 'application/rss+xml, application/xml, text/xml' }
  });
  const type = response.headers.get('Content-Type') || '';
  if (signal.aborted || response.status !== 200 || response.redirected ||
      !/^(?:application\/(?:rss\+)?xml|text\/(?:xml|html|plain))(?:;|$)/i.test(type)) {
    void response.body?.cancel().catch(() => {});
    return [];
  }
  try {
    const bytes = await readBoundedBytes(response, MAX_BYTES, {timeoutMs: TIMEOUT});
    const prefix = new TextDecoder().decode(bytes.subarray(0, 180));
    const charset = /<\?xml\s[^>]*encoding=["']([^"']+)/i.exec(prefix)?.[1] || type;
    const encoding = /euc[-_]?kr|ks_c_5601|cp949/i.test(charset) ? 'euc-kr' : 'utf-8';
    return parseFeed(new TextDecoder(encoding, {fatal:true}).decode(bytes).trim(), Date.now());
  } finally {
    if (!response.bodyUsed) void response.body?.cancel().catch(() => {});
  }
}

let cache, pending;
const koreaDay = ms => Math.floor((ms + 9 * 3600000) / 86400000);
async function refresh() {
  const controller = new AbortController();
  let timer;
  try {
    const deadline = new Promise(resolve => {
      timer = setTimeout(() => { controller.abort(); resolve([]); }, TIMEOUT);
    });
    return await Promise.race([readFeed(controller.signal), deadline]);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function automotiveHeadlines() {
  const now = Date.now(), day = koreaDay(now);
  if (cache?.day === day && now < cache.expires) return cache.rows.map(row => ({...row}));
  if (pending?.day !== day) {
    const promise = refresh().then(rows => {
      if (pending?.promise === promise) {
        cache = {day, rows, expires: Date.now() + (rows.length ? 600000 : 30000)};
        pending = null;
      }
      return rows;
    });
    pending = {day, promise};
  }
  return (await pending.promise).map(row => ({...row}));
}
