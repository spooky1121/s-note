// v2.365: extra vehicle-registration fields from one Google Vision DOCUMENT_TEXT_DETECTION result.
// Pure function: no network, no logging. Owner name, resident/corporate number and address are
// never read into the result. Unrecognised fields are null; callers keep the existing six fields.

const CIRCLED = /[①-⑳⓪-⓿㉑-㉟㊱-㊿]/u;
const HANGUL = /[가-힣]/u;
const UNIT_WORDS = new Set(['명', '기통', '통', '원', 'mm', '㎜', 'kg', '㎏', 'cc', '㏄']);
const FUELS = /(하이브리드|휘발유|경유|엘피지|LPG|수소|전기|CNG)/u;
// Fuel values are an allowlist: nothing printed beside the fuel (e.g. a misprinted name) is kept.
const FUEL_VALUE = /하이브리드\s*\(\s*(?:휘발유|경유|LPG|엘피지)\s*\+\s*전기\s*\)|하이브리드|휘발유\s*\(\s*무연\s*\)|휘발유|경유|엘피지|LPG|수소|전기|CNG/u;
const VIN_YEAR = { Y: 2000, 1: 2001, 2: 2002, 3: 2003, 4: 2004, 5: 2005, 6: 2006, 7: 2007, 8: 2008, 9: 2009, A: 2010, B: 2011, C: 2012, D: 2013, E: 2014, F: 2015, G: 2016, H: 2017, J: 2018, K: 2019, L: 2020, M: 2021, N: 2022, P: 2023, R: 2024, S: 2025, T: 2026, V: 2027, W: 2028, X: 2029 };
// Rows carrying owner data, and digit runs shaped like resident / corporate / business numbers
// (whole or split across words). Words in them are never read into any field.
const PERSONAL_LABEL = /성\s*명|명\s*칭|주\s*민|법\s*인\s*등\s*록|생\s*년\s*월\s*일|주\s*소|사\s*용\s*본\s*거\s*지|소\s*유\s*자/u;
const ID_RUN = /(?<![\d-])(?:\d{6}\s*-\s*[1-8]\d{0,6}|\d{13}|\d{3}\s*-\s*\d{2}\s*-\s*\d{5})(?![\d-])/gu;
const PERSONAL = /\d{6}\s*-\s*[1-8]\d{6}|성명|명칭|주민|법인|생년월일|주\s*소|사용본거지|소유자/u;
const NUM = String.raw`(?<![\d,.])(\d{1,3}(?:,\d{3})+|\d+)(?![\d,])`;

