'use strict';
// S2-07: snoteReadAllRows reads every page of a capped API query. The shipped
// helper is evaluated against a fake query builder that enforces a server row
// cap, the requested range and an exact count. Synthetic rows only.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../snote-app-cloud.js'), 'utf8');
const start = source.indexOf('function snoteRowScopedKey('), end = source.indexOf('let snote315MediaReadPending=null;', start);
assert.ok(start >= 0 && end > start, 'the shipped helper is present');

function server(total, cap, { failAt = -1, shiftAfterFirst = 0 } = {}) {
  let rows = Array.from({ length: total }, (_, index) => ({ id: index + 1 }));
  const calls = [];
  const build = () => {
    const query = { range(from, to) { query.from = from; query.to = to; return query; },
      then(resolve, reject) {
        calls.push([query.from, query.to]);
        if (calls.length - 1 === failAt) return Promise.resolve({ data: null, error: { message: 'offline' }, count: null }).then(resolve, reject);
        const size = Math.min(query.to - query.from + 1, cap);
        const page = rows.slice(query.from, query.from + size);
        if (calls.length === 1 && shiftAfterFirst) rows = [...Array.from({ length: shiftAfterFirst }, (_, i) => ({ id: -1 - i })), ...rows];
        return Promise.resolve({ data: page, error: null, count: rows.length }).then(resolve, reject);
      } };
    return query;
  };
  return { build, calls };
}
function helper() {
  const context = { setTimeout, clearTimeout, AbortController, Promise, Number, Array, Set, Error, JSON };
  vm.createContext(context);
  vm.runInContext(source.slice(source.indexOf('async function snote315BoundedRead('), source.indexOf('\n}\n', source.indexOf('async function snote315BoundedRead(')) + 3) + source.slice(start, end), context);
  return context.snoteReadAllRows;
}

for (const cap of [1000, 500, 2000]) for (const total of [0, 999, 1000, 1001, 1999, 2000, 2001, 4000, 4001]) {
  test(`server cap ${cap}: ${total} rows are all read once`, async () => {
    const { build, calls } = server(total, cap);
    const result = await helper()(build);
    assert.equal(result.error, null);
    assert.equal(result.count, total);
    assert.equal(result.data.length, total, 'no row is cut');
    assert.equal(new Set(result.data.map(row => row.id)).size, total, 'no row is duplicated');
    assert.ok(calls.length <= Math.ceil(total / Math.min(cap, 1000)) + 1, 'no needless extra reads');
  });
}

test('a read error is returned, not a partial list', async () => {
  const { build } = server(2500, 1000, { failAt: 1 });
  const result = await helper()(build);
  assert.equal(result.data, null);
  assert.equal(result.error.message, 'offline');
});

test('rows shifting between pages are reported as incomplete', async () => {
  const { build } = server(2500, 1000, { shiftAfterFirst: 3 });
  const result = await helper()(build);
  assert.equal(result.data, null);
  assert.equal(result.error.code, 'SNOTE_INCOMPLETE_READ');
});

function scripted(pages) {
  let call = 0;
  return () => { const q = { range() { return q; }, then(res, rej) { const page = pages[Math.min(call++, pages.length - 1)]; return Promise.resolve(page).then(res, rej); } }; return q; };
}
const rowsOf = (n, start = 0) => Array.from({ length: n }, (_, i) => ({ id: start + i + 1 }));

for (const [name, pages, options, reason] of [
  ['a page with no data and no error', [{ data: null, error: null, count: 0 }], {}, 'no-data'],
  ['an empty page before the total is reached', [{ data: rowsOf(1000), error: null, count: 1500 }, { data: [], error: null, count: 1500 }], {}, 'early-end'],
  ['a total that changes mid-read', [{ data: rowsOf(1000), error: null, count: 1500 }, { data: rowsOf(500, 1000), error: null, count: 1600 }], {}, 'total-changed'],
  ['the safety limit', [{ data: rowsOf(1000), error: null, count: 5000 }, { data: rowsOf(1000, 1000), error: null, count: 5000 }], { maxRows: 2000 }, 'limit'],
]) {
  test(`${name} is reported as incomplete, never as a short list`, async () => {
    const result = await helper()(scripted(pages), options);
    assert.equal(result.data, null);
    assert.equal(result.error.reason, reason);
  });
}

test('a changed account or company stops the read', async () => {
  let live = true, calls = 0;
  const build = () => { const q = { range() { return q; }, then(res, rej) { calls++; live = false; return Promise.resolve({ data: rowsOf(1000), error: null, count: 3000 }).then(res, rej); } }; return q; };
  const result = await helper()(build, { isCurrent: () => live });
  assert.equal(result.error.reason, 'scope');
  assert.equal(calls, 1, 'no further page is read for the old scope');
});

test('an empty table is a complete empty list', async () => {
  const result = await helper()(scripted([{ data: [], error: null, count: 0 }]));
  assert.equal(result.error, null);
  assert.equal(result.data.length, 0);
  assert.equal(result.count, 0);
});

test('rows with the same id under different owners are both kept', async () => {
  const rows = [{ company_id: 'c', owner_id: 'a', id: 'm1' }, { company_id: 'c', owner_id: 'b', id: 'm1' }, { company_id: 'c', owner_id: 'b', id: 'm1' }];
  const build = () => { const q = { range() { return q; }, then(res, rej) { return Promise.resolve({ data: rows, error: null, count: 2 }).then(res, rej); } }; return q; };
  const result = await helper()(build);
  assert.equal(result.data.length, 2, 'both owners kept, the exact repeat dropped');
  assert.deepEqual([...result.data.map(r => r.owner_id)], ['a', 'b']);
});

test('the company media read uses the helper in a stable order and no fixed cap', () => {
  const media = source.slice(source.indexOf('const countDocuments=true;'), source.indexOf('const all=(r.data||[])', source.indexOf('const countDocuments=true;')));
  assert.match(media, /snoteReadAllRows\(\(\)=>base\.client\.from\('zc_media'\)/);
  assert.match(media, /\{isCurrent:current\}\)/);
  assert.match(media, /\.order\('owner_id',\{ascending:true\}\)\.order\('id',\{ascending:true\}\)/);
  assert.doesNotMatch(media, /\.limit\(/);
});

test('a cut customer list is reported to the user', () => {
  const read = source.slice(source.indexOf('zc72ReadOwner=async function(owner){'), source.indexOf('zc72Write=async function('));
  assert.match(read, /count:'exact'/);
  assert.match(read, /count>data\.length\)window\.snoteNotify/);
});
