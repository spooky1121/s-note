'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const vm=require('node:vm');
const fs=require('node:fs');

const source=fs.readFileSync(require.resolve('../assets/registration-crop.js'),'utf8');
const script=new vm.Script(source.replace('window.SnoteRegistrationCrop=Object.freeze({choose,',
  'paint=draw;window.check=readOffsetGrid;window.SnoteRegistrationCrop=Object.freeze({choose,'));

async function scan({native=true,stop=99,weak=-1,change={}}={}){
  const spec={map:[{}],width:252,height:107,dividersY:[16,31,46,61,77]};
  const sheet={nativeGrid:native,boxes:[null,null,null,spec]};
  // These answers are observed at both scales. There is no dependency
  // between the EV badge, the number of digits and the seat count.
  const words=['7','최대적재량','승차정원','196','196/8000','전기','385','1650','1855'];
  const frames=[],scales=[];
  let i=0;
  const window={addEventListener(){},SnoteLocalLine:{read:async()=>{
    const j=i++;
    return {text:change[j]??words[j%words.length],confidence:.999,minConfidence:weak===j?.22:.997};
  }}};
  script.runInNewContext({window,draw(ctx,bitmap,plan,region,f){
    assert.equal(plan,sheet);assert.equal(region,spec);scales.push(f);return true;
  },document:{createElement(){
    const frame={getContext:()=>({scale(){},drawImage(){},fillRect(){}})};
    frames.push(frame);return frame;
  }}});
  const value=await window.check({},sheet,()=>i<stop);
  assert.ok(frames.every(c=>!c.width&&!c.height));
  return {value,scales};
}

test('a measured grid can move the full column down by one line',async()=>{
  assert.deepEqual(await scan(),{value:7,scales:[4,6]});
  assert.equal((await scan({change:{0:'3',9:'3'}})).value,3);
  assert.deepEqual(await scan({native:false}),{value:undefined,scales:[]});
});
test('require two consistent measurements, captions and voltage before assigning a shifted seat',async()=>{
  for(const change of [{0:'0'},{9:'5'},{0:'11',9:'11'},{1:'승차정원'},{2:'총중량'},
     {2:'승차절원',11:'승차절원'},{3:'5명'},{4:'65000'},{5:'경유'},{6:'4'},{7:'11'},{8:'0'},
     {12:'198'},{13:'196/8500'},{15:'388'},{16:'1620'},{17:'1830'}]){
    assert.equal((await scan({change})).value,undefined,JSON.stringify(change));
  }
  for(let weak=0;weak<18;weak++)assert.equal((await scan({weak})).value,undefined);
  for(const stop of [0,1,9,17,18])assert.equal((await scan({stop})).value,undefined);
});
