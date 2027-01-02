import test from 'node:test';
import assert from 'node:assert/strict';
import { extractRegistrationReport } from '../functions/_shared/registration-extract.mjs';

// Invented vehicles. Positions and confidences follow a local engine's reading
// of synthetic photographs, including the weak specks that table lines leave.
const word = ([text, x, width, confidence = .99], y) => ({ symbols: [...text].map(text => ({ text })), confidence,
  boundingBox: { vertices: [{ x, y }, { x: x + width, y }, { x: x + width, y: y + 42 }, { x, y: y + 42 }] } });
const base = {
  date: [['최초등록일2022년07월14일', 700, 420]], type: [['차종', 890, 70], ['중형승용', 1160, 130], ['용도', 1420, 70], ['자가용', 1500, 90]],
  title: [['차명', 30, 70], ['가상 시험차', 290, 180], ['형식및모델연도', 880, 220], ['A22-B7', 1155, 110], ['2022', 1310, 80]],
  engine: [['원동기형식', 32, 150], ['G4KR', 308, 92, .996]], spec: [['제원관리번호', 20, 170], ['A01-2-00012-0071-1220', 290, 320]],
  size: [['길이', 23, 70], ['4450 mm', 215, 120], ['너비', 434, 70], ['1750 mm', 665, 120]],
  gross: [['높이', 23, 70], ['1680 mm', 215, 125], ['총중량', 434, 95], ['1975 kg', 666, 110, .994]],
  cc: [['배기량', 23, 95], ['1995 cc', 215, 110], ['정격출력', 434, 120], ['160/4100', 665, 130]],
  seats: [['승차정원', 23, 120], ['5 명', 215, 60], ['최대적재량', 434, 150], ['0 kg', 665, 70]],
  fuel: [['기통수', 23, 95], ['4 기통', 215, 90], ['연료의 종류', 434, 150], ['휘발유', 665, 90]]
};
function read(change = {}) {
  const rows = Object.values({ ...base, ...change }).filter(Boolean);
  const words = rows.flatMap((row, i) => row.map(cell => word(cell, 40 + i * 70)));
  return extractRegistrationReport({ text: rows.map(r => r.map(c => c[0]).join(' ')).join('\n'), pages: [{ blocks: [{ paragraphs: [{ words }] }] }] }, {}, true).taxEvidence;
}
const engine = (...cells) => ({ engine: [...base.engine, ...cells] });

test('a complete certificate is unchanged and carries no marks', () => {
  const t = read();
  assert.deepEqual([t.engineType, t.grossWeightKg, t.maxPayloadKg, t.seatingCapacity, t.displacementCc, t.fuelType, t.usage], ['G4KR', 1975, 0, 5, 1995, '휘발유', '자가용']);
  for (const key of ['restored', 'formatReview', 'fuelReview', 'specReading']) assert.equal(t[key], undefined, key);
});

test('only a weak speck standing clear of the value is ignored', () => {
  assert.equal(read(engine(['/', 901, 40, .417])).engineType, 'G4KR');
  assert.equal(read(engine(['|i', 916, 32, .724])).engineType, 'G4KR');
  assert.equal(read({ gross: [...base.gross, ['[', 869, 14, .530]] }).grossWeightKg, 1975);
  // A confident mark or a touching mark is not noise.
  assert.equal(read(engine(['/', 901, 40, .95])).engineType, null);
  assert.equal(read(engine(['/', 404, 14, .5])).engineType, null);
  assert.equal(read({ type: [['차종', 29, 70], ['증형승용', 310, 130, .93], ['|', 567, 8], ['용도', 700, 70], ['자가용', 800, 90]] }).vehicleType, '중형 승용');
});

test('closed words and units are read, the number beside them is not altered', () => {
  assert.equal(read({ type: [['차종', 890, 70], ['중형승용', 1160, 130], ['용도_자가용', 1420, 200, .964]] }).usage, '자가용');
  for (const unit of ['k9', 'kq', 'Kg']) assert.equal(read({ gross: [...base.gross.slice(0, 3), ['1975 ' + unit, 666, 110]] }).grossWeightKg, 1975);
  for (const unit of ['멍', '몀']) assert.equal(read({ seats: [['승차정원', 23, 120], ['11 ' + unit, 215, 60], ...base.seats.slice(2)] }).seatingCapacity, 11);
  for (const unit of ['oc', 'ec']) assert.equal(read({ cc: [base.cc[0], ['1995 ' + unit, 215, 110], ...base.cc.slice(2)] }).displacementCc, 1995);
  for (const bad of ['l975 kg', '19 75 k9', '1975 mm', '1O75 kg']) assert.equal(read({ gross: [...base.gross.slice(0, 3), [bad, 666, 110]] }).grossWeightKg, null, bad);
  assert.equal(read({ cc: [base.cc[0], ['I995 cc', 215, 110], ...base.cc.slice(2)] }).displacementCc, null);
});

