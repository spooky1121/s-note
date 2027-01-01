// Local optical cross-check for the server-selected kg cell only. Never
// infer a value from an 'O' or use the result without human confirmation.
(function(root,factory) {
  'use strict';
  if (typeof module==='object' && module.exports) module.exports=factory();
  else root.SnoteRegistrationZero=factory();
})(globalThis,function() {
  'use strict';
  function windows(image,boxes) {
    const {width,height}=image;
    if (width!==boxes.width || height!==boxes.height || !Array.isArray(boxes.references)
        || boxes.references.length!==2 || ![width,height].every(n=>Number.isInteger(n)&&n>0&&n<=10000)) return null;
    const patches=[];
    for (const box of [boxes.target,...boxes.references]) {
      if (!Array.isArray(box) || box.length!==4 || !box.every(Number.isInteger)) return null;
      const [left,top,bw,bh]=box;
      if (bw<8 || bw>120 || bh<14 || bh>160) return null;
      const pad=Math.ceil(bh/4), x=left-pad, y=top-pad, w=bw+2*pad,h=bh+2*pad;
      if (x<0 || y<0 || x+w>width || y+h>height || patches.some(p=>x<p.x+p.w && p.x<x+w && y<p.y+p.h && p.y<y+h)) return null;
      patches.push({x,y,w,h,bw,bh});
    }
    return patches;
  }
  // Isolate a single central ink component. Reject fragments, clipped
  // strokes and filled blobs even if their outer dimensions are similar.
  function glyph({w,h,bw,bh},pixels) {
    let darkest=255,lightest=0;
    for (const v of pixels) { darkest=Math.min(darkest,v); lightest=Math.max(lightest,v); }
    if (lightest-darkest<110) return null;
    const cutoff=(darkest+lightest)/2;
    const mask=Uint8Array.from(pixels,v=>v<cutoff?1:0);
    let result=null;
    for (let i=0;i<mask.length;i++) {
      if (!mask[i]) continue;
      let l=w,r=0,t=h,b=0;
      const queue=[i];
      mask[i]=0;
      for (const point of queue) {
        const x=point%w, y=Math.floor(point/w);
        l=Math.min(l,x); r=Math.max(r,x); t=Math.min(t,y); b=Math.max(b,y);
        for (let dy=-1;dy<=1;dy++) for (let dx=-1;dx<=1;dx++) {
          const n=point+dy*w+dx;
          if (x+dx>=0 && x+dx<w && mask[n]) { mask[n]=0; queue.push(n); }
        }
      }
      const width=r-l+1,height=b-t+1;
      if (l===0 || t===0 || r===w-1 || b===h-1 || width<9 || height<14 || width/height<0.43 || width/height>0.79
          || width<bw*.6 || width>bw*1.28 || height<bh*.66 || height>bh*1.22
          || Math.abs(l+r+1-w)>bw*.46 || Math.abs(t+b+1-h)>bh*.46) continue;
      if (result || queue.length<width*height*.22 || queue.length>width*height*.65) return null;
      const ink=new Uint8Array(width*height);
      for (const p of queue) ink[(Math.floor(p/w)-t)*width+p%w-l]=1;
      const mid=Math.floor(height/2)*width;
      if (ink[mid+Math.floor(width/2)] || !ink.slice(mid,mid+Math.ceil(width/3)).includes(1)
          || !ink.slice(mid+Math.floor(width*2/3),mid+width).includes(1)) return null;
      // Include antialiased boundary pixels for small digits.
      const density=new Float32Array((width+2)*(height+2));
      let power=0;
      for (let y=-1;y<=height;y++) for (let x=-1;x<=width;x++) {
        const v=(lightest-pixels[(y+t)*w+x+l])/(lightest-darkest);
        density[(y+1)*(width+2)+x+1]=v;
        power+=v*v;
      }
      result={width,height,density,power};
    }
    return result;
  }
  function agree(a,b) {
    if (Math.abs(a.width-b.width)>Math.max(1,a.width*.08)
        || Math.abs(a.height-b.height)>Math.max(1,a.height*.08)) return false;
    // Normalized grayscale correlation, allowing one pixel of alignment jitter.
    for (let dy=-1;dy<=1;dy++) for (let dx=-1;dx<=1;dx++) {
      let overlap=0;
      for (let y=0;y<a.height+2;y++) for (let x=0;x<a.width+2;x++)
        if (x+dx>=0 && x+dx<b.width+2 && y+dy>=0 && y+dy<b.height+2)
          overlap+=a.density[y*(a.width+2)+x]*b.density[(y+dy)*(b.width+2)+x+dx];
      if (overlap>=.90*Math.sqrt(a.power*b.power)) return true;
    }
    return false;
  }
  function compare(patches,read) {
    const [target,a,b]=patches.map(p=>glyph(p,read(p)));
    return !!(target && a && b && agree(a,b) && agree(target,a) && agree(target,b));
  }
  function verify(image,boxes) {
    try {
      const patches=windows(image,boxes);
      const {data,width,height}=image;
      if (!patches || !ArrayBuffer.isView(data) || data.BYTES_PER_ELEMENT!==1 || data.length!==width*height) return false;
      return compare(patches,({x,y,w,h})=>{
        const pixels=new Uint8Array(w*h);
        for (let j=0;j<h;j++) pixels.set(data.subarray((y+j)*width+x,(y+j)*width+x+w),j*w);
        return pixels;
      });
    } catch { return false; }
  }
  async function check(blob,boxes) {
    let bitmap;
    try {
      if (!boxes || !(blob instanceof Blob) || !windows(boxes,boxes) || boxes.width*boxes.height>16000000) return false;
      bitmap=await createImageBitmap(blob);
      const patches=windows(bitmap,boxes);
      if (!patches) return false;
      const canvas=document.createElement('canvas');
      return compare(patches,({x,y,w,h})=>{
        canvas.width=w; canvas.height=h;
        const ctx=canvas.getContext('2d',{willReadFrequently:true});
        ctx.fillStyle='white'; ctx.fillRect(0,0,w,h);
        ctx.drawImage(bitmap,x,y,w,h,0,0,w,h);
        const rgba=ctx.getImageData(0,0,w,h).data;
        const pixels=new Uint8Array(w*h);
        for (let i=0;i<pixels.length;i++) pixels[i]=Math.round(.299*rgba[i*4]+.587*rgba[i*4+1]+.114*rgba[i*4+2]);
        return pixels;
      });
    } catch { return false; }
    finally { bitmap?.close(); }
  }
  // Re-read just the bounded word at two independent render sizes. These
  // are draft observations, never a replacement for a direct field.
  async function checkMeasurements(blob,hints,live){
    const reader=globalThis.SnoteLocalLine;
    if(!reader?.read||!hints||!live()||!(blob instanceof Blob))return;
    let bitmap,canvas;
    try{
      bitmap=await createImageBitmap(blob);
      if(!live()||bitmap.width!==hints.width||bitmap.height!==hints.height||
          bitmap.width*bitmap.height>16000000)return;
      canvas=document.createElement('canvas');
      const ctx=canvas.getContext('2d',{willReadFrequently:true}),result={};
      for(const key of ['seatingCapacity','maxPayloadKg']){
        const candidate=hints[key];
        if(!candidate)continue;
        const {box,value}=candidate;
        if(!Array.isArray(box)||box.length!==4||!box.every(Number.isInteger)||
           !Number.isInteger(value)||(key==='seatingCapacity'?value<1||value>60:value<0||value>60000))return;
        const [x,y,w,h]=box;
        if(w<7||h<10||h>175||w>h*5||x<2||y<2||x+w+2>bitmap.width||y+h+2>bitmap.height)return;
        const scales=new Set();
        // A second margin at the same scale isn't an independent vote.
        // A competing numeral cancels the whole pair, including a valid zero.
        for(const extra of [2,0]){
          if(scales.size===2&&value!==0)break;
          for(const f of [2,3]){
            if(!live())return;
            const pad=Math.ceil(h*f*.2);
            const width=w+2*extra,height=h+2*extra;
            canvas.width=width*f+2*pad;canvas.height=height*f+2*pad;
            ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
            ctx.drawImage(bitmap,x-extra,y-extra,width,height,pad,pad,width*f,height*f);
            const d=await reader.read(canvas);
            if(!live()||d?.text?.trim()!==String(value))return;
            if(d.confidence>=.97&&d.minConfidence>=.95)scales.add(f);
          }
        }
        if(scales.size===2)result[key]=value;
      }
      // When Vision only found a shifted pair, neither part is reliable
      // without the other. A missing digit remains unresolved.
      if(hints.seatingCapacity&&hints.maxPayloadKg&&Object.keys(result).length!==2)return;
      if(Object.keys(result).length&&live())return result;
    }catch{return;}
    finally{bitmap?.close();if(canvas)canvas.width=canvas.height=0;}
  }
  return Object.freeze({verify,check,checkMeasurements});
});
