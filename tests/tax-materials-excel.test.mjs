import test from 'node:test';
import assert from 'node:assert/strict';
import xlsx from '../assets/vendor/sheetjs-0.20.3/xlsx.full.min.js';
import { prepareTaxExcel } from '../assets/tax-materials-excel.js';
import synthetic from './synthetic-resident-number.cjs';

const make = await prepareTaxExcel();
const no = synthetic.syntheticResidentNumber('040315', '300000').replace('-', '');
const other = synthetic.syntheticResidentNumber('040315', '400000').replace('-', '');
const purchase = {
  doc: '영수증', code: '00001', no, name: '예시', count: 1, model: '가상 차', qty: 1, plate: '00가0000',
  vin: 'TEST0000000000001', price: 25000000, date: '2026-12-03', review: true
};
const pay = { month: '2026-12', name: '동명', no, amount: 100000 };
async function read(kind, rows) {
  const blob = make(kind, rows);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  assert.equal(blob.type, kind === 'purchase' ? 'application/vnd.ms-excel' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  assert.deepEqual([...bytes.slice(0, 4)], kind === 'purchase' ? [208, 207, 17, 224] : [80, 75, 3, 4]);
  const book = xlsx.read(bytes, {type:'array', cellFormula:true});
  assert.equal(book.SheetNames.length, 1);
  return book.Sheets[book.SheetNames[0]];
}

test('purchase Excel 97-2003 keeps the form header, data starts at row 10 and identifiers stay text', async () => {
  const sheet = await read('purchase', [purchase, {...purchase, doc:'계산서', code:'', no:'0012345678', price:999999999999999}]);
  assert.equal(sheet['!ref'], 'A1:L11');
  const data = xlsx.utils.sheet_to_json(sheet, {header:1, blankrows:true});
  assert.deepEqual(data[0], ['거래구분','거래처코드','사업자/주민번호','공급자명','건수','품명','수량','차량번호','차대번호','취득금액','취득일자']);
  assert.deepEqual(data[0], data[8]);
  assert.equal(data[7][0], '↓10번째 행부터 입력하세요');
  assert.deepEqual(data[2].slice(0,11), ['Y','N','Y','N','Y','N','N','N','N','Y','N']);
  assert.deepEqual(data[9], ['1','00001',no,'예시',1,'가상 차',1,'00가0000',purchase.vin,25000000,20261203]);
  assert.equal(sheet.A11.v, '2');
  assert.equal(sheet.C11.v, '0012345678');
  assert.equal(sheet.J11.v, 999999999999999);
  assert.equal(sheet.C10.t, 's');
  assert.equal(sheet.J10.t, 'n');
});

test('no unreviewed, excluded, incomplete or malformed purchase is silently exported', () => {
  for (const bad of [{doc:'세금계산서'}, {review:false}, {review:'false'}, {no:'***'}, {no:1234567890}, {name:' '},
    {model:''}, {date:'2026-02-29'}, {price:-1}, {price:1e15}, {price:1.4}, {count:2}, {qty:0}, {code:'ABC'}, {vin:''}]) {
    assert.throws(() => make('purchase', [purchase, {...purchase, ...bad}]));
  }
  assert.throws(() => make('purchase', new Array(65528).fill(purchase)), /기간/);
  assert.throws(() => make('expense', []));
  assert.throws(() => make('other', [purchase]));
});

test('payroll groups on the verified number only and totals gross payments once', async () => {
  const s = await read('payroll', [pay, {...pay, amount:20000}, {...pay, no:other, amount:45000}]);
  assert.equal(s['!ref'], 'A1:D4');
  assert.equal(s.C2.v, no);
  assert.equal(s.C3.v, other);
  assert.equal(s.D2.v, 120000);
  assert.equal(s.D3.v, 45000);
  assert.equal(s.D4.v, 165000);
  assert.equal(s.D4.f, 'SUBTOTAL(9,D2:D3)');
  assert.equal(s['!autofilter'].ref, 'A1:D3');
  for (const bad of [{month:'2026-13'}, {name:'다른 이름'}, {no:''}, {no:'0012345678'}, {amount:0}]) {
    assert.throws(() => make('payroll', [pay, {...pay, ...bad}]));
  }
});

test('half-year payroll keeps each payment month separate for the same person', async () => {
  const s = await read('payroll', [pay, {...pay, month:'2026-11', amount:40000}, {...pay, amount:5000}]);
  assert.deepEqual([s.A2.v, s.A3.v, s.D2.v, s.D3.v, s.D4.v], ['2026-11','2026-12',40000,105000,145000]);
  assert.throws(() => make('payroll', [pay, {...pay, month:'2026-11', name:'다른 이름'}]));
});

test('expenses retain proof, signed adjustments and missing dates without importing private fields', async () => {
  const row = {plate:purchase.plate, model:purchase.model, dealer:'담당', date:'2026-01-01', item:'수리',
    vendor:'=1+1', amount:45000, proof:'이체내역만', no, memo:'private'};
  const s = await read('expense', [row, {...row, date:'', amount:-5000, proof:''}]);
  assert.equal(s.F2.t, 's');
  assert.equal(s.F2.v, '=1+1');
  assert.equal(s.F2.f, undefined);
  assert.equal(s.D3.v, '일자 미확인');
  assert.equal(s.H2.v, '이체내역만');
  assert.equal(s.H3.v, '미확인');
  assert.equal(s.G4.v, 40000);
  assert.equal(s.G4.f, 'SUBTOTAL(9,G2:G3)');
  assert.ok(!JSON.stringify(s).includes(no));
  assert.ok(!JSON.stringify(s).includes('private'));
  assert.throws(() => make('expense', [{...row, amount:NaN}]));
});

test('large purchase lists retain all rows without clipping and text cannot form a formula', async () => {
  const rows = Array.from({length:2001}, (_,i) => ({...purchase, name:'=1+1', price:100000 + i}));
  const s = await read('purchase', rows);
  assert.equal(s.D10.f, undefined);
  assert.equal(s.D10.v, '=1+1');
  assert.equal(s.J2010.v, 102000);
});
