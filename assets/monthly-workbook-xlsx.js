import { normalizeBook, calculate, shadowedDealerIds, countedDealers, dealerCharges, dealerFees } from './monthly-workbook-model.js?v=2.379';

// This small writer uses uncompressed ZIP entries, so exporting needs no vendor
// library, network request, or asynchronous compression step.
const encoder = new TextEncoder();
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const columns = 'ABCDEFGHIJKLMNOPQRSTU';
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
  if (formula !== undefined) return value === null || typeof value === 'string'
    ? `${start} t="str"><f>${escapeXML(formula)}</f><v>${spreadsheetText(value ?? '')}</v></c>`
    : `${start}><f>${escapeXML(formula)}</f><v>${value}</v></c>`;
  if (value === null || value === undefined) return start + '/>';
  if (typeof value === 'number') return `${start}><v>${value}</v></c>`;
  // Inline strings never become formulas, even if a label or memo starts =,+,-,@.
  return `${start} t="inlineStr"><is><t xml:space="preserve">${spreadsheetText(value)}</t></is></c>`;
}

function stylesXML(statement) {
  const font = (size, bold = false, color = '1E293B') => `<font>${bold ? '<b/>' : ''}<sz val="${size}"/><color rgb="FF${color}"/><name val="맑은 고딕"/><family val="2"/></font>`;
  const fill = color => `<fill><patternFill patternType="solid"><fgColor rgb="FF${color}"/><bgColor indexed="64"/></patternFill></fill>`;
  const border = style => `<border>${['left', 'right', 'top', 'bottom'].map(side => `<${side} style="${style}"><color rgb="FFB6CCDC"/></${side}>`).join('')}<diagonal/></border>`;
  const xf = (fontId, fillId, borderId, numeric = false, align = 'left') => `<xf numFmtId="${numeric === 'percent' ? 165 : numeric ? 164 : 0}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"${numeric ? ' applyNumberFormat="1"' : ''}><alignment horizontal="${align}" vertical="center" wrapText="1"/></xf>`;
  return XML + `<styleSheet xmlns="${NS}"><numFmts count="2"><numFmt numFmtId="164" formatCode="${statement ? '#,##0;[Red]-#,##0;&quot;-&quot;' : '#,##0;[Red]-#,##0;0'}"/><numFmt numFmtId="165" formatCode="0.0%"/></numFmts>`
    + '<fonts count="5">' + font(10) + font(18, true, '123E5B') + font(10, false, '475569') + font(10, true, '174A6A') + font(12, true, '123E5B') + '</fonts>'
    + '<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' + fill('CDEFFC') + fill('E0F2FE') + fill('F0F9FF') + '</fills>'
    + '<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border>' + border('thin') + border('medium') + '</borders>'
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="12">'
    + xf(0, 0, 0) + xf(1, 0, 0) + xf(2, 0, 0) + xf(3, 2, 1) + xf(3, 3, 1, false, 'center')
    + xf(0, 0, 1) + xf(0, 0, 1, true, 'right') + xf(3, 4, 1) + xf(3, 4, 1, true, 'right')
    + xf(4, 2, 2) + xf(4, 2, 2, true, 'right')
    + xf(0, 0, 1, 'percent', 'right')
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
  const fields = [['buyRate', 'buy', 'buyFee'], ['sellRate', 'sell', 'sellFee'], ['yardRate', 'yard', 'yardFee']];
  const configured = new Map();
  for (const entry of book.dealers) {
    if (!Object.hasOwn(source, entry.id)) continue;
    const rates = source[entry.id];
    if (!plain(rates) || Object.keys(rates).some(key => !fields.some(([rate]) => rate === key))) fail('내려받을 딜러 단가 항목을 확인해 주세요.');
    const included = {};
    const computed = dealerFees(entry, rates, book.rules);
    for (const [rate, mode, fee] of fields) {
      const amount = Object.hasOwn(rates, rate) ? rates[rate] : undefined;
      if (amount === null || amount === undefined) continue;
      if (!Number.isSafeInteger(amount) || amount < 0 || amount > 999999999999) fail('딜러 단가는 허용 범위의 원 단위 정수여야 합니다.');
      if (book.rules[mode].mode === 'manual') continue;
      if (computed[fee] !== entry[fee]) fail('딜러 단가와 부과 대수로 계산한 금액이 현재 입금액과 다릅니다. 다시 확인해 주세요.');
      included[rate] = amount;
    }
    if (Object.keys(included).length) configured.set(entry.id, included);
  }
  return configured;
}

