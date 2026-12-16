import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  TYPE, VERSION, DEFAULT_COLUMN_LABELS, createBook, normalizeBook, validateBook,
  listBooks, mergeMonth, calculate, fingerprint, exportCSV
} from '../assets/monthly-workbook-model.js';
import { createMonthlyStore } from '../assets/monthly-workbook-cloud.js';

const clone = value => structuredClone(value);
const invalid = fn => assert.throws(fn, error => error?.code === 'INVALID_DATA');
function v1(month = '2026-11') {
  const book = createBook(month); book.version = 1;
  delete book.revenues; delete book.columnLabels;
  for (const group of ['dealers', 'expenses']) for (const row of book[group]) delete row.memo;
  return book;
}
function fixture(payload = [], revision = 1) {
  const state = { payload: clone(payload), revision, key: 'company-a:user-a:frame-a', reads: 0, writes: 0, commits: 0, writeHook: null };
  const commit = (next, expected) => {
    if (expected !== state.revision) throw Object.assign(new Error('CAS'), { code: 'RPC_CONFLICT' });
    state.payload = clone(next); return ++state.revision;
  };
  const store = createMonthlyStore({
    currentKey: () => state.key,
    async read() { state.reads++; return { payload: clone(state.payload), revision: state.revision }; },
    async write(next, expected) { state.writes++; return state.writeHook ? state.writeHook(next, expected, commit) : commit(next, expected); },
    async onCommitted() { state.commits++; }
  });
  return { state, store };
}
function request(book, baseVersion = null, requestId = 'settlement-v2337') { return { month: book.month, book, baseVersion, requestId }; }

test('v1 reading supplies deterministic v2 metadata without changing raw financial inputs or hidden sections', async () => {
  const old = v1(); old.opening = { mode: 'manual', amount: 0 };
  Object.assign(old.dealers[0], { name: '딜러', buyCount: 0, buyFee: 100, sellFee: -20 });
  old.adjustments[0].amount = -30; old.accounts[0].balance = 50;
  Object.assign(old.finance[0], { limit: 1000, used: 200 }); old.receivables[0].note = '기존 보조 기록';
  old.updatedAt = '2026-11-01T00:00:00.000Z'; old.writeId = 'v1-committed';
  const before = clone(old), upgraded = normalizeBook(old);
  assert.deepEqual(normalizeBook(old), upgraded);
  assert.deepEqual(normalizeBook(upgraded), upgraded);
  assert.equal(await fingerprint(normalizeBook(old)), await fingerprint(upgraded));
  assert.equal(VERSION, 3); assert.equal(upgraded.version, 3); // v2.379: reading upgrades in memory to the current version
  assert.deepEqual(upgraded.revenues, []);
  assert.deepEqual(upgraded.columnLabels, DEFAULT_COLUMN_LABELS);
  assert.equal(upgraded.dealers[0].memo, ''); assert.equal(upgraded.expenses[0].memo, '');
  for (const group of ['opening', 'adjustments', 'accounts', 'finance', 'receivables', 'note', 'updatedAt', 'writeId']) assert.deepEqual(upgraded[group], old[group], group);
  for (const field of ['buyCount', 'sellCount', 'buyFee', 'sellFee', 'yardFee']) assert.equal(upgraded.dealers[0][field], old.dealers[0][field]);
  assert.deepEqual(old, before);
});

test('new templates have independent editable labels and memo cells', () => {
  const first = createBook('2026-11'), second = createBook('2026-12');
  first.columnLabels.dealers.name = '담당 딜러'; first.revenues[0].memo = '첫 달만';
  assert.equal(second.columnLabels.dealers.name, '성명'); assert.equal(DEFAULT_COLUMN_LABELS.dealers.name, '성명');
  assert.equal(second.revenues[0].memo, '');
  const decomposed = createBook('2026-11'); decomposed.columnLabels.expenses.label = '  \u1100\u1161  ';
  assert.equal(normalizeBook(decomposed).columnLabels.expenses.label, '가');
});

test('new labels and memo fields validate without coercion or silently losing unsupported metadata', () => {
  for (const edit of [
    b => { b.columnLabels.dealers.name = ''; }, b => { b.columnLabels.dealers.name = 'x'.repeat(41); },
    b => { b.columnLabels.dealers.name = '행\n이름'; }, b => { b.columnLabels.dealers.name = '행\t이름'; },
    b => { b.columnLabels.dealers.name = '행\u2028이름'; }, b => { b.columnLabels.dealers.name = 1; },
    b => { delete b.columnLabels.dealers.total; }, b => { b.columnLabels.dealers.unknown = '열'; },
    b => { b.columnLabels.unknown = {}; }, b => { delete b.columnLabels; }, b => { delete b.revenues; },
    b => { b.dealers[0].memo = 'x'.repeat(501); }, b => { b.expenses[0].memo = 100; },
    b => { b.revenues[0].memo = null; }, b => { b.revenues[0].description = 'x'.repeat(121); },
    b => { b.revenues[0].amount = '100'; }, b => { b.revenues[1].id = b.revenues[0].id; }
  ]) { const book = createBook('2026-11'); edit(book); assert.equal(validateBook(book).ok, false); invalid(() => normalizeBook(book)); }
  const atLimit = createBook('2026-11'); atLimit.columnLabels.dealers.name = '가'.repeat(40); atLimit.dealers[0].memo = '가'.repeat(500);
  assert.equal(validateBook(atLimit).ok, true);
});

