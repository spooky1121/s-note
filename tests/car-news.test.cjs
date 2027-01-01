'use strict';
// Exercise the dashboard script in isolation with synthetic content and a mock bridge.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {JSDOM} = require('./encar/node_modules/jsdom');
const script = readFileSync(require.resolve('../assets/car-news.js'), 'utf8');
const stamp = '2026-12-31T17:05:00.000Z';
const item = (n, changes) => ({
  title: '가상 소식 ' + n, category: '법률', summary: '직접 작성한 요약\n두 번째 문장',
  source: '가상 매체', url: 'https://news.example.org/article/' + n,
  publishedAt: '2026-12-0' + n, lawStatus: '시행 예정', ...changes
});
const bundle = (...items) => ({updatedAt: items.length ? stamp : null, items});
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return {promise, resolve};
};

function fixture(t, canEdit = false) {
  const dom = new JSDOM('<div id="snote-car-news"></div>', {url: 'https://snote.example.org/', runScripts: 'outside-only'});
  const w = dom.window;
  t.after(() => w.close());
  const f = {
    w, host: w.document.querySelector('div'), now: Date.parse(stamp),
    scope: {key: 'session-a', cacheKey: 'scope-a', canEdit}, calls: [], writes: [],
    read: () => bundle(item(1)), save: edit => ({...edit, updatedAt: new Date(f.now + 1000).toISOString()})
  };
  w.fetch = () => assert.fail('No external requests from the card');
  w.Date.now = () => f.now;
  w.snoteCarNewsBridge = {
    context: () => f.scope, current: ctx => ctx === f.scope,
    async read(ctx) { f.calls.push(ctx.key); return f.read(); },
    async save(_, edit) { f.writes.push(structuredClone(edit)); return f.save(edit); }
  };
  w.eval(script);
  f.flush = () => new Promise(resolve => w.setTimeout(resolve, 0));
  f.mount = async () => { assert.equal(w.SnoteCarNews.mount(f.host), true); await f.flush(); };
  f.query = selector => f.host.querySelector(selector);
  f.action = name => f.query('[data-car-news-action="' + name + '"]');
  f.control = name => f.query('[name="' + name + '"]');
  f.fill = row => { for (const [key, value] of Object.entries(row)) f.control(key).value = value; };
  f.state = () => f.host.dataset.carNewsState;
  return f;
}

function photos(f, count) {
  const images = [...f.host.querySelectorAll('img')];
  assert.equal(images.length, count);
  assert.equal(f.host.querySelectorAll('.snote-car-news-caption').length, 1);
  assert.equal(f.query('.snote-car-news-caption').textContent, 'AI 생성 대표 이미지');
  return images.map(img => {
    const url = new URL(img.src);
    assert.equal(url.origin, f.w.location.origin);
    assert.match(url.pathname, /^\/assets\/news\/(inspection|market|charging|winter|autonomous|keys|factory|finance|drive)\.webp$/);
    assert.equal(url.search + url.hash, '');
    assert.equal(img.alt, '');
    assert.equal(img.getAttribute('loading'), 'lazy');
    assert.equal(img.getAttribute('referrerpolicy'), 'no-referrer');
    assert.equal(img.hasAttribute('srcset') || img.hasAttribute('onerror'), false);
    return url.pathname.split('/').pop().split('.')[0];
  });
}

test('tiles use fixed local topics, ignore incoming image paths and keep presentation out of the editor and cache', async t => {
  const f = fixture(t, true);
  f.read = () => bundle(
    item(1, {category:'시세'}),
    item(2, {category:'세제'}),
    item(3, {category:'리콜'}),
    item(4, {title:'완성차 공장 생산량 발표'}),
    item(5, {title:'전기차 충전망 확대', photo:'https://private.example.org/ad.gif', imageUrl:'https://private.example.org/pixel'})
  );
  await f.mount();
  assert.deepEqual(photos(f,5), ['charging','factory','inspection','finance','market']);
  assert.doesNotMatch(f.w.sessionStorage.getItem('snote.car-news.v1.scope-a'), /\.webp|private\.example/);
  f.action('manage').click();
  assert.equal(f.query('img,.snote-car-news-caption,[data-board]'),null);
});

