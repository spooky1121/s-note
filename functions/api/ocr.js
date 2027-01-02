import { readBoundedBytes, sameOriginRequest, RequestSecurityError, securityResponse } from '../_shared/api-security.js';
import { payloadGlyphs, measurementHints } from '../_shared/registration-zero.mjs';
import { parseEncarPrice } from '../_shared/encar-price-ocr.mjs';
import { createServiceTelemetry } from '../_shared/service-telemetry.mjs';
import { extractRegistrationReport, fillEmptyRegistrationFields, printedManufactureDate, registrationPage } from '../_shared/registration-extract.mjs';

/**
 * S-NOTE / Cloudflare Pages Function
 * File: functions/api/ocr.js
 * API: POST /api/ocr
 *
 * Cloudflare Secrets / Variables:
 * GOOGLE_VISION_API_KEY
 * SUPABASE_URL
 * SUPABASE_PUBLISHABLE_KEY
 */

const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
// The existing browser budget is 60s. Keep bounded mobile uploads viable.
export const OCR_UPLOAD_TIMEOUT_MS = 55000;
export const OCR_REQUEST_TIMEOUT_MS = 58000;
const ALLOWED = new Set([
  'image/jpeg',
  'image/png',
  'image/webp'
]);

const VIN_LABEL =
  /(?:차\s*대\s*번\s*호|차대\s*번호|차대번호|\bVIN\b|CHASSIS\s*(?:NO|NUMBER)?)/i;

const NO_STORE = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store, private',
  'X-Content-Type-Options': 'nosniff'
};

function reply(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: NO_STORE
  });
}

async function upstreamJSON(response, maximum) {
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await readBoundedBytes(response, maximum))); }
  catch { throw new Error('OCR_UPSTREAM_INVALID'); }
}

function clean(s) {
  return String(s || '').normalize('NFKC').trim();
}

function plateIn(text) {
  const t = clean(text).replace(/[\s.·-]/g, '');
  const m = /\d{2,3}[가-힣]\d{4}/.exec(t);

  if (!m) return '';

  const region = t.slice(
    Math.max(0, m.index - 2),
    m.index
  );

  const validRegion =
    /^(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)$/.test(region);

  return (validRegion ? region : '') + m[0];
}

function yearIn(text) {
  const list =
    clean(text).match(/(?:19[7-9]\d|20\d{2})/g) || [];

  return list.find(
    y => Number(y) >= 1970 &&
    Number(y) <= new Date().getFullYear() + 1
  ) || '';
}

function vinNormalize(raw) {
  let vin = clean(raw)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

  if (vin.length !== 17) return '';

  vin = vin.replace(/I/g, '1')
           .replace(/[OQ]/g, '0');

  if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return '';
  if (!/[A-HJ-NPR-Z]/.test(vin) || !/\d/.test(vin)) {
    return '';
  }

  return vin;
}

function vinTokens(text) {
  const s = clean(text).toUpperCase();
  const candidates = [];

  for (const m of s.matchAll(
    /(?<![A-Z0-9])([A-Z0-9]{17})(?![A-Z0-9])/g
  )) {
    candidates.push(m[1]);
  }

  for (const m of s.matchAll(
    /(?<![A-Z0-9])([A-Z0-9]{4,}(?:[\s:./-]+[A-Z0-9]{2,}){1,6})(?![A-Z0-9])/g
  )) {
    candidates.push(m[1]);
  }

  const label = VIN_LABEL.exec(s);

  if (label) {
    const tail = s
      .slice(label.index + label[0].length)
      .split('\n')[0];

    const compact = tail.replace(/[^A-Z0-9]/g, '');

    if (compact.length === 17) {
      candidates.push(compact);
    }
  }

  return [
    ...new Set(
      candidates.map(vinNormalize).filter(Boolean)
    )
  ];
}

/* v2.01: 글자의 실제 위치를 이용한 OCR 분석 */

