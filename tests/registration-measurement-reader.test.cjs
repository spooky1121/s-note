'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {checkMeasurements}=require('../assets/registration-zero.js');

const pair={width:600,height:240,
  seatingCapacity:{value:12,box:[150,100,28,20]},
  maxPayloadKg:{value:0,box:[450,100,16,20]}};
const payload={...pair,seatingCapacity:undefined};
async function read(hints,observations,cancelAt=Infinity){
  let reads=0,closed=false;
  const canvas={getContext:()=>({fillRect(){},drawImage(){}})};
  // Browser APIs are isolated to this Node test process.
  const names=['document','createImageBitmap','SnoteLocalLine'];
  const prev=names.map(k=>Object.getOwnPropertyDescriptor(globalThis,k));
  try{
    globalThis.document={createElement:()=>canvas};
    globalThis.createImageBitmap=async()=>({width:600,height:240,close(){closed=true;}});
    globalThis.SnoteLocalLine={async read(){
      const [text,score=1]=observations[reads++];
      return {text,confidence:score,minConfidence:score};
    }};
    return await checkMeasurements(new Blob(['fixture']),hints,()=>reads<cancelAt);
  }finally{
    names.forEach((k,i)=>prev[i]?Object.defineProperty(globalThis,k,prev[i]):delete globalThis[k]);
    assert.equal(closed,true);
  }
}
test('a second crop at the same zoom does not verify a zero',async ()=>{
  assert.equal(await read(payload,[['0'],['0',.74],['0'],['0',.86]]),undefined);
  assert.deepEqual(await read(payload,[['0'],['0',.74],['0',.88],['0']]),{maxPayloadKg:0});
});
test('a disagreement or cancelled read drops both shifted cells',async ()=>{
  const votes=[['12'],['12'],['0'],['0'],['0'],['0']];
  assert.deepEqual(await read(pair,votes),{seatingCapacity:12,maxPayloadKg:0});
  assert.equal(await read(pair,[...votes.slice(0,5),['9']]),undefined);
  assert.equal(await read(pair,[['1'],...votes.slice(1)]),undefined);
  assert.equal(await read(pair,votes,5),undefined);
  assert.equal(await read(pair,[['12'],['12'],['0'],['0',.5],['0'],['0',.4]]),undefined);
});
