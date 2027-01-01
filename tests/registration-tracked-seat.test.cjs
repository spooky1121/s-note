'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');

const crop=new vm.Script(readFileSync(require.resolve('../assets/registration-crop.js'),'utf8')
  .replace('Object.freeze({choose,','Object.freeze({readLocalCell,choose,'));
const clean={text:'7명',confidence:.99,minConfidence:.98};
async function sample({lines=[clean,clean],confirmed=true,tracked=true,scan='',confidence=0,
  x=80,y=301,stop=0,missing=false}={}){
  const map=[218,241,260,280,300,320,352].map(y=>({y}));
  const interior={x,y,width:72,height:18,map};
  const seatingCapacity={x:83,y:302,width:66,height:16,map,interior:missing?null:interior};
  const sheet={height:550,width:410,cx:205,cy:275,scale:1,angle:0,
    boxes:[null,null,{y:110,height:20,trackedAddress:tracked,localSpecs:{seatingCapacity}}]};
  const noop=()=>{};
  const ctx={scale:noop,save:noop,restore:noop,translate:noop,rotate:noop,setTransform:noop,beginPath:noop,
    rect:noop,clip:noop,drawImage:noop,fillRect:noop,putImageData:noop,
    getImageData(x,y,w,h){return {data:new Uint8ClampedArray(w*h*4).fill(255)};}};
  const reads=[];
  const window={addEventListener:noop,SnoteLocalLine:{async read(canvas){
    reads.push([canvas.width,canvas.height]);return lines[reads.length-1];
  }}};
  const worker={setParameters:noop,async recognize(){return {data:{text:scan,confidence}};}};
  crop.runInNewContext({window,document:{createElement:()=>({getContext:()=>ctx})},
    SnoteRegistrationRegions:{mappedY:(map,x,y)=>y}});
  const seat=await window.SnoteRegistrationCrop.readLocalCell(worker,{width:410,height:550},
    sheet,'seatingCapacity',()=>!stop||reads.length<stop,null,{confirmed});
  return {seat,reads};
}
test('a verified local grid permits two full readings inside the four measured rules',async()=>{
  assert.deepEqual(await sample(),{seat:7,reads:[[144,36],[288,72]]});
  assert.deepEqual(await sample({scan:'11명',confidence:97}),{seat:11,reads:[]});
});
test('incomplete, conflicting, weak or cancelled readings do not supply a seat count',async()=>{
  for(const candidate of [{text:'6명'},{text:'7'},{text:'0명'},{text:'61명'},{text:'7명7'},
    {confidence:.979},{minConfidence:.949}]){
    assert.equal((await sample({lines:[clean,{...clean,...candidate}]})).seat,undefined);
  }
  assert.equal((await sample({lines:[clean]})).seat,undefined);
  assert.equal((await sample({stop:1})).seat,undefined);
});
test('no alternate read without an approved code, trusted grid and in-bounds interior',async()=>{
  for(const options of [{missing:true},{confirmed:false},{tracked:false},{x:210},{y:299},
    {scan:'9',confidence:98}]){
    assert.deepEqual(await sample(options),{seat:undefined,reads:[]});
  }
});
