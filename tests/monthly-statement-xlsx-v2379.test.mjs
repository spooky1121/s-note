import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { calculate, createBook } from '../assets/monthly-workbook-model.js';
import { buildXLSX, buildStatementXLSX } from '../assets/monthly-workbook-xlsx.js';

// v2.380: the statement is a single portrait sheet read top to bottom. Cells are
// found by the label beside them, so the tests describe content, not coordinates.
const XLSX = createRequire(import.meta.url)('../assets/vendor/sheetjs-0.20.3/xlsx.full.min.js');
const read = bytes => XLSX.read(bytes.slice(), { type: 'array', cellStyles: true, cellNF: true, sheetStubs: true }).Sheets;
const statement = (book, history, options) => read(buildStatementXLSX(book, history, options))['11월'];
const cells = sheet => Object.entries(sheet).filter(([key]) => /^[A-Z]+\d+$/.test(key)).map(([key, c]) => ({ key, col: key.match(/[A-Z]+/)[0], row: Number(key.match(/\d+/)[0]), ...c }));
function at(sheet, col, label, valueCol, nth = 0) {
  const hit = cells(sheet).filter(c => c.row > 6 && c.col === col && c.v === label)[nth]; // rows 1-6 are title and summary cards
  assert.ok(hit, `label ${col}:${label}`);
  return { ...sheet[valueCol + hit.row], row: hit.row };
}
const textOf = sheet => cells(sheet).map(c => c.v).filter(v => typeof v === 'string');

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

test('statement reads top to bottom with live totals, summary cards and rule-derived quantities', () => {
  const b = sample(), copy = structuredClone(b);
  const bytes = buildStatementXLSX(b, [], { ...options, companyName: '예시 상사' });
  const sheets = read(bytes), s = sheets['11월'], rates = sheets['단가 설정'];
  assert.deepEqual(b, copy);
  assert.deepEqual(bytes, buildStatementXLSX(b, [], { ...options, companyName: '예시 상사' }));
  assert.deepEqual(Object.keys(sheets), ['11월', '단가 설정']);
  assert.equal(s.B1.v, '예시 상사 2026년 11월 결산서');
  const xml = new TextDecoder().decode(bytes);
  assert.match(xml, /orientation="portrait" fitToWidth="1" fitToHeight="1"/);
  const sections = textOf(s).filter(v => /^\d\. /.test(v));
  assert.deepEqual(sections, ['1. 딜러별 입금', '2. 수입 · 지출', '3. 통장 대조', '4. 재고금융']);

  const a = at(s, 'B', '가상 A', 'H');
  assert.equal(a.v, 1695000);
  assert.equal(a.f, `SUM(E${a.row}:G${a.row})`);
  assert.equal(at(s, 'B', '가상 A', 'E').v, 600000);
  assert.ok(at(s, 'B', '가상 A', 'E').f, 'buy fee is live');
  assert.equal(at(s, 'B', '가상 A', 'G').v, 800000);
  assert.ok(at(s, 'B', '가상 A', 'G').f, 'yard fee is live');
  assert.equal(at(s, 'B', '가상 A', 'F').f, undefined, 'manual sell fee stays a typed value');
  assert.equal(at(s, 'B', '가상 A', 'F').v, 295000);
  const dealerTotal = at(s, 'B', '합계', 'H');
  assert.equal(dealerTotal.v, 1695000 + 515000);
  assert.match(dealerTotal.f, /^SUM\(H\d+:H\d+\)$/);
  assert.equal(at(s, 'B', '부과 대수', 'C').v, '매입비 13대');
  assert.equal(at(s, 'B', '부과 대수', 'E').v, '매도관리비 14대');
  assert.equal(at(s, 'B', '부과 대수', 'G').v, '마당비 6대');
  assert.equal(at(s, 'B', '마당비 면제 8대', 'C').v, '가상 A 8');
  assert.equal(at(s, 'B', '경차 2대', 'C').v, '가상 A 2');
  assert.equal(at(s, 'B', '매입비 면제 1대', 'C').v, '가상 A 1');
  for (const label of ['마당비 면제 8대', '경차 2대', '매입비 면제 1대']) assert.ok(at(s, 'B', label, 'B').f, `${label} is live`);

  for (const [col, label, value, valueCol = 'E'] of [
    ['B', '수입 합계', 2280000], ['F', '지출 합계', 330000, 'I'], ['B', '순수익 (수입 − 지출)', 1950000],
    ['B', '현금조정 후 정산', 1920000], ['B', '전월 잔액', 5000000], ['B', '이번 달 결산액', 6920000],
    ['B', '통장 총액', 7100000], ['F', '차액 (통장 − 결산)', 180000, 'I'], ['F', '차액 사유 합계', 180000, 'I'],
    ['F', '설명되지 않은 차액', 0, 'I']
  ]) {
    const hit = at(s, col, label, valueCol);
    assert.equal(hit.v, value, label);
    if (label !== '전월 잔액') assert.ok(hit.f, `${label} is live`);
  }
  // Summary cards read the cells below them.
  assert.deepEqual(['B5', 'D5', 'F5', 'H5'].map(key => s[key].v), [2280000, 330000, 1950000, 6920000]);
  assert.ok(['B5', 'D5', 'F5', 'H5'].every(key => s[key].f));
  assert.equal(s.B6.v, '통장 대조 일치');
  // Template category names without amounts are left out.
  assert.ok(!textOf(s).includes('주차비'));
  assert.equal(at(s, 'B', '가상 금융', 'E').v, 0.042);
  assert.equal(at(s, 'B', '가상 금융', 'E').z, '0.0%');
  assert.equal(at(s, 'B', '가상 금융', 'H').v, 480000000);

  assert.equal(rates.B2.v, 5);
  assert.equal(rates.D2.v, 100000);
  assert.equal(rates.J4.v, 5);
  assert.equal(rates.K4.v, 2);
  assert.equal(rates.L4.v, 7);
  assert.match(rates.H4.f, new RegExp(`'11월'!C${a.row}`));
  assert.throws(() => buildStatementXLSX(b, [], { dealerRates: { 'dealer-1': { yardRate: 100 } } }), /부과 대수/);
  const old = read(buildXLSX(b, [], options));
  assert.match(old['단가 설정'].I4.f, /'월정산'!C7/);
  assert.equal(old['월정산'].F7.v, 800000);
});

