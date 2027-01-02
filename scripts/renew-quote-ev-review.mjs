// Run only after checking the current rule, amendments and Annex 5 manually.
// node scripts/renew-quote-ev-review.mjs --xlsx '/path/별표5.xlsx' --confirm-current-notice-and-annex
import {readFile, writeFile, rename, rm} from 'node:fs/promises';
import {createHash, randomUUID} from 'node:crypto';
import manifest from '../assets/quote-rules/manifest.mjs';
import {EV_QUOTE_LIST as list} from '../assets/quote-ev-tax.mjs';

const assets = new URL('../assets/',import.meta.url);
const target = new URL('quote-rules/ev-renewal.json',assets);
const notice = '2026-160', effectiveFrom = '2026-12-18';
const source = 'https://www.law.go.kr/LSW/admRulInfoR.do?admRulSeq=2100000289946';
const title = '환경친화적자동차의요건등에관한규정';
const current = new URL('/행정규칙/'+title,source);
const officialSha256 = 'c43593a5ba28eb787181686a9bdbbcda2f80277a5df463d77ac0fdad9ef7e58d';
const ecoVersion = 'ec215e99a11564f4a2b9ef12d80d1548a623fa2bbdb44dc804aba9975b53065b';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const kst = ms => new Date(ms+9*3600000).toISOString().slice(0,10);
function requireCheck(ok,message){if(!ok) throw Error(message);}

// A historical permalink is not evidence that the notice is still current.
// Check the undated title route independently and reject ambiguous revisions.
async function lawPage(url){
  const pages = [];
  for(let hop=0;hop<5;hop++){
    requireCheck(url.origin===current.origin && !url.username && !url.password,'법제처 공식 주소 불일치');
    const res = await fetch(url,{redirect:'manual',cache:'no-store',
      headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(20000)});
    const when = Date.parse(res.headers.get('date'));
    requireCheck(Number.isFinite(when) && kst(Date.now())===kst(when) && Math.abs(Date.now()-when)<900000,'법제처 당일 응답 확인 실패');
    pages.push(url.href);
    if([301,302,303,307,308].includes(res.status)){
      const link=res.headers.get('location');
      requireCheck(link,'법제처 이동 주소 누락');
      url = new URL(link,url);
      continue;
    }
    requireCheck(res.status===200 && /^text\/html\b/i.test(res.headers.get('content-type')),'법제처 문서 다운로드 실패');
    const html=await res.text();
    requireCheck(html.length && html.length<5000000,'법제처 본문 누락 또는 크기 오류');
    // The title shortcut may return the ministry document in a frame.
    const frame = [...html.matchAll(/<(?:i?frame)\b[^>]*?\bsrc=["']([^"']*admRulSeq=\d+[^"']*)["']/ig)];
    if(frame.length){
      requireCheck(frame.length===1 && !html.includes('[시행'),'현행 문서 경로가 명확하지 않습니다.');
      url=new URL(frame[0][1].replaceAll('&amp;','&'),url);
      continue;
    }
    if(pages.length===1&&url.href===current.href){
      checkedTitlePage(html);
      url=new URL(source);
      continue;
    }
    const ids=pages.flatMap(page=>new URL(page).searchParams.getAll('admRulSeq'));
    requireCheck(ids.length && ids.every(id=>id==='2100000289946'),'현행 고시 변경 또는 버전 확인 실패');
    return html;
  }
  throw Error('법제처 이동 횟수 초과');
}

// The undated route also serves an HTML shell. Its desktop, mobile and
// print headings must agree. Only follow the pinned official permalink
// after independently checking both revision keys and the publication data.
function checkedTitlePage(html){
  const clean=html.replace(/<!--[\s\S]*?-->|<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,'');
  const fields=new Map();
  const expected={
    admRulSeq:'2100000289946',frm_admRulSeq:'2100000289946',admRulId:'41919',
    prmlNo:notice,prmlYd:'20261218',efYd:'20261218'
  };
  for(const [tag] of clean.matchAll(/<input\b[^>]*>/gi)){
    const parts=[...tag.matchAll(/\s(id|name|type|value)\s*=\s*"([^"]*)"/gi)];
    const attrs=Object.fromEntries(parts.map(([,key,v])=>[key.toLowerCase(),v]));
    if(!Object.hasOwn(expected,attrs.id)&&!Object.hasOwn(expected,attrs.name))continue;
    const id=attrs.id;
    requireCheck(parts.length===4&&attrs.type==='hidden'&&Object.hasOwn(expected,id)&&
      attrs.name===(id==='frm_admRulSeq'?'admRulSeq':id)&&attrs.value===expected[id]&&!fields.has(id),
      '현행 고시의 문서번호·발령 정보가 다르거나 중복됩니다.');
    fields.set(id,attrs.value);
  }
  requireCheck(fields.size===Object.keys(expected).length,'현행 고시의 식별 정보 누락');
  const text=clean.replace(/<[^>]+>|&nbsp;|&#160;|\s/gi,'').normalize('NFKC');
  const heading=title+'[시행2026.12.18.][산업통상부고시제'+notice+'호,2026.12.18.,일부개정]';
  requireCheck(text.split(heading).length===4&&text.split('[시행').length===4&&
    text.split('[산업통상부고시제').length===4,'현행 고시 표제 누락 또는 불일치');
}

function verifyNotice(html){
  const text=html.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'')
    .replace(/<[^>]+>|&nbsp;|&#160;|\s/gi,'').normalize('NFKC');
  const headings=[...text.matchAll(/([^<]{0,32})\[시행([^\]]+)\]\[산업통상부고시제([^,，\]]+)호(?:,|\])/gu)];
  requireCheck(headings.length===1 && headings[0][1].endsWith(title) &&
    headings[0][2]==='2026.12.18.' && headings[0][3]===notice,'고시 제목·시행일·번호 불일치');
  requireCheck(/별표5(?!\d)/u.test(text) && text.includes('전기자동차'),'별표 5 또는 전기자동차 근거 누락');
}

// Original Excel rows can be merged in the CSV. Check every row number once.
function verifyRows(csv,catalog){
  const text=csv.toString('utf8').replace(/^\uFEFF/,'');
  const token=/(?:"((?:[^"]|"")*)"|([^,"\r\n]*))(,|\r\n?|\n|$)/y;
  let line=[],header=false;
  const rows = new Map();
  while(token.lastIndex<text.length){
    const match=token.exec(text);
    requireCheck(match,'제원 CSV 형식 오류');
    line.push((match[1]===undefined?match[2]:match[1].replace(/""/g,'"')).trim());
    if(match[3]===',')continue;
    const cells=line;
    line=[];
    requireCheck(cells.length===15,'제원 CSV 열 수 불일치');
    if(!header){
      requireCheck(cells[0]==='source_sheet_id' && cells[14]==='source_rows','제원 CSV 머리글 불일치');
      header=true;
      continue;
    }
    if(cells[1]!=='BEV')continue;
    requireCheck(cells[0]==='2','전기차 시트 불일치');
    for(const id of cells[14].split(';')){
      requireCheck(/^\d+$/.test(id) && !rows.has(Number(id)),'원본 행 누락 또는 중복');
      rows.set(Number(id),cells);
    }
  }
  requireCheck(rows.size===883 && catalog.rows.length===883,'전기차 행 수 불일치');
  for(const [i,item] of catalog.rows.entries()){
    const row=rows.get(i+2);
    requireCheck(row && item.row===i+2 && item.make===row[2] && item.model===row[3] &&
      item.from===row[12] && item.until===(row[13]||null),'전기차 원본 행 불일치');
  }
}

