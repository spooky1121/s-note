import test from 'node:test';
import assert from 'node:assert/strict';
import { createBook, calculate } from '../assets/monthly-workbook-model.js';
import { renderPrint } from '../assets/monthly-workbook-print.js';
const printAt = '2026-01-01T16:00:00.000Z';
function card(html, key) {
  const match = html.match(new RegExp(`data-summary="${key}"[^>]*><span>[^<]*<\\/span><b>([^<]*)<\\/b>`));
  assert(match, `Missing summary ${key}`); return match[1];
}
const sections = html => [...html.matchAll(/class="print-section" data-section="([^"]+)"/g)].map(match => match[1]);

test('three operating tables use independent totals and preserve all hidden financial source fields', () => {
  const prior=createBook('2025-12');prior.opening={mode:'manual',amount:100};const book=createBook('2026-01');
  Object.assign(book.dealers[0],{name:'가상 담당자',buyCount:2,sellCount:3,buyFee:20,sellFee:30,yardFee:40,memo:'딜러 기타 99999'});
  Object.assign(book.revenues[0],{description:'가상 운영 수입',amount:30,memo:'수익 기타'});book.expenses[0].amount=50;book.expenses[0].memo='지출 기타';
  book.adjustments[0]={id:'adjust-1',label:'숨김 현금 조정',amount:-7};book.accounts[0].balance=100;
  Object.assign(book.finance[0],{label:'숨김 한도',limit:900,used:700,rate:3.5});Object.assign(book.receivables[0],{label:'숨김 미수',amount:999,note:'숨김 미수 메모'});book.note='숨김 월 메모';
  const before=JSON.stringify({book,prior}),html=renderPrint(book,[prior],{companyName:'가상 상사',saved:true,printedAt:printAt});
  assert.equal(card(html,'income'),'120원');assert.equal(card(html,'expense'),'50원');assert.equal(card(html,'operatingNet'),'70원');
  assert.deepEqual(sections(html),['dealers','revenues','expenses']);assert(html.includes('class="print-number">90</td>'),'Dealer total excludes the separate revenue table');
  for(const value of ['가상 담당자','가상 운영 수입','딜러 기타 99999','수익 기타','지출 기타','2026-01-02 01:00 (한국시간)'])assert(html.includes(value),value);
  for(const value of ['숨김 현금 조정','숨김 한도','숨김 미수','숨김 월 메모'])assert.equal(html.includes(value),false,value);
  assert.equal(JSON.stringify({book,prior}),before);assert.equal(calculate(book,[prior]).closing,163);
  assert.equal(html.includes('서버 저장 완료'),false);assert.equal(card(html,'dealerIncome'),'90원');assert.equal(card(html,'revenueIncome'),'30원');assert(html.indexOf('class="print-summary"')>html.indexOf('data-section="expenses"'));assert(html.includes('단위: 원 / 대수'));assert.equal(/<(input|textarea|select)\b/i.test(html),false);
});

test('editable headers, descriptions, all three memos and company text remain escaped text', () => {
  const book=createBook('2026-01');book.columnLabels.dealers.buyFee='<b>수입 & 항목</b>';book.columnLabels.revenues.memo='"기타" <메모>';
  book.dealers[0].name='<script>alert(1)</script>';book.dealers[0].memo='& <svg/onload="test"> "quote" \'single\'';
  book.revenues[0].description='<iframe src="test"></iframe>';book.revenues[0].memo='<img src=x onerror="memo">';
  book.expenses[0].label='<img src=x onerror="test">';book.expenses[0].memo='기타 <script>숫자 123</script>';
  const html=renderPrint(book,[],{companyName:'<img src=x onerror="bad">',printedAt:'<script>date</script>'});
  assert.equal(/<(script|img|svg|iframe)\b/i.test(html),false);
  for(const text of ['&lt;b&gt;수입 &amp; 항목&lt;/b&gt;','&quot;기타&quot; &lt;메모&gt;','&lt;script&gt;alert(1)&lt;/script&gt;','&lt;iframe src=&quot;test&quot;&gt;&lt;/iframe&gt;','&lt;img src=x onerror=&quot;memo&quot;&gt;','기타 &lt;script&gt;숫자 123&lt;/script&gt;'])assert(html.includes(text),text);
  assert(html.includes('인쇄일 확인 필요'));
});

