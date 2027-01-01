import test from 'node:test';
import assert from 'node:assert/strict';
import {extractRegistrationReport} from '../functions/_shared/registration-extract.mjs';

const code='Z43-1-12345-1234-1234';
function read(...lines){
  const blocks=lines.map(([y,...cells])=>({paragraphs:[{words:cells.map(([s,x,x1,confidence=.99,h=24,weak=false])=>({
    confidence,symbols:Array.from(s,(text,i)=>({text,confidence:weak&&i===0?.4:confidence})),
    boundingBox:{vertices:[{x,y:y-h/2},{x:x1,y:y-h/2},{x:x1,y:y+h/2},{x,y:y+h/2}]}
  }))}]}));
  return extractRegistrationReport({pages:[{blocks}]},{},true).taxEvidence;
}
const id=[20,['제원관리번호',10,120],[code,200,430]];

test('a detached marker is not part of an otherwise complete dual approval caption',()=>{
  const title=[['제원',50,80],['관리',80,110],['번호',110,140]];
  const sub=[['(',54,63],['형식',63,87],['승인',87,115],['번호',115,140],[')',140,147]];
  const pair=({token=code,score=.99,weak=false,x=220,mark=.4,omitted=false,extra=[]}={})=>read(
    [20,['⑧',18,40,mark],...title],
    [46,...(omitted?sub.slice(1):sub),[token,x,510,score,24,weak],...extra]
  ).specManagementNumber;
  assert.equal(pair(),code);
  for(const options of [{score:.90},{weak:true},{mark:.99},{x:116},{omitted:true},{token:code.slice(1)},
      {extra:[['소유자',530,600]]},{extra:[['연락처',530,600]]},{extra:[[code,530,720]]}]){
    assert.equal(pair(options),null);
  }
  const one=value=>read([20,['①',10,34],...title,['(',141,150],['형식',151,195],
    ['승인',195,233],['번호',235,270],[value,385,660]]).specManagementNumber;
  assert.equal(one(code),code);
  assert.equal(one('ZX3-1-12345-1234-1234'),null);
});

test('two displaced values require two matching labelled cells and a printed kg',()=>{
  const pair=({dy=16,unit='kg',confidence=.99,x=465,gross='2150',tag='높이',extra=[],second=[]}={})=>read(id,
    [120,[tag,20,86],['mm',222,250],['⑯',265,282],['총중량',284,368],[unit,562,591]],
    [120+dy,['1670',154,207,.98,18],[gross,x,x+60,confidence,18],...extra],...second
  ).grossWeightKg;
  for(const dy of [-16,16])assert.equal(pair({dy}),2150);
  for(const options of [{unit:'kW'},{unit:'k'},{confidence:.8},{x:313},{dy:28},{tag:'너비'},
      {extra:[['고객',550,610]]},{extra:[['소유자',610,700]]},{second:[[105,['1680',148,210],['2400',457,515]]]}]){
    assert.equal(pair(options),null);
  }
});

test('a visually clipped kg is bounded by a complete paired load and a unique height',()=>{
  const check=(unit,load='kg',x=560,caption='총중량')=>read(id,
    [100,['높이',20,66],['1510',169,230],[caption,267,359],['1930',433,500],[unit,560,590]],
    [160,['승차정원',10,122],['5',169,188],['명',193,212],['최대적재량',263,390],['0',476,500],[load,x,x+30]]
  );
  assert.doesNotThrow(()=>read(id,[90,['높이 1510 mm',1,90]],[120,['총중량',90,170]],
    [160,['승차정원 5명 최대적재량 0 kg',10,510]]));
  assert.equal(check('ke').grossWeightKg,1930);
  assert.equal(check('kç','kç').grossWeightKg,1930);
  assert.equal(check('kç','kç').maxPayloadKg,0);
  for(const args of [['ke','ke'],['kW'],['ke','kg',630],['ke','kg',560,'중량']]){
    assert.equal(check(...args).grossWeightKg,null);
  }
});

test('separate cc unit and battery legend require a combustion engine and a distinct rating',()=>{
  const check=({fuel='휘발유',unit='cc',rating='정격출력 170/5500 Ps/rpm',extra=[]}={})=>read(id,
    [65,['원동기형식',10,120],['G4TT',170,248]],[115,['연료의 종류',10,125],[fuel,200,265]],
    [160,['⑧',1,25],['배기량',34,105],['또는',113,150]],
    [178,['2012',415,480],[unit,511,543],[',(Ah),[Ah',550,680]],
    [196,['구동축전지 용량',10,170]],[252,[rating,10,560]],...extra
  ).displacementCc;
  assert.equal(check(),2012);
  for (const args of [{fuel:'수소'},{fuel:'전기'},{fuel:''},{unit:'Ah'},
      {rating:'정격출력 210/4800 kW/rpm'},{extra:[[300,['배기량 또는',1,120]]]}]) assert.equal(check(args),null);
});

test('an isolated cc unit needs clear digits before a weak power index',()=>{
  const check=(volume='1776',fuel='휘발유',c=.99)=>read(id,
    [60,['원동기형식',10,120],['G4TT',170,248]],[114,['연료의 종류',10,125],[fuel,200,265]],
    [176,['⑦',1,28],['배기량',42,128],[volume,260,320,c],['cc',343,370],['®',385,399,.3],
      ['정격',411,469],['출력',480,520],['Ps/rpm',700,775]]
  ).displacementCc;
  assert.equal(check(),1776);
  assert.equal(check('1776','전기'),null);
  assert.equal(check('17O6'),null);
  assert.equal(check('1776','휘발유',.6),null);
});
