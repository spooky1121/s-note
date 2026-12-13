import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createBook, calculate, exportCSV } from '../assets/monthly-workbook-model.js';
import { mergeDealerActivity } from '../assets/monthly-workbook-dealers.js';
import { createDealerAutomation, planDealerUpdate } from '../assets/monthly-workbook-automation.js';
import { createDraftStore, LEASE_MS } from '../assets/monthly-workbook-drafts.js';
import { renderPrint } from '../assets/monthly-workbook-print.js';

// v2.361 synthetic regressions. Every name, ID and amount below is invented.
const COMPANY = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const FIRST = '11111111-1111-4111-8111-111111111111';
const SECOND = '22222222-2222-4222-8222-222222222222';
const MONTH = '2026-12';
const clone = value => structuredClone(value);
const member = (memberId = FIRST, extra = {}) => ({ memberId, name: '가상 딜러', buyCount: 2, sellCount: 5, missingPurchaseDates: 0, missingSoldDates: 0, ...extra });
const unit = (buyRate = 100, sellRate = 200, yardRate = 300) => ({ buyRate, sellRate, yardRate });
const linkedId = id => 'dealer-member:' + id;

function fixture(t, { book = createBook(MONTH), month = MONTH, currentMonth = MONTH } = {}) {
  let nextId = 0;
  const state = { scope: { key: 'synthetic:frame', mode: 'cloud', companyId: COMPANY, userId: USER, canEdit: true }, month, currentMonth, book, requests: [], commits: [], notices: [] };
  const automation = createDealerAutomation({
    scope: () => state.scope, month: () => state.month, currentMonth: () => state.currentMonth, entry: () => ({ book: state.book }),
    id: prefix => prefix + '-' + ++nextId, post: message => state.requests.push(clone(message)), notice: value => state.notices.push(value),
    controls() {}, canApply: () => true, commit: value => { state.book = clone(value); state.commits.push(clone(value)); }, books: () => []
  });
  t.after(() => automation.reset());
  automation.request();
  const last = type => state.requests.findLast(value => value.type === type);
  return {
    state, automation,
    activity(dealers = [member()]) {
      const request = last('SNOTE_MONTHLY_WORKBOOK_DEALERS_REQUEST');
      return automation.receive({ type: 'SNOTE_MONTHLY_WORKBOOK_DEALERS', contextKey: request.contextKey, requestId: request.requestId, dealerActivity: { companyId: COMPANY, month: request.month, key: 'k', ready: true, dealers } });
    },
    rates(rates = { [FIRST]: unit() }, version = 1) {
      const request = last('SNOTE_MONTHLY_RATE_LOAD');
      return automation.receive({ type: 'SNOTE_MONTHLY_RATE_RESULT', contextKey: request.contextKey, requestId: request.requestId, month: request.month, state: 'loaded', snapshot: { companyId: COMPANY, userId: USER, month: request.month, version, rates } });
    },
    row: id => state.book.dealers.find(value => value.id === linkedId(id)),
    manual: name => state.book.dealers.filter(value => value.name === name && !value.id.startsWith('dealer-member:'))
  };
}
const income = book => calculate(book, []).dealerIncome;

