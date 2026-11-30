import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { analyzeScannerDocument } from '../functions/_shared/scanner-ocr.mjs';
import { extractScannerDocumentPlate } from '../functions/_shared/scanner-registration.mjs';

const require = createRequire(import.meta.url);
const analysisApi = require('../assets/scanner-analysis.js');
const plate = '123가4567';
const review = { plate: null, plateNeedsReview: true };
const confirmed = { plate, plateNeedsReview: false };
const bounds = (x, y, width, height) => ({ vertices: [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }] });
const word = (text, x, y, width = 200, confidence = .98) => ({ confidence, symbols: [...text].map(text => ({ text })), boundingBox: bounds(x, y, width, 30) });
const rotatedPoint = ({ x, y }, rotation, width, height) => rotation === 90 ? { x: height - y, y: x } : rotation === 180 ? { x: width - x, y: height - y } : rotation === 270 ? { x: y, y: width - x } : { x, y };
function annotation(words, rotation = 0) {
  const width = 1200, height = 1600;
  return { text: 'PRIVATE_OCR_TEXT 자동차등록번호 99나9999', pages: [{
    width: rotation % 180 ? height : width, height: rotation % 180 ? width : height,
    blocks: [{ paragraphs: [{ words: structuredClone(words).map(raw => ({ ...raw, boundingBox: { vertices: raw.boundingBox.vertices.map(p => rotatedPoint(p, rotation, width, height)) } })) }] }]
  }] };
}
function performance(words, rotation = 0) {
  const source = annotation([word('자동차성능 상태점검기록부', 70, 40, 450), ...words], rotation);
  const before = structuredClone(source);
  const classification = analyzeScannerDocument(source);
  assert.equal(classification.documentType, 'performance-1');
  assert.equal(classification.needsReview, false);
  return { source, before, classification, result: extractScannerDocumentPlate(source, {}, { documentType: classification.documentType, scope: 'full-page', rotation: classification.rotation }) };
}
const metadata = (type = 'performance-1', extension = 'png', date = '2026-11-30') => ({
  documentType: type, label: analysisApi.LABELS[type], rotation: 0, orientation: 'portrait', needsReview: false,
  plate, plateNeedsReview: false, plateStatus: 'ready',
  filename: (type === 'registration' ? '자동차등록증' : '성능기록부 1장') + plate + '(스캔' + date + ').' + extension
});

test('classified performance first pages read the value immediately after 자동차등록번호 in all four orientations', () => {
  for (const rotation of [0, 90, 180, 270]) {
    // Array ordering and free OCR text do not establish the value: the field geometry does.
    const { source, before, result } = performance([word('99나9999', 70, 1000), word(plate, 330, 700), word('자동차등록번호', 70, 700)], rotation);
    assert.deepEqual(result, confirmed, 'input rotation ' + rotation);
    assert.deepEqual(source, before);
    assert.deepEqual(Object.keys(result), ['plate', 'plateNeedsReview']);
    assert(!JSON.stringify(result).includes('PRIVATE_OCR_TEXT'));
  }
});

test('a split exact field label and split plate retain adjacent table-cell ordering', () => {
  const { result } = performance([
    word('자동차', 70, 700, 75), word('등록', 155, 700, 55), word('번호', 220, 700, 55),
    word('123', 330, 700, 60), word('가', 400, 700, 30), word('4567', 440, 700, 90),
    word('차대번호', 620, 700, 130), word('99나9999', 800, 700)
  ]);
  assert.deepEqual(result, confirmed);
});

test('following another field, below the label, low-confidence and ambiguous values never become confirmed plate data', () => {
  const cases = [
    [word('자동차등록번호', 70, 700), word('차명', 300, 700, 70), word(plate, 400, 700)],
    [word('자동차등록번호', 70, 700), word(plate, 330, 780)],
    [word('자동차등록번호', 70, 700), word(plate, 330, 700, 200, .84)],
    [word('자동차등록번호', 70, 700), word(plate, 330, 700), word('45나6789', 570, 700)],
    [word('자동차등록번호', 70, 700), word(plate, 330, 700), word('차량번호', 70, 1000), word('45나6789', 330, 1000)],
    [word('사업자등록번호', 70, 700), word(plate, 330, 700)]
  ];
  for (const words of cases) assert.deepEqual(performance(words).result, review);
});