test('no carry or no bank balance stays unknown, explicit zero and a previous closing of zero are known', () => {
  const b = createBook('2026-11'), prior = createBook('2026-10');
  const unknown = statement(b);
  assert.equal(at(unknown, 'B', '이번 달 결산액', 'E').v, '');
  assert.equal(at(unknown, 'F', '차액 (통장 − 결산)', 'I').v, '');
  assert.equal(at(unknown, 'B', '전월 잔액 (미입력)', 'E').v, undefined);
  assert.equal(unknown.B6.v, '전월 잔액이 없어 결산액을 확정하지 못했습니다');
  b.accounts[0].balance = 0;
  prior.opening = { mode: 'manual', amount: 0 };
  const s = statement(b, [prior]);
  assert.equal(at(s, 'B', '이번 달 결산액', 'E').v, 0);
  assert.equal(at(s, 'B', '통장 총액', 'E').v, 0);
  assert.equal(at(s, 'F', '설명되지 않은 차액', 'I').v, 0);
  const legacy = { ...b, version: 2 };
  delete legacy.rules;
  delete legacy.differenceItems;
  assert.equal(at(statement(legacy, [prior]), 'B', '이번 달 결산액', 'E').v, 0);
});

test('current finance suppresses saved lenders, partial sources do not imply a known remaining limit', () => {
  const b = sample();
  b.finance[2].limit = 600000;
  assert.equal(at(statement(b), 'B', '합계', 'H', 1).v, '');
  const offline = statement(b, [], { inventoryFinance: null });
  assert.equal(at(offline, 'B', '조회 정보 없음', 'F').v, undefined);
  const current = statement(b, [], { inventoryFinance: { key: 'demo', companyId: 'demo', ready: true, limit: 10000, used: 12500, remaining: -2500 } });
  assert.equal(at(current, 'B', '등록 금융사 합계', 'H').v, -2500);
  assert.equal(at(current, 'B', '등록 금융사 합계', 'F').v, 10000);
  assert.ok(!textOf(current).includes('가상 금융'));
});