const rowHeight = (texts, minimum = 28) => Math.min(409, Math.max(minimum, ...texts.map(([text, width]) => {
  const lines = String(text).split(/\r\n|\r|\n/).reduce((sum, line) => {
    const length = Array.from(line).reduce((size, char) => size + (char === '\t' ? 4 : char.codePointAt(0) >= 0x2E80 ? 2 : 1), 0);
    return sum + Math.max(1, Math.ceil(length / (width - 2)));
  }, 0);
  return lines * 15 + 8;
})));

function configureFees(book, supplied, dealers, name, buyColumn, sellColumn) {
  const configured = configuredDealerRates(book, supplied);
  const { monthlyCap, lightRate } = book.rules.yard;
  const detailed = monthlyCap !== null || lightRate !== null ||
    dealers.some(row => [row.buyExempt, row.yardExempt, row.lightCount].some(n => n !== null));
  const settings = new Map();
  for (const entry of dealers) {
    const rates = configured.get(entry.id);
    if (rates || detailed) settings.set(entry.id, { entry, rates: rates || {}, row: settings.size + 4 });
  }
  const ref = (col, r) => `'단가 설정'!$${col}$${r}`;
  function fee(entry, number, field, rate, unitColumn) {
    const setting = settings.get(entry.id), value = entry[field];
    if (!setting || !Object.hasOwn(setting.rates, rate)) return { value, style: 6 };
    const r = setting.row, unit = ref(unitColumn, r);
    const quantity = (field === 'buyFee' ? buyColumn : sellColumn) + number;
    let product = `${quantity}*${unit}`;
    if (detailed && field === 'buyFee') product = `${ref('H', r)}*${unit}`;
    if (detailed && field === 'yardFee') {
      const light = ref('K', r), discount = ref('D', 2);
      product = `(${ref('J', r)}-${light})*${unit}+${light}*IF(ISNUMBER(${discount}),${discount},${unit})`;
    }
    return { value, style: 6, formula: `IF(COUNT(${quantity},${unit})=2,${product},"")` };
  }
  function rateSheet() {
    if (!settings.size) return null;
    const widths = [28, 22, 22, 22];
    const headers = [book.columnLabels.dealers.name, '매입 단가', '매도 단가', '마당비 단가'];
    if (detailed) {
      headers.push('매입비 면제', '마당비 면제', '경차', '매입비 부과', '마당비 대상', '마당비 부과', '경차 부과', '상한 초과', '마당비 면제 합계');
      widths.push(15, 15, 11, 15, 15, 15, 14, 14, 20);
    }
    const rows = [], last = columns[widths.length - 1], merges = [`A1:${last}1`];
    const add = (values, style, height) => {
      const n = rows.length + 1;
      const cells = widths.map((_, i) => {
        const item = values[i], numeric = style === 5 && i > 0;
        return cell(columns[i] + n, item?.formula ? item.value : item, numeric ? 6 : style, item?.formula);
      });
      rows.push(`<row r="${n}" ht="${height}" customHeight="1">${cells.join('')}</row>`);
    };
    add([`딜러 단가 설정 · ${book.month}`], 1, 34);
    if (detailed) {
      merges.push('E2:M2');
      add(['월 상한(대)', monthlyCap, '경차 단가(원)', lightRate, '상한이 비면 제한 없음 · 경차 단가가 비면 일반 단가 적용'], 5, 29);
    } else {
      merges.push('A2:D2');
      add(['단위: 원 / 대 · 마당비 = 매도 대수 × 단가'], 2, 28);
    }
    add(headers, 4, rowHeight(headers.map((h, i) => [h, widths[i]]), 32));
    for (const { entry, rates, row: r, source } of settings.values()) {
      const values = [entry.name, rates.buyRate, rates.sellRate, rates.yardRate];
      if (detailed) {
        const q = dealerCharges(entry, book.rules);
        values.push(entry.buyExempt, entry.yardExempt, entry.lightCount,
          { value: q.buyCharged, formula: `MAX(0,'${name}'!${buyColumn}${source}-E${r})` },
          { value: q.yardBase, formula: `MAX(0,'${name}'!${sellColumn}${source}-F${r})` },
          { value: q.yardCharged, formula: `IF(ISNUMBER($B$2),MIN($B$2,I${r}),I${r})` },
          { value: q.lightCharged, formula: `MIN(G${r}+0,J${r})` },
          { value: q.capExempt, formula: `I${r}-J${r}` },
          { value: q.capExempt + (entry.yardExempt ?? 0), formula: `L${r}+F${r}` });
      }
      add(values, 5, rowHeight([[entry.name, 28]]));
    }
    return { xml: worksheetXML(rows, merges, widths, rows.length, 3), range: `$A$1:$${last}$${rows.length}` };
  }
  return {
    bind(entry, n) { const s = settings.get(entry.id); if (s) s.source = n; },
    fee, rateSheet,
    charged(col, fallback) {
      return detailed && settings.size ? `SUM('단가 설정'!${col}4:${col}${settings.size + 3})` : fallback;
    }
  };
}

