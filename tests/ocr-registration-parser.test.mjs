import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDocument } from '../functions/api/ocr.js';

// Entirely synthetic annotations: no uploaded registration, network or OCR billing.
function word(text, x, width, y = 30) {
  return { symbols: [...text].map(text => ({ text })), boundingBox: { vertices: [{ x, y }, { x: x + width, y }, { x: x + width, y: y + 20 }, { x, y: y + 20 }] } };
}
function annotation(words, text = '차명 TEXT_FALLBACK') {
  return { text, pages: [{ blocks: [{ paragraphs: [{ words }] }] }] };
}
function row(...values) { return [word('차명', 10, 40), ...values]; }

test('raw text removes explicit field markers before NFKC can turn them into a model digit', () => {
  for (const [text, expected] of [
    ['차명 쏘나타 ⑤ 형식 LF', '쏘나타'], ['차명 그랜저 ⑤ 형식 IG', '그랜저'],
    ['차명 K5 ⑤ 형식 DL3', 'K5'], ['차명 아이오닉 5 ⑤ 형식 NE', '아이오닉 5'],
    ['차명 쏘나타 ⑤', '쏘나타'], ['차명 그랜저⑤', '그랜저'], ['차명 아이오닉5⑤', '아이오닉5'], ['차명 쏘나타 (5) 형식 LF', '쏘나타'],
    ['차명 쏘나타 （５） 형식 LF', '쏘나타'], ['차명 쏘나타 ⑸ 형식 LF', '쏘나타'],
    ['차명 BMW X5 [5] 형식 G05', 'BMW X5'], ['차명 BMW X5 ［５］ 형식 G05', 'BMW X5'],
    ['차명\n그랜저 ⑤ 형식 IG', '그랜저'], ['차명 그랜저⑤형식 IG', '그랜저']
  ]) assert.equal(parseDocument({ text }).model, expected, text);
});

test('legitimate model numbers and ambiguous plain 5 are retained', () => {
  for (const model of ['K5', 'BMW X5', 'SM5', '아이오닉 5', '아이오닉5', 'MAZDA 5', '2025 그랜저', 'K5 2.0 프레스티지', 'CX-5', 'BMW 525d', '아이오닉 5N', '그랜저 5', '쏘나타 5']) {
    assert.equal(parseDocument({ text: `차명 ${model}` }).model, model);
  }
  assert.equal(parseDocument({ text: '차명 아이오닉5 형식NE' }).model, '아이오닉5');
  assert.equal(parseDocument({ text: '차명 K５ ⑤ 형식 DL3' }).model, 'K5');
  assert.equal(parseDocument({ text: '차명 K5 (5)' }).model, 'K5 (5)');
});

test('positioned OCR stops at the next field, including a digit fused with its label', () => {
  for (const marker of ['⑤', '(5)', '5']) {
    const result = parseDocument(annotation(row(word('그랜저', 100, 70), word(marker, 320, 15), word('형식', 345, 40), word('IG', 410, 30))));
    assert.equal(result.model, '그랜저', marker);
  }
  const merged = parseDocument(annotation(row(word('K5', 100, 35), word('5형식', 320, 60), word('DL3', 410, 40))));
  assert.equal(merged.model, 'K5');
});

test('positioned OCR retains the real trailing 5 beside its model and drops only a separate field marker', () => {
  const model = [word('아이오닉', 100, 70), word('5', 180, 12)];
  const adjacentLabel = parseDocument(annotation(row(...model, word('형식', 200, 40), word('NE', 270, 30))));
  assert.equal(adjacentLabel.model, '아이오닉 5');
  const separateMarker = parseDocument(annotation(row(...model, word('5', 320, 12), word('형식', 345, 40), word('NE', 410, 30))));
  assert.equal(separateMarker.model, '아이오닉 5');
  const noFieldEvidence = parseDocument(annotation(row(word('그랜저', 100, 70), word('5', 320, 12))));
  assert.equal(noFieldEvidence.model, '그랜저 5');
});

test('an empty model cell followed by another field does not borrow an unrelated nearby value', () => {
  const fields = parseDocument(annotation(row(word('⑤', 320, 12), word('형식', 345, 40), word('IG', 410, 30), word('UNRELATED', 100, 100, 65)), 'OCR_TEXT_UNAVAILABLE'));
  assert.equal(fields.model, '');
});