async function renew(args){
  requireCheck(args.length===3 && args[0]==='--xlsx' && /\.xlsx$/i.test(args[1]) &&
    args[2]==='--confirm-current-notice-and-annex',
    '현행 고시와 별표 5를 직접 대조한 뒤 실행하세요. node scripts/renew-quote-ev-review.mjs --xlsx 별표5.xlsx --confirm-current-notice-and-annex');
  const start=kst(Date.now());
  const catalog=JSON.parse(await readFile(new URL('quote-ev-catalog.json',assets),'utf8'));
  requireCheck(list.source===source && list.notice===notice && list.effectiveFrom===effectiveFrom &&
    catalog.notice===notice && catalog.effectiveFrom===effectiveFrom && catalog.reviewed===true &&
    catalog.verifiedThrough===list.verifiedThrough && start>list.verifiedThrough &&
    catalog.sheet==='별표 5의 제2호(전기자동차)' && catalog.powertrain==='BEV' &&
    catalog.source==='https://www.motir.go.kr/kor/article/ATCL0c554f816/65136/view','고시 또는 별표 정보 불일치');
  requireCheck(list.officialSha256===officialSha256 && catalog.sha256===officialSha256 && sha(await readFile(args[1]))===officialSha256,'별표 원본 해시 불일치');
  const csv=await readFile(new URL('quote-rules/environmental_vehicle_registry.csv',assets));
  requireCheck(sha(csv)===ecoVersion && manifest.eco===ecoVersion && list.ecoVersion===ecoVersion,'제원표 해시 불일치');
  verifyRows(csv,catalog);
  verifyNotice(await lawPage(current));
  verifyNotice(await lawPage(new URL(source)));
  const now=Date.now(),verifiedThrough=kst(now);
  requireCheck(start===verifiedThrough,'확인 중 한국 날짜 변경');
  const receipt={schema:1,notice,effectiveFrom,source,officialSha256,ecoVersion,
    checkedAt:new Date(now).toISOString(),verifiedThrough,reviewed:true};
  const temp=new URL('.ev-renewal-'+randomUUID()+'.tmp',target);
  try{
    await writeFile(temp,JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
    await rename(temp,target);
  }finally{await rm(temp,{force:true});}
  console.log('assets/quote-rules/ev-renewal.json 확인일',verifiedThrough);
}
renew(process.argv.slice(2)).catch(error=>{console.error('검토 중단',error.message);process.exitCode=1;});
