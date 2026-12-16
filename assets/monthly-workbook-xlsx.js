import { normalizeBook, calculate, shadowedDealerIds } from './monthly-workbook-model.js?v=2.379';

// This small writer uses uncompressed ZIP entries, so exporting needs no vendor
// library, network request, or asynchronous compression step.
const encoder = new TextEncoder();
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const columns = 'ABCDEFGH';
const escapeXML = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[char]));

function spreadsheetText(value) {
  // OOXML escapes preserve XML-illegal controls, CR, and isolated surrogates.
  // Protect literal escape-looking text before introducing our own escapes.
  return escapeXML(String(value).replace(/_x[0-9a-f]{4}_/gi, match => '_x005F_' + match.slice(1))
    .replace(/[\u0000-\u0008\u000b-\u001f\ufffe\uffff\ud800-\udfff]/gu,
      char => '_x' + char.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0') + '_'));
}

function cell(reference, value, style, formula) {
  const start = `<c r="${reference}" s="${style}"`;
  if (formula !== undefined) return value === null
    ? `${start} t="str"><f>${escapeXML(formula)}</f><v></v></c>`
    : `${start}><f>${escapeXML(formula)}</f><v>${value}</v></c>`;
  if (value === null || value === undefined) return start + '/>';
  if (typeof value === 'number') return `${start}><v>${value}</v></c>`;
  // Inline strings never become formulas, even if a label or memo starts =,+,-,@.
  return `${start} t="inlineStr"><is><t xml:space="preserve">${spreadsheetText(value)}</t></is></c>`;
}

function stylesXML() {
  const font = (size, bold = false, color = '1E293B') => `<font>${bold ? '<b/>' : ''}<sz val="${size}"/><color rgb="FF${color}"/><name val="맑은 고딕"/><family val="2"/></font>`;
  const fill = color => `<fill><patternFill patternType="solid"><fgColor rgb="FF${color}"/><bgColor indexed="64"/></patternFill></fill>`;
  const border = style => `<border>${['left', 'right', 'top', 'bottom'].map(side => `<${side} style="${style}"><color rgb="FFB6CCDC"/></${side}>`).join('')}<diagonal/></border>`;
  const xf = (fontId, fillId, borderId, numeric = false, align = 'left') => `<xf numFmtId="${numeric ? 164 : 0}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"${numeric ? ' applyNumberFormat="1"' : ''}><alignment horizontal="${align}" vertical="center" wrapText="1"/></xf>`;
  return XML + `<styleSheet xmlns="${NS}"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0;[Red]-#,##0;0"/></numFmts>`
    + '<fonts count="5">' + font(10) + font(18, true, '123E5B') + font(10, false, '475569') + font(10, true, '174A6A') + font(12, true, '123E5B') + '</fonts>'
    + '<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' + fill('CDEFFC') + fill('E0F2FE') + fill('F0F9FF') + '</fills>'
    + '<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border>' + border('thin') + border('medium') + '</borders>'
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="11">'
    + xf(0, 0, 0) + xf(1, 0, 0) + xf(2, 0, 0) + xf(3, 2, 1) + xf(3, 3, 1, false, 'center')
    + xf(0, 0, 1) + xf(0, 0, 1, true, 'right') + xf(3, 4, 1) + xf(3, 4, 1, true, 'right')
    + xf(4, 2, 2) + xf(4, 2, 2, true, 'right')
    + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
}

const crcTable = Uint32Array.from({ length: 256 }, (_, number) => {
  let value = number;
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xEDB88320 : 0);
  return value >>> 0;
});
function crc32(bytes) {
  let crc = 0xFFFFFFFF;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
function zip(files) {
  const entries = files.map(([name, source]) => ({ name: encoder.encode(name), data: encoder.encode(source) }));
  const size = entries.reduce((total, entry) => total + 30 + entry.name.length + entry.data.length + 46 + entry.name.length, 22);
  const bytes = new Uint8Array(size), view = new DataView(bytes.buffer), central = [];
  let offset = 0;
  const short = value => { view.setUint16(offset, value, true); offset += 2; };
  const long = value => { view.setUint32(offset, value, true); offset += 4; };
  const append = value => { bytes.set(value, offset); offset += value.length; };
  for (const entry of entries) {
    const start = offset, crc = crc32(entry.data);
    long(0x04034B50); short(20); short(0x0800); short(0); short(0); short(0x21);
    long(crc); long(entry.data.length); long(entry.data.length); short(entry.name.length); short(0); append(entry.name); append(entry.data);
    central.push({ ...entry, start, crc });
  }
  const centralStart = offset;
  for (const entry of central) {
    long(0x02014B50); short(20); short(20); short(0x0800); short(0); short(0); short(0x21);
    long(entry.crc); long(entry.data.length); long(entry.data.length); short(entry.name.length);
    short(0); short(0); short(0); short(0); long(0); long(entry.start); append(entry.name);
  }
  const centralLength = offset - centralStart;
  long(0x06054B50); short(0); short(0); short(entries.length); short(entries.length); long(centralLength); long(centralStart); short(0);
  return bytes;
}

function worksheetXML(rows, merges, widths, lastRow, frozenRows) {
  const lastColumn = columns[widths.length - 1], firstCell = 'A' + (frozenRows + 1);
  return XML + `<worksheet xmlns="${NS}" xmlns:r="${REL}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${lastColumn}${lastRow}"/>`
    + `<sheetViews><sheetView showGridLines="0" zoomScale="80" workbookViewId="0"><pane ySplit="${frozenRows}" topLeftCell="${firstCell}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="${firstCell}" sqref="${firstCell}"/></sheetView></sheetViews>`
    + '<sheetFormatPr defaultRowHeight="25"/><cols>' + widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('') + '</cols>'
    + '<sheetData>' + rows.join('') + `</sheetData><mergeCells count="${merges.length}">` + merges.map(ref => `<mergeCell ref="${ref}"/>`).join('') + '</mergeCells>'
    + '<pageMargins left="0.25" right="0.25" top="0.35" bottom="0.35" header="0.15" footer="0.15"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>'
    + '<headerFooter><oddFooter>&amp;C&amp;P / &amp;N</oddFooter></headerFooter></worksheet>';
}

function configuredDealerRates(book, supplied) {
  const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value)
    && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
  const fail = message => { throw Object.assign(new Error(message), { code: 'INVALID_DATA' }); };
  const source = supplied === undefined ? {} : supplied;
  if (!plain(source)) fail('내려받을 딜러 단가 형식을 확인해 주세요.');
  const knownIds = new Set(book.dealers.map(entry => entry.id));
  if (Object.keys(source).some(id => !knownIds.has(id))) fail('현재 월정산의 딜러 단가인지 확인해 주세요.');
  const fields = [['buyRate', 'buyCount', 'buyFee', 'B'], ['sellRate', 'sellCount', 'sellFee', 'C'], ['yardRate', 'sellCount', 'yardFee', 'D']];
  const configured = new Map();
  for (const entry of book.dealers) {
    if (!Object.hasOwn(source, entry.id)) continue;
    const rates = source[entry.id];
    if (!plain(rates) || Object.keys(rates).some(key => !fields.some(([rate]) => rate === key))) fail('내려받을 딜러 단가 항목을 확인해 주세요.');
    const included = {};
    for (const [rate, quantity, fee] of fields) {
      const amount = Object.hasOwn(rates, rate) ? rates[rate] : undefined;
      if (amount === null || amount === undefined) continue;
      if (!Number.isSafeInteger(amount) || amount < 0 || amount > 999999999999) fail('딜러 단가는 허용 범위의 원 단위 정수여야 합니다.');
      const product = entry[quantity] === null ? null : entry[quantity] * amount;
      if ((product !== null && (!Number.isSafeInteger(product) || product > 999999999999)) || product !== entry[fee])
        fail('딜러 단가와 대수로 계산한 금액이 현재 입금액과 다릅니다. 다시 확인해 주세요.');
      included[rate] = amount;
    }
    if (Object.keys(included).length) configured.set(entry.id, { entry, rates: included, row: configured.size + 4 });
  }
  return configured;
}

/** Build a styled, formula-bearing operating settlement workbook. No side effects. */
export function buildXLSX(value, allBooks = [], options = {}) {
  const book = normalizeBook(value), total = calculate(book, allBooks, options), labels = book.columnLabels;
  const dealerRates = configuredDealerRates(book, options.dealerRates);
  const rows = [], merges = [];
  const widths = [24, 12, 12, 18, 18, 18, 20, 42];
  let nextRow = 1;
  function row(values, style = 5, height = 25) {
    const number = nextRow++;
    rows.push(`<row r="${number}" ht="${height}" customHeight="1">` + Array.from({ length: 8 }, (_, index) => {
      const item = values[index], config = item !== null && typeof item === 'object' ? item : { value: item };
      return cell(columns[index] + number, config.value, config.style ?? style, config.formula);
    }).join('') + '</row>');
    return number;
  }
  function mergedRow(groups, style = 5, height = 25) {
    const values = Array(8).fill(null), number = nextRow;
    for (const [first, last, value] of groups) {
      values[first] = value;
      if (last > first) merges.push(`${columns[first]}${number}:${columns[last]}${number}`);
    }
    return row(values, style, height);
  }
  const fullRow = (value, style, height) => mergedRow([[0, 7, value]], style, height);
  const numeric = (value, formula, style = 6) => ({ value, formula, style });
  const rowHeight = (texts, minimum = 28) => Math.min(409, Math.max(minimum, ...texts.map(([text, width]) => {
    const lines = String(text).split(/\r\n|\r|\n/).reduce((sum, line) => {
      const length = Array.from(line).reduce((size, char) => size + (char === '\t' ? 4 : char.codePointAt(0) >= 0x2E80 ? 2 : 1), 0);
      return sum + Math.max(1, Math.ceil(length / (width - 2)));
    }, 0);
    return lines * 15 + 8;
  })));
  fullRow(`운영 정산 · ${book.month}`, 1, 34);
  const companyName = typeof options.companyName === 'string' ? options.companyName.trim() : '';
  fullRow((companyName ? `상사: ${companyName} · ` : '') + '단위: 원 / 대수', 2, 23);
  const note = typeof options.note === 'string' ? options.note.trim() : '';
  const inputNote = '빈 금액 칸은 미입력이며, 0은 입력한 금액입니다.' + (note ? '\n' + note : '');
  fullRow(inputNote, 2, note ? rowHeight([[inputNote, widths.reduce((sum, width) => sum + width, 0)]], 22) : 22);
  row([], 0, 10);
  fullRow('딜러별 입금', 3, 26);
  const dealerHeaders = ['name', 'buyCount', 'sellCount', 'buyFee', 'sellFee', 'yardFee', 'total', 'memo'].map(key => labels.dealers[key]);
  row(dealerHeaders, 4, rowHeight(dealerHeaders.map((header, index) => [header, widths[index]]), 32));
  const dealerStart = nextRow, shadowed = shadowedDealerIds(book);
  // Typed rows with a registered account's name are listed below the total, outside the SUM range.
  const dealerRowFor = entry => {
    const number = nextRow, fees = [entry.buyFee, entry.sellFee, entry.yardFee];
    const entered = fees.some(amount => amount !== null), receipt = entered ? fees.reduce((sum, amount) => sum + (amount ?? 0), 0) : null;
    const setting = dealerRates.get(entry.id);
    const fee = (field, rate, countColumn, rateColumn) => {
      if (!setting || !Object.hasOwn(setting.rates, rate)) return numeric(entry[field]);
      const countCell = countColumn + number, rateCell = `'단가 설정'!$${rateColumn}$${setting.row}`;
      return numeric(entry[field], `IF(COUNT(${countCell},${rateCell})=2,${countCell}*${rateCell},"")`);
    };
    row([entry.name, numeric(entry.buyCount), numeric(entry.sellCount), fee('buyFee', 'buyRate', 'B', 'B'), fee('sellFee', 'sellRate', 'C', 'C'), fee('yardFee', 'yardRate', 'C', 'D'),
      numeric(receipt, `IF(COUNT(D${number}:F${number})=0,"",SUM(D${number}:F${number}))`), shadowed.has(entry.id) ? ('[합계 제외: 등록 계정과 같은 이름] ' + entry.memo).trim() : entry.memo], 5, rowHeight([[entry.name, 24], [entry.memo, 42]]));
  };
  for (const entry of book.dealers) if (!shadowed.has(entry.id)) dealerRowFor(entry);
  const dealerEnd = nextRow - 1;
  const sectionSum = (column, start, end) => end >= start ? `SUM(${column}${start}:${column}${end})` : 'SUM(0)';
  const dealerTotal = row(['합계', ...['buyCount', 'sellCount', 'buyFee', 'sellFee', 'yardFee', 'dealerIncome'].map((key, index) =>
    numeric(total[key], sectionSum(columns[index + 1], dealerStart, dealerEnd), 8)), ''], 7, 29);
  if (shadowed.size) {
    fullRow('합계 제외: 등록 계정과 이름이 같은 직접 입력 행 (다른 사람이면 성명을 구분해 주세요)', 3, 26);
    for (const entry of book.dealers) if (shadowed.has(entry.id)) dealerRowFor(entry);
  }

  function operatingTable(title, entries, keys, columnLabels, cachedTotal) {
    row([], 0, 12);
    fullRow(title, 3, 26);
    const groups = values => [[0, 2, values[0]], [3, 4, values[1]], [5, 7, values[2]]];
    const headers = keys.map(key => columnLabels[key]);
    mergedRow(groups(headers), 4, rowHeight(headers.map((header, index) => [header, [48, 36, 80][index]]), 30));
    const start = nextRow;
    for (const entry of entries) mergedRow(groups([entry[keys[0]], numeric(entry.amount), entry.memo]), 5, rowHeight([[entry[keys[0]], 48], [entry.memo, 80]]));
    const end = nextRow - 1;
    return mergedRow(groups(['합계', numeric(cachedTotal, sectionSum('D', start, end), 8), '']), 7, 29);
  }
  const revenueTotal = operatingTable('운영수익 · 딜러별 입금 외 추가 수입', book.revenues, ['description', 'amount', 'memo'], labels.revenues, total.revenueIncome);
  const expenseTotal = operatingTable('운영지출', book.expenses, ['label', 'amount', 'memo'], labels.expenses, total.expense);

  row([], 0, 14);
  fullRow('정산 요약', 3, 28);
  const summary = (label, value, formula, final = false) => mergedRow([[0, 5, label], [6, 7, numeric(value, formula, final ? 10 : 8)]], final ? 9 : 7, final ? 34 : 28);
  const dealerSummary = summary('딜러별 입금 합계', total.dealerIncome, `G${dealerTotal}`);
  const revenueSummary = summary('운영수익 합계', total.revenueIncome, `D${revenueTotal}`);
  const incomeSummary = summary('수입 합계 (딜러별 입금 + 운영수익)', total.income, `SUM(G${dealerSummary}:G${revenueSummary})`);
  const expenseSummary = summary('운영지출 합계', total.expense, `D${expenseTotal}`);
  summary('최종 정산 (수입 합계 - 운영지출)', total.operatingNet, `G${incomeSummary}-G${expenseSummary}`, true);
  const lastRow = nextRow - 1;
  const sheet = worksheetXML(rows, merges, widths, lastRow, 6);
  let rateSheet = '', rateLastRow = 0;
  if (dealerRates.size) {
    const rateRows = [], rateWidths = [28, 22, 22, 22];
    const addRateRow = (values, style, height) => {
      const number = rateRows.length + 1;
      rateRows.push(`<row r="${number}" ht="${height}" customHeight="1">` + Array.from({ length: 4 }, (_, index) =>
        cell(columns[index] + number, values[index], index > 0 && style === 5 ? 6 : style)).join('') + '</row>');
    };
    addRateRow([`딜러 단가 설정 · ${book.month}`], 1, 34);
    addRateRow(['단위: 원 / 대 · 마당비 = 매도 대수 × 단가'], 2, 28);
    const rateHeaders = [labels.dealers.name, '매입 단가', '매도 단가', '마당비 단가'];
    addRateRow(rateHeaders, 4, rowHeight(rateHeaders.map((header, index) => [header, rateWidths[index]]), 32));
    for (const { entry, rates } of dealerRates.values()) addRateRow([entry.name, rates.buyRate ?? null, rates.sellRate ?? null, rates.yardRate ?? null], 5, rowHeight([[entry.name, 28]]));
    rateLastRow = rateRows.length;
    rateSheet = worksheetXML(rateRows, ['A1:D1', 'A2:D2'], rateWidths, rateLastRow, 3);
  }
  const relationship = (id, type, target) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`;
  const relationships = content => XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + content + '</Relationships>';
  const workbook = XML + `<workbook xmlns="${NS}" xmlns:r="${REL}"><bookViews><workbookView activeTab="0"/></bookViews><sheets><sheet name="월정산" sheetId="1" r:id="rId1"/>${rateSheet ? '<sheet name="단가 설정" sheetId="2" r:id="rId3"/>' : ''}</sheets>`
    + `<definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">'월정산'!$A$1:$H$${lastRow}</definedName>${rateSheet ? `<definedName name="_xlnm.Print_Area" localSheetId="1">'단가 설정'!$A$1:$D$${rateLastRow}</definedName>` : ''}</definedNames><calcPr calcId="191029" calcMode="auto" fullCalcOnLoad="1" forceFullCalc="1"/></workbook>`;
  const contentTypes = XML + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
    + [['/xl/workbook.xml', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml'], ['/xl/worksheets/sheet1.xml', 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml'], ['/xl/styles.xml', 'application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml'],
      ...(rateSheet ? [['/xl/worksheets/sheet2.xml', 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml']] : [])]
      .map(([part, type]) => `<Override PartName="${part}" ContentType="${type}"/>`).join('') + '</Types>';
  return zip([
    ['[Content_Types].xml', contentTypes], ['_rels/.rels', relationships(relationship('rId1', 'officeDocument', 'xl/workbook.xml'))],
    ['xl/workbook.xml', workbook], ['xl/_rels/workbook.xml.rels', relationships(relationship('rId1', 'worksheet', 'worksheets/sheet1.xml') + relationship('rId2', 'styles', 'styles.xml') + (rateSheet ? relationship('rId3', 'worksheet', 'worksheets/sheet2.xml') : ''))],
    ['xl/styles.xml', stylesXML()], ['xl/worksheets/sheet1.xml', sheet], ...(rateSheet ? [['xl/worksheets/sheet2.xml', rateSheet]] : [])
  ]);
}