test('model-only boundary changes preserve plate, first registration year and VIN extraction', () => {
  const text = '차명 K5 ⑤ 형식 DL3\n최초등록일 2024-01-02\n자동차등록번호 123가4567\n차대번호 KNALK412BFA123456';
  const fields = parseDocument(annotation(row(word('K5', 100, 35), word('⑤', 320, 12), word('형식', 345, 40), word('DL3', 410, 40)), text));
  assert.deepEqual(fields, { model: 'K5', plate: '123가4567', year: '2024', vin: 'KNALK412BFA123456', registrationFormat: 'DL3', manufactureYearMonth: '' });
  assert.deepEqual(parseDocument({}), { model: '', plate: '', year: '', vin: '', registrationFormat: '', manufactureYearMonth: '' });
});

test('registration format and manufacture month are separate and independent of model/registration year', () => {
  for (const label of ['형식 및 제작연월', '형 식 및 제 작 연 월', '형식 및 제작년월일', '형식 및 연식', '형식 및 모델연도', '형식/제작연월', '⑤ 형식 및 제작연월']) {
    const fields = parseDocument({ text: `차명 쏘나타\n${label} DN8N-J35 / 2020. 03\n최초등록일 2021-04-05\n자동차등록번호 123가4567\n차대번호 KNALK412BFA123456` });
    assert.equal(fields.registrationFormat, 'DN8N-J35', label);
    assert.equal(fields.manufactureYearMonth, '2020-03', label);
    assert.equal(fields.model, '쏘나타'); assert.equal(fields.year, '2021'); assert.equal(fields.plate, '123가4567'); assert.equal(fields.vin, 'KNALK412BFA123456');
  }
});

test('registration format reads positioned split labels and stops before the next vehicle or personal field', () => {
  const label = [word('⑤', 10, 12), word('형식', 30, 40), word('및', 78, 15), word('제작연월', 100, 85)];
  for (const next of ['차대번호', '원동기형식', '소유자', '성명', '주소', '주민등록번호']) {
    const a = annotation([...label, word('DN8N-J35', 215, 100), word('/', 325, 10), word('2024.05', 345, 85), word('⑥', 470, 12), word(next, 495, 120), word('PRIVATE_UNRELATED', 630, 180)], 'NO_TEXT_FALLBACK');
    assert.equal(parseDocument(a).registrationFormat, 'DN8N-J35', next);
  }
  const characters = [...'형식및제작연월'].map((value, i) => word(value, 15 + i * 25, 20));
  assert.equal(parseDocument(annotation([...characters, word('Ｇ０５', 300, 70), word('2026년형', 385, 100)], 'NO_TEXT_FALLBACK')).registrationFormat, 'Ｇ０５');
});

test('registration format supports a right-hand value row and an aligned wrapped manufacture date', () => {
  const label = [word('형식', 10, 40), word('및', 60, 20), word('제작연월', 90, 85)];
  const below = annotation([...label, word('DN8N-J35 / 2024.05', 215, 230, 62)], 'NO_TEXT_FALLBACK');
  assert.equal(parseDocument(below).registrationFormat, 'DN8N-J35');
  const wrapped = annotation([...label, word('DN8N-J35', 215, 120), word('2024년 05월', 215, 140, 62)], 'NO_TEXT_FALLBACK');
  assert.equal(parseDocument(wrapped).registrationFormat, 'DN8N-J35');
  assert.equal(parseDocument({ text: '⑤ 형식 및 제작연월\nDN8N-J35\n2024년 05월\n차종 승용' }).registrationFormat, 'DN8N-J35');
  assert.equal(parseDocument({ text: '형식 및\n제작연월\nNE / 2024.06' }).registrationFormat, 'NE');
});

test('engine type, empty cells, adjacent personal fields and conflicting format cells do not become a vehicle format', () => {
  for (const text of ['원동기형식 G4KJ', '원동기 형식 G4KJ', '원 동 기 의 형식 G4KJ', '형식 및 제작연월\n소유자 합성 소유주', '형식 및 제작연월\n주소 합성시 가상대로', '형식 및 제작연월\n성명 합성 이름', '형식 DL3\n형식 DN8']) assert.equal(parseDocument({ text }).registrationFormat, '', text);
  const empty = annotation([word('형식 및 제작연월', 10, 180), word('⑥', 250, 12), word('차대번호', 280, 100), word('KNALK412BFA123456', 410, 200)], 'NO_TEXT_FALLBACK');
  assert.equal(parseDocument(empty).registrationFormat, '');
  const engine = annotation([word('원동기의', 10, 100), word('형식', 120, 40), word('G4KJ', 190, 80)], 'NO_TEXT_FALLBACK');
  assert.equal(parseDocument(engine).registrationFormat, '');
});

