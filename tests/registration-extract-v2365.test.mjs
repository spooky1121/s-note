import test from 'node:test';
import assert from 'node:assert/strict';
import { extractRegistrationDetails, registrationWords, REGISTRATION_EXTRA_KEYS, fillEmptyRegistrationFields } from '../functions/_shared/registration-extract.mjs';
import { parseDocument } from '../functions/api/ocr.js';

// Resident-number shaped test values are built at run time with a valid check digit,
// so no checksum-valid literal is stored in the repository (S1-02). Synthetic only.
const syntheticResidentNumber = (front, back6) => { const digits = front + back6; const weights = [2, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5]; const sum = [...digits].reduce((total, digit, index) => total + Number(digit) * weights[index], 0); return front + '-' + back6 + ((11 - sum % 11) % 10); };
const SYNTHETIC_RRN = syntheticResidentNumber('840408', '200000');

// Synthetic Vision-shaped annotations modelled on the 2019~2025 registration layouts.
// No real owner, number or photo is used. Coordinates follow the printed grid.
const word = (text, x, y, w = Math.max(14, [...text].length * 16), h = 22, confidence) => ({
  ...(confidence !== undefined ? { confidence } : {}),
  symbols: [...text].map(t => ({ text: t })),
  boundingBox: { vertices: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }] }
});
const line = (y, ...items) => items.map(([text, x, w]) => word(text, x, y, w));
const doc = (words, text) => ({ text: text ?? words.map(w => w.symbols.map(s => s.text).join('')).join(' '), pages: [{ blocks: [{ paragraphs: [{ words }] }] }] });
const rotate90 = annotation => {
  // Clockwise sideways photo: (x, y) -> (H - y, x). Vertex order keeps text direction.
  const H = 3000, out = structuredClone(annotation);
  for (const w of out.pages[0].blocks[0].paragraphs[0].words) w.boundingBox.vertices = w.boundingBox.vertices.map(({ x, y }) => ({ x: H - y, y: x }));
  return out;
};

function formA({ first = ['2021', '년', '05', '월', '26', '일'], fuel = '휘발유(무연)', cylinders = ['6기통'], inspections = [['2021-05-26', '2025-05-25', '', '']], extraLines = [], engine = 'G6DN', price = '29,959,667' } = {}) {
  const words = [
    ...line(40, ['위반하기', 600], ['쉬운', 700], ['사항', 760]),
    ...line(100, ['제', 60], ['202305-036217', 100, 200], ['호', 330], ['최초등록일:', 900, 160], ...first.map((t, i) => [t, 1100 + i * 60, 50])),
    ...line(160, ['①', 20, 16], ['자동차등록번호', 50, 200], ['123가4567', 280, 140], ['②', 800, 16], ['차', 830], ['종', 960], ['대형', 1050], ['승용', 1120], ['③', 1250, 16], ['용도', 1280], ['자가용', 1380]),
    ...line(220, ['④', 20, 16], ['차', 50], ['명', 240], ['가상SUV(VIRTUAL)', 280, 260], ['⑤', 800, 16], ['형식', 830], ['및', 900], ['모델연도', 940, 100], ['LX7EBE-52X-G3A', 1050, 220], ['2022', 1400, 70]),
    ...line(280, ['⑥', 20, 16], ['차대번호', 50, 120], ['KMHR581EBNU330335', 280, 300], ['⑦', 800, 16], ['원동기형식', 830, 160], ...(engine ? [[engine, 1050, 80]] : [])),
    ...line(340, ['⑨', 20, 16], ['성명(명칭)', 50, 150], ['가상상사', 280, 120], ['⑩', 800, 16], ['주민(법인)', 830, 150], ['000000-0000000', 1050, 220]),
    ...line(400, ['⑪', 20, 16], ['주', 50], ['소', 240], ['가상시', 280, 80], ['가상로', 370, 80], ['1', 460]),
    ...line(600, ['4.', 800], ['검사유효기간', 830, 180]),
    ...line(700, ['⑫', 20, 16], ['제원관리번호', 50, 180], ['A08-1-00115-0237-1321', 280, 320]),
    ...line(760, ['⑬', 20, 16], ['길', 50], ['이', 90], ['4980', 280, 70], ['mm', 360, 30], ['⑭', 420, 16], ['너', 450], ['비', 490], ['1975', 640, 70], ['mm', 720, 30]),
    ...line(820, ['⑮', 20, 16], ['높', 50], ['이', 90], ['1750', 280, 70], ['mm', 360, 30], ['⑯', 420, 16], ['총중량', 450, 90], ['2335', 640, 70], ['kg', 720, 30]),
    ...line(880, ['⑰', 20, 16], ['배기량', 50, 90], ['3778', 280, 70], ['cc', 360, 30], ['⑱', 420, 16], ['정격출력', 450, 120], ['295/6000', 600, 130], ['Ps/rpm', 735, 60]),
    ...line(940, ['⑲', 20, 16], ['승차정원', 50, 120], ['7', 300, 14], ['명', 330], ['⑳', 420, 16], ['최대적재량', 450, 150], ['0', 700, 14], ['kg', 720, 30]),
    ...line(985, [fuel, 600, 150]),
    ...line(1010, ['㉑', 20, 16], ['기통수', 50, 90], ...cylinders.map((t, i) => [t, 300 + i * 40, 60]), ['㉒', 420, 16], ['연료의', 450, 90], ['종류', 545, 60]),
    ...line(1040, ['(연비:', 610, 80], ['9.3', 700, 40], ['km/L)', 745, 60]),
    ...line(1100, ['유의사항', 20, 100], ['사용연료의', 130, 140], ['종류가', 280, 90], ['전기인', 380, 90], ['경우', 480, 60]),
    ...inspections.flatMap((r, i) => line(700 + i * 50, [r[0], 820, 150], [r[1], 975, 150], ...(r[2] ? [[r[2], 1260, 90]] : []), ...(r[3] ? [[r[3], 1450, 100]] : []))),
    ...line(1400, ['자동차', 820, 90], ['출고(취득)가격(부가세제외)', 915, 330], [':', 1250, 10], ...(price ? [[price, 1380, 160], ['원', 1545]] : [])),
    ...extraLines
  ];
  return doc(words);
}

