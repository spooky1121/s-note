import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { API_OBSERVATION_PATHS } from '../functions/_shared/api-security.js';
import { onRequest } from '../functions/api/news-photo.js';

const path = '/api/news-photo';
const featured = {
  inspection: 'https://wimg.sedaily.com/news/cms/2027/01/01/news-p.v1.20261231.a3a6ebc7b4d143cc8e449249186a5acf_P1.jpg',
  market: 'https://i3n.news1.kr/system/photos/2026/12/30/8287180/high.jpg',
  charging: 'https://thedrive.co.kr/news/data/20261229/p1065591609298805_848_thum.jpg',
  winter: 'https://www.korea.kr/newsWeb/resources/attaches/2026.12/02/0(1).jpg',
  autonomous: 'https://www.korea.kr/newsWeb/resources/attaches/2026.12/17/JA7(1).jpg'
};
const naver = 'naver=119.0003163626', molit = 'molit=95092825';
const naverPhoto = 'https://imgnews.pstatic.net/image/119/2026/12/08/0003163626_001_20261209120813418.jpg?type=w800';
const molitPhoto = 'https://www.molit.go.kr/newsthum/95092825.jpg';
const fixture = name => readFileSync(new URL('../assets/' + name, import.meta.url));
const jpeg = fixture('tutorial/start-search.jpg');
const image = (bytes = jpeg, type = 'image/jpeg') => new Response(bytes, {
  headers: {'Content-Type': type, 'Set-Cookie': 'publisher=1', 'X-Upstream': 'private'}
});
const page = url => new Response('<html><head><meta content="' + url + '" property="og:image"></head></html>',
  { headers: {'Content-Type': 'text/html; charset=utf-8'} });
const read = (query, init = {}) => onRequest({request: new Request('https://s-note.example' + path + '?' + query, init)});

test('only explicit public article IDs reach a provider, with no API telemetry', async t => {
  const calls = t.mock.method(globalThis, 'fetch', () => image()).mock;
  assert.equal(API_OBSERVATION_PATHS.includes(path), false);
  for (const query of ['', 'url=https://example.org/', 'featured=drive', 'featured=constructor',
    'featured=market&featured=market', 'featured=market&' + naver, 'molit=123', 'molit=95092825%26x',
    'naver=119/0003163626', 'naver=119.000316362', naver + '&redirect=1']) {
    assert.equal((await read(query)).status, 400, query);
  }
  assert.equal((await read(naver, {method:'POST'})).status, 405);
  assert.equal((await read(molit, {headers:{Origin:'https://other.example'}})).status, 403);
  assert.equal(calls.callCount(), 0);
});

test('featured photos use exact publisher files without forwarding reader or publisher headers', async t => {
  const calls = t.mock.method(globalThis, 'fetch', () => image()).mock;
  for (const [name, url] of Object.entries(featured)) {
    const r = await read('featured=' + name, {headers:{Authorization:'Bearer secret', Cookie:'reader=1', Referer:'https://s-note.example/'}});
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'image/jpeg');
    assert.equal(r.headers.get('cross-origin-resource-policy'), 'same-origin');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.has('set-cookie') || r.headers.has('x-upstream'), false);
    assert.deepEqual(Buffer.from(await r.arrayBuffer()), jpeg);
    const [input, init] = calls.calls.at(-1).arguments;
    assert.equal(String(input), url);
    assert.equal(init.redirect, 'manual');
    assert.equal(init.credentials, 'omit');
    assert.deepEqual([...new Headers(init.headers).keys()], ['accept']);
  }
  assert.equal(calls.callCount(), 5);
});

test('article photos use matching Open Graph URLs and validate PNG and WebP signatures', async t => {
  const pages = [
    [naver, 'https://n.news.naver.com/mnews/article/119/0003163626', naverPhoto, 'image/png', fixture('manufacturers/volvo.png')],
    [molit, 'https://www.molit.go.kr/USR/NEWS/m_71/dtl.jsp?id=95092825', molitPhoto, 'image/webp', fixture('news/inspection.webp')]
  ];
  for (const [query, article, url, type, bytes] of pages) {
    const calls = t.mock.method(globalThis, 'fetch', input => String(input) === article ? page(url) : image(bytes, type));
    const r = await read(query);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), type);
    assert.deepEqual(calls.mock.calls.map(c => String(c.arguments[0])), [article, url]);
    calls.mock.restore();
  }
});

