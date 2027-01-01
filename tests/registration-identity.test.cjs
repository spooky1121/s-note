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
async function check({expected=both,plates=[],vins=[],cancel=false,fill=false,vinHeight=24,faint=false,localSpecs,shift=0,switchFailure,spec,missingSpecs,lines,boundary,timers=[]}={}){
  const enlarged=[];
  let band=0;
  const row=(y,height=24)=>({x:210,y,width:200,height,numberCell:{x:80,y,width:124,height}});
  const boxes=[{...row(80),date:{x:210,y:50,width:200,height:24}},
    {x:10,y:110,width:400,height:24},row(140,vinHeight)];
  if(spec)boxes.push(spec);
  const ctx={
    save(){},restore(){},scale(){},translate(){},rotate(){},beginPath(){},rect(){},clip(){},
    drawImage(image){
      if(image.getContext&&this.imageSmoothingQuality==='high')enlarged.push(image.width);
    },
    fillRect(){},putImageData(){},
    getImageData(x,y,w,h){
      const data=new Uint8ClampedArray(w*h*4).fill(255);
      if(boundary?.startsWith('code-')&&x===0&&y===0&&w*36===h*154){
        const factor=h/36,rule=24*factor;
        const end=boundary==='code-gap'?rule-4*factor:rule;
        for(let i=0;i<21;i++){
          const left=Math.floor(w*(.1+.036*i));
          for(let j=13*factor;j<end;j++)data.fill(30,4*(j*w+left),4*(j*w+left+Math.round(w*.01)));
        }
        if(boundary!=='code-absent'&&!(boundary==='code-lost'&&factor===3))
          data.fill(20,4*(rule*w),4*((rule+1)*w));
      }
      if(boundary?.startsWith('cross-')&&x===0&&y===0&&w*36===h*154){
        const factor=h/36,rule=24*factor;
        const near=boundary==='cross-middle'||boundary==='cross-moved'&&factor===3;
        const end=boundary==='cross-open'?h:(near?32:29)*factor;
        if(boundary!=='cross-no-rule')data.fill(150,4*(rule*w),4*((rule+1)*w));
        for(let i=0;i<21;i++){
          const left=Math.floor(w*(.1+.036*i));
          for(let j=(near?19:16)*factor;j<end;j++){
            if(boundary==='cross-gap'&&j>=rule-1&&j<rule+2)continue;
            data.fill(30,4*(j*w+left),4*(j*w+left+Math.round(w*.01)));
          }
        }
      }
      if(boundary==='clipped'&&x===24&&y===24&&h===1)data.fill(40,0,3);
      if(boundary?.startsWith('tilt')&&x===0&&y===0&&(w===h||w*13===h*12)&&[104,156].includes(h)){
        if(band++===0)return {data};
        const index=(band-2)%6,step=h*24/52,right=index<3;
        const wide=(index!==0&&index!==5)||(index===5&&boundary==='tilt-long');
        const shift=boundary==='tilt-offset'&&index===4?.42:right?.49:.65;
        const end=Math.round(w*.68),start=end-Math.round(step*(wide?1.18:.27));
        for(let j=Math.round(h/2+step*(shift-.24));j<h/2+step*(shift+.24);j++){
          for(let col=start;col<end;col++)if(!wide||(col-start)%5<3)data.fill(40,4*(j*w+col),4*(j*w+col)+3);
        }
      }else if(boundary&&x===0&&y===0&&(w===h||w*13===h*12)&&[104,156].includes(h)){
        const seat=spec.layout==='modern'?3:4,index=band++%(seat+1);
        const step=h*24/52,wide=index!==seat||boundary==='long';
        const shift=boundary==='clipped'?-.24:boundary==='unaligned'&&index===2?.15:.5;
        const position=index&&(boundary==='right'||boundary==='partial'&&index>1)?.875:.68;
        const start=Math.round(w*position-step*(wide?1.1:.27)),end=Math.round(w*position);
        for(let j=Math.round(h/2+step*(shift-.2));j<h/2+step*(shift+.2);j++){
          for(let col=start;col<end;col++)if(!wide||(col-start)%5<3)data.fill(40,4*(j*w+col),4*(j*w+col)+3);
        }
      }else if(!boundary&&lines&&x===0&&y===0){
        const bars=w>=200?21:2;
        for(let i=0;i<bars;i++){
          const left=Math.floor(w*(bars===2?.48+.37*i:.15+.032*i));
          for(let j=Math.floor(h*.3);j<h*.72;j++)data.fill(40,4*(j*w+left),4*(j*w+left+Math.ceil(w*(bars===2?.07:.012))));
        }
      }
      if(faint&&x===0&&w>200){
        for(let row=Math.floor(.3*h);row<.7*h;row++)for(let col=0;col<w;col+=8){
          const i=(row*w+col)*4;
          data.fill(110,i,i+3);
        }
      }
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
  if(lines)window.SnoteLocalLine={read:async()=>lines.shift()||null};
  const models=[],passes=[],modes=[],broadReads=[];
  let vinCanvas,alphabet='';
  const fullWidths=[];
  let active=true,terminated=false,key,expire,workerError;
  const worker={
    async reinitialize(langs){
      models.push(langs.join('+'));
      if(switchFailure==='progress')expire();
      if(switchFailure==='error')throw Error('model unavailable');
      if(switchFailure==='cancel')active=false;
      if(switchFailure==='timeout'||switchFailure==='worker'){
        if(switchFailure==='timeout')expire();
        else workerError(new Error('model unavailable'));
        return new Promise(()=>{});
      }
    },
    async setParameters(params){
      if('tessedit_char_whitelist' in params){
        alphabet=params.tessedit_char_whitelist;
        key=alphabet?'vin':'plate';
      }
      if(params.tessedit_pageseg_mode)modes.push(params.tessedit_pageseg_mode);
    },
    async recognize(canvas){
      passes.push([key,models.at(-1)]);
      if(key==='vin')vinCanvas??=canvas;
      if(key==='vin'&&canvas===vinCanvas)fullWidths.push(canvas.width);
      const i=calls[key].push(canvas.width)-1;
      if(/[IOQ]/.test(alphabet))broadReads.push(i);
      const [text,confidence,symbols]=(key==='plate'?plates:vins)[i]||['',0];
      if(cancel&&key==='vin'&&i===1)active=false;
      return {data:{text,confidence,symbols}};
    },
    async terminate(){terminated=true;}
  };
  crop.runInNewContext({
    window,setInterval,clearInterval,clearTimeout,
    setTimeout:(fn,ms)=>{timers.push(ms);expire=fn;const id=setTimeout(fn,2000);id.unref();return id;},
    document:{createElement:()=>({getContext:()=>ctx,toBlob:done=>done({size:100})})},
    createImageBitmap:async()=>({width:420,height:600,close(){}}),
    SnoteRegistrationRegions:{paperFrames:()=>[],plan:(_,opts)=>({
      width:420,height:600,angle:0,boxes:opts.localOnly&&localSpecs?
        [boxes[0],boxes[1],{...boxes[2],y:boxes[2].y+shift,localSpecs}]:boxes
    })},
    loadVinOcrEngine:async()=>({createWorker:async(langs,oem,options)=>{
      models.push(langs.join('+'));
      assert.equal(options.langPath,'/assets/vendor/registration-ocr-1');
      assert.equal(options.cachePath,'snote-registration-ocr-1');
      workerError=options.errorHandler;
      return worker;
    }}),
    zc77Valid:(k,v)=>k==='plate'?/^\d{2,3}[가-힣]\d{4}$/.test(v):/^[A-HJ-NPR-Z0-9]{17}$/.test(v)
  });
  const api=window.SnoteRegistrationCrop,live=()=>active;
  const scan=await api.purchase({},live);
  assert.ok(api.masked(scan.blob));
  const result=fill?{...await scan.identifiers(live,undefined,missingSpecs)}:await scan.verify(expected,live,observed);
  if(switchFailure==='worker')assert.equal(typeof workerError,'function');
  assert.equal(terminated,true);
  assert.equal(new Set(fullWidths).size,fullWidths.length);
  return {result,observed,calls,models,passes,modes,enlarged,broadReads};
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

test('only a new draft can retry a faint plate and two separate scales must agree',async()=>{
  const initial=Array(7).fill(['',0]);
  const scan=(last,extra={})=>check({fill:true,faint:true,vins:twice(vin),plates:[...initial,...last],...extra});
  const {result,calls}=await scan(twice(plate));
  assert.deepEqual(result,both);
  assert.notEqual(calls.plate[7],calls.plate[8]);
  assert.deepEqual((await scan([[plate,91]])).result,{vin});
  assert.deepEqual((await scan([[plate,95],[plate,77]])).result,{vin});
  assert.deepEqual((await scan([[plate,98],['112가1111',90],...twice(plate)])).result,{vin});
  const saved=await scan(twice(plate),{fill:false});
  assert.equal(saved.result,'unknown');
  assert.equal(saved.calls.plate.length,7);
  assert.deepEqual(saved.observed,{vin});
  assert.deepEqual((await scan(twice(plate),{faint:false})).result,{vin});
});

test('spacing a split Hangul syllable preserves both digit groups and never counts one scale twice',async()=>{
  for(const text of [plate,plate.slice(1)]){
    const initial=Array(7).fill(['',0]);
    const digits=[text.replace('가','00'),95];
    const grouped=[text.replace('가',' 가 '),92];
    const scan=last=>check({fill:true,faint:true,vins:twice(vin),plates:[...initial,...last]});
    const {result,calls}=await scan([digits,grouped,digits,grouped]);
    assert.deepEqual(result,{plate:text,vin});
    assert.ok(calls.plate[8]>calls.plate[7]);
    assert.deepEqual((await scan([digits,grouped])).result,{vin});
    assert.deepEqual((await scan([digits,digits,digits,digits])).result,{vin});
    assert.deepEqual((await scan([[text,65],grouped])).result,{vin});
    assert.deepEqual((await scan([digits,grouped,digits,[text.replace('가','나'),97]])).result,{vin});
    const mismatched=[digits[0].replace(/^1/,'2'),91];
    assert.deepEqual((await scan([mismatched,grouped,mismatched,grouped])).result,{vin});
  }
});

test('a conflicting first plate requires three consistent draft retries and never authorizes verification',async()=>{
  const scan=(first,last,fill=true)=>check({fill,faint:true,vins:twice(vin),plates:[...first,...last]});
  const mixed=[['112가1111',93],['113가1111',89]];
  const strong=[...twice(plate),[plate,93]];
  assert.deepEqual((await scan(mixed,strong)).result,both);
  assert.deepEqual((await scan(mixed,twice(plate))).result,{vin});
  assert.deepEqual((await scan(mixed,[...twice(plate),['113가1111',91]])).result,{vin});
  assert.deepEqual((await scan([['222가1111',84],['333가1111',96]],strong)).result,{vin});
  const saved=await scan(mixed,strong,false);
  assert.equal(saved.result,'mismatch');
  assert.equal(saved.calls.plate.length,1);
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

const word=(v,score)=>[v,score,[...v].map((text,i)=>({text,confidence:94,
  bbox:{x0:18+i*12,y0:20,x1:29+i*12,y1:40}}))];
const parts=(v,score=90,cuts=[0,9,11,17])=>cuts.slice(1).map((end,i)=>[v.slice(cuts[i],end),score]);
const draft=async(vins,extra={})=>(await check({fill:true,plates:twice(plate),vins,...extra})).result;

test('strong individual symbols still need two independent readings of every VIN segment',async()=>{
  const line=[word(vin,45),...parts(vin)];
  assert.deepEqual(await draft([...line,...line]),both);
  assert.deepEqual(await draft([...line,word(vin,45),...parts(vin,77)]),{plate});
  assert.deepEqual(await draft([...line,word(vin,45),...parts(otherVin)]),{plate});
  const malformed=word(vin,45);
  malformed[2][8].bbox.x1=1000;
  assert.deepEqual(await draft([malformed,malformed]),{plate});
});

test('a narrow row can split smaller groups and returns to line mode after each single glyph',async()=>{
  const first=[word(vin,40),...parts(vin,50)];
  const small=[word(vin,40),...parts(vin,84,[0,2,3,6,8,9,17])];
  const input={fill:true,plates:twice(plate),vinHeight:18,vins:[...first,...first,...small,...small]};
  const {result,modes}=await check(input);
  assert.deepEqual(result,both);
  assert.deepEqual(modes,['7','10','7','10','7','10','7','10','7','7']);
  assert.deepEqual((await check({...input,vins:input.vins.slice(0,-1)})).result,{plate});
});

test('a draft can resolve one initial weak conflict only with two independent full confirmations',async()=>{
  const weak=[word(otherVin,55),...parts(vin,71)];
  const reads=[...weak,[vin,78],[vin,85]];
  assert.deepEqual(await draft(reads),both);
  assert.deepEqual(await draft([...weak,[vin,85],[vin,77]]),{plate});
  assert.deepEqual(await draft([...weak,[vin,98],[otherVin,91],...twice(vin)]),{plate});
  assert.deepEqual(await draft([word(otherVin,70),...reads.slice(1)]),{plate});
  const verify=await check({plates:twice(plate),vins:reads});
  assert.equal(verify.result,'mismatch');
  assert.equal(verify.calls.vin.length,1);
});

test('a draft with an uncertain serial needs two complete segment checks and the entire VIN',async()=>{
  const changed=vin.slice(0,-1)+(vin.endsWith('1')?'2':'1');
  const first=[word(changed,0),...parts(vin)];
  const retry=(v,score=90)=>[word(v,0),...parts(vin,score,[0,3,6,8,9,11,17])];
  assert.deepEqual(await draft([...first,...retry(changed),...retry(vin)]),both);
  assert.deepEqual(await draft([...first,...retry(changed),...retry(changed)]),{plate});
  assert.deepEqual(await draft([...first,...retry(changed),...retry(vin,77)]),{plate});
  assert.deepEqual(await draft([...first,...retry(otherVin),...retry(vin)]),{plate});
});

test('estimating ink levels on a faint row still requires two strong full readings',async()=>{
  const weak=[[vin,0],[vin,0]];
  const scan=async last=>check({fill:true,plates:twice(plate),faint:true,vins:[...weak,...last]});
  const {result,calls}=await scan(twice(vin));
  assert.deepEqual(result,both);
  assert.equal(calls.vin.length,4);
  assert.notEqual(calls.vin[2],calls.vin[3]);
  assert.deepEqual((await scan([[vin,80],[vin,77]])).result,{plate});
  assert.deepEqual((await scan([[vin,80],[otherVin,89],...twice(vin)])).result,{plate});
});

test('unclear lines can retry with a high-quality enlargement without counting a weak read',async()=>{
  const weak=[word(vin,35),...parts(vin,65)];
  const tries=[...weak,...weak,...weak,...weak];
  const scan=last=>check({fill:true,plates:twice(plate),vins:[...tries,...last]});
  const {result,enlarged}=await scan(twice(vin));
  assert.deepEqual(result,both);
  assert.ok(enlarged.length>0);
  assert.deepEqual((await scan([[vin,78],[vin,77]])).result,{plate});
  assert.deepEqual((await scan([[vin,78],[otherVin,97]])).result,{plate});
});

test('trimmed VIN retries require repeated full lines and two fresh complete confirmations',async()=>{
  const weak=[[vin,45],[vin,45]], blank=Array(10).fill(['',0]);
  const attempt=(last,head=weak,fill=true)=>check({fill,plates:twice(plate),faint:true,vins:[...head,...blank,...last]});
  const strong=twice(vin);
  const recovered=await attempt(strong);
  assert.deepEqual(recovered.result,both);
  assert.notEqual(recovered.calls.vin.at(-1),recovered.calls.vin.at(-2));
  for(const last of [[strong[0]],[strong[0],[vin,77]],[[otherVin,89],...strong]]){
    assert.deepEqual((await attempt(last)).result,{plate});
  }
  const grouped=(score=78)=>[word(vin,45),...parts(vin,score,[0,3,7,11,17])];
  assert.deepEqual((await attempt([...grouped(),...grouped()])).result,both);
  assert.deepEqual((await attempt([...grouped(),...grouped(77)])).result,{plate});
  assert.deepEqual((await attempt(strong,[...weak,[otherVin,88]])).result,{plate});
  assert.deepEqual((await attempt(strong,weak,false)).result,'unknown');
});

test('inconsistent zero-score lines only recover a draft after two matching enlarged lines',async()=>{
  const first=[otherVin,0],second=[vin,0],strong=twice(vin);
  const scan=(vins,options={})=>check({fill:true,plates:twice(plate),faint:true,vins,...options});
  const {result,calls}=await scan([first,second,...strong]);
  assert.deepEqual(result,both);
  assert.equal(calls.vin.length,4);
  assert.notEqual(calls.vin[2],calls.vin[3]);
  const changed=vin.slice(0,-1)+(vin.endsWith('1')?'2':'1');
  for(const vins of [
    [first,second,[vin,90]],
    [first,second,[vin,92],[vin,77]],
    [first,second,[vin,90],[otherVin,89]],
    [first,second,...twice(changed)],
    [first,[changed,0],...strong],
    [[otherVin,1],second,...strong],
    [first,[vin,10],...strong]
  ])assert.deepEqual((await scan(vins)).result,{plate});
  const saved=await scan([first,second,...strong],{fill:false});
  assert.equal(saved.result,'mismatch');
  assert.equal(saved.calls.vin.length,1);
});

test('an omitted VIN glyph needs matching reference positions and two complete independent rereads',async()=>{
  const i=7,left=vin.slice(0,i),right=vin.slice(i+1),short=[left+right,0];
  const uncertain=word(left+'O'+right,90);
  const split=(glyph=vin[i],score=90)=>[uncertain,[left,89],[glyph,score],[right,91]];
  const scan=(vins,extra={})=>check({fill:true,plates:twice(plate),faint:true,vins,...extra});
  const reads=[short,short,...split(),...split()];
  const {result,broadReads}=await scan(reads);
  assert.deepEqual(result,both);
  // Only the two positioning reads can use the broader alphabet.
  assert.deepEqual(broadReads,[2,6]);
  const changed=vin[i]==='1'?'2':'1';
  for(const vins of [
    [short,short,...split()],
    [short,short,...split(),...split(changed)],
    [short,short,...split(),...split('O')],
    [short,short,...split(),...split(vin[i],77)],
    [short,short,uncertain,[otherVin.slice(0,i),99],[vin[i],91],[right,91],...split()],
    [short,[otherVin.slice(0,i)+right,0],...split(),...split()]
  ])assert.deepEqual((await scan(vins)).result,{plate});
  assert.deepEqual((await scan(reads,{vinHeight:20})).broadReads,[]);
  const verified=await scan([short,short],{fill:false});
  assert.equal(verified.result,'unknown');
  assert.deepEqual(verified.broadReads,[]);
});


function lowerTable(modern=false){
  const cols=modern?[1,3,3,3,1,1,1,1]:[1,3,3,3,3,3];
  return {x:10,y:270,width:200,height:cols.length*24,layout:modern?'modern':undefined,
    dividersY:cols.slice(1).map((_,i)=>24*(i+1)),rowStarts:cols.map(()=>10),
    rules:cols.flatMap((count,i)=>[42,98,148].slice(0,count).map(x=>[x,24*i,4,24]))};
}

test('each missing value in a full grid is independently retried in a live purchase draft only',async()=>{
  const code='A01-1-00001-0001-0001';
  for(const modern of [false,true]){
    const spec=lowerTable(modern),vins=[...twice(vin),...twice(code)],plates=[...twice(plate),...twice('7 명')];
    const run=missingSpecs=>check({spec,fill:true,missingSpecs,vins,plates});
    const seats=await run({seatingCapacity:true});
    assert.deepEqual({...seats.result.localSpecs},{seatingCapacity:7});
    assert.equal(seats.calls.vin.length,2);
    assert.equal(seats.calls.plate[2],3*(16+(modern?48:52)));
    const number=await run({specManagementNumber:true});
    assert.deepEqual({...number.result.localSpecs},{specManagementNumber:code});
    assert.equal(number.calls.plate.length,2);
    assert.equal(number.calls.vin[2],2*(16+154));
    assert.equal((await run()).passes.length,4);
    assert.equal((await check({spec,vins,plates})).passes.length,4);
  }
});

test('ambiguous, partial or unsupported readings cannot fill a missing cell or erase its neighbour',async()=>{
  const code='A01-1-00001-0001-0001',missingSpecs={specManagementNumber:true,seatingCapacity:true};
  const run=(numbers,seats,spec=lowerTable())=>check({spec,fill:true,missingSpecs,
    vins:[...twice(vin),...numbers],plates:[...twice(plate),...seats]});
  for(const seats of [twice('7'),twice('61명'),[['7명',90],['5명',90]],[['7명',95],['7명',77]]]){
    assert.deepEqual({...(await run(twice(code),seats)).result.localSpecs},{specManagementNumber:code});
  }
  for(const numbers of [twice(code.slice(1)),[[code,89],[code.slice(0,-1)+'2',93]]]){
    assert.deepEqual({...(await run(numbers,twice('7명'))).result.localSpecs},{seatingCapacity:7});
  }
  const noDivider=lowerTable();
  noDivider.rules.shift();
  assert.equal((await run(twice(code),[],noDivider)).result.localSpecs.specManagementNumber,code);
  noDivider.rules[0][0]+=10;
  noDivider.rules=noDivider.rules.filter(r=>r[1]!==96);
  assert.equal((await run(twice(code),twice('7명'),noDivider)).passes.length,4);
  assert.deepEqual((await check({spec:lowerTable(),missingSpecs,fill:true,vins:twice(vin)})).result,{vin});
});

test('only aligned local cells with a printed unit and two matching reads can populate a clipped draft',async()=>{
  const localSpecs={specManagementNumber:{x:40,y:290,width:150,height:20},
    seatingCapacity:{x:40,y:400,width:54,height:16}};
  const code='A01-1-00001-0001-0001';
  const run=(codes,seats,shift=0)=>check({fill:true,localSpecs,shift,
    vins:[...twice(vin),...codes],plates:[...twice(plate),...seats]});
  const good=await run(twice(code),twice('7 명'));
  assert.equal(good.result.localSpecs.seatingCapacity,7);
  assert.equal(good.result.localSpecs.specManagementNumber,code);
  for(const [codes,seats,shift] of [
    [twice(code),twice('73')],[twice(code),twice('7')],[twice(code),twice('61명')],
    [twice(code),[['7명',78],['5명',88]]],[twice(code),[['7명',88],['7명',77]]],
    [twice(code.slice(1)),twice('7명')],[[[code,90],[code.slice(0,-1)+'2',80]],twice('7명')],
    [twice(code),twice('7명'),13]
  ])assert.deepEqual((await run(codes,seats,shift)).result,both);
  const verified=await check({localSpecs,vins:twice(vin),plates:twice(plate)});
  assert.equal(verified.result,'match');
  assert.deepEqual(verified.observed,both);
  assert.equal(verified.passes.length,4);
});

test('two marginal reads after repeated broken plate strings trigger independent draft confirmation',async()=>{
  const noise=Array(4).fill(['011000000',77]);
  const prior=Array(2).fill(['113가1111',82]);
  const scan=last=>check({fill:true,faint:true,vins:twice(vin),plates:[...noise,...prior,...last]});
  assert.deepEqual((await scan(twice(plate))).result,{vin});
  assert.deepEqual((await scan([...twice(plate),[plate,91]])).result,both);
  const saved=await check({faint:true,vins:twice(vin),plates:[...noise,...prior,...twice(plate)]});
  assert.equal(saved.result,'mismatch');
});

test('a faint syllable can be recovered only with fixed digits at three scales',async()=>{
  const initial=Array(7).fill(['',0]);
  const scan=last=>check({fill:true,faint:true,vins:twice(vin),plates:[...initial,...last]});
  const soft=['111나1111',70], good=[plate,92];
  assert.deepEqual((await scan([soft,good,good])).result,{vin});
  assert.deepEqual((await scan([soft,good,good,good])).result,both);
  assert.deepEqual((await scan([['111나1112',70],good,good,good])).result,{vin});
});

test('a failed segmentation never votes or replaces a successful first pass',async()=>{
  const low=word(vin,0);
  low[2][3].confidence=68;
  const split=(v,score)=>parts(v,score,[0,3,4,17]);
  const scan=(vins,options={})=>draft(vins,{faint:true,...options});
  const failed=[low,...split(otherVin,0)];
  assert.deepEqual(await scan([...failed,...twice(vin)]),both);
  assert.deepEqual(await scan([...failed,[vin,90]]),{plate});
  assert.deepEqual(await scan([...failed,[vin,90],[otherVin,95]]),{plate});
  assert.deepEqual(await scan([...failed,...twice(otherVin)]),{plate});
  assert.deepEqual(await scan([low,...split(otherVin,55),...twice(vin)]),{plate});
  assert.deepEqual(await scan([low,...split(vin,91),[vin,95]]),both);
  assert.deepEqual(await scan([...failed,...twice(vin)],{cancel:true}),{});
});

test('legacy fuel retry requires three complete printed hybrid readings, two identifiers and an empty cell',async()=>{
  const fuel='하이브리드(휘발유+전기)';
  const high=word(fuel,89);
  const scan=async (extra,options={})=>check({fill:true,missingSpecs:{fuelType:true},spec:lowerTable(),
    vins:twice(vin),plates:[...twice(plate),...extra],...options});
  const three=[high,word('|'+fuel,90),word(fuel,91)];
  assert.equal((await scan(three)).result.localSpecs.fuelType,fuel);
  const weak=word(fuel,95);
  weak[2][3].confidence=89;
  for(const last of [word(fuel,84),weak,word('하이브리드(경유+전기)',96),word('휘발유+전기',99),word('전기',99)]){
    assert.equal((await scan([high,high,last])).result.localSpecs,undefined);
  }
  for(const options of [{vins:[]},{plates:[]},{spec:lowerTable(true)},{missingSpecs:{}},{fill:false}]){
    assert.equal((await scan(three,options)).models.includes('kor'),false);
  }
});

test('opposite columns on a tilted modern form must independently corroborate the last row',async()=>{
  const run=async(boundary='tilt',digit='7',unit='명',score=94)=>(await check({
    spec:lowerTable(true),fill:true,boundary,missingSpecs:{seatingCapacity:true},
    vins:twice(vin),plates:[...twice(plate),['',0],['명',97],['7',95],[unit,96],[digit,score]],
    lines:['7','7'].map(text=>({text,confidence:.99,minConfidence:.98}))
  })).result.localSpecs?.seatingCapacity;
  assert.equal(await run(),7);
  assert.equal(await run('tilt-offset'),undefined);
  assert.equal(await run('tilt-long'),undefined);
  assert.equal(await run('tilt','8'),undefined);
  assert.equal(await run('tilt','7','kg'),undefined);
  assert.equal(await run('tilt','7','명',84),undefined);
});

test('a trimmed seat stroke needs an aligned row, two intact repeated readings and a printed unit',async()=>{
  const run=async(digit='7',score=94,unit='명',line='7')=>(await check({
    spec:lowerTable(false),fill:true,boundary:'clipped',missingSpecs:{seatingCapacity:true},
    vins:twice(vin),plates:[...twice(plate),['명',97],['7',95],[unit,96],[digit,score]],
    lines:['7',line].map(text=>({text,confidence:.99,minConfidence:.98}))
  })).result.localSpecs?.seatingCapacity;
  assert.equal(await run(),7);
  assert.equal(await run('8'),undefined);
  assert.equal(await run('7',84),undefined);
  assert.equal(await run('7',95,'kg'),undefined);
  assert.equal(await run('8',96,'명','8'),undefined);
});

test('a count shifted onto a rule needs a full series of displaced numeric rows, the printed unit and two matching digits',async()=>{
  for(const modern of [false,true]){
    const run=async(boundary,unit='명',last='7')=>(await check({
      spec:lowerTable(modern),fill:true,boundary,missingSpecs:{seatingCapacity:true},
      vins:twice(vin),plates:[...twice(plate),['',0],[unit,96],[unit,96]],
      lines:['7',last].map(text=>({text,confidence:.99,minConfidence:.98}))
    })).result.localSpecs?.seatingCapacity;
    assert.equal(await run('aligned'),7);
    assert.equal(await run('unaligned'),undefined);
    assert.equal(await run('right'),modern?undefined:7);
    assert.equal(await run('partial'),undefined);
    assert.equal(await run('long'),undefined);
    assert.equal(await run('aligned','kg'),undefined);
    assert.equal(await run('aligned','명','8'),undefined);
  }
});

test('bounded on-device grid retries require two complete strong reads and preserve conflicts',async()=>{
  const code='A01-1-00001-0001-0001',other=code.slice(0,-1)+'2';
  const high=text=>({text,confidence:.99,minConfidence:.91});
  const run=(lines,options={})=>check({fill:true,vins:twice(vin),plates:twice(plate),
    spec:lowerTable(),missingSpecs:{specManagementNumber:true},lines,...options});
  const pair=()=>[high(code),high(code)];
  assert.equal((await run(pair())).result.localSpecs?.specManagementNumber,code);
  for(const lines of [[high(code)], [high(code),high(other)], [high(code),{...high(code),confidence:.96}],
    [{...high(code),minConfidence:.84},high(code)], [high(code.slice(1)),high(code.slice(1))]]){
    assert.equal((await run(lines)).result.localSpecs,undefined);
  }
  const weakOther=[...twice(vin),[other,20]];
  assert.equal((await run(pair(),{vins:weakOther})).result.localSpecs,undefined);
  const missingSpecs={seatingCapacity:true};
  for(const modern of [false,true]){
    const opts={missingSpecs,spec:lowerTable(modern)};
    assert.equal((await run([high('7명'),high('7 명')],opts)).result.localSpecs?.seatingCapacity,7);
    for(const text of ['7','61명','0명','17kg']){
      assert.equal((await run([high(text),high(text)],opts)).result.localSpecs,undefined);
    }
  }
  const separated=(last='7',score=98,whole='명')=>run([high(whole),{...high('7'),minConfidence:.98},high(whole),{...high(last),minConfidence:.98}],{
    spec:lowerTable(true),missingSpecs,plates:[...twice(plate),['1875 kg',96],['명',96],['명',score]]
  });
  assert.equal((await separated()).result.localSpecs?.seatingCapacity,7);
  assert.equal((await separated('8')).result.localSpecs,undefined);
  assert.equal((await separated('7',84)).result.localSpecs,undefined);
  assert.equal((await separated('7',98,'61명')).result.localSpecs,undefined);
  const absent=pair();
  assert.equal((await run(absent,{vins:[]})).result.localSpecs,undefined);
  assert.equal(absent.length,2);
  assert.equal((await run(pair(),{plates:[]})).result.localSpecs?.specManagementNumber,code);
  const saved=pair();
  assert.equal((await run(saved,{fill:false})).result,'match');
  assert.equal(saved.length,2);
});

test('a separate on-device line reader only fills a draft from repeated complete VINs',async()=>{
  const line=(text,confidence=.997,minConfidence=.98)=>({text,confidence,minConfidence});
  const opts={fill:true,missingSpecs:{readVin:true},plates:twice(plate)};
  const run=async lines=>(await check({...opts,lines})).result;
  assert.equal((await run([line(vin),line(vin)])).vin,vin);
  assert.equal((await run([line(vin)])).vin,undefined);
  assert.equal((await run([line(vin),line(otherVin),line(vin)])).vin,undefined);
  assert.equal((await run([line(vin),line(vin,.99,.15)])).vin,undefined);
  const partial=vin.slice(0,5)+vin.slice(6);
  const recovered=await run(Array(14).fill(line(partial)));
  assert.equal(recovered.vin,undefined);
  assert.ok(recovered.vinFragments.length>=2&&recovered.vinFragments.every(v=>v===partial));
  const conflict=await check({...opts,lines:[line(vin),line(vin)],vins:[[otherVin,95]]});
  assert.equal(conflict.result.vin,undefined);
  const verify=await check({...opts,fill:false,lines:[line(vin),line(vin)]});
  assert.equal(verify.result,'unknown');
});

test('the local spec retry accepts an importer letter only on two complete matching reads',async()=>{
  const imported='07Z-2-00001-0002-1219';
  const high=text=>({text,confidence:.99,minConfidence:.91});
  const scan=async(a,b=a)=>(await check({fill:true,vins:twice(vin),plates:twice(plate),
    spec:lowerTable(),missingSpecs:{specManagementNumber:true},lines:[high(a),high(b)]})).result.localSpecs;
  assert.equal((await scan(imported))?.specManagementNumber,imported);
  assert.equal(await scan(imported,imported.replace('Z','P')),undefined);
  for(const value of ['07I','07O','07Q','17Z','0Z7'])assert.equal(await scan(value+imported.slice(3)),undefined);
});
test('the optional VIN check digit can only break a one-character descriptor tie',()=>{
  const js=fs.readFileSync(require.resolve('../assets/registration-crop.js'),'utf8');
  const {vinDigitAgrees,competingVin}=vm.runInNewContext(js.slice(js.indexOf('  function vinDigitAgrees'),
    js.indexOf('  // A second local recognizer'))+';({vinDigitAgrees,competingVin})');
  const example='1M8GDM9AXKP042788';
  const change=(i,letter)=>example.slice(0,i)+letter+example.slice(i+1);
  assert.equal(vinDigitAgrees(example),true);
  assert.equal(vinDigitAgrees(change(4,'E')),false);
  assert.equal(competingVin(example,change(4,'E')),false);
  assert.equal(competingVin(change(4,'E'),example),true);
  for(const other of [change(1,'D'),change(8,'2'),change(9,'L'),change(10,'S'),change(16,'2'),
    change(4,'M'),example.replace('GD','AE')]){
    assert.equal(competingVin(example,other),true);
  }
});
test('a weak full code can only trigger a retry, never vote or override another full code',async()=>{
  const text='A08-1-12345-0078-1212';
  const clear={text,confidence:.99,minConfidence:.96};
  const weak={text,confidence:.96,minConfidence:.73};
  const read=async lines=>(await check({fill:true,vins:twice(vin),plates:twice(plate),
    spec:lowerTable(),missingSpecs:{specManagementNumber:true},lines})).result.localSpecs?.specManagementNumber;
  assert.equal(await read([clear,weak,clear]),text);
  assert.equal(await read([weak,clear,weak,clear]),text);
  assert.equal(await read([weak,clear,weak,weak]),undefined);
  assert.equal(await read([clear,{...weak,text:text.replace('78','76')},clear,clear]),undefined);
});

test('tilted local seat cells require two exact, high-confidence unit-bearing reads and never replace an earlier read',async()=>{
  const code='A01-1-00001-0001-0001';
  const localSpecs={specManagementNumber:{x:40,y:290,width:150,height:20},
    seatingCapacity:{x:40,y:400,width:54,height:16,receding:true}};
  function read(lines,seats=[['',0]]){
    return check({fill:true,localSpecs,lines,vins:[...twice(vin),...twice(code)],
      plates:[...twice(plate),...seats]});
  }
  const valid={text:'7명',confidence:.99,minConfidence:.98};
  const result=await read([valid,valid]);
  assert.equal(result.result.localSpecs.seatingCapacity,7);
  assert.equal(result.result.localSpecs.specManagementNumber,code);
  for(const alternate of [{text:'8명'},{text:'7'},{text:'0명'},{text:'61명'},
    {confidence:.979},{minConfidence:.949}])
    assert.deepEqual((await read([valid,{...valid,...alternate}])).result,both);
  assert.deepEqual((await read([valid])).result,both);
  assert.deepEqual((await read([valid,valid],[['8명',80],['',0]])).result,both);
});

test('one uncertain code glyph only triggers independent full-line confirmations on a measured modern grid',async()=>{
  const code='Z43-1-12345-1234-1234',other=code.slice(0,-1)+'7';
  const run=async({second=code,third=code,final=code,english=code,score=78,
    weak=1,modern=true,minimum=.95,initial=.975,letterCode=code}={})=>{
    const uncertain={text:letterCode,confidence:initial,minConfidence:.56,
      scores:Array.from(code,(_,i)=>i<weak?.56:.998)};
    const strong=text=>({text,confidence:.991,minConfidence:minimum});
    const {result}=await check({fill:true,plates:twice(plate),spec:lowerTable(modern),
      missingSpecs:{specManagementNumber:true},
      vins:[...twice(vin),['',0],[code,89],[english,score]],
      lines:[uncertain,strong(second),strong(third),strong(final)]});
    return result.localSpecs?.specManagementNumber;
  };
  assert.equal(await run(),code);
  for(const options of [{letterCode:other},{second:other},{third:other},{final:other},
    {english:other},{score:77},{weak:2},{modern:false},{minimum:.94},{initial:.96}]){
    assert.equal(await run(options),undefined);
  }
});

test('a clipped code needs the same measured rule, three whole readings and independent English confirmation',async()=>{
  const code='A01-1-00001-0001-0001',different=code.slice(0,-1)+'2';
  const read=async({boundary='code-cut',english=code,score=78,a=code,b=code,c=code,
    low=.90,initial='',modern=true}={})=>{
    const lines=[a,b,c].map(text=>({text,confidence:.99,minConfidence:low}));
    const vins=[...twice(vin),[initial,0],[english,score]];
    const result=await check({fill:true,vins,plates:twice(plate),spec:lowerTable(modern),
      missingSpecs:{specManagementNumber:true},lines,boundary});
    return result.result.localSpecs?.specManagementNumber;
  };
  assert.equal(await read(),code);
  for(const scenario of [{boundary:'code-gap'},{boundary:'code-absent'},{boundary:'code-lost'},
    {english:different},{score:77},{initial:different},{a:different},{b:different},{c:different},
    {c:code.slice(0,-1)},{low:.89},{modern:false}])
    assert.equal(await read(scenario),undefined);
});

test('a rule through a code requires ink above and below it and three intact matching readings',async()=>{
  const code='Z01-1-00001-0001-0001',other=code.slice(0,-1)+'2';
  const read=async({boundary='cross-low',third=code,witness='',confidence=.99,minConfidence=.96}={})=>{
    const lines=[code,code,third].map(text=>({text,confidence,minConfidence}));
    const vins=[...twice(vin),['',0],['',0],[witness,0],['',0]];
    const result=await check({fill:true,vins,plates:twice(plate),spec:lowerTable(true),
      missingSpecs:{specManagementNumber:true},lines,boundary});
    return result.result.localSpecs?.specManagementNumber;
  };
  assert.equal(await read(),code);
  assert.equal(await read({boundary:'cross-middle'}),code);
  for(const scenario of [{boundary:'cross-gap'},{boundary:'cross-moved'},{boundary:'cross-no-rule'},
    {boundary:'cross-open'},{third:other},{third:code.slice(1)},{witness:other},
    {confidence:.98},{minConfidence:.91}])
    assert.equal(await read(scenario),undefined);
});

test('legacy code recovery needs three complete readings and two English suffix confirmations',async()=>{
  const js=fs.readFileSync(require.resolve('../assets/registration-crop.js'),'utf8');
  const code='A01-1-00001-0001-1234';
  const check=async({english=['1234','', '1234'],last=code,part='1234',score=90,miss=false}={})=>{
    const data=new Uint8ClampedArray(430*50*4).fill(255);
    for(let i=0;i<21;i++)for(let y=10;y<40;y++)data.fill(30,4*(430*y+10+i*20),4*(430*y+25+i*20));
    const ctx={fillRect(){},drawImage(){},getImageData:()=>({data})};
    const canvas=()=>({width:430,height:50,getContext:()=>ctx});
    const calls=[code,'1234',code,'1234',last,part];
    const lines={read:async()=>({text:calls.shift(),confidence:.99,minConfidence:.98})};
    const worker={setParameters:async()=>{},recognize:async()=>({data:{text:english.shift(),confidence:score}})};
    const read=vm.runInNewContext(js.slice(js.indexOf('  const specCode='),js.indexOf('  const specSeats='))+
      js.slice(js.indexOf('  async function legacyCodeEnd'),js.indexOf('  // Never encode these cells'))+';readCodeAtRule',{
        window:{SnoteLocalLine:lines},document:{createElement:canvas},
        prepareSpecLine:()=>true,codeAtRule:(_b,_s,_c,_src,f)=>miss&&f===3?undefined:'legacy'
      });
    return read(worker,{},null,null,()=>true);
  };
  assert.equal(await check(),code);
  for(const change of [{english:['1234','1235','1234']},{english:['1234','','']},
    {score:89},{part:'1235'},{last:code.slice(1)},{miss:true}])
    assert.equal(await check(change),undefined);
});

test('only a progressing purchase draft can extend the local deadline once',async()=>{
  const data={vins:twice(vin),plates:twice(plate),missingSpecs:{readVin:true}};
  const timers=[];
  const draft=await check({...data,timers,fill:true,switchFailure:'progress'});
  assert.deepEqual(timers,[36000,8000]);
  assert.equal(draft.result.vin,vin);
  assert.equal(draft.result.plate,plate);
  const verifyTimers=[];
  await check({...data,timers:verifyTimers,switchFailure:'timeout'});
  assert.deepEqual(verifyTimers,[18000]);
});
