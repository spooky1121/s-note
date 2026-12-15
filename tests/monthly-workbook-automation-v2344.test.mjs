import test from 'node:test';
import assert from 'node:assert/strict';
import { createBook, calculate } from '../assets/monthly-workbook-model.js';
import { createDealerAutomation } from '../assets/monthly-workbook-automation.js';

// Pure child-side integration. No provider, database, storage, or real user data.
const COMPANY = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const FIRST = '11111111-1111-4111-8111-111111111111';
const SECOND = '22222222-2222-4222-8222-222222222222';
const THIRD = '33333333-3333-4333-8333-333333333333';
const MONTH = '2026-11';
const clone = value => structuredClone(value);
const member = (memberId = FIRST, extra = {}) => ({ memberId, name: '가상 딜러', buyCount: 2, sellCount: 5, missingPurchaseDates: 0, missingSoldDates: 0, ...extra });
const unit = (buyRate = 100, sellRate = 200, yardRate = 300) => ({ buyRate, sellRate, yardRate });

function fixture(t, { book = createBook(MONTH) } = {}) {
  let nextId = 0;
  const state = {
    scope: { key: 'synthetic-company:user:frame', mode: 'cloud', companyId: COMPANY, userId: USER, canEdit: true },
    month: MONTH, book, blocked: false, requests: [], commits: [], notices: [], controls: 0
  };
  const automation = createDealerAutomation({
    scope: () => state.scope,
    month: () => state.month,
    entry: () => ({ book: state.book }),
    id: prefix => prefix + '-' + ++nextId,
    post: message => state.requests.push(clone(message)),
    notice: value => state.notices.push(value),
    controls: () => state.controls++,
    canApply: () => !state.blocked,
    commit: value => { state.book = clone(value); state.commits.push(clone(value)); },
    books: () => [],
    // v2.361: the fixture month is the synthetic current month unless a test sets another.
    currentMonth: () => state.currentMonth ?? state.month
  });
  t.after(() => automation.reset());
  function request() { automation.request(); return state.requests.slice(-2); }
  function activity(dealers = [member()], extra = {}, envelope = {}) {
    const request = state.requests.findLast(value => value.type === 'SNOTE_MONTHLY_WORKBOOK_DEALERS_REQUEST');
    return automation.receive({ type: 'SNOTE_MONTHLY_WORKBOOK_DEALERS', contextKey: request.contextKey, requestId: request.requestId,
      dealerActivity: { companyId: COMPANY, month: request.month, key: request.contextKey + ':activity', ready: true, dealers, ...extra }, ...envelope });
  }
  function snapshot(rates = { [FIRST]: unit() }, version = 1, extra = {}) {
    return { companyId: COMPANY, userId: USER, month: state.month, version, rates, ...extra };
  }
  function rates(value = snapshot(), envelope = {}) {
    const request = state.requests.findLast(value => value.type === 'SNOTE_MONTHLY_RATE_LOAD');
    return automation.receive({ type: 'SNOTE_MONTHLY_RATE_RESULT', contextKey: request.contextKey, requestId: request.requestId, month: request.month, state: 'loaded', snapshot: value, ...envelope });
  }
  const row = id => state.book.dealers.find(value => value.id === 'dealer-member:' + id);
  return { state, automation, request, activity, rates, snapshot, row };
}

