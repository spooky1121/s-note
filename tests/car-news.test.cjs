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
  assert.equal(f.query('button,form'), null);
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
  assert.equal(f.query('img'), null);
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
  assert.match(f.host.textContent, /등록된 자동차 뉴스가 없습니다/);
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