test('form A: identity, specification, inspection and price fields with agreed keys', () => {
  const a = formA();
  const base = parseDocument(a);
  const x = extractRegistrationDetails(a, base);
  for (const key of REGISTRATION_EXTRA_KEYS) assert(Object.hasOwn(x, key), key);
  assert.equal(x.formType, 'A'); assert.equal(x.documentNumber, '202305-036217');
  assert.equal(x.firstRegistrationDate, '2021-05-26');
  assert.equal(x.vehicleType, '대형 승용'); assert.equal(x.usage, '자가용');
  assert.equal(x.engineType, 'G6DN'); assert.equal(x.modelYear, '2022');
  assert.equal(x.specManagementNumber, 'A08-1-00115-0237-1321');
  assert.deepEqual([x.lengthMm, x.widthMm, x.heightMm, x.grossWeightKg, x.maxPayloadKg], [4980, 1975, 1750, 2335, 0]);
  assert.deepEqual([x.displacementCc, x.cylinderCount, x.ratedPower, x.ratedPowerUnit, x.ratedPowerRpm, x.seatingCapacity], [3778, 6, 295, 'PS', 6000, 7]);
  assert.deepEqual([x.fuelType, x.fuelEfficiency, x.fuelEfficiencyUnit], ['휘발유(무연)', 9.3, 'km/L']);
  assert.deepEqual(x.latestInspection, { validFrom: '2021-05-26', validUntil: '2025-05-25', inspectionType: null });
  assert.equal(x.acquisitionPriceExVatWon, 29959667);
  assert.deepEqual(x.meta.warnings, []); assert.equal(x.meta.source.firstRegistrationDate, 'ocr');
  assert.deepEqual(Object.keys(base).sort(), ['manufactureYearMonth', 'model', 'plate', 'registrationFormat', 'vin', 'year'], 'Existing six fields are unchanged');
});

test('unrecognised fields are null, never guessed', () => {
  const x = extractRegistrationDetails({ text: '자동차등록증' });
  for (const key of REGISTRATION_EXTRA_KEYS.filter(k => k !== 'formType')) assert.equal(x[key], null, key);
  assert.equal(extractRegistrationDetails({}).formType, null);
});

test('owner name, resident/corporate number, birth date and address never appear, even when misprinted into a field', () => {
  const x = JSON.stringify(extractRegistrationDetails(formA()));
  for (const secret of ['가상상사', '000000-0000000', '가상로', '가상시']) assert(!x.includes(secret), secret);
  const leak = formA({ extraLines: line(282, [SYNTHETIC_RRN, 1140, 200]) });
  const y = extractRegistrationDetails(leak);
  assert.equal(y.engineType, 'G6DN', 'Engine type stops before an adjacent misprint');
  assert(!JSON.stringify(y).includes('840408'), 'A resident-number shaped value is never returned');
  const shifted = formA({ extraLines: line(281, [SYNTHETIC_RRN, 1050, 200]) });
  assert(!JSON.stringify(extractRegistrationDetails(shifted)).includes(SYNTHETIC_RRN.slice(7)));
});

test('broken first-registration date: confirmed restoration only when a surviving digit agrees, otherwise a candidate', () => {
  const confirmed = extractRegistrationDetails(formA({ first: ['2020년', '07월', '1?일'], inspections: [['2020-07-10', '2024-07-09', '', '']] }));
  assert.equal(confirmed.firstRegistrationDate, '2020-07-10'); assert.equal(confirmed.meta.source.firstRegistrationDate, 'inspection');
  assert.deepEqual(confirmed.meta.warnings, ['FIRST_REGISTRATION_FROM_INSPECTION']);
  const unsure = extractRegistrationDetails(formA({ first: ['2020년', '0월', '1일'], inspections: [['2020-07-10', '2024-07-09', '', '']] }));
  assert.equal(unsure.firstRegistrationDate, null);
  assert.equal(unsure.meta.candidates.firstRegistrationDate, '2020-07-10'); assert.deepEqual(unsure.meta.warnings, ['FIRST_REGISTRATION_CANDIDATE']);
  const later = extractRegistrationDetails(formA({ first: ['2017년', '0월', '1일'], inspections: [['2021-09-26', '2023-09-25', '56409', '정기검사']] }));
  assert.equal(later.firstRegistrationDate, null); assert.equal(later.meta.candidates, undefined, 'A later inspection row is never a candidate');
});

test('latest inspection period and kind; spaced and glued dates; mileage is never returned', () => {
  const x = extractRegistrationDetails(formA({ inspections: [['2021-07-21', '2023-07-20', '48942', '정기검사'], ['2023-07-212025-07-20', '', '70249', '종합검사']] }));
  assert.deepEqual(x.latestInspection, { validFrom: '2023-07-21', validUntil: '2025-07-20', inspectionType: '종합검사' });
  assert.equal(Object.hasOwn(x.latestInspection, 'mileageKm'), false);
  const json = JSON.stringify(x);
  assert(!json.includes('48942') && !json.includes('70249') && !/mileage/i.test(json), 'No mileage value, key or warning');
  const down = extractRegistrationDetails(formA({ inspections: [['2021-07-21', '2023-07-20', '99913', '종합검사'], ['2023-07-21', '2025-07-20', '82219', '종합검사']] }));
  assert(!down.meta.warnings.some(w => /MILEAGE/.test(w)));
  assert(x.meta.warnings.includes('FIRST_REGISTRATION_DIFFERS_FROM_INSPECTION'), 'A same-year first inspection row that disagrees is flagged');
  assert.equal(x.firstRegistrationDate, null, 'fix8: neither date is confirmed'); assert.equal(x.meta.candidates.firstRegistrationDate, '2021-07-21');
  assert(x.meta.warnings.includes('FIRST_REGISTRATION_CANDIDATE'));
});

