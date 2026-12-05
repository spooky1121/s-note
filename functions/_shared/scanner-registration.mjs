// Strict registration-header OCR and explicitly classified transient draft OCR.
// Never return the document text, an address, or an unconfirmed plate candidate.
const REGIONS = '서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주';
const HANGUL = '가나다라마거너더러머버서어저고노도로모보소오조구누두루무부수우주아바사자배하허호';
const PLATE = new RegExp('^(?:(?:' + REGIONS + ')[0-9]{1,3}|[0-9]{2,3})[' + HANGUL + '][0-9]{4}$', 'u');
const PLATE_LIKE = new RegExp('^(?:(?:' + REGIONS + ')[0-9]{1,3}|[0-9]{2,3})[가-힣A-Za-z?？][0-9]{4}$', 'u');
function labelRules(names) {
  const alternatives = names.join('|');
  return Object.freeze({ names: Object.freeze(names), label: new RegExp('^(?:[0-9]{1,2})?(?:' + alternatives + ')$', 'u'), joined: new RegExp('^(?:[0-9]{1,2})?(?:' + alternatives + ')(.+)$', 'u') });
}
const REGISTRATION_RULES = labelRules(['자동차등록번호']);
const PERFORMANCE_RULES = labelRules(['자동차등록번호', '차량번호', '등록번호']);
const BOUNDARY = /^(?:[0-9]{1,2})?(?:차명|차대번호|자동차의종류|자동차종류|차종|소유자|성명|주소|사용본거지|용도|원동기형식|원동기의형식|형식및모델연도|형식및모델년도|형식|모델연도|모델년도|최초등록일|최초등록일자|등록일|등록일자|비고)$/u;
const MAX_NODES = 16000, MAX_WORDS = 4096, MAX_TEXT = 32000;
const MIN_LABEL_CONFIDENCE = .7, MIN_VALUE_CONFIDENCE = .85;
const review = () => ({ plate: null, plateNeedsReview: true });
const compactLabel = value => value.normalize('NFKC').replace(/[\s\p{P}\p{Z}\p{Cf}]/gu, '');
const compactPlate = value => value.normalize('NFKC').replace(/[\s\p{Z}\p{Cf}\-‐‑‒–—]/gu, '');
const dimension = value => Number.isFinite(value) && value > 0 && value <= 100000 ? value : 0;

export function isRegistrationPlate(value) {
  return typeof value === 'string' && value.length <= 24 && PLATE.test(value);
}

function certainty(raw) {
  const scores = [];
  if (raw.confidence !== undefined) {
    if (typeof raw.confidence !== 'number' || !Number.isFinite(raw.confidence) || raw.confidence < 0 || raw.confidence > 1) return 0;
    scores.push(raw.confidence);
  }
  for (const symbol of raw.symbols || []) {
    if (symbol?.confidence === undefined) continue;
    if (typeof symbol.confidence !== 'number' || !Number.isFinite(symbol.confidence) || symbol.confidence < 0 || symbol.confidence > 1) return 0;
    scores.push(symbol.confidence);
  }
  return scores.length ? Math.min(...scores) : 0;
}

function polygon(box, width, height) {
  const normalized = !Array.isArray(box?.vertices) && Array.isArray(box?.normalizedVertices);
  const vertices = normalized ? box.normalizedVertices : box?.vertices;
  if (!Array.isArray(vertices) || vertices.length !== 4) return null;
  const points = [];
  for (const vertex of vertices) {
    if (!vertex || typeof vertex !== 'object') return null;
    let x = vertex.x === undefined ? 0 : vertex.x, y = vertex.y === undefined ? 0 : vertex.y;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (normalized) { x *= width; y *= height; }
    if (x < -width * .03 || y < -height * .03 || x > width * 1.03 || y > height * 1.03) return null;
    points.push({ x, y });
  }
  if (Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y) < 1 || Math.hypot(points[3].x - points[0].x, points[3].y - points[0].y) < 1) return null;
  return points;
}

