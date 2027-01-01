import assert from 'node:assert/strict';
import test from 'node:test';
import {extractRegistrationReport} from '../functions/_shared/registration-extract.mjs';

// All word boxes are synthetic. The last value is separated from its type code.
function evidence(parts) {
  const words = parts.map(([s,x,end,y=0,confidence=.99])=>({
    confidence, symbols:[...s].map(text=>({text})),
    boundingBox:{vertices:[{x,y},{x:end,y},{x:end,y:y+20},{x,y:y+20}]}
  }));
  return extractRegistrationReport({pages:[{blocks:[{paragraphs:[{words}]}]}]}, {}, true).taxEvidence;
}
const left=[['④차명',0,55],['합성 차량',90,195]];
const legacy=(label='(모델연도)',code='AB-2',year='2024',score=.99,y=0)=>[
  ...left,[label,240,360], [code,380,430], [year,480,540,y,score]];
const revised=(date='2024-02',score=.99)=>[
  ...left,['⑤형식 및 제작연원 AB-2',240,415], [date,525,600,0,score]];

test('the isolated last year needs an explicit model-year caption and a corroborating field',()=>{
  for(const label of ['(모델연도)','모델연도]', '⑤행식및모델연도']) {
    const value=evidence(legacy(label));
    assert.equal(value.modelYear,'2024');
    assert.equal(value.manufactureYearMonth,null);
    assert.equal(value.manufactureYear,null);
    assert.equal(value.registrationFormat,null);
  }
  const split=evidence([...left,['⑤형식 및 연식',245,370,-16],['모델연도)',250,355],
    ['AB-2',380,430],['2024',480,540]]);
  assert.equal(split.modelYear,'2024');
  for(const row of [legacy(undefined,undefined,'2024',.8), legacy(undefined,undefined,'2024',.99,24),
    legacy('(모델연도)','AB-2','2024-06'),legacy('(모델연도)','ABCDEFGHIJKLM1234'),
    legacy('(모델연도)','1234567890'),legacy('(모델연도)','AB-2','202402'),
    legacy().slice(2),[...legacy(),['소유자',570,630]],[...legacy(),['전화',570,630]],
    [...legacy(),['(모델연도)',240,350,45],['AB-2',380,435,45],['2021',480,540,45]]]) {
    assert.equal(evidence(row).modelYear,null);
  }
});

test('a damaged production heading needs a separate printed month and never supplies a model year',()=>{
  const r=evidence(revised());
  assert.equal(r.manufactureYearMonth,'2024-02');
  assert.equal(r.manufactureYear,'2024');
  assert.equal(r.modelYear,null);
  assert.equal(r.registrationFormat,null);
  for(const row of [revised('2024'),revised('2024-13'),revised('2024-02',.8),
    revised('202402'),revised().slice(2),[...revised(),['주소',610,670]],
    [...revised(),['최초등록일',0,140,50],['2024-01-01',160,270,50]],
    [...revised(),['제작연월',20,140,50],['2024-01',150,225,50],
      ['제작연월',20,140,100],['2024-05',150,225,100]]]) {
    assert.equal(evidence(row).manufactureYearMonth,null);
  }
  assert.equal(extractRegistrationReport({text:'④차명 합성 차량 ⑤형식 및 제작연원 AB-2 2024-02'}, {}, true).taxEvidence.manufactureYearMonth,null);
});