function documentRows(annotation) {
  const rows = [];
  let pageIndex = 0;

  for (const page of annotation?.pages || []) {
    const items = [];

    for (const block of page.blocks || []) {
      for (const paragraph of block.paragraphs || []) {
        for (const word of paragraph.words || []) {
          const value = (word.symbols || [])
            .map(s => s.text || '')
            .join('')
            .trim();

          const box = word.boundingBox?.vertices || [];

          if (!value || !box.length) continue;

          const xs = box.map(v => Number(v.x || 0));
          const ys = box.map(v => Number(v.y || 0));

          const x0 = Math.min(...xs);
          const x1 = Math.max(...xs);
          const y0 = Math.min(...ys);
          const y1 = Math.max(...ys);

          if (x1 <= x0 || y1 <= y0) continue;

          items.push({
            text: value,
            x0, x1, y0, y1,
            h: Math.max(8, y1 - y0),
            cy: (y0 + y1) / 2,
            page: pageIndex
          });
        }
      }
    }

    items.sort((a, b) => a.cy - b.cy || a.x0 - b.x0);

    const local = [];

    for (const word of items) {
      let row = local.find(
        r => Math.abs(r.cy - word.cy) <=
        Math.max(6, Math.min(r.h, word.h) * 0.58)
      );

      if (!row) {
        row = {
          words: [],
          cy: word.cy,
          h: word.h,
          page: pageIndex
        };
        local.push(row);
      }

      row.words.push(word);
      row.cy += (word.cy - row.cy) / row.words.length;
    }

    for (const row of local) {
      row.words.sort((a, b) => a.x0 - b.x0);

      row.h = Math.max(...row.words.map(w => w.h));
      row.x0 = Math.min(...row.words.map(w => w.x0));
      row.y0 = Math.min(...row.words.map(w => w.y0));
      row.y1 = Math.max(...row.words.map(w => w.y1));
      row.text = row.words.map(w => w.text).join(' ');

      rows.push(row);
    }

    pageIndex++;
  }

  return rows.sort(
    (a, b) =>
      a.page - b.page ||
      a.cy - b.cy ||
      a.x0 - b.x0
  );
}

function labelKey(s) {
  return clean(s)
    .replace(/[\s\[\](){}<>:：|·.\-_,]/g, '')
    .toUpperCase();
}

function rowLabel(row, type) {
  if (!row?.words?.length) return null;

  for (let i = 0; i < row.words.length; i++) {
    for (
      let n = 1;
      n <= 4 && i + n <= row.words.length;
      n++
    ) {
      const t = labelKey(
        row.words.slice(i, i + n)
          .map(w => w.text)
          .join('')
      );

      const ok =
        type === 'model'
          ? (
            t === '차명' ||
            t === '자동차명칭' ||
            t === '자동차명'
          )
          : type === 'first'
          ? /^최초등록일(?:자)?$/.test(t)
          : type === 'year'
          ? (
            t === '연식' ||
            t === '차량연식'
          )
          : type === 'made'
          ? /^제작연월(?:일)?$/.test(t)
          : /^(?:차대번호|VIN|CHASSIS(?:NO|NUMBER)?)$/.test(t);

      if (ok) {
        const w = row.words.slice(i, i + n);

        return {
          index: i,
          count: n,
          x1: Math.max(...w.map(x => x.x1)),
          x0: w[0].x0,
          y: row.cy,
          h: row.h
        };
      }
    }
  }

  return null;
}

const OTHER_FIELDS =
  /(?:최초\s*등록\s*일|차\s*대\s*번\s*호|차\s*종|용\s*도|형\s*식|제\s*작\s*연\s*월|차\s*체|원\s*동\s*기|연\s*식|사\s*용\s*본\s*거\s*지|승\s*차\s*정\s*원|소\s*유\s*자|자동차\s*등록\s*번호|등록\s*번호|차량\s*번호|VIN)/i;
const CIRCLED_FIELD_NUMBER = '[①-⑳⑴-⒇⓪⓫-⓴⓵-⓾❶-❿]';
const FIELD_NUMBER = `(?:${CIRCLED_FIELD_NUMBER}|[（(]\\s*[0-9０-９]{1,2}\\s*[)）]|[［\\[]\\s*[0-9０-９]{1,2}\\s*[\\]］])`;
const EXPLICIT_FIELD_NUMBER = new RegExp(`^${FIELD_NUMBER}$`);
const NUMBERED_NEXT_FIELD = new RegExp(`\\s*${FIELD_NUMBER}\\s*(?=${OTHER_FIELDS.source})`, 'i');
const TRAILING_CIRCLED_FIELD = new RegExp(`\\s*${CIRCLED_FIELD_NUMBER}\\s*$`);
const OTHER_FIELD_LABEL = new RegExp(`^(?:${OTHER_FIELDS.source})$`, 'i');

