// Prepare form-library images only. Valid supported originals retain their exact bytes.
import { inspectFormImage } from './form-image-inspection.js?v=2.278';

export const IMAGE_LIMITS=Object.freeze({inputBytes:30*1024*1024,inputPixels:64000000,inputSide:20000,fallbackPixels:40000000,outputBytes:5*1024*1024,outputSide:4096,outputPixels:12000000,timeoutMs:20000});
const TYPES=Object.freeze({'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}),EXTENSIONS=Object.freeze({jpg:'image/jpeg',jpeg:'image/jpeg',jpe:'image/jpeg',jfif:'image/jpeg',png:'image/png',webp:'image/webp'}),ALIASES=Object.freeze({'image/jpg':'image/jpeg','image/pjpeg':'image/jpeg','image/x-jpeg':'image/jpeg','image/x-png':'image/png','image/x-webp':'image/webp'});
const error=code=>Object.assign(Error(code),{code}),u16be=(b,n)=>b[n]*256+b[n+1],u16le=(b,n)=>b[n]+b[n+1]*256,u24le=(b,n)=>b[n]+b[n+1]*256+b[n+2]*65536,u32be=(b,n)=>(b[n]*16777216+b[n+1]*65536+b[n+2]*256+b[n+3])>>>0,u32le=(b,n)=>(b[n]+b[n+1]*256+b[n+2]*65536+b[n+3]*16777216)>>>0;
const starts=(b,values)=>values.every((v,n)=>b[n]===v),ascii=(b,n,s)=>n+s.length<=b.length&&[...s].every((c,i)=>b[n+i]===c.charCodeAt(0));
function sniff(bytes){if(starts(bytes,[255,216,255]))return 'image/jpeg';if(starts(bytes,[137,80,78,71,13,10,26,10]))return 'image/png';if(ascii(bytes,0,'RIFF')&&ascii(bytes,8,'WEBP'))return 'image/webp';return null;}
function declared(type){const value=String(type||'').trim().toLowerCase();return Object.hasOwn(ALIASES,value)?ALIASES[value]:value;}
function extension(name){return String(name||'').match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase()||'';}
function acceptableMetadata(file,mime){const ext=extension(file.name),type=declared(file.type);return typeof file.name==='string'&&!!file.name.trim()&&[...file.name].length<=180&&!/[\u0000-\u001f\u007f\\/]/.test(file.name)&&Object.hasOwn(EXTENSIONS,ext)&&EXTENSIONS[ext]===mime&&[mime,'','application/octet-stream'].includes(type);}
function filename(name,mime){let base=String(name||'').normalize('NFC').replace(/[\u0000-\u001f\u007f\\/]/g,'_').trim().replace(/\.[^.]*$/,'').trim();if(!base)base='양식지';const suffix='.'+TYPES[mime];return [...base].slice(0,180-suffix.length).join('')+suffix;}
function orientation(bytes,start,end){
 if(!ascii(bytes,start,'Exif\0\0')||start+14>end)return 1;const t=start+6,little=ascii(bytes,t,'II');if(!little&&!ascii(bytes,t,'MM'))return 1;
 const read16=n=>little?u16le(bytes,n):u16be(bytes,n),read32=n=>little?u32le(bytes,n):u32be(bytes,n);if(read16(t+2)!==42)return 1;const at=t+read32(t+4);if(at<t||at+2>end)return 1;const count=read16(at);if(count>512||at+2+count*12>end)return 1;
 for(let n=at+2;n<at+2+count*12;n+=12)if(read16(n)===0x112&&read16(n+2)===3&&read32(n+4)===1){const value=read16(n+8);return value>=1&&value<=8?value:1;}return 1;
}
export function imageHeader(bytes,mime=sniff(bytes)){
 let width=0,height=0,rotate=1;
 if(mime==='image/jpeg'){
  let at=2,count=0;while(at+1<bytes.length&&++count<=4096){if(bytes[at++]!==255)break;while(bytes[at]===255)at++;const marker=bytes[at++];if(marker===218||marker===217)break;if(marker===1||marker>=208&&marker<=215)continue;if(at+2>bytes.length)break;const length=u16be(bytes,at),end=at+length;if(length<2||end>bytes.length)break;
   if(marker===225)rotate=orientation(bytes,at+2,end);if(marker>=192&&marker<=207&&![196,200,204].includes(marker)&&length>=8){if(width||height)throw error('IMAGE_PREP_DECODE');width=u16be(bytes,at+5);height=u16be(bytes,at+3);}at=end;
  }
 }else if(mime==='image/png'){if(bytes.length>=33&&ascii(bytes,12,'IHDR')&&u32be(bytes,8)===13){width=u32be(bytes,16);height=u32be(bytes,20);}}
 else if(mime==='image/webp'){
  let at=12,count=0;while(at+8<=bytes.length&&++count<=1024){const size=u32le(bytes,at+4),start=at+8,end=start+size;if(end>bytes.length)break;if(ascii(bytes,at,'ANIM')||ascii(bytes,at,'ANMF'))throw error('IMAGE_PREP_UNSUPPORTED');let w=0,h=0;
   if(ascii(bytes,at,'VP8X')&&size>=10){w=u24le(bytes,start+4)+1;h=u24le(bytes,start+7)+1;}
   else if(ascii(bytes,at,'VP8 ')&&size>=10&&starts(bytes.subarray(start+3,start+6),[157,1,42])){w=u16le(bytes,start+6)&16383;h=u16le(bytes,start+8)&16383;}
   else if(ascii(bytes,at,'VP8L')&&size>=5&&bytes[start]===47){const v=u32le(bytes,start+1);w=(v&16383)+1;h=(v>>>14&16383)+1;}
   if(w&&h){if(width&&height&&(width!==w||height!==h))throw error('IMAGE_PREP_DECODE');width=w;height=h;}at=end+(size&1);
  }
 }
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1)throw error('IMAGE_PREP_DECODE');
 if(width>IMAGE_LIMITS.inputSide||height>IMAGE_LIMITS.inputSide||width*height>IMAGE_LIMITS.inputPixels)throw error('IMAGE_PREP_DIMENSIONS');
 return Object.freeze({width,height,orientation:rotate,displayWidth:rotate>=5?height:width,displayHeight:rotate>=5?width:height});
}
function target(width,height,factor=1){const scale=Math.min(1,IMAGE_LIMITS.outputSide/width,IMAGE_LIMITS.outputSide/height,Math.sqrt(IMAGE_LIMITS.outputPixels/(width*height)))*factor;return {width:Math.max(1,Math.floor(width*scale)),height:Math.max(1,Math.floor(height*scale))};}
function result(file,original,source,output,changed=false,converted=false,reasons=[]){return Object.freeze({file,changed,converted,reasons:Object.freeze([...new Set(reasons)]),source:Object.freeze({name:original.name,size:original.size,width:source?.width??null,height:source?.height??null}),output:Object.freeze({name:file.name,size:file.size,width:output?.width??null,height:output?.height??null,mimeType:output?.mimeType??file.type})});}

export async function prepare(file,{isCurrent=()=>true,signal}={}){
 const deadline=Date.now()+IMAGE_LIMITS.timeoutMs;
 const guard=()=>{let valid=false;try{valid=!signal?.aborted&&isCurrent()===true;}catch{}if(!valid)throw error('CLIENT_CONTEXT_CHANGED');if(Date.now()>=deadline)throw error('IMAGE_PREP_TIMEOUT');};
 function wait(task,onLate){guard();return new Promise((resolve,reject)=>{let done=false;const finish=(ok,value)=>{if(done){if(ok)onLate?.(value);return;}done=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);if(ok){try{guard();resolve(value);}catch(e){onLate?.(value);reject(e);}}else reject(value);},abort=()=>finish(false,error('CLIENT_CONTEXT_CHANGED')),timer=setTimeout(()=>finish(false,error('IMAGE_PREP_TIMEOUT')),Math.max(1,deadline-Date.now()));signal?.addEventListener('abort',abort,{once:true});Promise.resolve().then(()=>{guard();return task();}).then(value=>finish(true,value),e=>finish(false,e));});}
 guard();if(!(file instanceof Blob)||typeof file.name!=='string'||file.size<1)throw error('CLIENT_INVALID_FILE');
 const prefix=new Uint8Array(await wait(()=>file.slice(0,32).arrayBuffer())),mime=sniff(prefix),imageCandidate=Object.hasOwn(EXTENSIONS,extension(file.name))||declared(file.type).startsWith('image/');
 if(!mime){if(imageCandidate)throw error(declared(file.type).startsWith('image/')&&!Object.hasOwn(TYPES,declared(file.type))?'IMAGE_PREP_UNSUPPORTED':'IMAGE_PREP_DECODE');return result(file,file,null,null);}
 if(file.size>IMAGE_LIMITS.inputBytes)throw error('IMAGE_PREP_TOO_LARGE');
 let bytes=new Uint8Array(await wait(()=>file.arrayBuffer()));guard();let inspected=null;
 try{inspected=inspectFormImage(bytes,mime);}catch{/* A valid browser decode is required before strict re-encoding. */}
 if(inspected){
  if(acceptableMetadata(file,mime))return result(file,file,inspected,inspected);
  const fixed=new File([file],filename(file.name,mime),{type:mime,lastModified:Number.isFinite(file.lastModified)?file.lastModified:Date.now()});guard();
  return result(fixed,file,inspected,inspected,true,false,[...(fixed.name!==file.name?['filename']:[]),...(fixed.type!==file.type?['mime']:[])]);
 }
 const header=imageHeader(bytes,mime),initial=target(header.displayWidth,header.displayHeight);bytes=null;let surface=null,release=()=>{},canvas=null;
 try{
  if(typeof createImageBitmap==='function'){
   try{const bitmap=await wait(()=>createImageBitmap(file,{imageOrientation:'from-image',resizeWidth:initial.width,resizeHeight:initial.height,resizeQuality:'high'}),late=>late?.close?.());if(bitmap.width!==initial.width||bitmap.height!==initial.height){bitmap.close();throw error('IMAGE_PREP_DIMENSIONS');}surface=bitmap;release=()=>bitmap.close();}
   catch(e){if(['CLIENT_CONTEXT_CHANGED','IMAGE_PREP_TIMEOUT'].includes(e?.code))throw e;if(header.width*header.height>IMAGE_LIMITS.fallbackPixels)throw error('IMAGE_PREP_DIMENSIONS');}
  }
  if(!surface){
   if(header.width*header.height>IMAGE_LIMITS.fallbackPixels)throw error('IMAGE_PREP_DIMENSIONS');const image=new Image(),url=URL.createObjectURL(file);let loaded;
   release=()=>{image.onload=null;image.onerror=null;image.removeAttribute('src');URL.revokeObjectURL(url);};
   if(typeof image.decode!=='function')loaded=new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(error('IMAGE_PREP_DECODE'));});image.decoding='async';image.src=url;
   try{await wait(()=>typeof image.decode==='function'?image.decode():loaded);}catch(e){if(['CLIENT_CONTEXT_CHANGED','IMAGE_PREP_TIMEOUT'].includes(e?.code))throw e;throw error('IMAGE_PREP_DECODE');}
   if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>IMAGE_LIMITS.fallbackPixels)throw error('IMAGE_PREP_DIMENSIONS');surface=image;
  }
  guard();canvas=document.createElement('canvas');const context=canvas.getContext('2d');if(!context)throw error('IMAGE_PREP_DECODE');let output=null,chosenMime='image/jpeg',resized=false,compressed=file.size>IMAGE_LIMITS.outputBytes;
  const encode=(type,quality)=>wait(()=>new Promise(resolve=>canvas.toBlob(resolve,type,quality)));
  for(const factor of [1,.82,.67]){
   const size=target(header.displayWidth,header.displayHeight,factor);canvas.width=size.width;canvas.height=size.height;context.clearRect(0,0,size.width,size.height);context.drawImage(surface,0,0,size.width,size.height);guard();
   if(mime==='image/png'&&factor===1){const blob=await encode('image/png');if(blob?.type==='image/png'&&blob.size<=IMAGE_LIMITS.outputBytes){output=blob;chosenMime='image/png';resized=size.width!==header.displayWidth||size.height!==header.displayHeight;break;}}
   context.globalCompositeOperation='destination-over';context.fillStyle='#fff';context.fillRect(0,0,size.width,size.height);context.globalCompositeOperation='source-over';
   for(const quality of [.94,.88,.8]){const blob=await encode('image/jpeg',quality);if(blob?.type==='image/jpeg'&&blob.size<=IMAGE_LIMITS.outputBytes){output=blob;chosenMime='image/jpeg';resized=size.width!==header.displayWidth||size.height!==header.displayHeight;compressed=compressed||factor<1||quality<.94;break;}}
   if(output)break;
  }
  if(!output)throw error('IMAGE_PREP_TOO_LARGE');const encoded=new Uint8Array(await wait(()=>output.arrayBuffer()));guard();const valid=inspectFormImage(encoded,chosenMime),prepared=new File([output],filename(file.name,chosenMime),{type:chosenMime,lastModified:Number.isFinite(file.lastModified)?file.lastModified:Date.now()});guard();
  return result(prepared,file,header,valid,true,true,['compatibility',...(resized?['resize']:[]),...(compressed?['compression']:[]),...(chosenMime!==mime?['format']:[]),...(prepared.name!==file.name?['filename']:[]),...(prepared.type!==file.type?['mime']:[])]);
 }catch(e){if(e?.code)throw e;throw error('IMAGE_PREP_DECODE');}
 finally{release();if(canvas){canvas.width=0;canvas.height=0;}}
}

if(typeof window==='object')window.SnoteFormImagePreparation=Object.freeze({prepare,IMAGE_LIMITS});