test('exact UUID rates derive fees from selected-month counts and yard fee uses sold count', t => {
  const book = createBook(MONTH);
  Object.assign(book.dealers[0], { name: '가상 딜러', buyCount: 98, sellCount: 97, buyFee: 7, sellFee: 8, yardFee: 9, memo: '기존 메모' });
  Object.assign(book.dealers[1], { id: 'dealer-member:' + THIRD, name: '이전 딜러', buyFee: 777, memo: '이력' });
  book.note = '숨김 월 메모';
  const f = fixture(t, { book });
  assert.deepEqual(f.request().map(value => [value.type, value.month, value.contextKey]), [
    ['SNOTE_MONTHLY_WORKBOOK_DEALERS_REQUEST', MONTH, f.state.scope.key], ['SNOTE_MONTHLY_RATE_LOAD', MONTH, f.state.scope.key]
  ]);
  f.rates(f.snapshot({ [FIRST]: unit(), [SECOND]: unit(999, 999, 999), [THIRD]: unit(444, 444, 444) }));
  assert.equal(f.state.commits.length, 0, 'rates alone cannot guess source counts');
  assert.deepEqual(f.automation.exportRates(), {}, 'unapplied rate snapshots are never sent to Excel');
  f.activity();
  // v2.361: linking a typed row never replaces its typed fees without explicit confirmation.
  assert.equal(f.state.commits.length, 0, 'typed fees 7/8/9 wait for confirmation');
  assert.equal(f.automation.pendingConfirmation().manual, 3);
  assert.equal(f.automation.confirm(), true);
  assert.deepEqual(f.row(FIRST), { ...book.dealers[0], id: 'dealer-member:' + FIRST, buyCount: 2, sellCount: 5, buyFee: 200, sellFee: 1000, yardFee: 1500 });
  assert.deepEqual(f.row(THIRD), book.dealers[1], 'inactive historic rows do not receive other dealer rates');
  assert.equal(f.state.book.note, '숨김 월 메모');
  assert.equal(f.state.commits.length, 1);
  f.automation.apply();
  assert.equal(f.state.commits.length, 1, 'same snapshot produces no redundant save');
  for (const field of ['name', 'buyCount', 'sellCount', 'buyFee', 'sellFee', 'yardFee']) assert.equal(f.automation.locked(f.row(FIRST), field), true, field);
  assert.equal(f.automation.locked(f.row(FIRST), 'memo'), false);
  assert.equal(f.automation.locked(f.row(THIRD), 'buyFee'), false);
  const expected = { ['dealer-member:' + FIRST]: unit() };
  assert.deepEqual(f.automation.exportRates(), expected, 'export keys are the exact applied workbook row IDs');
  const exported = JSON.stringify(f.automation.exportRates());
  for (const privateValue of [COMPANY, USER, 'companyId', 'userId', 'month', 'version']) assert.equal(exported.includes(privateValue), false, privateValue);
  assert.deepEqual(Object.keys(expected['dealer-member:' + FIRST]), ['buyRate', 'sellRate', 'yardRate']);
  const applied = clone(f.row(FIRST));
  f.row(FIRST).buyCount = 3;
  assert.equal(f.automation.locked(f.row(FIRST), 'buyFee'), false, 'a mismatched count cannot protect a stale derived fee');
  assert.deepEqual(f.automation.exportRates(), { ['dealer-member:' + FIRST]: unit(null, 200, 300) });
  Object.assign(f.row(FIRST), applied, { yardFee: 1499 });
  assert.equal(f.automation.locked(f.row(FIRST), 'yardFee'), false, 'a manual amount differing from sold count × yard rate remains editable');
  assert.deepEqual(f.automation.exportRates(), { ['dealer-member:' + FIRST]: unit(100, 200, null) });
  Object.assign(f.row(FIRST), applied, { sellCount: 4 });
  assert.equal(f.automation.locked(f.row(FIRST), 'sellFee'), false);
  assert.equal(f.automation.locked(f.row(FIRST), 'yardFee'), false);
  assert.deepEqual(f.automation.exportRates(), { ['dealer-member:' + FIRST]: unit(100, null, null) }, 'yard export uses SELL count');
});