test('format normalization is NFC with a 200 UTF-16 unit bound and never truncates or changes full-width printed codes', () => {
  assert.equal(parseDocument({ text: '형식 및 제작연월  현대 Ｇ０５-123  ' }).registrationFormat, '현대 Ｇ０５-123');
  assert.equal(parseDocument({ text: '형식 ' + '가'.repeat(200) }).registrationFormat, '가'.repeat(200));
  assert.equal(parseDocument({ text: '형식 ' + '가'.repeat(201) }).registrationFormat, '');
  assert.equal(parseDocument({ text: '형식 ' + 'A😀'.repeat(66) + 'AB' }).registrationFormat, 'A😀'.repeat(66) + 'AB');
  for (const value of ['DN8\u0007CODE', 'DN8\u007fCODE', ': : :']) assert.equal(parseDocument({ text: '형식 및 제작연월 ' + value }).registrationFormat, '', value);
});

test('approval or modification label suffixes are not mistaken for the registration format value', () => {
  for (const text of ['형식승인번호 123ABC', '형식 승인번호 123ABC', '형식변경승인번호 123ABC', '형식 변경 내용 PRIVATE_TEXT', '형식인증번호 123ABC']) assert.equal(parseDocument({ text }).registrationFormat, '', text);
  for (const suffix of ['승인번호', '변경승인번호', '인증번호']) {
    assert.equal(parseDocument(annotation([word('형식', 10, 40), word(suffix, 60, 100), word('123ABC', 180, 100)], 'NO_TEXT_FALLBACK')).registrationFormat, '', suffix);
  }
  assert.equal(parseDocument({ text: '형식NE' }).registrationFormat, 'NE');
  assert.equal(parseDocument({ text: '형식승인번호 123ABC\n형식 및 제작연월 NE / 2024.06' }).registrationFormat, 'NE');
  assert.equal(parseDocument({ text: '원동기 형식 G4KJ 형식 및 제작연월 DN8 / 2024.05' }).registrationFormat, 'DN8');
  assert.equal(parseDocument({ text: '형식승인번호 123ABC 형식 및 제작연월 DN8 / 2024.05' }).registrationFormat, 'DN8');
});

test('private-identifier-shaped format cells stay empty instead of entering a field that existing persistence would scrub', () => {
  for (const value of ['9001011234567', '900101-1234567', '900101 1234567']) {
    assert.equal(parseDocument({ text: '형식 및 제작연월 ' + value }).registrationFormat, '');
    assert.equal(parseDocument({ text: '형식 및 제작연월 ' + value + '\nUNRELATED_TEXT' }).registrationFormat, '');
    assert.equal(parseDocument(annotation([word('형식 및 제작연월', 10, 180), word(value, 215, 200)], 'NO_TEXT_FALLBACK')).registrationFormat, '');
  }
  for (const value of ['90010A-1234567', '12345678901234']) assert.equal(parseDocument({ text: '형식 및 제작연월 ' + value }).registrationFormat, value);
});


test('manufacture month reads combined/wrapped/standalone dates without deriving it from year or first registration', () => {
  for (const [printed, month] of [['2024년 5월','2024-05'],['2024. 05','2024-05'],['2024/05','2024-05'],['2024-05-20','2024-05'],['２０２４．０５','2024-05']]) {
    const fields = parseDocument({text: '형식 및 제작연월 DN8N-J35 / ' + printed + '\n연식 2025\n최초등록일 2026-02-01'});
    assert.equal(fields.registrationFormat,'DN8N-J35',printed);assert.equal(fields.manufactureYearMonth,month,printed);assert.equal(fields.year,'2026','Existing registration-year selection remains independent');
  }
  assert.equal(parseDocument({text:'제작연월 2024년 3월\n최초등록일 2025-04-05'}).manufactureYearMonth,'2024-03');
  assert.equal(parseDocument({text:'형식 및 제작연월\nDN8N-J35\n2024년 05월'}).manufactureYearMonth,'2024-05');
  for (const text of ['연식 2025\n최초등록일 2024-05-01','형식 G05 2026년형','원동기 형식 G4KH 2024.05','제작연월\n최초등록일 2024-05-01','제작연월\n주소 합성시 2024.05']) assert.equal(parseDocument({text}).manufactureYearMonth,'',text);
});

test('format date splitting preserves embedded code digits and rejects invalid or conflicting manufacture months', () => {
  assert.equal(parseDocument({text:'형식 및 제작연월 MD-2024-05'}).registrationFormat,'MD-2024-05');
  assert.equal(parseDocument({text:'형식 및 제작연월 MD-2024-05'}).manufactureYearMonth,'');
  for (const month of ['00','13','99']) {const f=parseDocument({text:'형식 및 제작연월 DN8 / 2024.'+month});assert.equal(f.registrationFormat,'DN8');assert.equal(f.manufactureYearMonth,'');}
  assert.equal(parseDocument({text:'형식 및 제작연월 DN8 / 2024.05\n제작연월 2023.03'}).manufactureYearMonth,'');
});