test('overlapping cylinder print and fuel notes: no guess, no 전기 from the notes', () => {
  assert.equal(extractRegistrationDetails(formA({ cylinders: ['4', '기통'] })).cylinderCount, 4);
  assert.equal(extractRegistrationDetails(formA({ cylinders: ['계통'] })).cylinderCount, null);
  assert.notEqual(extractRegistrationDetails(formA({ fuel: '' })).fuelType, '전기', 'General notes mentioning 전기 are not the fuel');
  assert.equal(extractRegistrationDetails(formA({ fuel: '하이브리드(휘발유+ 전기)' })).fuelType, '하이브리드(휘발유+전기)');
  assert.equal(extractRegistrationDetails(formA({ fuel: '경유' })).fuelType, '경유');
});

test('electric vehicles: battery cells are not read as displacement/cylinders, km/L efficiency is dropped', () => {
  const ev = extractRegistrationDetails(formA({ fuel: '전기' }));
  assert.equal(ev.fuelType, '전기'); assert.equal(ev.displacementCc, null); assert.equal(ev.cylinderCount, null);
  assert.equal(ev.fuelEfficiency, null, 'A km/L unit is inconsistent with an electric vehicle');
  const kwh = formA({ fuel: '전기' });
  for (const w of kwh.pages[0].blocks[0].paragraphs[0].words) if (w.symbols.map(s => s.text).join('') === 'km/L)') w.symbols = [...'km/kWh)'].map(text => ({ text }));
  const k = extractRegistrationDetails(kwh); assert.deepEqual([k.fuelEfficiency, k.fuelEfficiencyUnit], [9.3, 'km/kWh']);
});

test('form B (2025) and 2026 revisions are recognised; year-month model cell is not a model year', () => {
  const b = formA({ extraLines: line(20, ['자동차등록규칙', 100, 200], ['개정', 320], ['2025.', 380, 60], ['02.', 445, 40], ['21.', 490, 40]) });
  for (const w of b.pages[0].blocks[0].paragraphs[0].words) {
    const t = w.symbols.map(s => s.text).join('');
    if (t === '모델연도') w.symbols = [...'제작연월'].map(text => ({ text }));
    if (t === '2022') w.symbols = [...'2021-09'].map(text => ({ text }));
  }
  b.text = b.pages[0].blocks[0].paragraphs[0].words.map(w => w.symbols.map(s => s.text).join('')).join(' ');
  const x = extractRegistrationDetails(b);
  assert.equal(x.formType, 'B'); assert.equal(x.modelYear, null);
  assert.equal(extractRegistrationDetails({ text: '자동차등록규칙 [별지 제1호서식] <개정 2026. 4. 28.> 자동차등록증' }).formType, 'B2026');
});

test('a sideways (90°) photo gives the same fields after upright normalisation', () => {
  const upright = extractRegistrationDetails(formA());
  const sideways = extractRegistrationDetails(rotate90(formA()));
  for (const key of ['firstRegistrationDate', 'vehicleType', 'usage', 'engineType', 'modelYear', 'lengthMm', 'displacementCc', 'seatingCapacity', 'fuelType', 'acquisitionPriceExVatWon']) assert.deepEqual(sideways[key], upright[key], key);
  assert(registrationWords(rotate90(formA())).every(w => w.x1 > w.x0 && w.y1 > w.y0));
});

test('VIN year code differing from the model year is a warning only', () => {
  const x = extractRegistrationDetails(formA(), { vin: 'KMHR581EBMU330335' });
  assert.equal(x.modelYear, '2022'); assert.deepEqual(x.meta.warnings, ['VIN_YEAR_DIFFERS']);
});

test('per-field OCR confidence is kept separate from validation warnings', () => {
  const a = formA();
  for (const w of a.pages[0].blocks[0].paragraphs[0].words) w.confidence = w.symbols.map(s => s.text).join('') === '4980' ? 0.42 : 0.98;
  const x = extractRegistrationDetails(a);
  assert.equal(x.meta.confidence.lengthMm, 0.42); assert.equal(x.meta.confidence.displacementCc, 0.98); assert.deepEqual(x.meta.warnings, []);
});

test('text-only annotation degrades gracefully', () => {
  const x = extractRegistrationDetails({ text: '자동차등록증\n제 202302-033221 호\n최초등록일: 2013 년 04 월 02 일\n제원관리번호 A08-1-00084-0078-1212\n자동차 출고(취득)가격(부가세제외) : 21,839,091 원' });
  assert.equal(x.documentNumber, '202302-033221'); assert.equal(x.firstRegistrationDate, '2013-04-02');
  assert.equal(x.specManagementNumber, 'A08-1-00084-0078-1212'); assert.equal(x.acquisitionPriceExVatWon, 21839091);
});

// ---- v2.365 fix1: review findings (owner data, grouped numbers, inspection table, EV / B2026, pages)
const wordsIn = a => a.pages[0].blocks[0].paragraphs[0].words;
const textOf = w => w.symbols.map(s => s.text).join('');
// Replaces one printed word with several adjacent words, as Vision splits "2,340" into "2" "," "340".
function split(a, from, pieces) {
  const list = wordsIn(a), i = list.findIndex(w => textOf(w) === from);
  const { x, y } = list[i].boundingBox.vertices[0];
  let cx = x;
  const out = pieces.map(t => { const w = word(t, cx, y, Math.max(10, [...t].length * 14)); cx += Math.max(10, [...t].length * 14) + 4; return w; });
  list.splice(i, 1, ...out);
  return a;
}
const relabel = (a, from, to) => { for (const w of wordsIn(a)) if (textOf(w) === from) w.symbols = [...to].map(text => ({ text })); return a; };

test('fix1: an empty price cell never reads the owner corporate number on the next row', () => {
  const a = formA({ price: '', extraLines: line(1445, ['소유자', 820, 90], ['법인등록번호', 915, 180], ['1234567890123', 1380, 200]) });
  const x = extractRegistrationDetails(a);
  assert.equal(x.acquisitionPriceExVatWon, null);
  assert(!/1234567/.test(JSON.stringify(x)));
  const near = formA({ price: '', extraLines: line(1420, ['1234567890123', 1380, 200]) });
  assert.equal(extractRegistrationDetails(near).acquisitionPriceExVatWon, null, 'A 13-digit run beside an empty price cell is not a price');
});