test('a round letter before kg is zero only for a passenger car', () => {
  const seats = [...base.seats.slice(0, 3), ['O kg', 665, 70, .765]];
  assert.equal(read({ seats }).maxPayloadKg, 0);
  assert.equal(read({ seats, type: [['차종', 890, 70], ['소형화물', 1160, 130]] }).maxPayloadKg, null);
  assert.equal(read({ seats: [...base.seats.slice(0, 3), ['O kg', 665, 70, .4]] }).maxPayloadKg, null);
  assert.equal(read({ seats: [...base.seats.slice(0, 3), ['8O kg', 665, 70]] }).maxPayloadKg, null);
});

test('approval numbers: separators are free, a letter O or I is reported, anything else is held', () => {
  const spec = text => read({ spec: [base.spec[0], [text, 290, 320]] });
  assert.equal(spec('A01–2–00012–0071–1220').specManagementNumber, 'A01-2-00012-0071-1220');
  assert.equal(spec('A01.2-00012-0071-1220').restored, undefined);
  const o = spec('A01-2-OO012-0071-1220');
  assert.equal(o.specManagementNumber, 'A01-2-00012-0071-1220');assert.deepEqual(o.restored, ['specManagementNumber']);
  for (const text of ['A01-2-00012-00/1-1220', 'A01-2-00012-0071-122', 'AO1-2-00012-0071-12Z0']) assert.equal(spec(text).specManagementNumber, null, text);
  const s = spec('A01-2-00012-0071-122S');
  assert.equal(s.specManagementNumber, null);assert.equal(s.specReading, 'A01-2-00012-0071-122S');
});

test('formats and engine codes never have letters turned into digits', () => {
  const format = text => read({ title: [...base.title.slice(0, 3), [text, 1155, 110], base.title[4]] });
  const t = format('JX7BDLC-OG3A');
  assert.equal(t.registrationFormat, 'JX7BDLC-OG3A');assert.equal(t.formatReview, true);
  assert.equal(format('YP7ABD-T-O').formatReview, undefined, 'A letter standing alone is a printed suffix');
  assert.equal(format('JX7BDLC-0G3A').formatReview, undefined);
  assert.equal(read({ engine: [base.engine[0], ['G4KS5', 308, 92, .7]] }).restored, undefined);
});

test('a letter O inside a printed date is restored and reported', () => {
  const t = read({ date: [['최초등록일', 700, 180], ['2O22', 900, 80], ['년', 985, 30], ['O7', 1020, 40], ['월', 1065, 30], ['14', 1100, 40], ['일', 1145, 30]] });
  assert.equal(t.firstRegistrationDate, '2022-07-14');assert.deepEqual(t.restored, ['firstRegistrationDate']);
  const y = read({ title: [...base.title.slice(0, 4), ['2O22', 1310, 80]] });
  assert.deepEqual([y.modelYear, y.registrationFormat, y.restored], ['2022', 'A22-B7', ['modelYear']]);
  assert.equal(read({ date: [['최초등록일', 700, 180], ['2O22', 900, 80], ['년', 985, 30], ['O2', 1020, 40], ['월', 1065, 30], ['3O', 1100, 40], ['일', 1145, 30]] }).firstRegistrationDate, null, 'Not a calendar date');
});

test('a misread fuel is settled only for a combustion engine with a printed cc value', () => {
  const fuel = text => read({ fuel: [...base.fuel.slice(0, 3), [text, 665, 90]] });
  assert.equal(fuel('훠발유').fuelType, '휘발유');assert.equal(fuel('훠발유').restored, undefined);
  assert.deepEqual([fuel('진기').fuelType, fuel('진기').restored], ['전기', ['fuelType']], 'Electric always waits for the original');
  for (const text of ['유발휘', '진거', '기타']) assert.equal(fuel(text).fuelType, null, text);
  const both = fuel('전기');
  assert.equal(both.fuelType, '전기');assert.equal(both.fuelReview, true, 'cc beside an electric fuel is questioned');
  const battery = read({ cc: [base.cc[0], ['236 Ah', 215, 110], ...base.cc.slice(2)] });
  assert.deepEqual([battery.fuelType, battery.displacementCc, battery.fuelReview], ['휘발유', null, true], 'Ah beside a combustion fuel is questioned');
});

test('owner rows never supply a value', () => {
  const t = read({ gross: null, owner: [['성명(명칭)', 23, 150], ['총중량', 434, 95], ['1234 k9', 666, 110]] });
  assert.equal(t.grossWeightKg, null);
});

