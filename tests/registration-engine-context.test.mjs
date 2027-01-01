import test from 'node:test';
import assert from 'node:assert/strict';
import {extractRegistrationReport} from '../functions/_shared/registration-extract.mjs';

// Fabricated OCR words in a regular grid. No customer data or OCR service.
function read({model='BMW Xl sDrive18d',fuel='경유',engine='B47D20A',amount='1976 cc',
  heading='배기량',power='정격출력',modelScore=.98,engineScore=.98,amountScore=.98,
  shift=0,extraLine=[],format='ZZ84'}={}){
  const lines=[
    ['차종','중형 승용'],['④차명',model],['형식',format],['원동기형식',engine],
    [heading,amount],[power,'137/4250'],['연료의 종류',fuel],extraLine
  ];
  const words=lines.flatMap((parts,i)=>parts.map((value,j)=>{
    const x=j?145+(i===4?shift:0):10,y=50*i;
    const confidence=j?({1:modelScore,3:engineScore,4:amountScore}[i]??.99):.98;
    return {confidence,symbols:[...value].map(text=>({text})),
      boundingBox:{vertices:[{x,y},{x:x+100,y},{x:x+100,y:y+22},{x,y:y+22}]}};
  }));
  return extractRegistrationReport({pages:[{blocks:[{paragraphs:[{words}]}]}]}, {}, true);
}

test('only the complete BMW Xl drive badge with corroborating engine and displacement is corrected',()=>{
  const corrected=read().taxEvidence;
  assert.equal(corrected.model,'BMW X1 sDrive18d');
  assert.equal(corrected.registrationFormat,'ZZ84');
  assert.equal(corrected.engineType,'B47D20A');
  assert.equal(read({model:'BMW Xl xDrive20i',engine:'B48B20A',fuel:'휘발유'}).taxEvidence.model,'BMW X1 xDrive20i');
  for(const model of ['BMW XL sDrive18d','BMW XI sDrive18d','Other Xl sDrive18d','BMW Xl','BMW Xl AWD','BMW Xl sDrive18d EX','BMW Xl xDrive28d'])
    assert.equal(read({model}).taxEvidence.model,model,model);
  for(const patch of [{engine:'ZZ42'},{fuel:'휘발유'},{amount:'1544 cc'},{format:'N/A'},
    {modelScore:.5},{engineScore:.5},{amountScore:.5},{extraLine:['제작사','Other']},{extraLine:['연료','전기']}]){
    assert.equal(read(patch).taxEvidence.model,'BMW Xl sDrive18d');
  }
});

test('clipped cc must be measured, aligned and consistent with a separate combustion engine code',()=>{
  const base={model:'BMW 330i',fuel:'휘발유',engine:'B48B20A',amount:'1982 c'};
  const measured=read(base);
  assert.equal(measured.taxEvidence.displacementCc,1982);
  assert.equal(measured.extra.displacementCc,null);
  for(const patch of [{amount:'1982 C'},{amount:'1982 Ah'},{amount:'1982 kWh'},{amount:'1567 c'},
    {heading:'1배기량'},{heading:'배기량 또는 구동축전지 용량'},{power:'참고'},{shift:30},
    {amountScore:.65},{engineScore:.5},{engine:'D4FA'},{model:'330i'},{fuel:'전기'},{fuel:'경유'},
    {fuel:'하이브리드(휘발유+전기)'},{extraLine:['배기량','1931 c']},{extraLine:['연료','전기']}]) {
    assert.equal(read({...base,...patch}).taxEvidence.displacementCc,null,JSON.stringify(patch));
  }
  for(const text of ['1배기량 1567 c','차명 BMW 330i\n원동기형식 B48B20A\n배기량 1982 c\n연료 휘발유'])
    assert.equal(extractRegistrationReport({text},{},true).taxEvidence.displacementCc,null);
});
