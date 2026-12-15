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

test('rows inserted between pages never duplicate an id', async () => {
  const { build } = server(2500, 1000, { shiftAfterFirst: 3 });
  const result = await helper()(build);
  assert.equal(new Set(result.data.map(row => row.id)).size, result.data.length);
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
  assert.match(media, /\.order\('owner_id',\{ascending:true\}\)\.order\('id',\{ascending:true\}\)/);
  assert.doesNotMatch(media, /\.limit\(/);
});

test('a cut customer list is reported to the user', () => {
  const read = source.slice(source.indexOf('zc72ReadOwner=async function(owner){'), source.indexOf('zc72Write=async function('));
  assert.match(read, /count:'exact'/);
  assert.match(read, /count>data\.length\)window\.snoteNotify/);
});