function modelColumnText(words, height) {
  let end = words.length;
  for (let i = 0; i < words.length; i++) {
    const key = labelKey(words[i].text);
    // A number attached to a complete field label is label metadata, not a model.
    const numberedLabel = /^\d{1,2}/.test(key) && OTHER_FIELD_LABEL.test(key.replace(/^\d{1,2}/, ''));
    let field = numberedLabel;
    for (let n = 1; !field && n <= 4 && i + n <= words.length; n++) {
      field = OTHER_FIELD_LABEL.test(labelKey(words.slice(i, i + n).map(word => word.text).join('')));
    }
    if (!field) continue;
    end = i;
    const marker = words[i - 1], previous = words[i - 2];
    // OCR may read ⑤ as ASCII 5. Remove that separate token only when its box
    // belongs beside the next label, across a clear gap from the model text.
    if (marker && EXPLICIT_FIELD_NUMBER.test(marker.text.trim())) end--;
    else if (marker && previous && /^\d{1,2}$/.test(clean(marker.text)) &&
        marker.x0 - previous.x1 >= Math.max(16, height * 2) &&
        words[i].x0 - marker.x1 >= -8 && words[i].x0 - marker.x1 <= Math.max(12, height)) end--;
    break;
  }
  return words.slice(0, end).map(word => word.text).join(' ').trim();
}

function adjacentText(rows, row, label, model = false) {
  const rightWords = row.words
    .slice(label.index + label.count)
    .filter(w => w.x0 >= label.x1 - 8);
  const right = model ? modelColumnText(rightWords, row.h) : rightWords.map(w => w.text).join(' ').trim();

  if (right || (model && rightWords.length)) return right;

  const next = rows
    .filter(
      r =>
        r.page === row.page &&
        r !== row &&
        r.cy >= row.cy - row.h * 0.45 &&
        r.cy <= row.cy + row.h * 2.1 &&
        r.x0 > label.x1 + 3
    )
    .sort(
      (a, b) =>
        (
          Math.abs(a.cy - row.cy) * 3 +
          Math.max(0, a.x0 - label.x1) * 0.05
        ) -
        (
          Math.abs(b.cy - row.cy) * 3 +
          Math.max(0, b.x0 - label.x1) * 0.05
        )
    )[0];

  return next ? (model ? modelColumnText(next.words, next.h) : next.text) : '';
}

function cleanedModel(text) {
  // Preserve circled/parenthesized field markers until their boundary is removed:
  // NFKC would turn ⑤ into a genuine-looking trailing ASCII 5.
  const source = String(text || '').trim()
    .replace(NUMBERED_NEXT_FIELD, ' ')
    .replace(TRAILING_CIRCLED_FIELD, '');
  let s = clean(source)
    .replace(
      /^\s*(?:차\s*명|자동차\s*명칭?)\s*[:：]?/,
      ''
    )
    .trim();

  s = s.split(OTHER_FIELDS)[0]
    .replace(/^[\s:：|.·-]+|[\s:：|.·-]+$/g, '')
    .replace(/\s+/g, ' ');

  if (
    s.length < 2 ||
    s.length > 70 ||
    !/([가-힣]|[A-Za-z])/.test(s)
  ) {
    return '';
  }

  if (
    /^(?:승용|승합|화물|특수|소형|중형|대형|자가용|비사업용|차명|차종|제원)$/.test(s)
  ) {
    return '';
  }

  if (/^\d{2,3}[가-힣]\d{4}$/.test(s)) return '';
  if (/^\d{6,}|^\d{4}[.\-/년]\s*\d{1,2}/.test(s)) {
    return '';
  }

  return s;
}

function dateYear(text) {
  const s = clean(text);

  const matches = [
    ...s.matchAll(
      /(?:19[7-9]\d|20\d{2})(?=\s*(?:[.\/\-년]|$|\D))/g
    )
  ];

  return matches
    .map(x => x[0])
    .find(
      y =>
        Number(y) >= 1970 &&
        Number(y) <= new Date().getFullYear() + 1
    ) || '';
}

function rawFollowingLine(lines, pattern) {
  for (let i = 0; i < lines.length; i++) {
    const m = pattern.exec(lines[i]);
    if (!m) continue;

    const after = lines[i]
      .slice(m.index + m[0].length)
      .replace(/^\s*[:：|\-\]]+\s*/, '')
      .trim();

    if (after) return after;
    if (lines[i + 1]) return lines[i + 1];
  }

  return '';
}

