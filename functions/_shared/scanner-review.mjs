import { analyzeScannerDocument } from './scanner-ocr.mjs';
import { isRegistrationPlate } from './scanner-registration.mjs';

const vinPattern = /^[A-HJ-NPR-Z0-9]{17}$/;
const clean = value => String(value || '').normalize('NFKC').toUpperCase().replace(/[\s:\-‐–·.]/gu, '');
const fronts = {performanceBack:'performance', terms:'insurance'};
const keyOf = page => page.source + '/' + page.number;

// Only keep vehicle identifiers and the document class. The original annotation
// and non-vehicle fields must never cross this boundary.
export function extractReview(annotation) {
  // Apply the existing scanner geometry correction to OCR boxes, never pixels.
  const header = analyzeScannerDocument(annotation);
  const words = [];
  for (const p of annotation.pages || []) for (const b of p.blocks || [])
    for (const para of b.paragraphs || []) for (const w of para.words || []) {
      const text = clean(w.symbols?.map(x=>x.text).join(''));
      if (!text) continue;
      const scores = [w.confidence,...(w.symbols || []).map(s=>s.confidence)].filter(Number.isFinite);
      words.push({text, confidence:scores.length ? Math.min(...scores) : 0});
    }
  // Vision returns logical reading order even for a rotated page.
  const all = words.length ? words.map(w=>w.text).join('') : clean(annotation.text);
  const back = header.documentType==='performance-2' && /서명|날인/.test(all) || /자동차기타정보|점검장면촬영사진|점검장면사진/.test(all) ||
    (/점검자.{0,12}(서명|날인)/.test(all) && /매수인.{0,12}(서명|날인)/.test(all));
  const insurance = /성능.{0,10}점검.{0,8}책임보험/.test(all);
  const terms = /보험약관|보상하지(아니)?하는손해|보상하지않는손해|보통약관|특별약관/.test(all);
  const front = header.documentType==='performance-1' || /성능.{0,6}상태점검기록부|자동차종합상태/.test(all);
  const reg = header.documentType==='registration' || /자동차등록증/.test(all) && /최초등록|제원관리|자동차등록번호/.test(all);
  const receipt = /차량인수증|자동차인수증|인수확인증/.test(all) || all.startsWith('인수증');
  const policies = insurance && /가입확인서|보험확인서|보험증명서|보험증권/.test(all);
  const kind = receipt ? 'receipt' : back ? 'performanceBack' : policies ? 'insurance'
    : terms && /보험|보상/.test(all) ? 'terms' : reg ? 'registration' : front ? 'performance' : 'other';
  const compact = words.map(w=>w.text).join('');
  const boundaries=new Set();
  const score = [];
  for(const w of words){boundaries.add(score.length);for(let i=0;i<w.text.length;i++) score.push(w.confidence);}
  const strong = (i,n) => score.length>=i+n && score.slice(i,i+n).every(c=>c>=0.85);
  const plates = new Set(), vins = new Set();
  let uncertain = !compact || annotation.pages?.length!==1 || (back && /자동차종합상태/.test(all)) || (reg && front) || (receipt && back);
  const plateRe = /(?:(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)\d{1,3}|\d{2,3})[가-힣]\d{4}/gu;
  for (const m of all.matchAll(plateRe)) {
    if (!isRegistrationPlate(m[0])) continue;
    if (/\d/.test(all[m.index-1]||'')&&!boundaries.has(m.index) ||
        /\d/.test(all[m.index+m[0].length]||'')&&!boundaries.has(m.index+m[0].length)) {uncertain=true;continue;}
    if (!strong(m.index,m[0].length)) {
      // A blurred plate in the photo is not a positive ID. A different
      // readable value, even if faint, still vetoes an adjacent match.
      if (!fronts[kind]) uncertain = true;
    }
    plates.add(m[0]);
  }
  for (const m of all.matchAll(/(?:자동차등록번호|차량번호|차량등록번호|차대번호(?:\(VIN\))?|VIN)/g)) {
    const start=m.index+m[0].length, part=all.slice(start,start+30);
    if (/차대번호|VIN/.test(m[0])) {
      const v=part.slice(0,17);
      if (!vinPattern.test(v) || !/[A-Z]/.test(v) || !/\d/.test(v) || !boundaries.has(start+17) && /^[A-Z0-9]/.test(part[17]||'') || !strong(start,17)) uncertain=true;
      else vins.add(v);
    } else if (![...plates].some(p=>part.startsWith(p))) uncertain=true;
  }
  // Also detect a clearly delimited unlabelled VIN and conflicts.
  for(const m of all.matchAll(/(?<![A-Z0-9])[A-HJ-NPR-Z0-9]{17}(?![A-Z0-9])/g)) {
    if (!/[A-Z]/.test(m[0]) || !/\d/.test(m[0])) continue;
    if (strong(m.index,17)) vins.add(m[0]); else uncertain=true;
  }
  if (plates.size>1 || vins.size>1) uncertain=true;
  return {kind,plate:plates.size===1?[...plates][0]:'',vin:vins.size===1?[...vins][0]:'',uncertain};
}

