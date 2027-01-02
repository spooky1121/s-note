// v2.365: extra vehicle-registration fields from one Google Vision DOCUMENT_TEXT_DETECTION result.
// Pure function: no network, no logging. Owner name, resident/corporate number and address are
// never read into the result. Unrecognised fields are null; callers keep the existing six fields.

import { completeCells, valueBoxes } from './registration-cells.mjs';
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
export function registrationPage(annotation) {
  const pages = annotation?.pages || [];
  if (pages.length <= 1) return pages[0] || null;
  const score = page => wordsOf(page).reduce((n, w) => n + (/등록|차대|원동기|제원|최초|차종|용도/u.test(norm((w.symbols || []).map(s => s.text || '').join(''))) ? 1 : 0), 0);
  return pages.reduce((best, page) => score(page) > score(best) ? page : best, pages[0]);
}

// Vision sometimes emits one numeric token for a format and a model year.
// Require a visible separator before the last four digits in the printed
// direction, with tightly spaced digits inside the year. Text alone is unsafe.
function hasModelYearGap(word, text) {
  if (!/^\d{1,5}(?:19|20)\d{2}$/.test(text) || word.symbols.length !== text.length) return false;
  const boxes = word.symbols.slice(-5).map(symbol => symbol.boundingBox?.vertices);
  if (boxes.some(box => !box || box.length !== 4)) return false;
  const [a,b] = word.boundingBox.vertices;
  const dx = (b.x||0)-(a.x||0), dy = (b.y||0)-(a.y||0);
  const project = p => (p.x||0)*dx+(p.y||0)*dy;
  const widths = boxes.map(box => project(box[1])-project(box[0]));
  const gaps = boxes.slice(1).map((box,i) => project(box[0])-project(boxes[i][1]));
  const width = widths.sort((x,y) => x-y)[2];
  return width>0 && gaps[0]>=width*.32 && gaps[0]<=width*1.5
    && gaps.slice(1).every(gap=>Math.abs(gap)<=width*.24 && gaps[0]>2*gap);
}