test('a v2.360 duplicate (typed row + automatic row with the same name) is not re-applied and needs confirmation to clear', t => {
  const book = createBook(MONTH);
  Object.assign(book.dealers[0], { name: '가상 딜러', buyFee: 5000, memo: '수기 입금' });
  Object.assign(book.dealers[1], { id: linkedId(FIRST), name: '가상 딜러', buyCount: 2, sellCount: 5, buyFee: 200, sellFee: 1000, yardFee: 1500 });
  const f = fixture(t, { book });
  f.rates(); f.activity();
  for (let index = 0; index < 3; index++) f.automation.apply();
  assert.equal(f.state.commits.length, 0, 'repeated application never re-adds the automatic amount');
  assert.equal(income(f.state.book), 7700, 'the existing double count is still visible, so it must be marked unresolved');
  assert.match(f.automation.unresolved().join(' '), /동명이인 정리 필요\(가상 딜러\)/);
  assert.match(f.state.notices.at(-1), /직접 입력 행을 삭제/);
  const pending = f.automation.pendingConfirmation();
  assert.deepEqual([pending.past, pending.manual, pending.clear, pending.counts, pending.count], [false, 0, 3, 0, 3]);
  assert.deepEqual(pending.details.map(item => [item.field, item.from, item.to]), [['buyFee', 200, null], ['sellFee', 1000, null], ['yardFee', 1500, null]]);
  assert.equal(f.automation.linked(f.row(FIRST)), false, 'the automatic row can be deleted while unresolved');
  assert.equal(f.automation.confirm(), true);
  assert.deepEqual([f.row(FIRST).buyFee, f.row(FIRST).sellFee, f.row(FIRST).yardFee], [null, null, null]);
  assert.equal(f.manual('가상 딜러')[0].buyFee, 5000, 'the typed deposit is never changed');
  assert.equal(income(f.state.book), 5000);
  f.automation.apply(); f.automation.apply();
  assert.equal(f.state.commits.length, 1, 'later applications stay stopped while the typed same-name row remains');
  assert.equal(f.automation.pendingConfirmation(), null);
});

test('the ambiguity persists across re-application; v2.360 lost it after the first pass', t => {
  const book = createBook(MONTH);
  Object.assign(book.dealers[0], { name: '같은 이름', buyFee: 111 });
  Object.assign(book.dealers[1], { name: '같은 이름', buyFee: 222 });
  const f = fixture(t, { book });
  f.rates(); f.activity([member(FIRST, { name: '같은 이름' })]);
  assert.equal(f.state.commits.length, 1, 'only an empty linked row is created');
  assert.deepEqual([f.row(FIRST).buyCount, f.row(FIRST).sellCount], [null, null], 'v2.361 review: counts are not duplicated beside typed same-name rows');
  assert.deepEqual([f.row(FIRST).buyFee, f.row(FIRST).sellFee, f.row(FIRST).yardFee], [null, null, null]);
  for (let index = 0; index < 3; index++) {
    f.automation.apply();
    assert.deepEqual([f.row(FIRST).buyFee, f.row(FIRST).sellFee, f.row(FIRST).yardFee], [null, null, null], 'pass ' + index);
  }
  assert.equal(f.state.commits.length, 1);
  assert.equal(income(f.state.book), 333);
  const merged = mergeDealerActivity(f.state.book, { companyId: COMPANY, month: MONTH, key: 'k', ready: true, dealers: [member(FIRST, { name: '같은 이름' })] }, { companyId: COMPANY });
  assert.deepEqual(merged.ambiguousNames, ['같은 이름']); assert.deepEqual(merged.ambiguousMembers, [FIRST]);
});

test('deleting or renaming the typed same-name row resolves the conflict and only then resumes automatic fees', t => {
  const book = createBook(MONTH);
  Object.assign(book.dealers[0], { name: '가상 딜러', buyFee: 5000 });
  Object.assign(book.dealers[1], { id: linkedId(FIRST), name: '가상 딜러', buyCount: 2, sellCount: 5 });
  const f = fixture(t, { book });
  f.rates(); f.activity();
  assert.equal(f.row(FIRST).buyFee, null);
  f.state.book.dealers[0].name = '가상 딜러(이전 거래)';
  f.automation.apply();
  assert.deepEqual([f.row(FIRST).buyFee, f.row(FIRST).sellFee, f.row(FIRST).yardFee], [200, 1000, 1500]);
  assert.deepEqual(f.automation.unresolved(), []);
});