function direct(p,cars) {
  const review = reason=>({state:'review',reason});
  if (p.uncertain || p.kind==='other') return review('문서 또는 번호 불확실');
  if (!p.plate && !p.vin) return review('차량 식별자 없음');
  let car;
  for (const k of ['plate','vin']) if (p[k]) {
    const matches=cars.filter(c=>clean(c[k])===p[k]);
    if(matches.length!==1) return review(matches.length?'같은 번호 여러 대':'회사 차량과 불일치');
    if(car && car!==matches[0]) return review('차량번호와 VIN 충돌');
    car=matches[0];
  }
  if(!car?.id || cars.filter(c=>c.id===car.id).length!==1) return review('차량 ID 중복');
  return {state:'match',reason:p.plate && p.vin?'차량번호와 VIN 일치':p.plate?'차량번호 일치':'VIN 일치',car};
}

export function classifyReview(pages,cars,unordered=[]) {
  const at=new Map(pages.map(p=>[keyOf(p),p])), seen=new Map();
  for(const p of pages) seen.set(p.hash,(seen.get(p.hash)||0)+1);
  return pages.map(p=>{
    const type=fronts[p.kind];
    let result=direct(p,cars);
    if(type) {
      const adjacent=[-1,1].map(i=>at.get(p.source+'/'+(p.number+i))).filter(q=>q?.kind===type);
      const f=adjacent[0], car=f && direct(f,cars).car;
      const contested=f && [-1,1].filter(i=>at.get(f.source+'/'+(f.number+i))?.kind===p.kind).length>1;
      const needed={state:'review'};
      if(!p.ordered || unordered.includes(p.source)) result={...needed,reason:'낱장 · 순서 추정 안 함'};
      else if(adjacent.length!==1 || !car || contested || f.assigned && f.assigned!==car.id)
        result={...needed,reason:adjacent.length || contested?'인접 문서 관계 불분명':'바로 옆 앞장 없음'};
      else if(p.uncertain || p.plate && p.plate!==clean(car.plate) || p.vin && p.vin!==clean(car.vin))
        result={...needed,reason:'번호 불확실 또는 앞장과 충돌'};
      else result={state:'order',car,anchor:keyOf(f),reason:(f.number<p.number?'이전':'다음')+' 페이지의 '+(type==='insurance'?'보험 확인서':'성능지 앞장')};
    }
    const duplicate=!!p.duplicate || seen.get(p.hash)>1;
    return {...p,...result,key:keyOf(p),duplicate};
  });
}

export function prepareReview(pages,cars,unordered,choices) {
  const rows=classifyReview(pages,cars,unordered), selected=new Map();
  const conflict=()=>{throw Object.assign(Error('CONFLICT'),{code:'CONFLICT'});};
  if(!Array.isArray(choices)||!choices.length||choices.length>250) conflict();
  for(const choice of choices) {
    const p=rows.find(r=>r.key===choice?.key);
    const car=cars.find(c=>c.id===choice?.id && c.owner===choice.owner);
    if(!p||p.assigned||selected.has(p.key)||p.hash!==choice.hash||!car||!car.id||
      cars.filter(c=>c.id===car.id).length!==1||car.plate!==choice.plate||car.vin!==choice.vin) conflict();
    if(choice.manual!==true && (p.duplicate||p.car!==car)) conflict();
    selected.set(p.key,{source:p.source,number:p.number,hash:p.hash,car,method:choice.manual===true?'manual':p.state,anchor:p.anchor});
  }
  for(const item of selected.values()) if(item.method==='order') {
    const f=selected.get(item.anchor);
    if(f?f.car!==item.car:rows.find(r=>r.key===item.anchor)?.assigned!==item.car.id) conflict();
  }
  return [...selected.values()];
}
