'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');

// Exercise the real bounded-cell preprocessing and local draft path. The
// canvas contains only synthetic strokes. A grey streak crossing the entire
// row is included by the wide threshold and excluded by the normal one.
const source=readFileSync(require.resolve('../assets/registration-crop.js'),'utf8')
  .replace('Object.freeze({choose,','Object.freeze({verifyIdentity,choose,');
const crop=new vm.Script(source);
const vin='ZZZABCDE1PA000001',plate='000공0000',code='A01-2-00000-0000-1100';
const clear={text:code,confidence:.997,minConfidence:.99};
async function read({tracked=true,scan=true,hasPlate=true,lines=[clear,clear,clear],
  seat='',stopAfter=0,english='',stripe=true,verify=false}={}){
  const row=y=>({x:210,y,width:200,height:24,numberCell:{x:80,y,width:124,height:24}});
  const boxes=[{...row(80),date:{x:210,y:50,width:200,height:24}},
    {x:10,y:110,width:400,height:24},row(140)];
  const localSpecs={specManagementNumber:{x:40,y:290,width:150,height:20},
    seatingCapacity:{x:40,y:400,width:54,height:16}};
  const sheet={width:420,height:600,cx:210,cy:300,scale:1,angle:0};
  const plan={...sheet,boxes,localSheet:{...sheet,boxes:[null,null,{...row(140),trackedAddress:tracked,localSpecs}]}};
  const noop=()=>{};
  const ctx={save:noop,restore:noop,scale:noop,translate:noop,rotate:noop,beginPath:noop,rect:noop,
    clip:noop,fillRect:noop,putImageData:noop,drawImage:noop,
    getImageData(x,y,w,h){
      const data=new Uint8ClampedArray(w*h*4).fill(255);
      if(!x&&!y&&w===7.5*h){
        if(stripe)for(let j=0;j<h;j++)data.fill(145,4*(j*w+Math.floor(w*.46)),4*(j*w+Math.floor(w*.54)));
        for(let i=0;i<21;i++){
          const left=Math.floor(w*(.15+.032*i));
          for(let j=Math.floor(h*.3);j<h*.72;j++)
            data.fill(40,4*(j*w+left),4*(j*w+left+Math.ceil(w*.012)));
        }
      }
      return {data};
    }};
  let active=true,reads=0,labels=0,alphabet='',requests=0;
  const worker={
    async setParameters(p){if(p.tessedit_char_whitelist!==undefined)alphabet=p.tessedit_char_whitelist;},
    async reinitialize(){},
    async recognize(){
      if(alphabet.includes('-')){requests++;return {data:{text:english,confidence:55}};}
      const text=alphabet?vin:++labels<=2?(hasPlate?plate:''):seat;
      return {data:{text,confidence:text?97:0}};
    },
    async terminate(){}
  };
  const window={addEventListener:noop,SnoteLocalLine:{async read(){
    const value=lines[reads++];
    if(reads===stopAfter)active=false;
    return value;
  }}};
  crop.runInNewContext({window,setTimeout,clearTimeout,setInterval,clearInterval,
    document:{createElement:()=>({getContext:()=>ctx})},
    createImageBitmap:async()=>({width:420,height:600,close:noop}),
    loadVinOcrEngine:async()=>({createWorker:async()=>worker}),
    zc77Valid:(key,value)=>value===(key==='vin'?vin:plate)});
  const result=await window.SnoteRegistrationCrop.verifyIdentity({},plan,verify?{vin,plate}:null,
    ()=>active,null,null,{readVin:scan});
  assert.equal(plan.boxes.length,3);
  assert.ok(!plan.boxes[2].localSpecs);
  return {result,reads,requests};
}

test('a failed wide preparation needs three independently rendered, identical complete codes',async()=>{
  const valid=await read();
  assert.deepEqual({...valid.result.localSpecs},{specManagementNumber:code});
  assert.equal(valid.reads,3);
  assert.equal(valid.requests,1);
  const pair=await read({seat:'7명'});
  assert.deepEqual({...pair.result.localSpecs},{specManagementNumber:code,seatingCapacity:7});
});

test('a conflicting code, weak glyph, cancelled or incomplete line vetoes the local recovery',async()=>{
  const other={...clear,text:code.slice(0,-1)+'2'};
  for(const lines of [[clear,other,clear],[clear,clear,other],[clear,clear],
    [{...clear,confidence:.989},clear,clear],[clear,{...clear,minConfidence:.969},clear],
    [clear,clear,{...clear,minConfidence:.969}],[clear,clear,{...clear,text:code.slice(1)}]]){
    assert.ok(!(await read({lines})).result?.localSpecs);
  }
  assert.ok(!(await read({english:other.text})).result?.localSpecs);
  assert.ok(!(await read({stopAfter:3})).result?.localSpecs);
});

test('no new standalone code outside the tracked draft, without a plate or in attachment verification',async()=>{
  for(const options of [{tracked:false},{scan:false},{hasPlate:false},{stripe:false}])
    assert.ok(!(await read(options)).result?.localSpecs);
  const check=await read({verify:true});
  assert.equal(check.result,'match');
  assert.equal(check.reads,0);
  assert.equal(check.requests,0);
});
