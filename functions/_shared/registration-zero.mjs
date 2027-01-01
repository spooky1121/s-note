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
// Only send bounded, anchored measurement hints back to the originating
// browser. A remote hint alone can never become a tax value.
export function measurementHints(annotation,evidence){
  if(!evidence||evidence.conflicts?.length||!evidence.model||!evidence.registrationFormat||
     !evidence.grossWeightKg||evidence.seatingCapacity!=null&&evidence.maxPayloadKg!=null||
     annotation?.pages?.length!==1)return null;
  const [page]=annotation.pages;
  if(![page?.width,page?.height].every(n=>Number.isInteger(n)&&n>0&&n<=10000))return null;
  const words=[];
  for(const b of page.blocks||[])for(const p of b.paragraphs||[])for(const word of p.words||[]){
    const box=rect(word.boundingBox,page);
    if(!box||!Array.isArray(word.symbols)||words.length>=1800)return null;
    const [x,y,w,h]=box;
    words.push({x0:x,x1:x+w,cy:y+h/2,h,word,text:word.symbols.map(s=>s.text).join('')});
  }
  const rows=registrationRows(words);
  const hits=rows.filter(r=>/승차정원|최대적재량/u.test(r.text.replace(/\s/g,'')));
  if(hits.length!==1)return null;
  const row=hits[0],unit=row.words.find(w=>w.text==='명'),load=row.words.at(-1);
  if(!unit||!load||!/^([Oo]?kg)$/i.test(load.text)||!(load.word.confidence>=.75))return null;
  const label=row.text.replace(/\s/g,'');
  if(!/^[①-⑳0-9]{0,2}승차정원\d{0,2}명[①-⑳0-9]{0,2}최대적재량[Oo]?kg$/u.test(label)||
     !(unit.word.confidence>=.7)||row.words.some(w=>/[가-힣]{2}/u.test(w.text)&&!(w.word.confidence>=.88)))return null;
  const h=unit.h;
  if(h<12||h>140||Math.abs(load.cy-unit.cy)>h*.45||load.x0-unit.x0<7*h||load.x0-unit.x0>25*h)return null;
  const hints={width:page.width,height:page.height};
  if(evidence.maxPayloadKg==null&&/^[Oo]kg$/.test(load.text)&&load.word.symbols.length===3&&
     load.word.symbols.slice(1).every(s=>s.confidence>=.8)){
    const box=rect(load.word.symbols[0].boundingBox,page);
    if(box&&box[0]>=load.x0-2&&box[0]+box[2]<=load.x1&&
        box[1]>=load.cy-load.h/2-2&&box[1]+box[3]<=load.cy+load.h/2+2&&
        box[2]<=h&&box[3]>=h*.65&&box[3]<=h*1.35)
      hints.maxPayloadKg={box,value:0};
  }
  // Two offset numbers must occupy the spaces just before the units,
  // move together, and be the only numbers on their own adjacent line.
  const nearby=rows.filter(r=>r!==row&&Math.abs(r.cy-unit.cy)<=1.1*h);
  if(nearby.length===1&&nearby[0].words.length===2&&/승차정원명/u.test(label)&&load.text==='kg'){
    const [a,b]=nearby[0].words;
    const aligned=(w,u)=>w.x1<=u.x0&&u.x0-w.x1<2.5*h&&w.h>=h*.55&&w.h<=h*1.25;
    if(/^[1-9]\d?$/.test(a.text)&&Number(a.text)<=60&&/^(?:0|[1-9]\d{0,4})$/.test(b.text)&&
       Number(b.text)<evidence.grossWeightKg&&a.word.confidence>=.92&&b.word.confidence>=(b.text==='0' ? .75 : .94)&&
       aligned(a,unit)&&aligned(b,load)&&Math.abs(a.cy-b.cy)<h*.25){
      for(const [key,w] of [['seatingCapacity',a],['maxPayloadKg',b]]){
        if(evidence[key]!=null&&evidence[key]!==Number(w.text))return null;
        if(evidence[key]==null)hints[key]={box:rect(w.word.boundingBox,page),value:Number(w.text)};
      }
    }
  }
  return hints.seatingCapacity||hints.maxPayloadKg?hints:null;
}