test('same-name members without a typed row are not ambiguous and receive their own fees', t => {
  const f = fixture(t);
  f.rates({ [FIRST]: unit(), [SECOND]: unit(1, 1, 1) });
  f.activity([member(FIRST, { name: '동명' }), member(SECOND, { name: '동명', buyCount: 1, sellCount: 1 })]);
  assert.equal(f.row(FIRST).buyFee, 200); assert.equal(f.row(SECOND).buyFee, 1);
  assert.deepEqual(f.automation.unresolved(), []);
});

test('opening, applying, exporting and printing a past month never commits; recalculation needs explicit confirmation', t => {
  const f = fixture(t, { month: '2026-10', book: createBook('2026-10'), currentMonth: '2026-12' });
  f.rates(); f.activity();
  for (let index = 0; index < 4; index++) f.automation.apply();
  assert.equal(f.state.commits.length, 0);
  assert.equal(f.automation.pendingConfirmation().past, true);
  assert.match(f.state.notices.at(-1), /지난 달 자료는 열람·인쇄·내보내기로 바뀌지 않습니다/);
  const label = f.automation.unresolved();
  assert.match(label.join(' '), /자동 집계 미반영/);
  assert.match(renderPrint(f.state.book, [], { unresolved: '미확정 · ' + label.join(' · ') }), /data-print-unresolved>미확정 · 자동 집계 미반영/);
  assert.equal(f.automation.confirm(), true);
  assert.equal(f.state.commits.length, 1);
  assert.equal(f.row(FIRST).buyFee, 200);
  assert.equal(f.automation.pendingConfirmation(), null);
});

test('a typed amount in the open month is not silently replaced, while an automatic amount follows a new count', t => {
  const book = createBook(MONTH);
  Object.assign(book.dealers[0], { id: linkedId(FIRST), name: '가상 딜러', buyCount: 2, sellCount: 5, buyFee: 200, sellFee: 999, yardFee: 1500 });
  const f = fixture(t, { book });
  f.rates(); f.activity([member(FIRST, { buyCount: 3 })]);
  assert.equal(f.state.commits.length, 0, 'the typed sell fee 999 blocks a silent update');
  assert.equal(f.automation.pendingConfirmation().manual, 1);
  assert.equal(f.row(FIRST).sellFee, 999);
  assert.equal(f.automation.confirm(), true);
  assert.deepEqual([f.row(FIRST).buyCount, f.row(FIRST).buyFee, f.row(FIRST).sellFee], [3, 300, 1000]);
  const g = fixture(t, { book: clone(f.state.book) });
  g.rates(); g.activity([member(FIRST, { buyCount: 4 })]);
  assert.equal(g.state.commits.length, 1, 'a derived amount and a count update stay automatic');
  assert.equal(g.row(FIRST).buyFee, 400);
});

test('a missing vehicle date keeps the existing value and source, but marks totals and outputs unresolved', t => {
  const book = createBook(MONTH);
  Object.assign(book.dealers[0], { id: linkedId(FIRST), name: '가상 딜러', buyCount: 7, sellCount: 5, buyFee: 700, sellFee: 1000, yardFee: 1500 });
  const f = fixture(t, { book });
  f.rates(); f.activity([member(FIRST, { buyCount: null, missingPurchaseDates: 2 })]);
  assert.equal(f.row(FIRST).buyCount, 7, 'the earlier count is not erased');
  assert.equal(f.row(FIRST).buyFee, 700, 'no fee is derived from an unknown count');
  assert.match(f.automation.unresolved().join(' '), /날짜 미확정 차량 2건/);
  assert.match(f.state.notices.at(-1), /기존 값은 지우지 않고 유지했습니다/);
  assert.equal(f.automation.locked(f.row(FIRST), 'buyFee'), false);
  const csv = exportCSV(f.state.book, []);
  assert.ok(csv.startsWith('﻿'), 'model CSV unchanged; the UI prepends the 미확정 row');
});

