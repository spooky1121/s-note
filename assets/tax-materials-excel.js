// Keep the spreadsheet engine off the login path. Only the caller can decide
// whether the current company, review state and export confirmation still hold.
export async function prepareTaxExcel() {
  const mod = await import('./vendor/sheetjs-0.20.3/xlsx.full.min.js');
  const xlsx = mod.default ?? globalThis.XLSX;
  if (xlsx?.version !== '0.20.3') throw new Error('엑셀 모듈을 불러오지 못했습니다.');
  return (kind, rows) => createWorkbook(xlsx, kind, rows);
}

function check(ok, message = '내보낼 자료의 필수값과 형식을 확인해 주세요.') {
  if (!ok) throw new Error(message);
}

function text(value, limit = 255, required = false) {
  const result = String(value ?? '').trim();
  check((!required || result) && result.length <= limit && !/[\x00-\x1f]/.test(result));
  // A string cell, never a formula, even for a label starting with =, +, - or @.
  return result;
}

function won(value) {
  check(Number.isSafeInteger(value) && Math.abs(value) < 1e15, '금액 범위를 확인해 주세요.');
  return value;
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

// 2026 tax office import form. A1:L9 are instructions, not transactions.
// Only A:K from row 10 are data. Do not add a title, totals or a second sheet.
function purchaseData(rows) {
  const headers = ['거래구분', '거래처코드', '사업자/주민번호', '공급자명', '건수', '품명',
    '수량', '차량번호', '차대번호', '취득금액', '취득일자'];
  const data = [
    headers,
    ['문자(1)', '숫자(5)', '숫자(13)', '문자(30)', '숫자(7)', '문자(30)', '숫자(10)', '문자(12)', '문자(30)', '숫자(15)', '숫자(8)'],
    ['Y', 'N', 'Y', 'N', 'Y', 'N', 'N', 'N', 'N', 'Y', 'N', '← Y항목=필수값'],
    ['1.영수증, 2.계산서', null, '사업자(주민)번호/숫자만입력', null, '공백 허용안함', null, null, null, null, '숫자만 입력', '취득일자 입력'],
    ['1', '101', '1231212345', null, '건수입력', '품명', 5, '차량번호입력', '차대번호입력', '1000000', 20250101, '← 입력예시'],
    [], [], ['↓10번째 행부터 입력하세요'], headers
  ];
  for (const row of rows) {
    check(row.review === true && ['영수증', '계산서'].includes(row.doc), '검토 완료된 공제자료만 내보낼 수 있습니다.');
    const code = text(row.code, 5);
    check(/^\d*$/.test(code) && typeof row.no === 'string' && /^(?:\d{10}|\d{13})$/.test(row.no));
    check(validDate(row.date) && row.count === 1 && row.qty === 1 && won(row.price) > 0);
    data.push([row.doc === '영수증' ? '1' : '2', code || null, row.no, text(row.name, 30, true), 1,
      text(row.model, 30, true), 1, text(row.plate, 12, true), text(row.vin, 30, true), row.price,
      Number(row.date.replaceAll('-', ''))]);
  }
  return { name: 'sheet1', data, widths: [24, 14, 32, 24, 16, 32, 12, 18, 32, 21, 17, 21] };
}

function expenseData(rows) {
  const data = [['차량번호', '차명', '담당', '지출일', '항목', '지급처', '지출금액(원)', '보유 증빙']];
  for (const row of rows) {
    check(!row.date || validDate(row.date));
    data.push([text(row.plate), text(row.model), text(row.dealer), row.date || '일자 미확인',
      text(row.item, 255, true), text(row.vendor), won(row.amount), text(row.proof) || '미확인']);
  }
  return { name: '차량별 지출내역', data, widths: [18, 34, 18, 18, 34, 32, 24, 22], money: 6 };
}

function payrollData(rows) {
  const people = new Map(), names = new Map();
  for (const row of rows) {
    check(/^\d{4}-(0[1-9]|1[0-2])$/.test(row.month));
    check(typeof row.no === 'string' && /^\d{13}$/.test(row.no) && won(row.amount) > 0);
    const name = text(row.name, 100, true);
    check(!names.has(row.no) || names.get(row.no) === name, '같은 주민등록번호에 다른 이름이 있습니다. 인건비 내역을 확인해 주세요.');
    names.set(row.no, name);
    const key = row.month + '|' + row.no, existing = people.get(key);
    if (existing) {
      existing[3] = won(existing[3] + row.amount);
    } else {
      people.set(key, [row.month, name, row.no, row.amount]);
    }
  }
  const payments = [...people.values()].sort((a,b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1], 'ko'));
  return { name: '월별 인건비', data: [['지급월', '이름', '주민등록번호', '월 지급액(세전, 원)'], ...payments],
    widths: [16, 25, 24, 26], money: 3 };
}

function createWorkbook(xlsx, kind, rows) {
  const purchase = kind === 'purchase';
  check(purchase || kind === 'expense' || kind === 'payroll');
  check(Array.isArray(rows) && rows.length, '내보낼 자료가 없습니다.');
  // BIFF8 and OOXML have different row ceilings. Never let the writer truncate.
  check(rows.length <= (purchase ? 65536 - 9 : 1048576 - 2), '조회 기간을 줄여서 다시 시도해 주세요.');
  const { name, data, widths, money } = purchase ? purchaseData(rows) :
    kind === 'expense' ? expenseData(rows) : payrollData(rows);
  const sheet = xlsx.utils.aoa_to_sheet(data);
  sheet['!cols'] = widths.map(wch => ({ wch }));
  if (!purchase) {
    const column = xlsx.utils.encode_col(money);
    const total = data.slice(1).reduce((sum, row) => won(sum + row[money]), 0);
    const last = data.length;
    xlsx.utils.sheet_add_aoa(sheet, [['합계']], {origin: 'A' + (last + 1)});
    sheet[column + (last + 1)] = { t: 'n', f: 'SUBTOTAL(9,' + column + '2:' + column + last + ')', v: total };
    sheet['!autofilter'] = { ref: 'A1:' + xlsx.utils.encode_col(widths.length - 1) + last };
    for (let r = 2; r <= last + 1; r++) sheet[column + r].z = '#,##0';
  }
  const book = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(book, sheet, name);
  const bytes = xlsx.write(book, { bookType: purchase ? 'biff8' : 'xlsx', type: 'array', bookSST: true, compression: true });
  return new Blob([bytes], { type: purchase ? 'application/vnd.ms-excel' :
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
