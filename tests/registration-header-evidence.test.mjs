import test from 'node:test';
import assert from 'node:assert/strict';
import {extractRegistrationReport} from '../functions/_shared/registration-extract.mjs';

// Synthetic word boxes, deliberately supplied in reverse reading order.
function read(...rows) {
  const blocks = rows.map(([y,...cells])=>({paragraphs:[{words:cells.map(([s,x,end,confidence=.99])=>({
    confidence, symbols:[...s].map(text=>({text})),
    boundingBox:{vertices:[{x,y},{x:end,y},{x:end,y:y+20},{x,y:y+20}]}
  })).reverse()}]})).reverse();
  return extractRegistrationReport({pages:[{blocks}]},{},true);
}
const evidence = (...rows)=>read(...rows).taxEvidence;
const textOnly = text=>extractRegistrationReport({text},{},true).taxEvidence;

test('an overprinted short date and a repeated month unit cannot assert a full date',()=>{
  const date = (month,day,gap=20,width=33)=>[0,['최초등록일:',0,80],['2024년',120,175],
    [month,175+gap,175+gap+width],[day,175+2*gap+width,175+2*gap+2*width]];
  const suspect = read(date('1월','2일'));
  assert.equal(suspect.extra.firstRegistrationDate,null);
  assert.equal(suspect.taxEvidence.firstRegistrationDate,null);
  assert.equal(read([0,['최초등록일:',0,80],['2024년 1월 2월',100,255]]).extra.firstRegistrationDate,null);
  assert.equal(extractRegistrationReport({text:'최초등록일 2024년 1월 2월'}).extra.firstRegistrationDate,null);
  assert.equal(evidence(date('1월','2일',4)).firstRegistrationDate,'2024-01-02');
  assert.equal(evidence(date('1월','2일',20,20)).firstRegistrationDate,'2024-01-02');
  assert.equal(evidence(date('01월','02일')).firstRegistrationDate,'2024-01-02');
  assert.equal(textOnly('최초등록일 2024년 1월 2일').firstRegistrationDate,'2024-01-02');
});

test('a displaced ⑤ is removed only when the separate model, code and month are present',()=>{
  const row = [0,['④차명',0,55],['테스트 S',80,160],['S형식 및 제작연월 QA1-AB',200,440],['2024-04',480,560]];
  const r = evidence(row);
  assert.equal(r.model,'테스트 S');
  assert.equal(r.registrationFormat,'QA1-AB');
  assert.equal(r.manufactureYearMonth,'2024-04');
  assert.equal(evidence([...row.slice(0,-1),['2024-13',480,560]]).manufactureYearMonth,null);
  assert.equal(evidence([...row.slice(0,-1),['2024-04',480,560,.6]]).registrationFormat,null);
  assert.equal(evidence([...row,['소유자',570,660]]).model,null);
  const glued = evidence([0,['④차',0,40],['명테스트(TEST)',80,210],['5형식 및 모델연도 QA-BC',260,480],['2020',540,590]]);
  assert.equal(glued.model,'테스트(TEST)');
  assert.equal(glued.registrationFormat,'QA-BC');
  assert.equal(glued.modelYear,'2020');
});

test('a rule overlapping a type code is distinct from a separate leading 1',()=>{
  const lx = (end,model='펄리세이드(PALISADE)')=>[0,['④차',0,40],['명 '+model,80,260],
    ['5형식 및 모델연도 1',290,end],['LX3DE-Q',440,535],['2024',570,620]];
  const r = evidence(lx(451));
  assert.equal(r.registrationFormat,'LX3DE-Q');
  assert.equal(r.model,'팰리세이드(PALISADE)');
  assert.equal(evidence(lx(435)).registrationFormat,'1 LX3DE-Q');
  assert.equal(evidence(lx(451,'테스트')).registrationFormat,'1 LX3DE-Q');
  assert.equal(evidence([0,['④차명',0,90],['테스트',120,210],['⑤형식 및 모델연도',260,450],
    ['QA1–T -O',470,570,.9],['2020',590,650]]).registrationFormat,'QA1-T-O');
});

test('a Korean hybrid designation can corroborate a clipped second name',()=>{
  const caption='차명 그랜저 하이브리드(GRANDEURHYBRII)';
  assert.equal(textOnly(caption+'\n형식 IG3ABC').model,'그랜저 하이브리드(GRANDEUR HYBRID)');
  for (const other of ['','형식 QA-BC','형식 IG3ABC\n제조사 테스트','형식 IG3ABC\n연료 경유']) {
    assert.equal(textOnly(caption+'\n'+other).model,caption.slice(3));
  }
});

test('a damaged or stacked ③ must align with adjacent captions and a complete use',()=>{
  const type = [0,['② 차',5,60],['종',90,110],['소형송용',150,245,.9]];
  const name = [85,['④ 차명',5,70],['테스트',120,185]];
  const damaged = [40,['③\\도',5,70,.4],['영업용',95,160]];
  const stacked = [35,['③',20,45],['비사업용',90,170]];
  const bottom = [50,['용도',5,60]];
  assert.equal(evidence(type).vehicleType,'소형 승용');
  assert.equal(evidence([0,...type.slice(1,-1),['소형송용',150,245,.4]]).vehicleType,null);
  assert.equal(evidence(type,damaged,name).usage,'영업용');
  assert.equal(evidence(type,stacked,bottom,name).usage,'비사업용');
  assert.equal(evidence(type,stacked,name).usage,null);
  assert.equal(evidence(damaged,name).usage,null);
  assert.equal(evidence(type,damaged,[85,['④ 차명',220,300]]).usage,null);
  assert.equal(evidence(type,damaged,name,[130,['용도',0,50],['자가용',100,165]]).usage,null);
  assert.equal(evidence([0,['3용도',0,65,.82],['관용',85,135]]).usage,'관용');
  assert.equal(textOnly('3용도 영업용').usage,null);
});

test('engine caption noise and a clipped closing parenthesis never supply a missing motor',()=>{
  const single = (score=.99)=>[0,['1원 동 기 형 식',5,115],['K',150,180,score]];
  const dual = value=>[0,['⑦원동기형식',5,115],[value,150,390]];
  assert.equal(evidence(single()).engineType,'K');
  assert.equal(evidence(single(.7)).engineType,null);
  assert.equal(evidence([...single(),['전화',220,290]]).engineType,null);
  assert.equal(evidence(dual('7M2(전축) 7M5(후축')).engineType,'7M2(전축) 7M5(후축)');
  for (const incomplete of ['7M2(전축) (후축','7M2(전축) 7M5(전축','712(전축) 729(후축','7M2(전축) 7M5(후']) {
    assert.equal(evidence(dual(incomplete)).engineType,null);
  }
  assert.equal(textOnly('⑦원동기형식 7M2(전축) 7M5(후축').engineType,null);
});