test('fix1: split resident-number pieces beside the engine cell never appear, whole or in part', () => {
  for (const engine of ['', 'G6DN']) {
    const a = formA({ engine, extraLines: line(282, ['991231', 1140, 90], ['-', 1235, 14], ['1234567', 1255, 120]) });
    const x = extractRegistrationDetails(a), json = JSON.stringify(x);
    assert.equal(x.engineType, engine || null);
    assert(!json.includes('991231') && !json.includes('1234567'), `no identity digits (engine '${engine}')`);
  }
  const numeric = extractRegistrationDetails(formA({ engine: '991231' }));
  assert.equal(numeric.engineType, null, 'A six-digit number alone is never an engine type');
  assert.equal(extractRegistrationDetails(formA({ engine: '274' })).engineType, '274');
});

test('fix1: fuel is an allowlist; a name printed beside 하이브리드 is not kept', () => {
  const a = formA({ fuel: '하이브리드', extraLines: line(985, ['홍가상', 770, 90]) });
  const x = extractRegistrationDetails(a);
  assert.equal(x.fuelType, '하이브리드'); assert(!JSON.stringify(x).includes('홍가상'));
});

test('fix1: comma-grouped numbers split by Vision are joined into the whole value', () => {
  const a = formA();
  split(a, '2335', ['2', ',', '340']); split(a, '3778', ['1', ',', '998']); relabel(a, '4980', '4,765');
  const x = extractRegistrationDetails(a);
  assert.deepEqual([x.grossWeightKg, x.displacementCc, x.lengthMm], [2340, 1998, 4765]);
});

test('fix1: insurance periods and rows outside the inspection table are never inspections', () => {
  const ins = [['보험기간', 820, 100], ['2020-05-11', 925, 150], ['2021-05-11', 1080, 150], ['23456', 1260, 80]];
  const a = formA({ first: ['2020년', '0월', '5일'], inspections: [], extraLines: [...line(650, ...ins), ...line(560, ['2020-05-11', 820, 150], ['2021-05-11', 975, 150]), ...line(1300, ['2020-05-11', 20, 150], ['2021-05-11', 180, 150], ['23456', 340, 80])] });
  const x = extractRegistrationDetails(a);
  assert.equal(x.latestInspection, null); assert.equal(x.firstRegistrationDate, null); assert.equal(x.meta.candidates, undefined);
  const noHeader = formA({ inspections: [['2021-05-26', '2025-05-25', '50000', '정기검사']] });
  relabel(noHeader, '검사유효기간', '안내');
  assert.equal(extractRegistrationDetails(noHeader).latestInspection, null, 'No table header, no inspection');
});

test('fix1: month is compared with month and day with day; a cut-off first row is only a candidate', () => {
  const swapped = extractRegistrationDetails(formA({ first: ['2020년', '0월', '5일'], inspections: [['2020-05-11', '2024-05-10', '', '']] }));
  assert.equal(swapped.firstRegistrationDate, null); assert.equal(swapped.meta.candidates.firstRegistrationDate, '2020-05-11');
  const cut = extractRegistrationDetails(formA({ first: ['2020년', '07월', '1?일'], inspections: [['2020-07-10', '2024-07-09', '', '']], extraLines: line(655, ['2019-0', 820, 90]) }));
  assert.equal(cut.firstRegistrationDate, null); assert.deepEqual(cut.meta.warnings, ['FIRST_REGISTRATION_CANDIDATE']);
});

test('fix1: B2026 electric cells (Ah, 에너지소비효율 km/kWh) and 제작연월 are not combustion or model-year values', () => {
  const a = formA({ fuel: '' });
  relabel(a, '3778', '180'); relabel(a, 'cc', 'Ah'); relabel(a, '모델연도', '제작연월');
  const list = wordsIn(a);
  for (let i = list.length - 1; i >= 0; i--) if (['(연비:', '9.3', 'km/L)'].includes(textOf(list[i]))) list.splice(i, 1);
  list.push(...line(1040, ['에너지소비효율', 450, 180], ['전기', 640, 50], ['연비:', 700, 60], ['5.4', 770, 40], ['km/kWh', 815, 80]));
  const x = extractRegistrationDetails(a);
  assert.deepEqual([x.displacementCc, x.cylinderCount, x.fuelType, x.fuelEfficiency, x.fuelEfficiencyUnit, x.modelYear], [null, null, '전기', 5.4, 'km/kWh', null]);
  const ahOnly = formA({ fuel: '' }); relabel(ahOnly, '3778', '180'); relabel(ahOnly, 'cc', 'Ah');
  assert.equal(extractRegistrationDetails(ahOnly).displacementCc, null, 'An Ah value is never displacement, even when fuel is unread');
});

test('fix1: a second scanned page never mixes into the registration grid', () => {
  const a = formA();
  a.pages.push({ blocks: [{ paragraphs: [{ words: [...line(760, ['길', 50], ['이', 90], ['9999', 280, 70]), ...line(1400, ['출고(취득)가격', 915, 200], ['88,888,888', 1380, 160])] }] }] });
  const x = extractRegistrationDetails(a);
  assert.equal(x.lengthMm, 4980); assert.equal(x.acquisitionPriceExVatWon, 29959667);
});

test('fix1: price and inspection carry their own OCR confidence', () => {
  const a = formA({ inspections: [['2021-05-26', '2025-05-25', '50000', '정기검사']] });
  for (const w of wordsIn(a)) w.confidence = textOf(w) === '29,959,667' ? 0.61 : textOf(w) === '2025-05-25' ? 0.55 : 0.97;
  const x = extractRegistrationDetails(a);
  assert.equal(x.meta.confidence.acquisitionPriceExVatWon, 0.61); assert.equal(x.meta.confidence.latestInspection, 0.55);
});

