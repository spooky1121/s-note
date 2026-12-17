import { createBook, normalizeBook, calculate, shadowedDealerIds, countedDealers, dealerCharges, dealerFees } from './monthly-workbook-model.js?v=2.379';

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
  const sides = map => '<border>' + ['left', 'right', 'top', 'bottom'].map(side => map[side] ? `<${side} style="${map[side][0]}"><color rgb="FF${map[side][1]}"/></${side}>` : `<${side}/>`).join('') + '<diagonal/></border>';
  const xf = (fontId, fillId, borderId, numeric = false, align = 'left', indent = 0, wrap = true) => `<xf numFmtId="${numeric === 'percent' ? 165 : numeric ? 164 : 0}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"${numeric ? ' applyNumberFormat="1"' : ''}><alignment horizontal="${align}" vertical="center" ${wrap ? 'wrapText="1"' : 'shrinkToFit="1"'}${indent ? ` indent="${indent}"` : ''}/></xf>`;
  return XML + `<styleSheet xmlns="${NS}"><numFmts count="2"><numFmt numFmtId="164" formatCode="${statement ? '#,##0;[Red]-#,##0;&quot;-&quot;' : '#,##0;[Red]-#,##0;0'}"/><numFmt numFmtId="165" formatCode="0.0%"/></numFmts>`
    + '<fonts count="11">' + font(10) + font(18, true, '123E5B') + font(10, false, '475569') + font(10, true, '174A6A') + font(12, true, '123E5B')
    + font(16, true, '111827') + font(9, false, '6B7280') + font(11, true, '111827') + font(9, true, '374151') + font(10, true, '111827') + font(14, true, '111827') + '</fonts>'
    + '<fills count="7"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' + fill('CDEFFC') + fill('E0F2FE') + fill('F0F9FF') + fill('F3F4F6') + fill('F8FAFC') + '</fills>'
    + '<borders count="7"><border><left/><right/><top/><bottom/><diagonal/></border>' + border('thin') + border('medium')
    + sides({ bottom: ['thin', 'E5E7EB'] }) + sides({ top: ['thin', '9CA3AF'], bottom: ['thin', '9CA3AF'] }) + sides({ bottom: ['medium', '111827'] })
    + sides({ left: ['thin', 'E5E7EB'], right: ['thin', 'E5E7EB'], top: ['thin', 'E5E7EB'], bottom: ['thin', 'E5E7EB'] }) + '</borders>'
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="28">'
    + xf(0, 0, 0) + xf(1, 0, 0) + xf(2, 0, 0) + xf(3, 2, 1) + xf(3, 3, 1, false, 'center')
    + xf(0, 0, 1) + xf(0, 0, 1, true, 'right') + xf(3, 4, 1) + xf(3, 4, 1, true, 'right')
    + xf(4, 2, 2) + xf(4, 2, 2, true, 'right')
    + xf(0, 0, 1, 'percent', 'right')
    // 12-27: the simple statement layout (white page, hairline rules, bold totals).
    + [[5, 0, 0], [6, 0, 0], [6, 0, 0, false, 'right'], [7, 0, 5],
      [8, 5, 3], [8, 5, 3, false, 'right'], [0, 0, 3], [0, 0, 3, true, 'right'],
      [9, 0, 4], [9, 0, 4, true, 'right'], [6, 6, 6], [10, 6, 6, true, 'right'],
      [0, 0, 3, 'percent', 'right'], [6, 0, 3], [8, 5, 3, false, 'center'], [6, 0, 0, false, 'left']]
      // Amounts never wrap (Excel shows #### instead) and never indent; text keeps a one-character inset.
      .map(([font, fill, border, numeric = false, align = 'left']) => (numeric ? xf(font, fill, border, numeric, align, 0, false) : xf(font, fill, border, numeric, align, 1))).join('')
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