function bounds(points) {
  const left = Math.min(...points.map(p => p.x)), right = Math.max(...points.map(p => p.x));
  const top = Math.min(...points.map(p => p.y)), bottom = Math.max(...points.map(p => p.y));
  return { left, right, top, bottom, height: Math.max(1, bottom - top), middle: (top + bottom) / 2 };
}

function rotatePoint(point, rotation, width, height) {
  if (rotation === 90) return { x: height - point.y, y: point.x };
  if (rotation === 180) return { x: width - point.x, y: height - point.y };
  if (rotation === 270) return { x: point.y, y: width - point.x };
  return { x: point.x, y: point.y };
}

function union(words) {
  const box = bounds(words.flatMap(word => [{ x: word.left, y: word.top }, { x: word.right, y: word.bottom }]));
  return { ...box, ids: new Set(words.flatMap(word => [...word.ids])), confidence: Math.min(...words.map(word => word.confidence)) };
}

function collect(annotation, width, height, rules, rotation, headerFraction) {
  const page = annotation.pages[0], words = [];
  const uprightHeight = rotation % 180 ? width : height, headerHeight = Math.ceil(uprightHeight * headerFraction);
  let nodes = 0, textSize = 0, count = 0, truncated = false, invalidGeometry = false;
  const visit = () => { if (++nodes > MAX_NODES) { truncated = true; return false; } return true; };
  outer: for (const block of Array.isArray(page.blocks) ? page.blocks : []) {
    if (!visit()) break;
    for (const paragraph of Array.isArray(block?.paragraphs) ? block.paragraphs : []) {
      if (!visit()) break outer;
      for (const raw of Array.isArray(paragraph?.words) ? paragraph.words : []) {
        if (!visit() || ++count > MAX_WORDS) { truncated = true; break outer; }
        if (!Array.isArray(raw?.symbols)) continue;
        let text = '';
        const symbols = [];
        for (const symbol of raw.symbols) {
          if (!visit()) break outer;
          if (typeof symbol?.text !== 'string') continue;
          if (symbol.text.length > 8 || text.length + symbol.text.length > 256) { truncated = true; break outer; }
          text += symbol.text;
          symbols.push(symbol);
        }
        textSize += text.length;
        if (textSize > MAX_TEXT) { truncated = true; break outer; }
        const originalPoints = polygon(raw.boundingBox, width, height);
        const points = originalPoints?.map(point => rotatePoint(point, rotation, width, height));
        if (!text) continue;
        if (!points) { invalidGeometry = true; continue; }
        // Full-image registration OCR may see the document body, but it can
        // only supply words that the upright upper-30% derivative contains.
        // A word crossing the physical crop boundary is not a safe candidate.
        if (headerFraction < 1 && bounds(points).bottom > headerHeight) continue;
        const confidence = certainty({ ...raw, symbols });
        // A merged label/value word is only separable when actual character
        // boxes prove where the label ends and the right-hand value starts.
        const normalized = compactLabel(text), joined = rules.joined.exec(normalized);
        if (joined && PLATE_LIKE.test(joined[1])) {
          const chars = [], geometry = [];
          for (const symbol of symbols) {
            const clean = compactLabel(symbol.text), sourcePositions = polygon(symbol.boundingBox, width, height), positions = sourcePositions?.map(point => rotatePoint(point, rotation, width, height));
            for (const char of clean) { chars.push(char); geometry.push(positions); }
          }
          const cut = chars.join('').length - joined[1].length;
          if (cut > 0 && chars.join('') === normalized && geometry.every(Boolean)) {
            words.push({ text: chars.slice(0, cut).join(''), points: geometry.slice(0, cut).flat(), confidence, source: count + ':label' });
            words.push({ text: chars.slice(cut).join(''), points: geometry.slice(cut).flat(), confidence, source: count + ':value' });
            continue;
          }
        }
        words.push({ text, points, confidence, source: String(count) });
      }
    }
  }
  return { words, truncated, invalidGeometry };
}

