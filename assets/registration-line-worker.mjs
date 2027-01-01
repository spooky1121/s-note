// Same Korean CTC vocabulary and 48px line input as the offline OCR service.
import * as ort from './vendor/registration-ocr-2/ort.wasm.min.mjs';
const base=new URL('./vendor/registration-ocr-2/',import.meta.url);
ort.env.wasm.wasmPaths=base.href;
ort.env.logLevel='error';
ort.env.wasm.numThreads=1;
ort.env.wasm.proxy=false;
let model;
async function loadAsset(name){
  const response=await fetch(new URL(name,base),{mode:'same-origin',redirect:'error',credentials:'omit'});
  if(!response.ok)throw Error('Local OCR asset unavailable');
  return response;
}
async function prepare(){
  const [file,dictionary]=await Promise.all([loadAsset('ppocr_korean_rec.onnx'),loadAsset('alphabet.json')]);
  const [weights,letters]=await Promise.all([file.arrayBuffer(),dictionary.json()]);
  const session=await ort.InferenceSession.create(weights,{executionProviders:['wasm'],logSeverityLevel:3});
  return {session,letters};
}
// Bilinear sampling at destination pixel centers. Reverse RGB to BGR, then
// center and normalize each channel. Padding is zero in normalized space.
function pixels({width,height,data}){
  const source=new Uint8ClampedArray(data);
  const w=Math.min(2048,Math.ceil(48*width/height)),stride=Math.max(w,320),area=stride*48;
  const buffer=new Float32Array(area*3);
  for(let y=0;y<48;y++){
    const row=Math.max(0,(y+.5)*height/48-.5),y0=Math.floor(row),y1=Math.min(y0+1,height-1),fy=row-y0;
    for(let x=0;x<w;x++){
      const col=Math.max(0,(x+.5)*width/w-.5),x0=Math.floor(col),x1=Math.min(x0+1,width-1),fx=col-x0;
      for(let k=0;k<3;k++){
        const p=(y0*width+x0)*4+2-k,dx=(x1-x0)*4,dy=(y1-y0)*width*4;
        const top=source[p]*(1-fx)+source[p+dx]*fx;
        const bottom=source[p+dy]*(1-fx)+source[p+dy+dx]*fx;
        buffer[k*area+y*stride+x]=Math.round(top*(1-fy)+bottom*fy)/127.5-1;
      }
    }
  }
  source.fill(0);
  return new ort.Tensor('float32',buffer,[1,3,48,stride]);
}
async function recognize(line){
  const {session,letters}=await (model??=prepare());
  const input=pixels(line);
  let output;
  try{
    const result=await session.run({[session.inputNames[0]]:input});
    output=result[session.outputNames[0]];
    const [batch,steps,n]=output.dims;
    if(batch!==1||n!==letters.length||!steps||steps>1024)return null;
    const scores=output.data,confidence=[];
    let previous=-1,text='';
    for(let t=0;t<steps;t++){
      const offset=t*n;
      let best=0;
      for(let j=1;j<n;j++)if(scores[offset+j]>scores[offset+best])best=j;
      if(best&&best!==previous){
        const score=scores[offset+best];
        if(!Number.isFinite(score)||score<0||score>1.001)return null;
        text+=letters[best];
        confidence.push(Math.min(score,1));
      }
      previous=best;
    }
    if(!confidence.length)return null;
    return {text:text.normalize('NFC').trim(),confidence:confidence.reduce((a,b)=>a+b,0)/confidence.length,
      minConfidence:Math.min(...confidence),scores:confidence};
  }finally{input.dispose();output?.dispose();}
}
self.onmessage=async({data:line})=>{
  let result=null;
  try{result=await recognize(line);}catch{model=null;}
  self.postMessage({id:line.id,result});
};