// ---- v2.365 fix2: split price label, unit-attached numbers, B-form spec cells, cross-checks
function replaceRow(a, test, items, y) {
  const list = wordsIn(a);
  for (let i = list.length - 1; i >= 0; i--) if (test(textOf(list[i]))) list.splice(i, 1);
  list.push(...line(y, ...items));
  return a;
}
const PRICE_WORDS = t => ['자동차', '출고(취득)가격(부가세제외)', ':', '29,959,667', '원'].includes(t);

test('fix2: price label split into notes and symbols, value split and printed slightly lower/right', () => {
  const a = replaceRow(formA(), PRICE_WORDS, [['자동차', 700, 70], ['출고', 775, 40], ['(', 820, 8], ['취득', 832, 40], [')', 876, 8], ['가격', 888, 40], ['(', 932, 8], ['부가가치세', 944, 90], ['제외', 1038, 40], [')', 1082, 8], [':', 1094, 8]], 1400);
  wordsIn(a).push(...line(1410, ['29', 1300, 24], [',', 1326, 6], ['959', 1334, 40], [',', 1376, 6], ['667', 1384, 40], ['원', 1430, 20]));
  const x = extractRegistrationDetails(a);
  assert.equal(x.acquisitionPriceExVatWon, 29959667);
  assert.equal(x.meta.confidence.acquisitionPriceExVatWon === undefined || typeof x.meta.confidence.acquisitionPriceExVatWon === 'number', true);
  const glued = replaceRow(formA(), PRICE_WORDS, [['자동차출고(취득)가격(부가가치세제외):', 700, 400], ['29,959,667원', 1300, 170]], 1400);
  assert.equal(extractRegistrationDetails(glued).acquisitionPriceExVatWon, 29959667);
});

test('fix2: price stays empty for owner digits, short numbers or values outside the label line', () => {
  const owner = replaceRow(formA(), PRICE_WORDS, [['자동차', 700, 70], ['출고', 775, 40], ['(', 820, 8], ['취득', 832, 40], [')', 876, 8], ['가격', 888, 40], [':', 940, 8]], 1400);
  wordsIn(owner).push(...line(1412, ['소유자', 1200, 70], ['1234567890123', 1300, 200]));
  const y = extractRegistrationDetails(owner);
  assert.equal(y.acquisitionPriceExVatWon, null); assert(!/1234567/.test(JSON.stringify(y)));
  const short = replaceRow(formA(), PRICE_WORDS, [['출고(취득)가격', 775, 160], [':', 940, 8], ['2023', 1300, 60]], 1400);
  assert.equal(extractRegistrationDetails(short).acquisitionPriceExVatWon, null, 'A year is not a price');
  const below = replaceRow(formA(), PRICE_WORDS, [['출고(취득)가격', 775, 160], [':', 940, 8]], 1400);
  wordsIn(below).push(...line(1460, ['29,959,667', 1300, 160]));
  assert.equal(extractRegistrationDetails(below).acquisitionPriceExVatWon, null, 'A value two lines lower is not in the cell');
});

test('fix2: units attached to numbers and B-form "배기량 또는 구동축전지 용량 … cc, (Ah), [Ah]" cells', () => {
  const a = formA();
  relabel(a, '4980', '4980mm'); relabel(a, '2335', '2335kg'); relabel(a, '3778', '1,998'); relabel(a, 'cc', 'cc,(Ah),[Ah]');
  const x = extractRegistrationDetails(a);
  assert.deepEqual([x.lengthMm, x.grossWeightKg, x.displacementCc], [4980, 2335, 1998]);
  const b = formA();
  replaceRow(b, t => ['배기량', '3778', 'cc'].includes(t), [['배기량', 50, 90], ['또는', 145, 40], ['구동축전지', 190, 90], ['용량', 285, 40], ['1998', 330, 60], ['cc,', 395, 30]], 880);
  wordsIn(b).push(...line(880, ['(Ah),', 430, 40]), ...line(880, ['[Ah]', 475, 35]));
  const y = extractRegistrationDetails(b);
  assert.equal(y.displacementCc, 1998, 'Printed (Ah) unit hints do not make a combustion car electric');
  assert.equal(y.fuelType, '휘발유(무연)');
  const cyl = replaceRow(formA(), t => ['기통수', '6기통'].includes(t), [['기통수', 50, 90], ['(구동축전지정격전압)', 145, 140], ['4기통,', 300, 60], ['(V),', 365, 35]], 1010);
  assert.equal(extractRegistrationDetails(cyl).cylinderCount, 4);
});

test('fix2: implausible dimensions from a neighbouring cell are dropped together', () => {
  const a = formA(); relabel(a, '4980', '2400'); relabel(a, '1750', '2600');
  const x = extractRegistrationDetails(a);
  assert.deepEqual([x.lengthMm, x.widthMm, x.heightMm], [null, null, null]);
  assert(x.meta.warnings.includes('DIMENSIONS_INCONSISTENT'));
  const empty = formA(); relabel(empty, '4980', '');
  assert.equal(extractRegistrationDetails(empty).lengthMm, null);
});

test('fix2: a value from the neighbouring row in the same column is not taken; unit decides, otherwise null', () => {
  // 그랜드스타렉스-like: width 1920 printed close to the gross-weight row.
  const a = formA(); relabel(a, '2335', '3080');
  wordsIn(a).push(word('1920', 560, 812, 60));
  assert.equal(extractRegistrationDetails(a).grossWeightKg, 3080, 'The kg value wins');
  const b = formA(); relabel(b, '2335', '3080'); relabel(b, 'kg', '');
  wordsIn(b).push(word('1920', 560, 812, 60));
  assert.equal(extractRegistrationDetails(b).grossWeightKg, null, 'Two unitless numbers are ambiguous');
  // Tight rows: a word nearer the 너비 row is not read for 총중량.
  const c = formA();
  for (const w of wordsIn(c)) { const v = w.boundingBox.vertices; if (v[0].y === 820) for (const p of v) p.y -= 25; }
  for (const w of wordsIn(c)) if (textOf(w) === 'kg' && w.boundingBox.vertices[0].y === 795) w.symbols = [];
  wordsIn(c).push(word('1920', 560, 768, 60));
  assert.equal(extractRegistrationDetails(c).grossWeightKg, 2335);
});

