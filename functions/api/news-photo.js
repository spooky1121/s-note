import { hardenAPIResponse, inspectAPIRequest, readBoundedBytes, securityResponse } from '../_shared/api-security.js';
import { inspectOfficeImage } from '../_shared/office-image.js';

// Verified in-article image links for the five featured stories, in assets/car-news.js order.
// Neither company documents nor incoming requests can supply an outbound URL.
const FEATURED = {
  inspection: 'https://wimg.sedaily.com/news/cms/2027/01/01/news-p.v1.20261231.a3a6ebc7b4d143cc8e449249186a5acf_P1.jpg',
  market: 'https://i3n.news1.kr/system/photos/2026/12/30/8287180/high.jpg',
  charging: 'https://thedrive.co.kr/news/data/20261229/p1065591609298805_848_thum.jpg',
  winter: 'https://www.korea.kr/newsWeb/resources/attaches/2026.12/02/0(1).jpg',
  autonomous: 'https://www.korea.kr/newsWeb/resources/attaches/2026.12/17/JA7(1).jpg'
};
const MAX_PHOTO = 3 * 1024 * 1024, MAX_HTML = 1024 * 1024, TIMEOUT = 4500;
const IMAGES = ['image/jpeg', 'image/png', 'image/webp'];

function source(query) {
  const slug = /^\?featured=([a-z]+)$/.exec(query)?.[1];
  if (slug && Object.hasOwn(FEATURED, slug)) return { photo: FEATURED[slug] };
  const id = /^\?molit=([1-9]\d{7})$/.exec(query)?.[1];
  if (id) return { article: 'https://www.molit.go.kr/USR/NEWS/m_71/dtl.jsp?id=' + id, id };
  const nav = /^\?naver=(\d{3})\.(\d{10})$/.exec(query);
  if (nav) return { article: 'https://n.news.naver.com/mnews/article/' + nav[1] + '/' + nav[2], press: nav[1], id: nav[2] };
}

function matchingPhoto(src, { press, id }) {
  if (!src) return;
  if (press) {
    const image = /^https:\/\/imgnews\.pstatic\.net\/image\/(\d{3})\/\d{4}\/\d{2}\/\d{2}\/(\d{10})_\d{3}_\d{14,17}\.(?:jpg|jpeg|png|webp)(?:\?type=w\d{3,4})?$/.exec(src);
    if (image && image[1] === press && image[2] === id) return src;
  } else {
    // Ministry pages can advertise HTTP or the generic /newsthum/none.jpg.
    const image = /^https?:\/\/www\.molit\.go\.kr\/newsthum\/(\d{8})\.(?:jpg|jpeg|png|webp)$/.exec(src);
    if (image && image[1] === id) return src.replace(/^http:/, 'https:');
  }
}

// Naver embeds lazy images inside article#dic_area. Other sections contain
// related stories, banners and publisher icons.
function naverBodyPhoto(markup, story) {
  const article = /<article\b[^<>]{0,1024}?\sid\s*=\s*["']dic_area["'][^<>]{0,1024}>/i.exec(markup);
  if (!article) return;
  const body = markup.slice(article.index + article[0].length);
  const end = body.search(/<\/article\s*>/i);
  if (end < 0) return;
  for (const [img] of body.slice(0, end).matchAll(/<img\s[^<>]{1,2048}>/gi)) {
    const url = matchingPhoto(/\sdata-src\s*=\s*["']([^"'\s]+)["']/i.exec(img)?.[1], story);
    if (url) return url;
  }
}

function articlePhoto(html, story) {
  const markup = html.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  const bodyPhoto = story.press && naverBodyPhoto(markup, story);
  if (bodyPhoto) return bodyPhoto;
  // Ministry releases can be document-only. Never load embedded document viewers.
  const head = markup.split(/<\/head\s*>|<body\b/i, 1)[0];
  for (const [meta] of head.matchAll(/<meta\s[^<>]{1,2048}>/gi)) {
    if (!/\sproperty\s*=\s*["']og:image["']/i.test(meta)) continue;
    const url = matchingPhoto(/\scontent\s*=\s*["']([^"'\s]+)["']/i.exec(meta)?.[1], story);
    if (url) return url;
  }
}

async function read(response, html = false) {
  try {
    const type = (response.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
    if (response.status !== 200 || response.redirected || (html ? type !== 'text/html' : !IMAGES.includes(type))) return null;
    const bytes = await readBoundedBytes(response, html ? MAX_HTML : MAX_PHOTO, { timeoutMs: TIMEOUT });
    if (html) return new TextDecoder().decode(bytes);
    inspectOfficeImage(bytes, type, { maxBytes: MAX_PHOTO });
    return { bytes, type };
  } finally {
    if (!response.bodyUsed) void response.body?.cancel().catch(() => {});
  }
}

async function retrieve(story, signal) {
  const get = (url, accept) => fetch(url, {
    method: 'GET', redirect: 'manual', credentials: 'omit', headers: { Accept: accept }, signal
  });
  let url = story.photo;
  if (!url) {
    const html = await read(await get(story.article, 'text/html'), true);
    if (!html || signal.aborted) return null;
    url = articlePhoto(html, story);
  }
  return url ? read(await get(url, IMAGES.join(', '))) : null;
}

async function bounded(action, timeout) {
  let timer;
  try {
    return await Promise.race([action(), new Promise(resolve => { timer = setTimeout(() => resolve(null), timeout); })]);
  } catch { return null; }
  finally { clearTimeout(timer); }
}

// Only cache validated public bytes or a short-lived miss. The browser still
// receives the API's usual no-store response and never contacts the publisher.
async function lookup(story, key) {
  const cache = globalThis.caches?.default;
  if (cache) {
    const hit = await bounded(async () => {
      const response = await cache.match(key);
      if (response?.status === 404) return { missing: true };
      return response && read(response);
    }, 300);
    if (hit) return hit.missing ? null : hit;
  }
  const controller = new AbortController();
  const photo = await bounded(() => retrieve(story, controller.signal), TIMEOUT);
  controller.abort();
  if (cache) {
    const headers = { 'Cache-Control': 'public, max-age=' + (photo ? 900 : 30) };
    if (photo) headers['Content-Type'] = photo.type;
    await bounded(() => cache.put(key, new Response(photo?.bytes || null, { status: photo ? 200 : 404, headers })), 300);
  }
  return photo;
}

export async function onRequest({ request }) {
  const checked = inspectAPIRequest(request);
  if (checked.response) return checked.response;
  const url = new URL(request.url), story = source(url.search);
  if (checked.path !== '/api/news-photo' || !story) return securityResponse('INVALID_REQUEST');
  const key = new Request(url.origin + '/api/_news-photo-cache/v1' + url.search);
  const photo = await lookup(story, key);
  if (!photo) return securityResponse('NOT_FOUND');
  return hardenAPIResponse(new Response(photo.bytes, { headers: { 'Content-Type': photo.type } }));
}