test('dealer receipts and independent revenues are each counted once; memo numbers never change cash', () => {
  const book = createBook('2026-11'); book.opening = { mode: 'manual', amount: 0 };
  Object.assign(book.dealers[0], { buyFee: 100, sellFee: 200, yardFee: 300, buyCount: 0, memo: '9000' });
  Object.assign(book.revenues[0], { description: '추가 수입', amount: 70, memo: '7000' });
  Object.assign(book.expenses[0], { amount: 50, memo: '8000' });
  book.adjustments[0].amount = -10; book.accounts[0].balance = 700;
  const total = calculate(book);
  assert.deepEqual([total.dealerIncome, total.revenueIncome, total.income, total.expense, total.operatingNet, total.cashNet, total.closing], [600, 70, 670, 50, 620, 610, 610]);
  book.dealers[0].memo = '0'; book.revenues[0].memo = '-100000000'; book.expenses[0].memo = '=SUM(999)';
  for (const labels of Object.values(book.columnLabels)) for (const key of Object.keys(labels)) labels[key] = '999';
  assert.deepEqual(calculate(book), total);
  book.revenues[0].amount = -70; assert.equal(calculate(book).revenueIncome, -70);
  book.revenues[0].amount = 0; assert.equal(normalizeBook(book).revenues[0].amount, 0);
  book.revenues[0].amount = null; assert.equal(normalizeBook(book).revenues[0].amount, null);
});

test('v1/v2 month replacement upgrades only selected raw record and rejects cross-version duplicates or future data', () => {
  const old = v1(), other = v1('2026-10'), legacy = { kind: 'in', amount: 5, arbitrary: ['keep', null] };
  const payload = [legacy, old, other], before = clone(payload), next = normalizeBook(old);
  next.columnLabels.dealers.name = '수정 제목'; next.dealers[0].memo = '월 메모';
  const merged = mergeMonth(payload, next);
  assert.equal(merged.length, 3); assert.equal(merged[1].version, 3); assert.strictEqual(merged[0], legacy); assert.strictEqual(merged[2], other);
  assert.deepEqual(payload, before); assert.equal(listBooks(merged).length, 2);
  for (const bad of [[old, next], [{ ...old, version: VERSION + 1 }]]) {
    invalid(() => listBooks(bad)); invalid(() => mergeMonth(bad, next)); invalid(() => calculate(next, bad));
  }
});

test('labels and every memo participate in fingerprints and remain formula-safe CSV text', async () => {
  const book = createBook('2026-11'), before = await fingerprint(book);
  book.columnLabels.dealers.name = '=HEADER()'; assert.notEqual(await fingerprint(book), before);
  const headerHash = await fingerprint(book); book.dealers[0].memo = '=DANGER()'; assert.notEqual(await fingerprint(book), headerHash);
  Object.assign(book.revenues[0], { description: '@DESC', amount: -70, memo: '한글, "메모"\n둘째줄' });
  book.expenses[0].memo = '+FORMULA';
  const csv = exportCSV(book);
  assert(csv.includes("'=HEADER()")); assert(csv.includes("'=DANGER()")); assert(csv.includes("'@DESC,-70,"));
  assert(csv.includes('"한글, ""메모""\n둘째줄"')); assert(csv.includes("'+FORMULA")); assert(!csv.includes("'-70"));
});

test('load does not write or canonicalize raw v1; selected save upgrades using original raw hash', async () => {
  const old = v1(), other = v1('2026-10'), legacy = { kind: 'out', amount: 200, opaque: { keep: true } };
  const f = fixture([old, legacy, other], 7), before = clone(f.state.payload), loaded = await f.store.load();
  assert.deepEqual(loaded.payload, before); assert.equal(loaded.payload[0].version, 1);
  assert.equal(loaded.versions[old.month], await fingerprint(old));
  assert.notEqual(loaded.versions[old.month], await fingerprint(normalizeBook(old)));
  assert.deepEqual([f.state.writes, f.state.commits], [0, 0]);
  const edited = normalizeBook(old); edited.columnLabels.dealers.name = '입금자'; edited.dealers[0].memo = '확인';
  edited.revenues.push({ id: 'extra', description: '별도 수익', amount: 0, memo: '0원' });
  const saved = await f.store.save(request(edited, loaded.versions[old.month]));
  assert.equal(saved.book.version, 3); assert.equal(saved.book.columnLabels.dealers.name, '입금자'); assert.equal(saved.book.dealers[0].memo, '확인');
  assert.deepEqual(f.state.payload.slice(1), before.slice(1)); assert.equal(f.state.payload.length, 3);
  assert.equal(saved.baseVersion, await fingerprint(f.state.payload[0]));
});

