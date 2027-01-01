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
async function check({expected=both,plates=[],vins=[],cancel=false,fill=false,vinHeight=24,switchFailure}={}){
  const row=(y,height=24)=>({x:210,y,width:200,height,numberCell:{x:80,y,width:124,height}});
  const boxes=[{...row(80),date:{x:210,y:50,width:200,height:24}},
    {x:10,y:110,width:400,height:24},row(140,vinHeight)];
  const ctx={
    save(){},restore(){},scale(){},translate(){},rotate(){},beginPath(){},rect(){},clip(){},
    drawImage(){},fillRect(){},putImageData(){},
    getImageData(x,y,w,h){
      const data=new Uint8ClampedArray(w*h*4).fill(255);
      // Two closed loops in the bounding box of an OCR-misread glyph.
      if(x===90&&y===20&&w===12&&h===20){
        for(let row=1;row<19;row++)for(let col=1;col<11;col++){
          if(col===1||col===10||row===1||row===10||row===18)data.fill(0,4*(row*w+col),4*(row*w+col)+3);
        }
      }
      return {data};
    }
  };
  const window={addEventListener(){}},calls={plate:[],vin:[]},observed={};
  const models=[],passes=[];
  let vinCanvas;
  const fullWidths=[];
  let active=true,terminated=false,key,expire,workerError;
  const worker={
    async reinitialize(langs){
      models.push(langs.join('+'));
      if(switchFailure==='error')throw Error('model unavailable');
      if(switchFailure==='cancel')active=false;
      if(switchFailure==='timeout'||switchFailure==='worker'){
        if(switchFailure==='timeout')expire();
        else workerError(new Error('model unavailable'));
        return new Promise(()=>{});
      }
    },
    async setParameters(params){key=params.tessedit_char_whitelist?'vin':'plate';},
    async recognize(canvas){
      passes.push([key,models.at(-1)]);
      if(key==='vin')vinCanvas??=canvas;
      if(key==='vin'&&canvas===vinCanvas)fullWidths.push(canvas.width);
      const i=calls[key].push(canvas.width)-1;
      const [text,confidence,symbols]=(key==='plate'?plates:vins)[i]||['',0];
      if(cancel&&key==='vin'&&i===1)active=false;
      return {data:{text,confidence,symbols}};
    },
    async terminate(){terminated=true;}
  };
  crop.runInNewContext({
    window,setInterval,clearInterval,clearTimeout,
    setTimeout:fn=>{expire=fn;return setTimeout(fn,2000);},
    document:{createElement:()=>({getContext:()=>ctx,toBlob:done=>done({size:100})})},
    createImageBitmap:async()=>({width:420,height:600,close(){}}),
    SnoteRegistrationRegions:{paperFrames:()=>[],plan:()=>({width:420,height:600,angle:0,boxes})},
    loadVinOcrEngine:async()=>({createWorker:async(langs,oem,options)=>{
      models.push(langs.join('+'));
      assert.equal(options.langPath,'/assets/vendor/registration-ocr-1');
      assert.equal(options.cachePath,'snote-registration-ocr-1');
      workerError=options.errorHandler;
      return worker;
    }}),
    zc77Valid:(k,v)=>k==='plate'?/^\d{3}[가-힣]\d{4}$/.test(v):/^[A-HJ-NPR-Z0-9]{17}$/.test(v)
  });
  const api=window.SnoteRegistrationCrop,live=()=>active;
  const scan=await api.purchase({},live);
  assert.ok(api.masked(scan.blob));
  const result=fill?{...await scan.identifiers(live)}:await scan.verify(expected,live,observed);
  if(switchFailure==='worker')assert.equal(typeof workerError,'function');
  assert.equal(terminated,true);
  assert.equal(new Set(fullWidths).size,fullWidths.length);
  return {result,observed,calls,models,passes};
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

test('compact VIN cells still get distinct reads before reaching the enlargement cap',async()=>{
  for(const vinHeight of [8,10,12,13,15,16]){
    const data={plates:twice(plate),vins:twice(vin),vinHeight};
    const {result,calls}=await check(data);
    assert.equal(result,'match');
    assert.equal(calls.vin.length,2);
    assert.ok(calls.vin.every(width=>width<=(124+16)*4));
    assert.equal((await check({...data,vins:[[vin,99]]})).result,'unknown');
  }
});

test('VIN reads use English only, with plate-first verification and VIN-first draft extraction',async()=>{
  for(const fill of [true,false]){
    const {models,passes}=await check({plates:twice(plate),vins:twice(vin),fill});
    assert.deepEqual(models,fill?['eng','kor+eng']:['kor+eng','eng']);
    assert.equal(passes.length,4);
    for(const [key,model] of passes)assert.equal(model,key==='vin'?'eng':'kor+eng');
  }
});

test('language-switch failures can retain a confirmed VIN only in a live new-purchase draft',async()=>{
  for(const switchFailure of ['error','timeout','worker','cancel']){
    const data={plates:twice(plate),vins:twice(vin),switchFailure};
    const draft=await check({...data,fill:true});
    assert.deepEqual(draft.result,switchFailure==='cancel'?{}:{vin});
    assert.equal(draft.calls.plate.length,0);
    assert.deepEqual((await check({...data,fill:true,vins:[[vin,99]]})).result,{});
    const verified=await check(data);
    assert.equal(verified.result,'unknown');
    assert.deepEqual(verified.observed,{});
    assert.equal((await check({...data,plates:[['112가1111',50]]})).result,'mismatch');
  }
});

test('registration models use the tested fast English and Korean data, independent of the default cache',()=>{
  const {gunzipSync}=require('node:zlib'),{createHash}=require('node:crypto');
  for(const [lang,hash] of Object.entries({
    eng:'7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2',
    kor:'ec1749377d49ac38fb3d3cd05dd5e2a53359d329f359762bc638a81132109992'
  })){
    const model=fs.readFileSync(require.resolve('../assets/vendor/registration-ocr-1/'+lang+'.traineddata.gz'));
    assert.equal(createHash('sha256').update(gunzipSync(model)).digest('hex'),hash);
  }
});

test('two smaller plate sizes can confirm an otherwise unreadable plate',async()=>{
  const bad=['015224295',94],plates=[bad,bad,...twice(plate)];
  const scan=await check({plates,vins:twice(vin)});
  assert.equal(scan.result,'match');
  assert.equal(new Set(scan.calls.plate).size,4);
  assert.equal((await check({plates:plates.slice(0,3),vins:twice(vin)})).result,'unknown');
});

test('near-length VINs only trigger retries and never count toward a confirmed value',async()=>{
  const short=[vin.slice(0,-1),95],long=[vin+'5',95];
  const attempt=(...last)=>check({fill:true,plates:twice(plate),vinHeight:35,vins:[short,long,short,...last]});
  const recovered=await attempt(...twice(vin));
  assert.equal(recovered.calls.vin.length,5);
  assert.deepEqual(recovered.result,both);
  assert.deepEqual((await attempt([vin,99])).result,{plate});
  assert.deepEqual((await attempt([vin,99],[otherVin,99])).result,{plate});
  assert.deepEqual((await attempt(short,short)).result,{plate});
  const empty=await check({fill:true,plates:twice(plate),vins:[]});
  assert.equal(empty.calls.vin.length,3);
});

test('a closed glyph needs two independent spaced reads, preserving the other 16 characters',async()=>{
  const misread=vin.replace('8','S'),pos=misread.indexOf('S');
  const symbols=[...misread].map((text,i)=>({text,bbox:{x0:18+i*12,y0:20,x1:30+i*12,y1:40}}));
  const raw=[misread,92,symbols],spaced=[vin.slice(0,pos)+' '+vin.slice(pos),89];
  const scan=async vins=>(await check({fill:true,plates:twice(plate),vins})).result;
  assert.deepEqual(await scan([raw,spaced,raw,spaced]),both);
  const existing=await check({plates:twice(plate),vins:[raw,spaced,raw,spaced]});
  assert.equal(existing.result,'mismatch');
  assert.equal(existing.calls.vin.length,1);
  assert.deepEqual(await scan([raw,spaced]),{plate});
  assert.deepEqual(await scan([raw,[misread,98],raw,[misread,99]]),{plate});
  assert.deepEqual(await scan([raw,[otherVin,99],raw,spaced,raw,spaced]),{plate});
});

test('a letter O is never silently substituted for a digit in a VIN',async()=>{
  const number=vin.replace('2','0'),ambiguous=number.replace('0','O');
  const low=[number,0],again=[ambiguous,90];
  const result=await check({fill:true,vinHeight:35,plates:twice(plate),vins:[low,low,low,again,again]});
  assert.deepEqual(result.result,{plate});
});

test('subdividing a weak VIN confirms the same full string at two scales or leaves it blank',async()=>{
  const pos=4;
  const symbols=[...vin].map((text,i)=>({text,confidence:i===pos?44:95,
    bbox:{x0:18+i*12,y0:20,x1:29+i*12,y1:40}}));
  const group=(confidence=78,word=vin)=>[[vin,42,symbols],[word.slice(0,pos),99],
    [word[pos],confidence],[word.slice(pos+1),92]];
  const attempt=async (vins,opts={})=>(await check({fill:true,plates:twice(plate),vins,...opts})).result;
  assert.deepEqual(await attempt([...group(),...group()]),both);
  assert.deepEqual(await attempt(group()),{plate});
  assert.deepEqual(await attempt([...group(),...group(77)]),{plate});
  assert.deepEqual(await attempt([...group(),...group(99,otherVin)]),{plate});
  assert.deepEqual(await attempt([...group(),...group()],{cancel:true}),{});
  assert.equal(await attempt(group(99,otherVin),{fill:false}),'mismatch');
  const partial=group();
  partial[2]=['',98];
  assert.deepEqual(await attempt([...group(),...partial]),{plate});
});
