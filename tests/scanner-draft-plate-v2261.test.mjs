import test from 'node:test';
import assert from 'node:assert/strict';
import { extractScannerDocumentPlate, extractScannerRegistration } from '../functions/_shared/scanner-registration.mjs';

const review = { plate: null, plateNeedsReview: true }, confirmed = { plate: '123가4567', plateNeedsReview: false };
const box = (x, y, width, height) => ({ vertices: [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }] });
const word = (text, x = 70, y = 120, width = 210, height = 30, confidence = .97) => ({ confidence, symbols: [...text].map(text => ({ text })), boundingBox: box(x, y, width, height) });
const point = ({ x, y }, rotation, width, height) => rotation === 90 ? { x: height - y, y: x } : rotation === 180 ? { x: width - x, y: height - y } : rotation === 270 ? { x: y, y: width - x } : { x, y };
function annotation(words, { width = 1200, height = 1600, rotated = 0 } = {}) {
  const copies = structuredClone(words);
  for (const raw of copies) {
    raw.boundingBox.vertices = raw.boundingBox.vertices.map(p => point(p, rotated, width, height));
    for (const symbol of raw.symbols) if (symbol.boundingBox) symbol.boundingBox.vertices = symbol.boundingBox.vertices.map(p => point(p, rotated, width, height));
  }
  return { text: 'PRIVATE_FULL_OCR_TEXT', pages: [{ width: rotated % 180 ? height : width, height: rotated % 180 ? width : height, blocks: [{ paragraphs: [{ words: copies }] }] }] };
}
const fields = (label = '자동차등록번호', y = 120) => [word(label, 70, y), word('123가4567', 330, y, 210)];
const read = (value, documentType = 'registration', options = {}) => extractScannerDocumentPlate(value, {}, { documentType, scope: 'full-page', ...options });

test('typed performance pages accept exactly the three explicit label aliases', () => {
  for (const type of ['performance-1', 'performance-2']) for (const label of ['자동차등록번호', '차량번호', '등록번호']) assert.deepEqual(read(annotation(fields(label)), type), confirmed);
  for (const label of ['사업자등록번호', '기관등록번호', '차량관리번호']) assert.deepEqual(read(annotation(fields(label)), 'performance-1'), review);
});

test('short performance aliases are not inherited from a split unrelated compound field', () => {
  for (const type of ['performance-1', 'performance-2']) {
    assert.deepEqual(read(annotation([word('사업자', 70, 120, 90), word('등록번호', 170, 120, 110), word('123가4567', 330)]), type), review);
    assert.deepEqual(read(annotation([word('사업자', 70, 85, 90), word('등록번호', 70, 120, 110), word('123가4567', 330)]), type), review);
    assert.deepEqual(read(annotation([word('자동차', 70, 120, 90), word('등록번호', 170, 120, 110), word('123가4567', 330)]), type), confirmed);
  }
});

test('registration keeps its exact label in full-page and crop scopes and in the old durable parser', () => {
  for (const label of ['차량번호', '등록번호']) {
    const original = annotation(fields(label)); assert.deepEqual(read(original), review);
    assert.deepEqual(read(original, 'registration', { scope: 'upper30-crop' }), review);
    assert.deepEqual(extractScannerRegistration(original), review);
  }
  assert.deepEqual(read(annotation(fields())), confirmed);
});

test('full-page registration only reads the upright upper thirty percent while performance may use a lower anchor', () => {
  const body = annotation(fields('자동차등록번호', 800));
  assert.deepEqual(read(body), review);
  for (const type of ['performance-1', 'performance-2']) assert.deepEqual(read(body, type), confirmed);
});

test('an already cropped registration header is not cropped again', () => {
  const header = annotation(fields('자동차등록번호', 330), { height: 400 });
  assert.deepEqual(read(header, 'registration', { scope: 'upper30-crop' }), confirmed);
  assert.deepEqual(extractScannerRegistration(header), confirmed);
  assert.deepEqual(read(header), review);
});

test('full-page OCR is corrected from all four physical orientations before anchored extraction', () => {
  for (const type of ['registration', 'performance-1', 'performance-2']) for (const rotated of [0, 90, 180, 270]) {
    const source = annotation(fields(type === 'registration' ? '자동차등록번호' : '차량번호'), { rotated });
    assert.deepEqual(read(source, type, { rotation: (360 - rotated) % 360 }), confirmed, type + ':' + rotated);
  }
});

test('registration body anchors remain outside the header after all four coordinate corrections', () => {
  for (const rotated of [0, 90, 180, 270]) assert.deepEqual(read(annotation(fields('자동차등록번호', 800), { rotated }), 'registration', { rotation: (360 - rotated) % 360 }), review);
});