test('metadata-only concurrent same-month edits conflict rather than overwrite and preserve the caller book', async () => {
  const old = createBook('2026-11'), f = fixture([old]), baseline = (await f.store.load()).versions[old.month];
  const draft = clone(old); draft.dealers[0].memo = '내 입력';
  f.state.payload[0].columnLabels.dealers.name = '다른 경리의 제목'; f.state.revision++;
  const before = clone(draft);
  await assert.rejects(f.store.save(request(draft, baseline)), error => error.code === 'CONFLICT' && error.remoteBook.columnLabels.dealers.name === '다른 경리의 제목');
  assert.deepEqual(draft, before); assert.equal(f.state.writes, 0);
});

test('lost ACK verifies headers and memo; reusing same requestId for different metadata never reports saved', async () => {
  const f = fixture(), draft = createBook('2026-11'); draft.expenses[0].memo = '메모 A'; draft.columnLabels.expenses.label = '내용 A';
  f.state.writeHook = (next, expected, commit) => { commit(next, expected); throw new Error('synthetic lost ACK'); };
  const saved = await f.store.save(request(draft)); assert.equal(saved.state, 'saved'); assert.equal(f.state.writes, 1);
  assert.deepEqual((await f.store.save(request(draft))).book, saved.book); assert.equal(f.state.writes, 1);
  for (const edit of [book => { book.expenses[0].memo = '메모 B'; }, book => { book.columnLabels.expenses.label = '내용 B'; }]) {
    const changed = clone(draft); edit(changed);
    await assert.rejects(f.store.save(request(changed, saved.baseVersion)), error => error.code === 'CONFLICT');
  }
  assert.equal(f.state.writes, 1);
});

test('a committed v1 pending request can recover after upgrade without generating an extra write', async () => {
  const old = v1(); old.dealers[0].buyFee = 0; old.writeId = 'old-pending-request'; old.updatedAt = '2026-11-01T00:00:00.000Z';
  const f = fixture([old]), before = clone(f.state.payload);
  const recovered = await f.store.save(request(old, null, old.writeId));
  assert.equal(recovered.state, 'saved'); assert.equal(recovered.book.version, 1);
  assert.equal(recovered.baseVersion, await fingerprint(old));
  assert.deepEqual([f.state.writes, f.state.commits], [0, 1]); assert.deepEqual(f.state.payload, before);
});

test('in-flight immutable metadata snapshots and another-month CAS merges retain both months', async () => {
  const old = v1(), other = v1('2026-10'), f = fixture([old, other]), baseline = await fingerprint(old);
  const draft = normalizeBook(old); draft.columnLabels.revenues.description = '수익 내용'; draft.dealers[0].memo = '요청 당시';
  f.state.writeHook = (next, expected, commit) => {
    if (f.state.writes === 1) {
      draft.dealers[0].memo = '저장 중 새 입력';
      f.state.payload[1] = normalizeBook(other); f.state.payload[1].expenses[0].memo = '다른 월 최신 메모';
      f.state.revision++; throw Object.assign(new Error('CAS'), { code: 'RPC_CONFLICT' });
    }
    return commit(next, expected);
  };
  const result = await f.store.save(request(draft, baseline));
  assert.equal(result.book.dealers[0].memo, '요청 당시'); assert.equal(draft.dealers[0].memo, '저장 중 새 입력');
  assert.equal(f.state.payload[1].expenses[0].memo, '다른 월 최신 메모'); assert.equal(f.state.writes, 2);
});

test('actual pinned deployed v1 modules reject v2 before version-filter append, including a stale open tab', async () => {
  // Exact deployed source from 07ce814; fixtures avoid requiring Git history or child processes.
  const oldSource = path => readFile(new URL('./fixtures/monthly-workbook-v1/' + path, import.meta.url), 'utf8');
  const sourceUrl = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
  const oldModelUrl = sourceUrl(await oldSource('model.js'));
  const oldModel = await import(oldModelUrl);
  const oldCloud = await import(sourceUrl((await oldSource('cloud.js')).replace('await import(modelSource)', 'await import(' + JSON.stringify(oldModelUrl) + ')')));
  const fresh = createBook('2026-11');
  invalid(() => oldModel.listBooks([fresh])); invalid(() => oldModel.mergeMonth([fresh], oldModel.createBook(fresh.month)));
  const state = { payload: [oldModel.createBook(fresh.month)], revision: 1, writes: 0 };
  const oldStore = oldCloud.createMonthlyStore({ currentKey: () => 'same-company:old-frame',
    async read() { return { payload: clone(state.payload), revision: state.revision }; },
    async write() { state.writes++; throw new Error('must not write'); }, async onCommitted() { assert.fail('must not commit'); }
  });
  const loaded = await oldStore.load(); state.payload = [clone(fresh)]; state.revision++;
  await assert.rejects(oldStore.load(), error => error.code === 'INVALID_DATA');
  await assert.rejects(oldStore.save(request(oldModel.createBook(fresh.month), loaded.versions[fresh.month])), error => error.code === 'INVALID_DATA');
  await assert.rejects(oldStore.save(request(oldModel.createBook('2026-12'))), error => error.code === 'INVALID_DATA');
  assert.equal(state.writes, 0); assert.deepEqual(state.payload, [fresh]);
});