const norm = value => String(value ?? '').normalize('NFKC');
const label = text => [...text].map(c => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*');
// Joined value text; "2 , 340" or "134, 567" split by Vision becomes one grouped number.
const joinValue = list => list.map(w => w.text).join(' ').replace(/(\d)\s*,\s*(?=\d{3}(?!\d))/g, '$1,');

function wordsOf(page) {
  const out = [];
  for (const block of page?.blocks || []) for (const paragraph of block.paragraphs || []) for (const word of paragraph.words || []) out.push(word);
  return out;
}
// Only the page that looks like the registration certificate is read, so a second scanned page
// (insurance, invoice) never mixes into the grid.
function registrationPage(annotation) {
  const pages = annotation?.pages || [];
  if (pages.length <= 1) return pages[0] || null;
  const score = page => wordsOf(page).reduce((n, w) => n + (/등록|차대|원동기|제원|최초|차종|용도/u.test(norm((w.symbols || []).map(s => s.text || '').join(''))) ? 1 : 0), 0);
  return pages.reduce((best, page) => score(page) > score(best) ? page : best, pages[0]);
}

// Words with upright coordinates. Photos taken sideways (90°) or slightly skewed are rotated
// back using the median text direction, so rows and right-of-label bands stay meaningful.
export function registrationWords(annotation) {
  const raw = [];
  for (const word of wordsOf(registrationPage(annotation))) {
    const original = (word.symbols || []).map(s => s.text || '').join('').trim();
    const v = word.boundingBox?.vertices || [];
    if (!original || v.length < 4) continue;
    raw.push({ original, v: v.map(p => ({ x: Number(p.x || 0), y: Number(p.y || 0) })), confidence: typeof word.confidence === 'number' ? word.confidence : null });
  }
  if (!raw.length) return [];
  const angles = raw.map(w => Math.atan2(w.v[1].y - w.v[0].y, w.v[1].x - w.v[0].x)).sort((a, b) => a - b);
  const angle = angles[Math.floor(angles.length / 2)];
  const cos = Math.cos(-angle), sin = Math.sin(-angle);
  return raw.map(w => {
    const pts = w.v.map(p => ({ x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos }));
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    return { original: w.original, text: norm(w.original), circled: CIRCLED.test(w.original), sensitive: false, x0, x1, y0, y1, cy: (y0 + y1) / 2, h: Math.max(6, y1 - y0), confidence: w.confidence };
  }).filter(w => w.x1 > w.x0 && w.y1 > w.y0);
}

export function registrationRows(words) {
  const rows = [];
  for (const word of [...words].sort((a, b) => a.cy - b.cy || a.x0 - b.x0)) {
    let row = rows.find(r => Math.abs(r.cy - word.cy) <= Math.max(5, Math.min(r.h, word.h) * 0.55));
    if (!row) { row = { words: [], cy: word.cy, h: word.h }; rows.push(row); }
    row.words.push(word); row.cy += (word.cy - row.cy) / row.words.length; row.h = Math.max(row.h, word.h);
  }
  for (const row of rows) {
    row.words.sort((a, b) => a.x0 - b.x0);
    let text = '', offsets = [];
    for (const w of row.words) { if (text) text += ' '; offsets.push([text.length, text.length + w.text.length]); text += w.text; }
    row.text = text; row.offsets = offsets;
  }
  return rows.sort((a, b) => a.cy - b.cy);
}

// Marks owner rows and identity-shaped digit runs; returns those digits for a last value check.
function markSensitive(rows) {
  const digits = [];
  for (const row of rows) {
    if (PERSONAL_LABEL.test(row.text)) for (const w of row.words) w.sensitive = true;
    for (const m of row.text.matchAll(ID_RUN)) {
      const a = m.index, b = m.index + m[0].length;
      row.offsets.forEach(([s, e], i) => { if (s < b && e > a) row.words[i].sensitive = true; });
    }
    const run = row.words.filter(w => w.sensitive).map(w => w.text.replace(/\D/g, '')).join('');
    if (run.length >= 6) digits.push(run);
  }
  return digits;
}

// Words to the right of a label on the same visual line (±1.3 line heights, which also covers
// values printed slightly above or below their cell), up to the next label or any owner data.
// For numeric cells (digits: true) the rest of a split label — "( 부가가치세 제외 ) :", "또는
// 구동축전지 용량" — is skipped until the first digit, then the value runs to the next word.
const LABEL_NOTE = /^[()\[\]:：,.·]+$|^[(\[]?[가-힣]+[)\]]?$/u;
function labelBand(rows, words, labelRe, hangulValue = false, digits = false) {
  const note = digits instanceof RegExp ? digits : LABEL_NOTE;
  for (const row of rows) {
    const m = labelRe.exec(row.text);
    if (!m) continue;
    const end = m.index + m[0].length;
    const index = row.offsets.findIndex(([, b]) => b >= end);
    const at = row.words[Math.max(0, index)];
    let band = words.filter(w => w.x0 >= at.x1 - 2 && Math.abs(w.cy - row.cy) <= row.h * 1.3).sort((a, b) => a.x0 - b.x0);
    // Numeric cells: a value nearer another label row (the cell above or below in the same column)
    // belongs to that row; one about equally near both rows is ambiguous and ends the value.
    if (digits) {
      const kept = [];
      for (const w of band) {
        if (!/\d/.test(w.text)) { kept.push(w); continue; }
        const own = Math.abs(w.cy - row.cy);
        const other = Math.min(Infinity, ...rows.filter(r => r !== row && r.words.some(v => v !== w && v.x1 <= w.x0 + 2 && (v.circled || (HANGUL.test(v.text) && !UNIT_WORDS.has(v.text))))).map(r => Math.abs(w.cy - r.cy)));
        if (other < own - row.h * 0.2) continue;
        if (other < own + row.h * 0.2 && w.cy !== row.cy && Math.abs(other - own) < row.h * 0.2 && own > row.h * 0.3) break;
        kept.push(w);
      }
      band = kept;
    }
    const taken = [];
    let skipped = 0;
    for (const w of band) {
      if (w.circled || w.sensitive) break;
      if (digits && !taken.length && !/\d/.test(w.text)) {
        if (note.test(w.text) && ++skipped <= 12) continue;
        break;
      }
      if (!hangulValue && HANGUL.test(w.text) && !UNIT_WORDS.has(w.text) && !FUELS.test(w.text) && !/^(?:[\d?]{0,4}[년월일]|무연|\(무연\)|원)$/.test(w.text) && taken.length) break;
      taken.push(w);
    }
    return { row, words: taken, text: joinValue(taken) };
  }
  return null;
}
const confidenceOf = list => { const c = list.map(w => w.confidence).filter(v => typeof v === 'number'); return c.length ? Math.round(Math.min(...c) * 100) / 100 : null; };

function detectForm(text) {
  if (/개정\s*2026/u.test(text)) return 'B2026';
  if (/개정\s*2025|생년월일\s*\(?\s*법인/u.test(text)) return 'B';
  // Pre-2019 forms also print "위반하기 쉬운 사항"; their certification sentence tells them apart.
  if (/제\s*8\s*조\s*의\s*규\s*정\s*에\s*의\s*하\s*여/u.test(text)) return 'C';
  if (/위반하기\s*쉬운\s*사항/u.test(text) || /검사\s*유효\s*기간/u.test(text)) return 'A';
  if (/자동차\s*등\s*록\s*증/u.test(text)) return 'C';
  return '';
}
function validDate(y, m, d) {
  const year = Number(y), month = Number(m), day = Number(d);
  if (!(year >= 1980 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31)) return '';
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 ? `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` : '';
}
const int = (value, min, max) => { const n = Number(String(value).replace(/,/g, '')); return Number.isSafeInteger(n) && n >= min && n <= max ? n : null; };

// Inspection table: only rows below the "검사유효기간 / 연월일부터" header and inside its column
// area are read, so insurance periods or other date pairs elsewhere are never taken as inspections.
// Dates are matched on compact text because Vision often splits "2021-05-26" and glues it to the
// next date. `firstUncertain` is set when a cut-off date fragment sits above the first full row.
const TABLE_HEADER = /검\s*사\s*유\s*효\s*기\s*간|연\s*월\s*일\s*부\s*터/u;
function inspections(rows) {
  const list = [];
  const hi = rows.findIndex(r => TABLE_HEADER.test(r.text));
  if (hi < 0) return Object.assign(list, { firstUncertain: false });
  const header = rows[hi];
  const anchors = header.words.filter(w => /검사|유효|부터|연월일/u.test(w.text));
  const left = Math.min(...(anchors.length ? anchors : header.words).map(w => w.x0)) - header.h * 4;
  let firstUncertain = false;
  for (const row of rows.slice(hi + 1)) {
    const cells = row.words.filter(w => w.x0 >= left && !w.sensitive);
    if (!cells.length) continue;
    const plain = cells.map(w => w.text).join(' ');
    if (/보험|계약|가입|기간\s*[:：]/u.test(plain)) continue;
    const compact = plain.replace(/\s+/g, '');
    const m = /(\d{4})[-.](\d{2})[-.](\d{2})(\d{4})[-.](\d{2})[-.](\d{2})/.exec(compact);
    const from = m ? validDate(m[1], m[2], m[3]) : '', until = m ? validDate(m[4], m[5], m[6]) : '';
    if (!from || !until || until <= from) {
      if (!list.length && /\d{4}\s*[-.]\s*\d|\d{2}[-.]\d{2}[-.]?\d/.test(compact)) firstUncertain = true;
      continue;
    }
    const kind = /(종합검사|정기검사|재검사|신규검사|임시검사|튜닝검사)/.exec(compact.slice(m.index + m[0].length));
    list.push({ from, until, kind: kind ? kind[1] : '', words: cells.filter(w => /\d{4}|\d{2}[-.]\d{2}|검사/u.test(w.text)) });
  }
  list.sort((a, b) => a.from < b.from ? -1 : 1);
  return Object.assign(list, { firstUncertain });
}

// Month and day of a printed date are compared separately; "?" stands for an unreadable digit.
function dateParts(text) {
  const mm = /([\d?]{1,2})\s*월/u.exec(text), dd = /([\d?]{1,2})\s*일/u.exec(text);
  if (mm || dd) return [mm?.[1] || '', dd?.[1] || ''];
  const groups = text.match(/[\d?]{1,2}/g) || [];
  return [groups[0] || '', groups[1] || ''];
}
const exact = token => /^\d{1,2}$/.test(token) ? Number(token) : null;
const fits = (token, n) => !token || [String(n), String(n).padStart(2, '0')].some(s => new RegExp(`^${token.replace(/\?/g, '\\d')}$`).test(s));

// Response keys agreed with review (v2.365). Every key is present; unknown values are null.
// Fallback values for the existing six fields, kept outside the returned object so they are never
// serialised; read only by fillEmptyRegistrationFields.
const FALLBACKS = new WeakMap();

// Fills only empty existing fields, and only from values this module confirmed directly:
// registrationFormat from the ⑤ cell code, year from a printed (not restored) first-registration
// date. model (free text beside owner rows) and plate (already read from the whole text) are never
// filled. A filled key is recorded in extra.meta.source (formatCell / firstRegistrationDate).
// Returns the keys that were filled.
export function fillEmptyRegistrationFields(fields, extra) {
  const filled = [];
  if (!fields || !extra?.meta?.source) return filled;
  const fallback = FALLBACKS.get(extra) || {};
  if (!fields.registrationFormat && fallback.registrationFormat) {
    fields.registrationFormat = fallback.registrationFormat; extra.meta.source.registrationFormat = 'formatCell'; filled.push('registrationFormat');
  }
  if (!fields.year && extra.firstRegistrationDate && extra.meta.source.firstRegistrationDate === 'ocr') {
    fields.year = extra.firstRegistrationDate.slice(0, 4); extra.meta.source.year = 'firstRegistrationDate'; filled.push('year');
  }
  return filled;
}

export const REGISTRATION_EXTRA_KEYS = Object.freeze(['formType', 'documentNumber', 'firstRegistrationDate', 'vehicleType', 'usage', 'engineType', 'modelYear', 'specManagementNumber', 'lengthMm', 'widthMm', 'heightMm', 'grossWeightKg', 'maxPayloadKg', 'displacementCc', 'cylinderCount', 'ratedPower', 'ratedPowerUnit', 'ratedPowerRpm', 'seatingCapacity', 'fuelType', 'fuelEfficiency', 'fuelEfficiencyUnit', 'latestInspection', 'acquisitionPriceExVatWon']);

export function extractRegistrationDetails(annotation, base = {}) {
  const words = registrationWords(annotation);
  const rows = registrationRows(words);
  const sensitiveDigits = markSensitive(rows);
  const multiPage = (annotation?.pages || []).length > 1;
  const text = multiPage ? rows.map(r => r.text).join('\n') : norm(annotation?.text || rows.map(r => r.text).join('\n'));
  const out = Object.fromEntries(REGISTRATION_EXTRA_KEYS.map(key => [key, null]));
  const confidence = {}, source = {}, warnings = [], candidates = {};
  const leaks = value => {
    if (typeof value === 'string' && PERSONAL.test(value)) return true;
    const d = String(value).replace(/\D/g, '');
    return d.length >= 6 && sensitiveDigits.some(run => run.includes(d));
  };
  const set = (key, value, used, from = 'ocr') => {
    if (value === null || value === undefined || value === '' || Number.isNaN(value)) return false;
    if (used?.some(w => w.sensitive) || leaks(value)) return false; // owner data never leaks into a field
    out[key] = value; source[key] = from;
    const c = used ? confidenceOf(used) : null; if (c !== null) confidence[key] = c;
    return true;
  };
  const field = (labelText, valueRe, hangulValue = false) => { const band = labelBand(rows, words, new RegExp(labelText, 'u'), hangulValue); if (!band) return null; const m = valueRe.exec(band.text); return m ? { m, band } : null; };
  // Text fallback (text-only responses): the value must be on the label's own line, never owner data.
  const line = re => { for (const l of text.split('\n')) { if (PERSONAL.test(l.replace(re, ''))) continue; const m = re.exec(l); if (m) return m; } return null; };

  set('formType', detectForm(text), null, 'layout');
  const doc = /제\s*(\d{6})\s*-\s*(\d{6})\s*호/u.exec(text); if (doc) set('documentNumber', `${doc[1]}-${doc[2]}`);

  // First registration: printed value when it is a valid date. A broken printed date is restored
  // from the first inspection row only when that row is clearly the table's first row and a fully
  // readable month or day agrees (month compared with month, day with day); otherwise a candidate.
  const firstBand = labelBand(rows, words, new RegExp(label('최초등록일'), 'u'));
  const DATE_IN = /((?:19|20)\d{2})\s*[년.\-/]?\s*(\d{1,2})(?![\d?])\s*[월.\-/]?\s*(\d{1,2})(?![\d?])/u;
  // With word boxes the cell decides first; text lines are only the strict second look below
  // (line boundaries kept, the date right after the label, one date, no owner data).
  let firstText = firstBand ? firstBand.text : '';
  let firstFull = DATE_IN.exec(firstText), firstFrom = 'ocr';
  if (!firstFull || !validDate(firstFull[1], firstFull[2], firstFull[3])) {
    // Second look, only when the cell gave no date (or there are no word boxes): a single text
    // line where one complete valid date follows the 최초등록일 label directly. Lines with birth
    // dates or other owner data, another label before the date, or a second date are not used.
    for (const l of [...rows.map(r => r.text), ...text.split('\n')]) {
      const m = /최\s*초\s*등\s*록\s*일\s*(?:자)?\s*[:：]?\s*((?:19|20)\d{2})\s*[년.\-/]\s*(\d{1,2})\s*[월.\-/]\s*(\d{1,2})\s*일?(?![\d?])/u.exec(l);
      if (!m || PERSONAL.test(l) || (l.match(/(?:19|20)\d{2}\s*[년.\-/]\s*\d{1,2}\s*[월.\-/]\s*\d{1,2}/gu) || []).length !== 1) continue;
      if (validDate(m[1], m[2], m[3])) { firstFull = m; firstText = m[0]; firstFrom = 'textLine'; break; }
    }
  }
  const firstDate = firstFull ? validDate(firstFull[1], firstFull[2], firstFull[3]) : '';
  const firstYear = ((/((?:19|20)\d{2})/u.exec(firstText) || [])[1]) || '';
  const table = inspections(rows);
  if (firstDate) {
    const first = table[0], differs = first && first.from !== firstDate && first.from.slice(0, 4) === firstDate.slice(0, 4);
    // A one-digit printed month that could be the inspection month with a digit lost (1 → 10/11/12,
    // 2 → 12) on the same year and day: neither value is certain, so no confirmed date, only the
    // first inspection day as a candidate. The printed date is never replaced.
    const [, , fm, fd] = first ? first.from.split('-').map(Number).reduce((a, n, i) => (a[i + 1] = n, a), []) : [];
    const lostDigit = differs && !table.firstUncertain && /^\d$/.test(firstFull[2]) && fm >= 10 && fd === Number(firstFull[3]) && [Math.floor(fm / 10), fm % 10].includes(Number(firstFull[2]));
    if (lostDigit) { candidates.firstRegistrationDate = first.from; warnings.push('FIRST_REGISTRATION_CANDIDATE'); }
    else set('firstRegistrationDate', firstDate, firstFrom === 'ocr' ? firstBand?.words : null, firstFrom);
    if (differs) warnings.push('FIRST_REGISTRATION_DIFFERS_FROM_INSPECTION');
  }
  else if (table.length && firstYear && table[0].from.startsWith(firstYear)) {
    const [, month, day] = table[0].from.split('-').map(Number);
    const [mTok, dTok] = dateParts(firstText.slice(firstText.indexOf(firstYear) + 4));
    const partial = mTok && dTok && /\d/.test(mTok) && /\d/.test(dTok);
    const agrees = (exact(mTok) === month || exact(dTok) === day || partial) && fits(mTok, month) && fits(dTok, day);
    if (agrees && !table.firstUncertain && set('firstRegistrationDate', table[0].from, table[0].words, 'inspection')) warnings.push('FIRST_REGISTRATION_FROM_INSPECTION');
    else { candidates.firstRegistrationDate = table[0].from; warnings.push('FIRST_REGISTRATION_CANDIDATE'); }
  }
  if (table.length) {
    const latest = table[table.length - 1];
    out.latestInspection = { validFrom: latest.from, validUntil: latest.until, inspectionType: latest.kind || null };
    source.latestInspection = 'ocr';
    const c = confidenceOf(latest.words); if (c !== null) confidence.latestInspection = c;
  }

  let f;
  if ((f = field(label('차') + '\\s*종', /(경형|소형|중형|대형)\s*(승용|승합|화물|특수)/u, true))) set('vehicleType', `${f.m[1]} ${f.m[2]}`, f.band.words);
  if ((f = field(label('용도'), /(자가용|영업용|관용)/u, true))) set('usage', f.m[1], f.band.words);
  // Engine type: a code containing a letter (or a 3-digit block such as "274 920"), optionally
  // followed by short groups of the same kind. Long or hyphenated numbers end the value.
  const engineBand = labelBand(rows, words, new RegExp(label('원동기형식'), 'u'));
  const engineHead = /^(?=[A-Z0-9-]*[A-Z])[A-Z0-9][A-Z0-9-]{1,9}$|^\d{3}$/u, enginePart = /^(?=[A-Z0-9]*[A-Z])[A-Z0-9]{1,4}$|^\d{3}$/u;
  if (engineBand?.words.length && engineHead.test(engineBand.words[0].text)) {
    const parts = [engineBand.words[0]];
    for (const w of engineBand.words.slice(1)) { if (!enginePart.test(w.text) || parts.map(p => p.text).join(' ').length + w.text.length > 11) break; parts.push(w); }
    set('engineType', parts.map(p => p.text).join(' '), parts);
  }
  // Model year only from a "모델연도" cell; "제작연월" (year-month) is fields.manufactureYearMonth.
  if ((f = field(label('모델연도'), /((?:19|20)\d{2})\s*$/u))) set('modelYear', f.m[1], f.band.words);
  const spec = /([A-Z]?\d{2,3})\s*-\s*(\d)\s*-\s*(\d{5})\s*-\s*(\d{4})\s*-\s*(\d{4})/u.exec(text); if (spec) set('specManagementNumber', spec.slice(1).join('-'));
  const numBand = labelText => labelBand(rows, words, new RegExp(label(labelText), 'u'), false, true);
  // A numeric cell: numbers in range written with the cell's own unit win; a number written with
  // any other unit is rejected; otherwise only a single unitless number is taken. Else null.
  // Dates (YYYY-MM-DD, YYYY.MM.DD, YYYY-MM, "2022 년") are removed first, and a unitless number equal
  // to a year of the inspection table is ambiguous (a cut-off date), so it is never a dimension.
  const tableYears = new Set(table.flatMap(r => [r.from.slice(0, 4), r.until.slice(0, 4)]).map(Number));
  const DATES = /(?:19|20)\d{2}\s*[-./]\s*\d{1,2}(?:\s*[-./]\s*\d{1,2})?\s*\.?|(?:19|20)\d{2}\s*년/gu;
  const pick = (raw, min, max, unitRe) => {
    const text = raw.replace(DATES, ' ');
    const all = [...text.matchAll(new RegExp(NUM + String.raw`\s*([A-Za-z㎜㎏㏄]*)`, 'gu'))].map(m => ({ n: int(m[1], min, max), unit: m[2] })).filter(c => c.n !== null);
    const withUnit = [...new Set(all.filter(c => unitRe.test(c.unit)).map(c => c.n))];
    if (withUnit.length) return withUnit.length === 1 ? withUnit[0] : null;
    const plain = [...new Set(all.filter(c => !c.unit && !tableYears.has(c.n)).map(c => c.n))];
    return plain.length === 1 ? plain[0] : null;
  };
  const num = (key, labelText, min, max, unitRe) => { const b = numBand(labelText); if (b) set(key, pick(b.text, min, max, unitRe), b.words); };
  const MM = /^(?:mm|㎜)$/i, KG = /^(?:kg|㎏)$/i;
  num('lengthMm', '길이', 2000, 20000, MM);
  num('widthMm', '너비', 1000, 3000, MM);
  num('heightMm', '높이', 900, 4500, MM);
  num('grossWeightKg', '총중량', 300, 60000, KG);
  { const b = numBand('승차정원'), m = b && /(?<![\d,])(\d{1,2})(?![\d,])\s*명?/u.exec(b.text); if (m) set('seatingCapacity', int(m[1], 1, 60), b.words); }
  num('maxPayloadKg', '최대적재량', 0, 60000, KG);
  // Cross-check: a vehicle is longer than it is wide or high; otherwise a neighbouring cell was read.
  if (out.lengthMm !== null && ((out.widthMm !== null && out.widthMm >= out.lengthMm) || (out.heightMm !== null && out.heightMm >= out.lengthMm))) {
    for (const key of ['lengthMm', 'widthMm', 'heightMm']) { out[key] = null; delete source[key]; delete confidence[key]; }
    warnings.push('DIMENSIONS_INCONSISTENT');
  }

  // Fuel sits above "(연비: …)" in its cell, or beside "에너지소비효율" on newer forms; search the
  // label row and its neighbours only, never the notes that mention 전기/수소 in general.
  const fuelRow = rows.findIndex(r => /연\s*료\s*의?\s*종\s*류|에\s*너\s*지\s*소\s*비\s*효\s*율/u.test(r.text));
  let efficiencyText = '';
  if (fuelRow >= 0) {
    for (const r of [rows[fuelRow], rows[fuelRow - 1], rows[fuelRow + 1]].filter(Boolean)) {
      if (/경우|유의|말합니다/u.test(r.text)) continue;
      const cells = r.words.filter(w => !w.sensitive);
      const m = FUEL_VALUE.exec(cells.map(w => w.text).join(' '));
      if (m) { set('fuelType', m[0].replace(/\s+/g, ''), cells.filter(w => FUELS.test(w.text) || /무연/u.test(w.text))); break; }
    }
    for (const r of rows.slice(Math.max(0, fuelRow - 1), fuelRow + 3)) {
      const m = /(?:연\s*비|에\s*너\s*지\s*소\s*비\s*효\s*율)\s*[:：]?[^\d\n]{0,10}?(\d{1,2}(?:\.\d{1,2})?)\s*(km\s*\/\s*(?:kWh|kg|L|ℓ))?/iu.exec(r.text);
      if (m) { efficiencyText = m[2] || r.text; out.fuelEfficiency = Number(m[1]); source.fuelEfficiency = 'ocr'; const c = confidenceOf(r.words.filter(w => w.text.includes(m[1]))); if (c !== null) confidence.fuelEfficiency = c; break; }
    }
  }
  const unit = /km\s*\/\s*kWh/iu.test(efficiencyText) ? 'km/kWh' : /km\s*\/\s*kg/iu.test(efficiencyText) ? 'km/kg' : /km\s*\/\s*(?:L|ℓ)/iu.test(efficiencyText) ? 'km/L' : null;
  // Newer forms print "배기량 또는 구동축전지 용량" with "cc, (Ah), [Ah]" after the value: the unit
  // written right after the number decides whether it is displacement or battery capacity.
  const displacementBand = labelBand(rows, words, new RegExp(label('배기량'), 'u'), false, true);
  const batteryCell = new RegExp(NUM + String.raw`\s*(?:Ah|kWh|V)(?![a-z])`, 'iu').test(displacementBand?.text || '');
  const electric = /^(?:전기|수소)/u.test(out.fuelType || '') || unit === 'km/kWh' || unit === 'km/kg' || batteryCell;
  if (out.fuelEfficiency !== null && (!unit || (electric && unit === 'km/L'))) { out.fuelEfficiency = null; delete source.fuelEfficiency; delete confidence.fuelEfficiency; }
  else if (unit) out.fuelEfficiencyUnit = unit;

  // The same cells mean battery capacity / voltage for electric and hydrogen vehicles: combustion
  // values are only kept for combustion fuels and a cc-or-unitless cell, otherwise left empty.
  if (!electric) {
    if (displacementBand) set('displacementCc', pick(displacementBand.text, 50, 20000, /^(?:cc|㏄)$/i), displacementBand.words);
    const c = numBand('기통수'), cm = c && /(?<![\d,])(\d{1,2})\s*기?\s*통/u.exec(c.text);
    if (cm) set('cylinderCount', int(cm[1], 1, 16), c.words);
  }
  if ((f = field(label('정격출력'), /(\d{2,4})\s*\/\s*(\d{3,5})\s*(Ps|PS|ps|kW|KW)?/u))) {
    const powerUnit = f.m[3] ? (/k/i.test(f.m[3]) ? 'kW' : 'PS') : (/Ps\s*\/\s*rpm/iu.test(f.band.text + ' ' + f.band.row.text) ? 'PS' : /kW\s*\/\s*rpm/iu.test(f.band.text) ? 'kW' : null);
    if (powerUnit && set('ratedPower', int(f.m[1], 10, 2000), f.band.words)) { set('ratedPowerRpm', int(f.m[2], 500, 20000), f.band.words); out.ratedPowerUnit = powerUnit; }
  }

  // Price: only the value in the label's own cell. An empty cell stays empty; the next row
  // (owner, corporate number) is never read.
  const priceRe = /(?<![\d,])(\d{1,3}(?:,\d{3}){2,3}|\d{7,10})(?![\d,])/u;
  // Between the label and the value only the printed note is allowed: ( 부가가치세 제외 ) : and
  // its short forms. Any other word ends the cell. Letters of the label may be spaced apart.
  const PRICE_LABEL = /출\s*고\s*[(（]?\s*취\s*득\s*[)）]?\s*가\s*격/u;
  const PRICE_NOTE = /^(?=.)[()（）:：]*(?:부가가치세|부가세|제외|부가가치세제외|부가세제외)?[()（）:：]*$/u;
  const priceBand = labelBand(rows, words, PRICE_LABEL, false, PRICE_NOTE);
  if (priceBand) {
    const m = priceRe.exec(priceBand.text);
    if (m) set('acquisitionPriceExVatWon', int(m[1], 1000000, 9999999999), priceBand.words);
  } else if (!words.length) {
    const m = line(/출\s*고\s*[(（]?\s*취\s*득\s*[)）]?\s*가\s*격\s*(?:[(（]\s*(?:부가가치세|부가세)\s*제외\s*[)）])?\s*[:：]?\s*(\d{1,3}(?:\s*,\s*\d{3}){2,3}|\d{7,10})(?![\d,])/u);
    if (m) set('acquisitionPriceExVatWon', int(m[1].replace(/\s+/g, ''), 1000000, 9999999999));
  }

  // ⑤ 형식 code for the existing six fields (used only to fill an empty value). Conservative: the
  // cell must hold exactly one code with both letters and digits (DN8N-J35, IG4CBBH-9), optionally
  // followed by the model year or year-month only. Anything else in the cell — a split code
  // ("DN8 - N1"), a hyphen or digit run, a VIN, owner data — means no fill.
  const formatBand = labelBand(rows, words, /형\s*식\s*및\s*(?:모\s*델\s*연\s*도|제\s*작\s*연\s*월)/u, true);
  if (formatBand?.words.length && !formatBand.words.some(w => w.sensitive) && !PERSONAL.test(formatBand.text)) {
    const [code, ...rest] = formatBand.words.map(w => w.text);
    const shaped = /^(?=[A-Z0-9-]*[A-Z])(?=[A-Z0-9-]*\d)[A-Z0-9](?:[A-Z0-9]|-(?=[A-Z0-9])){1,19}$/.test(code);
    const vinLike = /^[A-HJ-NPR-Z0-9]{17}$/.test(code) || code === String(base.vin || '').toUpperCase();
    const onlyYear = rest.length <= 1 && rest.every(t => /^(?:19|20)\d{2}(?:[-.](?:0?[1-9]|1[0-2]))?$/.test(t));
    if (shaped && !vinLike && onlyYear && !leaks(code)) FALLBACKS.set(out, { registrationFormat: code });
  }

  const vin = String(base.vin || '').toUpperCase();
  if (/^[A-HJ-NPR-Z0-9]{17}$/.test(vin) && out.modelYear) {
    const code = VIN_YEAR[vin[9]], model = Number(out.modelYear);
    if (code && ![code, code - 30].includes(model)) warnings.push('VIN_YEAR_DIFFERS');
  }
  out.meta = { confidence, source, warnings, ...(Object.keys(candidates).length ? { candidates } : {}) };
  return out;
}
