import { normalizeBook, calculate, shadowedDealerIds } from './monthly-workbook-model.js?v=2.379';

const escaped = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const integer = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 });
function number(value, unknown = '—', signed = false) {
  if (value === null) return unknown;
  return (signed && value > 0 ? '+' : '') + integer.format(value);
}
function money(value, unknown = '미확정') {
  return value === null ? unknown : number(value) + '원';
}
function printedTime(value) {
  const date = value instanceof Date ? value : typeof value === 'string' || typeof value === 'number' ? new Date(value) : null;
  if (!date || !Number.isFinite(date.getTime())) return '인쇄일 확인 필요';
  const fields = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(date).filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
  return `${fields.year}-${fields.month}-${fields.day} ${fields.hour}:${fields.minute} (한국시간)`;
}
function textCell(value, note = false) {
  return `<td${note ? ' class="print-note"' : ''}>${escaped(value || '—')}</td>`;
}
function numericCell(value, unknown = '—', signed = false) {
  return `<td class="print-number">${escaped(number(value, unknown, signed))}</td>`;
}
function table(title, headers, rows, footer, section) {
  const body = rows.length ? rows.join('') : `<tr><td colspan="${headers.length}">입력된 행 없음</td></tr>`;
  return `<section class="print-section" data-section="${section}"><h2>${escaped(title)}</h2><table><thead><tr>${headers.map(header => `<th scope="col">${escaped(header)}</th>`).join('')}</tr></thead><tbody>${body}</tbody>${footer ? `<tfoot>${footer}</tfoot>` : ''}</table></section>`;
}
function summary(label, value, key) {
  return `<div data-summary="${key}"><span>${escaped(label)}</span><b>${escaped(money(value))}</b></div>`;
}

/** Returns a text-only, escaped print snapshot. The caller owns the print container. */
export function renderPrint(value, allBooks = [], options = {}) {
  const { companyName = '', saved = false, printedAt = new Date(), unresolved = '' } = options;
  const book = normalizeBook(value), total = calculate(book, allBooks, options), labels = book.columnLabels;
  const expanded = book.dealers.length > 12 || book.revenues.length > 16 || book.expenses.length > 16
    || book.dealers.some(row => row.name.length > 30)
    || [...book.revenues, ...book.expenses].some(row => (row.description ?? row.label ?? '').length > 65)
    || [...book.dealers, ...book.revenues, ...book.expenses].some(row => row.memo.length > 120 || row.memo.split('\n').length > 4);
  const rows = [`<div class="print-workbook ${expanded ? 'print-expanded' : 'print-compact'}">`];
  rows.push(`<header class="print-heading"><h1>운영 정산 · ${escaped(book.month)}</h1><p>상사: ${escaped(typeof companyName === 'string' && companyName.trim() ? companyName.trim() : '상사명 미설정')} · 단위: 원 / 대수</p><p>인쇄일: ${escaped(printedTime(printedAt))}</p></header>`);
  if(saved!==true)rows.push('<p class="print-status">서버 미저장 · 현재 입력 초안</p>');
  // v2.361: unresolved automation must never print as a final settlement.
  if (typeof unresolved === 'string' && unresolved.trim()) rows.push(`<p class="print-status" data-print-unresolved>${escaped(unresolved.trim().slice(0, 500))}</p>`);
  rows.push('<div class="print-grid-main">');
  const shadowed = shadowedDealerIds(book);
  // Typed rows with a registered account's name are shown last and are not in the total.
  const dealerRows = [...book.dealers.filter(row => !shadowed.has(row.id)), ...book.dealers.filter(row => shadowed.has(row.id))].map(row => {
    const values = [row.buyFee, row.sellFee, row.yardFee];
    const rowTotal = values.some(amount => amount !== null) ? values.reduce((sum, amount) => sum + (amount ?? 0), 0) : null;
    return '<tr>' + textCell(row.name) + numericCell(row.buyCount) + numericCell(row.sellCount)
      + numericCell(row.buyFee) + numericCell(row.sellFee) + numericCell(row.yardFee) + numericCell(rowTotal) + textCell(shadowed.has(row.id) ? ('[합계 제외: 등록 계정과 같은 이름] ' + row.memo).trim() : row.memo, true) + '</tr>';
  });
  rows.push(table('딜러별 입금', ['name', 'buyCount', 'sellCount', 'buyFee', 'sellFee', 'yardFee', 'total', 'memo'].map(key => labels.dealers[key]), dealerRows,
    '<tr><th scope="row">합계</th>' + [total.buyCount, total.sellCount, total.buyFee, total.sellFee, total.yardFee, total.dealerIncome].map(value => numericCell(value)).join('') + textCell('') + '</tr>', 'dealers'));
  rows.push(table('운영 수익', ['description', 'amount', 'memo'].map(key => labels.revenues[key]),
    book.revenues.map(row => '<tr>' + textCell(row.description) + numericCell(row.amount) + textCell(row.memo, true) + '</tr>'),
    '<tr><th scope="row">합계</th>' + numericCell(total.revenueIncome) + textCell('') + '</tr>', 'revenues'));
  rows.push(table('운영 지출', ['label', 'amount', 'memo'].map(key => labels.expenses[key]),
    book.expenses.map(row => '<tr>' + textCell(row.label) + numericCell(row.amount) + textCell(row.memo, true) + '</tr>'),
    '<tr><th scope="row">합계</th>' + numericCell(total.expense) + textCell('') + '</tr>', 'expenses'));
  rows.push('</div><div class="print-summary">'+[summary('딜러별 입금 합계',total.dealerIncome,'dealerIncome'),summary('운영 수익 합계',total.revenueIncome,'revenueIncome'),summary('수입 합계',total.income,'income'),summary('운영 지출 합계',total.expense,'expense'),summary('최종 정산',total.operatingNet,'operatingNet')].join('')+'</div></div>');
  return rows.join('');
}