function layout(words) {
  const angles = [];
  for (const word of words) {
    if (word.confidence < MIN_LABEL_CONFIDENCE || compactLabel(word.text).length < 2 || word.points.length !== 4) continue;
    const [a, b] = word.points, edge = Math.hypot(b.x - a.x, b.y - a.y);
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    if (edge > 15 && Math.abs(angle) <= Math.PI / 12) angles.push(angle);
  }
  angles.sort((a, b) => a - b);
  const angle = angles.length ? angles[Math.floor(angles.length / 2)] : 0;
  const cos = Math.cos(angle), sin = Math.sin(angle), output = [], seen = new Set();
  for (const word of words) {
    const points = word.points.map(({ x, y }) => ({ x: x * cos + y * sin, y: -x * sin + y * cos }));
    const box = bounds(points), key = [word.text, ...[box.left, box.top, box.right, box.bottom].map(Math.round)].join(':');
    if (seen.has(key)) continue;
    seen.add(key);
    output.push({ ...box, text: word.text, confidence: word.confidence, ids: new Set([word.source]) });
  }
  return output;
}

function sameRow(a, b) {
  const overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return overlap >= Math.min(a.height, b.height) * .45 || Math.abs(a.middle - b.middle) <= Math.max(a.height, b.height) * .4;
}

function compoundAlias(part, words, rules) {
  if (rules.names.length === 1) return false;
  const name = compactLabel(part.map(word => word.text).join('')).replace(/^[0-9]{1,2}/u, '');
  if (name !== '차량번호' && name !== '등록번호') return false;
  const first = part[0];
  // A short alias is not an independent label when OCR split a longer field
  // such as 사업자 등록번호 into touching fragments. The longer recognized
  // 자동차 + 등록번호 group still qualifies as its own complete label.
  return words.some(word => !part.includes(word) && /\p{L}$/u.test(compactLabel(word.text)) && (
    sameRow(first, word) && word.right <= first.left + first.height * .2 && first.left - word.right <= Math.max(first.height, word.height) * 2 ||
    word.bottom <= first.top + first.height * .2 && first.top - word.bottom <= Math.max(first.height, word.height) * .7 && Math.abs(word.left - first.left) <= Math.max(first.height, word.height) * .7
  ));
}

function labelGroups(words, rules) {
  const groups = [];
  const lines = [];
  for (const word of [...words].sort((a, b) => a.middle - b.middle || a.left - b.left)) {
    const line = lines.find(line => sameRow(line[0], word));
    if (line) line.push(word); else lines.push([word]);
  }
  for (const line of lines) {
    line.sort((a, b) => a.left - b.left);
    for (let start = 0; start < line.length; start++) for (let length = 1; length <= 8 && start + length <= line.length; length++) {
      const part = line.slice(start, start + length);
      if (part.some((word, index) => index && word.left - part[index - 1].right > Math.max(word.height, part[index - 1].height) * 2)) break;
      if (rules.label.test(compactLabel(part.map(word => word.text).join(''))) && !compoundAlias(part, words, rules)) groups.push(union(part));
    }
  }
  // Some labels wrap within their narrow cell. Only adjacent, left-aligned
  // label fragments may form this second geometry; no arbitrary text search.
  let verticalStarts = 0;
  for (const first of words) {
    const prefix = compactLabel(first.text).replace(/^[0-9]{1,2}/u, '');
    if (!prefix || !rules.names.some(name => name.startsWith(prefix))) continue;
    if (++verticalStarts > 64) return []; // Ambiguous/dense input needs review.
    const part = [first];
    for (let depth = 0; depth < 3; depth++) {
      if (rules.label.test(compactLabel(part.map(word => word.text).join(''))) && !compoundAlias(part, words, rules)) groups.push(union(part));
      const last = part.at(-1), next = words.filter(word => !part.includes(word) && word.top >= last.bottom - last.height * .2 && word.top - last.bottom <= last.height * .7 && Math.abs(word.left - first.left) <= Math.max(first.height, word.height) * .7).sort((a, b) => a.top - b.top || a.left - b.left)[0];
      if (!next) break;
      part.push(next);
    }
  }
  // A numbered label and its unnumbered sub-window are the same anchor.
  return groups.filter((group, index) => !groups.some((other, at) => at !== index && [...group.ids].every(id => other.ids.has(id)) && (other.ids.size > group.ids.size || at < index)));
}

