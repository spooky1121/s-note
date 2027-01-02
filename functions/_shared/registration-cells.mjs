// Second look at cells the strict parser left empty. It reads only the words
// printed between one caption and the next on the same row, and accepts a value
// only when the caption, the unit and the position leave a single reading.
// It never replaces a value, and never turns a letter into a digit in a name,
// a vehicle format or an engine code.
const CAPTIONS = ['최초등록일', '제원관리번호', '원동기형식', '연료의종류', '최대적재량', '승차정원', '정격출력', '배기량', '총중량',
  '기통수', '차종', '용도', '차명', '길이', '너비', '높이', '차대번호', '자동차등록번호'];
const COMBINED = /형식및(모델[연년]도|제작[연년]월)/u;
const flat = text => text.normalize('NFKC').replace(/\s/g, '');
// Rules, dots and brackets that a table line or a shadow leaves behind.
const SPECK = /^[|/\\[\](){}<>_.,:;'"`~·ㅣ!iIl1]{1,2}$/u;

// One cell: the words after the caption, without detached specks at either end.
// A speck must be weakly read and stand clear of its neighbour by more than one
// line height, so a printed character next to the value is never dropped.
function starts(words, i, caption) {
  // A caption may arrive as several words, or fused with its value.
  let text = '';
  for (let n = i; n < Math.min(i + 4, words.length); n++) {
    text += flat(words[n].text);
    if (text.startsWith(caption)) return n;
    if (!caption.startsWith(text)) return -1;
  }
  return -1;
}
function cellWords(row, caption) {
  const words = row.words;
  let at = -1, rest = '';
  for (let i = 0; i < words.length; i++) {
    const end = starts(words, i, caption);
    if (end < 0) continue;
    at = end;
    const before = words.slice(i, end).reduce((n, w) => n + flat(w.text).length, 0);
    rest = words[end].text.normalize('NFKC').slice(captionLength(words[end].text, caption.length - before));
    break;
  }
  if (at < 0) return null;
  const taken = [];
  for (let i = at + 1; i < words.length; i++) {
    if (CAPTIONS.some(name => starts(words, i, name) >= 0) || COMBINED.exec(flat(words.slice(i, i + 4).map(w => w.text).join('')))?.index === 0) break;
    taken.push(words[i]);
  }
  const clear = (speck, near) => (/^[|ㅣ]$/u.test(flat(speck.text)) || SPECK.test(flat(speck.text)) && speck.confidence != null && speck.confidence < .8) &&
    (!near || Math.max(speck.x0 - near.x1, near.x0 - speck.x1) > Math.max(near.h, 1));
  while (taken.length && clear(taken.at(-1), taken.at(-2) || (rest.trim() ? words[at] : null))) taken.pop();
  while (taken.length > 1 && clear(taken[0], taken[1])) taken.shift();
  const weakest = Math.min(1, ...taken.map(w => w.confidence ?? 1), ...(rest.trim() ? [words[at].confidence ?? 1] : []));
  return { text: [rest, ...taken.map(w => w.text.normalize('NFKC'))].join(' ').trim(), confidence: weakest, fused: !!rest.trim(), words: rest.trim() ? [words[at], ...taken] : taken };
}
// Where a fused value begins, counting the caption's letters but not spaces.
function captionLength(text, letters) {
  const source = text.normalize('NFKC');
  let n = 0;
  for (let i = 0; i < source.length; i++) { if (!/\s/.test(source[i])) n++; if (n === letters) return i + 1; }
  return source.length;
}
const whole = (text, lo, hi) => { const n = Number(text.replace(/,/g, '')); return Number.isSafeInteger(n) && n >= lo && n <= hi ? n : null; };
// Inside a calendar date or a digits-only group only the round letter and the
// upright stroke are considered, and the result is always reported as restored.
const zeros = text => text.replace(/[OoＯ]/gu, '0');
const FUEL_WORDS = ['휘발유(무연)', '휘발유', '경유', '엘피지', '하이브리드(휘발유+전기)', '하이브리드(경유+전기)', '하이브리드(LPG+전기)', '전기', '수소'];
function jamo(c) {
  const n = c.charCodeAt(0) - 0xAC00;
  return n >= 0 && n < 11172 ? [Math.floor(n / 588), Math.floor(n % 588 / 28), n % 28] : null;
}
// Exactly one syllable of one fuel name may differ, in one vowel or consonant.
function fuelWord(text) {
  const found = FUEL_WORDS.filter(word => {
    if (word.length !== text.length) return false;
    let odd = 0;
    for (let i = 0; i < word.length; i++) {
      if (word[i] === text[i]) continue;
      const a = jamo(word[i]), b = jamo(text[i]);
      if (!a || !b || a.filter((v, k) => v !== b[k]).length !== 1) return false;
      odd++;
    }
    return odd === 1;
  });
  return found.length === 1 ? found[0] : null;
}
const readers = {
  usage: ['용도', t => /^[_:.]?(자가용|영업용|비영업용|사업용|비사업용|관용)$/u.exec(t)?.[1]],
  // 중형 is the only size word with this outline.
  vehicleType: ['차종', t => { const m = /^(?:[증종줌]형)(승용|승합|화물|특수)$/u.exec(t); return m && '중형 ' + m[1]; }],
  engineType: ['원동기형식', (t, c, raw) => {
    if (c.confidence < .85) return null;
    const axles = /^([A-Z0-9]{2,4})\(전축\)([A-Z0-9]{2,4})\(후축\)$/u.exec(t);
    if (axles && axles.slice(1).every(code => /[A-Z]/.test(code) && /\d/.test(code))) return axles[1] + '(전축) ' + axles[2] + '(후축)';
    return /^[A-Z0-9-]{2,10}(?: [A-Z0-9]{1,4})?$/u.test(raw) && /[A-Z]/.test(raw) && /\d/.test(raw) ? raw : null;
  }],
  // The unit glyph may be misread; the number itself must be intact.
  grossWeightKg: ['총중량', (t, c, raw) => { const m = /^(\d{3,5}|\d{1,2},\d{3}) ?k[g9q]$/iu.exec(raw); return m && whole(m[1], 300, 60000); }],
  maxPayloadKg: ['최대적재량', (t, c, raw, got) => {
    // A round letter alone before kg is not a quantity other than zero. Only a
    // passenger car, which carries no payload rating, is settled this way.
    if (/^[OoＯ]k[g9q]$/iu.test(t)) return /승용$/u.test(got.vehicleType || '') && c.confidence >= .7 ? 0 : null;
    const m = /^(\d{1,5}|\d{1,2},\d{3}) ?k[g9q]$/iu.exec(raw); return m && whole(m[1], 0, 60000);
  }],
  seatingCapacity: ['승차정원', (t, c, raw) => { const m = /^(\d{1,2}) ?[명멍몀몡영]$/u.exec(raw); return m && whole(m[1], 1, 60); }],
  displacementCc: ['배기량', (t, c, raw, got) => {
    if (/^(?:전기|수소)/u.test(got.fuelType || '')) return null;
    const m = /^(\d{3,5}|\d{1,2},\d{3}) ?[coe]c$/iu.exec(raw); return m && whole(m[1], 50, 20000);
  }],
  fuelType: ['연료의종류', t => fuelWord(t)]
};
const SPEC = /^(?:[A-Z]?\d{2,3}-\d-\d{5}-\d{4}-\d{4}|0\d[A-HJ-NPR-Z]-2-\d{5}-\d{4}-[1-4][1-4]\d{2})$/u;
function approval(raw) {
  // Printed separators may be read as another dash or a dot, never as a digit.
  const text = raw.replace(/\s/g, '').replace(/[‐‑‒–—−﹣.]/gu, '-');
  if (SPEC.test(text)) return { value: text };
  const cut = text.indexOf('-'), tail = zeros(text.slice(cut)).replace(/[Il|]/g, '1');
  const value = text.slice(0, cut) + tail;
  return cut > 1 && SPEC.test(value) ? { value, restored: true } : null;
}
const validDay = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d; };