test('reads only after mount, coalesces redraws and displays the latest five unique titles and sources', async t => {
  const f = fixture(t);
  const newest = item(9, {url: 'https://www.news.example.org/story/?z=2&utm_source=x&a=1#g'});
  f.read = () => bundle(item(1), item(2), item(3), item(4), item(5), item(6),
    item(7, {title: '가상-소식 ９!'}), item(8, {url: 'https://news.example.org/story?a=1&z=2&fbclid=ad'}), newest);
  assert.equal(f.w.SnoteCarNews.mount(f.host), true);
  assert.equal(f.calls.length, 0);
  await f.mount();
  assert.equal(f.calls.length, 1);
  assert.equal(f.state(), 'ready');
  assert.deepEqual([...f.host.querySelectorAll('.snote-car-news-title')].map(e => e.textContent), [9, 6, 5, 4, 3].map(n => item(n).title));
  assert.match(f.query('h2').textContent, /오늘의 자동차 뉴스/);
  assert.match(f.query('.snote-car-news-updated').textContent, /2027\.01\.01 02:05 KST/);
  assert.equal(f.query('button:not([data-car-news-action="refresh"],.snote-car-news-arrow),form'), null);
  const row = f.query('details');
  assert.equal(row.open, false);
  f.query('summary').click();
  assert.equal(row.open, true);
  assert.match(row.textContent, /\[법률\].*가상 매체.*2026\.12\.09/);
  assert.match(row.textContent, /시행 예정/);
  assert.equal(f.query('.snote-car-news-summary').textContent, newest.summary);
  const link = f.query('a');
  assert.equal(link.href, 'https://www.news.example.org/story/?z=2&a=1');
  assert.equal(link.rel, 'noopener noreferrer');
  assert.equal(link.target, '_blank');
  assert.equal(link.referrerPolicy, 'no-referrer');
});

test('cache survives a remount, expires in ten minutes, and survives invalid replies and outages', async t => {
  const f = fixture(t);
  await f.mount();
  f.now += 599999;
  f.w.SnoteCarNews.reset();
  await f.mount();
  assert.equal(f.calls.length, 1);
  f.now++;
  f.read = () => bundle(item(2), item(3, {summary: '<img onerror=alert(1)>'}));
  await f.mount();
  assert.equal(f.calls.length, 2);
  assert.equal(f.state(), 'stale');
  assert.match(f.host.textContent, /가상 소식 1/);
  assert.doesNotMatch(f.host.textContent, /가상 소식 2/);
  assert.deepEqual(photos(f,1), ['finance']);
  f.read = () => { throw Error('private error'); };
  f.w.SnoteCarNews.reset();
  await f.mount();
  assert.equal(f.state(), 'stale');
  assert.doesNotMatch(f.host.textContent, /private error/);
  f.read = () => bundle(item(2));
  f.action('retry').click();
  await f.flush();
  assert.equal(f.state(), 'ready');
  assert.match(f.host.textContent, /가상 소식 2/);
});

test('a missing edition never masks new posts in tab storage, and the reader can refresh immediately', async t => {
  const f = fixture(t);
  f.w.sessionStorage.setItem('snote.car-news.v1.scope-a', JSON.stringify({readAt: f.now, data: bundle()}));
  f.read = () => bundle();
  await f.mount();
  assert.equal(f.calls.length, 1);
  assert.equal(f.w.sessionStorage.length, 0);
  assert.ok(f.query('a[href^="https://search.naver.com/"]'));
  assert.equal(f.query('a').hostname,'www.sedaily.com');
  assert.equal(f.action('manage'), null);
  f.read = () => bundle(item(1));
  f.action('refresh').click();
  await f.flush();
  assert.equal(f.calls.length, 2);
  assert.equal(f.state(), 'ready');
  assert.match(f.host.textContent, /가상 소식 1/);
});

test('verified transport news supplements the reading list but never becomes an editable tenant post', async t => {
  const f = fixture(t, true);
  const news = {title:'자동차 안전 소식',publishedAt:stamp,publisher:'국토교통부',
    url:'https://www.molit.go.kr/USR/NEWS/m_71/dtl.jsp?id=95092825'};
  f.read = () => ({...bundle(),headlines:[news,{...news,url:'https://www.molit.go.kr.evil.example/story'},
    {...news,title:'<img onerror=alert(1)>'},{...news,publisher:'가상기관'},{...news,url:news.url+'&next=foreign'}]});
  await f.mount();
  assert.equal(f.state(),'ready');
  assert.equal(f.host.querySelectorAll('[data-news-source="rss"] a').length,5);
  assert.equal(new Set(photos(f,5)).size,5);
  assert.equal(f.host.querySelectorAll('a[href^="https://www.molit.go.kr/"]').length,1);
  assert.doesNotMatch(f.host.textContent,/onerror|가상기관/);
  assert.equal(f.w.sessionStorage.length,0);
  f.action('manage').click();
  assert.equal(f.action('edit'),null);
  assert.equal(f.query('a'),null);
  f.action('add').click();f.fill(item(1));f.action('save').click();await f.flush();
  assert.deepEqual(f.writes,[{updatedAt:null,items:[item(1)]}]);
  assert.doesNotMatch(f.host.textContent,/자동차 안전 소식/);
});