test('blank row amounts differ from entered zero and signed revenues or expenses keep their sign', () => {
  const book=createBook('2026-01');book.updatedAt='2026-01-01T00:00:00Z';let html=renderPrint(book,[],{printedAt:printAt});
  assert(html.includes('class="print-number">—</td>'));assert(html.includes('서버 미저장 · 현재 입력 초안'));assert.equal(sections(html).includes('accounts'),false);
  book.dealers[0].buyFee=0;book.revenues[0].amount=-50;book.expenses[0].amount=-20;html=renderPrint(book,[],{saved:'false',printedAt:printAt});
  assert.equal(card(html,'income'),'-50원');assert.equal(card(html,'expense'),'-20원');assert.equal(card(html,'operatingNet'),'-30원');
  assert(html.includes('class="print-number">0</td>'));assert(html.includes('class="print-number">-50</td>'));assert(html.includes('서버 미저장'));
});

test('all maximum rows and long right-hand memos are present without truncating the print source', () => {
  const book=createBook('2026-01');const d=book.dealers[0],r=book.revenues[0],e=book.expenses[0];
  book.dealers=Array.from({length:50},(_,i)=>({...d,id:`d-${i}`,name:`가상 담당 ${i}`,memo:i===49?'딜러 마지막 기타':''}));
  book.revenues=Array.from({length:200},(_,i)=>({...r,id:`r-${i}`,description:`가상 수익 ${i}`,memo:i===199?'수익 마지막 기타':''}));
  book.expenses=Array.from({length:200},(_,i)=>({...e,id:`e-${i}`,label:`가상 비용 ${i}`,memo:i===199?'긴 메모 '.repeat(95)+'마지막확인':''}));
  const html=renderPrint(book,[],{printedAt:printAt});
  for(const value of ['가상 담당 49','가상 수익 199','가상 비용 199','딜러 마지막 기타','수익 마지막 기타',book.expenses[199].memo])assert(html.includes(value),value.slice(0,30));
  assert(html.includes('print-expanded'));assert.equal((html.match(/<thead>/g)||[]).length,3);assert.equal((html.match(/<tfoot>/g)||[]).length,3);
});

test('invalid financial data or an invalid header prevents printing rather than fabricating totals', () => {
  const book=createBook('2026-01');book.adjustments[0].amount=1.25;
  assert.throws(()=>renderPrint(book,[],{printedAt:printAt}),error=>error?.code==='INVALID_DATA');
  const label=createBook('2026-01');label.columnLabels.revenues.amount='';assert.throws(()=>renderPrint(label),error=>error?.code==='INVALID_DATA');
  const empty=createBook('2026-01');for(const group of ['dealers','revenues','expenses'])empty[group]=[];
  assert.equal((renderPrint(empty,[],{printedAt:printAt}).match(/입력된 행 없음/g)||[]).length,3);
});

test('legacy v1 records print the three-table view without rewriting or reclassifying their stored source', () => {
  const book=createBook('2026-01');book.version=1;delete book.revenues;delete book.columnLabels;
  for(const row of [...book.dealers,...book.expenses])delete row.memo;
  book.dealers[0].buyFee=12;book.expenses[0].amount=5;book.accounts[0].balance=98;const before=JSON.stringify(book);
  const html=renderPrint(book,[],{printedAt:printAt});assert.equal(card(html,'operatingNet'),'7원');assert.deepEqual(sections(html),['dealers','revenues','expenses']);assert.equal(JSON.stringify(book),before);
});
