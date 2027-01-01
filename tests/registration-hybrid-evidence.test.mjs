import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {extractRegistrationReport} from '../functions/_shared/registration-extract.mjs';

// Fabricated boxes and approval numbers. No photos, identifiers or OCR service.
function report(rows) {
  const words=rows.flatMap(([y,...parts])=>parts.map(([s,x,width=70,confidence=.99])=>({
    confidence,symbols:[...s].map(text=>({text})),
    boundingBox:{vertices:[{x,y},{x:x+width,y},{x:x+width,y:y+20},{x,y:y+20}]}
  })));
  return extractRegistrationReport({pages:[{blocks:[{paragraphs:[{words}]}]}]},{},true);
}

function imported({badge='C300',format='205054',extension='',gap=25,fuel='하이브리드(휘발유+전기)',
  engine='274920',engineScore=.99,approval='099-2-00001-0001-1221',score=.99,cc='1991',cylinders='4',more=[]}={}) {
  return report([
    [10,['차종',10],['중형 승용',120]],
    [50,['④차명',10],['Mercedes-Benz',110,115],[badge,235,58],['4MATIC',293+gap],
      ...(extension?[[extension,420,55]]:[]),['⑤형식 및 모델연도',510,180],[format,710],['2022',820]],
    [90,['원동기형식',10],[engine,120,70,engineScore]],
    [130,['제원관리번호',10],[approval,120,200,score]],
    [170,['승차정원',10],['5명',120]],
    [210,['배기량',10],[cc+'cc',120]],
    [250,['기통수',10],[cylinders+'기통',120]],
    [290,['연료의 종류',10],[fuel,120,220]],
    ...more
  ]).taxEvidence;
}

test('a missing standalone e must agree with the unique official hybrid badge for this format',()=>{
  const url=new URL('../research/vehicle-taxonomy/bulk/government-tax-2026/amended/vehicle-records.raw.jsonl.gz',import.meta.url);
  const lines=gunzipSync(readFileSync(url)).toString().split('\n');
  const names=new Map();
  for (const line of lines) {
    if (!line.includes('MERCEDES-BENZ')) continue;
    const {fieldsRaw:f}=JSON.parse(line);
    if (f.제작사!=='MERCEDES-BENZ' || !f.형식 || !f.차명) continue;
    if (!names.has(f.형식)) names.set(f.형식,new Set());
    names.get(f.형식).add(f.차명.trim()+'|'+f.연료원);
  }
  let count=0;
  for (const [format,labels] of names) {
    const found=/^([A-Z]{1,3}300) e 4MATIC( Coupe)?\|하이브리드$/u.exec([...labels][0]);
    if (labels.size!==1 || !found) continue;
    const e=imported({badge:found[1],extension:found[2]?.trim(),format});
    assert.equal(e.model,'Mercedes-Benz '+found[0].split('|')[0]);
    count++;
  }
  assert.equal(count,4);
});

test('no e is guessed from a badge alone, ordinary fuel, mismatched or incomplete observations',()=>{
  for (const change of [{format:'213054'},{format:'205055'},{engine:'654920'},{engineScore:.7},
    {cc:'1998'},{cylinders:'6'},{gap:8},{gap:60},{score:.8},{approval:'A00-1-00001-0001-1221'},
    {approval:'099-2-00001-0001-2221'},{fuel:'전기'},{fuel:'휘발유'},{fuel:'하이브리드'},
    {more:[[340,['제작사',10],['Other',120]]]},{more:[[340,['연료원',10],['경유',120]]]},
    {more:[[340,['제원관리번호',10],['099-2-00001-0001-1222',120]]]}]) {
    assert.equal(imported(change).model,'Mercedes-Benz C300 4MATIC',JSON.stringify(change));
  }
});

function domestic({tail='5',fuel='발유',lead='이브리드',heading='형식',unit='L',cc='1800cc',x=350,score=.99,model='가상차',more=[]}={}) {
  return report([
    [10,['④차명',10],[model,95],['하이브리드',170,85],['(',258,9],['SAMPLE',270],['HYBRID',343],
      [tail,415,17],[heading,440],['및 모델연도',520,130],['EX-8',700],['2020',810]],
    [50,['원동기형식',10],['G4XX',120]],
    [90,['제원관리번호',10],['A00-1-00001-0001-1219',120,200]],
    [130,['배기량',10],[cc,120],['⑱정격출력',220],['120/6100',350]],
    [170,[lead,x],['(',x+72,8],[fuel,x+85,42,score],['+',x+134,10],['전기',x+150,40],[')',x+192,8]],
    [185,['기통수',10],['4기통',120],['연료의',320],['종류',400]],
    [200,['(연비: 12.1 km/'+unit+')',405,200]],...more
  ]);
}

test('bilingual hybrid title closes at the adjacent ⑤ and a corroborated broken fuel stays mixed',()=>{
  const {taxEvidence:e,extra}=domestic();
  assert.equal(e.model,'가상차 하이브리드(SAMPLE HYBRID)');
  for (const value of [e,extra]) {
    assert.equal(value.fuelType,'하이브리드(휘발유+전기)');
    assert.equal(value.displacementCc,1800);
  }
});

test('a damaged mixed fuel cannot turn into an EV from the last word alone',()=>{
  for (const patch of [{score:.45},{lead:'메모'},{fuel:'기타'},{cc:'500Ah'},{unit:'kWh'},{x:10},{tail:'6'},
    {model:'소유자'},{heading:'참고'}]) {
    const {taxEvidence:e,extra}=domestic(patch);
    for (const value of [e,extra]) assert.equal(value.fuelType,null,JSON.stringify(patch));
    assert.notEqual(e.model,'가상차 하이브리드(SAMPLE HYBRID)');
  }
  const electric=report([[10,['연료의 종류',10],['전기',150]]]);
  assert.equal(electric.extra.fuelType,'전기');
  assert.equal(electric.taxEvidence.fuelType,'전기');
});