test('editorial links are read-only, stripped of tracking, and never mixed with the company edition', async t => {
  const f = fixture(t, true);
  const column = {title: '전기차 칼럼', url: 'https://auto.example.org/story?utm_source=test', publishedAt: stamp};
  f.read = () => ({...bundle(), columns: [column, {...column, url: 'javascript:alert(1)'}, {...column, title: '<img>'}]});
  await f.mount();
  assert.equal(f.state(), 'ready');
  assert.equal(f.host.querySelectorAll('a').length, 1);
  assert.equal(f.query('a').href, 'https://auto.example.org/story');
  assert.deepEqual(photos(f,1), ['charging']);
  assert.match(f.host.textContent, /전기차 칼럼.*auto.example.org.*2027.01.01/);
  assert.equal(f.w.sessionStorage.length, 0);
  f.action('manage').click();
  assert.equal(f.action('edit'), null);
  f.action('add').click();
  f.fill(item(1));
  f.action('save').click();
  await f.flush();
  assert.deepEqual(f.writes, [{updatedAt: null, items: [item(1)]}]);
  assert.doesNotMatch(f.host.textContent, /전기차 칼럼/);
});

test('a new dashboard can retry a read completed while the old host was detached', async t => {
  const f = fixture(t), held = deferred();
  await f.mount();
  f.read = () => held.promise;
  f.action('refresh').click();
  assert.equal(f.state(), 'loading');
  f.host.remove();
  held.resolve(bundle(item(2)));
  await f.flush();
  f.host = f.host.cloneNode(false);
  f.w.document.body.append(f.host);
  f.read = () => bundle(item(3));
  await f.mount();
  assert.equal(f.state(), 'ready');
  assert.match(f.host.textContent, /가상 소식 3/);
});

test('the initial render and a service outage retain five dated articles, never shared with the company editor', async t => {
  const f = fixture(t, true), hold = deferred();
  f.read = () => hold.promise;
  await f.mount();
  assert.equal(f.state(), 'loading');
  const rows = () => [...f.host.querySelectorAll('[data-news-source="featured"] .snote-car-news-column')];
  assert.equal(rows().length, 5);
  assert.deepEqual(photos(f,5), ['inspection','market','charging','winter','autonomous']);
  const hrefs = rows().map(row => {
    assert.match(row.querySelector('time').dateTime, /^\d{4}-\d\d-\d\d$/);
    const a = row.querySelector('a');
    assert.equal(a.protocol,'https:');
    assert.equal(a.referrerPolicy,'no-referrer');
    assert.ok(a.innerText || a.textContent);
    return a.href;
  });
  assert.equal(new Set(hrefs).size,5);
  hold.resolve(bundle());await f.flush();
  assert.equal(rows().length,5);
  f.action('manage').click();
  assert.equal(rows().length,0);
  assert.equal(f.action('edit'),null);
  f.action('close').click();
  f.read = () => {throw Object.assign(Error('private'),{status:503});};
  f.action('refresh').click();await f.flush();
  assert.equal(f.state(),'error');
  assert.equal(rows().length,5);
  assert.equal(f.action('manage'),null);
  assert.equal(f.writes.length,0);
  assert.equal(f.w.sessionStorage.length,0);
  f.read = () => bundle(item(1));
  f.action('retry').click();await f.flush();
  assert.equal(rows().length,0);
  assert.match(f.host.textContent,/가상 소식 1/);
});