test('crop-boundary crossing words cannot use letters outside the real upper-thirty-percent derivative', () => {
  assert.deepEqual(read(annotation(fields('자동차등록번호', 460))), review); // bottom490 >1600*.3.
  assert.deepEqual(read(annotation(fields('자동차등록번호', 450))), confirmed); // bottom480 exactly.
  const fractional = annotation(fields('자동차등록번호', 451), { height: 1601 });
  assert.deepEqual(read(fractional), confirmed); // Physical crop rounds480.3 up to481.
});

test('performance split, numbered and wrapped labels use the same bounded label geometry', () => {
  for (const type of ['performance-1', 'performance-2']) {
    assert.deepEqual(read(annotation([word('차량', 70, 120, 60), word('번호', 140, 120, 60), word('123가4567', 330, 120)]), type), confirmed);
    assert.deepEqual(read(annotation([word('①등록번호'), word('123가4567', 330)]), type), confirmed);
    assert.deepEqual(read(annotation([word('차량', 70, 100, 80), word('번호', 70, 134, 80), word('123가4567', 330, 120)]), type), confirmed);
  }
});

test('merged performance label and value require actual symbol boxes, including a rotated original', () => {
  const text = '차량번호123가4567', raw = word(text, 70, 120, 420);
  assert.deepEqual(read(annotation([raw]), 'performance-1'), review);
  raw.symbols = [...text].map((text, index) => ({ text, confidence: .99, boundingBox: box(70 + index * 25, 120, 24, 30) }));
  assert.deepEqual(read(annotation([raw]), 'performance-1'), confirmed);
  assert.deepEqual(read(annotation([raw], { rotated: 90 }), 'performance-2', { rotation: 270 }), confirmed);
});

test('all known document types retain the same word and Hangul confidence protections', () => {
  for (const type of ['registration', 'performance-1', 'performance-2']) {
    const source = fields(); source[1].symbols[3].confidence = .4;
    assert.deepEqual(read(annotation(source), type), review);
    assert.deepEqual(read(annotation([word('자동차등록번호', 70, 120, 210, 30, .69), word('123가4567', 330)]), type), review);
    assert.deepEqual(read(annotation([word('자동차등록번호'), word('123가4567', 330, 120, 210, 30, .84)]), type), review);
  }
});

test('performance values outside the row, behind another field or with unconfirmed plate letters stay in review', () => {
  for (const words of [[word('차량번호'), word('123가4567', 330, 300)], [word('차량번호'), word('소유자', 300, 120, 80), word('123가4567', 450)], [word('등록번호'), word('123A4567', 330)]]) assert.deepEqual(read(annotation(words), 'performance-2'), review);
});

test('multiple anchors or plate candidates on a performance page remain ambiguous', () => {
  assert.deepEqual(read(annotation([...fields('차량번호'), ...fields('등록번호', 800)]), 'performance-1'), review);
  assert.deepEqual(read(annotation([...fields('차량번호'), word('45나6789', 570, 120, 170)]), 'performance-2'), review);
});

test('a second performance page without its own plate does not inherit a preceding page result', () => {
  assert.deepEqual(read(annotation(fields('차량번호')), 'performance-1'), confirmed);
  assert.deepEqual(read(annotation([word('상태점검자'), word('상태고지자', 70, 900)]), 'performance-2'), review);
  assert.deepEqual(read(annotation([]), 'performance-2'), review);
});

test('typed options reject unknown classifications/scopes and non-cardinal or repeated crop rotation', () => {
  const source = annotation(fields());
  for (const options of [{}, null, [], { documentType: 'unclassified', scope: 'full-page' }, { documentType: 'registration', scope: 'body' }, { documentType: 'registration', scope: 'full-page', rotation: 45 }, { documentType: 'registration', scope: 'upper30-crop', rotation: 90 }]) assert.deepEqual(extractScannerDocumentPlate(source, {}, options), review);
});

test('normalized coordinates and trusted source dimension fallback work after original-image rotation', () => {
  const source = annotation(fields('등록번호'), { width: 1200, height: 1600, rotated: 270 }), page = source.pages[0], width = page.width, height = page.height;
  for (const raw of page.blocks[0].paragraphs[0].words) { raw.boundingBox.normalizedVertices = raw.boundingBox.vertices.map(({ x, y }) => ({ x: x / width, y: y / height })); delete raw.boundingBox.vertices; }
  delete page.width; delete page.height;
  assert.deepEqual(extractScannerDocumentPlate(source, { width, height }, { documentType: 'performance-2', scope: 'full-page', rotation: 90 }), confirmed);
});

test('typed extraction preserves input objects and emits only confirmed plate metadata', () => {
  const source = annotation(fields('차량번호'), { rotated: 180 }), before = structuredClone(source), result = read(source, 'performance-1', { rotation: 180 });
  assert.deepEqual(result, confirmed); assert.deepEqual(Object.keys(result), ['plate', 'plateNeedsReview']); assert.deepEqual(source, before); assert(!JSON.stringify(result).includes('PRIVATE'));
  assert.deepEqual(extractScannerDocumentPlate({ text: '차량번호123가4567' }, {}, { documentType: 'performance-1', scope: 'full-page' }), review);
});