// The registration's "형식" is its printed type/code cell, not the vehicle's
// 승용/화물 category. Its manufacture month is a separate field and must never
// be inferred from the model year or the first registration date.
const REGISTRATION_FORMAT_KEY = /^형식(?:(?:및|과|[\/ㆍ&])?(?:제작(?:연|년)월(?:일)?|모델연도|연식))?$/;
const REGISTRATION_FORMAT_LABEL = /(?:^|[\s:：|·,;①-⑳⑴-⒇⓵-⓾❶-❿)(\]])(?:[0-9０-９]{1,2})?\s*형\s*식(?:\s*(?:및|과|[\/ㆍ·&])?\s*(?:제\s*작\s*(?:연|년)\s*월(?:\s*일)?|모\s*델\s*연\s*도|연\s*식))?/i;
const ENGINE_PREFIX = /(?:원\s*동\s*기|엔\s*진)(?:\s*의)?\s*$/i;
const REGISTRATION_DATE_LINE = /^(?:19[7-9]\d|20\d{2})(?:\s*[.\/년-]\s*\d{1,2}(?:\s*[.\/월-]\s*\d{1,2})?\s*[월일.]*)?$/;
const REGISTRATION_FORMAT_BOUNDARY = new RegExp(OTHER_FIELDS.source + '|(?:성\\s*명|주\\s*소|주\\s*민\\s*등\\s*록\\s*번\\s*호|사\\s*업\\s*자\\s*등\\s*록\\s*번\\s*호|검\\s*사\\s*유\\s*효\\s*기\\s*간|배\\s*기\\s*량)', 'i');
const REGISTRATION_FORMAT_NONVALUE = /^(?:(?:변\s*경|개\s*조)\s*)?(?:승\s*인|인\s*증)|^(?:변\s*경|개\s*조)\s*(?:내\s*(?:용|역)|일(?:\s*자)?|사\s*항)/i;

function registrationFormatRawLabel(source) {
  for (const label of source.matchAll(new RegExp(REGISTRATION_FORMAT_LABEL.source, 'gi'))) {
    if (ENGINE_PREFIX.test(source.slice(0, label.index)) || REGISTRATION_FORMAT_NONVALUE.test(source.slice(label.index + label[0].length).trim())) continue;
    return label;
  }
  return null;
}

function registrationFormatLabel(row) {
  for (let i = 0; i < row.words.length; i++) {
    if (ENGINE_PREFIX.test(row.words.slice(Math.max(0, i - 4), i).map(word => word.text).join(' '))) continue;
    let result = null;
    for (let n = 1; n <= 12 && i + n <= row.words.length; n++) {
      const words = row.words.slice(i, i + n), key = labelKey(words.map(word => word.text).join('')).replace(/^\d{1,2}(?=형식)/, '');
      if (!REGISTRATION_FORMAT_KEY.test(key)) continue;
      result = { index: i, count: n, x1: Math.max(...words.map(word => word.x1)), x0: words[0].x0,
        y: row.cy, h: row.h, combined: key !== '형식' };
    }
    if (result) return result;
  }
  return null;
}

function registrationFormatValue(source) {
  let value = String(source || '').replace(NUMBERED_NEXT_FIELD, ' ').replace(TRAILING_CIRCLED_FIELD, '');
  const boundary = REGISTRATION_FORMAT_BOUNDARY.exec(value);
  if (boundary) value = value.slice(0, boundary.index).replace(new RegExp(`\\s*${FIELD_NUMBER}\\s*$`), '');
  value = value.replace(/^[\s:：|]+|[\s:：|]+$/g, '').normalize('NFC').trim();
  if (!value || value.length > 200 || /[\u0000-\u001f\u007f]/.test(value) || /^\d{6}[- ]?\d{7}$/.test(value) || !/[\p{L}\p{N}]/u.test(value) || /^(?:및|과)(?:\s|$)/.test(value) || REGISTRATION_FORMAT_NONVALUE.test(value)) return '';
  return value;
}