// Trade names that allow one ending only. The printed maker, the type code and
// the engine code must each belong to that maker, and for BMW the engine's fuel
// letter must match the badge. The result is always reported for comparison.
function badge(name, { registrationFormat, manufacturer, fuelType }, engine) {
  const format = flat(registrationFormat || ''), code = flat(engine || '');
  let m = /^(Mercedes-Benz [A-Z]{1,3} ?\d{2,3}(?: ?[a-z]{1,2})? 4MA)(?!TIC$)[A-Za-z0-9|]{1,4}$/u.exec(name);
  if (m && /^\d{6}$/.test(format) && /^\d{6}$/.test(code) && format !== code) return m[1] + 'TIC';
  // Tourer and Coupe differ from Turismo in the second or first letter.
  m = /^(BMW [356]\d{2}([di])(?: xDrive)? Gran Tur)(?!ismo$)[A-Za-z]{2,5}$/u.exec(name);
  const motor = /^[BN]\d{2}([BD])\d{2}[A-Z]?$/.exec(code);
  if (m && motor && (motor[1] === 'D') === (m[2] === 'd') && (!fuelType || /^경유/u.test(fuelType) === (m[2] === 'd')) &&
      /^(?:[A-Z]{2}\d{2}|\d{2}[A-Z]{2}|\d[A-Z]\d{2})$/.test(format)) return m[1] + 'ismo';
  m = /^[가-힣](리세이드\s*\(PALISADE\))$/u.exec(name);
  return m && !name.startsWith('팰') && /^LX\d/.test(format) &&
    (!manufacturer || /^(?:현대(?:자동차)?|Hyundai)$/iu.test(manufacturer)) ? '팰' + m[1] : null;
}
// The words after the combined format and year caption, from one row only.
function combinedCell(safe) {
  const found = [];
  for (const { words } of safe) for (let a = 0; a < words.length; a++) for (let b = a; b < Math.min(a + 4, words.length); b++) {
    const text = flat(words.slice(a, b + 1).map(w => w.text).join('')), head = COMBINED.exec(text);
    if (head && head.index === 0 && head[0].length === text.length) { found.push({ made: head[1].startsWith('제작'), words: words.slice(b + 1) }); a = words.length; break; }
  }
  return found.length === 1 ? found[0] : null;
}
// Bounds of each accepted value on the submitted picture, so the device can
// read the same cell again by itself. Only places are returned, never text.
export function valueBoxes(annotation, rows, evidence) {
  const pages = annotation?.pages || [], width = pages[0]?.width, height = pages[0]?.height;
  if (pages.length !== 1 || ![width, height].every(n => Number.isInteger(n) && n > 0 && n <= 10000) || !evidence || evidence.conflicts?.length) return null;
  const safe = rows.filter(row => !row.words.some(w => w.sensitive) && row.text.length <= 300), cells = {}, tilts = {};
  // A caption fused with its value is cut away by its share of the width: a
  // Korean syllable is about twice as wide as a digit. Long lines lose digits.
  const width1 = text => [...text].reduce((n, c) => n + (/[가-힣]/u.test(c) ? 2 : /\s/.test(c) ? .6 : 1.1), 0);
  const cut = (word, letters) => {
    const text = word.text.normalize('NFKC'), at = captionLength(text, letters), [x0, y0, x1, y1] = word.box || [];
    const share = Math.max(0, width1(text.slice(0, at)) / width1(text) - .01), [a, b, c, d, h] = word.line || [];
    return word.box && { ...word, box: [x0 + (x1 - x0) * share, y0, x1, y1], ...(word.line ? { line: [a + (c - a) * share, b + (d - b) * share, c, d, h] } : {}) };
  };
  const keep = (key, words) => {
    if (evidence[key] == null || !words?.length || words.some(w => !w.box)) return;
    const pad = 3, x0 = Math.max(0, Math.floor(Math.min(...words.map(w => w.box[0])) - pad)), y0 = Math.max(0, Math.floor(Math.min(...words.map(w => w.box[1])) - pad));
    const x1 = Math.min(width, Math.ceil(Math.max(...words.map(w => w.box[2])) + pad)), y1 = Math.min(height, Math.ceil(Math.max(...words.map(w => w.box[3])) + pad));
    if (x1 - x0 >= 8 && y1 - y0 >= 10 && y1 - y0 <= 240) {
      cells[key] = [x0, y0, x1 - x0, y1 - y0];
      // A sloping line makes the box taller than its print. Give the slope so
      // the device can level the line instead of shrinking it.
      const first = words[0].line, last = words.at(-1).line, drop = first && last && last[2] > first[0] ? (last[3] - first[1]) / (last[2] - first[0]) : 0;
      const tall = first && last && Math.max(...words.map(w => w.line?.[4] || 0));
      if (tall >= 10 && Math.abs(drop) >= .008 && Math.abs(drop) <= .2 && y1 - y0 > tall * 1.12) tilts[key] = [Math.round(first[1] + (x0 - first[0]) * drop - y0), Math.round(drop * 10000), Math.ceil(tall * 1.12)];
    }
  };
  const only = caption => { const list = safe.map(row => cellWords(row, caption)).filter(Boolean);
    if (list.length !== 1) return null;
    const [first, ...rest] = list[0].words;
    return list[0].fused && flat(first.text).startsWith(caption) ? [cut(first, caption.length), ...rest].filter(Boolean) : list[0].words; };
  for (const [key, caption] of Object.entries({ model: '차명', specManagementNumber: '제원관리번호', seatingCapacity: '승차정원', grossWeightKg: '총중량',
    maxPayloadKg: '최대적재량', displacementCc: '배기량', fuelType: '연료의종류', firstRegistrationDate: '최초등록일' })) keep(key, only(caption));
  // For an empty field, the space between its caption and the next one.
  const blanks = {}, line = name => safe.flatMap(row => {
    for (let i = 0; i < row.words.length; i++) { const end = starts(row.words, i, name); if (end >= 0) return [{ row, i, end }]; }
    return [];
  });
  for (const [key, caption] of Object.entries({ grossWeightKg: '총중량', maxPayloadKg: '최대적재량', displacementCc: '배기량', fuelType: '연료의종류', seatingCapacity: '승차정원', specManagementNumber: '제원관리번호' })) {
    if (evidence[key] != null || key === 'displacementCc' && /^(?:전기|수소)/u.test(evidence.fuelType || '')) continue;
    const hit = line(caption);
    if (hit.length !== 1 || !hit[0].row.words[hit[0].end].box) continue;
    const { row, end } = hit[0], label = row.words[end], h = label.box[3] - label.box[1];
    const next = row.words.slice(end + 1).find((_, i) => CAPTIONS.some(name => starts(row.words, end + 1 + i, name) >= 0));
    const fused = flat(label.text).length > caption.length + 1;
    const x0 = Math.round(fused ? cut(label, caption.length).box[0] : label.box[2] + 2), x1 = Math.round(next?.box ? next.box[0] - 2 : Math.min(width, x0 + 11 * h));
    const y0 = Math.max(0, Math.round(label.box[1] - h * .12)), y1 = Math.min(height, Math.round(label.box[3] + h * .12));
    if (x1 - x0 >= 2 * h && y1 - y0 >= 10 && y1 - y0 <= 240) blanks[key] = [x0, y0, x1 - x0, y1 - y0];
  }
  const cell = combinedCell(safe);
  if (cell?.words.length > 1) { keep('registrationFormat', cell.words.slice(0, -1)); keep(evidence.manufactureYearMonth ? 'manufactureYearMonth' : 'modelYear', cell.words.slice(-1)); }
  return { width, height, cells, blanks, ...(Object.keys(tilts).length ? { tilts } : {}) };
}