test('fix2: a circled number read as digits does not displace the value', () => {
  const a = formA(); relabel(a, '⑱', '18'); relabel(a, '⑭', '14');
  const x = extractRegistrationDetails(a);
  assert.deepEqual([x.displacementCc, x.lengthMm], [3778, 4980]);
});

test('fix2: broken first-registration date with both month and day partly readable is restored when both fit', () => {
  const x = extractRegistrationDetails(formA({ first: ['2020년', '0?월', '1?일'], inspections: [['2020-07-10', '2024-07-09', '', '']] }));
  assert.equal(x.firstRegistrationDate, '2020-07-10'); assert.equal(x.meta.source.firstRegistrationDate, 'inspection');
  const y = extractRegistrationDetails(formA({ first: ['2020년', '0?월', '2?일'], inspections: [['2020-07-10', '2024-07-09', '', '']] }));
  assert.equal(y.firstRegistrationDate, null, 'A day that does not fit stays a candidate');
});

// ---- v2.365 fix3: wrong units rejected, price notes allowlisted, safe fills of empty existing fields
test('fix3: a number written with another cell\'s unit is never taken', () => {
  const a = formA(); relabel(a, '2335', '1920'); for (const w of wordsIn(a)) if (textOf(w) === 'kg' && w.boundingBox.vertices[0].y === 820) w.symbols = [...'mm'].map(text => ({ text }));
  assert.equal(extractRegistrationDetails(a).grossWeightKg, null, '총중량 1920 mm');
  const b = formA(); relabel(b, '3778', '2350'); relabel(b, 'cc', 'kg');
  assert.equal(extractRegistrationDetails(b).displacementCc, null, '배기량 2350 kg');
  const c = formA(); relabel(c, '4980', '4200'); for (const w of wordsIn(c)) if (textOf(w) === 'mm' && w.boundingBox.vertices[0].y === 760 && w.boundingBox.vertices[0].x === 360) w.symbols = [...'kg'].map(text => ({ text }));
  assert.equal(extractRegistrationDetails(c).lengthMm, null, '길이 4200 kg');
  const d = formA(); relabel(d, 'kg', '');
  assert.equal(extractRegistrationDetails(d).grossWeightKg, 2335, 'A single unitless number is still read');
});

test('fix3: only the printed price note may sit between label and value; spaced label letters are read', () => {
  const spaced = replaceRow(formA(), PRICE_WORDS, [['자동차', 600, 70], ['출', 675, 16], ['고', 695, 16], ['(', 715, 8], ['취', 727, 16], ['득', 747, 16], [')', 767, 8], ['가', 779, 16], ['격', 799, 16], ['(', 819, 8], ['부가가치세', 831, 90], ['제외', 925, 40], [')', 969, 8], [':', 981, 8], ['29', 1300, 24], [',', 1326, 6], ['959', 1334, 40], [',', 1376, 6], ['667', 1384, 40], ['원', 1430, 20]], 1400);
  assert.equal(extractRegistrationDetails(spaced).acquisitionPriceExVatWon, 29959667);
  const other = replaceRow(formA(), PRICE_WORDS, [['출고(취득)가격', 700, 160], ['등록', 870, 40], ['옆칸', 915, 40], ['가상항목', 960, 70], ['단위', 1035, 40], ['12345678', 1300, 120]], 1400);
  assert.equal(extractRegistrationDetails(other).acquisitionPriceExVatWon, null);
  const text = extractRegistrationDetails({ text: '자동차 출 고 ( 취 득 ) 가 격 ( 부가가치세 제외 ) : 29 , 959 , 667 원' });
  assert.equal(text.acquisitionPriceExVatWon, 29959667, 'Text-only response');
});

test('fix3: empty existing fields are filled only from confirmed cells; existing values and model are never changed', () => {
  const a = formA(); const base = { plate: '', model: '', year: '', vin: '', registrationFormat: '', manufactureYearMonth: '' };
  const x = extractRegistrationDetails(a, base), fields = { ...base };
  assert.deepEqual(fillEmptyRegistrationFields(fields, x).sort(), ['registrationFormat', 'year']);
  assert.deepEqual(fields, { ...base, registrationFormat: 'LX7EBE-52X-G3A', year: '2021' });
  assert.equal(JSON.stringify(x).includes('LX7EBE'), false, 'The fallback is not part of the returned extra');
  const kept = { ...base, registrationFormat: 'DN8N-J35', year: '2020', model: '쏘나타' };
  assert.deepEqual(fillEmptyRegistrationFields(kept, x), []); assert.deepEqual(kept, { ...base, registrationFormat: 'DN8N-J35', year: '2020', model: '쏘나타' });
  const restored = extractRegistrationDetails(formA({ first: ['2020년', '07월', '1?일'], inspections: [['2020-07-10', '2024-07-09', '', '']] }));
  const f2 = { ...base }; fillEmptyRegistrationFields(f2, restored);
  assert.equal(f2.year, '', 'A restored (not printed) first-registration date never fills year');
  assert.equal(x.meta.source.registrationFormat, 'formatCell'); assert.equal(x.meta.source.year, 'firstRegistrationDate');
  assert.deepEqual(Object.keys(x.meta).sort(), ['confidence', 'source', 'warnings']);
  const mb = formA(); relabel(mb, 'LX7EBE-52X-G3A', '213'); wordsIn(mb).push(word('048', 1120, 220, 50));
  const f3 = { ...base }; fillEmptyRegistrationFields(f3, extractRegistrationDetails(mb)); assert.equal(f3.registrationFormat, '', 'Digit-only blocks are not filled (fix4)');
  const six = formA(); relabel(six, 'LX7EBE-52X-G3A', '840408');
  const f4 = { ...base }; fillEmptyRegistrationFields(f4, extractRegistrationDetails(six)); assert.equal(f4.registrationFormat, '', 'A bare 6-digit number is never a format');
  const leak = formA({ extraLines: line(222, [SYNTHETIC_RRN, 1050, 220]) }); relabel(leak, 'LX7EBE-52X-G3A', '');
  const f5 = { ...base }; fillEmptyRegistrationFields(f5, extractRegistrationDetails(leak)); assert.equal(f5.registrationFormat, '');
});

