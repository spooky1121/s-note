// Registration-header OCR only. The input is the upright upper 30% derivative.
// Never return the document text, an address, or an unconfirmed plate candidate.
const REGIONS = '서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주';
const HANGUL = '가나다라마거너더러머버서어저고노도로모보소오조구누두루무부수우주아바사자배하허호';
const PLATE = new RegExp('^(?:(?:' + REGIONS + ')[0-9]{1,3}|[0-9]{2,3})[' + HANGUL + '][0-9]{4}$', 'u');
const PLATE_LIKE = new RegExp('^(?:(?:' + REGIONS + ')[0-9]{1,3}|[0-9]{2,3})[가-힣A-Za-z?？][0-9]{4}$', 'u');
const LABEL = /^(?:[0-9]{1,2})?자동차등록번호$/u;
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

function union(words) {
  const box = bounds(words.flatMap(word => [{ x: word.left, y: word.top }, { x: word.right, y: word.bottom }]));
  return { ...box, ids: new Set(words.flatMap(word => [...word.ids])), confidence: Math.min(...words.map(word => word.confidence)) };
}

function collect(annotation, width, height) {
  const page = annotation.pages[0], words = [];
  let nodes = 0, textSize = 0, count = 0, truncated = false;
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
        const points = polygon(raw.boundingBox, width, height);
        if (!text || !points) continue;
        const confidence = certainty({ ...raw, symbols });
        // A merged label/value word is only separable when actual character
        // boxes prove where the label ends and the right-hand value starts.
        const normalized = compactLabel(text), joined = /^(?:[0-9]{1,2})?자동차등록번호(.+)$/u.exec(normalized);
        if (joined && PLATE_LIKE.test(joined[1])) {
          const chars = [], geometry = [];
          for (const symbol of symbols) {
            const clean = compactLabel(symbol.text), positions = polygon(symbol.boundingBox, width, height);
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
  return { words, truncated };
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

function labelGroups(words) {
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
      if (LABEL.test(compactLabel(part.map(word => word.text).join('')))) groups.push(union(part));
    }
  }
  // Some labels wrap within their narrow cell. Only adjacent, left-aligned
  // label fragments may form this second geometry; no arbitrary text search.
  let verticalStarts = 0;
  for (const first of words) {
    const prefix = compactLabel(first.text).replace(/^[0-9]{1,2}/u, '');
    if (!prefix || !'자동차등록번호'.startsWith(prefix)) continue;
    if (++verticalStarts > 64) return []; // Ambiguous/dense input needs review.
    const part = [first];
    for (let depth = 0; depth < 3; depth++) {
      if (LABEL.test(compactLabel(part.map(word => word.text).join('')))) groups.push(union(part));
      const last = part.at(-1), next = words.filter(word => !part.includes(word) && word.top >= last.bottom - last.height * .2 && word.top - last.bottom <= last.height * .7 && Math.abs(word.left - first.left) <= Math.max(first.height, word.height) * .7).sort((a, b) => a.top - b.top || a.left - b.left)[0];
      if (!next) break;
      part.push(next);
    }
  }
  // A numbered label and its unnumbered sub-window are the same anchor.
  return groups.filter((group, index) => !groups.some((other, at) => at !== index && [...group.ids].every(id => other.ids.has(id)) && (other.ids.size > group.ids.size || at < index)));
}

export function extractScannerRegistration(annotation, dimensions = {}) {
  if (!annotation || !Array.isArray(annotation.pages) || annotation.pages.length !== 1) return review();
  const page = annotation.pages[0];
  const width = dimension(page?.width) || dimension(dimensions.width), height = dimension(page?.height) || dimension(dimensions.height);
  if (!page || !width || !height) return review();
  const source = collect(annotation, width, height);
  if (source.truncated) return review();
  const words = layout(source.words), labels = labelGroups(words);
  if (labels.length !== 1 || labels[0].confidence < MIN_LABEL_CONFIDENCE) return review();
  const label = labels[0], reach = Math.max(label.height * 10, width * .35);
  const row = words.filter(word => ![...word.ids].some(id => label.ids.has(id)) && word.left >= label.right - label.height * .2 && word.left - label.right <= reach && sameRow(label, word)).sort((a, b) => a.left - b.left);
  const boundary = row.findIndex(word => BOUNDARY.test(compactLabel(word.text)));
  const candidates = boundary < 0 ? row : row.slice(0, boundary);
  const matches = [];
  for (let start = 0; start < candidates.length; start++) for (let length = 1; length <= 8 && start + length <= candidates.length; length++) {
    const part = candidates.slice(start, start + length);
    if (part.some((word, index) => index && word.left - part[index - 1].right > Math.max(word.height * 2, width * .035))) break;
    const value = compactPlate(part.map(word => word.text).join(''));
    if (PLATE_LIKE.test(value)) matches.push({ value, start, end: start + length, confidence: Math.min(...part.map(word => word.confidence)) });
  }
  const longest = matches.filter(match => !matches.some(other => other !== match && other.start <= match.start && other.end >= match.end && other.end - other.start > match.end - match.start));
  if (longest.length !== 1 || longest[0].start !== 0 || !isRegistrationPlate(longest[0].value) || longest[0].confidence < MIN_VALUE_CONFIDENCE) return review();
  return { plate: longest[0].value, plateNeedsReview: false };
}

export function registrationFilename(createdAt, plate) {
  if (!isRegistrationPlate(plate) || typeof createdAt !== 'string' || !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|\+00:00)$/u.test(createdAt)) return null;
  const time = new Date(createdAt);
  if (!Number.isFinite(time.getTime()) || time.toISOString().slice(0, 10) !== createdAt.slice(0, 10)) return null;
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(time).map(part => [part.type, part.value]));
  if (!/^\d{4}$/u.test(parts.year)) return null;
  return '스캔-' + parts.year + parts.month + parts.day + '자동차등록증' + plate + '.jpg';
}
