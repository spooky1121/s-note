import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { calculate, createBook } from '../assets/monthly-workbook-model.js';
import { buildXLSX, buildStatementXLSX } from '../assets/monthly-workbook-xlsx.js';

const XLSX = createRequire(import.meta.url)('../assets/vendor/sheetjs-0.20.3/xlsx.full.min.js');
const read = bytes => XLSX.read(bytes.slice(), { type: 'array', cellStyles: true, cellNF: true, sheetStubs: true }).Sheets;
const statement = (book, history, options) => read(buildStatementXLSX(book, history, options))['11월'];
function sample() {
  const b = createBook('2026-11');
  b.rules.yard = { mode: 'rate', monthlyCap: 5, lightRate: 100000 };
  b.rules.sell.mode = 'manual';
  Object.assign(b.dealers[0], { name: '가상 A', buyCount: 11, buyExempt: 1, sellCount: 13, yardExempt: 1,
    lightCount: 2, buyFee: 600000, sellFee: 295000, yardFee: 800000 });
  Object.assign(b.dealers[1], { name: '가상 B', buyCount: 3, buyFee: 180000, sellCount: 1, sellFee: 135000, yardFee: 200000 });
  b.opening = { mode: 'manual', amount: 5000000 };
  b.accounts[0].balance = 6800000;
  b.accounts[1].balance = 300000;
  b.expenses[0].amount = 300000;
  b.expenses[1].amount = 30000;
  b.revenues[0].amount = 70000;
  b.adjustments[0].amount = -30000;
  b.finance[0] = { id: 'bank', label: '가상 금융', limit: 1000000000, used: 520000000, rate: 4.2 };
  b.differenceItems[0] = { id: 'a', label: '다음 달 출금 예정', amount: 200000 };
  b.differenceItems[1] = { id: 'b', label: '선반영', amount: -20000 };
  return b;
}
const options = { dealerRates: { 'dealer-1': { buyRate: 60000, sellRate: 20000, yardRate: 200000 } } };

test('statement keeps the template anchors, signed cash reconciliation, manual fee and rule-derived quantities', () => {
  const b = sample(), copy = structuredClone(b);
  const bytes = buildStatementXLSX(b, [], options);
  const sheets = read(bytes), s = sheets['11월'], rates = sheets['단가 설정'];
  assert.deepEqual(b, copy);
  assert.deepEqual(bytes, buildStatementXLSX(b, [], options));
  assert.deepEqual(Object.keys(sheets), ['11월', '단가 설정']);
  assert.equal(s['!ref'], 'A1:U41');
  assert.equal(s.I3.f, 'SUM(F3:H3)');
  assert.equal(s.L33.f, 'SUM(L3:L32)');
  assert.equal(s.F16.f, 'SUM(F13:I15)');
  for (const [key, v] of Object.entries({
    D12: 14, E12: 14, E13: 13, E14: 14, E15: 6, I3: 1695000, F16: 2210000, D19: 2280000,
    D20: 330000, D21: 1950000, D26: 7100000, H27: 1920000, G32: 6920000, P12: 7100000,
    P13: 6920000, P14: 180000, P20: 180000, P21: 0, Q6: 480000000, U6: 1000000000,
    F3: 600000, H3: 800000, H29: '입금면제(8대)', I29: '가상 A 8', H30: '경차(2)', H31: '매입비면제(1대)'
  })) {
    assert.equal(s[key].v, v, key);
    assert.ok(s[key].f, `${key} is live`);
  }
  assert.equal(s.G3.f, undefined);
  assert.equal(s.G3.v, 295000);
  assert.equal(rates.C4.t, 'z');
  assert.equal(s.T3.v, 0.042);
  assert.equal(s.T3.z, '0.0%');
  assert.equal(rates.B2.v, 5);
  assert.equal(rates.D2.v, 100000);
  assert.equal(rates.J4.v, 5);
  assert.equal(rates.K4.v, 2);
  assert.equal(rates.L4.v, 7);
  assert.match(rates.H4.f, /'11월'!D3/);
  assert.throws(() => buildStatementXLSX(b, [], { dealerRates: { 'dealer-1': { yardRate: 100 } } }), /부과 대수/);
  const old = read(buildXLSX(b, [], options));
  assert.match(old['단가 설정'].I4.f, /'월정산'!C7/);
  assert.equal(old['월정산'].F7.v, 800000);
  assert.equal(old['월정산'].E7.f, undefined);
});