// ---- v2.365 fix4: conservative ⑤ format fill
function formatCell(tokens) {
  const a = formA();
  const list = wordsIn(a), i = list.findIndex(w => textOf(w) === 'LX7EBE-52X-G3A');
  list.splice(i, 1);
  for (let j = list.length - 1; j >= 0; j--) if (textOf(list[j]) === '2022') list.splice(j, 1);
  let x = 1050; for (const t of tokens) { list.push(word(t, x, 220, Math.max(14, [...t].length * 14))); x += Math.max(14, [...t].length * 14) + 8; }
  const extra = extractRegistrationDetails(a, { vin: 'KMHXX00XXEU000001' }), fields = { plate: '', model: '', year: '2021', vin: '', registrationFormat: '', manufactureYearMonth: '' };
  fillEmptyRegistrationFields(fields, extra);
  return { value: fields.registrationFormat, extra };
}
test('fix4: format fill only for one code with letters and digits, alone or with a model year', () => {
  for (const tokens of [['010', '101', '-', '2000000'], ['123', '456', '-', '1234567'], ['KIM'], ['KMHXX00XXEU000001'], ['KMHXX00XXEU000002'], ['DN8', '-', 'N1', '2020'], ['DN8N-J35', '1234567'], ['DN8N-J35', '-'], ['DN8N-J35', 'G4KJ'], ['DN8N-'], ['213045'], ['-DN8N']]) {
    const { value, extra } = formatCell(tokens);
    assert.equal(value, '', tokens.join(' '));
    assert.equal(extra.meta.source.registrationFormat, undefined, tokens.join(' '));
  }
  for (const [tokens, expected] of [[['DN8N-J35'], 'DN8N-J35'], [['DN8N-J35', '2020'], 'DN8N-J35'], [['TL55GE-T-8', '2018'], 'TL55GE-T-8'], [['JD31', '2017-05'], 'JD31']]) {
    const { value, extra } = formatCell(tokens);
    assert.equal(value, expected, tokens.join(' ')); assert.equal(extra.meta.source.registrationFormat, 'formatCell');
  }
});

// ---- v2.365 fix5: old form, text-line first date, lost month digit
const rotate270 = annotation => {
  // Counter-clockwise sideways photo: (x, y) -> (y, W - x).
  const W = 3000, out = structuredClone(annotation);
  for (const w of out.pages[0].blocks[0].paragraphs[0].words) w.boundingBox.vertices = w.boundingBox.vertices.map(({ x, y }) => ({ x: y, y: W - x }));
  return out;
};
test('fix5: pre-2019 form is C even though it also prints 위반하기 쉬운 사항', () => {
  assert.equal(extractRegistrationDetails({ text: '자동차등록증\n자동차관리법 제8조의 규정에 의하여 위와 같이 등록하였음을 증명합니다.\n- 위반하기 쉬운사항 -' }).formType, 'C');
  assert.equal(extractRegistrationDetails({ text: '자동차등록증\n「자동차관리법」 제8조에 따라 위와 같이 등록하였음을 증명합니다.\n위반하기 쉬운 사항' }).formType, 'A');
  assert.equal(extractRegistrationDetails({ text: '[별지 제1호 서식] <개정 2025. 2. 21.> 자동차관리법 제8조의 규정에 의하여' }).formType, 'B');
});
test('fix5: a counter-clockwise (270°) photo gives the same fields', () => {
  const upright = extractRegistrationDetails(formA()), sideways = extractRegistrationDetails(rotate270(formA()));
  for (const key of ['firstRegistrationDate', 'vehicleType', 'usage', 'engineType', 'modelYear', 'lengthMm', 'displacementCc', 'seatingCapacity', 'fuelType', 'acquisitionPriceExVatWon', 'latestInspection']) assert.deepEqual(sideways[key], upright[key], key);
});
test('fix5: when the cell gives no date, one complete date right after the label on a text line is used', () => {
  const a = formA({ first: [] });
  a.text = '최초등록일 : 2017 년 06 월 16 일\n' + a.text;
  const x = extractRegistrationDetails(a);
  assert.equal(x.firstRegistrationDate, '2017-06-16'); assert.equal(x.meta.source.firstRegistrationDate, 'textLine');
  const fields = { plate: '', model: '', year: '', vin: '', registrationFormat: 'X', manufactureYearMonth: '' }; fillEmptyRegistrationFields(fields, x);
  assert.equal(fields.year, '', 'A text-line date does not fill the existing year');
  for (const line of ['최초등록일 : 2017 년 06 월 16 일 생년월일 1990-01-01', '최초등록일 2017. 06. 16. 2018. 01. 02.', '최초등록일 : 2017 년 13 월 16 일', '최초등록일 : 2017 년 06 월']) {
    const b = formA({ first: [] }); b.text = line + '\n' + b.text;
    assert.equal(extractRegistrationDetails(b).firstRegistrationDate, null, line);
  }
  const elsewhere = formA({ first: [] }); elsewhere.text = '최초등록일 :\n2017 년 06 월 16 일\n' + elsewhere.text;
  assert.equal(extractRegistrationDetails(elsewhere).firstRegistrationDate, null, 'A date on another line is not used');
});
test('fix5/fix8: a same-year printed date that disagrees with the first inspection row is only a candidate', () => {
  const x = extractRegistrationDetails(formA({ first: ['2022년', '1월', '15일'], inspections: [['2022-11-15', '2026-11-14', '', '']] }));
  assert.equal(x.firstRegistrationDate, null); assert.equal(x.meta.candidates.firstRegistrationDate, '2022-11-15');
  assert(x.meta.warnings.includes('FIRST_REGISTRATION_DIFFERS_FROM_INSPECTION') && x.meta.warnings.includes('FIRST_REGISTRATION_CANDIDATE'));
  const fields = { plate: '', model: '', year: '', vin: '', registrationFormat: 'X', manufactureYearMonth: '' }; fillEmptyRegistrationFields(fields, x);
  assert.equal(fields.year, '', 'No estimated value goes into existing fields');
  // fix8: any same-year disagreement (another day, a two-digit month, any month) is a candidate.
  for (const [first, why] of [[['2022년', '1월', '16일'], 'different day'], [['2022년', '01월', '15일'], 'two-digit month'], [['2022년', '3월', '15일'], 'other month']]) {
    const y = extractRegistrationDetails(formA({ first, inspections: [['2022-11-15', '2026-11-14', '', '']] }));
    assert.equal(y.firstRegistrationDate, null, why); assert.equal(y.meta.candidates.firstRegistrationDate, '2022-11-15', why);
    const f = { plate: '', model: '', year: '', vin: '', registrationFormat: 'X', manufactureYearMonth: '' }; fillEmptyRegistrationFields(f, y);
    assert.equal(f.year, '', why + ': no year from a disagreeing date');
  }
  const renewed = extractRegistrationDetails(formA({ first: ['2021년', '1월', '15일'], inspections: [['2022-11-15', '2026-11-14', '', '']] }));
  assert.equal(renewed.firstRegistrationDate, '2021-01-15', 'A first row of another year leaves the printed date'); assert.equal(renewed.meta.candidates, undefined);
  const same = extractRegistrationDetails(formA({ first: ['2022년', '11월', '15일'], inspections: [['2022-11-15', '2026-11-14', '', '']] }));
  assert.equal(same.firstRegistrationDate, '2022-11-15'); assert.deepEqual(same.meta.warnings, []);
  const cut = extractRegistrationDetails(formA({ first: ['2022년', '1월', '15일'], inspections: [['2022-11-15', '2026-11-14', '', '']], extraLines: line(655, ['2021-0', 820, 90]) }));
  assert.equal(cut.firstRegistrationDate, null, 'Disagreeing dates are never confirmed');
  assert.equal(cut.meta.candidates, undefined, 'An uncertain first row is not a candidate'); assert.deepEqual(cut.meta.warnings, ['FIRST_REGISTRATION_DIFFERS_FROM_INSPECTION']);
});

