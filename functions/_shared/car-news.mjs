// The wire document and the private storage object have the same public fields.
// Never copy arbitrary properties from an editor or from a stored file.
const CATEGORIES = ['법률', '세제', '시세', '업계', '리콜'];
const LAW_STATUS = ['해당 없음', '검토 중', '입법예고', '공포', '시행 예정', '시행 중', '폐지'];
const TRACKING = /^(?:utm_.*|fbclid|gclid|msclkid|dclid|igshid|mc_cid|mc_eid|_branch_match_id|_branch_referrer)$/i;
const DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const UNSAFE_TEXT = /[<>\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u;

function check(condition) {
  if (!condition) throw new TypeError('INVALID_NEWS');
}

function fields(value, keys) {
  check(value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key)));
}

function text(value, maximum, multiline = false) {
  check(typeof value === 'string');
  const normalized = multiline ? value.replace(/\r\n/g, '\n') : value;
  check(!UNSAFE_TEXT.test(normalized) && (multiline || !normalized.includes('\n')));
  const result = normalized.trim();
  check(result && result.length <= maximum);
  return result;
}

function articleURL(value) {
  const raw = text(value, 2048);
  check(/^https:\/\/[^/?#@]+(?:[/?#]|$)/i.test(raw) && !/[\s\\]/u.test(raw));
  const url = new URL(raw);
  check(!url.username && !url.password && !url.port && DOMAIN.test(url.hostname) &&
    !/\.(?:local|localhost|internal)$/.test(url.hostname));
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING.test(key)) url.searchParams.delete(key);
  }
  check(url.href.length <= 2048);
  return url;
}

function item(row) {
  fields(row, ['title', 'category', 'summary', 'source', 'url', 'publishedAt', 'lawStatus']);
  const title = text(row.title, 120), summary = text(row.summary, 500, true), source = text(row.source, 80);
  const { category, lawStatus, publishedAt } = row;
  check(CATEGORIES.includes(category) && LAW_STATUS.includes(lawStatus));
  check(typeof publishedAt === 'string' && /^\d{4}-\d\d-\d\d$/.test(publishedAt) &&
    new Date(publishedAt).toISOString().slice(0, 10) === publishedAt);
  const link = articleURL(row.url), url = link.href;
  // Only the comparison key ignores www, trailing slashes and query ordering.
  link.hostname = link.hostname.replace(/^www\./, '');
  link.pathname = link.pathname.replace(/\/+$/, '');
  link.searchParams.sort();
  const titleKey = title.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
  check(titleKey);
  return { titleKey, urlKey: link.href, article: { title, category, summary, source, url, publishedAt, lawStatus } };
}

export function newsDocument(value, { stored = false } = {}) {
  fields(value, ['updatedAt', 'items']);
  const { updatedAt, items } = value;
  check((!stored && updatedAt === null) || (typeof updatedAt === 'string' &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(updatedAt) && new Date(updatedAt).toISOString() === updatedAt));
  check(Array.isArray(items) && items.length >= 1 && items.length <= 5);
  const titles = new Set(), urls = new Set(), result = [];
  const sorted = items.map(item).sort((a, b) => b.article.publishedAt.localeCompare(a.article.publishedAt));
  for (const { titleKey, urlKey, article } of sorted) {
    if (titles.has(titleKey) || urls.has(urlKey)) {
      // Reject an ambiguous edit. If a file already contains a duplicate, display only the newer article.
      check(stored);
      continue;
    }
    titles.add(titleKey);
    urls.add(urlKey);
    result.push(article);
  }
  return { updatedAt, items: result };
}