test('same-name manual shadows stay outside totals, user labels are never formulas', () => {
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
  assert.equal(at(s, 'B', '부과 대수', 'C').v, '매입비 10대');
  assert.equal(at(s, 'B', '부과 대수', 'G').v, '마당비 5대');
  assert.equal(at(s, 'B', '합계', 'H').v, 1695000);
  assert.ok(textOf(s).some(v => /제외.*\n미확정/s.test(v)));
  for (const label of ['=1+1', '=SUM(A1:A3)', '사유 · +5 <&>']) {
    const hit = cells(s).find(c => c.v === label);
    assert.ok(hit, label);
    assert.equal(hit.f, undefined);
    assert.equal(hit.t, 's');
  }
});

test('overflow grows each block in order with no overlapping merges', () => {
  const b = createBook('2026-11');
  b.opening = { mode: 'manual', amount: 1 };
  for (const [group, count, field] of [['dealers', 50, 'sellFee'], ['expenses', 200, 'amount'], ['revenues', 200, 'amount'],
    ['adjustments', 50, 'amount'], ['accounts', 30, 'balance'], ['finance', 30, 'used'], ['differenceItems', 50, 'amount']]) {
    b[group] = Array.from({ length: count }, (_, i) => ({ ...b[group][0], id: group + i, [field]: i + 1 }));
  }
  const s = statement(b), total = calculate(b);
  assert.equal(at(s, 'B', '합계', 'H').v, 1275);
  for (const [col, label, valueCol, value] of [['B', '수입 합계', 'E', total.income], ['F', '지출 합계', 'I', total.expense],
    ['B', '순수익 (수입 − 지출)', 'E', total.operatingNet], ['B', '현금조정 후 정산', 'E', total.cashNet], ['B', '이번 달 결산액', 'E', total.closing],
    ['F', '차액 (통장 − 결산)', 'I', total.bankDifference], ['F', '차액 사유 합계', 'I', total.differenceExplained],
    ['F', '설명되지 않은 차액', 'I', total.differenceRemaining]]) assert.equal(at(s, col, label, valueCol).v, value, label);
  const order = ['1. 딜러별 입금', '2. 수입 · 지출', '3. 통장 대조', '4. 재고금융'].map(label => cells(s).find(c => c.v === label).row);
  assert.deepEqual(order, [...order].sort((x, y) => x - y));
  const seen = new Set();
  for (const { s: start, e: end } of s['!merges']) for (let r = start.r; r <= end.r; r++) for (let c = start.c; c <= end.c; c++) {
    const addr = XLSX.utils.encode_cell({ r, c });
    assert.ok(!seen.has(addr), addr);
    seen.add(addr);
  }
});

test('large amounts get room instead of ####: amounts never wrap, columns fit bold totals, page is centred', () => {
  const b = createBook('2026-11');
  b.dealers = b.dealers.map((row, i) => ({ ...row, name: `가상 딜러 ${i + 1}`, buyCount: 9, sellCount: 9, buyFee: 1234567, sellFee: 2345678, yardFee: 3456789 }));
  b.expenses = b.expenses.map((row, i) => ({ ...row, amount: 987654 * (i + 1) }));
  b.opening = { mode: 'manual', amount: 99999999 };
  b.accounts[0].balance = 123756789;
  b.accounts[1].balance = 0;
  b.differenceItems[0] = { id: 'a', label: '가상 사유', amount: 1234 };
  b.finance[0] = { id: 'f', label: '가상 금융', limit: 1500000000, used: 1069165000, rate: 3.9 };
  const bytes = buildStatementXLSX(b), xml = new TextDecoder().decode(bytes);
  assert.match(xml, /<printOptions horizontalCentered="1"\/>/);
  const sheet = XLSX.read(bytes.slice(), { type: 'array', cellStyles: true }).Sheets['11월'];
  const widths = sheet['!cols'].map(col => col.wch ?? col.width);
  const merges = sheet['!merges'] || [];
  for (const c of cells(sheet)) {
    if (typeof c.v !== 'number' || c.z === '0.0%') continue;
    const index = XLSX.utils.decode_col(c.col), merge = merges.find(m => m.s.r === c.row - 1 && m.s.c === index);
    const room = widths.slice(index, (merge ? merge.e.c : index) + 1).reduce((a, w) => a + w, 0);
    const bold = c.row === 5 ? 1.55 : 1.15;
    assert.ok(room >= Math.abs(c.v).toLocaleString('en-US').length * bold + 2, `${c.key} ${c.v} fits ${room}`);
  }
  // Amount styles shrink rather than wrap and carry no indent.
  const styles = xml.slice(xml.indexOf('<cellXfs'), xml.indexOf('</cellXfs>'));
  const xfs = styles.match(/<xf [^>]*>.*?<\/xf>/g);
  for (const id of [19, 21, 23]) {
    assert.match(xfs[id], /shrinkToFit="1"/, `xf ${id}`);
    assert.doesNotMatch(xfs[id], /wrapText|indent/, `xf ${id}`);
  }
});

