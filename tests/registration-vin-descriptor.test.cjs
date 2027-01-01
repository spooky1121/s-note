'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const source=fs.readFileSync(require.resolve('../assets/registration-crop.js'),'utf8');
const window={addEventListener(){}};
vm.runInNewContext(source.replace('window.SnoteRegistrationCrop=Object.freeze({choose,',
  'window.SnoteRegistrationCrop=Object.freeze({confirmDescriptor,choose,'),{
  window,zc77Valid:(k,v)=>k==='vin'&&/^[A-HJ-NPR-Z0-9]{17}$/.test(v)
});
const {confirmDescriptor}=window.SnoteRegistrationCrop;

// Synthetic examples. A different, weak fourth glyph and a shorter
// line can locate an ambiguity. Neither is an accepted VIN.
const full='ZZZABDEF4TX123456',short=full.slice(0,4)+full.slice(5);
const weak=full.slice(0,3)+'Y'+full.slice(4);
const strong={text:full,confidence:.989,minConfidence:.89};
async function scan({initial=[weak],brief=[short,short],prior=[],reads=[strong,strong],cancel=false}={}){
  let active=true;
  const calls=[];
  const value=await confirmDescriptor(new Set(initial),brief,new Map(prior.map(v=>[v,true])),
    async(at,scale,gap)=>{
      calls.push([at,scale,gap]);
      if(cancel)active=false;
      return reads.shift();
    },()=>active);
  return {value,calls};
}

test('a repeated short descriptor can request two separate complete line reads',async()=>{
  const {value,calls}=await scan();
  assert.equal(value,full);
  assert.deepEqual(calls,[[4,2,.25],[4,3,.4]]);
  assert.equal((await scan({prior:[full]})).value,full);
});

test('a check digit or a shorter line cannot supply a missing character',async()=>{
  const wrongCheck=full.slice(0,8)+'X'+full.slice(9);
  const changed=short.slice(0,-1)+'2';
  for(const params of [
    {initial:[]},{initial:[full]},{initial:[weak,wrongCheck]},
    {brief:[short]},{brief:[short,changed]},{brief:[short.slice(1),short.slice(1)]},
    {prior:[wrongCheck]},{prior:[full,wrongCheck]},{reads:[strong]},
    {reads:[strong,{...strong,confidence:.979}]},{reads:[strong,{...strong,minConfidence:.79}]},
    {reads:[strong,{...strong,text:wrongCheck}]},{reads:[strong,{...strong,text:short}]},
    {cancel:true}
  ])assert.equal((await scan(params)).value,undefined);
});