test('unset rate and unconfirmed counts preserve existing fees while explicit zero remains zero', t => {
  const book = createBook(MONTH);
  Object.assign(book.dealers[0], { name: '가상 딜러', buyCount: 9, sellCount: 8, buyFee: 123, sellFee: 456, yardFee: 789, memo: '날짜 확인 전' });
  const f = fixture(t, { book }); f.request();
  f.rates(f.snapshot({ [FIRST]: unit(0, null, 12), [SECOND]: unit(100, 0, 0) }));
  f.activity([member(FIRST, { buyCount: null, missingPurchaseDates: 1 }), member(SECOND, { name: '빈 새 딜러', buyCount: 0, sellCount: null, missingSoldDates: 1 })]);
  // v2.361: the typed yard fee 789 differs from 12 × 5, so the update waits for confirmation.
  assert.equal(f.automation.pendingConfirmation().manual, 1);
  f.automation.confirm();
  assert.deepEqual([f.row(FIRST).buyCount, f.row(FIRST).sellCount, f.row(FIRST).buyFee, f.row(FIRST).sellFee, f.row(FIRST).yardFee], [9, 5, 123, 456, 60]);
  assert.deepEqual([f.row(SECOND).buyCount, f.row(SECOND).sellCount, f.row(SECOND).buyFee, f.row(SECOND).sellFee, f.row(SECOND).yardFee], [0, null, 0, null, null]);
  assert.equal(f.automation.locked(f.row(FIRST), 'buyFee'), false, 'unknown source count leaves the manual amount editable');
  assert.equal(f.automation.locked(f.row(FIRST), 'sellFee'), false, 'unset rate leaves the manual amount editable');
  assert.equal(f.automation.locked(f.row(SECOND), 'buyFee'), true, 'confirmed zero still derives and locks');
  assert.deepEqual(f.automation.exportRates(), {
    ['dealer-member:' + FIRST]: unit(null, null, 12), ['dealer-member:' + SECOND]: unit(100, null, null)
  }, 'unknown counts and unset rates are null rather than invented formulas');
  assert.match(f.state.notices.at(-1), /날짜/);
  f.automation.saved(f.snapshot({ [FIRST]: unit(0, 0, 0) }, 2));
  // v2.361: the typed sell fee 456 is replaced only after confirmation.
  assert.equal(f.row(FIRST).sellFee, 456);
  f.automation.confirm();
  assert.deepEqual([f.row(FIRST).buyFee, f.row(FIRST).sellFee, f.row(FIRST).yardFee], [123, 0, 0]);
  assert.deepEqual(f.automation.exportRates(), { ['dealer-member:' + FIRST]: unit(null, 0, 0) }, 'explicit zero is exportable while unknown purchase count stays omitted');
});

test('typing, invalid input, pending writes, conflicts and recovery can defer and resume atomically', t => {
  const f = fixture(t); f.request();
  f.state.blocked = true;
  f.activity(); f.rates();
  assert.equal(f.state.commits.length, 0);
  assert.equal(f.automation.ready(), true, 'source is retained while the application blocks writes');
  assert.deepEqual(f.automation.exportRates(), {}, 'deferred snapshots do not generate worksheet formulas');
  for (const blocker of ['typing', 'invalid input', 'pending write', 'conflict', 'recovery']) {
    f.state.book.dealers[0].memo = blocker;
    f.automation.apply();
    assert.equal(f.state.commits.length, 0, blocker);
    assert.equal(f.state.book.dealers[0].id, 'dealer-1', blocker + ' must not replace rows');
  }
  f.state.blocked = false; f.automation.apply();
  assert.equal(f.state.commits.length, 1);
  assert.equal(f.row(FIRST).memo, '', 'a nonblank manual row is preserved separately');
  assert.equal(f.state.book.dealers[0].memo, 'recovery');
  assert.deepEqual([f.row(FIRST).buyFee, f.row(FIRST).sellFee, f.row(FIRST).yardFee], [200, 1000, 1500]);
  assert.deepEqual(f.automation.exportRates(), { ['dealer-member:' + FIRST]: unit() });
  f.state.blocked = true;
  f.automation.saved(f.snapshot({ [FIRST]: unit(101, 201, 301) }, 2));
  for (const field of ['buyFee', 'sellFee', 'yardFee']) assert.equal(f.automation.locked(f.row(FIRST), field), false, 'pending new rate ' + field);
  assert.deepEqual(f.automation.exportRates(), {}, 'new rates waiting for a pending/conflicted workbook cannot describe old fees as derived');
  f.state.blocked = false; f.automation.apply();
  assert.deepEqual(f.automation.exportRates(), { ['dealer-member:' + FIRST]: unit(101, 201, 301) });
  assert.equal(f.state.book.dealers[0].memo, 'recovery');
});

