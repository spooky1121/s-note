import test from 'node:test';
import assert from 'node:assert/strict';
import {extractRegistrationReport} from '../functions/_shared/registration-extract.mjs';

const sample='B07-1-00246-1357-1122';
const word=(value,x,y,width,confidence=.99,scores={})=>({
  confidence,
  symbols:[...value].map((text,i)=>({text,confidence:scores[i]??.99})),
  boundingBox:{vertices:[{x,y},{x:x+width,y},{x:x+width,y:y+20},{x,y:y+20}]}
});
function group({dy=0,marker='⑪',heading='제원',labelScore=.99,tail='번호',tailX=82,
                value=sample,x=215,y=109,score=.99,scores={},length='4020',lengthX=218,extra=[]}={}){
  return [
    ...(marker?[word(marker,28,100+dy,19)]:[]),
    word(heading,50,100+dy,40,labelScore),word('관리',92,100+dy,40),
    word(tail,tailX,120+dy,40),word(value,x,y+dy,282,score,scores),
    ...(length?[word('길이',50,173+dy,42),word(length,lengthX,173+dy,55),word('mm',281,173+dy,29)]:[]),
    ...extra
  ];
}
function check(words,want,text=''){
  const annotation={pages:[{blocks:[{paragraphs:[{words:words.slice().reverse()}]}]}],text};
  const {extra,taxEvidence}=extractRegistrationReport(annotation,{},true);
  for (const out of [extra,taxEvidence,extractRegistrationReport(annotation).extra])
    assert.equal(out.specManagementNumber,want);
  if(want)assert.equal(extra.meta.source.specManagementNumber,'ocr');
}
test('the wrapped title and one complete code align with either visual row',()=>{
  for(const marker of ['⑩','⑪','⑫',''])for(const y of [108,112])
    check(group({marker,y}),sample);
  const numeric='024-2-13579-4210-1120';
  check(group({value:numeric}),numeric);
  check(group({length:null}),sample);
  check(group({length:'4020mm',labelScore:.7}),sample);
  check(group({scores:{0:.8}}),sample);
});
test('a weak initial or caption needs a separate aligned length, never a guessed character',()=>{
  for(const options of [
    {scores:{0:.8},length:null},{scores:{0:.8},lengthX:246},
    {labelScore:.69,length:'40'},{labelScore:.64},{scores:{0:.74}},
    {scores:{4:.89}},{scores:{19:.88}},{score:.96},{value:sample.slice(0,-1)},
    {value:sample.replace('00246','OO246')},{value:sample.replace('1357','137')}
  ])check(group(options),null);
});
test('reject misalignment, privacy labels, isolated bare values and conflicting copies',()=>{
  for(const options of [
    {marker:'⑮'},{heading:'정원'},{tail:'등록번호'},{tailX:34},{x:135},{x:306},{y:99},{y:126},
    {extra:[word('소유자',536,120,60)]},{extra:[word('연락처',535,100,65)]},
    {extra:[word(sample,540,110,270)]}
  ])check(group(options),null);
  check([],null,'제원관리\n번호\n'+sample);
  check([...group(),...group({dy:200,value:sample.replace('1122','1133')})],null);
  check(group(),null,'제원관리번호 '+sample.replace('1122','1133'));
});
