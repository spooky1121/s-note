import test from 'node:test';
import assert from 'node:assert/strict';
import { createBook, calculate } from '../assets/monthly-workbook-model.js';
import { createDealerAutomation } from '../assets/monthly-workbook-automation.js';

// S1-05 regression guard: a typed dealer row and two registered dealers with the
// same name. At v2.360 repeated apply() linked both members, dropped the warning
// and auto-filled fees, so one sale counted as 2 cars / 2,000 won. Current code
// keeps the warning and stops automatic fees until the rows are sorted out.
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


for (const order of ['activity first', 'rates first']) test(`same-name dealers beside a typed row never double the fee or drop the warning (${order})`, t => {
  const book = createBook(MONTH);
  Object.assign(book.dealers[0], { name: '가상 딜러', sellCount: 1, sellFee: 1000 });
  const f = fixture(t, { book });
  f.request();
  const dealers = [member(FIRST, { buyCount: 0, sellCount: 1 }), member(SECOND, { buyCount: 0, sellCount: 0 })];
  const rates = f.snapshot({ [FIRST]: unit(0, 1000, 0), [SECOND]: unit(0, 1000, 0) });
  if (order === 'activity first') { f.activity(dealers); f.rates(rates); } else { f.rates(rates); f.activity(dealers); }
  for (let round = 0; round < 3; round++) {
    f.automation.apply();
    const proposal = f.automation.pendingConfirmation?.();
    if (proposal) f.automation.confirm(proposal.token);
  }
  const totals = calculate(f.state.book, []);
  assert.equal(totals.sellFee, 1000, 'the typed 1,000 won is the only fee until the user resolves the duplicate');
  for (const id of [FIRST, SECOND]) assert.equal(f.row(id)?.sellFee ?? null, null, 'no automatic fee for an ambiguous member');
  assert.ok(f.state.notices.at(-1)?.includes('동명이인'), 'the warning is still shown after repeated apply');
  assert.ok((f.automation.unresolved?.() ?? []).some(item => item.includes('동명이인')), 'the duplicate stays listed as unresolved');
});