test('the performance body anchor does not widen the registration upper-thirty-percent boundary', () => {
  const source = annotation([word('자동차등록번호', 70, 700), word(plate, 330, 700)]);
  assert.deepEqual(extractScannerDocumentPlate(source, {}, { documentType: 'performance-1', scope: 'full-page' }), confirmed);
  assert.deepEqual(extractScannerDocumentPlate(source, {}, { documentType: 'registration', scope: 'full-page' }), review);
});

test('saved registration and first-performance metadata accept the exact new names with original image MIME extensions', () => {
  for (const type of ['registration', 'performance-1']) for (const extension of ['jpg', 'png', 'webp']) {
    const value = metadata(type, extension), actual = analysisApi.analysis(value);
    assert.deepEqual(actual, value);
    assert(Object.isFrozen(actual));
  }
  const legacy = { ...metadata('registration', 'jpg'), filename: '스캔-20261130자동차등록증' + plate + '.jpg' };
  assert.deepEqual(analysisApi.analysis(legacy), legacy);
});

test('only the exact document type, plate, date and safe original image extension can name saved metadata', () => {
  const invalid = [
    '성능기록부 1장123가4567(스캔2026-02-29).png',
    '성능기록부 1장123가4567(스캔2026-13-01).png',
    '성능기록부 1장123가4567(스캔20261130).png',
    '성능기록부 1장123가4567(스캔2026-11-30).pdf',
    '성능기록부 1장123가4567(스캔2026-11-30).png.exe',
    '../성능기록부 1장123가4567(스캔2026-11-30).png',
    '성능기록부 1장45나6789(스캔2026-11-30).png',
    '자동차등록증123가4567(스캔2026-11-30).png',
    '스캔-20261130자동차등록증123가4567.jpg'
  ];
  for (const filename of invalid) assert.throws(() => analysisApi.analysis({ ...metadata(), filename }), { code: 'SCANNER_INVALID_RESPONSE' });
  assert.equal(analysisApi.analysis(metadata('performance-1', 'webp', '2024-02-29')).filename, '성능기록부 1장123가4567(스캔2024-02-29).webp');
});

test('old first-performance metadata remains compatible while unresolved results have no guessed plate or name', () => {
  const base = Object.fromEntries(Object.entries(metadata()).slice(0, 5));
  const old = { ...base, plate: null, plateNeedsReview: false, plateStatus: 'not-applicable', filename: null };
  assert.deepEqual(analysisApi.analysis(base), old);
  assert.deepEqual(analysisApi.analysis(old), old);
  for (const plateStatus of ['pending', 'review', 'error']) {
    const value = { ...base, plate: null, plateNeedsReview: true, plateStatus, filename: null };
    assert.deepEqual(analysisApi.analysis(value), value);
    assert.throws(() => analysisApi.analysis({ ...value, plate }), { code: 'SCANNER_INVALID_RESPONSE' });
    assert.throws(() => analysisApi.analysis({ ...value, plateNeedsReview: false }), { code: 'SCANNER_INVALID_RESPONSE' });
  }
  for (const documentType of ['performance-2', 'unclassified']) assert.throws(() => analysisApi.analysis({ ...metadata(), documentType, label: analysisApi.LABELS[documentType] }), { code: 'SCANNER_INVALID_RESPONSE' });
});

test('the shared queue primes first-performance saved metadata without OCR and keeps only the declared metadata', async () => {
  let calls = 0;
  const queue = analysisApi.create({ current: () => true, request: async () => { calls++; throw Error('unexpected OCR'); } });
  const record = { id: '33333333-3333-4333-8333-333333333333', revision: 1 };
  const value = metadata();
  assert.equal(queue.prime(record, value), true);
  assert.deepEqual((await queue.enqueue(record)).analysis, value);
  assert.equal(calls, 0);
  assert.equal(queue.prime(record, { ...value, rawText: 'PRIVATE' }), false);
  queue.dispose();
});
