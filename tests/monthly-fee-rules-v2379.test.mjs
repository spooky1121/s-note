// v2.379 · 상사별 요금 규칙(면제·경차·월 상한·직접 입력)과 통장 차액 사유. 모든 값은 가상 자료.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBook, validateBook, normalizeBook, calculate, dealerCharges, dealerFees, defaultRules, exportCSV, VERSION } from '../assets/monthly-workbook-model.js';

const SAMPLE = { buyRate: 60000, sellRate: null, yardRate: 200000 };
function sampleRules() { const rules = defaultRules(); rules.sell.mode = 'manual'; rules.yard.monthlyCap = 5; rules.yard.lightRate = 100000; return rules; }
const row = values => ({ id: 'dealer-x', name: '가상', buyCount: null, sellCount: null, buyExempt: null, yardExempt: null, lightCount: null, buyFee: null, sellFee: null, yardFee: null, memo: '', ...values });

test('the sample company rule set reproduces hand-made statement amounts', () => {
  const rules = sampleRules();
  const cases = [
    // [buy, sell, buyExempt, yardExempt, light] → [buyFee, yardFee]
    [[12, 10, 0, 0, 0], [720000, 1000000]],   // cap 5 of 10 sold
    [[11, 13, 0, 0, 2], [660000, 800000]],    // cap 5, two light cars inside the cap
    [[5, 3, 0, 0, 0], [300000, 600000]],
    [[10, 5, 1, 0, 1], [540000, 900000]],     // one buy exemption, one light car
    [[10, 0, 9, 0, 0], [60000, 0]],           // re-purchases exempt from the buy fee
    [[3, 1, 0, 1, 0], [180000, 0]]            // cancelled sale exempt from the yard fee
  ];
  for (const [[buyCount, sellCount, buyExempt, yardExempt, lightCount], [buyFee, yardFee]] of cases) {
    const fees = dealerFees(row({ buyCount, sellCount, buyExempt, yardExempt, lightCount }), SAMPLE, rules);
    assert.deepEqual([fees.buyFee, fees.yardFee], [buyFee, yardFee], JSON.stringify({ buyCount, sellCount, buyExempt, yardExempt, lightCount }));
    assert.equal(fees.sellFee, null, 'a manual sell-fee rule never computes an amount');
  }
});

test('charged counts: exemptions, monthly cap and light cars never go negative or exceed the base', () => {
  const rules = sampleRules();
  assert.deepEqual(dealerCharges(row({ buyCount: 2, buyExempt: 5, sellCount: 3, yardExempt: 9, lightCount: 4 }), rules),
    { buyCharged: 0, sellCharged: 3, yardBase: 0, yardCharged: 0, capExempt: 0, lightCharged: 0 });
  assert.deepEqual(dealerCharges(row({ sellCount: 20, lightCount: 9 }), rules), { buyCharged: 0, sellCharged: 20, yardBase: 20, yardCharged: 5, capExempt: 15, lightCharged: 5 });
  const uncapped = defaultRules();
  assert.equal(dealerCharges(row({ sellCount: 20 }), uncapped).yardCharged, 20, 'no cap means every sold car is charged');
  assert.equal(dealerFees(row({ sellCount: 4, lightCount: 1 }), SAMPLE, uncapped).yardFee, 800000, 'an empty light rate uses the normal rate');
});

test('rules are validated and stored in the book; v1/v2 books read with neutral defaults', () => {
  const book = createBook('2026-11');
  assert.equal(book.version, VERSION); assert.equal(VERSION, 3);
  assert.deepEqual(book.rules, defaultRules());
  book.rules = sampleRules();
  assert.deepEqual(normalizeBook(book).rules, sampleRules());
  for (const bad of [{ buy: { mode: 'auto' } }, { yard: { monthlyCap: -1 } }, { yard: { lightRate: 1.5 } }, { other: {} }, { yard: { cap: 5 } }]) {
    assert.equal(validateBook({ ...book, rules: bad }).ok, false, JSON.stringify(bad));
  }
  const v2 = structuredClone(createBook('2026-10'));
  v2.version = 2; delete v2.rules; delete v2.differenceItems;
  for (const dealer of v2.dealers) { delete dealer.buyExempt; delete dealer.yardExempt; delete dealer.lightCount; }
  for (const key of ['buyExempt', 'yardExempt', 'lightCount']) delete v2.columnLabels.dealers[key];
  const read = normalizeBook(v2);
  assert.deepEqual(read.rules, defaultRules()); assert.deepEqual(read.differenceItems, []);
  assert.equal(read.dealers[0].buyExempt, null); assert.equal(read.columnLabels.dealers.lightCount, '경차');
  assert.equal(validateBook({ ...book, dealers: [{ ...book.dealers[0], yardExempt: -1 }] }).ok, false, 'exemption counts are never negative');
});

test('totals carry charged counts, and difference reasons explain the bank difference', () => {
  const book = createBook('2026-11');
  book.rules = sampleRules();
  book.opening = { mode: 'manual', amount: 1000 };
  Object.assign(book.dealers[0], { name: '가상 A', buyCount: 12, sellCount: 10, buyFee: 720000, yardFee: 1000000 });
  Object.assign(book.dealers[1], { name: '가상 B', buyCount: 11, sellCount: 13, lightCount: 2, buyExempt: 1, buyFee: 600000, yardFee: 800000 });
  book.accounts[0].balance = 1000 + 3120000 + 50000;
  const before = calculate(book, []);
  assert.equal(before.buyChargedCount, 22); assert.equal(before.yardChargedCount, 10); assert.equal(before.yardCapExempt, 13); assert.equal(before.lightChargedCount, 2);
  assert.equal(before.bankDifference, 50000); assert.equal(before.differenceExplained, null); assert.equal(before.differenceRemaining, 50000);
  book.differenceItems[0] = { id: 'difference-1', label: '다음 달 출금 예정(가상)', amount: 50000 };
  const after = calculate(book, []);
  assert.equal(after.differenceExplained, 50000); assert.equal(after.differenceRemaining, 0);
  const csv = exportCSV(book);
  assert.match(csv, /통장 차액 사유/); assert.match(csv, /설명되지 않은 차액,0/); assert.match(csv, /마당비 상한 초과 면제,13/);
  book.accounts.forEach(account => { account.balance = null; });
  assert.equal(calculate(book, []).differenceRemaining, null, 'no bank balance means no difference to explain');
});
