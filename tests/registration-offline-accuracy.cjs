// Optional end-to-end evaluation of synthetic data, with the existing
// pinned local CPU OCR engine. No customer input, API credentials or requests.
'use strict';
const {chromium}=require('./encar/node_modules/playwright');
const {examples,trial,sampleFor}=require('./registration-photo-layouts.browser.cjs');
const {extractRegistrationReport}=require('../functions/_shared/registration-extract.mjs');
const {spawnSync}=require('node:child_process');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const compact=x=>String(x??'').replaceAll(' ','');
const script=`
from snote_ocr.engine import Engine
from PIL import Image
import sys,json
engine=Engine(sys.argv[1])
for file in sys.argv[2:]:
    with Image.open(file) as image:
        tokens=engine.read(image.convert('RGB'))
    words=[dict(symbols=[dict(text=c) for c in t['text']],
        boundingBox=dict(vertices=[dict(x=x,y=y) for x,y in t['polygon']]),
        confidence=t.get('confidence')) for t in tokens]
    page=dict(blocks=[dict(paragraphs=[dict(words=words)])])
    print(json.dumps(dict(pages=[page],text=chr(10).join(t['text'] for t in tokens))))
`;
async function benchmark(){
 const models=process.env.SNOTE_OCR_MODELS;
 if(!models)throw Error('SNOTE_OCR_MODELS must point to the local pinned models');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'snote-grid-'));
 const samples=[],images=[];
 try{
   const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
   try{
     const p=await browser.newPage();
     await p.route('**/*',route=>route.abort());
     for(const asset of ['registration-regions','registration-crop'])await p.addScriptTag({path:'assets/'+asset+'.js'});
     for(const [index,row] of examples.entries()){
       const sample=sampleFor(row,index,!process.argv.includes('--uniform'),process.argv.includes('--alternate'));
       const data=await p.evaluate(trial,{row,sample,exportImage:true});
       if(data.length<500)throw Error('Grid '+(index+1)+' failed. '+data);
       const file=path.join(dir,index+'.png');
       fs.writeFileSync(file,Buffer.from(data,'base64'));
       if(row[16]==='fold')for(const key of ['grossWeightKg','maxPayloadKg','displacementCc','seatingCapacity','specManagementNumber','fuelType'])delete sample[key];
       images.push(file);samples.push(sample);
     }
   }finally{await browser.close();}
   const proc=spawnSync(process.env.PYTHON||'python3',['-c',script,models,...images],{
     encoding:'utf8',maxBuffer:8*1024*1024,env:{...process.env,PYTHONPATH:path.resolve('services/registration-ocr')}});
   if(proc.status!==0)throw Error(proc.stderr||proc.error);
   const results=proc.stdout.trim().split('\n').map(line=>JSON.parse(line));
   if(results.length!==samples.length)throw Error('Missing OCR result');
   let total=0,success=0,wrong=0,complete=0;
   const fields={};
   for(const [index,sample] of samples.entries()){
     const {taxEvidence:t}=extractRegistrationReport(results[index],{},true);
     let exact=true;
     for(const [key,value] of Object.entries(sample)){
       if(value==null){
         if(t[key]!=null)throw Error('An electric battery was read as combustion displacement');
         continue;
       }
       const field=fields[key]??={total:0,correct:0};
       total++;field.total++;
       if(compact(t[key])===compact(value)){success++;field.correct++;}
       else{
         exact=false;
         if(process.env.VERBOSE)console.log(index+1,key,t[key],results[index].text.split('\n').slice(0,13).join(' '));
         if(t[key]!=null)wrong++;
       }
     }
     if(exact)complete++;
   }
   console.log({documents:samples.length,complete,total,success,wrong,missing:total-success-wrong,fields});
   if(!total || complete/samples.length<.9 || success/total<.9){
     throw Error('Synthetic document or field accuracy fell below 90%');
   }
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
benchmark().catch(e=>{console.error(e.message);process.exitCode=1;});