test('exemption and light-car lines stay as live formulas at zero when the detailed rate sheet exists', () => {
  const b = createBook('2026-11');
  b.rules.yard = { mode: 'rate', monthlyCap: 5, lightRate: 100000 };
  Object.assign(b.dealers[0], { name: '가상 A', buyCount: 11, sellCount: 3, buyExempt: 0, yardExempt: 0, lightCount: 0, buyFee: 660000, sellFee: 0, yardFee: 600000 });
  const s = statement(b, [], { dealerRates: { 'dealer-1': { buyRate: 60000, sellRate: 0, yardRate: 200000 } } });
  for (const label of ['마당비 면제 0대', '경차 0대', '매입비 면제 0대']) {
    const line = at(s, 'B', label, 'B');
    assert.match(line.f, /'단가 설정'!/, label);
    assert.match(at(s, 'B', label, 'C').f, /'단가 설정'!/, label);
  }
  // Without detail (no rules, no exemptions) zero lines stay hidden.
  const plain = createBook('2026-11');
  Object.assign(plain.dealers[0], { name: '가상 A', buyCount: 1, buyFee: 1 });
  assert.ok(!textOf(statement(plain)).some(v => /면제|경차 /.test(v)));
});

test('names typed without amounts are kept, untouched template categories are left out', () => {
  const b = createBook('2026-11');
  b.revenues[0].description = '가상 수입명';
  b.expenses[2].label = '가상 지출명';
  b.adjustments[0].label = '가상 조정명';
  b.accounts[2].label = '가상 통장명';
  b.differenceItems[0].label = '가상 사유명';
  const text = textOf(statement(b));
  for (const name of ['가상 수입명', '가상 지출명', '현금조정 · 가상 조정명', '가상 통장명', '사유 · 가상 사유명']) assert.ok(text.includes(name), name);
  for (const name of ['주차비', '통신비', '법인통장', '매입비통장']) assert.ok(!text.includes(name), name);
});

test('the carry label follows its amount cell: blank is 미입력, zero and negatives are known', () => {
  for (const [opening, label] of [[null, '전월 잔액 (미입력)'], [0, '전월 잔액'], [-5000, '전월 잔액'], [1200000, '전월 잔액']]) {
    const b = createBook('2026-11');
    b.opening = opening === null ? { mode: 'manual', amount: null } : { mode: 'manual', amount: opening };
    const s = statement(b), hit = at(s, 'B', label, 'B');
    assert.equal(hit.f, `IF(ISNUMBER(E${hit.row}),"전월 잔액","전월 잔액 (미입력)")`, String(opening));
    assert.equal(at(s, 'B', label, 'E').v ?? null, opening);
  }
});

test('with no dealers the placeholder row is empty but sums fees typed into it later', () => {
  const b = createBook('2026-11');
  b.opening = { mode: 'manual', amount: 0 };
  b.accounts[0].balance = 360000;
  const s = statement(b);
  const total = at(s, 'B', '합계', 'H'), placeholder = total.row - 1;
  const cell = s[`H${placeholder}`];
  assert.equal(cell.f, `IF(COUNT(E${placeholder}:G${placeholder})=0,"",SUM(E${placeholder}:G${placeholder}))`);
  assert.equal(cell.v, '');
  assert.equal(total.f, `SUM(H${placeholder}:H${placeholder})`);
  assert.equal(total.v, 0);
  assert.equal(at(s, 'F', '차액 (통장 − 결산)', 'I').v, 360000);
});