function extractAnchoredPlate(annotation, dimensions, rules, rotation, headerFraction) {
  if (!annotation || !Array.isArray(annotation.pages) || annotation.pages.length !== 1) return review();
  const page = annotation.pages[0];
  const width = dimension(page?.width) || dimension(dimensions.width), height = dimension(page?.height) || dimension(dimensions.height);
  if (!page || !width || !height) return review();
  const source = collect(annotation, width, height, rules, rotation, headerFraction);
  if (source.truncated) return review();
  const words = layout(source.words), labels = labelGroups(words, rules);
  if (labels.length !== 1 || labels[0].confidence < MIN_LABEL_CONFIDENCE) return review();
  const uprightWidth = rotation % 180 ? height : width, label = labels[0], reach = Math.max(label.height * 10, uprightWidth * .35);
  const row = words.filter(word => ![...word.ids].some(id => label.ids.has(id)) && word.left >= label.right - label.height * .2 && word.left - label.right <= reach && sameRow(label, word)).sort((a, b) => a.left - b.left);
  const boundary = row.findIndex(word => BOUNDARY.test(compactLabel(word.text)));
  const candidates = boundary < 0 ? row : row.slice(0, boundary);
  const matches = [];
  for (let start = 0; start < candidates.length; start++) for (let length = 1; length <= 8 && start + length <= candidates.length; length++) {
    const part = candidates.slice(start, start + length);
    if (part.some((word, index) => index && word.left - part[index - 1].right > Math.max(word.height * 2, uprightWidth * .035))) break;
    const value = compactPlate(part.map(word => word.text).join(''));
    if (PLATE_LIKE.test(value)) matches.push({ value, start, end: start + length, confidence: Math.min(...part.map(word => word.confidence)) });
  }
  const longest = matches.filter(match => !matches.some(other => other !== match && other.start <= match.start && other.end >= match.end && other.end - other.start > match.end - match.start));
  if (longest.length !== 1 || longest[0].start !== 0 || !isRegistrationPlate(longest[0].value) || longest[0].confidence < MIN_VALUE_CONFIDENCE) return review();
  return { plate: longest[0].value, plateNeedsReview: false };
}

// The durable registration endpoint keeps its original contract: an already
// upright upper-30% crop, and only the exact 자동차등록번호 field label.
export function extractScannerRegistration(annotation, dimensions = {}) {
  return extractAnchoredPlate(annotation, dimensions, REGISTRATION_RULES, 0, 1);
}

// Transient draft OCR is explicitly typed by the server's document classifier.
// rotation is the clockwise correction from original image to upright canvas.
// Performance sheets may put their anchored plate anywhere on the page; an
// unknown/unclassified document never gains their wider label vocabulary.
export function extractScannerDocumentPlate(annotation, dimensions = {}, options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) return review();
  const { documentType, scope, rotation = 0 } = options;
  if (!['registration', 'performance-1', 'performance-2'].includes(documentType) || !['full-page', 'upper30-crop'].includes(scope) || ![0, 90, 180, 270].includes(rotation) || scope === 'upper30-crop' && rotation !== 0) return review();
  const rules = documentType === 'registration' ? REGISTRATION_RULES : PERFORMANCE_RULES;
  return extractAnchoredPlate(annotation, dimensions, rules, rotation, scope === 'full-page' && documentType === 'registration' ? .3 : 1);
}

