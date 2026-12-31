// Return three small rectangles, never text or crops. This check is limited
// to the literal payload cell, and can only suggest a manual review.
import { registrationRows } from './registration-extract.mjs';

function rect(box, page) {
  const vertices = box?.vertices;
  if (!Array.isArray(vertices) || vertices.length !== 4) return null;
  const xs = vertices.map(v => v.x), ys = vertices.map(v => v.y);
  if (![...xs,...ys].every(Number.isInteger) || xs[0] >= xs[1] || ys[1] >= ys[2]) return null;
  const x = Math.min(...xs), y = Math.min(...ys), width = Math.max(...xs)-x, height = Math.max(...ys)-y;
  if (x<0 || y<0 || x+width>page.width || y+height>page.height || !width || !height) return null;
  return [x,y,width,height];
}

export function payloadGlyphs(annotation, taxEvidence) {
  try {
    if (annotation?.pages?.length !== 1 || taxEvidence?.maxPayloadKg !== null) return null;
    const [page] = annotation.pages;
    const {width,height} = page;
    if (![width,height].every(n=>Number.isInteger(n) && n>0 && n<=10000)) return null;
    const words = [];
    for (const block of page.blocks) for (const paragraph of block.paragraphs) for (const word of paragraph.words) {
      const box = rect(word.boundingBox,page);
      if (!box || words.length>=2500) return null;
      const [x,y,w,h] = box;
      words.push({x0:x,x1:x+w,cy:y+h/2,h,word,text:word.symbols.map(s=>s.text).join('')});
    }
    const rows = registrationRows(words);
    function after(label) {
      const hits = [];
      for (const row of rows) {
        const line = row.text.replace(/\s/g,'');
        if (!line.includes(label)) continue;
        if (hits.length) return null;
        if (/성명|주소|소유자|주민|법인|등록번호|차대번호|연락처|본거지/.test(line)
            || line.split(label).length !== 2) return null;
        for (let i=0; i<row.words.length; i++) {
          let text = '';
          for (let j=i; j<row.words.length && label.startsWith(text); j++) {
            const part = row.words[j];
            if (!(part.word.confidence>=0.75)) break;
            text += part.text;
            if (text !== label) continue;
            const value = row.words[j+1], next = row.words[j+2];
            if (!value || value.x0<part.x1 || value.x0-part.x1>10*part.h
                || (next && next.x0-value.x1<value.h)) return null;
            hits.push(value.word);
            break;
          }
        }
        if (!hits.length) return null;
      }
      return hits.length===1 ? hits[0] : null;
    }
    const target = after('최대적재량');
    if (target?.symbols.length!==3 || !/^[Oo]kg$/.test(target.symbols.map(s=>s.text).join(''))
        || !target.symbols.slice(1).every(s=>s.confidence>=.85)) return null;
    function digitBox(word,index) {
      const bounds=rect(word.boundingBox,page), box=rect(word.symbols[index].boundingBox,page);
      if (!box || !bounds) return null;
      const [x,y,w,h]=box, [wx,wy,ww,wh]=bounds;
      if (x<wx-2 || x+w>wx+ww+2 || y<wy-2 || y+h>wy+wh+2) return null;
      return box;
    }
    const references = [];
    for (const [label,date,pattern] of [
      ['제작연월',taxEvidence.manufactureYearMonth,/^20\d{2}[.\/-]\d{2}$/],
      ['최초등록일',taxEvidence.firstRegistrationDate,/^20\d{2}[.\/-]\d{2}[.\/-]\d{2}$/]
    ]) {
      const word = after(label);
      const text = word?.symbols.map(s=>s.text).join('') || '';
      const digit = word?.symbols[1];
      if (!pattern.test(text) || text.replace(/[.\/]/g,'-')!==date || !(word.confidence>=0.95)
          || digit?.text!=='0' || !(digit.confidence>=0.98)) return null;
      references.push(digitBox(word,1));
    }
    const box = digitBox(target,0);
    return box && references.every(Boolean) ? {width,height,target:box,references} : null;
  } catch { return null; }
}
