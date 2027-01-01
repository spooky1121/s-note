import test from 'node:test';
import assert from 'node:assert/strict';
import {extractRegistrationReport} from '../functions/_shared/registration-extract.mjs';
const row=(line,col,text,confidence=.97)=>{
  const x=col?450:10,y=line*52,w=col?320:375,h=32;
  return {confidence,symbols:[...text].map(text=>({text})),
    boundingBox:{vertices:[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}]}};
};
function read({volume='1786 cc. (Ah), [Ah',cylinder='4기통 (V). [kV',fuel,confidence=.91,
  rpm='171/5100 Ps/rpm, (kW/rpm). [kW/rpr',misaligned=false,skipCaption=false,extra=[],countConfidence=.87}={}){
  const words=[
    row(0,0,'제원관리번호'),row(0,1,'B97-8-54321-8765-9001'),
    row(1,0,'승차정원'),row(1,1,'5명'),
    row(2,0,'18배기량또는'),row(2,1,volume,confidence),
    row(3,0,'구동축전지 용량'),row(4,0,'19정격출력'),row(4,1,rpm),
    row(5,0,'2 기통수'),row(6,0,'(구동축전지정격전압)'),row(6,1,cylinder,countConfidence),
    ...skipCaption?[]:[row(7,0,'[연료전지 최고출력]')],
    ...fuel?[row(8,0,'연료의 종류'),row(8,1,fuel)]:[],...extra];
  if(misaligned)for(const v of words[11].boundingBox.vertices)v.x+=120;
  return extractRegistrationReport({pages:[{blocks:[{paragraphs:[{words}]}]}]}, {}, true).taxEvidence;
}
test('shared capacity with clear cc, engine speed and aligned cylinder count needs no fuel guess',()=>{
  const evidence=read();
  assert.equal(evidence.displacementCc,1786);
  assert.equal(evidence.fuelType,null);
  assert.equal(evidence.maxPayloadKg,null);
  assert.equal(read({volume:'2486 cc, (Ah). [Ah]',cylinder:'6기통, (V). [kW]'}).displacementCc,2486);
});
test('a battery, conflicting fuel, missing caption, weak value or shifted column remains unconfirmed',()=>{
  for (const options of [
    {volume:'1786 Ah. (Ah), [Ah'},{volume:'1786 cc. (Ah), [Ah 99'},{volume:'17 86 cc. (Ah), [Ah'},
    {rpm:'171/5100 kW/rpm, (kW/rpm). [kW/rpm'},{cylinder:'430기통 (V). [kV'},
    {cylinder:'4기통 378(V). [kW'},{fuel:'전기'},{fuel:'수소'},{confidence:.79},{countConfidence:.68},
    {misaligned:true},{skipCaption:true},{extra:[row(8,0,'배기량 또는'),row(8,1,'390 Ah')]},
    {extra:[row(5,1,'소유자')]}
  ])assert.equal(read(options).displacementCc,null);
});
test('a missing numeral or O beside kg never creates a payload',()=>{
  for(const label of ['O kg','kg'])assert.equal(read({extra:[row(8,0,'최대적재량'),row(8,1,label)]}).maxPayloadKg,null);
});
