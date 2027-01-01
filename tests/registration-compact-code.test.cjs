'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(require.resolve('../assets/registration-crop.js'),'utf8');
const script=new vm.Script(src.replace('window.SnoteRegistrationCrop=Object.freeze({choose,',
  'window.probe=compactCodeCandidate;window.SnoteRegistrationCrop=Object.freeze({choose,'));
const sample='031-2-00000-0000-1100';
async function run(options={}){
  const dividersY=[16,31,46,61,76],spec={x:12,y:400,width:250,height:106,dividersY,
    rules:dividersY.flatMap(y=>[50,118,182].map(u=>[u,y,3,15])),
    map:[0,...dividersY,106].map(y=>({y:y+400,drift:.004,mid:134,bend:0}))};
  if(options.map===false)delete spec.map;
  if(options.unsafe)spec.y=180;
  const canvases=[];
  const document={createElement(){
    const raw=canvases.length===0;
    const ctx={scale(){},translate(){},rotate(){},resetTransform(){},fillRect(){},drawImage(){},putImageData(){},
      getImageData(x,y,w,h){
        const data=new Uint8ClampedArray(w*h*4).fill(255);
        if(raw){
          if(!options.missingStroke)for(let j=17;j<60;j++)
            for(const i of [119,183])data.fill(219,4*(w*j+i),4*(w*j+i)+3);
        }else{
          const f=h/14;
          if(!options.missingRule)data.fill(218,4*w*7*f,4*w*8*f);
          if(!options.blank)for(let j=f*5;j<f*11;j++){
            for(let i=Math.floor(w*.18);i<w*.74;i+=8)data.fill(45,4*(w*j+i),4*(w*j+i+3));
          }
        }
        return {data};
      }};
    const canvas={getContext:()=>ctx};canvases.push(canvas);return canvas;
  }};
  let n=0;
  const window={addEventListener(){},SnoteLocalLine:{read:async()=>({
    text:sample,confidence:.997,minConfidence:.97,...(++n===3?options.change:{})})}};
  script.runInNewContext({document,window});
  const result=await window.probe({width:540,height:750},spec,()=>!options.cancel||n<4);
  assert.ok(canvases.every(c=>!c.width&&!c.height));
  return {result,n};
}
test('four complete agreeing codes, two native scales and two intensities',async()=>{
  assert.deepEqual(await run(),{result:sample,n:4});
  for(const change of [{text:'031-2-00000-0000-1200'},{text:'031-2-00000-0000'},{text:'?'},{minConfidence:.93},{confidence:.98}]){
    assert.equal((await run({change})).result,undefined);
  }
  assert.equal((await run({cancel:true})).result,undefined);
});
test('no OCR outside the local grid, on blank paper, or without verified crossing strokes',async()=>{
  for(const options of [{map:false},{unsafe:true},{missingRule:true},{blank:true},{missingStroke:true}]){
    assert.deepEqual(await run(options),{result:undefined,n:0});
  }
});