function extractRegistrationFormat(rows, lines) {
  const candidates = [];
  for (const row of rows) {
    if (PRIVATE_DATE_ROW.test(row.text)) continue;
    const label = registrationFormatLabel(row);
    if (!label) continue;
    const right = row.words.slice(label.index + label.count), cellWords = modelColumnText(right, row.h);
    let value = registrationFormatValue(adjacentText(rows, row, label, true));
    // A date may wrap beneath its code within the same right-hand cell. Only
    // append an aligned date row; never borrow another labeled vehicle field.
    if (value && right.length && cellWords) {
      const continuation = rows.find(next => next.page === row.page && next.cy > row.cy + row.h * 0.35 && next.cy <= row.cy + row.h * 2.1 &&
        next.x0 >= right[0].x0 - Math.max(8, row.h * 0.5) && next.x0 <= right[0].x0 + Math.max(50, row.h * 4) &&
        (REGISTRATION_DATE_LINE.test(next.text) || printedManufactureDate(next.text)?.index === 0) && !OTHER_FIELDS.test(next.text));
      if (continuation) value = registrationFormatValue(value + ' ' + continuation.text);
    }
    if (value) candidates.push({ value, score: label.combined ? 120 : 100 });
  }
  if (!candidates.length) {
    for (let i = 0; i < lines.length; i++) {
      // Split label words may occupy separate OCR lines. Joining a bounded
      // label span preserves their order without scanning arbitrary text.
      for (let span = 1; span <= 4 && i + span <= lines.length; span++) {
        const source = lines.slice(i, i + span).join(' '), label = registrationFormatRawLabel(source);
        if (!label || PRIVATE_DATE_ROW.test(source.slice(0,label.index))) continue;
        const after = source.slice(label.index + label[0].length).trim();
        let value = registrationFormatValue(after || lines[i + span] || '');
        const continuation = lines[i + span + (after ? 0 : 1)] || '';
        if (value && (REGISTRATION_DATE_LINE.test(continuation) || printedManufactureDate(continuation)?.index === 0)) value = registrationFormatValue(value + ' ' + continuation);
        if (value) { candidates.push({ value, score: /제\s*작|모\s*델|연\s*식/.test(label[0]) ? 70 : 50 }); break; }
        // Only extend an unfinished label. An invalid complete cell must not
        // become valid by appending an unrelated following line.
        const partial = labelKey(after || lines[i + span] || '');
        if (!partial || !['제작연월', '제작년월일', '제작연월일', '제작년월', '모델연도', '연식', '및제작연월일', '및제작년월일', '및모델연도', '및연식', '과제작연월일', '과제작년월일', '과모델연도', '과연식'].some(suffix => suffix.startsWith(partial))) break;
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  if (!candidates.length) return '';
  const best = candidates[0];
  // Conflicting equally strong cells are a review case, not an auto-fill guess.
  return candidates.some(candidate => candidate.score === best.score && candidate.value !== best.value) ? '' : best.value;
}

const PRIVATE_DATE_ROW = /성\s*명|소\s*유\s*자|주\s*소|주\s*민|본\s*거\s*지|생\s*년\s*월\s*일|법\s*인|연\s*락\s*처|전\s*화/u;
const MANUFACTURE_DATE = /(^|[\s/|,;([（])((?:19|20)\d{2})\s*(?:년\s*|[./-]\s*)(\d{1,2})(?=$|[\s월일./|,;)\]）-])/;
function registrationCellParts(value) {
  const normalized = String(value || '').replace(/[０-９]/g, digit => String(digit.charCodeAt(0) - 0xff10)).replace(/[．／－　]/g,mark=>({'．':'.','／':'/','－':'-','　':' '})[mark]);
  const printed = printedManufactureDate(normalized);
  const date = MANUFACTURE_DATE.exec(normalized), modelYear = /(^|[\s/|,;([（])(?:19|20)\d{2}\s*년\s*형/.exec(normalized);
  const first = [printed || date, modelYear].filter(Boolean).sort((a, b) => a.index - b.index)[0];
  const registrationFormat = first ? registrationFormatValue(String(value).slice(0, first.index).replace(/[\s/|,;([（-]+$/, '')) : value;
  return { registrationFormat, manufactureYearMonth: PRIVATE_DATE_ROW.test(value) ? '' : printed?.month || '' };
}
function extractManufactureYearMonth(rows, lines, cell) {
  const values = new Set();
  if (cell.manufactureYearMonth) values.add(cell.manufactureYearMonth);
  for (const row of rows) {
    if (PRIVATE_DATE_ROW.test(row.text)) continue;
    const label = rowLabel(row, 'made');
    if (!label) continue;
    const value = registrationCellParts(adjacentText(rows, row, label, true)).manufactureYearMonth;
    if (value) values.add(value);
  }
  for (let i = 0; i < lines.length; i++) {
    if (PRIVATE_DATE_ROW.test(lines[i])) continue;
    const label = /제\s*작\s*(?:연|년)\s*월(?:\s*일)?\s*[:：]?/.exec(lines[i]);
    if (!label) continue;
    const after = lines[i].slice(label.index + label[0].length).trim();
    const value = registrationCellParts(registrationFormatValue(after || lines[i + 1] || '')).manufactureYearMonth;
    if (value) values.add(value);
  }
  return values.size === 1 ? [...values][0] : '';
}

export function parseDocument(annotation) {
  const raw = clean(annotation?.text || '');
  const modelLines = String(annotation?.text || '').trim().split(/\r?\n/).map(s => s.trim()).filter(Boolean);

  const textLines = raw
    .split(/\r?\n/)
    .map(s => s.trim())
    .filter(Boolean);

  const rows = documentRows(annotation);
  const allLines = [
    ...rows.map(r => r.text),
    ...textLines
  ];

  const scoredVin = new Map();

  function addVin(text, score) {
    for (const vin of vinTokens(text)) {
      scoredVin.set(
        vin,
        Math.max(score, scoredVin.get(vin) || 0)
      );
    }
  }

  for (let i = 0; i < allLines.length; i++) {
    const line = allLines[i];

    addVin(line, VIN_LABEL.test(line) ? 100 : 18);

    if (VIN_LABEL.test(line)) {
      for (let delta = 1; delta <= 2; delta++) {
        if (allLines[i + delta]) {
          addVin(
            allLines[i + delta],
            85 - 12 * delta
          );
        }
      }
    }
  }

  const vin = [...scoredVin]
    .sort((a, b) => b[1] - a[1])[0]?.[0] || '';

  let model = '';
  let year = '';
  let plate = '';

  const modelCandidates = [];
  const yearCandidates = [];

  for (const row of rows) {
    for (const type of [
      'model',
      'first',
      'year',
      'made'
    ]) {
      const found = rowLabel(row, type);

      if (!found) continue;

      const value = adjacentText(
        rows,
        row,
        found,
        type === 'model'
      );

      if (type === 'model') {
        const name = cleanedModel(value);

        if (name) {
          modelCandidates.push({
            name,
            score: 100 +
              (row.words.some(
                w => w.text.includes('차명')
              ) ? 10 : 0)
          });
        }
      } else {
        const y = dateYear(value);

        if (y) {
          yearCandidates.push({
            year: y,
            score:
              type === 'first' ? 120 :
              type === 'year' ? 90 : 45
          });
        }
      }
    }
  }

  model = modelCandidates
    .sort((a, b) => b.score - a.score)[0]?.name || '';

  if (!model) {
    model = cleanedModel(
      rawFollowingLine(
        modelLines,
        /(?:^|\s)(?:차\s*명|자동차\s*명칭?)\s*[:：]?/
      )
    );
  }

  const first = dateYear(
    rawFollowingLine(
      textLines,
      /최초\s*등록\s*일(?:자)?\s*[:：]?/
    )
  );

  if (first) {
    yearCandidates.push({
      year: first,
      score: 110
    });
  }

  if (!yearCandidates.length) {
    const explicit = dateYear(
      rawFollowingLine(
        textLines,
        /(?:^|\s)연\s*식\s*[:：]?/
      )
    );

    if (explicit) {
      yearCandidates.push({
        year: explicit,
        score: 65
      });
    }
  }

  year = yearCandidates
    .sort((a, b) => b.score - a.score)[0]?.year || '';

  for (let i = 0; i < allLines.length; i++) {
    if (
      !plate &&
      /(?:자동차\s*등록\s*번호|차량\s*번호|등록\s*번호)/.test(
        allLines[i]
      )
    ) {
      plate =
        plateIn(allLines[i]) ||
        plateIn(allLines[i + 1] || '');
    }
  }

  if (!plate) plate = plateIn(raw);

  // As for labelled evidence, a second page cannot contribute a
  // manufacture date to the certificate's type cell.
  const multiple = annotation?.pages?.length > 1;
  const formatRows = multiple ? documentRows({pages:[registrationPage(annotation)]}) : rows;
  const registrationLines = [...formatRows.map(row => row.text), ...(multiple ? [] : modelLines)];
  const cell = registrationCellParts(extractRegistrationFormat(formatRows, registrationLines));
  return {
    plate,
    model,
    year,
    vin,
    registrationFormat: cell.registrationFormat,
    manufactureYearMonth: extractManufactureYearMonth(formatRows, registrationLines, cell)
  };
}

function isSupportedImage(type, bytes) {
  if (!ALLOWED.has(type) || bytes.length < 12) {
    return false;
  }

  if (type === 'image/jpeg') {
    return bytes[0] === 0xff &&
           bytes[1] === 0xd8;
  }

  if (type === 'image/png') {
    return bytes[0] === 0x89 &&
           bytes[1] === 0x50 &&
           bytes[2] === 0x4e &&
           bytes[3] === 0x47;
  }

  if (type === 'image/webp') {
    return String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
           String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
  }

  return false;
}

export function onRequestGet({ env } = {}) {
  const configured = !!(
    env?.GOOGLE_VISION_API_KEY &&
    env?.SUPABASE_URL &&
    env?.SUPABASE_PUBLISHABLE_KEY
  );

  return reply(200, {
    service: 'snote-vision-ocr',
    ok: true,
    configured,
    upload: 'POST /api/ocr'
  });
}

export async function onRequestPost(context) {
  const { request, env = {} } = context;
  const telemetry = createServiceTelemetry(context, { service: 'vision' });
  const respond = (status, body) => telemetry.finish(reply(status, body), { ok: body?.ok === true });
  telemetry.stage('validation');
  if (!sameOriginRequest(request)) return securityResponse('FORBIDDEN');
  const purposes = new URL(request.url).searchParams.getAll('purpose');
  const purpose = purposes.length === 0 ? 'registration' : purposes[0];
  if (purposes.length > 1 || !['registration', 'encar-price'].includes(purpose)) {
    return respond(400, { error: '지원하지 않는 이미지 인식 요청입니다.' });
  }
  const googleKey = String(
    env.GOOGLE_VISION_API_KEY || ''
  ).trim();

  const supaUrl = String(
    env.SUPABASE_URL || ''
  ).trim().replace(/\/$/, '');

  const supaKey = String(
    env.SUPABASE_PUBLISHABLE_KEY || ''
  ).trim();

  if (
    !googleKey ||
    !/^https:\/\/[\w-]+\.supabase\.co$/.test(supaUrl) ||
    !supaKey
  ) {
    return respond(503, {
      error: 'Cloudflare OCR 환경 변수가 설정되지 않았습니다.'
    });
  }

  const bearer = request.headers.get('authorization') || '';

  if (!/^Bearer\s+[A-Za-z0-9._-]{30,5000}$/i.test(bearer)) {
    return respond(401, {
      error: 'S-NOTE 로그인이 필요합니다.'
    });
  }

  const contentType = (
    request.headers.get('content-type') || ''
  ).split(';')[0].trim().toLowerCase();

  const declaredLength = request.headers.get('content-length');
  const length = Number(declaredLength || 0);

  if (!ALLOWED.has(contentType)) {
    return respond(415, {
      error: purpose === 'encar-price' ? 'JPG, PNG 또는 WEBP 캡처 이미지만 전송할 수 있습니다.' : 'JPG, PNG 또는 WEBP 등록증 이미지만 전송할 수 있습니다.'
    });
  }

  if ((declaredLength !== null && !/^\d+$/.test(declaredLength)) || length > MAX_IMAGE_BYTES) {
    return respond(413, {
      error: purpose === 'encar-price' ? 'Google OCR 캡처 파일은 6MB 이하로 선택해 주세요.' : 'Google OCR 등록증 파일은 6MB 이하로 선택해 주세요.'
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OCR_REQUEST_TIMEOUT_MS);
  const abort = () => controller.abort();
  request.signal?.addEventListener('abort', abort, { once: true });
  if (request.signal?.aborted) abort();
  try {
    telemetry.stage('auth');
    const h = {
      apikey: supaKey,
      Authorization: bearer
    };

    const auth = await fetch(
      supaUrl + '/auth/v1/user',
      {
        method: 'GET',
        headers: h, redirect: 'manual', signal: controller.signal
      }
    );

    if (!auth.ok) {
      return respond(401, {
        error: '로그인 세션이 만료되었습니다. 다시 로그인하세요.'
      });
    }

    const user = await upstreamJSON(auth, 64 * 1024);

    if (!/^[0-9a-f-]{36}$/i.test(user?.id || '')) {
      return respond(401, {
        error: '로그인 사용자 확인에 실패했습니다.'
      });
    }

    const memberURL = new URL(
      supaUrl + '/rest/v1/zc_members'
    );

    memberURL.searchParams.set('select', 'user_id');
    memberURL.searchParams.set('user_id', 'eq.' + user.id);
    memberURL.searchParams.set('active', 'eq.true');
    memberURL.searchParams.set('limit', '1');

    telemetry.stage('membership');
    const membership = await fetch(
      memberURL.toString(),
      {
        method: 'GET',
        headers: h, redirect: 'manual', signal: controller.signal
      }
    );

    if (!membership.ok) {
      return respond(403, {
        error: 'S-NOTE 직원 권한을 확인할 수 없습니다.'
      });
    }

    const members = await upstreamJSON(membership, 64 * 1024);

    if (!Array.isArray(members) || members.length < 1) {
      return respond(403, {
        error: '활성화된 S-NOTE 직원만 OCR을 사용할 수 있습니다.'
      });
    }

    telemetry.authorized({ userId: user.id });
    telemetry.stage('upload');
    const buffer = await readBoundedBytes(request, MAX_IMAGE_BYTES, { timeoutMs: OCR_UPLOAD_TIMEOUT_MS });
    telemetry.bytes({ requestBytes: buffer.byteLength });

    if (
      buffer.byteLength > MAX_IMAGE_BYTES ||
      buffer.byteLength === 0
    ) {
      return respond(413, {
        error: '6MB 이하의 이미지 파일을 선택하세요.'
      });
    }

    const image = new Uint8Array(buffer);

    if (!isSupportedImage(contentType, image)) {
      return respond(415, {
        error: '이미지 파일의 형식을 확인해 주세요.'
      });
    }

    let binary = '';

    for (
      let i = 0;
      i < image.length;
      i += 0x8000
    ) {
      binary += String.fromCharCode(
        ...image.subarray(i, i + 0x8000)
      );
    }

    const base64 = btoa(binary);

    telemetry.stage('provider');
    const google = await fetch(
      'https://vision.googleapis.com/v1/images:annotate?key=' +
      encodeURIComponent(googleKey),
      {
        method: 'POST', redirect: 'manual', signal: controller.signal,
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          requests: [{
            image: {
              content: base64
            },
            features: [{
              type: 'DOCUMENT_TEXT_DETECTION'
            }],
            imageContext: {
              languageHints: ['ko', 'en']
            }
          }]
        })
      }
    );

    if (!google.ok) {
      if (google.status === 429) {
        return respond(429, {
          error: 'Google OCR 요청 한도를 초과했습니다.'
        });
      }

      if (
        google.status === 403 ||
        google.status === 400 ||
        google.status === 401
      ) {
        return respond(502, {
          error: 'Google Vision API 키, API 제한 및 결제 설정을 확인하세요 (Google HTTP ' +
            google.status + ').'
        });
      }

      return respond(502, {
        error: 'Google Vision OCR 서버 응답 오류 (' +
          google.status + ').'
      });
    }

    telemetry.stage('parse');
    const data = await upstreamJSON(google, 4 * 1024 * 1024);
    const result = data?.responses?.[0];

    if (result?.error) {
      return respond(502, {
        error: 'Google Vision이 이미지를 처리하지 못했습니다.'
      });
    }

    const annotation = result?.fullTextAnnotation || {
      text: result?.textAnnotations?.[0]?.description || ''
    };
    if (purpose === 'encar-price') {
      const candidates = parseEncarPrice(annotation);
      telemetry.stage('complete');
      return respond(200, {
        ok: true,
        purpose: 'encar-price',
        engine: 'google-vision',
        candidates,
        requiresConfirmation: true
      });
    }
    const fields = parseDocument(annotation);
    // v2.365: additional registration fields. Existing six fields are untouched; owner data,
    // raw text and the annotation are never returned or logged.
    let extra, taxEvidence, cellCheck;
    try {
      ({ extra, taxEvidence, cellCheck } = extractRegistrationReport(annotation, fields, request.headers.get('X-Snote-Tax-Evidence') === '1'));
    } catch { extra = null; }
    // Only empty registrationFormat / year are filled, from values confirmed in their own cells.
    // Existing values are never changed; a fill is recorded in extra.meta.source.
    if (extra) {
      try { fillEmptyRegistrationFields(fields, extra); } catch { /* keep fields as parsed */ }
    }

    const zeroCheck=taxEvidence && payloadGlyphs(annotation,taxEvidence);
    let measureCheck;
    try { if(taxEvidence)measureCheck=measurementHints(annotation,taxEvidence); }catch{/* Optional. */}
    telemetry.stage('complete');
    return respond(200, {
      ok: true,
      fields,
      ...(measureCheck ? {measureCheck} : {}),
      ...(zeroCheck ? {zeroCheck} : {}),
      ...(cellCheck ? {cellCheck} : {}),
      ...(extra ? { extra } : {}),
      ...(taxEvidence ? { taxEvidence } : {}),
      engine: 'google-vision'
    });

  } catch (error) {
    if (error instanceof RequestSecurityError) return telemetry.finish(securityResponse(error.code), { ok: false });
    return respond(502, {
      error: 'OCR 연결 중 오류가 발생했습니다.'
    });
  } finally {
    clearTimeout(timer);
    request.signal?.removeEventListener('abort', abort);
  }
}