// Words with upright coordinates. Photos taken sideways (90°) or slightly skewed are rotated
// back using the median text direction, so rows and right-of-label bands stay meaningful.
export function registrationWords(annotation) {
  const raw = [];
  for (const word of wordsOf(registrationPage(annotation))) {
    const original = (word.symbols || []).map(s => s.text || '').join('').trim();
    const v = word.boundingBox?.vertices || [];
    if (!original || v.length < 4) continue;
    const intactCode=/^[A-Z0-9]{3}-[0-9]-[0-9]{5}-[0-9]{4}-[0-9]{4}$/u.test(original) && word.symbols.length===21 &&
      word.symbols.every(s=>s.confidence>=.9);
    const weakerInitial=/^[A-Z]\d{2}-\d-\d{5}-\d{4}-\d{4}$/u.test(original) && !intactCode &&
      word.symbols.length===21 && word.symbols[0].confidence>=.75 && word.symbols.slice(1).every(s=>s.confidence>=.9);
    raw.push({ original, intactCode, weakerInitial, yearGap:hasModelYearGap(word, original), v: v.map(p => ({ x: Number(p.x || 0), y: Number(p.y || 0) })), confidence: typeof word.confidence === 'number' ? word.confidence : null });
  }
  if (!raw.length) return [];
  const angles = raw.map(w => Math.atan2(w.v[1].y - w.v[0].y, w.v[1].x - w.v[0].x)).sort((a, b) => a - b);
  const angle = angles[Math.floor(angles.length / 2)];
  const cos = Math.cos(-angle), sin = Math.sin(-angle);
  return raw.map(w => {
    const pts = w.v.map(p => ({ x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos }));
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    return { original: w.original, ...(w.intactCode?{intactCode:true}:w.weakerInitial?{weakerInitial:true}:{}), ...(w.yearGap ? {yearGap:true} : {}), text: norm(w.original), circled: CIRCLED.test(w.original), sensitive: false, x0, x1, y0, y1, cy: (y0 + y1) / 2, h: Math.max(6, y1 - y0), confidence: w.confidence,
      // Where the word lies on the submitted picture, before any rotation.
      box: [Math.min(...w.v.map(p => p.x)), Math.min(...w.v.map(p => p.y)), Math.max(...w.v.map(p => p.x)), Math.max(...w.v.map(p => p.y))],
      // The middle of its left and right edges, and the height between them.
      line: [(w.v[0].x + w.v[3].x) / 2, (w.v[0].y + w.v[3].y) / 2, (w.v[1].x + w.v[2].x) / 2, (w.v[1].y + w.v[2].y) / 2, Math.hypot(w.v[3].x - w.v[0].x, w.v[3].y - w.v[0].y)] };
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
// When the printed unit letters cover the second digits of both the
// month and day, an apparently valid 1월 1일 can be all that survives.
// Hold only the widely spaced, oversized cells of an overprinted form.
// Plain text, normal spacing and fully legible days remain unchanged.
function ambiguousDateCells(band) {
  // DOCUMENT_TEXT_DETECTION also splits each Korean unit from the
  // adjacent number. A short reading can hide a digit under the unit
  // even with high confidence. Check the measured field spacing first.
  const parts=band?.words || [];
  const cells=/^[:：]$/u.test(parts[0]?.text) ? parts.slice(1) : parts;
  if (cells.length===6) {
    const [year,y,month,m,day,d]=cells;
    if (!/^(?:19|20)\d{2}$/u.test(year.text) || y.text!=='년' || m.text!=='월' || d.text!=='일' ||
        !/^\d{1,2}$/u.test(month.text) || !/^\d{1,2}$/u.test(day.text)) return false;
    const h=Math.min(year.h,month.h,day.h);
    if (month.x0-y.x1<=.75*h || day.x0-m.x1<=.75*h) return false;
    const pairs=[[month,m],[day,d]];
    if (pairs.some(([number,unit])=>number.x1-unit.x0>.20*Math.min(number.h,unit.h) &&
        [number,unit].some(w=>w.confidence!=null && w.confidence<.85))) return true;
    return month.text==='1' && /^[1-3]$/u.test(day.text) &&
      pairs.every(([number,unit])=>unit.x1-number.x0>=1.25*h &&
        unit.x1-unit.x0>=1.4*(number.x1-number.x0));
  }
  if (parts.length!==3) return false;
  const [year,month,day] = band.words;
  if (!/^(?:19|20)\d{2}년$/u.test(year.text) || month.text!=='1월' || !/^[1-3]일$/u.test(day.text)) return false;
  const h = Math.min(year.h,month.h,day.h);
  return month.x0-year.x1>.75*h && day.x0-month.x1>.75*h &&
    month.x1-month.x0>=1.5*h && day.x1-day.x0>=1.5*h;
}

function validDate(y, m, d) {
  const year = Number(y), month = Number(m), day = Number(d);
  if (!(year >= 1980 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31)) return '';
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 ? `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` : '';
}
// Vision can split the digits inside a year or month into separate words.
// Match only a complete date suffix. Keep the original index and the code
// preceding it intact, including any full-width code characters.
export function printedManufactureDate(value) {
  if (!value || value.length > 1200 || /[\r\n]/u.test(value)) return null;
  const text = value.replace(/[０-９．／－]/gu, c => c.normalize('NFKC')).replace(/[‐‑‒–—−﹣]/gu, '-');
  const m = /(?:^|[\s/|,;([（])((?:1\s*9|2\s*0)\s*\d\s*\d)\s*[년./-]\s*(\d(?:\s*\d)?)(?:\s*[월./-]\s*(\d(?:\s*\d)?))?\s*(?:[월일.]\s*)?[)\]）]?$/u.exec(text);
  if (!m) return null;
  const [year,month,day] = m.slice(1).map(t => t?.replace(/\s/g,''));
  // A second apparent date before the terminal one makes the cell
  // ambiguous. Do not treat that first date as a registration code.
  const previous = /(?:^|[\s/|,;([（])(?:1\s*9|2\s*0)\s*\d\s*\d\s*[년./-]\s*\d/u.test(text.slice(0,m.index));
  const date = previous ? '' : validDate(year,month,day || 1);
  return {index:m.index, month:date.slice(0,7), date:day ? date : date.slice(0,7)};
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

// Keep the six established fields and the v2.365 extra object stable. Only
// new purchases request the additional, allowlisted registration evidence.
// On both certificate layouts a fixed "기통" legend can follow battery
// voltage. OCR may miss 전기 or turn it into 저기. A 3–4 digit count in
// this particular cell excludes combustion specs, but never proves fuel
// type or tax eligibility. Do not search unrelated notes for numbers.
function voltageInCylinderCell(rows,text) {
  const lines = rows.length ? rows.map(r=>r.words.some(w=>w.sensitive)?'':r.text) : text.split(/\r?\n/u);
  return lines.some(line=>{
    if(line.length>150 || PERSONAL_LABEL.test(line))return false;
    return /^(?:(?:2[01]?|[01])?기[통동]수(?:\(구동축전지정격전압\))?|\(구동축전지정격전압\))[1-9]\d{2,3}기통(?:$|[,.(]|(?:2[12]?|[12])?연료)/u
      .test(line.replace(/\s/g,''));
  });
}

// On older sheets the printed 기통 and cc legends stay in place for
// electric vehicles. Vision sometimes puts the voltage on the neighbouring
// baseline. Require the actual cylinder label and unit, an aligned voltage
// between them and a separate electricity/hydrogen word in the fuel column.
// This is a veto on engine measurements, never evidence for a tax benefit.
function splitVoltage(rows) {
  return rows.some((row,i)=>{
    if (!/^(?:\d{1,2})?기[통동]수(?:[1-9]\d{2,3}|["'])?기통(?:\d{1,2})?(?:연료|$)/u.test(row.text.replace(/\s/g,''))) return false;
    const labels=row.words.filter(w=>/^기(?:통|동)수?$/u.test(w.text));
    if (labels.length!==2 || labels[1].text!=='기통') return false;
    const [label,unit]=labels;
    const nearby=rows.slice(Math.max(0,i-2),i+3).filter(r=>Math.abs(r.cy-row.cy)<=1.7*row.h);
    if (nearby.some(r=>r.words.some(w=>w.sensitive) || /유의|경우|비고|하이브리드|휘발유|경유|[+]/u.test(r.text.replace(/\s/g,'')))) return false;
    const words=nearby.flatMap(r=>r.words);
    const fuel=words.find(w=>/^연료/u.test(w.text) && w.x0>unit.x1);
    if (!fuel || !words.some(w=>/^(?:전기|수소)$/u.test(w.text) && w.x0>fuel.x1 && w.confidence>=.6)) return false;
    return words.some(w=>/^[1-9]\d{2,3}$/.test(w.text) && w.confidence>=.9 &&
      w.x0>label.x1 && Math.abs(w.cy-unit.cy)<=row.h &&
      w.x1>=unit.x0-1.5*row.h && w.x1<=unit.x0+.25*row.h);
  });
}

// An explicit EV badge in the labelled model cell can survive when both
// fuel and voltage are lost. Never equate HEV or PHEV with a pure EV.
function electricBadge(cells) {
  return cells.some(({key,value})=>{
    if (!key?.endsWith('차명')) return false;
    const name=norm(value).trim();
    return !/HEV|HYBRID|하이브리드|플러그인/iu.test(name.replace(/[\s-]/g,'')) &&
      /(?:^|[가-힣\s(-])(?:EV|BEV|FCEV)\d?(?=$|[\s)-])/iu.test(name);
  });
}

export function extractRegistrationDetails(annotation, base = {}) {
  return extractRegistrationReport(annotation, base).extra;
}

export function extractRegistrationReport(annotation, base = {}, includeTaxEvidence = false) {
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
  const DATE_IN = /((?:19|20)\d{2})\s*[년.\-/]?\s*(\d{1,2})(?![\d?])\s*[월.\-/]?\s*(\d{1,2})(?![\d?]|\s*[년월])/u;
  // With word boxes the cell decides first; text lines are only the strict second look below
  // (line boundaries kept, the date right after the label, one date, no owner data).
  let firstText = firstBand ? firstBand.text : '';
  let firstFull = DATE_IN.exec(firstText), firstFrom = 'ocr';
  if (!firstFull || !validDate(firstFull[1], firstFull[2], firstFull[3])) {
    // Second look, only when the cell gave no date (or there are no word boxes): a single text
    // line where one complete valid date follows the 최초등록일 label directly. Lines with birth
    // dates or other owner data, another label before the date, or a second date are not used.
    for (const l of [...rows.map(r => r.text), ...text.split('\n')]) {
      const m = /최\s*초\s*등\s*록\s*일\s*(?:자)?\s*[:：]?\s*((?:19|20)\d{2})\s*[년.\-/]\s*(\d{1,2})\s*[월.\-/]\s*(\d{1,2})\s*일?(?![\d?]|\s*[년월])/u.exec(l);
      if (!m || PERSONAL.test(l) || (l.match(/(?:19|20)\d{2}\s*[년.\-/]\s*\d{1,2}\s*[월.\-/]\s*\d{1,2}/gu) || []).length !== 1) continue;
      if (validDate(m[1], m[2], m[3])) { firstFull = m; firstText = m[0]; firstFrom = 'textLine'; break; }
    }
  }
  const firstDate = firstFull && !ambiguousDateCells(firstBand) ? validDate(firstFull[1], firstFull[2], firstFull[3]) : '';
  const firstYear = ((/((?:19|20)\d{2})/u.exec(firstText) || [])[1]) || '';
  const table = inspections(rows);
  if (firstDate) {
    // The printed date and the first inspection row (the new-registration day) of the same year
    // disagree: overprinted digits can read as another valid date, so neither is confirmed. The
    // first row is kept as a candidate only when it is certainly the table's first row. A first row
    // of another year (re-registration) leaves the printed date as it is.
    const first = table[0], differs = first && first.from !== firstDate && first.from.slice(0, 4) === firstDate.slice(0, 4);
    if (!differs) set('firstRegistrationDate', firstDate, firstFrom === 'ocr' ? firstBand?.words : null, firstFrom);
    else {
      warnings.push('FIRST_REGISTRATION_DIFFERS_FROM_INSPECTION');
      if (!table.firstUncertain) { candidates.firstRegistrationDate = first.from; warnings.push('FIRST_REGISTRATION_CANDIDATE'); }
    }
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
      if (m?.[0]==='전기' && /(?:\+전기|이브리드|발유)/u.test(cells.map(w=>w.text).join('').replace(/\s/g,''))) {
        if (r===rows[fuelRow-1]) set('fuelType',clippedHybridFuel(rows,fuelRow),cells);
        break;
      }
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
  const voltageCell = voltageInCylinderCell(rows,text) || splitVoltage(rows);
  const electric = voltageCell || /^(?:전기|수소)/u.test(out.fuelType || '') || unit === 'km/kWh' || unit === 'km/kg' || batteryCell;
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
  const report = { extra:out };
  try {
    const cells = labelledCells(rows, multiPage ? '' : annotation?.text);
    // Both response shapes must agree. In particular a detached ⑳ in
    // the next cell is never a seat count, or the first half of one.
    const entries = new Map();
    for (const cell of cells) {
      if (!cell.fixed || leaks(cell.fixed.value)) continue;
      const {key,value} = cell.fixed;
      if (!entries.has(key)) entries.set(key,cell);
      else if (entries.get(key)?.fixed.value !== value) entries.set(key,null);
    }
    // A faint 명 immediately against a single digit can hide the next
    // digit (e.g. a 2 in a two-digit count). Neither response is allowed to
    // promote this partial count. Leave it for the independent cell reader.
    const proposed=entries.get('seatingCapacity');
    if(proposed?.fixed.value<10&&Array.isArray(proposed.used)&&proposed.used.some((n,i,words)=>{
      const u=words[i+1];
      return !n.circled&&n.original===String(proposed.fixed.value)&&u?.text==='명'&&
        u.confidence!=null&&u.confidence<.7&&u.x0-n.x1<.4*u.h;
    })){
      for(const cell of cells)if(cell.fixed?.key==='seatingCapacity')cell.fixed=null;
      entries.delete('seatingCapacity');
    }
    for (const [key,cell] of entries) {
      if (cell) set(key,cell.fixed.value,cell.used,cell.fallback ? 'textLine' : 'ocr');
    }
    const badged = !out.fuelType && electricBadge(cells);
    if (badged) {
      for (const key of ['displacementCc','cylinderCount']) {
        out[key]=null;
        delete source[key];
        delete confidence[key];
      }
    }
    if (includeTaxEvidence) {
      const evidence = report.taxEvidence = taxEvidence(rows, cells, out, leaks, voltageCell || badged);
      // A four-digit value alone in a modern box ⑤ has no printed month.
      // Keep the observation separate from every tax field. Only the device
      // can compare it with the year character of the locally read VIN.
      if (!evidence.conflicts && evidence.model && !evidence.manufactureYear &&
          !evidence.manufactureYearMonth && !evidence.modelYear && !out.modelYear) {
        const candidates = rows.filter(r => /형식및제작연월/u.test(r.text.replace(/\s/g,'')));
        if (candidates.length === 1) {
          const heading = candidates[0].words.find(w=>w.text.includes('형식'));
          const band = heading ? rows.flatMap(r=>r.words).filter(w=>Math.abs(w.cy-heading.cy)<.8*heading.h)
            .sort((a,b)=>a.x0-b.x0) : [];
          const last = band.at(-1), prior = band.at(-2);
          if (prior && last.confidence >= .97 && /^20\d{2}$/.test(last.text) &&
              !band.some(w=>w.sensitive) && last.x0 - prior.x1 >= last.h &&
              /^(?:4|④)?차명.+(?:5|⑤)형식및제작연월[A-Z0-9]{2,12}(?:-[A-Z0-9]{1,6}){1,4}20\d{2}$/u.test(band.map(w=>w.text).join('').replace(/\s/g,'')))
            evidence.printedYearCandidate = last.text;
        }
      }
      // Without positions the device cannot read a cell again. Say so, so that a
      // value with no other support is compared with the original once.
      if (!evidence.conflicts) report.cellCheck = valueBoxes(annotation, rows, evidence) || { cells: {}, blanks: {} };
      // The row's minimum includes the circled heading and neighbouring
      // labels. Only a weak numeral immediately before 명 needs review.
      const seat = entries.get('seatingCapacity');
      if (seat && !seat.fallback && evidence.seatingCapacity && !evidence.conflicts &&
          seat.fixed.value === evidence.seatingCapacity && seat.used.some((w,i,a) =>
            !w.sensitive && !w.circled && w.text === String(seat.fixed.value) &&
            w.confidence != null && w.confidence < .85 && a[i+1]?.text === '명' && !a[i+1].sensitive))
        evidence.recheckSeat = true;
    }
  } catch { /* An optional cell must not discard the existing OCR result. */ }
  return report;
}

// A form may put multiple labels on one line. Keep the cell boundaries and
// original punctuation. A numeric format is an identifier, never a number.
const TAX_LABELS = [
  '자동차명', '차명', '제작사명', '제작사', '제조사명', '제조사', '제작자명',
  '국산외산구분', '국산외산', '원산지', '국산여부', '제작국구분',
  '원동기의형식', '원동기형식', '엔진형식', '형식',
  '최초제작연도', '제작연월일', '제작년월일', '제작연월', '제작년월', '제작연도', '제작년도', '제작일자',
  '모델연도', '모델년도', '연식', '최초등록일자', '최초등록일', '차종', '용도',
  '연료의종류및에너지소비효율', '연료의종류', '연료종류', '연료원', '연료', '승차정원', '최대적재량', '적재량',
  '제원관리번호', '차량총중량', '자동차총중량', '총중량', '배기량또는구동축전지용량', '배기량',
  // Stop at the neighbouring cell. These labels never become result keys.
  '차대번호', '자동차등록번호', '연비', '검사유효기간', '정격출력', '기통수', '길이', '너비', '높이'
];
const TAX_LABEL = new RegExp('(?:^|[\\s:：|])(' + TAX_LABELS.map(label).join('|') + ')(?=$|[\\s:：|])', 'gu');
// Only split headings whose values have a closed vocabulary or a strict
// numeric shape. A string embedded in a name or an identifier is not a label.
const CELL_LABELS = TAX_LABELS.filter(s => /^(최초등록일|제작[연년]월|제원관리번호|승차정원|연료|배기량)|총중량$|적재량$/u.test(s)).map(label).join('|');
const JOINED_CELL = new RegExp('(^|[\\s:：|]|\\d(?:명|㎏|kg|㏄|cc))(' + CELL_LABELS + ')(?=[0-9０-９]|[A-Z]\\s*\\d|휘발유|경유|하이브리드|전기|수소|엘피지|LPG|LNG|CNG|가솔린|디젤)', 'gu');
const CELL_END = new RegExp('(?:^|[\\s:：|])(' + CELL_LABELS + '|모\\s*델\\s*[연년]\\s*도)\\s*[:：]?$', 'u');
const APPROVAL_CAPTION = /제\s*원\s*관\s*리\s*번\s*호\s*[(（]\s*형\s*식\s*승\s*인\s*번\s*호\s*[)）]/gu;
// OCR can flatten a circled field number, split it into two glyphs (①6)
// or lose one digit. Limit recovery to the corresponding printed headings
// on either revision, at a row boundary or after a measured neighbour.
const BOX_DIGITS = {
  원동기형식:['7'], 제원관리번호:['11','12','1','2'], 총중량:['15','16','1','5','6'],
  배기량:['17','18','1','7','8'], 승차정원:['16','19','1','6','9'],
  최대적재량:['17','20','1','7','2','0'], 연료의종류:['21','22','2','1']
};
const BOX_PREFIX = new RegExp('(^\\s*|[|｜]\\s*|\\d\\s*(?:mm|㎜|명|기통)\\s+)([0-9①-⑨]{1,2})(' +
  Object.keys(BOX_DIGITS).map(label).join('|') + ')', 'gu');
function printedHeadings(line) {
  return line
    // A blurred ㅜ can resemble ㅗ. Require the full height/weight row
    // with its box number and both measurement units in position.
    .replace(/^(높\s*이\s*\d{3,4}\s*mm)\s+(?:15|16|⑮|⑯)\s*총종량(?=\s+\d{3,5}\s*kg$)/iu,'$1 총중량')
    // A narrow ⑤ can be read as S. The isolated marker is meaningful
    // only before a complete combined caption, format and printed month.
    .replace(/^S(?=형\s*식\s*및\s*제\s*작\s*[연년]\s*월\s+[A-Z0-9-]{1,25}\s+(?:19|20)\d\d-(?:0[1-9]|1[0-2])$)/u,'')
    // The seat unit remains next to the payload caption when OCR
    // collapses the gutter. Split only the matching printed box numbers.
    .replace(/(\d\s*명)\s*(?:[1①]\s*[78⑦⑧]|[2②]\s*[0⓪]|[1270⑰⑱⑳])?\s*(?=최\s*대\s*적\s*재\s*량)/gu,'$1 ')
    .replace(BOX_PREFIX, (match, start, digits, key) =>
      BOX_DIGITS[key.replace(/\s/g,'')].includes(norm(digits)) ? start+' '+key : match);
}
const CC_LEGEND = /(?<=cc),\(Ah\),\[Ah\]$/iu;
const TAX_FUEL = new RegExp('^(?:' + FUEL_VALUE.source + '|LNG|가솔린|디젤|휘발유\\+전기|경유\\+전기|LPG\\+전기)$', 'iu');
function printedFuel(compact) {
  // The fuel and the efficiency share one cell. Strip only a complete
  // measured efficiency and its printed unit legend, never arbitrary text.
  const fuel = compact.replace(/(?:\(연비:?\d{1,3}(?:\.\d{1,2})?km\/(?:L|kWh|kg)\)|\d{1,3}(?:\.\d{1,2})?km\/(?:L|kWh|kg)(?:,\(km\/kWh\),\[km\/kg\])?)$/iu,'');
  // A clipped closing parenthesis is safe to restore only when both
  // components and the plus sign are present in the labelled fuel cell.
  if (/^하이브리드\((?:휘발유|경유|LPG|엘피지)\+전기$/iu.test(fuel)) return fuel + ')';
  return TAX_FUEL.test(fuel) ? fuel : null;
}
const TAX_CONTACT = /연락처|전화|휴대폰|대표자|사업자|이메일/u;
// Check boundaries before removing spaces, including a VIN split by OCR
// after a model name. The last four positions are the numeric serial.
const EMBEDDED_VIN = /(?:^|[^A-Z0-9])(?:[A-Z0-9]\s*){13}(?:\d\s*){3}\d(?![A-Z0-9])/iu;
const TAX_PRIVATE = /성명|주소|본거지|주민|소유자|법인번호|\d{2,3}[가-힣]\d{4}|(?:^|[^A-Z0-9])[A-Z0-9]{17}(?![A-Z0-9])|(?:로|길)\d+(?:-\d+)?/iu;
// Vision sometimes groups a value in a separate row on a slanted table.
// Require measured horizontal adjacency to one label on the same visual
// line, never the next line of unpositioned text. No unitless measurements.
function isolatedTaxCell(row, rows) {
  if (row.words.length > 24 || row.words.some(w => w.circled)) return null;
  const value = row.text.replace(/\s/gu,'');
  const dated = printedManufactureDate(row.text);
  const codeMonth = dated?.month && /^[A-Z0-9][A-Z0-9-]{0,24}$/u.test(row.text.slice(0,dated.index));
  const codeYear = row.words.length===2 && /^[A-Z0-9][A-Z0-9-]{0,24} (?:19|20)\d{2}(?:-(?:0[1-9]|1[0-2]))?$/u.test(row.text);
  if (!codeMonth && !codeYear && !/^[A-Z]?\d/u.test(value) && !printedFuel(value)) return null;
  const [first] = row.words, last = row.words.at(-1);
  const nearby = rows.filter(r => r !== row && Math.abs(r.cy-first.cy) <= first.h);
  if (nearby.length !== 1 || nearby[0].words.some(w => w.sensitive) ||
      TAX_CONTACT.test(nearby[0].text.replace(/\s/g,''))) return null;
  const left = nearby[0].words.filter(w => w.x1 < first.x0);
  const end = left.at(-1);
  if (!end || first.x0 - end.x1 > 12*first.h ||
      nearby[0].words.some(w => w.x0 < last.x1 && w.x1 > first.x0)) return null;
  const heading = printedHeadings(joinValue(left)).replace(APPROVAL_CAPTION,'제원관리번호');
  const combined = codeYear && /(?:^|\s)5?(형\s*식\s*(?:및|과)\s*(?:모\s*델\s*연\s*도|제\s*작\s*연\s*월))$/u.exec(heading);
  if (combined || (codeMonth && /^(?:5)?형식(?:및|과)제작[연년]월(?:일)?$/u.test(heading.replace(/\s/g,'')))) {
    if (nearby[0].words.at(-1)!==end || first.x0-end.x1>4*first.h ||
        row.words.some(w=>Math.abs(w.cy-end.cy)>.8*Math.min(w.h,end.h))) return null;
    return (combined?.[1] || '형식 및 제작연월')+' '+row.text;
  }
  const key = CELL_END.exec(heading)?.[1].replace(/\s/g,'');
  if (!key || (row.words.length > 12 && key !== '제원관리번호')) return null;
  const year = key.startsWith('모델');
  if (year && (row.words.length !== 1 || !/^(?:19|20)\d{2}$/u.test(value))) return null;
  if (row.words.some(w => Math.abs(end.cy-w.cy) > (year ? .3*w.h : .9*Math.min(w.h,end.h)))) return null;
  const right = nearby[0].words.filter(w => w.x0 >= last.x1);
  let suffix = '';
  // On preprinted forms the unit can stay aligned with the caption
  // while the overprinted number sits slightly above or below it.
  if (key === '승차정원' && /^\d{1,2}$/u.test(value) && right[0]?.text === '명' &&
      right[0].x0-last.x1 <= 4*last.h && Math.abs(last.cy-right[0].cy) <= .9*Math.min(last.h,right[0].h)) {
    suffix = right.shift().text;
  }
  if ((key === '승차정원' && !suffix && !value.endsWith('명')) ||
      (key.startsWith('제작') && (!dated?.month || dated.index !== 0)) ||
      (key.endsWith('량') && !/(?:kg|cc|cm3)$/iu.test(value.replace(CC_LEGEND,'')))) return null;
  const next = right[0]?.circled ? right.slice(1) : right;
  if (right.length && ![...joinValue(next).matchAll(TAX_LABEL)].some(m => m.index === 0)) return null;
  return key + ' ' + row.text + suffix;
}

// On older forms the use caption sits between ② and ④. If the label
// itself was damaged, require those two neighbours in the same column
// and an explicit value. ③ can be stacked directly above 용도.
function positionedUsage(row, rows) {
  const [a,b] = row.words, h = Math.min(a.h,b.h);
  if (!(b.confidence>=.95) || !HEADER_USE.test(b.text) || !/^③|^3\s*용\s*도$/u.test(a.original)) return;
  const caption = a.original.replace(/\s/g,'');
  if (caption==='3용도' && a.confidence>=.8) return '용도 '+b.text;
  const i = rows.indexOf(row), stacked = caption==='③';
  const prev = rows[i-1], next = rows[i+(stacked?2:1)];
  if (!prev || !next || !/^2차종/u.test(prev.text.replace(/\s/g,'')) ||
      !/^4차명/u.test(next.text.replace(/\s/g,'')) ||
      [prev,next].some(r => Math.abs(r.cy-row.cy)>3.5*h || r.words.some(w=>w.sensitive) ||
         Math.abs(r.words[0].x0-a.x0)>h || TAX_CONTACT.test(r.text.replace(/\s/g,'')))) return;
  if (stacked) {
    const lower = rows[i+1], [label] = lower.words;
    if (lower.words.length!==1 || label.sensitive || label.text!=='용도' || lower.cy-row.cy>1.3*h ||
        label.x0>a.x0 || label.x1<a.x1 || label.x1>=b.x0) return;
  } else if (!/^③[\\|]도$/u.test(caption)) return;
  return '용도 '+b.text;
}
const HEADER_USE = /^(?:자가용|영업용|비영업용|사업용|비사업용|관용)$/u;

// On a damaged ④, verify the complete neighbouring use and engine
// captions in the same column before considering a measured badge.
// Never take a name from free text, a different row, or the type code.
const BADGE_BRAND = /^(?:BMW|MINI|Audi|Mercedes-Benz|Volkswagen|Volvo|Jaguar|Toyota|Honda|Lexus|Ford|Porsche|Nissan|Tesla)(?= |[A-Z][a-z])/u;
const ELECTRIC_BADGE = /^Model [3SYX] (?:RWD|AWD|Plaid|Long Range|Performance)$/u;
function measuredTitle(row, rows) {
  const w=row.words, first=w[0], date=w.at(-1);
  if (w.length<3 || w.length>7 || !(date.confidence>=.95) ||
      !/^(?:19|20)\d{2}(?:[-–](?:0[1-9]|1[0-2]))?$/.test(date.text)) return;
  const i=rows.indexOf(row), prev=rows[i-1], next=rows[i+1], h=date.h;
  const compact=r=>r.text.replace(/\s/g,'');
  if (!prev || !next || !/^[13]용도(?:자가용|비사업용|영업용|사업용|비영업용|관용)$/u.test(compact(prev)) ||
      !/^[17]원동기형식/u.test(compact(next)) ||
      [prev,next].some(r=>Math.abs(r.words[0].x0-first.x0)>h || Math.abs(r.cy-date.cy)>3.5*h ||
        r.words.some(t=>t.sensitive) || TAX_CONTACT.test(compact(r)))) return;
  const head=first.original.replace(/\s/g,'');
  const aligned=t=>Math.abs(t.cy-date.cy)<.45*h;
  if (!aligned(first) || !w.every(t=>Math.abs(t.cy-date.cy)<.65*h)) return;
  const width=date.x1-first.x0;
  const centre=t=>t.x0-first.x0>=.4*width && t.x0-first.x0<.65*width;
  // The 2027 standard-price table has Porsche Cayenne as the only
  // family for either 1AB or 9YA. Require both the Korean badge and
  // the matching code. Never supply a name from the code alone.
  if (head==='|①차영' && w.length===4 && first.confidence>=.7 && date.text.length===7 &&
      w[1].text==='카이엔' && w[1].confidence>=.98 && w[1].x0-first.x1>h &&
      w[2].confidence>=.9 && centre(w[2]) && w[2].x0-w[1].x1>h && date.x0>w[2].x1 &&
      /^③형식\s*및\s*제작연월\s+(?:1AB|9YA)$/u.test(w[2].original))
    return '차명 '+w[1].text+' '+w[2].original+' '+date.text;
  // In legacy forms the upper half of the ⑤ heading may be missing.
  // Keep the year in the existing independently checked headerDate
  // path. A separated three-digit format needs a complete model badge.
  if (w.length===5 && /^[①④]차$/u.test(head) && first.confidence>=.8 &&
      /^명\s+/u.test(w[1].text) && ELECTRIC_BADGE.test(w[1].text.slice(1).trim()) && w[1].confidence>=.9 &&
      w[1].x0-first.x1>h && w[2].x0-w[1].x1>h && centre(w[2]) &&
      w[2].text==='모델연도]' && w[2].confidence>=.9 &&
      /^\d{3}$/u.test(w[3].text) && w[3].confidence>=.97 &&
      w[3].x0>w[2].x1 && w[3].x0-w[2].x1<3*h && date.x0-w[3].x1>h &&
      date.x0-w[3].x1<10*h && date.text.length===4 && date.confidence>=.97)
    return '차명 '+w[1].text.slice(1).trim()+' 형식 '+w[3].text;
  // This caption explicitly says model year. A printed month suffix
  // never proves manufacture; keep the date off the production fields.
  if (w.length===4 && head==='④차' && first.confidence>=.95 &&
      /^명\s+[A-Za-z]+(?: [A-Za-z0-9]+){1,4}$/u.test(w[1].text) && w[1].confidence>=.95 &&
      w[1].x0-first.x1>h && centre(w[2]) && w[2].x0-w[1].x1>h &&
      w[2].confidence>=.85 && date.x0-w[2].x1>h && date.x0-w[2].x1<10*h &&
      /^⑤형식\s*및\s*모델연도\s+[0-9A-Z]{4}$/u.test(w[2].original) && date.text.includes('–'))
    return '차명 '+w[1].text.slice(1).trim()+' '+w[2].original+' '+date.text.slice(0,4);
  if (date.text.includes('–')) return;
  // Two stacked captions share one code and a separately printed year.
  if (w.length===7 && head==='④차' && BADGE_BRAND.test(w[1].text) &&
      /^[A-Za-z-]{2,16} [A-Z][A-Za-z]{2,16}(?: [A-Z][a-z]{1,12})? [1-9]$/u.test(w[1].text) &&
      w[1].confidence>=.95 && first.confidence>=.9 && w[1].x0-first.x1>h &&
      centre(w[2]) && w[2].text==='5' && w[2].x0-w[1].x1>2*h &&
      w[3].text.replace(/\s/g,'')==='형식및연식' && w[4].text==='(모델연도)' &&
      Math.abs(w[3].x0-w[4].x0)<h && w[3].cy<w[4].cy && w[5].x0>w[3].x1 &&
      w.slice(3).every(t=>t.confidence>=.9) && /^[A-Z\d]{4}$/u.test(w[5].text) &&
      date.x0>w[5].x1 && date.text.length===4)
    return '차명 '+w[1].text+' ⑤형식 및 모델연도 '+w[5].text+' '+date.text;
  if (date.text.length!==7) return;
  // On wide forms ⑤ can look like S. Preserve a real trailing S in
  // the name; only discard the one attached to the complete heading.
  if (w.length===4 && /^\|?[④①]차명$/u.test(head) && first.confidence>=.75 &&
      centre(w[2]) && w[1].confidence>=.95 && w[2].confidence>=.9 &&
      w[1].x0-first.x1>h && w[2].x0-w[1].x1>.85*h && date.x0>w[2].x1 &&
      date.x0-w[2].x1<=14*h && aligned(w[1]) && aligned(w[2]) &&
      /^S형식\s*및\s*제작연월\s+[A-Z0-9]+(?:-[A-Z0-9]+)*$/u.test(w[2].text))
    return '차명 '+w[1].original+' ⑤'+w[2].text.slice(1)+' '+date.text;
  // A single OCR box can contain the badge, an unrelated six-digit
  // suffix and the next caption. Only the spelled badge is a title.
  if (w.length===3 && head==='④차명' && first.confidence>=.9 && w[1].confidence>=.93 && BADGE_BRAND.test(w[1].text) &&
      w[1].x0-first.x1>h && date.x0>w[1].x1) {
    const joined=/^([A-Za-z-]{2,18}(?: [A-Z][A-Za-z]{1,14}){1,2})\(\d{6}\)(⑤형식\s*및\s*제작연월\s+[A-Z]{2}\d{2})$/u.exec(w[1].original);
    if (joined) return '차명 '+joined[1]+' '+joined[2]+' '+date.text;
  }
  const at=w.findIndex(t=>/^[⑤5]\s*형식\s*및\s*제작연월/u.test(t.original));
  if (at<2 || at>3 || !centre(w[at]) || !(w[at].confidence>=.85) || date.x0<=w.at(-2).x1) return;
  const title=w[at-1], tail=joinValue(w.slice(at,-1));
  if (!aligned(title) || title.x0-first.x1<h || w[at].x0-title.x1<h ||
      !/^5\s*형식\s*및\s*제작연월\s+[A-Z0-9]+(?:-[A-Z0-9]+)*$/u.test(tail)) return;
  const label=w.slice(0,at-1).map(t=>t.original).join('').replace(/\s/g,'');
  const printed=title.original;
  let name;
  if (title.confidence>=.95) {
    if ((label==='①차' && /^명[가-힣]{2,8}\([A-Za-z]{4,16}\)$/u.test(printed)) ||
        /^[①④]차$/u.test(label) && /^명[가-힣]{2,8}(?:EV|HEV|PHEV|FCEV)$/u.test(printed)) name=printed.slice(1);
    if (label==='|④차' && /^[가-힣]{2,8}\([A-Za-z]{4,16}\)$/u.test(printed)) name=printed;
    if (/^④[가-힣]명$/u.test(label) && /^아이오닉([56])\(IONIQ\1\)$/u.test(printed) &&
        /\sNE\d/u.test(tail)) name=printed;
  }
  // Keep the complete Korean badge. A duplicated or clipped Roman
  // numeral in the secondary English title cannot provide a trim.
  if (label==='④차명' && title.confidence>=.85 && /^포터Ⅱ\s*\(PORTER(?:I|ⅡI)\)$/u.test(printed) &&
      /\sH[A-Z]{2}\d[A-Z]{2}-[A-Z]\d[A-Z]$/u.test(tail)) name=title.text.split('(')[0].trim();
  if (name) return '차명 '+name+' ⑤'+tail.slice(1)+' '+date.text;
}

// A ⑤ heading may straddle two baselines. Keep the date in the
// independently checked headerDate path, and require a distinct code
// between the caption and the final year. Never join plain text lines.
function splitTitle(row,rows) {
  const w=row.words, first=w[0], next=rows[rows.indexOf(row)+1];
  const h=first.h, compact=t=>t.text.replace(/\s/g,'');
  if (first.original.replace(/\s/g,'')!=='④차' || !(first.confidence>=.85) ||
      w.length<6 || w.length>8 || w[1].x0-first.x1<h || !/^명(?:\s|$)/u.test(w[1].text)) return;
  const nearby = next && next.words.every(t=>!t.sensitive && Math.abs(t.cy-first.cy)<.65*h) &&
    !TAX_CONTACT.test(compact(next)) && !PERSONAL_LABEL.test(next.text);
  // A complete two-line legacy heading with its value on line two.
  if (w.length===7 && compact(row)==='4차명5형식및연식' && w[2].original==='⑤' &&
      nearby && next.words.length===4) {
    const [title,caption,code,year]=next.words;
    if (title.x0<w[1].x1 || title.x1+h>w[2].x0 || !(title.confidence>=.95) ||
        !/^[A-Z]{2,5} [a-zA-Z]\d [a-zA-Z]+\d{2}$/.test(title.text) ||
        caption.text!=='(모델연도)' || caption.x0<w[2].x0 || caption.x1>w.at(-1).x1+h ||
        !(caption.confidence>=.9) || code.x0<=caption.x1 || code.x0-caption.x1>3*h ||
        !(code.confidence>=.95) || !/^(?:\d{2}[A-Z]{2}|[A-Z]{2}\d{2})$/.test(code.text) ||
        !(year.confidence>=.97) || !/^(?:19|20)\d{2}$/.test(year.text) || year.x0-code.x1<h ||
        year.x0-code.x1>10*h || Math.abs(year.cy-code.cy)>.35*h) return;
    // An unreadable maker must not poison a separate printed type.
    return (BADGE_BRAND.test(title.text)?'차명 '+title.text+' ':'')+'형식 '+code.text;
  }
  const year=w.at(-1), code=w.at(-2);
  if (!/^(?:19|20)\d{2}$/.test(year.text) || !(year.confidence>=.97 && code.confidence>=.95) ||
      !/^[A-Z0-9]{2,10}(?:-[A-Z0-9]{1,5}){1,4}$/.test(code.text) ||
      year.x0-code.x1<.5*h || year.x0-code.x1>10*h || Math.abs(year.cy-code.cy)>.35*h) return;
  const mark=w.findIndex(t=>/^⑤/u.test(t.original)), label=w[mark];
  if (mark<2 || mark>3 || !(label.confidence>=.8) || label.x0-w[mark-1].x1<h ||
      label.x0-first.x0<.4*(year.x1-first.x0) || label.x0-first.x0>.65*(year.x1-first.x0)) return;
  const name=joinValue(w.slice(1,mark)).replace(/^명\s+/u,'');
  const left=w.slice(1,mark);
  if (left.some(t=>!(t.confidence>=.85)) ||
      !/^[가-힣]{2,8}(?:EV| [가-힣]{2,8}(?:\([A-Za-z ]{4,24}\))?)$/u.test(name)) return;
  const group=w.slice(mark,-2);
  if (group.length===1 && compact(label)==='5행식및모델연도') {
    if (code.x0<=label.x1 || code.x0-label.x1>3*h) return;
  } else {
    const upper=group[1], lower=group[2] || (nearby && next.words.length===1 && next.words[0]);
    if (!upper || !lower || group.length>3 || label.original!=='⑤' ||
        !/^[가-힣]식및연식$/u.test(compact(upper)) || !/^모델연도\)?$/u.test(compact(lower)) ||
        !(upper.confidence>=.8 && lower.confidence>=.85) || Math.abs(lower.x0-upper.x0)>h ||
        lower.cy<=upper.cy || lower.cy-upper.cy>1.5*h || code.x0<=Math.max(upper.x1,lower.x1) ||
        code.x0-upper.x1>3*h) return;
  }
  return '차명 '+name+' 형식 '+code.text;
}

// A clipped final stroke in 제작연월 is already checked separately
// for dates. Recover only measured names and codes in those rows.
function compactTitle(row, rows) {
  const w=row.words, first=w[0], title=w[1], date=w.at(-1), h=date.h;
  if (w.length<3 || w.length>4 || !(date.confidence>=.97 && title.confidence>=.93) ||
      !/^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])$/u.test(date.text) ||
      w.some(t=>Math.abs(t.cy-date.cy)>.45*h) || title.x0-first.x1<h || date.x0-w.at(-2).x1<h) return;
  const head=first.original.replace(/\s/g,'');
  if (w.length===3 && /^\|?④차[영명]$/u.test(head) && first.confidence>=.65 && BADGE_BRAND.test(title.text)) {
    const parts=/^([A-Za-z-]{2,16} [A-Z]{1,3}\d{2,3} (?:4MATIC|xDrive|AWD|4WD|quattro))[③⑤]형식\s*및\s*제작연월\s+(\d{6})$/u.exec(title.original);
    if (parts) return '차명 '+parts[1]+' ⑤형식 및 제작연월 '+parts[2]+' '+date.text;
  }
  if (w.length!==4 || !(first.confidence>=.75 && w[2].confidence>=.88) || w[2].x0-title.x1<h ||
      w[2].x0-first.x0<.4*(date.x1-first.x0) || w[2].x0-first.x0>.65*(date.x1-first.x0)) return;
  const caption=w[2].original;
  const lower=rows[rows.indexOf(row)+1];
  if (/^\p{P}차명$/u.test(head) && ELECTRIC_BADGE.test(title.text) && title.confidence>=.95 &&
      lower && !lower.words.some(t=>t.sensitive) && !TAX_CONTACT.test(lower.text.replace(/\s/g,'')) &&
      Math.abs(lower.words[0].x0-first.x0)<h && lower.cy-date.cy<3*h &&
      /원동기형식[A-Z0-9]{2,5}\(전축\)/u.test(lower.text.replace(/\s/g,'')) &&
      /^[①⑤]형식\s*및\s*제작연월\s*\d{3}$/u.test(caption))
    return '차명 '+title.text+' ⑤형식 및 제작연월 '+caption.slice(-3)+' '+date.text;
  const format=/^(?:⑤|\p{S})형식\s*및\s*제작연원\s+([A-Z0-9]{3,12}(?:-[A-Z0-9]{1,5})?)$/u.exec(caption);
  if (format && /^(?:④|\|①)차명$/u.test(head) && w[2].confidence>=.9 &&
      /^(?:[가-힣]{2,8} ?\([A-Z]{4,12}\)|[가-힣]{2,5} [A-Z]{1,4}\d [A-Z][a-z]{2,12} [A-Z]{2,4})$/u.test(title.text))
    return '차명 '+title.text+' 형식 '+format[1];
}

// Scope OCR repairs to complete measured header cells. Keep missing
// digits, free-form model names and ordinary code characters untouched.
function positionedHeader(row, rows) {
  const words = row.words;
  if (words.length < 2 || words.length > 12 || words.some(w=>w.sensitive)) return;
  const title = measuredTitle(row,rows) || splitTitle(row,rows) || compactTitle(row,rows);
  if (title) return title;
  const a = words.at(-2), b = words.at(-1), h = Math.min(a.h,b.h);
  if (Math.abs(a.cy-b.cy)>.4*h || b.x0<=a.x1 || b.x0-a.x1>10*h) return;
  if (words.length===2) {
    const usage = positionedUsage(row, rows);
    if (usage) return usage;
    if (!(a.confidence>=.9 && b.confidence>=.95)) return;
    const caption = a.original.replace(/\s/g,'');
    if (/^1원동기(?:의)?형식$/u.test(caption) && /^(?=.*[A-Z])[A-Z0-9]{1,8}$/u.test(b.original))
      return '원동기형식 '+b.original;
    // Only the closing parenthesis may be absent. Both axle labels
    // and codes still have to pass the ordinary dual-motor validator.
    if (/^⑦원동기(?:의)?형식$/u.test(caption) && /^[A-Z0-9]{2,4}\(전축\)[A-Z0-9]{2,4}\(후축$/u.test(b.text.replace(/\s/g,'')))
      return '원동기형식 '+b.text+')';
    return;
  }
  // A single blurred vowel in the size/class cell (승 read as 송).
  // Require the complete split ② caption and a single printed class.
  const left = words.at(-3);
  if (words.length===3 && /^②차$/u.test(left.original.replace(/\s/g,'')) && a.text==='종' &&
      left.x1<a.x0 && Math.abs(left.cy-a.cy)<=.4*h && left.confidence>=.75 && a.confidence>=.75 &&
      b.confidence>=.85 && /^(?:경형|소형|중형|대형)송용$/u.test(b.text)) return '차종 '+b.text.replace('송용','승용');
  if (!/^(?:④|4)\s*차/u.test(words[0].original) || !(b.confidence>=.95)) return;
  const name = words.slice(0,-2).map(w=>w.original).join(' ');
  const suffix = ' '+b.original;
  if (left.x1+.4*h<a.x0 && Math.abs(left.cy-a.cy)<=.4*h && a.confidence>=.9) {
    if (/^S형\s*식\s*및\s*제\s*작\s*[연년]\s*월\s+[A-Z0-9][A-Z0-9-]{0,24}$/u.test(a.original) &&
        /^(?:19|20)\d{2}[-.](?:0[1-9]|1[0-2])$/u.test(b.original) && /차\s*명\s+\S/u.test(name))
      return name+' '+a.original.slice(1)+suffix;
    if (words.length===4 && /^④차$/u.test(words[0].original) && left.confidence>=.95 &&
        /^명[가-힣]{2,12}\([A-Za-z ]{2,24}\)$/u.test(left.original) &&
        /^(?:⑤|5)형식및모델연도[A-Z0-9-]{1,25}$/u.test(a.original.replace(/\s/g,'')) && /^(?:19|20)\d{2}$/u.test(b.text))
      return '차명 '+left.original.slice(1)+' '+a.original+suffix;
  }
  if (!(left.confidence>=.9 && Math.abs(left.cy-a.cy)<=.4*h) || !/^(?:19|20)\d{2}$/u.test(b.text)) return;
  // The left vertical rule sometimes attaches to the caption as 1.
  // Do not delete a distinct prefix: demand substantial box overlap,
  // a separately read complete LX code and the bilingual platform name.
  if (/^(?:5|⑤)형식\s*및\s*모델연도\s+1$/u.test(left.original) && left.x1-a.x0>.4*h &&
      /[팔펠펄팰]리세이드\s*\(PALISADE\)/iu.test(name) && /^LX\d[A-Z0-9-]+$/u.test(a.text) && a.confidence>=.95)
    return name.slice(0,-1).trimEnd()+' '+a.text+suffix;
  // A dash and an artificial gap inside one word are unambiguous.
  // Preserve genuine boundaries between distinct words.
  if (/^5형식및모델연도$/u.test(left.text.replace(/\s/g,'')) && left.x1<=a.x0 && a.confidence>=.85 &&
      /^[A-Z0-9]+(?:\s*[-‐‑‒–—−﹣]\s*[A-Z0-9]+){1,5}$/u.test(a.text))
    return name+' '+a.text.replace(/\s*[-‐‑‒–—−﹣]\s*/gu,'-')+suffix;
}

// Compacting a name such as "Land Rover Defender" can produce exactly
// 17 letters. Only recognise visibly separated words containing a letter
// excluded from VINs, or an explicit maker and complete badge. Still run
// the literal identifier and split-serial checks against the whole name.
function separatedModelWords(value) {
  return (/[IOQ]/i.test(value) && /^[A-Z]{2,12}(?: \d{1,2})?(?:[- ][A-Z]{2,12}){1,4}(?: \d)?$/i.test(value)) ||
    /^Mercedes[- ]Benz (?:AMG )?[A-Z]{1,3} ?\d{2,3}(?: ?[des])?(?: AMG(?: Line)?| CDI| CGI| BlueTEC)?(?: 4 ?MATIC\+?)?$/i.test(value) ||
    /^BMW [xs]Drive ?\d{2}[dei] xLine$/i.test(value);
}

// On a registration form an English name may touch either Korean caption.
// Only split at the printed headings. Keep all badge digits, even a final
// 5 in X5 or CX-5. Never take a name from the next line.
function modelHeadings(line, words=[]) {
  if (!/차\s*명/u.test(line)) return line;
  // A short title may share a word with 명; a horizontal rule can also
  // appear as leading underscores. Require both measured box captions.
  // Keep only printed EV suffixes; never strip internal name characters.
  const at=words.findIndex((w,i)=>i>=2 && i<=4 && /^[⑤5]\s*형\s*식/u.test(w.original));
  if (at>=2) {
    const caption=words[0], title=words[at-1], format=words[at];
    const prefix=words.slice(0,at).map(w=>w.original).join(' ');
    const joined=at===2 && /^[④4]\s*차$/u.test(caption.original) &&
      /^명[가-힣]{2,12}(?:EV|HEV|PHEV|BEV|FCEV)?$/u.test(title.original);
    const ruled=/^[④4]\s*차\s*명\s*_{2,3}\s*[가-힣]{2,12}$/u.test(prefix);
    const height=Math.min(caption.h,title.h,format.h);
    if ((joined||ruled) && title.x0-caption.x1>=.5*height && format.x0-title.x1>=.5*height &&
        Math.abs(title.cy-caption.cy)<.4*height && Math.abs(title.cy-format.cy)<.4*height)
      line=line.replace(/^[④4]\s*차\s*명\s*(?:_{2,3}\s*)?(?=[가-힣])/u,'④차명 ');
  }
  return line
    .replace(/^\s*(?:[④⑷⓸❹4４]|[\[(（［]\s*[4４]\s*[)）\]］])\s*(차\s*명)(?=\s|[A-Za-zＡ-Ｚａ-ｚ])/u,'④$1 ')
    .replace(/^(\s*(?:자\s*동\s*)?차\s*명)(?=[A-Za-zＡ-Ｚａ-ｚ])/u,'$1 ')
    .replace(/(?:[\[(（［]\s*[5５⑤]\s*[)）\]］]|[⑸⓹❺]|[\[［]\s*⑤)(?=\s*형\s*식)/gu,' ⑤')
    .replace(/([a-zA-Z0-9Ａ-Ｚａ-ｚ０-９)])(?<!\s[5S])(?=형\s*식\s*(?:및|과)\s*(?:모\s*델\s*[연년]\s*도|제\s*작\s*[연년]\s*월|연\s*식))/gu,'$1 ');
}

// A separate ASCII 5 is ambiguous. Only drop it across the column gap,
// directly beside the format caption and after a nonempty name.
function detachedFormatMark(words,i) {
  const mark=words[i], left=words[i-1], right=words[i+1];
  if (i<2 || i>20 || !right || !/^[5５]$/u.test(mark.original) || right.sensitive) return false;
  const h=Math.min(left.h,right.h);
  if (mark.x0-left.x1<2*h || right.x0-mark.x1<-.3*h || right.x0-mark.x1>h ||
      Math.abs(mark.cy-right.cy)>.45*h) return false;
  return /^\s*[④4４]?\s*차\s*명\s+\S/u.test(words.slice(0,i).map(w=>w.original).join(' ')) &&
    /^형\s*식(?:\s|및|과|$)/u.test(joinValue(words.slice(i+1,i+4)));
}

// Some older forms print 형식 및 연식 above (모델연도). When Vision
// divides one physical row across blocks, require both caption halves
// in the same column and the name/date on the same baseline.
function stackedTitleWords(row, rows) {
  const w=row.words;
  if (!w.some(t=>t.original==='연식' || t.original==='모델')) return;
  const text = r=>r.words.map(t=>t.original).join('');
  const close = rows.filter(r=>r!==row && Math.abs(r.cy-row.cy)<1.7*row.h &&
    r.words.every(t=>!t.sensitive) && !TAX_CONTACT.test(r.text.replace(/\s/g,'')) && !PERSONAL_LABEL.test(r.text));
  const j=w.findIndex(t=>t.original==='모델');
  if (j>2 && /^차명/.test(text(row)) && /^여도$/.test(w[j+1]?.original) && w[j+2]?.original===')' &&
      w[j].x0-w[j-1].x1>4*row.h && w[j+3]?.x0>w[j+2].x1) {
    const upper=close.filter(r=>/^후식및연식$/.test(text(r)) && r.cy<row.cy &&
      Math.abs(r.words[0].x0-w[j].x0)<2*row.h && Math.abs(r.words.at(-1).x1-w[j+2].x1)<2*row.h &&
      r.words[0].confidence<.8 && r.words.at(-1).confidence>=.9);
    if (upper.length===1) {
      const [left,...rest]=upper[0].words;
      return [...w.slice(0,j),{...left,original:'형식'},...rest,...w.slice(j+3)];
    }
  }
  if (j>1 && w[j-1].original==='(' && w[j+1]?.original==='연도' && w[j+2]?.original===')') {
    const heading=close.filter(r=>/^④?차명$/.test(text(r)) && r.words.at(-1).x1<w[0].x0);
    const format=close.filter(r=>text(r)==='형식및연식' &&
      Math.abs(r.words[0].x0-w[j-1].x0)<2*row.h && Math.abs(r.words.at(-1).x1-w[j+2].x1)<2*row.h);
    if (heading.length===1 && format.length===1 && w[j+3]?.x0>w[j+2].x1 &&
        w.slice(0,j-1).every(t=>t.confidence>=.9))
      return [...heading[0].words,...w.slice(0,j-1),...format[0].words,...w.slice(j+3)];
  }
  // A split (5) crosses the same horizontal rule. Never delete a badge
  // digit from the name to complete an index.
  if (!/^차명.+\([한형]식및연식$/.test(text(row))) return;
  const below=close.filter(r=>/^모델연도\)$/.test(text(r)) && r.cy>row.cy &&
    Math.abs(r.words[0].x0-w.at(-3).x0)<2*row.h);
  const right=close.filter(r=>/^5\)[A-Z0-9-]{3,24}(?:19|20)\d{2}$/.test(text(r)) &&
    Math.abs(r.words[0].x0-w.at(-4).x0)<row.h && r.words[2]?.x0>w.at(-1).x1 &&
    Math.abs(r.words.at(-1).cy-w[1].cy)<.5*row.h);
  if (below.length===1 && right.length===1 && w.at(-4).x0-w.at(-5).x1>2*row.h)
    return [...w.slice(0,-4),{...w.at(-3),original:'형식'},...w.slice(-2),...right[0].words.slice(2)];
}

// Vision may place each syllable of the two-line ⑤ caption in a
// different word or row. Only repair labels between measured cells.
// Keep the literal model, code and date for the usual privacy, range
// and conflict checks below. Never borrow digits from another row.
function visionTitleLine(row, rows, line) {
  const stacked = stackedTitleWords(row,rows);
  const words = stacked || row.words;
  if (words.length<6 || words.length>36 || words.some(w=>w.sensitive)) return line;
  let end = words.length-1;
  const rule = words[end], before = words[end-1];
  if (/^[1|]$/.test(rule.original) && rule.h>1.5*before.h && rule.x0-before.x1>(rule.original==='1'?2:1)*before.h &&
      rule.confidence<.9 && before.confidence>=.95) end--;
  const date = words[end], h = date.h;
  if (!/^(?:19|20)\d{2}(?:-(?:0[1-9]|1[0-2]))?$/.test(date.original) || date.confidence<.90 ||
      date.x0-words[end-1].x1<h*.5) return line;
  const month = date.original.length===7;
  const at = words.findIndex(w=>/^(?:형식|후식|모델)$/.test(w.original));
  let caption = words[at], start, label, headEnd=at;
  const join = (a,b) => words.slice(a,b).map(w=>w.original).join('');
  // The upper half is allowed to supply a caption only when the entire
  // line is a heading and it sits between this name and its code.
  const upper = rows.filter(r=>r!==row && r.words.every(w=>!w.sensitive && w.confidence>=.85) &&
    /^형식및(?:연식)?$/.test(r.words.map(w=>w.original).join('')) &&
    r.words[0].cy<date.cy && date.cy-r.words[0].cy<1.6*h);
  if (at>=1 && join(at,at+2)==='형식및' && words[at+2]?.original==='제작' &&
      /^(?:연|연원|연월)$/.test(words[at+3]?.original) && month) {
    label='제작연월'; start=at+4;
  } else if (stacked && at>=1 && join(at,at+3)==='형식및연식' && !month) {
    label='모델연도'; start=at+3;
  } else if (at>=1 && /^(?:형식및모델연도|형식및모텔연도)$/.test(join(at,at+4)) && !month) {
    label='모델연도'; start=at+4;
  } else if (!month && upper.length===1 && /^④?차명/.test(join(0,3))) {
    const up=upper[0].words, left=up[0].x0, right=up.at(-1).x1;
    caption=up[0];
    if (at>1 && join(at,at+2)==='모델연도' && up.at(-1).original==='및' &&
        Math.abs(left-words[at].x0)<h && Math.abs(right-words[at+1].x1)<h) {
      headEnd=at; start=at+2;
    } else if (at===-1 && up.at(-1).original==='연식') {
      start=headEnd=words.findIndex(w=>w.x0>right);
      if (headEnd<2 || words[headEnd-1].x1>=left) return line;
    } else return line;
    label='모델연도';
  } else if (at>3 && !month && join(at-1,at+3)==='S후식및연식' &&
      words[at-1].x0-words[at-2].x1>4*h && words[at-1].confidence<.9 && caption.confidence<.8 &&
      rows.some(r=>r!==row && /^\(?모델연도\)$/.test(r.words.map(w=>w.original).join('')) &&
        r.words.every(w=>!w.sensitive) && Math.abs(r.words[0].x0-caption.x0)<3*h &&
        r.words[0].cy>date.cy && r.words[0].cy-date.cy<1.7*h)) {
    label='모델연도'; headEnd=at-1; start=at+3;
  } else return line;
  if (start>=end || words[start].x0<=caption.x1 || headEnd<1) return line;
  if (words[headEnd-1].original==='⑤') headEnd--;
  else if (headEnd>=4 && join(headEnd-3,headEnd)==='(5)' &&
           words[headEnd-3].x0-words[headEnd-4].x1>2*h) headEnd-=3;
  if (!headEnd || caption.x0-words[headEnd-1].x1<1.5*h) return line;
  let name=words.slice(0,headEnd).map(w=>w.original).join(' ');
  if (/^명\s/.test(name) && words[headEnd].original==='⑤' && words[1].confidence>=.9) name='차 '+name;
  name=name.replace(/^④ 차 (?=(?:GV?|K)\d{1,2}$)/,'차명 ')
    .replace(/^4 차 영 (?=[가-힣]{2,})/,'차명 ')
    .replace(/^(?:④ )?차 명(?=짚 (?:랭글러|레니게이드))/u,'차명 ');
  if (/^EV[1-9]$/.test(name) && words[headEnd].original==='⑤') name='차명 '+name;
  if (/^① 4 찬 명 [가-힣 ]+ \d \( [A-Z]+\d \)$/.test(name) && words[0].x1>words[1].x1 &&
      words[headEnd].original==='⑤') name=name.replace(/^① 4 찬 명 /,'차명 ');
  // A broken 명 may look like a number, but a numeric badge also
  // belongs here. Only replace a fragment inside the measured heading
  // column with a separately printed complete badge across a wide gap.
  if (/^④ 차 \d{2} [A-Z]{1,3}\d$/.test(name) && words[2].confidence<.5 &&
      words[3].confidence>=.95 && words[3].x0-words[2].x1>h && words[headEnd].original==='⑤' &&
      words[2].x1-words[2].x0<=words[2].h && words[2].x0-words[1].x1>3*h)
    return line.replace(/^④ 차 \d{2} /,'④ 차명 ');
  if (!/^(?:[④4+] )?차\s*명\s+\S/.test(name)) return line;
  const code=words.slice(start,end);
  // Weak duplicate year prefix before an independently boxed full year.
  if (!month && code.length>1 && code.at(-1).original===date.original.slice(0,2) &&
      code.at(-1).confidence<.25 && code.at(-1).x0-code.at(-2).x1>2*h &&
      date.x0-code.at(-1).x1<h && code.at(-2).original.length===1 && code.at(-3)?.original==='-') code.pop();
  if (!code.every((w,i)=>w.confidence>=.8 && Math.abs(w.cy-date.cy)<.8*Math.max(h,w.h) &&
      (!i || (Math.abs(w.x0-code[i-1].x1)<.45*Math.min(w.h,code[i-1].h) &&
      (w.original==='-' || code[i-1].original==='-'))))) {
    // Preserve already legible code cells verbatim when only the name
    // heading is damaged. Do not promote a weak code into a new value.
    if (/^4 차 영 [가-힣]{2,} .+ \( 5 \) 형식 및 모델 연도 /.test(line) && words[2].confidence<.7)
      return line.replace(/^4 차 영 /,'차명 ').replace(' ( 5 ) 형식',' ⑤형식');
    return line;
  }
  const format = code.map(w=>w.original).join('');
  if (!/^[A-Z0-9]{2,12}(?:-[A-Z0-9]{1,6}){0,5}$/.test(format)) return line;
  return name+' ⑤형식 및 '+label+' '+format+' '+date.original;
}

function taxLine(row, rows) {
  const header = positionedHeader(row, rows);
  if (header) return header;
  const isolated = isolatedTaxCell(row, rows);
  if (isolated) return isolated;
  let line = '';
  for (const [i,w] of row.words.entries()) {
    if (detachedFormatMark(row.words,i)) continue;
    const prev = row.words[i-1];
    // Vision tokenizes a printed hyphen as a word. Suppress the artificial
    // gaps only for adjoining code tokens, retaining actual word spacing.
    const adjacent = prev && Math.abs(w.x0-prev.x1) <= 0.24*Math.min(prev.h,w.h);
    const joined = adjacent && ((w.original === '-' && /[a-z0-9]$/iu.test(prev.original)) ||
      (prev.original === '-' && /^[a-z0-9]/iu.test(w.original)));
    if (prev && !joined) line += ' ';
    const separate = w.yearGap && /형식(?:및|과|[·ㆍ/&])?(?:모델[연년]도|연식)$/u.test(line.replace(/\s/g,''));
    line += separate ? w.original.slice(0,-4)+' '+w.original.slice(-4) : w.original;
  }
  return visionTitleLine(row,rows,line);
}

// BMW B/N engine designations include fuel (B/D) and nominal displacement
// in tenths of a litre. Use them to check a measured value, never to supply
// a missing number. Require the same fuel and engine in the positioned cells.
function corroborateBmwCells(rows, data, extra, put) {
  const engine = /^[BN]\d{2}([BD])(15|16|20|25|30)[A-Z]?$/.exec(data.engineType || '');
  if (!engine || data.engineType!==extra.engineType || data.fuelType!==extra.fuelType ||
      !(extra.meta.confidence.engineType>=.95 && extra.meta.confidence.fuelType>=.95) ||
      !/^(?:소형|중형|대형) 승용$/u.test(data.vehicleType || '') ||
      (data.manufacturer && !/^(?:BMW|비엠더블유)$/iu.test(data.manufacturer)) ||
      !/^(?:[A-Z]{2}\d{2}|\d{2}[A-Z]{2}|\d[A-Z]\d{2})$/.test(data.registrationFormat || '')) return;
  const diesel = engine[1]==='D', nominal = Number(engine[2])*100;
  if (diesel ? data.fuelType!=='경유' : !/^휘발유(?:\(무연\))?$/u.test(data.fuelType)) return;
  const aligned = (a,b) => !a.sensitive && !b.sensitive && a.x1<b.x0 && b.x0-a.x1<5*b.h &&
    Math.abs(a.cy-b.cy)<=.3*Math.min(a.h,b.h);
  const model = data.model || '';
  if (!model.endsWith(diesel?'d':'i') || !rows.some(({words:[label,value]}) =>
    value?.original===model && /^④?\s*차\s*명$/u.test(label.original) &&
    label.confidence>=.9 && value.confidence>=.95 && aligned(label,value))) return;
  // Only a lowercase l in an X1 drive badge listed in the vehicle catalogue.
  // Never substitute characters in codes, identifiers or arbitrary names.
  if (/^BMW Xl (?:[xs]Drive(?:18d|20[di])|xDrive(?:23d|25[di]|28i))$/.test(model) &&
      extra.meta.confidence.displacementCc>=.85 && data.displacementCc===extra.displacementCc &&
      Math.abs(data.displacementCc-nominal)<=50) {
    data.model=model.replace(' Xl ',' X1 ');
  }
  // A clipped final c is admissible only on the separate engine-only row
  // directly above a well aligned power row. The shared Ah cell is excluded.
  if (data.displacementCc!=null || extra.displacementCc!=null || !/^BMW [1-8]\d{2}[di]$/.test(model) ||
      rows.filter(row=>/배\s*기\s*량/u.test(row.text)).length!==1) return;
  const i=rows.findIndex(row=>row.words.length===2 && row.words[0].original==='배기량');
  if (i<0 || rows[i+1]?.words.length!==2) return;
  const [label,value]=rows[i].words, [power,rating]=rows[i+1].words;
  const cc=/^([1-3]\d{3}) c$/.exec(value.original);
  if (!cc || Math.abs(Number(cc[1])-nominal)>50 || !aligned(label,value) || !aligned(power,rating) ||
      !(label.confidence>=.85 && value.confidence>=.93 && power.confidence>=.9 && rating.confidence>=.9) ||
      power.original!=='정격출력' || !/^\d{2,3}\/\d{4}$/.test(rating.original) ||
      Math.abs(power.x0-label.x0)>.5*label.h || Math.abs(rating.x0-value.x0)>.5*value.h ||
      rating.cy-value.cy<value.h || rating.cy-value.cy>3*value.h) return;
  put('displacementCc',Number(cc[1]));
}

// Match a complete specification cell, never a partial number in free
// text. Only printed dash variants may separate the five code groups.
function fixedCell(key, value, fallback) {
  const compact = norm(value).replace(/\s/g,'');
  if (key === '제원관리번호') {
    // 국토교통부고시 제2025-755호 별표 1·4. Only add the printed
    // 0 + digit + letter importer prefix with import flag 2, car class
    // and size each 1–4. Never infer a letter from a similar digit.
    const code = compact.replace(/[‐‑‒–—−﹣]/gu,'-');
    if (/^(?:[A-Z]?\d{2,3}-\d-\d{5}-\d{4}-\d{4}|0\d[A-HJ-NPR-Z]-2-\d{5}-\d{4}-[1-4][1-4]\d{2})$/u.test(code))
      return {key:'specManagementNumber', value:code};
  }
  if (key === '승차정원' && /^\d{1,2}명?$/u.test(compact)) {
    // Require the unit when bypassing a broken positioned row or
    // joining two digit words. A detached form number is ambiguous.
    if ((fallback || /\d\s+\d/u.test(value)) && !compact.endsWith('명')) return;
    const seats = int(compact.replace('명',''),1,60);
    if (seats !== null) return {key:'seatingCapacity', value:seats};
  }
}

// Some OCR engines fuse the two captions or move the circled marker
// onto the second line. Only use a single intact, separately measured
// code beside both captions. Do not repair any character in the code.
function compactApproval(rows, i) {
  const top = rows[i], label = top.words[0], heading = label.text.replace(/\s/g,'');
  if (!(label.confidence>=.85) || !/^[012]{0,2}[제재]원관리번호/u.test(heading)) return;
  const merged = /^(?:11|12)?제원관리번호형식승인번호$/u.test(heading);
  const next = rows[i+1];
  if (!merged && !next) return;
  const group = merged ? [top] : [top,next];
  const used = group.flatMap(r=>r.words);
  if (used.length>4 || used.some(w=>w.sensitive) ||
      group.some(r=>TAX_CONTACT.test(r.text.replace(/\s/g,'')))) return;
  const number = used.reduce((a,b)=>a.x0>b.x0?a:b);
  if (number===label || number.circled || !(number.confidence>=.95)) return;
  const h = Math.max(label.h,number.h);
  if (h>1.5*Math.min(label.h,number.h) || number.text.replace(/\s/g,'').length!==21) return;
  const left = used.filter(w=>w!==number);
  const gap = number.x0-Math.max(...left.map(w=>w.x1));
  if (gap<=0 || gap>8*h || Math.abs(number.cy-label.cy)>1.4*h) return;
  if (merged) {
    if (used.length!==2 || Math.abs(number.cy-label.cy)>.5*h) return;
  } else {
    const caption = next.words.filter(w=>w!==number);
    if (left.length!==1+caption.length || !caption.length || caption.some(w=>!(w.confidence>=.7))) return;
    const lower = joinValue(caption).replace(/\s/g,'');
    if (Math.abs(label.x0-caption[0].x0)>2*h || Math.abs(label.x1-caption.at(-1).x1)>h ||
        Math.abs(number.cy-caption.at(-1).cy)>1.4*h || caption.at(-1).cy-label.cy>1.6*h) return;
    const full = /^(?:0[12]?제|재)원관리번호$/u.test(heading) && lower==='(형식승인번호)';
    const moved = heading==='제원관리번호' && /^(?:11|12)\(형식승인번호\)$/u.test(lower);
    const blurred = heading==='제원관리번호' && /^[12]제원승인번호\)$/u.test(lower) && number.confidence>=.98;
    if (!full && !moved && !blurred) return;
  }
  const key = '제원관리번호', value = number.text, fixed = fixedCell(key,value,false);
  if (fixed) return {key,value,used,fixed};
}

// Vision may return a circled marker as a separate, wrong digit or
// merge the approval caption into the title and drop its final bracket.
// Require both full captions beside one intact, high-confidence token.
function numberedApproval(rows,i) {
  const top=rows[i],marker=top.words[0];
  if (!marker.circled || !/^\d{1,2}$/u.test(marker.text)) return;
  for (const count of [1,2]) {
    const group=rows.slice(i,i+count);
    if (group.length!==count) continue;
    const used=group.flatMap(r=>r.words), number=used.at(-1);
    const caption=used.slice(1,-1);
    if (caption.length<3 || caption.length>12 || used.some(w=>w.sensitive) ||
        caption.some(w=>w.circled || !(w.confidence>=.85)) ||
        number.circled || !number.intactCode || number.text.length!==21 || !(number.confidence>=.97)) continue;
    const join=words=>words.map(w=>w.text).join('').replace(/\s/g,'');
    if (count===1) {
      if (!/^[12]$/u.test(marker.text) || join(caption)!=='제원관리번호(형식승인번호') continue;
    } else {
      if (marker.confidence==null || marker.confidence>=.7) continue;
      const upper=top.words.slice(1),lower=group[1].words.slice(0,-1);
      if (join(upper)!=='제원관리번호' || join(lower)!=='(형식승인번호)' ||
          Math.abs(upper[0].x0-lower[0].x0)>number.h ||
          Math.abs(upper.at(-1).x1-lower.at(-1).x1)>number.h) continue;
    }
    const gap=number.x0-Math.max(...caption.map(w=>w.x1));
    if (gap<number.h || gap>8*number.h || marker.x1>caption[0].x0 ||
        caption.some(w=>Math.abs(w.cy-number.cy)>1.1*number.h)) continue;
    const key='제원관리번호',value=number.text,fixed=fixedCell(key,value,false);
    if (fixed) return {key,value,used,fixed};
  }
}

// On narrow forms the title itself wraps: 제원관리 above 번호. A single
// measured token must sit between their baselines in a separate column.
// Never join a bare code to an unpositioned title or complete a partial code.
function splitApproval(rows,i) {
  const top=rows[i], first=top.words[0];
  if (!/^(?:1[012]\s*)?제\s*원\s*관\s*리(?:\s|$)/u.test(top.text) ||
      (first.circled && !/^1[012]$/u.test(first.text))) return;
  for (const size of [2,3]) {
    const group=rows.slice(i,i+size);
    if (group.length!==size) break;
    const used=group.flatMap(r=>r.words);
    if (used.length>8 || used.some(w=>w.sensitive) || group.some(r=>TAX_CONTACT.test(r.text.replace(/\s/g,'')))) continue;
    const number=used.reduce((a,b)=>a.x0>b.x0?a:b);
    if (!(number.confidence>=.97) || !(number.intactCode || number.weakerInitial)) continue;
    const upper=top.words.filter(w=>w!==number && (!first.circled || w!==first));
    const lower=group.at(-1).words.filter(w=>w!==number);
    const title=upper.concat(lower);
    if (joinValue(upper).replace(/\s/g,'')!=='제원관리' || joinValue(lower).replace(/\s/g,'')!=='번호' ||
        size===3 && (group[1].words.length!==1 || group[1].words[0]!==number) ||
        title.some(w=>w.circled || !(w.confidence>=.65))) continue;
    const h=upper[0].h, x=upper[0].x0, end=upper.at(-1).x1, y=upper[0].cy;
    const bottom=lower[0].cy, gap=number.x0-Math.max(end,lower.at(-1).x1);
    if (number.x1-number.x0<7*h || number.x1-number.x0>23*h ||
        bottom-y<.75*h || bottom-y>1.6*h || Math.abs(number.cy-(y+bottom)/2)>.35*h ||
        number.h<h*.7 || number.h>h*1.7 || gap<h*.5 || gap>h*8 ||
        end-x<2*h || end-x>6*h || lower[0].x0<x-.5*h || lower.at(-1).x1>end+.5*h ||
        first.circled && (first.x1>x || x-first.x1>h || Math.abs(first.cy-y)>.4*h) ||
        [upper,lower].some(line=>line.some((w,j)=>w.h<h*.7 || w.h>h*1.4 ||
          Math.abs(w.cy-line[0].cy)>.35*h || j && (w.x0<line[j-1].x1-.15*h || w.x0-line[j-1].x1>.6*h)))) continue;
    // If the first letter or a title word is weak, require the complete
    // dimension directly below, aligned to both columns of the same table.
    if (!number.intactCode || title.some(w=>w.confidence<.85)) {
      const next=rows[i+size], length=next?.words.find(w=>w.text==='길이');
      if (!length || next.words.some(w=>w.sensitive) || TAX_CONTACT.test(next.text.replace(/\s/g,'')) ||
          !(length.confidence>=.85) || Math.abs(length.x0-x)>h || length.cy-bottom<h || length.cy-bottom>4*h) continue;
      const start=next.words.indexOf(length)+1, amount=next.words[start], unit=next.words[start+1];
      if (!amount || !(amount.confidence>=.85) || Math.abs(amount.x0-number.x0)>h) continue;
      if (!/^[1-9]\d{3}mm$/u.test(amount.text) &&
          !(/^[1-9]\d{3}$/u.test(amount.text) && unit?.text==='mm' && unit.confidence>=.8 &&
            unit.x0>=amount.x1 && unit.x0-amount.x1<h)) continue;
    }
    const key='제원관리번호',value=number.text,fixed=fixedCell(key,value,false);
    if (fixed) return {key,value,used,fixed};
  }
}

// A two-line approval caption shares one cell with a single number
// printed to its right. Positioned OCR may place that number on
// either line or centre it between them. Never join plain text lines.
function stackedApproval(rows, i) {
  const upper = rows[i];
  if (!/^(?:\d{1,2}\.?)?\s*제\s*원\s*관\s*리/u.test(upper.text)) return;
  for (const size of [2,3]) {
    const group = rows.slice(i,i+size);
    if (group.length!==size) break;
    const lower = group.at(-1), h = Math.max(upper.h,lower.h);
    if (lower.cy-upper.cy>1.7*h) continue;
    const used = group.flatMap(row=>row.words);
    if (used.length>42 || used.some(w=>w.sensitive) || group.some(row=>TAX_CONTACT.test(row.text.replace(/\s/g,'')))) continue;
    if (Math.abs(upper.words[0].x0-lower.words[0].x0)>2*h) continue;
    const ending = lower.words.findIndex(w=>w.text.endsWith(')'));
    if (ending<0) continue;
    const caption = lower.words.slice(0,ending+1);
    if (!/^\(형식승인번?호\)$/u.test(joinValue(caption).replace(/\s/g,''))) continue;
    const label = upper.words.filter(w=>w.x0<caption.at(-1).x1);
    if (!/^(?:(?:11|12|1|2)\.?)?제원관리번호$/u.test(joinValue(label).replace(/\s/g,''))) continue;
    const heading = new Set([...label,...caption]);
    const values = used.filter(w=>!heading.has(w));
    const right = Math.max(label.at(-1).x1,caption.at(-1).x1);
    if (!values.length || values[0].x0-right>12*h ||
        values.some(w=>w.circled || w.x0<=right || Math.abs(w.cy-values[0].cy)>.55*h)) continue;
    const value = joinValue(values), key = '제원관리번호', fixed = fixedCell(key,value,false);
    if (fixed) return {key,value,used,fixed};
  }
}

// A second printed value (payload) can move with the count into
// another OCR row. Anchor the number to both edges of the seat cell.
function offsetSeatCell(rows, i) {
  const row = rows[i], text = row.text.replace(/\s/g,'');
  if (!/^(?:16|19)?승차정원명(?:17|20|[1270])?최대적재량/u.test(text)) return;
  const unitIndex = row.words.findIndex(w=>w.text.startsWith('명'));
  if (unitIndex < 1) return;
  const left = row.words[unitIndex-1], unit = row.words[unitIndex];
  const near = rows.slice(Math.max(0,i-1),i+2);
  const candidates = [];
  for (const other of near) {
    if (other===row) continue;
    for (const w of other.words) {
      if (w.x0<=left.x1 || w.x1>unit.x0+.2*w.h || unit.x0-w.x1>4*w.h) continue;
      if ([left,unit].every(edge=>Math.abs(w.cy-edge.cy)<=.9*Math.min(w.h,edge.h))) {
        if (other.words.some(item=>item.sensitive) || TAX_CONTACT.test(other.text.replace(/\s/g,''))) return;
        candidates.push(w);
      }
    }
  }
  const [n] = candidates;
  if (candidates.length!==1 || n.circled || !/^\d{1,2}$/u.test(n.text)) return;
  const key = '승차정원', value = n.text+'명', fixed = fixedCell(key,value,false);
  if (fixed) return {key,value,fixed,used:[...row.words,n]};
}

// Vision sometimes reads the circled payload index as a faint independent
// digit after 명, or puts the seat count alone on a different baseline.
// Locate both printed captions. Only the space BEFORE 명 can supply a count.
function measuredSeatCell(rows, i) {
  const row = rows[i], w = row.words;
  const [box,head,left] = w;
  if (!/^[①-⑳]$/u.test(box.original) || head?.text!=='승차' || left?.text!=='정원') return;
  const j = w.findIndex(word=>word.text==='명');
  if (j!==3 && j!==4) return;
  const unit = w[j], right = w[j+1]?.text==='최대' ? j+1 : j+2;
  const first = w[right], last = w[right+1], h = unit.h;
  if (first?.text!=='최대' || last?.text!=='적재량' ||
      !(unit.confidence>=.7) || [head,left,first,last].some(word=>
        !(word.confidence>=.85) || Math.abs(word.cy-unit.cy)>.35*h) ||
      unit.x0-left.x1<5*h || unit.x0-left.x1>12*h ||
      first.x0-unit.x1<1.4*h || first.x0-unit.x1>3.2*h) return;
  const index = right===j+2 ? w[j+1] : null;
  if (index && (index.x0<=unit.x1 || index.x1>=first.x0 ||
      Math.abs(index.cy-unit.cy)>.3*h || index.x1-index.x0>1.3*h ||
      !(/^[①-⑳]$/u.test(index.original) || /^[34]$/.test(index.text) && index.confidence>0 && index.confidence<.6))) return;
  if (j===4 && (!index || index.circled)) return; // intact indices already parse normally
  const candidates = [];
  for (const other of rows) {
    if (Math.abs(other.cy-unit.cy)>h) continue;
    for (const word of other.words) {
      if (word.x1<=left.x1 || word.x0>=unit.x0 || Math.abs(word.cy-unit.cy)>.65*h) continue;
      if (other.words.some(t=>t.sensitive) || TAX_CONTACT.test(other.text.replace(/\s/g,''))) return;
      candidates.push(word);
    }
  }
  const [n] = candidates;
  if (candidates.length!==1 || !/^[1-9]\d?$/.test(n.original) ||
      !(n.confidence>=(j===4 ? .95 : .9)) || n.x0-left.x1<3*h || n.x1>=unit.x0 ||
      unit.x0-n.x1>2.5*h || Math.abs(n.cy-unit.cy)>.9*Math.min(n.h,h)) return;
  const key='승차정원', value=n.text+'명', fixed=fixedCell(key,value,false);
  if (fixed) return {key,value,fixed,used:[head,left,n,unit,first,last]};
}

function labelledCells(rows, text) {
  const cells = [];
  const lines = [], blocked = new Set();
  for (const [i,row] of rows.entries()) {
    const approval = stackedApproval(rows,i) || compactApproval(rows,i) || numberedApproval(rows,i) || splitApproval(rows,i);
    if (approval) cells.push(approval);
    const compact = row.text.replace(/\s/g,'');
    if (row.words.some(w => w.sensitive) || TAX_CONTACT.test(compact)) {
      // A line break in fullTextAnnotation must not turn a fragment of
      // a rejected owner/contact row into apparent registration data.
      for (const label of compact.match(/승차정원|제원관리번호|제작[연년]월/gu) || []) blocked.add(label);
    } else {
      const offset = offsetSeatCell(rows,i) || measuredSeatCell(rows,i);
      if (offset) cells.push(offset);
      lines.push({line:taxLine(row,rows), used:row.words});
    }
  }
  // A partially missing word grid can coexist with complete text lines.
  // A second look must not add a model name, code or other free text.
  for (const line of String(text || '').split(/\r?\n/)) {
    if (line.length > 1200 || (rows.length && !/(?:승차정원|제원관리번호|제작[연년]월)/u.test(line.replace(/\s/g,'')))) continue;
    lines.push({line, fallback:rows.length>0});
  }
  for (const {line,used,fallback} of lines) {
    if (line.length > 1200 || PERSONAL_LABEL.test(line) || TAX_CONTACT.test(line.replace(/\s/g, ''))) continue;
    const source = printedHeadings(modelHeadings(line.normalize('NFC'),used)).replace(/[①-⑳⓪-⓿㉑-㉟㊱-㊿]|[（(]\d{1,2}[）)](?=\s*[가-힣])/gu, ' ')
      .replace(/국\s*산\s*[·ㆍ/]\s*외\s*산/gu, '국산외산')
      // OCR may flatten ⑤ into the first character of the combined
      // heading. A separate 5 (as in 아이오닉 5) remains part of the name.
      .replace(/(^|\s)5(?=형\s*식\s*(?:및|과)\s*(?:모\s*델\s*[연년]\s*도|제\s*작\s*[연년]\s*월|연\s*식))/gu,'$1')
      // Loss of the final consonant in 식 is only unambiguous in a
      // complete combined heading followed by a code and a printed date.
      .replace(/(^|\s)형\s*스(?=\s*및\s*(?:제작연월|모델연도)\s+[A-Z0-9-]{1,24}\s+(?:19|20)\d{2}(?:-\d{2})?(?:\s|$))/gu,'$1형식')
      // Split a code stuck to the combined caption only when the printed
      // date is still separate. Never guess a boundary in a numeric code.
      .replace(/(^|\s)(형\s*식\s*및\s*(?:모\s*델\s*[연년]\s*도|제\s*작\s*[연년]\s*월))(?=(?:[A-Z0-9][A-Z0-9-]{0,24}|\d{3}\s+\d{3})\s+(?:19|20)\d{2}(?:-(?:0[1-9]|1[0-2]))?(?:\s|$))/gu,'$1$2 ')
      .replace(/형\s*식\s*(?:및|과|[·ㆍ/&])\s*(?=제\s*작|모\s*델|연\s*식)/gu, '형식 ')
      .replace(APPROVAL_CAPTION, '제원관리번호 ')
      .replace(/(승\s*차\s*정\s*원)\s*[(（]\s*명\s*[)）]/gu, '$1 ')
      .replace(/(\d\s*명)\s*(?:1\s*7|2\s*0)\s*(?=최\s*대\s*적\s*재\s*량)/gu, '$1 ')
      // A whole cell can arrive as a single token, with a stray vertical
      // rule on the left. Keep full-value and left-boundary checks.
      .replace(/(^|[\s:：|])\[?용\s*도(?=\s*(?:자가용|비?영업용|비?사업용|관용)(?:$|[\s:：|]))/gu, '$1용도 ')
      .replace(/(^|[\s:：|])\[?차\s*종(?=(?:경형|소형|중형|대형)?(?:승용|승합|화물|특수|이륜))/gu, '$1차종 ')
      .replace(/[(（]\s*연\s*비\s*[:：]/gu, '(연비:')
      .replace(JOINED_CELL, '$1 $2 ');
    const labels = [...source.matchAll(TAX_LABEL)];
    for (let i = 0; i < labels.length; i++) {
      const match = labels[i], key = match[1].replace(/\s/g, '');
      let value = source.slice(match.index + match[0].length, labels[i+1]?.index).replace(/^[\s:：|]+|[\s|]+$/g, '');
      // The labels "형식 및 모델연도" and "형식 및 제작연월" share
      // one printed value. The trailing date belongs to that label alone.
      const combined = i && /^(?:제작[연년일]|모델|연식)/u.test(key) && labels[i-1][1].replace(/\s/g, '') === '형식'
        && !source.slice(labels[i-1].index + labels[i-1][0].length, match.index).trim();
      // On wide scans the inspection period from the next table can share
      // the row. Separate a complete pair of dates only in specification cells.
      if (/제원관리번호|총중량|배기량|적재량|승차정원/u.test(key)) {
        value = value.replace(/\s+(?:(?:19|20)\d{2}\s*[-.]\s*\d{2}\s*[-.]\s*\d{2}\s*){2}.*$/u, '');
      }
      // A plain 17/20 immediately before the payload heading can be
      // the printed box number, not a passenger count.
      if (key === '승차정원' && /^(?:17|20)$/u.test(value) &&
          labels[i+1]?.[1].replace(/\s/g,'') === '최대적재량') continue;
      const fixed = fixedCell(key,value,fallback);
      if (fallback && (blocked.has(key.slice(0,4)) || blocked.has(key) || (!fixed && !/^제작[연년]월/u.test(key)))) continue;
      cells.push({key,value,combined,used,fallback,fixed});
    }
  }
  return cells;
}

// A shared cc / Ah cell without a readable fuel is ambiguous. On a
// split caption require the complete table sequence, a separate printed
// cylinder count and PS/rpm measurement, all in the same value column.
function confirmedCylinderVolume(rows,extra) {
  const volume=extra.displacementCc;
  if (!(volume>=1000 && volume<=9999 && extra.meta.confidence.displacementCc>=.85 &&
        extra.ratedPowerUnit==='PS' && extra.meta.confidence.ratedPower>=.85 &&
        extra.ratedPowerRpm && !extra.fuelType &&
        !/^(?:km\/kWh|km\/kg)$/iu.test(extra.fuelEfficiencyUnit || ''))) return;
  const compact=r=>r.text.replace(/\s/g,'');
  const labels=rows.filter(r=>/배기량/u.test(compact(r)));
  if (labels.length!==1) return;
  const start=rows.indexOf(labels[0]), block=rows.slice(start,start+6);
  if (block.length!==6 || block.some((r,i)=>r.words.length>4 || r.words.some(w=>w.sensitive) ||
        i>0 && r.cy-block[i-1].cy>4*Math.max(r.h,block[i-1].h))) return;
  const [cc,capacity,power,count,voltage,cell]=block.map(compact);
  const found=/^(?:18|[18])?배기량또는([1-9]\d{3})cc[,.]\(Ah\)[,.]\[Ah\]?$/iu.exec(cc);
  if (!found || +found[1]!==volume || capacity!=='구동축전지용량' ||
      !/^(?:19|[19])?정격출력\d{2,4}\/\d{3,5}PS\/rpm[,.]\(kW\/rpm\)[,.]\[kW\/rp[mr]\]?$/iu.test(power) ||
      !/^(?:20|[20])?기통수$/u.test(count) ||
      !/^\(구동축전지정격전압\)(?:[2-9]|1[0-6])기통[,.]?\(V\)[,.]\[k[WV]\]?$/iu.test(voltage) ||
      cell!=='[연료전지최고출력]') return;
  if (!block[0].words.some(w=>w.confidence>=.85 && w.text.match(/\d+/g)?.includes(found[1]))) return;
  const edges=[block[0],block[2],block[4]].map(r=>r.words.at(-1));
  if (edges.some(w=>!(w.confidence>=.80) || Math.abs(w.x1-edges[0].x1)>w.h)) return;
  return volume;
}

// The two values printed slightly above or below the height and weight
// labels may form their own OCR row. Do not copy an unpositioned extra
// value: both measurements must occupy the corresponding empty cells.
function offsetGrossMass(rows, data, extra, put) {
  if (!data.specManagementNumber || !extra.grossWeightKg ||
      rows.filter(r=>r.text.replace(/\s/g,'').includes('총중량')).length!==1) return;
  for (const [i,row] of rows.entries()) {
    const labels=row.words.filter(w=>!w.circled);
    const heading=labels.map(w=>w.text).join('').replace(/\s/g,'');
    if (!/^(?:1[45])?높이(?:mm)?(?:1[56]?|[56]|®)?총중량kg$/iu.test(heading) ||
        row.words.some(w=>w.sensitive)) continue;
    const gross=labels.find(w=>w.text==='총중량'),unit=labels.at(-1);
    const height=labels.find(w=>w.text==='높이'||w.text==='이');
    if (!gross || !height || !/^kg$/iu.test(unit.text) || !(unit.confidence>=.85) ||
        !(gross.confidence>=.8)) continue;
    const nearby=[rows[i-1],rows[i+1]].filter(r=>r && Math.abs(r.cy-row.cy)<=.95*gross.h);
    if (nearby.length!==1) continue;
    const [left,right,...rest]=nearby[0].words;
    if (!right || rest.length || !/^\d{3,4}$/u.test(left.text) || !/^[1-9]\d{2,4}$/u.test(right.text) ||
        !(right.confidence>=.90) || [left,right].some(w=>w.sensitive || w.circled || !(w.confidence>=.85) ||
          Math.abs(w.cy-gross.cy)>.95*gross.h)) continue;
    if (left.x0<=height.x1 || left.x1>=gross.x0 || right.x0<=gross.x1 || right.x1>=unit.x0 ||
        gross.x0-left.x1>6*gross.h || unit.x0-right.x1>5*gross.h ||
        right.x0-gross.x1>12*gross.h || Math.abs(left.cy-right.cy)>.3*Math.min(left.h,right.h)) continue;
    const mm=int(left.text,900,4500),kg=int(right.text,300,60000);
    if (mm && (!extra.heightMm || extra.heightMm===mm) && kg===extra.grossWeightKg &&
        (data.maxPayloadKg==null || data.maxPayloadKg<kg)) put('grossWeightKg',kg);
  }
}

// A damaged g can look like e or ç. For a complete number in its own
// box, the same kg unit must be fully readable one row group below.
function alignedGrossMass(rows,data,extra,put) {
  if (data.maxPayloadKg==null || !extra.heightMm) return;
  const labels=rows.filter(row=>/총중량/u.test(row.text.replace(/\s/g,'')));
  const loads=rows.filter(row=>/최대적재량/u.test(row.text.replace(/\s/g,'')));
  if (labels.length!==1 || loads.length!==1) return;
  const words=labels[0].words.filter(w=>!w.circled),load=loads[0].words;
  if (words.length<5 || words.length>9 || load.length<3 || [...labels[0].words,...load].some(w=>w.sensitive) ||
      TAX_CONTACT.test(loads[0].text.replace(/\s/g,''))) return;
  const [caption,mass,unit]=words.slice(-3);
  const paired=load.at(-1),value=load.at(-2);
  if (caption?.text!=='총중량' || !(caption.confidence>=.85) ||
      !/^[1-9]\d{2,4}$/u.test(mass.text) || !(mass.confidence>=.95) ||
      !/^k[eçc]$/iu.test(unit.text) || !/^kg$/iu.test(paired.text) || !(paired.confidence>=.90) ||
      value?.text!==String(data.maxPayloadKg) ||
      !/승차정원.*명.*최대적재량/u.test(loads[0].text.replace(/\s/g,''))) return;
  const left=words.slice(0,-3).map(w=>w.text).join('');
  if (!/^(?:1[45])?높이\d{3,4}(?:mm)?(?:1[56])?$/iu.test(left) ||
      !words.slice(0,-3).some(w=>w.text===String(extra.heightMm))) return;
  const h=Math.max(unit.h,paired.h);
  if (paired.cy<=unit.cy || paired.cy-unit.cy>10*h || Math.abs(paired.x0-unit.x0)>.4*h ||
      Math.abs(paired.x1-unit.x1)>.4*h || Math.abs(mass.cy-unit.cy)>.5*h ||
      caption.x1>=mass.x0 || mass.x1>=unit.x0 || unit.x0-mass.x1>5*h) return;
  const kg=int(mass.text,300,60000);
  if (kg>data.maxPayloadKg && (extra.grossWeightKg==null || extra.grossWeightKg===kg)) put('grossWeightKg',kg);
}

// The two quantity columns are printed back to back. A token such as
// Keep the volume in its own measured box when Vision reads the circled
// power index as a weak symbol. Never treat a battery legend as this row.
function measuredEngineVolume(rows, data, extra) {
  if (data.displacementCc!=null || !data.specManagementNumber || !data.engineType ||
      !/^(?:경유|휘발유(?:\(무연\))?)$/.test(data.fuelType) ||
      /^(?:전기|수소)/.test(extra.fuelType || '')) return;
  const found=rows.filter(r=>/배기량/.test(r.text.replace(/\s/g,'')));
  if (found.length!==1) return;
  const [row]=found, tokens=row.words, at=tokens.findIndex(t=>t.original==='배기량');
  const safe=r=>r && !r.words.some(w=>w.sensitive) && !PERSONAL_LABEL.test(r.text) &&
    !TAX_CONTACT.test(r.text.replace(/\s/g,''));
  if (!safe(row) || at<0 || at>1 || (at===1 && !tokens[0].circled)) return;
  const [label,value,unit,mark,power,output]=tokens.slice(at);
  if (!value || !(label.confidence>=.9)) return;
  if (value.original==='또는' && tokens.length===at+2) {
    // New form. The amount must sit to the right of BOTH captions,
    // followed by the explicit cc unit and the Ah legend. Require a
    // separate piston engine rating. Do not use voltage or capacity.
    const i=rows.indexOf(row), amount=rows[i+1], lower=rows[i+2], rating=rows[i+3];
    if (![amount,lower,rating].every(safe) || lower.text.replace(/\s/g,'')!=='구동축전지용량' ||
        !/^\d{0,2}정격출력\d{2,3}\/\d{4}ps\/rpm/i.test(rating.text.replace(/\s/g,'')) ||
        !/^[1-9]\d{3}cc[,.]\(Ah\)[,.]\[A[hr]\]?$/i.test(amount.text.replace(/\s/g,''))) return;
    const [num,cc]=amount.words;
    if (!/^[1-9]\d{3}$/.test(num.original) || !(num.confidence>=.95) || !/^cc$/i.test(cc?.original) ||
        !(cc.confidence>=.6) || cc.x0<num.x1 || cc.x0-num.x1>2.5*Math.max(num.h,cc.h) ||
        num.x0-Math.max(value.x1,lower.words.at(-1).x1)<3*num.h ||
        Math.abs(num.cy-value.cy)>num.h || Math.abs(num.cy-lower.cy)>num.h ||
        (extra.displacementCc!=null && extra.displacementCc!==Number(num.original))) return;
    return Number(num.original);
  }
  if (!unit || !/^[1-9]\d{3}$/.test(value.original) || !(value.confidence>=.95) ||
      value.x0-label.x1<2*label.h || unit.x0<value.x1 ||
      unit.x0-value.x1>2*label.h || Math.abs(value.cy-unit.cy)>.4*label.h) return;
  const num=Number(value.original);
  if (extra.displacementCc!=null && extra.displacementCc!==num) return;
  if (/^cc$/i.test(unit.original) && extra.displacementCc===num && /^(?:®|ⓚ|TB|B)$/.test(mark?.original) &&
      mark.confidence>0 && mark.confidence<.5 && mark.x0>unit.x1 && power?.original==='정격' &&
      output?.original==='출력' && power.x0>=mark.x1 && power.x0-mark.x1<label.h) return num;
  // A single clipped c is ambiguous on its own. Require the complete
  // diesel engine power row and a separately read cylinder count.
  if (data.fuelType==='경유' && extra.cylinderCount===4 && unit.confidence>=.55 &&
      /^배기량[1-9]\d{3}ce(?:8|⑧)정격출력\d{2,3}\/\d{4}Ps\/rpm$/i.test(tokens.slice(at).map(t=>t.original).join('')))
    return num;
}

// "1998cc18" ends with the next box number only if the power caption
// actually follows. Keep the boundaries of numeric tokens intact.
function pairedMeasurements(rows, data, extra, put) {
  const masses = [], shared = [];
  for (const row of rows) {
    if (row.words.length > 40 || row.words.some(w=>w.sensitive) || row.text.length>220) continue;
    const text = row.text.replace(/\s+/g,'');
    if (TAX_CONTACT.test(text) || PERSONAL_LABEL.test(text)) continue;
    // A figure printed as one token cannot be assembled from two
    // unrelated numeric words, even if both are on the same line.
    const hasNumber = digits => row.words.some(w=>w.text.match(/\d+/g)?.includes(digits));
    const weight = /^(?:1[45]?|[45])?높이(?:\d{3,4}m{0,2}(?:1[56]?|[56]|©)?|\d{3}\(m5)총중량([1-9]\d{2,4})(kg?|ks|kc|kξ|kç)$/iu.exec(text);
    const payload = /^(?:1[69]?|[69])?승차정원\d{1,2}명(?:17|20|[1270])?최대적재량(0|[1-9]\d{0,4})(kg?|ks|kc|kξ|kç)$/iu.exec(text);
    const mass = weight || payload;
    if (mass && hasNumber(mass[1])) {
      const value = int(mass[1],weight?300:0,60000);
      const key = weight?'grossWeightKg':'maxPayloadKg';
      const last = row.words.at(-1);
      if (value !== null && /^kg$/i.test(mass[2])) put(key,value);
      if (value !== null) masses.push({key,value,last,row});
    }
    const cc = /^(?:1[78]?|[78])?배기량([1-9]\d{2,4})cc(?:18|[18B])?정격출력\d{2,4}\/\d{3,5}/iu.exec(text);
    if (cc && hasNumber(cc[1])) put('displacementCc',int(cc[1],50,20000));
    // A damaged power value to the right cannot invalidate a separate
    // four-digit token confirmed in both parses with a complete cc unit.
    const isolated = /^(?:1[78]?|[78])?배기량([1-9]\d{3})cc(?:18|[18])?정격출력/iu.exec(text);
    if (isolated && extra.displacementCc===Number(isolated[1]) &&
        row.words.some(w=>w.text===isolated[1] && w.confidence>=.95)) put('displacementCc',extra.displacementCc);
    // In the new form the two lines of the caption may be reversed.
    // The paired Ah legend is not a second amount. Require a combustion
    // fuel before accepting the shared battery/displacement box.
    const both = /^(?:구동축전지용량)?(?:1[78]?|[78])?배기량또는(?:구동축전지용량)?([1-9]\d{2,4})cc[,.]\(Ah\)[,.]\[A[hIl]\]?$/iu.exec(text);
    if (both && hasNumber(both[1])) shared.push(Number(both[1]));
  }
  if (data.fuelType && !/^(전기|수소)/u.test(data.fuelType) && !/^(전기|수소)/u.test(extra.fuelType || ''))
    for (const value of shared) put('displacementCc',int(value,50,20000));
  // The right-hand 'g' in both kg units may be clipped by the table
  // border. Only a pair of aligned mass cells can corroborate this.
  // No guessing of digits, including O/0, or conversion of other units.
  if (masses.length!==2 || masses[0].key!=='grossWeightKg' || masses[1].key!=='maxPayloadKg' ||
      !data.specManagementNumber || !data.seatingCapacity || masses[0].value<=masses[1].value) return;
  const [gross,load] = masses;
  const h = Math.max(gross.last.h,load.last.h);
  if (Math.abs(gross.last.x1-load.last.x1)>h || load.row.cy-gross.row.cy>10*h) return;
  for (const {key,value,row} of masses) {
    const words = row.words.filter(w=>w.text.match(/\d+/g)?.includes(String(value)));
    if (words.length===1 && words[0].confidence>=.79 && (extra[key]==null || value===extra[key])) put(key,value);
  }
}

// The divider in older certificates sometimes erases the first glyph
// of 휘발유(무연). Require the complete unambiguous suffix in the fuel
// column immediately above the efficiency, plus combustion evidence.
// The caption can share the baseline of either the value or the efficiency.
function printedUnleaded(rows, data) {
  // The word for "unleaded" and the closing parenthesis must be
  // printed clearly. Require the same number of cylinders as the
  // engine badge, and a separate aligned fuel-economy figure.
  const engine=/^G([46])[A-Z0-9]{2}$/.exec(data.engineType || '');
  if (!engine || !data.model || !data.registrationFormat || !data.specManagementNumber ||
      rows.filter(r=>/연료의종류/.test(r.text.replace(/\s/g,''))).length!==1) return;
  for (const [i,mid] of rows.entries()) {
    const match=/^\d{0,2}기통수([46])기통\d{0,2}연료의종류$/.exec(mid.text.replace(/\s/g,''));
    if (!match || match[1]!==engine[1] || !rows[i-1] || !rows[i+1]) continue;
    const upper=rows[i-1],lower=rows[i+1], fuel=upper.words[0], efficiency=lower.words[0];
    if (![upper,mid,lower].every(r=>r.words.every(w=>!w.sensitive) &&
        !PERSONAL_LABEL.test(r.text) && !TAX_CONTACT.test(r.text.replace(/\s/g,'')))) continue;
    if (/^(?::?피)?발유\(무연\)$/.test(upper.text.replace(/\s/g,'')) &&
        upper.words.some(w=>w.text==='무연' && w.confidence>=.9) &&
        /^\(연비:\d{1,2}\.\d{1,2}km\/L\)?$/i.test(lower.text.replace(/\s/g,'')) &&
        Math.abs(fuel.x0-efficiency.x0)<fuel.h && efficiency.cy-fuel.cy<2.2*fuel.h)
      return '휘발유(무연)';
  }
}

function clippedUnleaded(rows) {
  for(let i=1;i<rows.length;i++){
    const upper=rows[i-1].words,lower=rows[i].words;
    const word=upper.at(-1);
    if(!word || !(word.confidence>=.85) || !/^(?:후|희|디|ᄃ|11)?발유\(무연\)$/u.test(word.text.replace(/\s/g,'')))continue;
    const all=[...upper,...lower];
    if(all.some(w=>w.sensitive)||all.length>16)continue;
    const start=lower.findIndex(w=>/^\(연비/u.test(w.text.replace(/\s/g,'')));
    if(start<0 || (upper.length>1 && start>0))continue;
    const line=ws=>ws.map(w=>w.text).join('').replace(/\s/g,'');
    const heading=line([...upper.slice(0,-1),...lower.slice(0,start)]);
    if(!/^(?:21?|1)?기통수\d{1,2}기통(?:22?)?연료의종류$/u.test(heading))continue;
    if(!/^\(연비:\d{1,2}\.\d{1,2}k(?:m|E)?\/[LI]\)?$/iu.test(line(lower.slice(start))))continue;
    const efficiency=lower[start],dy=efficiency.cy-word.cy;
    if(dy<.4*word.h || dy>2*word.h ||
       Math.abs(word.x0-efficiency.x0)>word.h || word.x1>lower.at(-1).x1+word.h)continue;
    return '휘발유(무연)';
  }
  return null;
}

// Only recover a date from the right end of measured row ⑤. A legacy
// two-line caption can place "(모델연도)" beside the code on a second
// baseline. A revised caption can lose the final stroke of 월. Require
// the printed year or month in its own box. Never return the adjoining code.
function headerDate(rows,extra,leaks) {
  const words=rows.flatMap(r=>r.words);
  const labels=words.filter(w=>/모델연도|제작연원/u.test(w.text.replace(/\s/g,'')));
  if(labels.length!==1)return;
  const [caption]=labels;
  const key=caption.text.replace(/\s/g,'');
  const year=/^(?:5[형행]식및모델연도|\(?모델연도[)\]]?)$/u.test(key);
  const month=/^(?:5|[^A-Z0-9가-힣])?형\s*식\s*및\s*제\s*작\s*연\s*원\s+([A-Z0-9-]{2,20})$/iu.exec(caption.text);
  if ((!year && !month) || !(caption.confidence >= (year ? .8 : .9))) return;
  const bands=rows.filter(r=>r.words.some(w=>Math.abs(w.cy-caption.cy)<=.95*Math.min(w.h,caption.h)));
  const nearby=bands.flatMap(r=>r.words);
  if(nearby.some(w=>w.sensitive) || bands.some(r=>TAX_CONTACT.test(r.text.replace(/\s/g,'')) ||
      PERSONAL_LABEL.test(r.text) || /최초등록|원동기|검사기간|제작[연년]월/u.test(r.text.replace(/\s/g,''))))return;
  const left=nearby.filter(w=>w.x1<caption.x0).sort((a,b)=>a.x0-b.x0);
  if(!/^(?:[^A-Z0-9가-힣]?\d?)?차명\S/u.test(joinValue(left).replace(/\s/g,'')))return;
  const right=nearby.filter(w=>w.x0>caption.x1).sort((a,b)=>a.x0-b.x0);
  if(right.length!==(year?2:1))return;
  const last=right.at(-1),code=right[0];
  const format=year?code.text:month[1];
  if(!/^(?:\d{2,6}|(?=.*[A-Z])(?=.*\d)[A-Z0-9](?:[A-Z0-9]|-(?=[A-Z0-9])){1,19})$/.test(format) ||
     format.replace(/\D/g,'').length>=10 || EMBEDDED_VIN.test(format) || leaks(format))return;
  const h=Math.min(caption.h,last.h);
  const split=(caption.x0-left[0].x0)/(last.x1-left[0].x0);
  if (split<.37 || split>.68 || nearby.some(w=>w!==caption && w.x0<=caption.x1 && w.x1>caption.x1 && Math.abs(w.cy-caption.cy)<.45*h)) return;
  if(!(last.confidence>=.97) || Math.abs(last.cy-caption.cy)>.65*h ||
     last.x0-caption.x1>18*h || last.x0-caption.x1<.3*h)return;
  if(year){
    if(!/^(?:19|20)\d{2}$/.test(last.text) || extra.modelYear!==last.text ||
       !(extra.meta.confidence.modelYear>=.95 && code.confidence>=.95) ||
       extra.meta.warnings.includes('VIN_YEAR_DIFFERS') ||
       Math.abs(code.cy-last.cy)>.35*Math.min(code.h,h) || code.x0-caption.x1>3*h ||
       last.x0-code.x1<.5*h || last.x0-code.x1>10*h)return;
    return {modelYear:last.text};
  }
  if(!/^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])$/.test(last.text) || extra.modelYear)return;
  if (extra.firstRegistrationDate && extra.firstRegistrationDate.slice(0,7)<last.text) return;
  return {manufactureYear:last.text.slice(0,4),manufactureYearMonth:last.text};
}

// Older certificates stack fuel above its caption and km/L below it.
// A fragment ending in "+전기" cannot by itself describe a BEV.
function clippedHybridFuel(rows,i) {
  const fuel=rows[i-1], caption=rows[i], efficiency=rows[i+1];
  if (!fuel || !efficiency || [fuel,caption,efficiency].some(r=>r.words.some(w=>w.sensitive))) return;
  const compact=r=>r.text.replace(/\s/g,'');
  const trusted=r=>r.words.every(w=>!w.sensitive && w.confidence>=.9);
  if (!/^이브리드\(발유\+전기\)$/u.test(compact(fuel)) ||
      !/기통수.*연료의종류$/u.test(compact(caption)) ||
      !/^\(연비:\d{1,2}(?:\.\d{1,2})?km\/L\)?$/iu.test(compact(efficiency)) ||
      !trusted(efficiency) || rows.filter(r=>/연료/u.test(compact(r))).length!==1) return;
  const start=caption.words.find(w=>w.text.startsWith('연료'));
  const left=fuel.words[0], right=fuel.words.at(-1), below=efficiency.words[0], h=fuel.h;
  if (!start || !(start.confidence>=.9) || fuel.words.some(w=>!(w.confidence>=.6)) ||
      !fuel.words.some(w=>w.text==='발유' && w.confidence>=.95) ||
      !fuel.words.some(w=>w.text==='전기' && w.confidence>=.95) ||
      Math.abs(start.x0-left.x0)>2*h || below.x0<left.x0 || below.x0>=right.x1 ||
      efficiency.cy-fuel.cy>2.2*h) return;
  // Require both names and an independent, unambiguous combustion cc
  // cell. Do not infer the fuel from the badge, a legend or a battery.
  if (!rows.some(r=>!r.words.some(w=>w.sensitive) &&
        /^4?차명[가-힣]{2,12}하이브리드\([A-Z]+HYBRID\)?5형식및(?:모델연도|제작연월)/u.test(compact(r)) &&
        ['하이브리드','HYBRID'].every(s=>r.words.some(w=>w.text===s&&w.confidence>=.9))) ||
      !rows.some(r=>!r.words.some(w=>w.sensitive) &&
        /^(?:1[78]?|[78])?배기량[1-9]\d{3}cc(?:18|[18])?정격출력/iu.test(compact(r)) &&
        r.words.some(w=>/^[1-9]\d{3}cc$/iu.test(w.text)&&w.confidence>=.9))) return;
  return '하이브리드(휘발유+전기)';
}

// Unique 300 e 4MATIC names in the 2026 amended government price table,
// 외산 1-3.승용(친환경)_형식. The test regenerates this index from that
// table. Prices are neither read nor selected to resolve a badge.
const HYBRID_300 = new Map([
  ['205054','C300 e 4MATIC'], ['213054','E300 e 4MATIC'],
  ['253953','GLC300 e 4MATIC'], ['253353','GLC300 e 4MATIC Coupe']
]);

function corroborateHybridTitle(rows,data,extra) {
  if (!data.model || !data.registrationFormat || !data.specManagementNumber ||
      data.specManagementNumber!==extra.specManagementNumber || extra.meta.source.specManagementNumber!=='ocr' ||
      !(extra.meta.confidence.specManagementNumber>=.9) || !data.engineType ||
      data.fuelType!=='하이브리드(휘발유+전기)' || extra.fuelType!==data.fuelType ||
      !data.displacementCc || data.displacementCc!==extra.displacementCc) return;
  // A detached 5 immediately before the complete ⑤ heading belongs to
  // that heading. Keep both printed names, closing only the open bracket.
  const bilingual=/^([가-힣]{2,12})\s*하이브리드\s*\(\s*([A-Z]+)\s+HYBRID\s+5$/u.exec(data.model);
  if (bilingual && rows.some(r=>{
    const i=r.words.findIndex(w=>w.text==='HYBRID');
    return i>0 && !r.words.some(w=>w.sensitive) && r.words[i].confidence>=.9 &&
      r.words[i+1]?.text==='5' && r.words[i+2]?.text==='형식' &&
      /^4?차명[가-힣]+하이브리드\([A-Z]+HYBRID5형식및(?:모델연도|제작연월)/u.test(r.text.replace(/\s/g,''));
  })) {
    data.model=bilingual[1]+' 하이브리드('+bilingual[2]+' HYBRID)';
    return;
  }
  const title=HYBRID_300.get(data.registrationFormat);
  // Only a missing standalone e. Corroborate the M274 2.0 four-cylinder
  // engine, imported midsize passenger classification and measured gap.
  if (!title || data.model!=='Mercedes-Benz '+title.replace(' e ',' ') ||
      data.manufacturer && !/^Mercedes[- ]?Benz$/iu.test(data.manufacturer) ||
      data.origin==='국산' || data.vehicleType!=='중형 승용' || data.seatingCapacity!==5 ||
      !/^(?:\d{3}|0\d[A-HJ-NPR-Z])-2-\d{5}-\d{4}-12\d{2}$/u.test(data.specManagementNumber) ||
      data.engineType!=='274 920' || data.displacementCc!==1991 || extra.cylinderCount!==4 ||
      !(extra.meta.confidence.fuelType>=.8) || !rows.some(r=>r.words.every(w=>!w.sensitive&&w.confidence>=.9) &&
        /^7?원동기(?:의)?형식274920$/u.test(r.text.replace(/\s/g,'')))) return;
  for (const {words} of rows) {
    const i=words.findIndex(w=>w.text===title.split(' ')[0]), badge=words[i], drive=words[i+1];
    if (i<1 || words.some(w=>w.sensitive) || drive?.text!=='4MATIC' ||
        !(badge.confidence>=.95 && drive.confidence>=.95) ||
        !words.some(w=>w.text===data.registrationFormat && w.confidence>=.95)) continue;
    const gap=drive.x0-badge.x1;
    if (gap>=badge.h && gap<=2*badge.h && Math.abs(badge.cy-drive.cy)<=badge.h*.3)
      data.model='Mercedes-Benz '+title;
  }
}

function taxEvidence(rows, cells, extra, leaks, voltageCell) {
  const result = {
    model:null, manufacturer:null, origin:null, registrationFormat:null, modelYear:null, manufactureYear:null,
    manufactureYearMonth:null, firstRegistrationDate:null, vehicleType:null, usage:null, fuelType:null,
    engineType:null, seatingCapacity:null, maxPayloadKg:null, grossWeightKg:null,
    displacementCc:null, specManagementNumber:null
  };
  const seen = new Set(), conflicts = new Set();
  // A duplicate field that disagrees remains unresolved, even after a third occurrence.
  function put(key, value) {
    if (value == null || value === '' || leaks(value)) return;
    if (seen.has(key) && result[key] !== value) conflicts.add(key);
    result[key] = conflicts.has(key) ? null : value;
    seen.add(key);
  }
  for (const cell of cells) {
      const {key,combined,fixed,fallback} = cell;
      let {value} = cell;
      if (fixed) put(fixed.key, fixed.value);
      if (key === '제원관리번호' || key === '승차정원') continue;
      if (/^제작[연년]월/u.test(key)) {
        const printed = printedManufactureDate(value);
        if (printed && !printed.month) continue;
        if (fallback && !printed) continue;
        if (printed) value = value.slice(0,printed.index) + (printed.index ? ' ' : '') + printed.date;
      }
      const model=key.endsWith('차명');
      if (model || /^(?:제작사명?|제조사명?|제작자명)$/u.test(key)) {
        // OCR can split a single printed hyphen into its own token.
        // Leave type codes, engine codes and unprinted punctuation alone.
        value=value.replace(/[Ａ-Ｚａ-ｚ０-９]/gu,norm)
          .replace(/(?<=[A-Za-z0-9])\s*[-‐‑‒–—−﹣－]\s*(?=[A-Za-z0-9])/gu,'-')
          .replace(/\s+/gu,' ');
      }
      const compact = norm(value).replace(/\s/g, '');
      const privacyText = model && separatedModelWords(value) ? value : compact;
      if (!value || TAX_PRIVATE.test(privacyText) || (!combined && compact.replace(/\D/g, '').length >= 10) || leaks(value)) continue;
      if (!combined && EMBEDDED_VIN.test(norm(value))) continue;
      // Do not concatenate separate names into a serial (e.g. LP610-4).
      if (model && /[A-Z0-9]{13}\d{4}(?![A-Z0-9])/iu.test(norm(value).replace(/-/g,''))) continue;
      if (/^(?:(?:최초)?제작[연년일]|모델|연식)/u.test(key)) {
        const made = key.includes('제작');
        const date = /(?:^|[\s/|,])((?:19|20)\d{2})(?:\s*[년./-]\s*(\d{1,2})(?:\s*[월./-]\s*(\d{1,2}))?)?\s*(?:년형|년식|년|월|일|\.)?$/u.exec(value);
        if (!date || (!combined && date.index)) {
          // An inseparable numeric code and year must not be filled back
          // from the unstructured OCR result in either registration form.
          if (combined && !made && /^\d{1,5}(?:19|20)\d{2}$/.test(value)) conflicts.add('registrationFormat');
          continue;
        }
        if (combined) {
          // In box ⑤ the printed month/year is not part of the code. Apply
          // the identifier guard to the code as well as checking the full cell.
          value = value.slice(0, date.index).replace(/[\s/|,]+$/, '');
          if (value.replace(/\D/g, '').length >= 10 || TAX_PRIVATE.test(norm(value).replace(/\s/g,'')) || EMBEDDED_VIN.test(norm(value)) || leaks(value)) continue;
        }
        const [, y, m, d] = date;
        if (made && !/년[형식]$/u.test(date[0]) && (!m || validDate(y,m,d || 1))) {
          put('manufactureYear', y);
          if (m) put('manufactureYearMonth', y + '-' + m.padStart(2,'0'));
        }
        if ((!made || /년[형식]$/u.test(date[0])) && !m) put('modelYear', y);
      }
      if (fallback) continue;
      if (key === '형식' || combined) {
        if (/^[A-Za-z0-9Ａ-Ｚａ-ｚ０-９ .,/+*()~_&:#%-]{1,100}$/u.test(value) && /[A-Za-z0-9]/.test(norm(value))) put('registrationFormat', value);
      } else if (['차명','자동차명','제작사명','제작사','제조사명','제조사','제작자명'].includes(key)) {
        // A labelled model may be entirely numeric (e.g. 718 or 911).
        // Catalogue matching still requires a unique manufacturer.
        const numericModel = key.endsWith('차명') && /^[1-9]\d{2}$/u.test(value);
        if (numericModel || (/^[가-힣A-Za-z0-9 .,/+*()㈜·&-]{1,70}$/u.test(value) && /[가-힣A-Za-z]/u.test(value))) put(key.endsWith('차명') ? 'model' : 'manufacturer', value);
      } else if (['국산외산구분','국산외산','원산지','국산여부','제작국구분'].includes(key)) {
        if (compact === '국산' || compact === '외산') put('origin', compact);
      } else if (key === '차종') {
        // A detached trailing rule at the right edge may read as "[".
        const typeValue = /\s+\[$/u.test(value) ? compact.slice(0,-1) : compact;
        const type = /^(경형|소형|중형|대형)?(승용|승합|화물|특수|이륜)(?:자동차|차)?$/u.exec(typeValue);
        if (type) put('vehicleType', type.slice(1).filter(Boolean).join(' '));
      } else if (key === '용도' && HEADER_USE.test(compact)) put('usage', compact);
      else if (key.startsWith('연료')) put('fuelType', printedFuel(compact));
      else if (/^(?:원동기|엔진)/u.test(key)) {
        const axles = /^([A-Z0-9]{2,4})\(전축\)([A-Z0-9]{2,4})\(후축\)$/iu.exec(compact);
        if (axles && axles.slice(1).every(code => /[a-z]/i.test(code) && /\d/.test(code))) {
          put('engineType', axles[1]+'(전축) '+axles[2]+'(후축)');
        } else if (/^[A-Z0-9-]{1,10}(?: [A-Z0-9]{1,4})?$/iu.test(value) &&
                   (/[A-Z]/i.test(value) || /^(?:\d|\d{3}(?: \d{3})?)$/.test(value))) put('engineType', value);
      } else if (key.endsWith('적재량') || key.endsWith('총중량')) {
        const mass = /^(\d{1,5}|\d{1,2},\d{3})(?:kg)?$/iu.exec(compact);
        const gross = key.endsWith('총중량');
        if (mass) put(gross ? 'grossWeightKg' : 'maxPayloadKg', int(mass[1],gross ? 300 : 0,60000));
      } else if (key.startsWith('배기량')) {
        // B-form unit legends after an explicit cc value are not a second
        // capacity. A value in Ah or with no unit on the shared cell is held.
        const cc = /^(\d{1,5}|\d{1,2},\d{3})(cc|cm3)?$/iu.exec(compact.replace(CC_LEGEND,''));
        if (cc && (key === '배기량' || cc[2])) put('displacementCc', int(cc[1],50,20000));
      } else if (key.startsWith('최초등록일')) {
        const first = /^((?:19|20)\d{2})[년./-](\d{1,2})[월./-](\d{1,2})[일.]?$/u.exec(compact);
        if (first) put('firstRegistrationDate', validDate(...first.slice(1)));
      }
  }
  if (!conflicts.size && !seen.has('modelYear') && !seen.has('manufactureYear')) {
    const recovered=headerDate(rows,extra,leaks);
    if (recovered) for (const [key,value] of Object.entries(recovered)) put(key,value);
  }
  // A vowel in the Korean rendering can be confused at small print
  // sizes. Require both the full English name and the LX platform code.
  if (/^[팔펠펄]리세이드\s*\(PALISADE\)$/iu.test(result.model || '') &&
      /^LX\d[A-Z0-9-]+$/u.test(result.registrationFormat || '') && !conflicts.size &&
      (!result.manufacturer || /^(?:현대(?:자동차)?|Hyundai)$/iu.test(result.manufacturer))) {
    result.model = '팰'+result.model.slice(1);
  }
  // The Korean hybrid designation and the IG platform must agree
  // before correcting a clipped D in the duplicate English name.
  if (!conflicts.size && /^그랜저\s*하이브리드\s*\(GRANDEUR\s*HYBRII\)$/iu.test(result.model || '') &&
      /^IG\d[A-Z0-9-]+$/u.test(result.registrationFormat || '') &&
      (!result.manufacturer || /^(?:현대(?:자동차)?|Hyundai)$/iu.test(result.manufacturer)) &&
      (!result.fuelType || /^(?:휘발유|하이브리드)/u.test(result.fuelType))) {
    result.model = result.model.replace(/\(GRANDEUR\s*HYBRII\)$/iu,'(GRANDEUR HYBRID)');
  }
  // Some Mercedes-Benz certificates omit the space between the two
  // three-digit engine blocks. Do not accept arbitrary six-digit text.
  // Require a separate, confidently read label and value on the same row,
  // a distinct vehicle type code and a suffix outside the YYMMDD range.
  if (/^(?:Mercedes[- ]?Benz|메르세데스[- ]?벤츠|벤츠)(?:\s|$)/iu.test(result.model || '') &&
      /^\d{3} ?\d{3}$/.test(result.registrationFormat || '') && !conflicts.has('registrationFormat')) {
    for (const row of rows) {
      const cell = row.words.at(-1).text==='|' ? row.words.slice(0,-1) : row.words;
      const token = cell.at(-1);
      if (cell.length<2 || !/^[1-9]\d{2}[89]\d{2}$/.test(token.text) || token.text===result.registrationFormat.replace(' ','') ||
          cell.some(w=>w.sensitive || !(w.confidence>=.9))) continue;
      const caption = cell.slice(0,-1);
      if (!/^⑦?원동기(?:의)?형식$/u.test(caption.map(w=>w.original).join('').replace(/\s/g,''))) continue;
      const end = caption.at(-1);
      // Deskew can put touching edges less than one pixel out of order.
      if (end.x1-token.x0>=1 || token.x0-end.x1>8*token.h || Math.abs(end.cy-token.cy)>.5*token.h) continue;
      put('engineType',token.text.slice(0,3)+' '+token.text.slice(3));
    }
  }
  // Earlier layouts place the printed fuel immediately above its label.
  if (!seen.has('fuelType') && extra.fuelType && TAX_FUEL.test(extra.fuelType)) put('fuelType', extra.fuelType);
  // On older forms a vertical rule can cut through the first syllable.
  // The remaining fuel name and the efficiency caption must be in the
  // same column, directly above one another. Exclude free text.
  if (!seen.has('fuelType') && result.specManagementNumber && result.seatingCapacity) {
    for (let i=1;i<rows.length;i++) {
      const row=rows[i], above=rows[i-1];
      const word=above.words[0], efficiency=row.words.at(-1);
      if (above.words.length!==1 || word.sensitive || !(word.confidence>=.85) ||
          row.words.some(w=>w.sensitive) || !/기통수.*연료의[종좋]류/u.test(row.text.replace(/\s/g,'')) ||
          !/^\(연비:\d{1,2}\.\d{1,2}km\/L\)?$/iu.test(efficiency.text.replace(/\s/g,'')) ||
          efficiency.cy-word.cy>2*word.h ||
          efficiency.cy<=word.cy || word.x1>efficiency.x1+word.h) continue;
      const value=word.text.replace(/\s/g,'');
      if (/하이브리드/u.test(result.model || '') && /^[하한]이브리드\((?:휘|:?리)발유\+전기\)$/u.test(value) &&
          word.x0<efficiency.x0 && efficiency.x0-word.x0<6*word.h)
        put('fuelType','하이브리드(휘발유+전기)');
      if (Math.abs(word.x0-efficiency.x0)<=word.h && /^(?:후|:?ᄃ)?발유\(무연\)$/u.test(value)) put('fuelType','휘발유(무연)');
    }
  }
  // Do not autocorrect arbitrary Korean names. The high-roof version
  // has an independent YP body code and a licensed van seating count.
  if (!conflicts.size && /^카니발\s*하이리부진$/u.test(result.model || '') &&
      /^YPH[A-Z0-9]+-[A-Z0-9]+$/u.test(result.registrationFormat || '') &&
      result.vehicleType==='중형 승합' && result.seatingCapacity===11 &&
      result.fuelType==='경유' && result.engineType==='D4HB' &&
      (!result.manufacturer || /^(?:기아(?:자동차)?|KIA)$/iu.test(result.manufacturer)))
    result.model=result.model.replace('하이리부진','하이리무진');
  pairedMeasurements(rows,result,extra,put);
  if (!voltageCell && !conflicts.size && !seen.has('displacementCc'))
    put('displacementCc',measuredEngineVolume(rows,result,extra));
  offsetGrossMass(rows,result,extra,put);
  alignedGrossMass(rows,result,extra,put);
  if (!seen.has('fuelType') && !seen.has('displacementCc') && !voltageCell && !conflicts.size &&
      result.specManagementNumber && result.seatingCapacity)
    put('displacementCc',confirmedCylinderVolume(rows,extra));
  if (!seen.has('fuelType') && !voltageCell && !conflicts.size &&
      result.specManagementNumber && result.seatingCapacity && result.displacementCc &&
      !/하이브리드|HYBRID|전기차/iu.test(result.model || '')) put('fuelType',clippedUnleaded(rows) || printedUnleaded(rows,result));
  // Suppress an implausible engine size when the engine code agrees
  // in both parses of the document. Never substitute a nominal displacement.
  const size=/^[BN]\d{2}[BD](15|16|20|25|30)[A-Z]?$/.exec(result.engineType || '');
  if (size && result.model?.startsWith('BMW ') && result.engineType===extra.engineType &&
      extra.meta.confidence.engineType>=.95 && result.displacementCc!=null &&
      Math.abs(result.displacementCc-Number(size[1])*100)>Number(size[1])*15) {
    result.displacementCc=null;
    extra.displacementCc=null;
    delete extra.meta.source.displacementCc;
    delete extra.meta.confidence.displacementCc;
  }
  // A battery value shares this box with engine displacement. Never report
  // it on electric/hydrogen vehicles, or if two fuel cells conflict.
  if ([result.fuelType, extra.fuelType].some(v => /^(?:전기|수소)/u.test(v)) ||
      (seen.has('fuelType') && !result.fuelType)) result.displacementCc = null;
  if (voltageCell) result.displacementCc = null;
  else if (!conflicts.size && result.model?.startsWith('BMW ')) corroborateBmwCells(rows,result,extra,put);
  if (!voltageCell && !conflicts.size) corroborateHybridTitle(rows,result,extra);
  if (result.firstRegistrationDate !== extra.firstRegistrationDate || extra.meta.source.firstRegistrationDate === 'inspection') result.firstRegistrationDate = null;
  if (conflicts.size) {
    for (const key of conflicts) result[key] = null;
    result.conflicts = [...conflicts];
  }
  if (!result.manufactureYear || !result.manufactureYearMonth?.startsWith(result.manufactureYear + '-')) result.manufactureYearMonth = null;
  // A battery cell is not an engine. Otherwise look once more at empty cells.
  if (!voltageCell) { try { completeCells(rows, result, leaks); } catch { /* Optional second look. */ } }
  return result;
}
