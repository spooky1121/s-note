import test from 'node:test';
import assert from 'node:assert/strict';
import { createBook, calculate, exportCSV } from '../assets/monthly-workbook-model.js';
import { createDealerAutomation } from '../assets/monthly-workbook-automation.js';

// S1-05 regression guard: a typed dealer row and two registered dealers with the
// same name. At v2.360 repeated apply() linked both members, dropped the warning
// and auto-filled fees, so one sale counted as 2 cars / 2,000 won. Current code
// keeps the warning and stops automatic fees until the rows are sorted out.
// Open policy question (user decision): after the user confirms the link, the
// typed row and the linked member both carry the sale, so the count reads 2 while
// the fee stays 1,000 and the duplicate stays unresolved. The test pins that the
// count is never increased before confirmation, never grows on repeated apply,
// and is always shown as unresolved while it is doubled.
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


const SELL = row => row?.sellCount ?? null;
const csvSellTotal = book => {
  const line = exportCSV(book, []).split(/\r?\n/).find(text => text.startsWith('매도 대수,'));
  return line ? Number(line.split(',')[1]) : null;
};

function scenario(t, { order, reverse, past = false }) {
  const book = createBook(MONTH);
  Object.assign(book.dealers[0], { name: '가상 딜러', sellCount: 1, sellFee: 1000 });
  const f = fixture(t, { book });
  if (past) f.state.currentMonth = '2026-12';
  f.request();
  let dealers = [member(FIRST, { buyCount: 0, sellCount: 1 }), member(SECOND, { buyCount: 0, sellCount: 0 })];
  if (reverse) dealers = dealers.reverse();
  const rates = f.snapshot({ [FIRST]: unit(0, 1000, 0), [SECOND]: unit(0, 1000, 0) });
  if (order === 'activity first') { f.activity(dealers); f.rates(rates); } else { f.rates(rates); f.activity(dealers); }
  return f;
}
const unresolvedSameName = f => (f.automation.unresolved?.() ?? []).some(item => item.includes('동명이인'));

for (const order of ['activity first', 'rates first']) for (const reverse of [false, true]) {
  test(`same-name dealers beside a typed row (${order}${reverse ? ', reversed members' : ''})`, t => {
    const f = scenario(t, { order, reverse });
    // Before confirmation: nothing about the sale changes.
    for (let round = 0; round < 3; round++) f.automation.apply();
    let totals = calculate(f.state.book, []);
    assert.equal(totals.sellCount, 1, 'before confirmation the typed sale is counted once');
    assert.equal(totals.sellFee, 1000, 'before confirmation the typed 1,000 won is the only fee');
    assert.ok(f.state.notices.at(-1)?.includes('동명이인'), 'the warning is shown before confirmation');
    assert.ok(unresolvedSameName(f), 'the duplicate is listed as unresolved before confirmation');

    // Explicit confirmation, then repeated apply.
    const proposal = f.automation.pendingConfirmation?.();
    if (proposal) f.automation.confirm(proposal.token);
    totals = calculate(f.state.book, []);
    const countAfterConfirm = totals.sellCount;
    for (let round = 0; round < 3; round++) {
      f.automation.apply();
      const again = f.automation.pendingConfirmation?.();
      if (again) f.automation.confirm(again.token);
    }
    totals = calculate(f.state.book, []);
    assert.equal(totals.sellFee, 1000, 'no automatic fee for an ambiguous member, ever');
    for (const id of [FIRST, SECOND]) assert.equal(f.row(id)?.sellFee ?? null, null, 'ambiguous members get no automatic fee');
    assert.equal(totals.sellCount, countAfterConfirm, 'repeated apply never increases the count further');
    assert.ok(totals.sellCount <= 2, 'one typed sale plus one linked sale at most');
    assert.equal(csvSellTotal(f.state.book), totals.sellCount, 'CSV shows the same count as the screen');
    if (totals.sellCount > 1) {
      assert.ok(unresolvedSameName(f), 'a doubled count is always listed as unresolved');
      assert.ok(f.state.notices.at(-1)?.includes('동명이인'), 'a doubled count always keeps the warning');
    }
  });
}

test('same-name dealers in a past month: repeated apply without confirmation never saves', t => {
  const f = scenario(t, { order: 'activity first', reverse: false, past: true });
  const before = JSON.stringify(f.state.book);
  for (let round = 0; round < 5; round++) f.automation.apply();
  assert.equal(f.state.commits.length, 0, 'no automatic save in a past month');
  assert.equal(JSON.stringify(f.state.book), before);
  assert.ok(unresolvedSameName(f));
});