test('no carry or no bank balance stays unknown, explicit zero and a previous closing of zero are known', () => {
  const b = createBook('2026-11'), prior = createBook('2026-10');
  for (const key of ['D26','G32','P12','P13','P14','P20','P21','Q6','U6']) assert.equal(statement(b)[key].v, '', key);
  b.accounts[0].balance = 0;
  assert.equal(statement(b).P14.v, '');
  prior.opening = { mode: 'manual', amount: 0 };
  const s = statement(b, [prior]);
  for (const key of ['D26','G32','P12','P13','P14','P21']) assert.equal(s[key].v, 0, key);
  assert.equal(s.P20.v, '');
  const legacy = { ...b, version: 2 };
  delete legacy.rules;
  delete legacy.differenceItems;
  assert.equal(statement(legacy, [prior]).G32.v, 0);
});

test('current finance suppresses saved lenders, partial sources do not imply a known remaining limit', () => {
  const b = sample();
  b.finance[2].limit = 600000;
  assert.equal(statement(b).Q6.v, '');
  const offline = statement(b, [], { inventoryFinance: null });
  assert.equal(offline.U6.v, '');
  assert.equal(offline.D31.v, '');
  assert.equal(offline.Q6.v, '');
  const current = statement(b, [], { inventoryFinance: { key: 'demo', companyId: 'demo', ready: true, limit: 10000, used: 12500, remaining: -2500 } });
  assert.equal(current.Q6.v, -2500);
  assert.equal(current.U6.v, 10000);
  assert.equal(current.D31.v, 12500);
  assert.doesNotMatch(current.P3.v, /가상 금융/);
});

test('same-name manual shadows stay outside both cash and charged totals, user labels are never formulas', () => {
  const b = sample();
  b.dealers[0].id = 'dealer-member:11111111-1111-4111-8111-111111111111';
  b.dealers[1].name = b.dealers[0].name;
  b.dealers[1].buyExempt = 2;
  b.dealers[2].name = '=1+1';
  b.expenses[0].label = '=SUM(A1:A3)';
  b.differenceItems[0].label = '+5 <&>';
  const bytes = buildStatementXLSX(b, [], { note: '미확정' });
  assert.ok(!new TextDecoder().decode(bytes).includes(b.dealers[0].id));
  const s = read(bytes)['11월'];
  assert.equal(s.E13.v, 10);
  assert.equal(s.E15.v, 5);
  assert.equal(s.I12.v, 1695000);
  assert.equal(s.H31.v, '매입비면제(1대)');
  assert.match(s.B34.v, /제외.*\n미확정/);
  for (const key of ['B4','K3','Q16']) { assert.equal(s[key].f, undefined); assert.equal(s[key].t, 's'); }
  assert.equal(s.Q16.v, '+5 <&>');
});

test('overflow grows each block independently with no overlapping merges or lost last rows', () => {
  const b = createBook('2026-11');
  b.opening = { mode: 'manual', amount: 1 };
  for (const [group, count, field] of [['dealers',50,'sellFee'],['expenses',200,'amount'],['revenues',200,'amount'],
    ['adjustments',50,'amount'],['accounts',30,'balance'],['finance',30,'used'],['differenceItems',50,'amount']]) {
    b[group] = Array.from({ length: count }, (_, i) => ({ ...b[group][0], id: group+i, [field]: i+1 }));
  }
  const s = statement(b), total = calculate(b);
  assert.equal(s.I53.f, 'SUM(I3:I52)');
  assert.equal(s.I53.v, 1275);
  assert.equal(s.L203.v, 20100);
  assert.equal(s.L203.f, 'SUM(L3:L202)');
  const cells = Object.values(s);
  for (const [formula, result] of [['SUM(H60:H260)',total.income],['D60-D61',total.operatingNet],['SUM(H60:H310)-H311',total.cashNet]]) {
    assert.equal(cells.find(c => c.f === formula)?.v, result, formula);
  }
  assert.equal(s.G317.v, total.closing);
  assert.equal(s.P41.v, total.bankDifference);
  assert.equal(s.P93.v, total.differenceExplained);
  assert.equal(s.P94.v, total.differenceRemaining);
  const seen = new Set();
  for (const {s: start, e: end} of s['!merges']) for (let r = start.r; r <= end.r; r++) for (let c = start.c; c <= end.c; c++) {
    const addr = XLSX.utils.encode_cell({r,c});
    assert.ok(!seen.has(addr), addr);
    seen.add(addr);
  }
});