test('distinguish missing configuration, confirmed empty, provider outage and private errors with scoped online recovery', async t => {
  const f = fixture(t, true);
  f.read = () => ({...bundle(), columnsConfigured: false});
  await f.mount();
  assert.equal(f.state(), 'unconfigured');
  assert.match(f.host.textContent, /네이버 뉴스 검색이 설정되지/);
  f.read = () => bundle();
  f.action('refresh').click(); await f.flush();
  assert.equal(f.state(), 'empty');
  assert.match(f.host.textContent, /주요 기사/);
  f.read = () => ({...bundle(), columnsUnavailable: true});
  f.action('refresh').click(); await f.flush();
  assert.equal(f.state(), 'provider-error');
  assert.match(f.host.textContent, /네이버 자동차 칼럼을 불러오지/);
  assert.ok(f.action('manage'));
  const column = {title: '전기차 칼럼', url: 'https://auto.example.org/story', publishedAt: stamp};
  f.read = () => ({...bundle(), columns: [column]});
  f.w.dispatchEvent(new f.w.Event('online')); await f.flush();
  assert.equal(f.state(), 'ready');
  f.read = () => ({...bundle(), columnsUnavailable: true});
  f.action('refresh').click(); await f.flush();
  assert.equal(f.state(), 'provider-stale');
  assert.match(f.host.textContent, /이전 칼럼/);
  assert.equal(f.query('a').href, column.url);
  f.read = () => { throw Object.assign(Error('private'), {status:403}); };
  f.action('refresh').click(); await f.flush();
  assert.equal(f.state(), 'error');
  assert.match(f.host.textContent, /상사 뉴스를 불러오지/);
  assert.equal(f.query('a'), null);
  assert.equal(f.action('manage'), null);
});

test('invalid feeds never produce links or replace the initial empty state with editable data', async t => {
  const f = fixture(t, true);
  for (const patch of [
    {category: '광고'}, {lawStatus: '미확인'}, {publishedAt: '2026-02-29'}, {title: 'x'.repeat(121)},
    {summary: 'x'.repeat(501)}, {source: 'x'.repeat(81)}, {source: 'ab\u202ecd'}, {summary: ' '},
    ...['javascript:alert(1)', 'http://news.example.org', 'https://localhost', 'https://news.internal',
      'https://user:pwd@news.example.org', 'https://127.0.0.1', 'https://[::1]', 'https://news.example.org:444',
      'https://news.example.org/' + 'x'.repeat(2048)].map(url => ({url}))
  ]) {
    f.read = () => bundle(item(1, patch));
    f.w.SnoteCarNews.reset();
    await f.mount();
    assert.equal(f.state(), 'error', JSON.stringify(patch));
    assert.equal(f.query('a'), null);
    assert.equal(f.action('manage'), null);
  }
  assert.equal(f.w.sessionStorage.length, 0);
  f.read = () => bundle();
  f.action('retry').click();
  await f.flush();
  assert.equal(f.state(), 'empty');
  assert.match(f.host.textContent, /주요 기사/);
});

test('an admin can add, correct, and confirm removal, with bounded drafts and the expected version', async t => {
  const f = fixture(t, true);
  f.read = () => bundle();
  await f.mount();
  f.action('manage').click();
  f.action('add').click();
  assert.equal(f.control('publishedAt').value, '2027-01-01');
  assert.equal(f.control('summary').maxLength, 500);
  assert.deepEqual([...f.control('category').options].map(option => option.value), ['법률', '세제', '시세', '업계', '리콜']);
  f.fill(item(1, {url: 'http://news.example.org/article/1'}));
  f.action('save').click();
  assert.match(f.host.textContent, /HTTPS/);
  assert.equal(f.writes.length, 0);
  f.fill(item(1));
  f.action('save').click();
  await f.flush();
  assert.deepEqual(f.writes[0], {updatedAt: null, items: [item(1)]});
  const expected = f.query('.snote-car-news-updated').dateTime;
  f.action('manage').click();
  assert.equal(f.action('remove'), null);
  f.action('edit').click();
  f.control('title').value = '제목 수정';
  f.action('save').click();
  await f.flush();
  assert.equal(f.writes[1].updatedAt, expected);
  assert.equal(f.writes[1].items[0].title, '제목 수정');
  f.action('manage').click();
  f.action('add').click();
  f.fill(item(2, {url: item(1).url + '?gclid=example'}));
  f.action('save').click();
  assert.match(f.host.textContent, /이미 있습니다/);
  assert.equal(f.writes.length, 2);
  f.fill(item(2));
  f.action('save').click();
  await f.flush();
  f.action('manage').click();
  f.action('remove').click();
  assert.equal(f.writes.length, 3);
  f.action('confirm-remove').click();
  await f.flush();
  assert.equal(f.writes[3].items.length, 1);
  assert.equal(f.writes[3].items[0].title, '제목 수정');
});