test('planDealerUpdate is pure and leaves the input book unchanged', () => {
  const book = createBook(MONTH), before = clone(book);
  const plan = planDealerUpdate({ book, activity: { companyId: COMPANY, month: MONTH, key: 'k', ready: true, dealers: [member()] }, rates: { rates: { [FIRST]: unit() } }, companyId: COMPANY, past: true });
  assert.equal(plan.needsConfirm, true); assert.deepEqual(book, before);
});

class MemoryStorage {
  constructor(values = new Map()) { this.values = values; }
  get length() { return this.values.size; }
  key(index) { return [...this.values.keys()][index] ?? null; }
  getItem(key) { return this.values.has(key) ? this.values.get(key) : null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
}
const scope = { mode: 'cloud', companyId: COMPANY, userId: USER };
const draft = (memo, extra = {}) => { const book = createBook(MONTH); book.note = memo; return { version: 1, month: MONTH, baseVersion: null, book, seq: 1, rawInputs: [], pending: null, savedAt: '2026-12-01T00:00:00.000Z', ...extra }; };
function stores() {
  let clock = 1000000, serial = 0;
  const local = new MemoryStorage();
  const open = (session = new MemoryStorage()) => ({ session, store: createDraftStore({ local, session, now: () => clock, randomId: () => 'tab-synthetic-' + ++serial }) });
  return { local, open, advance: ms => { clock += ms; } };
}

test('two tabs of the same company, account and month keep separate drafts and never delete each other', () => {
  const s = stores(), A = s.open(), B = s.open();
  A.store.write(scope, MONTH, draft('A'));
  B.store.write(scope, MONTH, draft('B'));
  assert.notEqual(A.store.tabId(), B.store.tabId());
  assert.equal(A.store.read(scope, MONTH).record.book.note, 'A');
  assert.equal(B.store.read(scope, MONTH).record.book.note, 'B');
  A.store.remove(scope, MONTH);
  assert.equal(B.store.read(scope, MONTH).record.book.note, 'B', 'A’s saved acknowledgement cannot remove B’s draft');
  assert.equal(A.store.read(scope, MONTH), null, 'B is alive, so its draft is not offered to A');
});

test('a reload of the same tab recovers its draft; a duplicated live tab gets a new ID', () => {
  const s = stores(), A = s.open();
  A.store.write(scope, MONTH, draft('before reload'));
  A.store.suspend();
  const reloaded = s.open(A.session);
  assert.equal(reloaded.store.tabId(), A.store.tabId());
  assert.equal(reloaded.store.read(scope, MONTH).source.kind, 'own');
  const copied = new MemoryStorage(new Map(reloaded.session.values));
  const duplicate = s.open(copied);
  assert.notEqual(duplicate.store.tabId(), reloaded.store.tabId(), 'a copied sessionStorage cannot share a live tab’s drafts');
  assert.equal(duplicate.store.read(scope, MONTH), null);
});

test('an abandoned tab draft is offered after its lease expires and is released only if unchanged', () => {
  const s = stores(), A = s.open(), B = s.open();
  A.store.write(scope, MONTH, draft('abandoned'));
  B.store.tabId();
  assert.equal(B.store.read(scope, MONTH), null);
  s.advance(LEASE_MS + 1);
  const found = B.store.read(scope, MONTH);
  assert.equal(found.source.kind, 'orphan'); assert.equal(found.record.book.note, 'abandoned');
  s.local.setItem(found.source.key, JSON.stringify(draft('changed meanwhile')));
  assert.equal(B.store.release(found.source), false);
  assert.equal(JSON.parse(s.local.getItem(found.source.key)).book.note, 'changed meanwhile');
  const again = B.store.read(scope, MONTH);
  assert.equal(B.store.release(again.source), true);
  assert.equal(s.local.getItem(again.source.key), null);
});

test('the previous shared v1 draft format is recovered and released only after adoption', () => {
  const s = stores(), A = s.open();
  s.local.setItem(A.store.legacyKey(scope, MONTH), JSON.stringify(draft('v1 draft')));
  const found = A.store.read(scope, MONTH);
  assert.equal(found.source.kind, 'legacy'); assert.equal(found.record.book.note, 'v1 draft');
  A.store.write(scope, MONTH, found.record);
  assert.equal(A.store.release(found.source), true);
  assert.equal(A.store.read(scope, MONTH).source.kind, 'own');
  assert.equal(A.store.release(A.store.read(scope, MONTH).source), false, 'own drafts are never removed by release');
});

test('invalid or other-month drafts are ignored', () => {
  const s = stores(), A = s.open();
  s.local.setItem(A.store.legacyKey(scope, MONTH), '{bad json');
  assert.equal(A.store.read(scope, MONTH), null);
  s.local.setItem(A.store.legacyKey(scope, MONTH), JSON.stringify(draft('x', { month: '2026-11' })));
  assert.equal(A.store.read(scope, MONTH), null);
  const strict = createDraftStore({ local: new MemoryStorage(), session: new MemoryStorage(), randomId: () => 'tab-strict-0001', validate: () => false });
  strict.write(scope, MONTH, draft('rejected'));
  assert.equal(strict.read(scope, MONTH), null);
});

// ---- Review counter-examples (Codex, 2026-12-14) ----

test('review ②: a confirmation approves only the plan that was shown, with before/after amounts', t => {
  const f = fixture(t, { month: '2026-10', book: createBook('2026-10'), currentMonth: '2026-12' });
  f.rates(); f.activity();
  const shown = f.automation.pendingConfirmation();
  assert.deepEqual(shown.details.find(item => item.field === 'buyFee'), { name: '가상 딜러', field: 'buyFee', from: null, to: 200, kind: 'auto' });
  f.rates({ [FIRST]: unit(1, 1, 1) }, 2);
  assert.equal(f.automation.confirm(shown.token), false, 'the rate changed while the dialog was open');
  assert.equal(f.state.commits.length, 0);
  assert.match(f.state.notices.at(-1), /확인하는 동안/);
  const again = f.automation.pendingConfirmation();
  assert.notEqual(again.token, shown.token);
  assert.equal(again.details.find(item => item.field === 'buyFee').to, 2);
  f.state.book.note = '확인 중 입력';
  assert.equal(f.automation.confirm(again.token), false, 'a book edit also invalidates the shown plan');
  const latest = f.automation.pendingConfirmation();
  assert.equal(f.automation.confirm(latest.token), true);
  assert.equal(f.row(FIRST).buyFee, 2); assert.equal(f.state.book.note, '확인 중 입력');
  const g = fixture(t, { month: '2026-10', book: createBook('2026-10'), currentMonth: '2026-12' });
  g.rates(); g.activity([member(FIRST, { buyCount: 3 })]);
  const stale = g.automation.pendingConfirmation();
  g.activity([member(FIRST, { buyCount: 4 })]);
  assert.equal(g.automation.confirm(stale.token), false, 'a vehicle count change also needs a new confirmation');
});

test('review ②: loading rates, failed rates and an application error are unresolved in outputs', t => {
  const f = fixture(t);
  f.activity();
  assert.ok(f.automation.unresolved().includes('단가 확인 중'));
  const request = f.state.requests.findLast(value => value.type === 'SNOTE_MONTHLY_RATE_LOAD');
  f.automation.receive({ type: 'SNOTE_MONTHLY_RATE_RESULT', contextKey: request.contextKey, requestId: request.requestId, month: request.month, state: 'error', message: '가상 단가 오류' });
  assert.ok(f.automation.unresolved().includes('단가 확인 실패'));
  const g = fixture(t);
  g.rates({ [FIRST]: unit(999999999999, 1, 1) }); g.activity();
  assert.equal(g.state.commits.length, 0);
  assert.ok(g.automation.unresolved().includes('자동 집계 오류'));
});

test('review ③: a typed count and a new automatic count for the same name are not added together', t => {
  const book = createBook(MONTH);
  Object.assign(book.dealers[0], { name: '동명', buyCount: 1, sellCount: 1 });
  const f = fixture(t, { book });
  f.rates({}); f.activity([member(FIRST, { name: '동명', buyCount: 1, sellCount: 1 }), member(SECOND, { name: '동명', buyCount: 1, sellCount: 1 })]);
  for (let index = 0; index < 3; index++) f.automation.apply();
  const total = calculate(f.state.book, []);
  assert.deepEqual([total.buyCount, total.sellCount], [1, 1]);
  assert.deepEqual([f.row(FIRST).buyCount, f.row(SECOND).buyCount], [null, null]);
  assert.match(f.automation.unresolved().join(' '), /동명이인 정리 필요/);
});

test('review ③: an existing duplicated count keeps its warning and changes only with explicit confirmation', t => {
  const book = createBook(MONTH);
  Object.assign(book.dealers[0], { name: '가상 딜러', buyCount: 1 });
  Object.assign(book.dealers[1], { id: linkedId(FIRST), name: '가상 딜러', buyCount: 1, sellCount: 5 });
  const f = fixture(t, { book });
  f.rates({}); f.activity([member(FIRST, { buyCount: 2 })]);
  f.automation.apply();
  assert.equal(f.state.commits.length, 0);
  assert.equal(calculate(f.state.book, []).buyCount, 2);
  const pending = f.automation.pendingConfirmation();
  assert.equal(pending.counts, 1);
  assert.deepEqual(pending.details.map(item => [item.field, item.from, item.to]), [['buyCount', 1, 2]]);
  assert.match(f.state.notices.at(-1), /합산될 수 있어 반영하지 않았습니다/);
  assert.equal(f.automation.confirm(pending.token), true);
  assert.equal(f.row(FIRST).buyCount, 2);
  assert.match(f.automation.unresolved().join(' '), /동명이인 정리 필요/, 'the duplicate warning stays until the typed row is resolved');
});

test('review ①: an orphan is not released after its writer becomes active again', () => {
  const s = stores(), A = s.open(), B = s.open();
  A.store.write(scope, MONTH, draft('A again'));
  B.store.tabId(); s.advance(LEASE_MS + 1);
  const found = B.store.read(scope, MONTH);
  assert.equal(found.source.kind, 'orphan');
  A.store.renew();
  assert.equal(B.store.release(found.source), false);
  assert.equal(JSON.parse(s.local.getItem(found.source.key)).book.note, 'A again');
});

test('review ①: the page releases its lease only after every draft is kept, and recovery retires a source only after keeping it', () => {
  const source = readFileSync(new URL('../assets/monthly-workbook.js', import.meta.url), 'utf8');
  const hide = source.slice(source.indexOf("window.addEventListener('pagehide'"), source.indexOf("window.addEventListener('pageshow'"));
  assert.ok(hide.lastIndexOf('persistDraft(') < hide.indexOf('drafts?.suspend()'), 'suspend runs after the last persistDraft');
  assert.equal((hide.match(/drafts\?\.suspend\(\)/g) || []).length, 1);
  const recover = source.slice(source.indexOf("$('recover-draft')"), source.indexOf("$('discard-draft')"));
  assert.match(recover, /if\(!e\.dirty\)drafts\?\.release\(draft\.source\);else\{e\.adopted=draft\.source;persistDraft\(e\);\}/);
  assert.match(source, /return false;\}if\(e\.adopted\)\{drafts\.release\(e\.adopted\);e\.adopted=null;\}return true;\}/, 'release follows a successful write only');
  assert.match(source, /removeDraft\(data\.month\);if\(e\.adopted\)\{drafts\?\.release\(e\.adopted\);e\.adopted=null;\}/, 'or a confirmed server save');
});