test('a damaged trade name is suggested only when label, type code and engine belong to that maker', () => {
  const car = (name, format, engine, fuel = '휘발유', label = '차명') => read({ engine: [base.engine[0], [engine, 308, 92, .996]], fuel: [...base.fuel.slice(0, 3), [fuel, 665, 90]],
    title: [[label, 30, 70], [name, 290, 480], ['형식및모델연도', 880, 220], [format, 1155, 110], base.title[4]] });
  // Seventeen letters and digits in a row look like a VIN to the privacy guard.
  for (const end of ['11', 'Iit', 'TlC', 'IIC']) {
    const t = car('Mercedes-Benz GLC300 e 4MA' + end, '253953', '274920');
    assert.equal(t.model, 'Mercedes-Benz GLC300 e 4MATIC', end);assert.deepEqual(t.restored, ['model'], end);assert.equal(t.engineType.replace(' ', ''), '274920', end);
  }
  for (const end of ['smu', 'ismu', 'isiu']) {
    const t = car('BMW 320d Gran Tur' + end, '8T31', 'B47D20A', '경유');
    assert.equal(t.model, 'BMW 320d Gran Turismo', end);assert.deepEqual(t.restored, ['model'], end);
  }
  for (const [name, format, engine, fuel, label] of [
    ['Mercedes-Benz GLC300 e 4MA11', 'A22-B7', '274920'], ['Mercedes-Benz GLC300 e 4MA11', '253953', 'G4KR'], ['GLC300 e 4MA11', '253953', '274920'],
    ['Mercedes-Benz GLC300 e 4MA11', '253953', '274920', '휘발유', '비고'], ['BMW 320d Gran Tursmu', '8T31', 'B48B20A', '경유'], ['BMW 320d Gran Tursmu', '8T31', 'B47D20A', '휘발유'],
    ['BMW 320d Gran Tursmu', 'GN7-35', 'B47D20A', '경유'], ['BMW 220d Gran Tourer', '8T31', 'B47D20A', '경유'], ['BMW 320d Gran 1u1is', '8T31', 'B47D20A', '경유'],
    ['BMW KMHTEST12RA123456', '8T31', 'B47D20A', '경유']
  ]) assert.equal(car(name, format, engine, fuel, label).restored, undefined, name + format + engine);
  assert.equal(car('BMW KMHTEST12RA123456', '8T31', 'B47D20A', '경유').model, null, 'The privacy guard still holds');
});

test('positions of accepted and empty cells are returned without any text', () => {
  const rows = Object.values({ ...base, gross: [['높이', 23, 70], ['1680 mm', 215, 125], ['총중량', 434, 95]] });
  const words = rows.flatMap((row, i) => row.map(cell => word(cell, 40 + i * 70)));
  const page = { width: 1700, height: 900, blocks: [{ paragraphs: [{ words }] }] }, text = rows.map(r => r.map(c => c[0]).join(' ')).join('\n');
  const run = pages => extractRegistrationReport({ text, pages }, {}, true);
  const { cellCheck, taxEvidence } = run([page]);
  assert.equal(taxEvidence.grossWeightKg, null);assert.deepEqual([cellCheck.width, cellCheck.height], [1700, 900]);
  assert.deepEqual(Object.keys(cellCheck.cells).sort(), ['displacementCc', 'firstRegistrationDate', 'fuelType', 'maxPayloadKg', 'model', 'modelYear', 'registrationFormat', 'seatingCapacity', 'specManagementNumber']);
  assert.deepEqual(cellCheck.cells.seatingCapacity, [212, 597, 66, 48]);
  assert.deepEqual(Object.keys(cellCheck.blanks), ['grossWeightKg']);assert(cellCheck.blanks.grossWeightKg[0] >= 529);
  assert(!/[가-힣A-Z]/.test(JSON.stringify(Object.values({ ...cellCheck.cells, ...cellCheck.blanks }))));
  // No page size, a second page or a conflict leaves the device without places.
  const { width, ...unsized } = page;
  for (const pages of [[unsized], [page, page]]) { const c = run(pages).cellCheck; if (c) assert.deepEqual(c, { cells: {}, blanks: {} }); }
  assert.equal(extractRegistrationReport({ text, pages: [page] }, {}, false).cellCheck, undefined);
});

test('a sloping line reports its slope and true height, a level one does not', () => {
  const tilted = ([text, x, width], y, slope) => ({ symbols: [...text].map(text => ({ text })), confidence: .99, boundingBox: { vertices:
    [[x, y + x * slope], [x + width, y + (x + width) * slope], [x + width, y + (x + width) * slope + 42], [x, y + x * slope + 42]].map(([x, y]) => ({ x, y })) } });
  const run = slope => { const rows = Object.values(base), words = rows.flatMap((row, i) => row.map(cell => tilted(cell, 40 + i * 70, slope)));
    return extractRegistrationReport({ text: rows.map(r => r.map(c => c[0]).join(' ')).join('\n'), pages: [{ width: 1700, height: 1000, blocks: [{ paragraphs: [{ words }] }] }] }, {}, true); };
  const flat = run(0), steep = run(.05);
  assert.equal(flat.cellCheck.tilts, undefined);
  assert.equal(steep.taxEvidence.specManagementNumber, 'A01-2-00012-0071-1220');
  const [mid, slope, tall] = steep.cellCheck.tilts.specManagementNumber, [, , , height] = steep.cellCheck.cells.specManagementNumber;
  assert(Math.abs(slope - 500) <= 15 && tall >= 42 && tall <= 52 && height > tall && mid > 0 && mid < height, JSON.stringify([mid, slope, tall, height]));
});
