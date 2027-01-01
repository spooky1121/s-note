import test from 'node:test';
import assert from 'node:assert/strict';
import {measurementHints} from '../functions/_shared/registration-zero.mjs';
import {extractRegistrationReport} from '../functions/_shared/registration-extract.mjs';

// Independent synthetic word and glyph boxes. Labels are 20 px high so
// the guard against a faint, touching unit has an exact 8 px boundary.
function word(x,y,text,confidence=.99){
  const box=(x,w)=>({vertices:[{x,y},{x:x+w,y},{x:x+w,y:y+20},{x,y:y+20}]});
  return {confidence,boundingBox:box(x,text.length*12),
    symbols:[...text].map((text,i)=>({text,confidence,boundingBox:box(x+12*i,12)}))};
}
function form({seats='12',payload='550',shift=18,gap=1,unitScore=.99,loadUnit='kg'}={}){
  const y=140;
  const unit=word(160,y,'명',unitScore),kg=word(410,y,loadUnit);
  const label=word(40,y,'승차정원'),seat=word(160-gap-12*seats.length,y+shift,seats);
  const load=word(395-12*payload.length,y+shift,payload);
  const words=[
    word(10,8,'차명'),word(65,8,'예시차'),word(220,8,'형식'),word(302,8,'ZX7-Q'),
    word(228,65,'총중량'),word(352,65,'2500'),word(420,65,'kg'),
    word(10,y,'⑰'),label,unit,word(200,y,'⑱'),word(230,y,'최대적재량'),kg,seat
  ];
  if(payload)words.push(load);
  const page={width:500,height:250,blocks:[{paragraphs:[{words}]}]};
  const annotation={pages:[page]};
  return {annotation,words,seat,load,label,unit,kg};
}
const evidence={model:'예시차',registrationFormat:'ZX7-Q',grossWeightKg:2500,seatingCapacity:null,maxPayloadKg:null};
const size={width:500,height:250};

test('an offset pair yields only bounded candidates, leaving tax evidence unmodified',()=>{
  for(const shift of [-18,18]){
    const {annotation,words}=form({shift,gap:11});
    words.reverse();
    const {taxEvidence}=extractRegistrationReport(annotation,{},true);
    assert.equal(taxEvidence.seatingCapacity,null);
    assert.equal(taxEvidence.maxPayloadKg,null);
    const prior=structuredClone(taxEvidence);
    const seatingCapacity={box:[125,140+shift,24,20],value:12};
    const maxPayloadKg={box:[359,140+shift,36,20],value:550};
    assert.deepEqual(measurementHints(annotation,taxEvidence),{...size,seatingCapacity,maxPayloadKg});
    assert.deepEqual(taxEvidence,prior);
    assert.deepEqual(measurementHints(annotation,{...evidence,seatingCapacity:12}),{...size,maxPayloadKg});
    assert.deepEqual(measurementHints(annotation,{...evidence,maxPayloadKg:550}),{...size,seatingCapacity});
    for(const changed of [{seatingCapacity:1},{maxPayloadKg:0},{seatingCapacity:12,maxPayloadKg:550},
      {conflicts:['model']},{model:null},{registrationFormat:''},{grossWeightKg:null},{grossWeightKg:550}])
      assert.equal(measurementHints(annotation,{...evidence,...changed}),null);
  }
});

test('an offset count needs two aligned, unambiguous, sufficiently strong measurements',()=>{
  for(const options of [{seats:'0'},{seats:'61'},{payload:'055'},{shift:23},{gap:50},{gap:-1},{unitScore:.69}]){
    assert.equal(measurementHints(form(options).annotation,evidence),null,JSON.stringify(options));
  }
  for(const change of [
    f=>{f.seat.confidence=.919;},f=>{f.load.confidence=.939;},f=>{f.label.confidence=.879;},
    f=>{f.words.push(word(20,158,'2'));},f=>{f.words.push(word(40,210,'승차정원'));},
    f=>{f.words.push(word(25,122,'7'));},f=>{f.words.push(word(460,140,'비고'));},
    f=>{f.words.pop();},f=>{f.annotation.pages.push({});},
    f=>{f.kg.boundingBox=word(485,140,'kg').boundingBox;},
    f=>{f.load.boundingBox=word(359,153,'550').boundingBox;}
  ]){
    const f=form();
    change(f);
    assert.equal(measurementHints(f.annotation,evidence),null,String(change));
  }
  const f=form({payload:'0'});
  f.seat.confidence=.92;f.load.confidence=.75;
  assert.deepEqual(measurementHints(f.annotation,evidence)?.maxPayloadKg,{box:[383,158,12,20],value:0});
  f.load.confidence=.749;
  assert.equal(measurementHints(f.annotation,evidence),null);
});