test('request identity, company and month changes reject delayed and out-of-order payloads', t => {
  const f = fixture(t); f.request();
  const old = clone(f.state.requests);
  assert.equal(f.activity(undefined, {}, { contextKey: 'other-company' }), false);
  assert.equal(f.activity(undefined, { month: '2026-10' }), false);
  assert.equal(f.rates(undefined, { month: '2026-10' }), false);
  assert.equal(f.rates(undefined, { requestId: 'invented-request' }), false);
  assert.equal(f.state.commits.length, 0);
  assert.deepEqual(f.automation.exportRates(), {});
  f.request();
  assert.equal(f.activity(undefined, {}, { requestId: old[0].requestId }), false);
  assert.equal(f.rates(undefined, { requestId: old[1].requestId }), false);
  const requestScope = f.state.scope;
  f.state.scope = { ...requestScope, key: 'new-company:user:frame', companyId: THIRD };
  assert.equal(f.activity(), false); assert.equal(f.rates(), false);
  f.state.scope = requestScope; f.state.month = '2026-12';
  assert.equal(f.activity(), false); assert.equal(f.rates(), false);
  assert.equal(f.state.commits.length, 0);
});

test('lower rate versions never overwrite a saved current snapshot and malformed amounts preserve the book', t => {
  const f = fixture(t); f.request(); f.activity();
  f.rates(f.snapshot({ [FIRST]: unit(10, 20, 30) }, 3));
  const before = clone(f.state.book), count = f.state.commits.length;
  f.rates(f.snapshot({ [FIRST]: unit(1, 1, 1) }, 2));
  assert.deepEqual(f.state.book, before); assert.equal(f.state.commits.length, count);
  assert.throws(() => f.automation.saved(f.snapshot({ [FIRST]: unit(2, 2, 2) }, 2)), /단가가 변경/);
  for (const snapshot of [
    f.snapshot({ [FIRST]: unit(-1, 20, 30) }, 4),
    f.snapshot({ [FIRST]: unit(1.5, 20, 30) }, 4),
    f.snapshot({ [FIRST]: unit(10, 20, 30) }, 4, { companyId: THIRD }),
    f.snapshot({ [FIRST]: unit(10, 20, 30) }, 4, { userId: THIRD }),
    f.snapshot({ [FIRST]: unit(10, 20, 30) }, 4, { month: '2026-12' })
  ]) { f.rates(snapshot); assert.deepEqual(f.state.book, before); }
  assert.equal(f.automation.snapshot().version, 3);
  assert.match(f.state.notices.at(-1), /단가 응답/);
  assert.deepEqual(f.automation.exportRates(), { ['dealer-member:' + FIRST]: unit(10, 20, 30) }, 'invalid or older results cannot replace the applied export snapshot');
});

test('overflow and unavailable or inconsistent dealer data do not partially rewrite a workbook', t => {
  const f = fixture(t); f.request();
  const before = clone(f.state.book);
  f.rates(f.snapshot({ [FIRST]: unit(999999999999, 1, 1) }));
  f.activity([member()]);
  assert.deepEqual(f.state.book, before);
  assert.equal(f.state.commits.length, 0);
  assert.match(f.state.notices.at(-1), /계산 금액/);
  f.activity([], { ready: false, state: 'unavailable', message: '가상 조회 오류' });
  assert.deepEqual(f.state.book, before);
  assert.equal(f.automation.ready(), false);
  f.activity([member(FIRST, { buyCount: null, missingPurchaseDates: 0 })]);
  assert.deepEqual(f.state.book, before);
  assert.equal(f.automation.ready(), false);
  assert.deepEqual(f.automation.exportRates(), {});
  const ambiguousBook = createBook(MONTH);
  Object.assign(ambiguousBook.dealers[0], { name: '같은 이름', buyFee: 111 });
  Object.assign(ambiguousBook.dealers[1], { name: '같은 이름', buyFee: 222 });
  const ambiguous = fixture(t, { book: ambiguousBook }); ambiguous.request();
  ambiguous.rates(ambiguous.snapshot());
  ambiguous.activity([member(FIRST, { name: '같은 이름' })]);
  // v2.370 (user decision): the registered account is calculated; typed rows with the
  // same name stay unchanged and are left out of the totals.
  assert.equal(ambiguous.row(FIRST).buyFee, 200, 'the registered account is calculated from its own count and rate');
  assert.deepEqual(ambiguous.state.book.dealers.filter(row => row.name === '같은 이름' && !row.id.startsWith('dealer-member:')).map(row => row.buyFee), [111, 222], 'typed rows are kept as typed');
  assert.equal(calculate(ambiguous.state.book, []).buyFee, 200, 'typed same-name rows are not added to the account');
  assert.ok(ambiguous.state.notices.at(-1).includes('합계에서 제외'), 'the user is told which rows were left out');
});