// A failed own-plate reading is not proof that a page contains no plate.
// Pairing may fill a genuinely absent field, never an unreadable/conflicting one.
// The raw-text checks are negative evidence only and never extract a plate.
export function scannerDocumentPlateIsMissing(annotation, dimensions = {}, options = {}) {
  if (!options || options.documentType !== 'performance-2' || options.scope !== 'full-page' || ![0, 90, 180, 270].includes(options.rotation ?? 0) || !annotation || !Array.isArray(annotation.pages) || annotation.pages.length !== 1) return false;
  const page = annotation.pages[0], width = dimension(page?.width) || dimension(dimensions.width), height = dimension(page?.height) || dimension(dimensions.height);
  if (!page || !width || !height) return false;
  const source = collect(annotation, width, height, PERFORMANCE_RULES, options.rotation ?? 0, 1);
  if (source.truncated || source.invalidGeometry || !source.words.length || labelGroups(layout(source.words), PERFORMANCE_RULES).length) return false;
  const plateMention = text => {
    // Collapse separators first, then use only bounded groups. OCR may split
    // individual plate characters; low-confidence/question-mark values are
    // negative evidence too, without an unbounded backtracking expression.
    const visible = text.normalize('NFKC').replace(/[\s\p{P}\p{Z}\p{Cf}]/gu, char => char === '?' ? '?' : ' ').replace(/ +/gu, ' ');
    return /(?<![0-9])(?:[0-9] ?){1,3}[가-힣A-Za-z?] ?(?:[0-9] ?){3}[0-9](?![0-9])/u.test(visible);
  };
  const fieldMention = (text, shortLabels = true) => {
    const compact = compactLabel(text);
    if (compact.includes('자동차등록번호') || compact.includes('차량번호')) return true;
    return shortLabels && text.split(/[\r\n|]/u).some(line => /^(?:[0-9]{1,2})?등록번호/u.test(compactLabel(line)));
  };
  const structured = source.words.map(word => word.text).join('\n');
  // Structured short aliases use their geometry above, which distinguishes a
  // split 사업자 + 등록번호 field from the vehicle's own registration field.
  if (structured.length > MAX_TEXT || plateMention(structured) || fieldMention(structured, false)) return false;
  if (annotation.text !== undefined) {
    if (typeof annotation.text !== 'string' || annotation.text.length > MAX_TEXT) return false;
    if (plateMention(annotation.text) || fieldMention(annotation.text)) return false;
  }
  return true;
}

export function registrationFilename(createdAt, plate) {
  if (!isRegistrationPlate(plate) || typeof createdAt !== 'string' || !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|\+00:00)$/u.test(createdAt)) return null;
  const time = new Date(createdAt);
  if (!Number.isFinite(time.getTime()) || time.toISOString().slice(0, 10) !== createdAt.slice(0, 10)) return null;
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(time).map(part => [part.type, part.value]));
  if (!/^\d{4}$/u.test(parts.year)) return null;
  return '스캔-' + parts.year + parts.month + parts.day + '자동차등록증' + plate + '.jpg';
}

// Display/download names use the immutable scan date in Korea and retain the
// original MIME extension; inbox bytes and original upload ACKs stay unchanged.
export function scannerDocumentFilename(createdAt, plate, documentType, mimeType) {
  const legacy = registrationFilename(createdAt, plate);
  const prefix = { registration: '자동차등록증', 'performance-1': '성능기록부 1장', 'performance-2': '성능기록부 2장' }[documentType];
  const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[mimeType];
  if (!legacy || !prefix || !extension) return null;
  const stamp = legacy.slice(3, 11);
  return prefix + plate + '(스캔' + stamp.slice(0, 4) + '-' + stamp.slice(4, 6) + '-' + stamp.slice(6, 8) + ').' + extension;
}