// ---- v2.365 fix6: text path and owner data around the first-registration label
test('fix6: text-only responses take only one date directly after the label on the same line', () => {
  const get = text => extractRegistrationDetails({ text }).firstRegistrationDate;
  assert.equal(get('최초등록일 : 생년월일 1990-01-01'), null);
  assert.equal(get('최초등록일 :\n생년월일 1990-01-01'), null);
  assert.equal(get('최초등록일\n차량번호 2020-01-01'), null);
  assert.equal(get('최초등록일 2020-01-01 2020-01-02'), null);
  assert.equal(get('최초등록일 :\n2020-01-01'), null, 'A date on the next line is not used');
  assert.equal(get('최초등록일 : 2019 년 03 월 07 일'), '2019-03-07');
  assert.equal(get('최초등록일 2019.03.07.'), '2019-03-07');
  assert.equal(extractRegistrationDetails({ text: '최초등록일 : 2019 년 03 월 07 일' }).meta.source.firstRegistrationDate, 'textLine');
});
test('fix6: with word boxes, owner data on or beside the label row never becomes the first-registration date', () => {
  const sameRow = formA({ first: [], extraLines: line(100, ['생년월일', 1100, 100], ['1990-01-01', 1210, 150]) });
  assert.equal(extractRegistrationDetails(sameRow).firstRegistrationDate, null, 'Birth date on the label row');
  const ownerBelow = formA({ first: [], extraLines: line(118, ['소유자', 1000, 70], ['1990-01-01', 1100, 150]) });
  assert.equal(extractRegistrationDetails(ownerBelow).firstRegistrationDate, null, 'Owner row just below the label');
  const textToo = formA({ first: [] }); textToo.text = '최초등록일 : 생년월일 1990-01-01\n' + textToo.text;
  assert.equal(extractRegistrationDetails(textToo).firstRegistrationDate, null, 'Text line with a birth date');
  const fine = formA({ first: [] }); fine.text = '최초등록일 : 2019 년 03 월 07 일\n' + fine.text;
  assert.equal(extractRegistrationDetails(fine).firstRegistrationDate, '2019-03-07');
});

// ---- v2.365 fix7: dates and cut-off years never become dimensions
test('fix7: dates and inspection years beside a spec value are not read as the value', () => {
  const width = tokens => { const a = formA({ inspections: [['2022-12-10', '2024-12-09', '', '']] }); replaceRow(a, t => ['너', '비', '1975', 'mm'].includes(t) , [], 760); wordsIn(a).push(...line(760, ['너', 450], ['비', 490], ...tokens.map(([t, x, w]) => [t, x, w]))); return extractRegistrationDetails(a).widthMm; };
  assert.equal(width([['2022-12-10', 640, 150]]), null);
  assert.equal(width([['2022.12.10', 640, 150]]), null);
  assert.equal(width([['2022', 640, 70], ['년', 715, 20]]), null);
  assert.equal(width([['2022', 640, 70]]), null, 'A unitless value equal to an inspection year is ambiguous');
  assert.equal(width([['2022', 640, 70], ['mm', 715, 30]]), 2022, 'A value written with mm is kept');
  assert.equal(width([['1880', 560, 70], ['mm', 635, 30], ['2022-12-10', 680, 150]]), 1880);
  assert.equal(width([['1880', 640, 70]]), 1880, 'A plain value that is not a table year is kept');
  const len = formA({ inspections: [['2022-12-10', '2024-12-09', '', '']] }); relabel(len, '4980', '4980');
  assert.equal(extractRegistrationDetails(len).lengthMm, 4980);
});
