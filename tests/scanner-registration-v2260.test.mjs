import test from 'node:test';
import assert from 'node:assert/strict';
import { extractScannerRegistration, isRegistrationPlate, registrationFilename } from '../functions/_shared/scanner-registration.mjs';

const box = (x, y, width, height) => ({ vertices: [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }] });
const word = (text, x = 70, y = 40, width = 200, height = 28, confidence = .97) => ({ confidence, symbols: [...text].map(text => ({ text })), boundingBox: box(x, y, width, height) });
const annotation = (words, width = 1200, height = 420) => ({ text: 'PRIVATE_FULL_OCR_TEXT', pages: [{ width, height, blocks: [{ paragraphs: [{ words }] }] }] });
const read = (...words) => extractScannerRegistration(annotation(words));
const label = () => word('자동차등록번호');
const plate = value => word(value, 330, 40, 210);
const review = { plate: null, plateNeedsReview: true };

test('normal modern and regional plates are read only beside the correct label', () => {
  for (const value of ['12가3456', '123가4567', '서울52나1234', '서울2나1234', '경기123허4567']) assert.deepEqual(read(label(), plate(value)), { plate: value, plateNeedsReview: false });
  for (const value of ['12카3456', '123A4567', '123?4567']) assert.deepEqual(read(label(), plate(value)), review);
});
test('spaces, dash and full-width digits normalize without guessing letters', () => {
  for (const value of ['１２３가４５６７', '123 가 4567', '123가-4567']) assert.equal(read(label(), plate(value)).plate, '123가4567');
  assert.deepEqual(read(label(), plate('12O가3456')), review);
  assert.deepEqual(read(label(), plate('123가45B7')), review);
});
test('label and value split into separate OCR words are joined in their row', () => {
  const words = [word('자동차', 60, 40, 75), word('등록', 145, 41, 50), word('번호', 205, 40, 55), word('서울', 330, 40, 55), word('52', 395, 41, 35), word('나', 440, 40, 20), word('1234', 470, 41, 75)];
  assert.equal(read(...words).plate, '서울52나1234');
});
test('numbered labels and narrow wrapped labels retain one anchored field', () => {
  assert.equal(read(word('①'), word('자동차등록번호', 280, 40, 200), word('12가3456', 530, 40, 170)).plate, '12가3456');
  assert.equal(read(word('자동차', 70, 30, 90), word('등록번호', 70, 63, 120), word('12가3456', 330, 50, 190)).plate, '12가3456');
});
test('merged label and value require individual character geometry', () => {
  const text = '자동차등록번호123가4567', raw = word(text, 70, 40, 420);
  assert.deepEqual(read(raw), review);
  raw.symbols = [...text].map((text, index) => ({ text, confidence: .99, boundingBox: box(70 + index * 25, 40, 24, 28) }));
  assert.equal(read(raw).plate, '123가4567');
});
test('no label, unrelated label and a plate left of the label never qualify', () => {
  assert.deepEqual(read(plate('123가4567')), review);
  assert.deepEqual(read(word('차량번호'), plate('123가4567')), review);
  assert.deepEqual(read(word('자동차등록번호', 500), word('123가4567', 70)), review);
});
test('different rows, distant fields, and next-cell boundaries do not supply a plate', () => {
  assert.deepEqual(read(label(), word('123가4567', 330, 140)), review);
  assert.deepEqual(read(label(), word('123가4567', 1000, 40, 180)), review);
  assert.deepEqual(read(label(), word('소유자', 300, 40, 100), word('123가4567', 450)), review);
  assert.deepEqual(read(label(), word('미상', 300, 40, 50), word('123가4567', 400)), review);
});
test('ambiguous multiple labels or values require review without returning a candidate', () => {
  assert.deepEqual(read(label(), plate('123가4567'), word('45나6789', 560, 40, 160)), review);
  assert.deepEqual(read(label(), plate('123가4567'), word('자동차등록번호', 70, 150), word('45나6789', 330, 150)), review);
});
test('low word or Hangul symbol confidence is not converted into a filename-ready plate', () => {
  for (const confidence of [.2, .84, undefined, NaN, '0.99']) {
    const raw = plate('123가4567'); if (confidence === undefined) delete raw.confidence; else raw.confidence = confidence;
    assert.deepEqual(read(label(), raw), review);
  }
  const raw = plate('123가4567'); raw.symbols[3].confidence = .4; assert.deepEqual(read(label(), raw), review);
  const uncertain = label(); uncertain.confidence = .69; assert.deepEqual(read(uncertain, plate('123가4567')), review);
});
test('symbol confidence can establish confidence when word confidence is omitted', () => {
  const raw = plate('123가4567'); delete raw.confidence; raw.symbols.forEach(symbol => { symbol.confidence = .98; });
  assert.equal(read(label(), raw).plate, '123가4567');
});
test('small coherent text skew is handled through coordinates without changing the input', () => {
  const raw = annotation([label(), plate('123가4567')]), before = structuredClone(raw), angle = 6 * Math.PI / 180;
  for (const w of raw.pages[0].blocks[0].paragraphs[0].words) w.boundingBox.vertices = w.boundingBox.vertices.map(({ x, y }) => ({ x: x * Math.cos(angle) - y * Math.sin(angle), y: x * Math.sin(angle) + y * Math.cos(angle) }));
  const skewBefore = structuredClone(raw); assert.equal(extractScannerRegistration(raw).plate, '123가4567'); assert.deepEqual(raw, skewBefore); assert.notDeepEqual(raw, before);
});
test('omitted zero coordinates, normalized vertices and validated dimension fallback are supported', () => {
  const raw = annotation([word('자동차등록번호', 0, 0), word('123가4567', 250, 0)]);
  for (const w of raw.pages[0].blocks[0].paragraphs[0].words) {
    w.boundingBox.normalizedVertices = w.boundingBox.vertices.map(({ x, y }) => ({ ...(x ? { x: x / 1200 } : {}), ...(y ? { y: y / 420 } : {}) })); delete w.boundingBox.vertices;
  }
  delete raw.pages[0].width; delete raw.pages[0].height;
  assert.equal(extractScannerRegistration(raw, { width: 1200, height: 420 }).plate, '123가4567');
});
test('invalid boxes, raw text alone, multipage responses and traversal limits fail closed', () => {
  assert.deepEqual(extractScannerRegistration({ text: '자동차등록번호 123가4567' }), review);
  const bad = annotation([label(), plate('123가4567')]); bad.pages[0].blocks[0].paragraphs[0].words[1].boundingBox.vertices[1].x = Infinity; assert.deepEqual(extractScannerRegistration(bad), review);
  const multiple = annotation([label(), plate('123가4567')]); multiple.pages.push({}); assert.deepEqual(extractScannerRegistration(multiple), review);
  const huge = annotation([label(), plate('123가4567')]); huge.pages[0].blocks.push(...Array(17000).fill({ paragraphs: [] })); assert.deepEqual(extractScannerRegistration(huge), review);
  const textBomb = annotation([label(), plate('123가4567')]); textBomb.pages[0].blocks[0].paragraphs[0].words.push({ symbols: Array(20000).fill({ text: 'x' }) }); assert.deepEqual(extractScannerRegistration(textBomb), review);
});
test('results expose only confirmed plate metadata and never full recognized text', () => {
  const result = read(label(), plate('123가4567'), word('PRIVATE_ADDRESS_123', 70, 300));
  assert.deepEqual(Object.keys(result), ['plate', 'plateNeedsReview']); assert(!JSON.stringify(result).includes('PRIVATE'));
});
test('filename uses the scan timestamp in Korean local calendar and the exact requested pattern', () => {
  assert.equal(registrationFilename('2026-11-28T14:59:59.999999Z', '123가4567'), '스캔-20261128자동차등록증123가4567.jpg');
  assert.equal(registrationFilename('2026-11-28T15:00:00Z', '123가4567'), '스캔-20261129자동차등록증123가4567.jpg');
  assert.equal(registrationFilename('2026-12-31T15:00:00+00:00', '서울2나1234'), '스캔-20270101자동차등록증서울2나1234.jpg');
});
test('invalid dates and path-bearing or unconfirmed plate strings cannot become filenames', () => {
  for (const date of ['2026-02-30T00:00:00Z', '2026-01-01', 'not a date', '2026-01-01T00:00:00+09:00']) assert.equal(registrationFilename(date, '12가3456'), null);
  for (const value of [null, '', '../12가3456', '123A4567', '12카3456', '12가3456/other', '12 가3456']) {
    assert.equal(isRegistrationPlate(value), false); assert.equal(registrationFilename('2026-11-29T00:00:00Z', value), null);
  }
});
