'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const crop=new vm.Script(fs.readFileSync(require.resolve('../assets/registration-crop.js'),'utf8'));
const plate='111가1111',vin='5ZZBC78D9SN821346',otherVin='SZZBC78D9SN821346';
const both={plate,vin},twice=text=>[[text,78],[text,90]];

// Exercise the public purchase/verify API with synthetic cells and scripted
// local OCR responses. No real document, account or network is involved.
async function check({expected=both,plates=[],vins=[],cancel=false,fill=false}={}){
  const row=y=>({x:210,y,width:200,height:24,numberCell:{x:80,y,width:124,height:24}});
  const boxes=[{...row(80),date:{x:210,y:50,width:200,height:24}},
    {x:10,y:110,width:400,height:24},row(140)];
  const ctx={
    save(){},restore(){},scale(){},translate(){},rotate(){},beginPath(){},rect(){},clip(){},
    drawImage(){},fillRect(){},putImageData(){},
    getImageData(x,y,w,h){return {data:new Uint8ClampedArray(w*h*4).fill(255)};}
  };
  const window={addEventListener(){}},calls={plate:[],vin:[]},observed={};
  let active=true,terminated=false,key;
  const worker={
    async setParameters(params){key=params.tessedit_char_whitelist?'vin':'plate';},
    async recognize(canvas){
      const i=calls[key].push(canvas.width)-1;
      const [text,confidence]=(key==='plate'?plates:vins)[i]||['',0];
      if(cancel&&key==='vin'&&i===1)active=false;
      return {data:{text,confidence}};
    },
    async terminate(){terminated=true;}
  };
  crop.runInNewContext({
    window,setInterval,clearInterval,setTimeout,clearTimeout,
    document:{createElement:()=>({getContext:()=>ctx,toBlob:done=>done({size:100})})},
    createImageBitmap:async()=>({width:420,height:600,close(){}}),
    SnoteRegistrationRegions:{paperFrames:()=>[],plan:()=>({width:420,height:600,angle:0,boxes})},
    loadVinOcrEngine:async()=>({createWorker:async()=>worker}),
    zc77Valid:(k,v)=>k==='plate'?/^\d{3}[가-힣]\d{4}$/.test(v):/^[A-HJ-NPR-Z0-9]{17}$/.test(v)
  });
  const api=window.SnoteRegistrationCrop,live=()=>active;
  const scan=await api.purchase({},live);
  assert.ok(api.masked(scan.blob));
  const result=fill?{...await scan.identifiers(live)}:await scan.verify(expected,live,observed);
  assert.equal(terminated,true);
  assert.equal(new Set(calls.vin).size,calls.vin.length);
  return {result,observed,calls};
}

test('both saved identifiers require two confident reads of each cell',async()=>{
  const {result,observed}=await check({plates:twice(plate),vins:twice(vin)});
  assert.equal(result,'match');
  assert.deepEqual(observed,both);
  for(const missing of [[],[[vin,98]],[[vin,88],[vin,77]],Array(5).fill([vin,77])]){
    const partial=await check({plates:twice(plate),vins:missing});
    assert.equal(partial.result,'unknown');
    assert.deepEqual(partial.observed,{plate});
  }
  for(const missing of [[],[[plate,98]],[[plate,78],[plate,77]]]){
    const partial=await check({plates:missing,vins:twice(vin)});
    assert.equal(partial.result,'unknown');
    assert.deepEqual(partial.observed,{vin});
  }
});

test('a conflicting identifier wins over an unreadable or matching identifier',async()=>{
  for(const plates of [[],[[plate,77]],twice(plate)]){
    assert.equal((await check({plates,vins:[[otherVin,40]]})).result,'mismatch');
  }
  assert.equal((await check({plates:[['112가1111',51]],vins:twice(vin)})).result,'mismatch');
});

test('a single saved identifier can match but a newly observed one remains a draft',async()=>{
  assert.equal((await check({expected:{plate},plates:twice(plate)})).result,'match');
  assert.equal((await check({expected:{vin},vins:twice(vin)})).result,'match');
  for(const expected of [{plate},{vin}]){
    const scan=await check({expected,plates:twice(plate),vins:twice(vin)});
    assert.equal(scan.result,'unknown');
    assert.deepEqual(scan.observed,both);
  }
});

test('agreeing retries can confirm a VIN, but cancellation never authorizes a match',async()=>{
  const reads={plates:twice(plate),vins:[71,88,76,89].map(confidence=>[vin,confidence])};
  assert.equal((await check(reads)).result,'match');
  const stopped=await check({plates:twice(plate),vins:twice(vin),cancel:true});
  assert.equal(stopped.result,'unknown');
  assert.deepEqual(stopped.observed,{});
});

test('new purchases keep independent confirmed values and reject conflicting VIN reads',async()=>{
  const fill={fill:true,plates:twice(plate)};
  assert.deepEqual((await check({...fill,vins:twice(vin)})).result,both);
  assert.deepEqual((await check({...fill,vins:[[otherVin,35],...twice(vin)]})).result,{plate});
});
