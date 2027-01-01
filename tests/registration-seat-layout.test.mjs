import test from 'node:test';
import assert from 'node:assert/strict';
import {extractRegistrationReport} from '../functions/_shared/registration-extract.mjs';

// Synthetic upright word boxes. The seat value is overprinted in a wide
// cell. Each preprinted caption and the adjacent payload have separate boxes.
function sample({count='5',cy=40,x=245,score=.98,unit='명',marker='3',markerScore=.45,
                 right='최대',more=[],text=''}={}) {
  const items=[['⑥',10],['승차',42],['정원',81],[count,x,cy,score],[unit,292],
    [marker,328,40,markerScore],[right,364],['적재량',406],['2',550],['kg',590],...more];
  const words=items.filter(([value])=>value).map(([value,left,mid=40,confidence=.98])=>{
    const end=left+value.length*17;
    const vertices=[{x:left,y:mid-12},{x:end,y:mid-12},{x:end,y:mid+12},{x:left,y:mid+12}];
    return {confidence,boundingBox:{vertices},symbols:[...value].map(text=>({text}))};
  });
  return {pages:[{blocks:[{paragraphs:[{words}]}]}],text};
}
function check(annotation,expected) {
  const {extra,taxEvidence}=extractRegistrationReport(annotation,{},true);
  assert.equal(extra.seatingCapacity,expected);
  assert.equal(taxEvidence.seatingCapacity,expected);
  return taxEvidence;
}
test('only the measured digits before 명 count despite a faint isolated payload marker',()=>{
  check(sample(),5);
  check(sample({count:'7',marker:'4'}),7);
  check(sample({count:'11'}),11);
  for(const marker of ['','⑦']) for(const cy of [25,55])
    check(sample({count:'4',cy,marker,score:.92}),4);
});
test('broken seat forms reject guesses, adjacent payloads and uncertain or misplaced numbers',()=>{
  for(const variant of [
    {count:''},{count:'동'},{count:'S'},{count:'⑤'},{count:'0'},{count:'61'},
    {x:123},{score:.7},{cy:75},{cy:55,score:.7},{unit:'개'},{right:'다른'},
    {marker:'39'},{markerScore:.95},{more:[['2',175,55]]},{more:[['소유자',650]]},
    {cy:55,more:[['연락처',640,55]]}
  ]) check(sample(variant),null);
  check({text:'⑥ 승차정원 5명 3 최대적재량 2kg'},null);
  const e=check(sample({text:'승차정원 7명'}),null);
  assert.ok(e.conflicts.includes('seatingCapacity'));
});