test('Naver prefers the matching lazy-loaded body photo within article#dic_area', async t => {
  const src = naverPhoto.replace('w800', 'w860');
  const article = '<article class="go_trans _article_content" id="dic_area">' +
    '<img data-src="' + src.replace('/119/', '/120/') + '">' +
    '<img data-src="' + src.replace('0003163626_', '0003163627_') + '">' +
    '<img class="_LAZY_LOADING _LAZY_LOADING_INIT_HIDE" data-src="' + src + '" id="img1"></article>';
  const html = '<head><meta property="og:image" content="' + naverPhoto + '"></head><body>' + article + '</body>';
  const calls = t.mock.method(globalThis, 'fetch', url => String(url) === src ? image() :
    new Response(html, {headers:{'Content-Type':'text/html'}}));
  assert.equal((await read(naver)).status, 200);
  assert.equal(calls.mock.callCount(), 2);
  assert.equal(String(calls.mock.calls[1].arguments[0]), src);
});

test('ignore images outside the article, in scripts, and in releases without a matching photo', async t => {
  const body = '<img data-src="' + naverPhoto + '">';
  const html = '<article id="related">' + body + '</article>' +
    '<article id="dic_area"><script>' + body + '</script><!--' + body + '--></article>' + body;
  const calls = t.mock.method(globalThis, 'fetch', () => new Response(html, {headers:{'Content-Type':'text/html'}}));
  assert.equal((await read(naver)).status, 404);
  assert.equal((await read(molit)).status, 404);
  assert.equal(calls.mock.callCount(), 2);
});

test('no follow-up request for foreign hosts, mismatched articles or placeholders', async t => {
  const calls = t.mock.method(globalThis, 'fetch');
  for (const [query, url] of [
    [naver, naverPhoto.replace('.net/', '.net.example/')],
    [naver, naverPhoto.replace('/119/', '/120/')],
    [naver, naverPhoto.replace('0003163626_', '0003163627_')],
    [naver, naverPhoto.replace('https://', 'https://user@')],
    [molit, molitPhoto.replace('95092825', 'none')],
    [molit, 'https://www.molit.go.kr/other/95092825.jpg'],
    [molit, molitPhoto.replace('95092825', '95092826')]
  ]) {
    calls.mock.mockImplementation(() => page(url));
    calls.mock.resetCalls();
    assert.equal((await read(query)).status, 404);
    assert.equal(calls.mock.callCount(), 1);
  }
});

test('byte limits apply even to matching metadata and valid images', async t => {
  const oversized = page(molitPhoto);
  oversized.headers.set('Content-Length', String(1024 * 1024 + 1));
  const calls = t.mock.method(globalThis, 'fetch', () => oversized);
  assert.equal((await read(molit)).status, 404);
  assert.equal(calls.mock.callCount(), 1);
  // Simulate an oversized chunked response without a declared length.
  let cancelled = false;
  calls.mock.mockImplementation(() => image(new ReadableStream({
    start(controller) { controller.enqueue(jpeg); controller.enqueue(new Uint8Array(3 * 1024 * 1024)); },
    cancel() { cancelled = true; }
  })));
  assert.equal((await read('featured=market')).status, 404);
  assert.equal(cancelled, true);
});

test('reject redirects, markup, mismatched MIME and network errors', async t => {
  const calls = t.mock.method(globalThis, 'fetch');
  for (const reply of [
    () => Response.redirect('https://other.example/'),
    () => image('<html>error</html>'),
    () => image(jpeg, 'image/png'),
    () => image('<svg/>', 'image/svg+xml'),
    () => { throw Error('offline'); }
  ]) {
    calls.mock.mockImplementation(reply);
    assert.equal((await read('featured=market')).status, 404);
  }
});

test('only a short-lived miss or a validated image is reused from the edge cache', async t => {
  const entries = new Map();
  globalThis.caches = {default:{
    async match(key) { return entries.get(key.url)?.clone(); },
    async put(key, r) { entries.set(key.url, r.clone()); }
  }};
  t.after(() => { delete globalThis.caches; });
  const calls = t.mock.method(globalThis, 'fetch', url => String(url) === featured.winter ? image() : new Response(null, {status:503}));
  for (let i = 0; i < 2; i++) {
    assert.equal((await read('featured=winter')).status, 200);
    assert.equal((await read('featured=inspection')).status, 404);
  }
  assert.equal(calls.mock.callCount(), 2);
  assert.deepEqual([...entries.values()].map(r => r.headers.get('cache-control').match(/max-age=(\d+)/)[1]), ['900','30']);
});

test('a stalled outbound fetch is aborted within the 4500 ms deadline', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const calls = t.mock.method(globalThis, 'fetch', () => new Promise(() => {}));
  const result = read('featured=autonomous');
  await new Promise(resolve => setImmediate(resolve));
  const {signal} = calls.mock.calls[0].arguments[1];
  t.mock.timers.tick(4500);
  assert.equal((await result).status, 404);
  assert.equal(signal.aborted, true);
});
