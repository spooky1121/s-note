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
  f.state = () => f.host.dataset.carNewsState;
  return f;
}

function photos(f, count) {
  const images = [...f.host.querySelectorAll('img')];
  assert.equal(images.length, count);
  assert.equal(f.query('.snote-car-news-caption,[data-car-news-action="manage"]'),null);
  assert.doesNotMatch(f.host.textContent,/AI 생성|네이버 뉴스|뉴스 관리/);
  return images.map(img => {
    const url = new URL(img.src);
    assert.equal(url.origin, f.w.location.origin);
    assert.equal(url.pathname, '/api/news-photo');
    assert.match(url.search,/^\?(featured=(inspection|market|charging|winter|autonomous)|molit=\d{8}|naver=\d{3}\.\d{10})$/);
    assert.equal(img.alt, '');
    assert.equal(img.getAttribute('loading'), 'lazy');
    assert.equal(img.getAttribute('referrerpolicy'), 'no-referrer');
    assert.equal(img.hasAttribute('srcset') || img.hasAttribute('onerror'), false);
    return url.search.slice(1).split('=')[1];
  });
}

test('unverified publisher photos are omitted, tiles ignore incoming image paths and keep presentation out of the editor and cache', async t => {
  const f = fixture(t, true);
  f.read = () => bundle(
    item(1, {category:'시세'}),
    item(2, {category:'세제'}),
    item(3, {category:'리콜'}),
    item(4, {title:'완성차 공장 생산량 발표'}),
    item(5, {title:'전기차 충전망 확대', photo:'https://private.example.org/ad.gif', imageUrl:'https://private.example.org/pixel'})
  );
  await f.mount();
  assert.deepEqual(photos(f,0), []);
  assert.doesNotMatch(f.w.sessionStorage.getItem('snote.car-news.v1.scope-a'), /\.webp|private\.example/);
  const refresh=f.action('refresh');
  assert.equal(refresh.getAttribute('aria-label'),'새로고침');
  assert.equal(refresh.title,'새로고침');
  assert.equal(refresh.textContent,'');
  assert.ok(refresh.querySelector('svg[aria-hidden="true"]'));
  assert.equal(f.query('form'),null);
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
  assert.deepEqual(photos(f,0), []);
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
  assert.equal(f.query('.snote-car-news-column a').hostname,'www.sedaily.com');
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
  assert.equal(f.action('manage'), null);
  assert.equal(f.writes.length,0);
});

test('editorial links are read-only, stripped of tracking, and never mixed with the company edition', async t => {
  const f = fixture(t, true);
  const column = {title: '전기차 칼럼', url: 'https://auto.example.org/story?utm_source=test', publishedAt: stamp};
  f.read = () => ({...bundle(), columns: [column, {...column, url: 'javascript:alert(1)'}, {...column, title: '<img>'}]});
  await f.mount();
  assert.equal(f.state(), 'ready');
  assert.equal(f.host.querySelectorAll('a').length, 1);
  assert.equal(f.query('a').href, 'https://auto.example.org/story');
  assert.deepEqual(photos(f,0), []);
  assert.match(f.host.textContent, /전기차 칼럼.*auto.example.org.*2027.01.01/);
  assert.equal(f.w.sessionStorage.length, 0);
  assert.equal(f.action('manage'), null);
  assert.equal(f.writes.length,0);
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
  assert.equal(f.action('manage'),null);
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
  assert.doesNotMatch(f.host.textContent, /네이버 뉴스 검색이 설정되지/);
  f.read = () => bundle();
  f.action('refresh').click(); await f.flush();
  assert.equal(f.state(), 'empty');
  assert.ok(f.query('[data-news-source=featured]'));
  f.read = () => ({...bundle(), columnsUnavailable: true});
  f.action('refresh').click(); await f.flush();
  assert.equal(f.state(), 'provider-error');
  assert.doesNotMatch(f.host.textContent, /네이버 자동차 칼럼을 불러오지/);
  assert.equal(f.action('manage'),null);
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
  assert.ok(f.query('[data-news-source=featured]'));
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

test('only article IDs select publisher previews and a failed preview becomes a text-only link',async t=>{
  const f=fixture(t,true);
  const story={publishedAt:stamp,title:'칼럼',url:'https://paper.example.org/page',navId:'001.0012345678'};
  f.read=()=>({...bundle(),columns:[story,{...story,navId:'001.0012345678&other=123',url:story.url+'2'}]});
  await f.mount();
  const [first,second]=f.host.querySelectorAll('.snote-car-news-column a');
  const img=first.querySelector('img');
  assert.equal(img.getAttribute('src'),'/api/news-photo?naver=001.0012345678');
  assert.equal(second.querySelector('img'),null);
  assert.ok(second.hasAttribute('data-text-only'));
  img.dispatchEvent(new f.w.Event('error'));
  assert.equal(f.host.querySelector('img'),null);
  assert.ok(first.hasAttribute('data-text-only'));
  assert.equal(first.href,story.url);
  assert.equal(f.action('manage'),null);
  assert.equal(f.writes.length,0);
});

test('the visible dashboard rereads at Korean midnight and cancels the next timer on logout', async t => {
  const f=fixture(t), timers=new Map();
  const run=f.w.setTimeout.bind(f.w), cancel=f.w.clearTimeout.bind(f.w);
  f.w.setTimeout=(fn,ms)=>{
    if(!ms)return run(fn,ms);
    timers.set(ms,fn);
    return ms;
  };
  f.w.clearTimeout=id=>{ if(!timers.delete(id))cancel(id); };
  f.now=Date.parse('2027-01-01T14:59:59Z');
  await f.mount();
  assert.deepEqual([...timers.keys()],[1000]);
  f.now+=1000;
  f.read=()=>bundle(item(2));
  timers.get(1000)();
  await f.flush();
  assert.equal(f.calls.length,2);
  assert.match(f.host.textContent,/가상 소식 2/);
  assert.deepEqual([...timers.keys()],[86400000]);
  const late=timers.get(86400000);
  f.w.SnoteCarNews.reset();
  late();
  assert.equal(timers.size,0);
  assert.equal(f.calls.length,2);
});

test('a tab waking after midnight ignores a ten-second old session cache and rotates dated links',async t=>{
  const f=fixture(t);
  f.now=Date.parse('2027-01-01T14:59:55Z');
  await f.mount();
  f.w.SnoteCarNews.reset();
  f.read=()=>bundle();
  f.now+=10000;
  await f.mount();
  assert.equal(f.calls.length,2);
  const links=()=>[...f.host.querySelectorAll('a[href]')].map(a=>a.href);
  const old=links();
  f.now+=86400000;
  await f.mount();
  assert.equal(f.calls.length,3);
  assert.notDeepEqual(links(),old);
  assert.deepEqual(links().sort(),old.sort());
});

test('a request spanning midnight cannot overwrite the new edition or trigger duplicate reads',async t=>{
  const f=fixture(t), first=deferred();
  f.now=Date.parse('2027-01-01T14:59:59Z');
  f.read=()=>first.promise;
  await f.mount();
  f.now+=2000;
  f.read=()=>bundle(item(2));
  await f.mount();
  first.resolve(bundle(item(1)));
  await f.flush();
  await f.flush();
  assert.equal(f.calls.length,2);
  assert.match(f.host.textContent,/가상 소식 2/);
  assert.doesNotMatch(f.host.textContent,/가상 소식 1/);
});