function worksheetXML(rows, merges, widths, lastRow, frozenRows, layout = {}) {
  const lastColumn = columns[widths.length - 1], firstCell = 'A' + (frozenRows + 1);
  const pane = frozenRows ? `<pane ySplit="${frozenRows}" topLeftCell="${firstCell}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="${firstCell}" sqref="${firstCell}"/>` : '<selection activeCell="B1" sqref="B1"/>';
  return XML + `<worksheet xmlns="${NS}" xmlns:r="${REL}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${lastColumn}${lastRow}"/>`
    + `<sheetViews><sheetView showGridLines="0" zoomScale="${layout.zoom || 80}" workbookViewId="0">${pane}</sheetView></sheetViews>`
    + '<sheetFormatPr defaultRowHeight="25"/><cols>' + widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('') + '</cols>'
    + '<sheetData>' + rows.join('') + '</sheetData>' + (merges.length ? `<mergeCells count="${merges.length}">` + merges.map(ref => `<mergeCell ref="${ref}"/>`).join('') + '</mergeCells>' : '')
    + (layout.center ? '<printOptions horizontalCentered="1"/>' : '') + `<pageMargins left="${layout.margin ?? 0.25}" right="${layout.margin ?? 0.25}" top="0.35" bottom="0.35" header="0.15" footer="0.15"/><pageSetup paperSize="9" orientation="${layout.orientation || 'landscape'}" fitToWidth="1" fitToHeight="${layout.fitHeight ? 1 : 0}"/>`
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
  function rateSheet(look) {
    if (!settings.size) return null;
    // The statement restyles the same cells; the legacy export keeps its palette.
    const style = id => look ? ({ 1: 12, 2: 13, 4: 26, 5: 18, 6: 19 })[id] : id;
    const widths = [28, 22, 22, 22];
    const headers = [book.columnLabels.dealers.name, '매입 단가', '매도 단가', '마당비 단가'];
    if (detailed) {
      headers.push('매입비 면제', '마당비 면제', '경차', '매입비 부과', '마당비 대상', '마당비 부과', '경차 부과', '상한 초과', '마당비 면제 합계');
      widths.push(15, 15, 11, 15, 15, 15, 14, 14, 20);
    }
    const rows = [], last = columns[widths.length - 1], merges = [`A1:${last}1`];
    const add = (values, style0, height) => {
      const n = rows.length + 1;
      const cells = widths.map((_, i) => {
        const item = values[i], numeric = style0 === 5 && i > 0;
        return cell(columns[i] + n, item?.formula ? item.value : item, style(numeric ? 6 : style0), item?.formula);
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
    return { xml: worksheetXML(rows, merges, widths, rows.length, 3, look ? { zoom: 100 } : {}), range: `$A$1:$${last}$${rows.length}` };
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

/**
 * Build the operating settlement statement: one portrait A4 sheet, read top to
 * bottom (summary → dealers → income and expenses → bank → inventory finance),
 * with live formulas and the rate sheet behind it. No side effects.
 */
export function buildStatementXLSX(value, allBooks = [], options = {}) {
  const book = normalizeBook(value), total = calculate(book, allBooks, options);
  const filled = (row, fields) => fields.some(field => row?.[field] !== null && row?.[field] !== undefined && row[field] !== '');
  const atLeastOne = list => (list.length ? list : [null]);
  const template = createBook(book.month);
  const kept = (row, group, labelField, amountField) => row[amountField] !== null
    || (!!row[labelField] && !template[group].some(item => (item.label ?? item.description) === row[labelField]));
  // Blank template rows hold no amounts, so leaving them out never changes a total.
  const dealers = countedDealers(book).filter(row => filled(row, ['name', 'buyCount', 'sellCount', 'buyExempt', 'yardExempt', 'lightCount', 'buyFee', 'sellFee', 'yardFee', 'memo']));
  const name = `${Number(book.month.slice(5))}월`;
  const pricing = configureFees(book, options.dealerRates, dealers, name, 'C', 'D');
  const S = { title: 12, muted: 13, mutedRight: 14, section: 15, head: 16, headRight: 17, text: 18, num: 19,
    totalText: 20, totalNum: 21, cardLabel: 22, cardValue: 23, percent: 24, note: 25, headCenter: 26, plainMuted: 27 };
  const widths = [2, 18, 8, 8, 15, 15, 15, 15, 18];
  const rows = [], merges = [];
  function put(col, row, value, style, formula, end = col) {
    const first = columns.indexOf(col), last = columns.indexOf(end);
    if (end !== col) merges.push(`${col}${row}:${end}${row}`);
    const line = rows[row] ??= [];
    for (let i = first; i <= last; i++) {
      const start = i === first;
      line[i] = cell(columns[i] + row, start ? value ?? null : null, style, start ? formula : undefined);
    }
    if (typeof value === 'number') {
      // Bold and the 14pt card digits are wider than the 10pt body; leave room so Excel never shows ####.
      const scale = style === S.cardValue ? 1.55 : style === S.totalNum ? 1.15 : 1.05;
      const extent = Math.ceil((Math.abs(value).toLocaleString('en-US').length + (value < 0 ? 1 : 0)) * scale) + 3;
      const width = widths.slice(first, last + 1).reduce((a, b) => a + b);
      if (extent > width) widths[last] += extent - width;
    } else if (typeof value === 'string' && value) {
      const width = widths.slice(first, last + 1).reduce((a, b) => a + b);
      line.height = Math.max(line.height || 0, rowHeight([[value, width]], 20));
    }
  }
  const height = (row, value) => { (rows[row] ??= []).height = value; };
  const sum = (col, start, end) => `SUM(${col}${start}:${col}${end})`;
  const knownSum = (col, start, end) => `IF(COUNT(${col}${start}:${col}${end}),${sum(col, start, end)},"")`;
  let r = 1;
  const section = title => {
    r += 1; height(r, 10); r += 1;
    put('B', r, title, S.section, undefined, 'I'); height(r, 26);
    r += 1;
  };

  // Title and summary cards. Card values are filled once the rows they read exist.
  const company = typeof options.companyName === 'string' ? options.companyName.trim() : '';
  const [year, month] = book.month.split('-').map(Number), lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  put('B', 1, `${company} ${year}년 ${name} 결산서`.trim(), S.title, undefined, 'G'); height(1, 34);
  put('H', 1, '단위  원 · 대', S.mutedRight, undefined, 'I');
  put('B', 2, `정산 기간  ${book.month}-01 ~ ${book.month}-${String(lastDay).padStart(2, '0')}`, S.plainMuted, undefined, 'I'); height(2, 18);
  height(3, 10);
  const cards = [['B', 'C', '수입 합계'], ['D', 'E', '지출 합계'], ['F', 'G', '순수익'], ['H', 'I', '이번 달 결산액']];
  for (const [from, to, label] of cards) put(from, 4, label, S.cardLabel, undefined, to);
  height(4, 20); height(5, 32);
  const statusRow = 6;
  height(statusRow, 20);
  r = statusRow;

  // 1. Dealers
  section('1. 딜러별 입금');
  ['딜러', '매입', '매도', '매입비', '매도관리비', '마당비', '합계', '비고'].forEach((label, i) => put(columns[i + 1], r, label, i === 0 || i === 7 ? S.head : S.headRight));
  height(r, 22);
  const dealerStart = r + 1;
  atLeastOne(dealers).forEach((row, index) => {
    const n = dealerStart + index;
    put('B', n, row?.name || (row ? '미기재' : ''), S.text);
    put('C', n, row?.buyCount, S.num);
    put('D', n, row?.sellCount, S.num);
    if (row) pricing.bind(row, n);
    for (const [col, field, rate, unit] of [['E', 'buyFee', 'buyRate', 'B'], ['F', 'sellFee', 'sellRate', 'C'], ['G', 'yardFee', 'yardRate', 'D']]) {
      const amount = row && pricing.fee(row, n, field, rate, unit);
      put(col, n, amount?.value, S.num, amount?.formula);
    }
    // The blank placeholder row (no dealers yet) stays empty until fees are typed into it in Excel, then sums like any row.
    put('H', n, row ? (row.buyFee ?? 0) + (row.sellFee ?? 0) + (row.yardFee ?? 0) : '', S.num, row ? `SUM(E${n}:G${n})` : `IF(COUNT(E${n}:G${n})=0,"",SUM(E${n}:G${n}))`);
    put('I', n, row?.memo || '', S.text);
    height(n, Math.max(rows[n].height || 0, 21));
  });
  const dealerTotal = dealerStart + Math.max(1, dealers.length);
  put('B', dealerTotal, '합계', S.totalText);
  [['C', 'buyCount'], ['D', 'sellCount'], ['E', 'buyFee'], ['F', 'sellFee'], ['G', 'yardFee'], ['H', 'dealerIncome']]
    .forEach(([col, field]) => put(col, dealerTotal, total[field], S.totalNum, sum(col, dealerStart, dealerTotal - 1)));
  put('I', dealerTotal, '', S.totalText);
  height(dealerTotal, 22);
  r = dealerTotal + 1;
  const chargedBuy = pricing.charged('H', `C${dealerTotal}`), chargedYard = pricing.charged('J', `D${dealerTotal}`);
  put('B', r, '부과 대수', S.note);
  put('C', r, `매입비 ${total.buyChargedCount}대`, S.note, `"매입비 "&${chargedBuy}&"대"`, 'D');
  put('E', r, `매도관리비 ${total.sellCount}대`, S.note, `"매도관리비 "&D${dealerTotal}&"대"`, 'F');
  put('G', r, `마당비 ${total.yardChargedCount}대`, S.note, `"마당비 "&${chargedYard}&"대"`, 'I');
  const notes = [
    ['마당비 면제', 'M', total.yardCapExempt + total.yardExemptCount, (d, c) => (d.yardExempt ?? 0) + c.capExempt],
    ['경차', 'K', total.lightChargedCount, (_, c) => c.lightCharged],
    ['매입비 면제', 'E', total.buyExemptCount, d => d.buyExempt]
  ];
  for (const [label, col, count, extract] of notes) {
    // With the detailed rate sheet the line stays (as a live formula) even at 0, so later edits in Excel show up.
    if (!count && !pricing.charged(col, null)) continue;
    r += 1;
    const info = dealers.map(d => {
      const amount = extract(d, dealerCharges(d, book.rules));
      return amount ? `${d.name || '미기재'} ${amount}` : '';
    }).filter(Boolean).join(' · ');
    const countFormula = pricing.charged(col, null);
    const details = countFormula && dealers.map((_, j) => {
      const q = `'단가 설정'!${col}${j + 4}`, who = `B${dealerStart + j}`;
      return `IF(${q}>0,IF(${who}="","미기재",${who})&" "&${q}&" · ","")`;
    }).join('&');
    put('B', r, `${label} ${count}대`, S.note, countFormula ? `"${label} "&${countFormula}&"대"` : undefined);
    put('C', r, info, S.note, details ? `IFERROR(LEFT(${details},LEN(${details})-3),"")` : undefined, 'I');
  }

  // 2. Income and expenses side by side, then the cash result under them.
  section('2. 수입 · 지출');
  put('B', r, '수입 항목', S.head, undefined, 'D'); put('E', r, '금액', S.headRight);
  put('F', r, '지출 항목', S.head, undefined, 'H'); put('I', r, '금액', S.headRight);
  height(r, 22);
  // Only untouched template rows (blank, or a default category such as 주차비 with no amount) are left out.
  const revenues = book.revenues.filter(row => kept(row, 'revenues', 'description', 'amount'));
  const expenses = atLeastOne(book.expenses.filter(row => kept(row, 'expenses', 'label', 'amount')));
  const incomeStart = r + 1, lines = Math.max(1 + revenues.length, expenses.length);
  for (let i = 0; i < lines; i++) {
    const n = incomeStart + i;
    if (i === 0) { put('B', n, '딜러 입금', S.text, undefined, 'D'); put('E', n, total.dealerIncome, S.num, `H${dealerTotal}`); }
    else { const item = revenues[i - 1]; put('B', n, item ? item.description || '기타 입금' : '', S.text, undefined, 'D'); put('E', n, item?.amount, S.num); }
    const expense = expenses[i];
    put('F', n, expense ? expense.label || '지출' : '', S.text, undefined, 'H');
    put('I', n, expense?.amount, S.num);
    height(n, Math.max(rows[n].height || 0, 21));
  }
  const ieTotal = incomeStart + lines;
  put('B', ieTotal, '수입 합계', S.totalText, undefined, 'D'); put('E', ieTotal, total.income, S.totalNum, sum('E', incomeStart, ieTotal - 1));
  put('F', ieTotal, '지출 합계', S.totalText, undefined, 'H'); put('I', ieTotal, total.expense, S.totalNum, sum('I', incomeStart, ieTotal - 1));
  height(ieTotal, 22);
  r = ieTotal + 1; height(r, 8);
  const resultLine = (label, amount, formula, strong = false, labelFormula) => {
    r += 1;
    put('B', r, label, strong ? S.totalText : S.text, labelFormula?.(r), 'D');
    put('E', r, amount, strong ? S.totalNum : S.num, formula);
    height(r, strong ? 22 : 21);
    return r;
  };
  // Operating profit excludes cash adjustments. Closing cash includes them exactly once.
  const netRow = resultLine('순수익 (수입 − 지출)', total.operatingNet, `E${ieTotal}-I${ieTotal}`, true);
  const adjustments = book.adjustments.filter(row => kept(row, 'adjustments', 'label', 'amount'));
  const adjustStart = r + 1;
  for (const item of adjustments) resultLine(item.label ? `현금조정 · ${item.label}` : '현금조정', item.amount);
  const cashRow = resultLine('현금조정 후 정산', total.cashNet, adjustments.length ? `E${netRow}+${sum('E', adjustStart, r)}` : `E${netRow}`);
  // The label follows the amount cell, so a carry typed (or cleared) later in Excel relabels itself. 0 and negatives are known.
  const openingRow = resultLine(total.openingKnown ? '전월 잔액' : '전월 잔액 (미입력)', total.opening, undefined, false,
    n => `IF(ISNUMBER(E${n}),"전월 잔액","전월 잔액 (미입력)")`);
  const closingRow = resultLine('이번 달 결산액', total.closing, `IF(ISNUMBER(E${openingRow}),E${cashRow}+E${openingRow},"")`, true);

  // 3. Bank reconciliation: balances on the left, the comparison and its reasons on the right.
  section('3. 통장 대조');
  put('B', r, '계좌', S.head, undefined, 'D'); put('E', r, '잔액', S.headRight);
  put('F', r, '대조 항목', S.head, undefined, 'H'); put('I', r, '금액', S.headRight);
  height(r, 22);
  const top = r + 1;
  const accounts = atLeastOne(book.accounts.filter(row => kept(row, 'accounts', 'label', 'balance')));
  accounts.forEach((item, i) => { put('B', top + i, item?.label || '', S.text, undefined, 'D'); put('E', top + i, item?.balance, S.num); });
  const bankRow = top + accounts.length;
  put('B', bankRow, '통장 총액', S.totalText, undefined, 'D');
  put('E', bankRow, total.bankActual, S.totalNum, knownSum('E', top, bankRow - 1));
  let k = top;
  const right = (label, amount, formula, strong = false) => {
    put('F', k, label, strong ? S.totalText : S.text, undefined, 'H');
    put('I', k, amount, strong ? S.totalNum : S.num, formula);
    return k++;
  };
  const bankRef = right('통장 총액', total.bankActual, `IF(ISNUMBER(E${bankRow}),E${bankRow},"")`);
  const closingRef = right('이번 달 결산액', total.closing, `IF(ISNUMBER(E${closingRow}),E${closingRow},"")`);
  const differenceRow = right('차액 (통장 − 결산)', total.bankDifference, `IF(COUNT(I${bankRef}:I${closingRef})=2,I${bankRef}-I${closingRef},"")`, true);
  const reasons = book.differenceItems.filter(row => kept(row, 'differenceItems', 'label', 'amount'));
  const reasonStart = k;
  for (const item of reasons) right(`사유 · ${item.label || '미기재'}`, item.amount);
  const explainedRow = right('차액 사유 합계', total.differenceExplained, reasons.length ? knownSum('I', reasonStart, k - 1) : '""');
  const remainingRow = right('설명되지 않은 차액', total.differenceRemaining, `IF(ISNUMBER(I${differenceRow}),I${differenceRow}-SUM(I${explainedRow}),"")`, true);
  r = Math.max(bankRow, remainingRow);
  for (let n = top; n <= r; n++) height(n, Math.max(rows[n]?.height || 0, 21));

  // 4. Inventory finance. When the parent supplies current finance, never mix in an older saved lender list.
  section('4. 재고금융');
  const live = Object.hasOwn(options, 'inventoryFinance');
  put('B', r, live ? '금융사 (현재 조회)' : '금융사', S.head, undefined, 'D');
  ['금리', '약정한도', '사용액'].forEach((label, i) => put(columns[4 + i], r, label, S.headRight));
  put('H', r, '잔여한도', S.headRight, undefined, 'I');
  height(r, 22);
  const sources = live ? [{ label: total.financeKnown ? '등록 금융사 합계' : '조회 정보 없음', limit: total.financeLimit, used: total.financeUsed, rate: null }]
    : atLeastOne(book.finance.filter(row => filled(row, ['label', 'limit', 'used', 'rate'])));
  const financeStart = r + 1;
  sources.forEach((item, i) => {
    const n = financeStart + i;
    put('B', n, item?.label || '', S.text, undefined, 'D');
    put('E', n, item?.rate == null ? null : item.rate / 100, S.percent);
    put('F', n, item?.limit, S.num);
    put('G', n, item?.used, S.num);
    put('H', n, item?.limit != null && item?.used != null ? item.limit - item.used : null, S.num, `IF(COUNT(F${n},G${n})=2,F${n}-G${n},"")`, 'I');
    height(n, 21);
  });
  const financeTotal = financeStart + sources.length, span = `${financeStart}:`;
  put('B', financeTotal, '합계', S.totalText, undefined, 'D');
  put('E', financeTotal, '', S.totalText);
  put('F', financeTotal, total.financeLimit, S.totalNum, knownSum('F', financeStart, financeTotal - 1));
  put('G', financeTotal, total.financeUsed, S.totalNum, knownSum('G', financeStart, financeTotal - 1));
  const remain = `H${financeStart}:H${financeTotal - 1}`, limits = `F${financeStart}:F${financeTotal - 1}`, uses = `G${financeStart}:G${financeTotal - 1}`;
  put('H', financeTotal, total.financeRemaining,
    S.totalNum, `IF(AND(COUNT(${remain})>0,COUNT(${remain})=COUNT(${limits}),COUNT(${remain})=COUNT(${uses})),SUM(${remain}),"")`, 'I');
  height(financeTotal, 22);
  void span;
  r = financeTotal;

  const status = [countedDealers(book).length < book.dealers.length ? `등록 계정과 같은 이름의 직접 입력 ${book.dealers.length - countedDealers(book).length}행은 합계에서 제외했습니다.` : '',
    typeof options.note === 'string' ? options.note.trim() : ''].filter(Boolean).join('\n');
  if (status) { r += 2; put('B', r, status, S.plainMuted, undefined, 'I'); }

  // Summary cards and the reconciliation line read the live cells below.
  put('B', 5, total.income, S.cardValue, `E${ieTotal}`, 'C');
  put('D', 5, total.expense, S.cardValue, `I${ieTotal}`, 'E');
  put('F', 5, total.operatingNet, S.cardValue, `E${netRow}`, 'G');
  put('H', 5, total.closing, S.cardValue, `E${closingRow}`, 'I');
  const remaining = total.differenceRemaining;
  const statusText = remaining === null ? (total.closingKnown ? '통장 잔액을 입력하면 대조합니다' : '전월 잔액이 없어 결산액을 확정하지 못했습니다')
    : remaining === 0 ? '통장 대조 일치' : `통장 대조 · 설명되지 않은 차액 ${remaining.toLocaleString('en-US')}원`;
  put('B', statusRow, statusText, S.plainMuted,
    `IF(ISNUMBER(I${remainingRow}),IF(I${remainingRow}=0,"통장 대조 일치","통장 대조 · 설명되지 않은 차액 "&TEXT(I${remainingRow},"#,##0")&"원"),IF(ISNUMBER(E${closingRow}),"통장 잔액을 입력하면 대조합니다","전월 잔액이 없어 결산액을 확정하지 못했습니다"))`, 'I');

  const last = r, data = [];
  for (let n = 1; n <= last; n++) {
    const line = rows[n] || [];
    data.push(`<row r="${n}" ht="${line.height || 20}" customHeight="1">${line.filter(Boolean).join('')}</row>`);
  }
  const sheet = worksheetXML(data, merges, widths, last, 0, { orientation: 'portrait', zoom: 100, margin: 0.4, fitHeight: true, center: true });
  return packageXLSX(name, `$A$1:$I$${last}`, sheet, pricing.rateSheet(true), true);
}
