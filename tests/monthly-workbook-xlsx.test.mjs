import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBook, calculate } from '../assets/monthly-workbook-model.js';
import { buildXLSX } from '../assets/monthly-workbook-xlsx.js';

const require = createRequire(import.meta.url);
const XLSX = require('../assets/vendor/sheetjs-0.20.3/xlsx.full.min.js');
const decode = new TextDecoder('utf-8', { fatal: true });
function parts(bytes) {
  const files = new Map(), view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  while (view.getUint32(offset, true) === 0x04034B50) {
    assert.equal(view.getUint16(offset + 8, true), 0, 'ZIP entries use the stored method');
    const length = view.getUint32(offset + 18, true), nameLength = view.getUint16(offset + 26, true), extraLength = view.getUint16(offset + 28, true);
    const start = offset + 30 + nameLength + extraLength;
    const name = decode.decode(bytes.subarray(offset + 30, offset + 30 + nameLength));
    assert(!files.has(name), 'ZIP paths are unique');
    files.set(name, decode.decode(bytes.subarray(start, start + length)));
    offset = start + length;
  }
  assert.equal(view.getUint32(offset, true), 0x02014B50, 'central directory follows local entries');
  assert.equal(view.getUint32(bytes.length - 22, true), 0x06054B50, 'ZIP has its end record');
  return files;
}
function read(bytes) { return XLSX.read(bytes, { type: 'array', cellStyles: true, cellNF: true, sheetStubs: true }); }
const sheetOf = bytes => read(bytes).Sheets['월정산'];
function textRow(sheet, label) {
  const entry = Object.entries(sheet).find(([key, item]) => /^[A-H][0-9]+$/.test(key) && item.v === label);
  assert(entry, `Missing text: ${label}`);
  return Number(entry[0].slice(1));
}
function formulaAt(sheet, address, formula, value) {
  assert.equal(sheet[address]?.f, formula, address + ' formula');
  assert.equal(sheet[address]?.v, value, address + ' cached result');
  assert.equal(sheet[address]?.t, 'n', address + ' numeric type');
}
function validatePackage(bytes) {
  // Independent standard-library readers verify CRCs, XML, package relationships,
  // style indexes, and merged ranges for every worksheet.
  const temporary = mkdtempSync(join(tmpdir(), 'monthly-xlsx-test-'));
  let check;
  try {
    const path = join(temporary, 'validation.xlsx');
    writeFileSync(path, bytes);
    check = spawnSync('python3', ['-c', `import sys,zipfile,posixpath,xml.etree.ElementTree as E
z=zipfile.ZipFile(sys.argv[1])
assert z.testzip() is None
docs={n:E.fromstring(z.read(n)) for n in z.namelist()}
ns={'s':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
for name,doc in docs.items():
 if name.endswith('.rels'):
  base='' if name=='_rels/.rels' else posixpath.dirname(posixpath.dirname(name))
  for rel in doc:
   assert rel.attrib.get('TargetMode')!='External'
   assert posixpath.normpath(posixpath.join(base,rel.attrib['Target'])) in docs
styles=docs['xl/styles.xml'].find('s:cellXfs',ns)
assert int(styles.attrib['count'])==len(styles)
for name,sheet in docs.items():
 if not name.startswith('xl/worksheets/'): continue
 for c in sheet.findall('.//s:c',ns): assert 0<=int(c.attrib['s'])<len(styles)
 merges=sheet.find('s:mergeCells',ns)
 assert int(merges.attrib['count'])==len(merges)
 assert len({m.attrib['ref'] for m in merges})==len(merges)
print('valid ZIP/XML/styles/relationships')`, path], { encoding: 'utf8', timeout: 10000, stdio: ['ignore', 'pipe', 'pipe'] });
  } finally { rmSync(temporary, { recursive: true, force: true }); }
  assert.equal(check.status, 0, check.stderr || check.error?.message);
  assert.match(check.stdout, /valid ZIP\/XML/);
}
function example() {
  const prior = createBook('2026-10'); prior.opening = { mode: 'manual', amount: 300 };
  const book = createBook('2026-11');
  Object.assign(book.dealers[0], { name: '검증 담당자', buyCount: 2, sellCount: 3, buyFee: 1200000, sellFee: -20000, yardFee: 300000, memo: '검증용 기타' });
  Object.assign(book.dealers[1], { name: '추가 담당자', buyCount: 0, buyFee: 0, sellFee: 700000 });
  Object.assign(book.revenues[0], { description: '검증 수익', amount: 80000, memo: '수익 기타' });
  Object.assign(book.revenues[1], { description: '수익 반환', amount: -20000 });
  Object.assign(book.expenses[0], { amount: 250000, memo: '지출 기타' });
  Object.assign(book.expenses[1], { amount: -10000 });
  Object.assign(book.adjustments[0], { label: '숨김 현금 조정', amount: -12345 });
  Object.assign(book.accounts[0], { label: '숨김 계좌', balance: 987654 });
  Object.assign(book.finance[0], { label: '숨김 금융', limit: 1000000, used: 500000 });
  Object.assign(book.receivables[0], { label: '숨김 보조 기록', amount: 999999, note: '숨김 보조 메모' });
  book.note = '숨김 월 메모';
  return { book, prior };
}