test('invalid page dimensions and malformed word grids cannot yield local crop coordinates',()=>{
  for(const field of ['width','height']){
    for(const invalid of [undefined,null,0,-1,501.5,'500',NaN,Infinity,10001]){
      const {annotation}=form();
      annotation.pages[0][field]=invalid;
      assert.equal(measurementHints(annotation,evidence),null);
    }
  }
  const {annotation,load}=form();
  delete load.symbols;
  assert.equal(measurementHints(annotation,evidence),null);
  assert.equal(measurementHints({pages:[null]},evidence),null);
});

test('the suspected zero must stay in the payload word vertically as well as horizontally',()=>{
  for(const y of [100,137,138,142,143,190]){
    const {annotation,kg}=form({seats:'5',shift:0,payload:'',loadUnit:'Okg'});
    kg.symbols[0].boundingBox=word(410,y,'O').boundingBox;
    const result=measurementHints(annotation,evidence);
    if(Math.abs(y-140)>2)assert.equal(result,null);
    else assert.deepEqual(result,{...size,maxPayloadKg:{box:[410,y,12,20],value:0}});
  }
});

test('a suspected letter O suggests only its own glyph, never a confirmed zero or a guessed count',()=>{
  function fixture(loadUnit='Okg'){return form({seats:'5',shift:0,payload:'',loadUnit});}
  for(const mark of ['Okg','okg']){
    const f=fixture(mark);
    const {taxEvidence}=extractRegistrationReport(f.annotation,{},true);
    assert.equal(taxEvidence.maxPayloadKg,null);
    assert.deepEqual(measurementHints(f.annotation,taxEvidence),{...size,maxPayloadKg:{box:[410,140,12,20],value:0}});
    assert.equal(taxEvidence.maxPayloadKg,null);
    assert.equal(measurementHints(f.annotation,{...evidence,maxPayloadKg:700}),null);
  }
  for(const mark of ['0kg','kg','O0kg','O'])assert.equal(measurementHints(fixture(mark).annotation,evidence),null);
  for(const change of [
    f=>{f.kg.symbols[1].confidence=.79;},
    f=>{f.kg.symbols[0].boundingBox=word(335,140,'O').boundingBox;},
    f=>{delete f.kg.symbols[0].boundingBox;}
  ]){
    const f=fixture();
    change(f);
    assert.equal(measurementHints(f.annotation,evidence),null);
  }
});

test('a faint touching 명 may hide the second digit in 12, so neither response can promote the partial 1',()=>{
  for(const gap of [-1,0,7]){
    const {annotation}=form({shift:0,seats:'1',unitScore:.69,gap});
    annotation.text='승차정원 1명 최대적재량 550kg';
    for(const includeTax of [false,true]){
      const {extra,taxEvidence}=extractRegistrationReport(annotation,{},includeTax);
      assert.equal(extra.seatingCapacity,null);
      assert.equal(extra.meta.source.seatingCapacity,undefined);
      assert.equal(extra.meta.confidence.seatingCapacity,undefined);
      assert.equal(extra.maxPayloadKg,550);
      if(includeTax){
        assert.equal(taxEvidence.seatingCapacity,null);
        assert.equal(taxEvidence.maxPayloadKg,550);
        assert.equal(measurementHints(annotation,taxEvidence),null);
      }
    }
  }
});

test('complete two-digit counts, clear units and separated single digits survive the partial-count veto',()=>{
  for(const [seats,unitScore,gap] of [['12',.69,1],['1',.70,1],['1',.69,8],['7',.99,0]]){
    const {annotation}=form({shift:0,seats,gap,unitScore});
    const {extra,taxEvidence}=extractRegistrationReport(annotation,{},true);
    assert.equal(extra.seatingCapacity,Number(seats));
    assert.equal(taxEvidence.seatingCapacity,Number(seats));
    assert.equal(taxEvidence.maxPayloadKg,550);
  }
});

test('a text-only count has no geometry and must not discard the other tax fields',()=>{
  const {taxEvidence,extra}=extractRegistrationReport({text:'승차정원 5 명\n총중량 1600 kg'},{},true);
  assert.equal(taxEvidence.seatingCapacity,5);
  assert.equal(extra.seatingCapacity,5);
  assert.equal(taxEvidence.grossWeightKg,1600);
});
