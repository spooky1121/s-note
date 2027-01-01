'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {extractRegistrationReport}=require('../functions/_shared/registration-extract.mjs');

function entry(digit,confidence=.73,unit='명',y=20){
  const words=[];
  let x=10;
  for(const [word,score] of [['⑯',.28],['승차정원',.99],[digit,confidence],[unit,.97]]){
    const start=x;
    const box=(a,b)=>({vertices:[{x:a,y},{x:b,y},{x:b,y:y+20},{x:a,y:y+20}]});
    const symbols=[...word].map(text=>{
      const a=x;
      x+=/[가-힣]/u.test(text)?18:12;
      return {text,boundingBox:box(a,x)};
    });
    words.push({confidence:score,symbols,boundingBox:box(start,x)});
    x+=8;
  }
  return {paragraphs:[{words}]};
}
test('only the weak positioned count immediately before 명 requests a second look',()=>{
  const read=(...blocks)=>extractRegistrationReport({pages:[{blocks}]},{},true).taxEvidence;
  const review=read(entry('8'));
  assert.equal(review.seatingCapacity,8);
  assert.equal(review.recheckSeat,true);
  assert.equal(read(entry('8',.85)).recheckSeat,undefined);
  assert.equal(read(entry('8',.71,'kg')).recheckSeat,undefined);
  assert.equal(read(entry('8'),entry('7',.95,'명',100)).recheckSeat,undefined);
  assert.equal(extractRegistrationReport({text:'승차정원 8 명'},{},true).taxEvidence.recheckSeat,undefined);
});

const source=fs.readFileSync(require.resolve('../assets/registration-crop.js'),'utf8');
const script=new vm.Script(source.replace('window.SnoteRegistrationCrop=Object.freeze({choose,',
  'paint=draw;balance=()=>{};prepareSpecLine=segment;window.check=readLocalCell;window.SnoteRegistrationCrop=Object.freeze({choose,'));
async function review({prior=8,text='7 명',confidence=89,last={},count=2,until=10,modern=false}={}){
  const spec={x:10,y:250,width:320,height:145,dividersY:[25,45,65,85,105],
    rules:[25,45,65,85].flatMap(y=>[76,160,236].map(x=>[x,y,4,20]))};
  if(modern)spec.layout='modern';
  const sheet={boxes:[null,null,{y:60,height:25},spec],height:500,width:700};
  const samples=[],canvases=[];
  let read=0;
  const window={addEventListener(){},SnoteLocalLine:{read:async()=>({
    text:'7명',confidence:.99,minConfidence:.97,...(++read===3?last:{})
  })}};
  script.runInNewContext({window,document:{createElement(){
    const elem={getContext:()=>({fillRect(){},scale(){}})};
    canvases.push(elem);
    return elem;
  }},segment:()=>Array(count),draw(_ctx,_bitmap,_sheet,box,zoom){
    assert.equal(box.y,spec.y+87);
    assert.equal(box.height,16);
    assert.equal(box.x,spec.x+80);
    assert.equal(box.width,80);
    samples.push(zoom);
    return true;
  }});
  const worker={setParameters:async()=>{},recognize:async()=>({data:{text,confidence}})};
  const value=await window.check(worker,{},sheet,'seatingCapacity',()=>read<until,prior);
  assert.ok(canvases.every(c=>!c.width&&!c.height));
  return {value,samples};
}
test('changing a weak seat count requires the whole unit and all four local reads',async()=>{
  assert.deepEqual(await review(),{value:7,samples:[3,2,3,4]});
  for(const args of [{prior:7},{prior:61},{prior:'8'},{confidence:84},{text:'7'},{text:'0명'},
    {text:'1kg'},{modern:true},{count:1},{count:3},{until:3}])
    assert.equal((await review(args)).value,undefined,JSON.stringify(args));
  for(const last of [{minConfidence:.94},{confidence:.96},{text:'8명'},{text:'7'},{text:'7kg'}])
    assert.equal((await review({last})).value,undefined,JSON.stringify(last));
});