test('XLSX is a deterministic pure ZIP workbook with valid XML, relationships and CRCs', () => {
  const { book, prior } = example();
  book.dealers[0].memo = 'XML 검증 <&> 😀\n_x0041_\u0001\ud800';
  const before = structuredClone({ book, prior });
  const bytes = buildXLSX(book, [prior], { companyName: '검증 상사' });
  assert(bytes instanceof Uint8Array);
  assert.deepEqual(bytes, buildXLSX(book, [prior], { companyName: '검증 상사' }));
  assert.deepEqual({ book, prior }, before);
  const files = parts(bytes);
  assert.deepEqual([...files.keys()], ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/worksheets/sheet1.xml']);
  validatePackage(bytes);
  assert.deepEqual(read(bytes).SheetNames, ['월정산']);
});

test('all three tables and the lower settlement summary use canonical cached formulas', () => {
  const { book, prior } = example(), total = calculate(book, [prior]), bytes = buildXLSX(book, [prior]), sheet = sheetOf(bytes);
  formulaAt(sheet, 'G7', 'IF(COUNT(D7:F7)=0,"",SUM(D7:F7))', 1480000);
  formulaAt(sheet, 'G8', 'IF(COUNT(D8:F8)=0,"",SUM(D8:F8))', 700000);
  const dealerTotal = 7 + book.dealers.length;
  for (const [column, key] of [['B', 'buyCount'], ['C', 'sellCount'], ['D', 'buyFee'], ['E', 'sellFee'], ['F', 'yardFee'], ['G', 'dealerIncome']]) {
    formulaAt(sheet, column + dealerTotal, `SUM(${column}7:${column}${dealerTotal - 1})`, total[key]);
  }
  const revenueHeader = textRow(sheet, '운영수익 · 딜러별 입금 외 추가 수입') + 1;
  const revenueTotal = revenueHeader + 1 + book.revenues.length;
  const expenseHeader = textRow(sheet, '운영지출') + 1, expenseTotal = expenseHeader + 1 + book.expenses.length;
  formulaAt(sheet, 'D' + revenueTotal, `SUM(D${revenueHeader + 1}:D${revenueTotal - 1})`, total.revenueIncome);
  formulaAt(sheet, 'D' + expenseTotal, `SUM(D${expenseHeader + 1}:D${expenseTotal - 1})`, total.expense);
  const summary = textRow(sheet, '정산 요약');
  formulaAt(sheet, 'G' + (summary + 1), `G${dealerTotal}`, total.dealerIncome);
  formulaAt(sheet, 'G' + (summary + 2), `D${revenueTotal}`, total.revenueIncome);
  formulaAt(sheet, 'G' + (summary + 3), `SUM(G${summary + 1}:G${summary + 2})`, total.income);
  formulaAt(sheet, 'G' + (summary + 4), `D${expenseTotal}`, total.expense);
  formulaAt(sheet, 'G' + (summary + 5), `G${summary + 3}-G${summary + 4}`, total.operatingNet);
  assert.equal(sheet['G' + (summary + 5)].v, total.cashNet + 12345, 'legacy cash adjustment is excluded from settlement');
  for (const label of ['숨김 현금 조정', '숨김 계좌', '숨김 금융', '숨김 보조 기록', '숨김 보조 메모', '숨김 월 메모']) {
    assert.equal([...parts(bytes).values()].some(source => source.includes(label)), false, label);
  }
  const wb = read(bytes);
  assert.equal(wb.Workbook.CalcPr.calcMode, 'auto');
  assert.equal(wb.Workbook.CalcPr.fullCalcOnLoad, '1');
  assert.equal(wb.Workbook.CalcPr.forceFullCalc, '1');
});

test('unfilled numeric inputs remain blank, explicit zero and negative exact amounts remain numeric', () => {
  const book = createBook('2026-11');
  book.dealers[0].buyFee = 0; book.dealers[0].buyCount = 0;
  book.dealers[1].buyFee = 999999999999; book.dealers[1].sellFee = -999999999998;
  book.revenues[0].amount = -999999999999; book.expenses[0].amount = -999999999998;
  const sheet = sheetOf(buildXLSX(book));
  assert.equal(sheet.B7.t, 'n'); assert.equal(sheet.B7.v, 0);
  assert.equal(sheet.D7.t, 'n'); assert.equal(sheet.D7.v, 0);
  assert.equal(sheet.E7.t, 'z'); assert.equal(sheet.E7.v, undefined);
  formulaAt(sheet, 'G7', 'IF(COUNT(D7:F7)=0,"",SUM(D7:F7))', 0);
  formulaAt(sheet, 'G8', 'IF(COUNT(D8:F8)=0,"",SUM(D8:F8))', 1);
  assert.equal(sheet.D8.v, 999999999999); assert.equal(sheet.E8.v, -999999999998);
  assert.equal(sheet.G9.f, 'IF(COUNT(D9:F9)=0,"",SUM(D9:F9))');
  assert.equal(sheet.G9.v, ''); assert.equal(sheet.G9.t, 's');
  const revenueRow = textRow(sheet, '운영수익 · 딜러별 입금 외 추가 수입') + 2;
  const expenseRow = textRow(sheet, '운영지출') + 2;
  assert.equal(sheet['D' + revenueRow].v, -999999999999);
  assert.equal(sheet['D' + expenseRow].v, -999999999998);
  const finalRow = textRow(sheet, '최종 정산 (수입 합계 - 운영지출)');
  assert.equal(sheet['G' + finalRow].v, 0);
  assert.equal(sheet.D8.z, '#,##0;[Red]-#,##0;0');
});

test('Unicode, duplicate custom headers, multiline memos and formula-looking text round-trip as strings', () => {
  const book = createBook('2026-11');
  for (const labels of Object.values(book.columnLabels)) for (const key of Object.keys(labels)) labels[key] = '=같은 열 <&>'; // Duplicate names are valid in the input model.
  const name = '=HYPERLINK("https://example.invalid","검증")';
  const memo = '+SUM(1,2)\n한글 😀 & < > " \'\t줄\r\n_x0041_\u0001\ud800';
  book.dealers[0].name = name; book.dealers[0].memo = memo;
  book.revenues[0].description = '@SUM(1,1)'; book.revenues[0].memo = '-1+2';
  book.expenses[0].label = '=WEBSERVICE("https://example.invalid")'; book.expenses[0].memo = '\t=1+1';
  const bytes = buildXLSX(book, [], { companyName: '=상사 <&> 😀' }), sheet = sheetOf(bytes);
  assert.equal(sheet.A6.v, '=같은 열 <&>'); assert.equal(sheet.B6.v, '=같은 열 <&>');
  // SheetJS normalizes CRLF for display; the OOXML still preserves the CR token.
  const displayedMemo = memo.replace(/\r\n/g, '\n');
  assert.equal(sheet.A7.v, name); assert.equal(sheet.H7.v, displayedMemo);
  for (const value of [name, displayedMemo, '@SUM(1,1)', '-1+2', '=WEBSERVICE("https://example.invalid")', '=1+1']) {
    const found = Object.values(sheet).find(item => item?.v === value);
    assert(found, value); assert.equal(found.t, 's'); assert.equal(found.f, undefined);
  }
  assert.equal(sheet.A2.v, '상사: =상사 <&> 😀 · 단위: 원 / 대수');
  const xml = parts(bytes).get('xl/worksheets/sheet1.xml');
  assert(xml.includes('_x005F_x0041_')); assert(xml.includes('_x0001_')); assert(xml.includes('_x000D_')); assert(xml.includes('_xD800_')); assert(xml.includes('&lt;&amp;&gt;'));
  assert.equal(/<hyperlink|<externalLink|<tablePart/.test(xml), false);
});

test('sky-blue styles, borders, merged layouts, widths, frozen headers and A4 landscape are present', () => {
  const bytes = buildXLSX(createBook('2026-11')), files = parts(bytes), styles = files.get('xl/styles.xml'), xml = files.get('xl/worksheets/sheet1.xml');
  assert.match(styles, /fgColor rgb="FFCDEFFC"/); assert.match(styles, /fgColor rgb="FFE0F2FE"/);
  assert.match(styles, /<left style="thin">/); assert.match(styles, /<left style="medium">/);
  assert.match(styles, /wrapText="1"/); assert.match(styles, /formatCode="#,##0;\[Red\]-#,##0;0"/);
  assert.match(xml, /<pane ySplit="6" topLeftCell="A7" activePane="bottomLeft" state="frozen"\/>/);
  assert.match(xml, /showGridLines="0"/); assert.equal((xml.match(/<col min=/g) || []).length, 8);
  assert.match(xml, /<pageSetUpPr fitToPage="1"\/>/);
  assert.match(xml, /paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/);
  assert.match(files.get('xl/workbook.xml'), /name="_xlnm.Print_Area"/);
  const sheet = sheetOf(bytes);
  assert.equal(sheet.A6.s.fgColor.rgb, 'E0F2FE');
  assert.equal(sheet['!cols'][7].width, 42);
  assert(sheet['!merges'].some(merge => merge.s.r === 0 && merge.e.r === 0 && merge.e.c === 7));
  assert(sheet['!merges'].some(merge => merge.s.c === 5 && merge.e.c === 7), 'operating memo spans the final columns');
  const long = createBook('2026-11');
  long.columnLabels.dealers.buyCount = '가'.repeat(40); long.dealers[0].memo = '나'.repeat(500);
  const longXML = parts(buildXLSX(long)).get('xl/worksheets/sheet1.xml');
  assert(Number(longXML.match(/<row r="6" ht="([0-9]+)"/)[1]) >= 128, 'narrow custom headers have room to wrap');
  assert(Number(longXML.match(/<row r="7" ht="([0-9]+)"/)[1]) >= 383, 'long Korean dealer memos have room to wrap');
});

test('empty sections, legacy v1 records and the maximum supported rows export without mutation or truncation', () => {
  const empty = createBook('2026-11');
  for (const group of ['dealers', 'revenues', 'expenses']) empty[group] = [];
  const emptySheet = sheetOf(buildXLSX(empty));
  const sums = Object.values(emptySheet).filter(cell => cell?.f === 'SUM(0)');
  assert.equal(sums.length, 8); assert(sums.every(cell => cell.v === 0));
  const legacy = createBook('2026-11'); legacy.version = 1; delete legacy.columnLabels; delete legacy.revenues;
  for (const entry of [...legacy.dealers, ...legacy.expenses]) delete entry.memo;
  legacy.dealers[0].buyFee = 12; legacy.expenses[0].amount = 5;
  const before = structuredClone(legacy), legacySheet = sheetOf(buildXLSX(legacy));
  assert.equal(legacySheet.A6.v, '성명'); assert.deepEqual(legacy, before);
  assert.equal(legacySheet['G' + textRow(legacySheet, '최종 정산 (수입 합계 - 운영지출)')].v, 7);
  const maximum = createBook('2026-11');
  maximum.dealers = Array.from({ length: 50 }, (_, i) => ({ ...maximum.dealers[0], id: 'd' + i, name: '담당 ' + i, buyFee: 999999999999 }));
  maximum.revenues = Array.from({ length: 200 }, (_, i) => ({ ...maximum.revenues[0], id: 'r' + i, description: '수익 ' + i, amount: -999999999999 }));
  maximum.expenses = Array.from({ length: 200 }, (_, i) => ({ ...maximum.expenses[0], id: 'e' + i, label: '지출 ' + i, amount: 999999999999, memo: i === 199 ? '가'.repeat(500) : '' }));
  const maxSheet = sheetOf(buildXLSX(maximum));
  for (const text of ['담당 49', '수익 199', '지출 199', '가'.repeat(500)]) textRow(maxSheet, text);
  assert.equal(maxSheet['G' + textRow(maxSheet, '최종 정산 (수입 합계 - 운영지출)')].v, calculate(maximum).operatingNet);
});

test('confirmed per-car rates produce cross-sheet formulas with yard fees based on sold vehicles', () => {
  const book = createBook('2026-11');
  Object.assign(book.dealers[0], { id: 'member:11111111-1111-4111-8111-111111111111', name: '동명 담당자', buyCount: 2, sellCount: 5, buyFee: 200000, sellFee: 150000, yardFee: 100000 });
  Object.assign(book.dealers[1], { id: 'member:22222222-2222-4222-8222-222222222222', name: '동명 담당자', buyCount: 3, sellCount: 4, buyFee: 3000, sellFee: -700, yardFee: 0 });
  const dealerRates = {
    [book.dealers[1].id]: { buyRate: 1000, sellRate: null, yardRate: 0 },
    [book.dealers[0].id]: { buyRate: 100000, sellRate: 30000, yardRate: 20000 }
  };
  const before = structuredClone({ book, dealerRates }), bytes = buildXLSX(book, [], { dealerRates }), wb = read(bytes);
  assert.deepEqual(wb.SheetNames, ['월정산', '단가 설정']);
  const main = wb.Sheets['월정산'], rates = wb.Sheets['단가 설정'];
  formulaAt(main, 'D7', 'IF(COUNT(B7,\'단가 설정\'!$B$4)=2,B7*\'단가 설정\'!$B$4,"")', 200000);
  formulaAt(main, 'E7', 'IF(COUNT(C7,\'단가 설정\'!$C$4)=2,C7*\'단가 설정\'!$C$4,"")', 150000);
  formulaAt(main, 'F7', 'IF(COUNT(C7,\'단가 설정\'!$D$4)=2,C7*\'단가 설정\'!$D$4,"")', 100000);
  formulaAt(main, 'D8', 'IF(COUNT(B8,\'단가 설정\'!$B$5)=2,B8*\'단가 설정\'!$B$5,"")', 3000);
  formulaAt(main, 'F8', 'IF(COUNT(C8,\'단가 설정\'!$D$5)=2,C8*\'단가 설정\'!$D$5,"")', 0);
  assert.equal(main.E8.f, undefined); assert.equal(main.E8.v, -700, 'manual fees stay numeric');
  assert.equal(rates.A4.v, '동명 담당자'); assert.equal(rates.A5.v, '동명 담당자');
  assert.deepEqual([rates.B4.v, rates.C4.v, rates.D4.v], [100000, 30000, 20000]);
  assert.deepEqual([rates.B5.v, rates.C5.t, rates.D5.v], [1000, 'z', 0]);
  assert.equal(rates.A3.s.fgColor.rgb, 'E0F2FE'); assert.equal(rates['!cols'][1].width, 22);
  const files = parts(bytes), settingXML = files.get('xl/worksheets/sheet2.xml');
  assert.match(settingXML, /ySplit="3" topLeftCell="A4"/);
  assert.match(settingXML, /paperSize="9" orientation="landscape"/);
  assert.match(files.get('xl/workbook.xml'), /localSheetId="1">&apos;|localSheetId="1">'단가 설정'/);
  for (const id of book.dealers.slice(0, 2).map(entry => entry.id)) assert.equal([...files.values()].some(source => source.includes(id)), false, 'row identifiers are not exported');
  const finalRow = textRow(main, '최종 정산 (수입 합계 - 운영지출)');
  assert.equal(main['G' + finalRow].v, calculate(book).operatingNet);
  assert.equal(wb.Workbook.CalcPr.fullCalcOnLoad, '1', 'editing counts or rates in Excel recalculates cross-sheet formulas');
  assert.deepEqual({ book, dealerRates }, before);
  validatePackage(bytes);
});

test('rate formulas retain missing quantities as blank and distinguish explicit zero quantities or rates', () => {
  const book = createBook('2026-11');
  Object.assign(book.dealers[0], { buyCount: null, buyFee: null, sellCount: 0, sellFee: 0, yardFee: 0 });
  Object.assign(book.dealers[1], { buyCount: 8, buyFee: 0, sellFee: 345, yardFee: null });
  const dealerRates = {
    [book.dealers[0].id]: { buyRate: 20, sellRate: 30, yardRate: 40 },
    [book.dealers[1].id]: { buyRate: 0, sellRate: null, yardRate: null }
  };
  const wb = read(buildXLSX(book, [], { dealerRates })), main = wb.Sheets['월정산'];
  assert.equal(main.D7.t, 's'); assert.equal(main.D7.v, '');
  assert.equal(main.D7.f, 'IF(COUNT(B7,\'단가 설정\'!$B$4)=2,B7*\'단가 설정\'!$B$4,"")');
  assert.equal(main.B7.t, 'z');
  for (const address of ['E7', 'F7', 'D8']) { assert.equal(main[address].t, 'n'); assert.equal(main[address].v, 0); assert(main[address].f); }
  assert.equal(main.E8.f, undefined); assert.equal(main.E8.v, 345);
  assert.equal(main.F8.f, undefined); assert.equal(main.F8.t, 'z');
  for (const dealerRates of [{}, { [book.dealers[1].id]: { buyRate: null, sellRate: null, yardRate: null } }])
    assert.deepEqual(read(buildXLSX(book, [], { dealerRates })).SheetNames, ['월정산']);
});

test('inconsistent, invalid, unknown and oversized rate mappings stop export rather than cache incorrect amounts', () => {
  const base = createBook('2026-11');
  Object.assign(base.dealers[0], { buyCount: 2, sellCount: 5, buyFee: 100, sellFee: 150, yardFee: 200 });
  const id = base.dealers[0].id;
  for (const dealerRates of [
    null, [], new Map(), { unknown: { buyRate: 50 } }, { [id]: null }, { [id]: { arbitrary: 1 } },
    { [id]: { buyRate: '50' } }, { [id]: { buyRate: -50 } }, { [id]: { buyRate: 0.5 } },
    { [id]: { buyRate: NaN } }, { [id]: { buyRate: Infinity } }, { [id]: { buyRate: 1000000000000 } },
    { [id]: { buyRate: 49 } }, { [id]: { sellRate: 29 } }, { [id]: { yardRate: 99 } }, { [id]: { buyRate: 999999999999 } }
  ]) assert.throws(() => buildXLSX(base, [], { dealerRates }), error => error?.code === 'INVALID_DATA');
  const missingCount = structuredClone(base); missingCount.dealers[0].buyCount = null;
  assert.throws(() => buildXLSX(missingCount, [], { dealerRates: { [id]: { buyRate: 50 } } }), error => error?.code === 'INVALID_DATA');
  const unfilledFee = structuredClone(base); unfilledFee.dealers[0].buyFee = null;
  assert.throws(() => buildXLSX(unfilledFee, [], { dealerRates: { [id]: { buyRate: 50 } } }), error => error?.code === 'INVALID_DATA');
});

test('source-status header notes remain visible typed text without moving the main table or frozen header', () => {
  const note = '=등록 딜러 <&> 정보를 확인하지 못했습니다.\n기존 입력을 유지했습니다. 😀';
  const bytes = buildXLSX(createBook('2026-11'), [], { note }), main = sheetOf(bytes), xml = parts(bytes).get('xl/worksheets/sheet1.xml');
  assert.equal(main.A3.v, '빈 금액 칸은 미입력이며, 0은 입력한 금액입니다.\n' + note);
  assert.equal(main.A3.t, 's'); assert.equal(main.A3.f, undefined);
  assert.equal(main.A5.v, '딜러별 입금'); assert.equal(main.A6.v, '성명');
  assert.match(xml, /ySplit="6" topLeftCell="A7"/);
  assert(Number(xml.match(/<row r="3" ht="([0-9]+)"/)[1]) >= 53);
});

test('invalid input prevents export and the module remains independent of downloads and vendor libraries', async () => {
  const invalid = createBook('2026-11'); invalid.revenues[0].amount = 0.5;
  assert.throws(() => buildXLSX(invalid), error => error?.code === 'INVALID_DATA');
  const invalidHeader = createBook('2026-11'); invalidHeader.columnLabels.expenses.memo = '';
  assert.throws(() => buildXLSX(invalidHeader), error => error?.code === 'INVALID_DATA');
  const source = await readFile(new URL('../assets/monthly-workbook-xlsx.js', import.meta.url), 'utf8');
  assert.equal(/\b(?:document|window|fetch|localStorage|sessionStorage)\b|xlsx\.full|createObjectURL|\.download\b/.test(source), false);
});