test('the limit is enforced and a save conflict preserves copyable text and requires a fresh read', async t => {
  const f = fixture(t, true);
  f.read = () => bundle(...[1, 2, 3, 4, 5].map(n => item(n)));
  f.save = () => { throw Object.assign(Error('private error'), {status: 409}); };
  await f.mount();
  f.action('manage').click();
  assert.equal(f.action('add'), null);
  f.action('edit').click();
  f.control('title').value = '새로운 제목';
  f.action('save').click();
  await f.flush();
  assert.match(f.host.textContent, /다른 관리자/);
  assert.doesNotMatch(f.host.textContent, /private error/);
  assert.equal(f.control('title').value, '새로운 제목');
  assert.equal(f.control('title').readOnly, true);
  assert.equal(f.control('title').disabled, false);
  assert.equal(f.action('save').disabled, true);
  f.read = () => bundle(item(7));
  f.action('retry').click();
  await f.flush();
  assert.match(f.host.textContent, /가상 소식 7/);
});

test('late reads and scope changes never hydrate a different account or its storage', async t => {
  const f = fixture(t, true), held = deferred();
  f.read = () => held.promise;
  await f.mount();
  assert.equal(f.state(), 'loading');
  f.scope = {key: 'session-b', cacheKey: 'scope-b', canEdit: false};
  f.read = () => bundle(item(2));
  await f.mount();
  held.resolve(bundle(item(1)));
  await f.flush();
  assert.match(f.host.textContent, /가상 소식 2/);
  assert.doesNotMatch(f.host.textContent, /가상 소식 1/);
  assert.equal(f.action('manage'), null);
  assert.equal(f.w.sessionStorage.length, 1);
  f.scope = null;
  assert.equal(f.w.SnoteCarNews.mount(f.host), false);
  assert.equal(f.host.childElementCount, 0);
});

test('drafts survive same-scope redraws while detached forms and late saves are ignored after reset', async t => {
  const f = fixture(t, true), held = deferred();
  f.save = () => held.promise;
  await f.mount();
  f.action('manage').click();
  f.action('edit').click();
  const form = f.query('form');
  f.fill(item(4));
  const replacement = f.host.cloneNode(false);
  f.host.replaceWith(replacement);
  f.host = replacement;
  await f.mount();
  assert.equal(f.query('form'), form);
  assert.equal(f.control('title').value, item(4).title);
  f.action('save').click();
  form.dispatchEvent(new f.w.Event('submit'));
  assert.equal(f.writes.length, 1);
  f.w.SnoteCarNews.reset();
  f.scope = {key: 'session-b', cacheKey: 'scope-b', canEdit: false};
  f.read = () => bundle(item(2));
  await f.mount();
  form.dispatchEvent(new f.w.Event('submit'));
  assert.equal(f.writes.length, 1);
  held.resolve(bundle(item(4)));
  await f.flush();
  assert.match(f.host.textContent, /가상 소식 2/);
  assert.doesNotMatch(f.host.textContent, /가상 소식 4/);
  assert.equal(f.w.sessionStorage.length, 1);
});

test('a forbidden response clears stale content even with a previously valid cache', async t => {
  const f = fixture(t, true);
  await f.mount();
  f.now += 600000;
  f.read = () => { throw Object.assign(Error('private error'), {status: 403}); };
  await f.mount();
  assert.equal(f.state(), 'error');
  assert.equal(f.w.sessionStorage.length, 0);
  assert.equal(f.query('a,form'), null);
  assert.equal(f.action('manage'), null);
});

test('11am import previews only and requires an explicit admin replacement using the current revision', async t => {
  const f = fixture(t, true);
  await f.mount();
  f.action('manage').click();
  f.action('briefing').click();
  const input = f.query('textarea');
  for (const value of ['{}', JSON.stringify([item(2), item(2)]), JSON.stringify([item(2,{url:'javascript:alert(1)'})])]) {
    input.value = value;
    f.action('review').click();
    assert.equal(f.action('save'),null);
  }
  input.value = JSON.stringify({updatedAt:'ignored',items:[item(2),item(4),item(3)]});
  f.action('review').click();
  assert.equal(input.readOnly,true);
  assert.equal(f.host.querySelectorAll('details').length,3);
  f.action('back').click();
  assert.equal(f.action('save'),null);
  f.action('review').click();
  assert.equal(f.writes.length,0);
  f.action('save').click();await f.flush();
  assert.deepEqual(f.writes,[bundle(item(4),item(3),item(2))]);
  assert.equal(f.state(),'ready');
});
