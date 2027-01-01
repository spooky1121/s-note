import test from 'node:test';
import assert from 'node:assert/strict';
import {extractRegistrationReport,extractRegistrationDetails} from '../functions/_shared/registration-extract.mjs';

// Synthetic legacy grid. The preprinted cc and 기통 legends do not change
// when the values are battery capacity and rated voltage.
function form({title='표본차',cc='147',voltage='',fuel='',drop=0,sameLine=false}={}) {
  const words=[];
  function box(x,y,text){
    if (!text) return;
    const w=text.length*11;
    words.push({confidence:.99,symbols:[...text].map(text=>({text})),
      boundingBox:{vertices:[{x,y},{x:x+w,y},{x:x+w,y:y+20},{x,y:y+20}]}});
  }
  box(0,0,'차명');box(110,0,title);
  box(0,60,'배기량');box(110,60,cc);box(170,60,'cc');
  box(0,160,'기통');box(24,160,'수');box(110,(sameLine?160:146)+drop,voltage);box(150,160,'기통');
  box(207,160,'2');box(250,sameLine?146:160,'연료');box(280,sameLine?146:160,'의');
  box(300,sameLine?179:160,'종류');box(380,132,fuel);
  return {pages:[{blocks:[{paragraphs:[{words}]}]}]};
}
function noEngine(input){
  const {taxEvidence,extra}=extractRegistrationReport(input,{},true);
  assert.equal(taxEvidence.displacementCc,null);
  assert.equal(taxEvidence.fuelType,null);
  assert.equal(extra.fuelType,null);
  for(const result of [extra,extractRegistrationDetails(input)]){
    for(const key of ['displacementCc','cylinderCount']){
      assert.equal(result[key],null);
      assert.equal(result.meta.source[key],undefined);
      assert.equal(result.meta.confidence[key],undefined);
    }
  }
}
test('a labelled EV badge blocks a fixed cc legend without guessing fuel',()=>{
  noEngine(form({title:'레이 EV',cc:'133',voltage:'4',sameLine:true}));
  noEngine(form({title:'표본차EV',cc:'249'}));
  noEngine({text:'차명 표본차 BEV\n배기량 147 cc'});
});
test('detached battery voltage and a separate electric fuel cell block engine values',()=>{
  noEngine(form({voltage:'390',fuel:'전기'}));
  noEngine(form({voltage:'450',fuel:'수소',sameLine:true}));
});
test('a small engine or a hybrid is not rejected by its size, unrelated labels or digits',()=>{
  for(const title of ['표본차 HEV','표본차 PHEV','REV','EVOLUTION','표본차']) {
    const {taxEvidence,extra}=extractRegistrationReport(form({title,cc:'660'}),{},true);
    assert.equal(taxEvidence.displacementCc,660);
    assert.equal(extra.displacementCc,660);
  }
  const unrelated=form({voltage:'390',fuel:'휘발유',drop:-35,cc:'998'});
  assert.equal(extractRegistrationReport(unrelated,{},true).taxEvidence.displacementCc,998);
  assert.equal(extractRegistrationReport({text:'비고 레이 EV\n배기량 998 cc'},{},true).taxEvidence.displacementCc,998);
});