export function completeCells(rows, result, leaks) {
  if (result.conflicts?.length) return result;
  const restored = [], safe = rows.filter(row => !row.words.some(w => w.sensitive) && row.text.length <= 300);
  const only = caption => { const list = safe.map(row => cellWords(row, caption)).filter(Boolean); return list.length === 1 && list[0].text ? list[0] : null; };
  const put = (key, value, mark) => {
    if (value == null || value === '' || result[key] != null || leaks(value)) return;
    result[key] = value; if (mark) restored.push(key);
  };
  for (const [key, [caption, read]] of Object.entries(readers)) {
    if (result[key] != null) continue;
    const cell = only(caption);
    if (!cell) continue;
    const value = read(flat(cell.text), cell, cell.text, result);
    // A fuel that changes the tax is never settled by a corrected word.
    put(key, value, key === 'fuelType' && !(/^(?:휘발유|경유|엘피지)/u.test(value || '') && result.displacementCc));
  }
  // A hybrid cell names both energy sources. Its first word alone is a partial
  // reading, so show the whole name and ask for the original.
  if (result.fuelType === '하이브리드') {
    const cell = only('연료의종류'), whole = cell && fuelWord(flat(cell.text));
    if (whole?.startsWith('하이브리드(')) { result.fuelType = whole; restored.push('fuelType'); }
  }
  if (result.specManagementNumber == null) {
    const cell = only('제원관리번호'), code = cell && cell.confidence >= .85 && approval(cell.text);
    if (code) put('specManagementNumber', code.value, code.restored);
    // Another unclear digit is never settled here. The untouched reading lets
    // the device look for the same code among vehicles this dealer confirmed.
    const text = cell ? cell.text.replace(/\s/g, '').replace(/[‐‑‒–—−﹣.]/gu, '-') : '';
    if (!code && /^[A-Z0-9]{2,4}-[A-Z0-9]-[A-Z0-9]{5}-[A-Z0-9]{4}-[A-Z0-9]{4}$/u.test(text) && !leaks(text)) result.specReading = text;
  }
  if (result.firstRegistrationDate == null) {
    const cell = only('최초등록일');
    const m = cell && /^([12][\dOo]{3})(?:년|[-./])([\dOo]{1,2})[월\-./]([\dOo]{1,2})일?$/u.exec(flat(cell.text));
    if (m) {
      const [y, mo, d] = m.slice(1).map(s => Number(zeros(s)));
      if (y >= 1900 && y < 2100 && validDay(y, mo, d)) put('firstRegistrationDate', [y, String(mo).padStart(2, '0'), String(d).padStart(2, '0')].join('-'), /[Oo]/.test(m[0]));
    }
  }
  // One printed cell holds the format and the year. Restore only the date part.
  if (result.modelYear == null && result.manufactureYear == null && result.manufactureYearMonth == null) {
    const cell = combinedCell(safe);
    if (cell) {
      const { made, words } = cell, last = words.at(-1), code = words.slice(0, -1).map(w => w.text).join(' ').trim();
      const m = last && /^([12][\dOo]{3})(?:-([\dOo]{2}))?$/u.exec(flat(last.text));
      if (m && /[Oo]/.test(m[0]) && /^(?:19|20)/.test(zeros(m[1])) && !!m[2] === made && /^[A-Z0-9][A-Z0-9 .+/-]{0,24}$/u.test(code)) {
        const y = zeros(m[1]), mo = m[2] && zeros(m[2]);
        if (!made) put('modelYear', y, true);
        else if (Number(mo) >= 1 && Number(mo) <= 12) { put('manufactureYear', y); put('manufactureYearMonth', y + '-' + mo, true); }
        put('registrationFormat', code);
      }
    }
  }
  // An electric car prints its battery here, never cc. Showing both means one
  // of the two was misread, and the fuel decides the tax relief.
  if (/^(?:전기|수소)/u.test(result.fuelType || '')) {
    const cell = only('배기량');
    if (cell && /^\d{1,2}?,?\d{3}(?:cc|[oe]c)$/iu.test(flat(cell.text))) result.fuelReview = true;
  } else if (/^(?:휘발유|경유|엘피지|LPG)/iu.test(result.fuelType || '') && result.displacementCc == null) {
    const cell = only('배기량');
    if (cell && /^\d{2,4}(?:\.\d{1,2})?Ah$/u.test(flat(cell.text))) result.fuelReview = true;
  }
  // The privacy guard drops any seventeen-character run, which a damaged badge
  // can also form. Read the title cell itself, only to match a known badge.
  const engineCell = only('원동기형식'), titleCell = only('차명');
  const title = badge((result.model ?? titleCell?.text ?? '').trim(), result, result.engineType ?? engineCell?.text);
  if (title) {
    result.model = title; restored.push('model');
    if (title.startsWith('Mercedes') && engineCell?.confidence >= .9 && /^[1-9]\d{2} ?[89]\d{2}$/.test(engineCell.text))
      put('engineType', flat(engineCell.text).replace(/^(\d{3})/, '$1 '));
  }
  // The round letter and the digit share one outline. Inside a code group that
  // mixes letters and digits neither is certain from the text alone.
  const mixed = (result.registrationFormat || '').split(/[- ]/).some(part => /O/.test(part) && part.length > 1 && /\d/.test(part));
  if (mixed) result.formatReview = true;
  if (restored.length) result.restored = restored;
  return result;
}
