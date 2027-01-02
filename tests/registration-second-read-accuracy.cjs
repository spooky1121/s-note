'use strict';
// Optional measurement with the bundled on-device model on synthetic pictures.
//   PYTHON=python3 SNOTE_OCR_MODELS=/path node tests/registration-second-read-accuracy.cjs [--alternate|--uniform]
// 1 the same values are read again, 2 planted wrong values must never be
// confirmed, 3 blanked cells may only be filled with the printed value.
// First and second readings share a model family here, so this is not an
// independent check of Google Vision. No customer picture or request is used.
const {chromium}=require('./encar/node_modules/playwright');
const {examples,trial,sampleFor}=require('./registration-photo-layouts.browser.cjs');
const {spawnSync}=require('node:child_process'),http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const ROOT=path.resolve(__dirname,'..'),same=(a,b)=>String(a??'').replaceAll(' ','')===String(b??'').replaceAll(' ','');
const script=`
from snote_ocr.engine import Engine
from PIL import Image
import sys,json
engine=Engine(sys.argv[1])
for file in sys.argv[2:]:
    with Image.open(file) as image:
        size=image.size
        tokens=engine.read(image.convert('RGB'))
    words=[dict(symbols=[dict(text=c) for c in t['text']],boundingBox=dict(vertices=[dict(x=x,y=y) for x,y in t['polygon']]),confidence=t.get('confidence')) for t in tokens]
    print(json.dumps(dict(pages=[dict(width=size[0],height=size[1],blocks=[dict(paragraphs=[dict(words=words)])])],text=chr(10).join(t['text'] for t in tokens))))
`;
(async()=>{
 if(!process.env.SNOTE_OCR_MODELS)throw Error('SNOTE_OCR_MODELS must point to the local pinned models');
 const {extractRegistrationReport}=await import('../functions/_shared/registration-extract.mjs');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'snote-second-')),types={'.js':'text/javascript;charset=utf-8','.mjs':'text/javascript;charset=utf-8','.json':'application/json','.wasm':'application/wasm'};
 const server=http.createServer((q,a)=>{
   const url=decodeURIComponent(q.url.split('?')[0]),file=path.join(ROOT,url);
   if(url==='/')return a.setHeader('content-type','text/html;charset=utf-8'),a.end('<!doctype html><body></body>');
   if(!url.startsWith('/assets/')||!file.startsWith(path.join(ROOT,'assets')+path.sep)||!fs.existsSync(file)){a.statusCode=404;return a.end();}
   a.setHeader('content-type',types[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(a);
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
 try{
  const p=await browser.newPage();await p.goto('http://127.0.0.1:'+server.address().port+'/');
  for(const a of ['registration-regions','registration-crop','registration-local-line','registration-second-read'])await p.addScriptTag({url:'/assets/'+a+'.js'});
  const samples=[],files=[];
  for(const [i,row] of examples.entries()){
    const sample=sampleFor(row,i,!process.argv.includes('--uniform'),process.argv.includes('--alternate')),data=await p.evaluate(trial,{row,sample,exportImage:true});
    if(data.length<500)throw Error('Grid '+(i+1)+' failed. '+data);
    const file=path.join(dir,i+'.png');fs.writeFileSync(file,Buffer.from(data,'base64'));files.push(file);samples.push(sample);
  }
  const proc=spawnSync(process.env.PYTHON||'python3',['-c',script,process.env.SNOTE_OCR_MODELS,...files],{encoding:'utf8',maxBuffer:16*1024*1024,env:{...process.env,PYTHONPATH:path.join(ROOT,'services/registration-ocr')}});
  if(proc.status!==0)throw Error(proc.stderr||proc.error);
  const pages=proc.stdout.trim().split('\n').map(line=>JSON.parse(line)),again={},planted={},filled={};let ms=0,quiet=0,wrongs=0;
  const count=(table,key,name)=>{const row=table[key]??={cells:0};row.cells++;row[name]=(row[name]||0)+1;};
  for(const [i,sample] of samples.entries()){
    const {taxEvidence:t,cellCheck}=extractRegistrationReport(pages[i],{},true),bad={};
    for(const key of ['specManagementNumber','registrationFormat','seatingCapacity','grossWeightKg','displacementCc']){
      const v=String(t[key]??''),at=key==='registrationFormat'?v.search(/\d/):key==='specManagementNumber'?v.length-1:Math.min(2,v.length-1);
      if(/\d/.test(v[at]||'')){const x=v.slice(0,at)+(Number(v[at])+i%9+1)%10+v.slice(at+1);bad[key]=typeof t[key]==='number'?Number(x):x;}
    }
    if(t.fuelType)bad.fuelType=t.fuelType==='전기'?'휘발유':'전기';
    // Blank the cells by dropping each value's words before the parser.
    const empty=structuredClone(pages[i]),words=empty.pages[0].blocks[0].paragraphs[0],targets=['grossWeightKg','maxPayloadKg','displacementCc','fuelType','seatingCapacity'];
    const inside=(w,[x,y,a,b])=>{const v=w.boundingBox.vertices,cx=(v[0].x+v[2].x)/2,cy=(v[0].y+v[2].y)/2;return cx>x&&cx<x+a&&cy>y&&cy<y+b;};
    words.words=words.words.filter(w=>!targets.some(k=>cellCheck.cells[k]&&inside(w,cellCheck.cells[k])));
    empty.text=words.words.map(w=>w.symbols.map(s=>s.text).join('')).join('\n');
    const gap=extractRegistrationReport(empty,{},true).cellCheck;
    const out=await p.evaluate(async({b64,cellCheck,t,bad,gap})=>{
      const blob=await (await fetch('data:image/png;base64,'+b64)).blob(),S=SnoteRegistrationSecondRead,at=performance.now();
      const a=await S.check(blob,cellCheck,t),ms=performance.now()-at;
      return {a,ms,b:await S.check(blob,cellCheck,bad),f:await S.fill(blob,gap)};
    },{b64:fs.readFileSync(files[i]).toString('base64'),cellCheck,t,bad,gap});
    ms+=out.ms;
    let all=true;
    for(const key of Object.keys(cellCheck.cells)){
      const ok=same(t[key],sample[key]),v=out.a[key]||'unclear';if(v==='agree'&&!ok)wrongs++;
      count(again,key,v==='agree'&&!ok?'CONFIRMED WRONG':v);
      if(v!=='agree'&&!(key==='maxPayloadKg'&&t[key]===0&&/승용/.test(t.vehicleType||'')))all=false;
    }
    quiet+=all;
    for(const key of Object.keys(bad)){const v=out.b[key]||'unclear';if(v==='agree')wrongs++;count(planted,key,v==='agree'?'CONFIRMED WRONG':v);}
    for(const key of targets)if(gap.blanks?.[key]&&sample[key]!=null){const v=out.f[key];if(v!=null&&!same(v,sample[key]))wrongs++;count(filled,key,v==null?'left empty':same(v,sample[key])?'right':'WRONG');}
  }
  console.log('1 read again');console.table(again);console.log('2 planted wrong values');console.table(planted);console.log('3 blanked cells');console.table(filled);
  console.log({documents:samples.length,withoutAnyCheck:quiet,secondsPerDocument:Number((ms/samples.length/1000).toFixed(2)),wrong:wrongs});
  if(wrongs)process.exitCode=1;
 }finally{await browser.close();server.close();fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