function packageXLSX(name, range, sheet, extra, statement = false) {
  const rateSheet = extra?.xml;
  const relationship = (id, type, target) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`;
  const relationships = content => XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + content + '</Relationships>';
  const workbook = XML + `<workbook xmlns="${NS}" xmlns:r="${REL}"><bookViews><workbookView activeTab="0"/></bookViews><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/>${rateSheet ? '<sheet name="단가 설정" sheetId="2" r:id="rId3"/>' : ''}</sheets>`
    + `<definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">'${name}'!${range}</definedName>${rateSheet ? `<definedName name="_xlnm.Print_Area" localSheetId="1">'단가 설정'!${extra.range}</definedName>` : ''}</definedNames><calcPr calcId="191029" calcMode="auto" fullCalcOnLoad="1" forceFullCalc="1"/></workbook>`;
  const contentTypes = XML + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
    + [['/xl/workbook.xml', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml'], ['/xl/worksheets/sheet1.xml', 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml'], ['/xl/styles.xml', 'application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml'],
      ...(rateSheet ? [['/xl/worksheets/sheet2.xml', 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml']] : [])]
      .map(([part, type]) => `<Override PartName="${part}" ContentType="${type}"/>`).join('') + '</Types>';
  return zip([
    ['[Content_Types].xml', contentTypes], ['_rels/.rels', relationships(relationship('rId1', 'officeDocument', 'xl/workbook.xml'))],
    ['xl/workbook.xml', workbook], ['xl/_rels/workbook.xml.rels', relationships(relationship('rId1', 'worksheet', 'worksheets/sheet1.xml') + relationship('rId2', 'styles', 'styles.xml') + (rateSheet ? relationship('rId3', 'worksheet', 'worksheets/sheet2.xml') : ''))],
    ['xl/styles.xml', stylesXML(statement)], ['xl/worksheets/sheet1.xml', sheet], ...(rateSheet ? [['xl/worksheets/sheet2.xml', rateSheet]] : [])
  ]);
}

/** Build a styled, formula-bearing operating settlement workbook. No side effects. */
export function buildXLSX(value, allBooks = [], options = {}) {
  const book = normalizeBook(value), total = calculate(book, allBooks, options), labels = book.columnLabels;
  const pricing = configureFees(book, options.dealerRates, book.dealers, '월정산', 'B', 'C');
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
    pricing.bind(entry, number);
    const fee = (field, rate, column) => pricing.fee(entry, number, field, rate, column);
    row([entry.name, numeric(entry.buyCount), numeric(entry.sellCount), fee('buyFee', 'buyRate', 'B'), fee('sellFee', 'sellRate', 'C'), fee('yardFee', 'yardRate', 'D'),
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
  return packageXLSX('월정산', `$A$1:$H$${lastRow}`, sheet, pricing.rateSheet());
}

/** Monthly statement. Each block grows independently, keeping the template anchors for normal months. */
export function buildStatementXLSX(value, allBooks = [], options = {}) {
  const book = normalizeBook(value), total = calculate(book, allBooks, options);
  const dealers = countedDealers(book), name = `${Number(book.month.slice(5))}월`;
  const pricing = configureFees(book, options.dealerRates, dealers, name, 'D', 'E');
  const widths = [1.88, 8.4, 12.88, 6.5, 7.5, 10.38, 11.12, 14.62, 21.25, 3, 33.88, 16.25, 3, 1.25, 4.62, 14.12, 12.12, 1.25, 7.25, 7, 16.38];
  const rows = [], merges = [];
  function put(col, row, value, style = 5, formula, end = col, bottom = row) {
    const first = columns.indexOf(col), last = columns.indexOf(end);
    if (end !== col || bottom !== row) merges.push(`${col}${row}:${end}${bottom}`);
    for (let r = row; r <= bottom; r++) {
      const line = rows[r] ??= [];
      for (let i = first; i <= last; i++) {
        const start = r === row && i === first;
        line[i] = cell(columns[i] + r, start ? value : null, style, start ? formula : undefined);
      }
    }
    if (typeof value === 'number') {
      const extent = Math.abs(value).toLocaleString('en-US').length + (value < 0 ? 3 : 2);
      const width = widths.slice(first, last + 1).reduce((a, b) => a + b);
      if (extent > width) widths[last] += extent - width;
    } else if (value && bottom === row) {
      const width = widths.slice(first, last + 1).reduce((a, b) => a + b);
      rows[row].height = rowHeight([[value, width]], rows[row].height || 19.5);
    }
  }
  function text(col, n, label, end = col, style = 5, bottom = n) {
    put(col, n, label, style, undefined, end, bottom);
  }
  const num = (col, n, v, f, end = col, style = 6, bottom = n) => put(col, n, v, style, f, end, bottom);
  const sum = (col, start, end) => `SUM(${col}${start}:${col}${end})`;
  const knownSum = (col, start, end) => `IF(COUNT(${col}${start}:${col}${end}),${sum(col, start, end)},"")`;
  const company = typeof options.companyName === 'string' ? options.companyName.trim() : '';
  text('C', 1, `${company} ${book.month.slice(0, 4)}년 ${name} 결산서`.trim(), 'L', 1);
  text('P', 1, '단위  원 · 대', 'U', 2);
  text('B', 2, '성명', 'C', 4);
  ['매입', '매도', '매입비', '매도비', '마당비입금', '총입금'].forEach((label, i) => text(columns[3 + i], 2, label, undefined, 4));
  const end = 3 + Math.max(9, dealers.length);
  for (let n = 3; n < end; n++) {
    const row = dealers[n - 3];
    text('B', n, row?.name, 'C');
    num('D', n, row?.buyCount);
    num('E', n, row?.sellCount);
    if (row) pricing.bind(row, n);
    const fields = [['F', 'buyFee', 'buyRate', 'B'], ['G', 'sellFee', 'sellRate', 'C'], ['H', 'yardFee', 'yardRate', 'D']];
    for (const [col, field, rate, unit] of fields) {
      const amount = row && pricing.fee(row, n, field, rate, unit);
      num(col, n, amount?.value, amount?.formula);
    }
    num('I', n, (row?.buyFee ?? 0) + (row?.sellFee ?? 0) + (row?.yardFee ?? 0), `SUM(F${n}:H${n})`);
  }
  text('B', end, '합계', 'C', 7);
  ['buyCount', 'sellCount', 'buyFee', 'sellFee', 'yardFee', 'dealerIncome'].forEach((field, i) => {
    const col = columns[3 + i];
    num(col, end, total[field], sum(col, 3, end - 1), col, 8);
  });
  const fees = [
    ['매입비 입금', total.buyChargedCount, pricing.charged('H', `D${end}`), 'F', total.buyFee],
    ['매도관리비 입금', total.sellCount, `E${end}`, 'G', total.sellFee],
    ['마당비 입금', total.yardChargedCount, pricing.charged('J', `E${end}`), 'H', total.yardFee]
  ];
  fees.forEach(([label, count, formula, col, amount], i) => {
    const n = end + i + 1;
    text('B', n, label, 'D');
    num('E', n, count, formula);
    num('F', n, amount, `${col}${end}`, 'I');
  });
  text('B', end + 4, '수익금 총합계', 'E', 9, end + 5);
  num('F', end + 4, total.dealerIncome, `SUM(F${end + 1}:I${end + 3})`, 'I', 10, end + 5);

  const expenseEnd = Math.max(33, 3 + book.expenses.length);
  text('K', 2, '지출내역', 'K', 4);
  text('L', 2, '지출금액', 'L', 4);
  for (let n = 3; n < expenseEnd; n++) {
    const item = book.expenses[n - 3];
    text('K', n, item?.label);
    num('L', n, item?.amount);
  }
  text('K', expenseEnd, '총지출', 'K', 7);
  num('L', expenseEnd, total.expense, sum('L', 3, expenseEnd - 1), 'L', 8);

  // Operating profit excludes cash adjustments. Closing cash includes them exactly once.
  const income = end + 7, revenueEnd = income + Math.max(1, book.revenues.length);
  const out = Math.max(income + 7, revenueEnd + book.adjustments.length + 1);
  const balance = out + 2;
  const detail = (n, label, amount, formula, strong = false) => {
    num('H', n, amount, formula, 'H', strong ? 8 : 6);
    text('I', n, label, 'I', strong ? 7 : 5);
  };
  detail(income, '딜러 입금', total.dealerIncome, `F${end + 4}`);
  for (let n = income + 1; n < out; n++) {
    const revenue = n <= revenueEnd, item = revenue ? book.revenues[n - income - 1] : book.adjustments[n - revenueEnd - 1];
    const label = revenue ? item?.description || '기타 입금' : item?.label ? `현금조정 · ${item.label}` : '현금조정';
    detail(n, item ? label : '', item?.amount);
  }
  detail(out, '총지출', total.expense, `L${expenseEnd}`);
  detail(out + 1, '수익금(조정 후)', total.cashNet, `${sum('H', income, out - 1)}-H${out}`, true);
  detail(balance, total.openingKnown ? '전월 잔액' : '전월 잔액 미입력', total.opening);
  const notes = [
    ['입금면제', 'M', total.yardCapExempt + total.yardExemptCount, (d, c) => (d.yardExempt ?? 0) + c.capExempt],
    ['경차', 'K', total.lightChargedCount, (_, c) => c.lightCharged],
    ['매입비면제', 'E', total.buyExemptCount, d => d.buyExempt]
  ];
  notes.forEach(([label, col, count, extract], i) => {
    const n = balance + i + 1, suffix = i === 1 ? ')' : '대)';
    const info = dealers.map(d => {
      const amount = extract(d, dealerCharges(d, book.rules));
      return amount ? `${d.name || '미기재'} ${amount}` : '';
    }).filter(Boolean).join(' ');
    const countFormula = pricing.charged(col, null);
    const details = countFormula && dealers.map((_, j) => {
      const q = `'단가 설정'!${col}${j + 4}`, who = `B${j + 3}`;
      return `IF(${q}>0,IF(${who}="","미기재",${who})&" "&${q}&" ","")`;
    }).join('&');
    put('H', n, `${label}(${count}${suffix}`, 7, countFormula ? `"${label}("&${countFormula}&"${suffix}"` : undefined);
    put('I', n, info, 5, details ? `TRIM(${details})` : undefined);
  });
  const pair = (n, title, amount, formula, strong = false) => {
    text('C', n, title, 'C', strong ? 7 : 5);
    num('D', n, amount, formula, 'E', strong ? 8 : 6);
  };
  pair(income, '수입', total.income, sum('H', income, revenueEnd));
  pair(income + 1, '지출', total.expense, `L${expenseEnd}`);
  pair(income + 2, '순수익', total.operatingNet, `D${income}-D${income + 1}`, true);
  const accounts = income + 4, bank = accounts + Math.max(3, book.accounts.length);
  for (let n = accounts; n < bank; n++) {
    const item = book.accounts[n - accounts];
    pair(n, item?.label, item?.balance);
  }
  pair(bank, '통장총액', total.bankActual, knownSum('D', accounts, bank - 1), true);

  // When the parent supplies current finance, never mix in an older saved lender list.
  const live = Object.hasOwn(options, 'inventoryFinance');
  const sources = live ? [{ label: total.financeKnown ? '등록 금융사 합계' : '조회 정보 없음', limit: total.financeLimit, used: total.financeUsed, rate: null }] : book.finance;
  const firstUsed = bank + 2, financeEnd = 3 + Math.max(3, sources.length);
  const usedEnd = firstUsed + financeEnd - 3;
  text('C', bank + 1, live ? '현재 재고금융 사용액' : '재고금융 사용액', 'E', 4);
  text('P', 2, live ? '현재 재고금융 잔여한도 · 금리' : '재고금융 잔여한도 · 금리', 'T', 4);
  text('U', 2, '약정한도', 'U', 4);
  for (let n = 3; n < financeEnd; n++) {
    const item = sources[n - 3], used = firstUsed + n - 3;
    pair(used, item?.label, item?.used);
    text('P', n, item?.label);
    const remaining = item?.limit != null && item?.used != null ? item.limit - item.used : null;
    num('Q', n, remaining, `IF(COUNT(U${n},D${used})=2,U${n}-D${used},"")`, 'R');
    num('T', n, item?.rate == null ? null : item.rate / 100, undefined, 'T', 11);
    num('U', n, item?.limit);
  }
  pair(usedEnd, '사용액 합계', total.financeUsed, knownSum('D', firstUsed, usedEnd - 1), true);
  text('P', financeEnd, '합계', 'P', 7, financeEnd + 1);
  const limits = `U3:U${financeEnd - 1}`, uses = `D${firstUsed}:D${usedEnd - 1}`, remain = `Q3:Q${financeEnd - 1}`;
  num('Q', financeEnd, total.financeRemaining,
    `IF(AND(COUNT(${remain})>0,COUNT(${remain})=COUNT(${limits}),COUNT(${remain})=COUNT(${uses})),SUM(${remain}),"")`,
    'T', 8, financeEnd + 1);
  num('U', financeEnd, total.financeLimit, knownSum('U', 3, financeEnd - 1), 'U', 8, financeEnd + 1);
  const closing = Math.max(usedEnd + 1, balance + 4);
  text('F', closing, '결산액', 'F', 9);
  num('G', closing, total.closing, `IF(ISNUMBER(H${balance}),H${balance - 1}+H${balance},"")`, 'H', 10);
  const bankRow = financeEnd + 6, difference = bankRow + 2;
  const right = (n, amount, label, formula, style = 6, end = 'U') => {
    num('P', n, amount, formula, 'P', style);
    text('Q', n, label, end, style - 1);
  };
  right(bankRow, total.bankActual, '통장총액', `IF(ISNUMBER(D${bank}),D${bank},"")`, 6, 'R');
  right(bankRow + 1, total.closing, '결산액', `IF(ISNUMBER(G${closing}),G${closing},"")`);
  right(difference, total.bankDifference, '통장 차액', `IF(COUNT(P${bankRow}:P${bankRow + 1})=2,P${bankRow}-P${bankRow + 1},"")`, 8);
  const start = difference + 2, explained = start + Math.max(4, book.differenceItems.length);
  text('P', start - 1, '금액', 'P', 4);
  text('Q', start - 1, '통장 차액 사유', 'U', 4);
  for (let n = start; n < explained; n++) {
    const item = book.differenceItems[n - start];
    right(n, item?.amount, item?.label);
  }
  right(explained, total.differenceExplained, '차액 사유 합계', knownSum('P', start, explained - 1), 8);
  right(explained + 1, total.differenceRemaining, '설명되지 않은 차액',
    `IF(ISNUMBER(P${difference}),P${difference}-SUM(P${explained}),"")`, 10);
  const status = [dealers.length < book.dealers.length ? `등록 계정과 같은 이름의 직접 입력 ${book.dealers.length - dealers.length}행은 합계에서 제외했습니다.` : '',
    typeof options.note === 'string' ? options.note.trim() : ''].filter(Boolean).join('\n');
  if (status) text('B', closing + 2, status, 'I', 2);
  const last = Math.max(41, rows.length - 1), data = [];
  for (let n = 1; n <= last; n++) {
    const line = rows[n] || [], height = Math.max(line.height > 23 ? line.height : 0, n === 1 ? 46.5 : n <= 33 ? 19.5 : 20.25);
    data.push(`<row r="${n}" ht="${height}" customHeight="1">${line.join('')}</row>`);
  }
  const sheet = worksheetXML(data, merges, widths, last, 2);
  return packageXLSX(name, `$B$1:$U$${last}`, sheet, pricing.rateSheet(), true);
}
