// Only cropped vehicle cells go to OCR. Exclude both identifiers and
// the owner rows. Reviewed audit images have separate permissions.
(() => {
  'use strict';
  const reviewed=new WeakSet(),layouts=new WeakMap();
  let proposed=new WeakSet(),approvedAudit=new WeakSet(),masked=new WeakSet();
  let cancel=()=>{},epoch=0;
  // Estimate paper brightness in small tiles. Keep anti-aliased character
  // edges and colour, including when one side of a photo is in shadow.
  // When a printed number touches the top of its crop, aggressive contrast
  // can join small strokes. Exclude solid rules and large shadows.
  function inkAtTop(pixels,w,row){
    for(let y=row.top;y<row.top+3;y++){
      let dark=0;
      for(let x=0;x<row.right;x++){
        const i=(y*w+x)*4;
        if(pixels[i]+2*pixels[i+1]+pixels[i+2]<4*170)dark++;
      }
      if(dark<row.right*.02||dark>row.right*.20)return false;
    }
    return true;
  }
  function balance(ctx,w,h,codeRow,normalContrast=1.46){
    const frame=ctx.getImageData(0,0,w,h), pixels=frame.data;
    const soften=codeRow&&inkAtTop(pixels,w,codeRow);
    const step=Math.round(w/48), hist=new Uint32Array(256);
    for(let y=0;y<h;y+=step)for(let x=0;x<w;x+=step){
      const bottom=Math.min(h,y+step),right=Math.min(w,x+step);
      hist.fill(0);
      let count=0;
      for(let j=y;j<bottom;j++)for(let i=x;i<right;i++){
        const p=(j*w+i)*4;
        const lum=(pixels[p]+2*pixels[p+1]+pixels[p+2])>>2;
        // Synthetic white gutters and erased lines must not contribute to
        // paper brightness. Otherwise they leave dark bars over the labels.
        if(lum<254){hist[lum]++;count++;}
      }
      if(!count)continue;
      let paper=0,remaining=count*.84;
      while(paper<255&&(remaining-=hist[paper])>0)paper++;
      const gain=255/Math.max(110,paper);
      for(let j=y;j<bottom;j++)for(let i=x;i<right;i++){
        const p=(j*w+i)*4;
        const contrast=soften&&j>=codeRow.top&&j<codeRow.bottom&&i<codeRow.right ? .75 : normalContrast;
        for(let k=p;k<p+3;k++)pixels[k]=(pixels[k]*gain-224)*contrast+224;
      }
    }
    ctx.putImageData(frame,0,0);
  }
  function locate(bitmap,canvas,ctx,specsOnly,localOnly=false){
    function read({width,height,cx,cy,tilt},limit=1600,resample=false){
      const scale=Math.min(resample?1.5:1,limit/Math.max(width,height));
      canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.save();ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(-tilt);
      if(resample)ctx.imageSmoothingQuality='high';
      ctx.drawImage(bitmap,-cx*scale,-cy*scale,bitmap.width*scale,bitmap.height*scale);
      ctx.restore();
      const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data,data=new Uint8Array(rgba.length/4);
      for(let i=0;i<data.length;i++)data[i]=(rgba[i*4]+rgba[i*4+1]*2+rgba[i*4+2])>>2;
      return {image:{width:canvas.width,height:canvas.height,data},scale,cx,cy,tilt};
    }
    function check({image,scale,cx,cy,tilt},full=false,traceOnly=false){
      const plan=SnoteRegistrationRegions.plan(image,{specsOnly,localOnly:full,purchase:localOnly,traceOnly});
      return plan&&{...plan,scale,cx,cy,angle:plan.angle-tilt};
    }
    const {width,height}=bitmap;
    const scene=read({width,height,cx:width/2,cy:height/2,tilt:0});
    // A tightly framed photo can have a complete header but no left
    // margin on the lower table. Only use local cells from the full
    // photo if its header and the selected one align in source space.
    // Keep these cells separate from the strips used for the upload.
    // A downsampling gap can hide a lower ruling. Recheck the same sheet
    // at one other resolution and require all three measured header rows
    // to coincide. Only the original header is available for transmission.
    function withLocalCells(selected){
      const plan=withProjectedCells(withResampledCells(selected));
      // A faint rule on a small, tightly framed scan may survive only at
      // a larger scale. Keep the original remote strips unchanged. Require
      // an independent full grid and agreement of every vehicle row.
      if(!localOnly||!specsOnly||plan?.boxes.length!==3||plan.localSheet||
         !plan.boxes[2].legacyHeader||plan.boxes[1].x>width*.06||
         width>=height||height>1050||Math.abs(plan.angle)>.02||
         plan.cx!==scene.cx||plan.cy!==scene.cy||plan.scale!==1)return plan;
      const localGrid=SnoteRegistrationRegions.localLegacyGrid?.(scene.image,plan);
      if(localGrid)return {...plan,localSheet:{...plan,angle:0,boxes:[...plan.boxes,localGrid],nativeGrid:true}};
      const full=check(read({width,height,cx:scene.cx,cy:scene.cy,tilt:0},1600,true),true);
      if(full?.boxes.length===3){
        const darkGrid=SnoteRegistrationRegions.localDarkGrid?.(scene.image,plan);
        if(darkGrid)return {...plan,localSheet:{...plan,darkGrid}};
      }
      if(full?.boxes.length!==4||full.boxes[3].dividersY?.length!==5||
         Math.abs(full.angle-plan.angle)>.005)return plan;
      const aligned=plan.boxes.every((r,i)=>['x','y','width','height'].every(key=>
        Math.abs(full.boxes[i][key]/full.scale-r[key])<=r.height*.18));
      return aligned?{...plan,localSheet:{...full,codeOnly:true}}:plan;
    }
    function withProjectedCells(plan,inset=false){
      const probe=SnoteRegistrationRegions.localLegacyCells;
      if(!localOnly||!specsOnly||!probe||plan?.boxes.length!==3||plan.localSheet||
         !plan.boxes[2].legacyHeader||Math.abs(plan.angle)>.025||width>=height)return plan;
      // A fold can confine the measured sheet frame to the top half.
      // Reproject the header into the full source. The only new cells
      // are a local code/count pair. Never append them to the OCR blob.
      const {image,scale,cx,cy}=read({width,height,cx:width/2,cy:height/2,tilt:0},1300,true);
      const ratio=scale/plan.scale, [first,second,third]=plan.boxes;
      const x=Math.round(image.width/2+(plan.cx-cx)*scale+(second.x-plan.width/2)*ratio);
      const y=Math.round(image.height/2+(plan.cy-cy)*scale+(first.y-plan.height/2)*ratio);
      const pitch=(third.y-first.y)*ratio/2,span=Math.round(second.width*ratio);
      const localSpecs=probe(image,{x,y,span,pitch,inset});
      if(!localSpecs&&plan.boxes[2].trackedAddress&&!inset&&
         plan.angle===0&&plan.cx===scene.cx&&plan.cy===scene.cy&&
         plan.scale===scene.scale&&plan.width===scene.image.width&&plan.height===scene.image.height){
        const [first,second,third]=plan.boxes;
        const cells=probe(scene.image,{x:second.x,y:first.y,span:second.width,pitch:(third.y-first.y)/2});
        if(cells)return {...plan,localSheet:{...plan,boxes:[null,null,{...third,localSpecs:cells}]}};
      }
      if(!localSpecs)return plan;
      const boxes=[null,null,{y:y+2*pitch,height:pitch,localSpecs}];
      return {...plan,localSheet:{width:image.width,height:image.height,cx,cy,scale,angle:0,boxes}};
    }
    function withResampledCells(selected){
      const plan=withEdgeCells(selected);
      if(!localOnly||!specsOnly||plan?.boxes.length!==3||plan.localSheet)return plan;
      const limit=Math.floor(Math.max(plan.width,plan.height)*.93);
      if(limit<680)return plan;
      const extra=check(read({width:plan.width/plan.scale,height:plan.height/plan.scale,
        cx:plan.cx,cy:plan.cy,tilt:-plan.angle},limit),true);
      if(extra?.boxes.length!==4||Math.abs(extra.angle-plan.angle)>.005)return plan;
      const aligned=plan.boxes.every((b,i)=>{
        const r=extra.boxes[i];
        const dx=(r.x-extra.width/2)/extra.scale-(b.x-plan.width/2)/plan.scale;
        const dy=(r.y-extra.height/2)/extra.scale-(b.y-plan.height/2)/plan.scale;
        return Math.max(Math.abs(dx),Math.abs(dy),Math.abs(r.width/extra.scale-b.width/plan.scale),
          Math.abs(r.height/extra.scale-b.height/plan.scale))<=.25*b.height/plan.scale;
      });
      return aligned?{...plan,localSheet:extra}:plan;
    }
    function withEdgeCells(plan){
      if(!localOnly||plan?.boxes.length!==3||plan.boxes[1].x>plan.width*.06||
         Math.abs(plan.angle)>.02)return plan;
      const whole=check(scene,true),cells=whole?.boxes[2]?.localSpecs;
      if(!cells||whole.boxes.length!==3||Math.abs(plan.angle-whole.angle)>.01)return plan;
      const aligned=plan.boxes.every((r,i)=>{
        const ref=whole.boxes[i];
        const dx=plan.cx+(r.x-plan.width/2)/plan.scale-whole.cx-(ref.x-whole.width/2)/whole.scale;
        const dy=plan.cy+(r.y-plan.height/2)/plan.scale-whole.cy-(ref.y-whole.height/2)/whole.scale;
        const dw=r.width/plan.scale-ref.width/whole.scale;
        return Math.max(Math.abs(dx),Math.abs(dy),Math.abs(dw))<=.25*r.height/plan.scale;
      });
      return aligned?{...plan,localSheet:whole}:plan;
    }
    // Tall phone screenshots can contain one bright scan framed by two
    // black bands. Measure only that single sheet. Do not use a UI bar
    // or the inferred page edge as a cell boundary.
    function phoneScan(){
      if(!localOnly||!specsOnly||scene.scale!==1||width<480||width>640||
        width/height>=.45)return null;
      const src=scene.image.data,bands=[];
      let start=-1;
      for(let y=0;y<=height;y++){
        let dark=0;
        if(y<height)for(let x=0;x<width;x++)dark+=src[y*width+x]<48;
        if(dark>=.96*width){
          if(start<0)start=y;
        }else if(start>=0){
          if(y-start>=width*.09)bands.push([start,y]);
          start=-1;
        }
      }
      if(bands.length!==2)return null;
      const top=bands[0][1],bottom=bands[1][0],span=bottom-top;
      if(span<width*1.25||span>width*1.5||top>=width*.75||
        height-bottom>=width*.85)return null;
      let white=0;
      for(let i=top*width;i<bottom*width;i++)white+=src[i]>=245;
      if(white<span*width*.70)return null;
      // Use the same bilinear sample grid across browsers. Only lighten
      // narrow scan shadows in the header. No ink is added or projected.
      const scale=1.5,cx=width/2,cy=(top+bottom)/2;
      const w=Math.round(width*scale),h=Math.round(span*scale);
      const data=new Uint8ClampedArray(w*h),hist=new Uint16Array(256);
      for(let y=0;y<h;y++){
        const v=(y+.5-h/2)/scale+cy-.5,j=Math.floor(v),b=v-j;
        hist.fill(0);
        for(let x=0;x<w;x++){
          const u=(x+.5-w/2)/scale+cx-.5,i=Math.floor(u),a=u-i;
          const p=j*width+i;
          const value=i<0||i+1>=width?255:
            (src[p]*(1-a)+src[p+1]*a)*(1-b)+(src[p+width]*(1-a)+src[p+width+1]*a)*b;
          data[y*w+x]=value;
          hist[data[y*w+x]]++;
        }
        if(y>=h*.4)continue;
        let paper=0,n=Math.round(w*.95);
        while(paper<255&&(n-=hist[paper])>=0)paper++;
        const shadow=(255-paper)*1.2;
        if(shadow>0&&shadow<=50)for(let x=0;x<w;x++)data[y*w+x]+=shadow;
      }
      // Reuse every existing privacy and specification test. Neither
      // partial matches nor a local-only substitute can grant approval.
      const plan=check({image:{width:w,height:h,data},scale,cx,cy,tilt:0});
      if(plan?.boxes.length!==4||Math.abs(plan.angle)>.012)return null;
      const [a,b,c,d]=plan.boxes;
      if(b.width<w*.9||Math.abs(a.x-c.x)>w*.012||a.x<w*.43||
        a.y<h*.08||c.y+c.height>h*.29||d.x>w*.08||d.x+d.width>w*.53||
        d.y<h*.42||d.y+d.height>h*.8)return null;
      return plan;
    }
    // Very thin printed lines may align with a downsampling gap.
    // Retry only a single scene, using the original bitmap and a full
    // measurement of all four regions. Never reuse a guessed boundary.
    function smaller(){
      if(!localOnly||!specsOnly)return null;
      const page={width,height,cx:width/2,cy:height/2,tilt:0};
      if(Math.max(width,height)>1280){
        const other=check(read(page,1280));
        if(other?.boxes.length===4)return other;
        // A receding legacy sheet can have both lower borders farther
        // inside the header. Retain only an independently measured pair
        // with all seven lower rules and both privacy rows accounted for.
        if(other?.boxes[2]?.legacyHeader&&other.boxes.length===3){
          const measured=withProjectedCells(other,true);
          if(measured.localSheet)return measured;
        }
      }
      // Resampling is only for measuring the grid. Paint the validated
      // cells from the original bitmap, not a filtered or enlarged copy.
      if(width>=height||width<600||width/height<.58)return null;
      const measured=check(read(page,1300,true),false,true);
      if(measured?.boxes.length===4)return measured;
      if(height>1600){
        const larger=check(read(page,1600,true),false,true);
        if(larger?.boxes.length===4)return larger;
      }
      return null;
    }
    // A phone's dark toolbars can look like several independent pages.
    // Try the strict single-page detector before counting paper frames.
    const phone=phoneScan();
    if(phone)return phone;
    let frames=SnoteRegistrationRegions.paperFrames(scene.image);
    const visiblePaper=frames.length>0;
    // A brightness gradient may split a single sheet into overlapping
    // rectangles. Only accept a full-frame match with one complete grid.
    if(frames.length===2){
      const [a,b]=frames,{width:w,height:h}=scene.image;
      const overlap=(Math.min(a.cx+a.width/2,b.cx+b.width/2)-Math.max(a.cx-a.width/2,b.cx-b.width/2))*
        (Math.min(a.cy+a.height/2,b.cy+b.height/2)-Math.max(a.cy-a.height/2,b.cy-b.height/2));
      if(Math.abs(a.tilt)+Math.abs(b.tilt)<.04&&overlap>.02*w*h&&
        (Math.min(a.width,b.width)>.97*w||Math.min(a.height,b.height)>.97*h)){
        const whole=check(scene);
        if(whole?.boxes.length===4)return whole;
      }
    }
    if(!visiblePaper){
      const original=check(scene);
      if(original)return withLocalCells(original);
      frames=SnoteRegistrationRegions.paperFrames(scene.image,true);
    }
    if(frames.length>4)return null;
    let found=null;
    for(let i=0;i<frames.length;i++){
      const frame=frames[i];
      // Re-read the sheet from the source. Enlargement of a downsampled
      // photograph loses the fine lines that separate the owner cells.
      const s=scene.scale;
      if(Math.min(frame.width,frame.height)/s<360)continue;
      const match=check(read({width:frame.width/s,height:frame.height/s,tilt:frame.tilt,
        cx:width/2+(frame.cx-scene.image.width/2)/s,cy:height/2+(frame.cy-scene.image.height/2)/s}));
      if(!match)continue;
      if(found)return null;
      found=match;
      // Each band on a light surface has two possible reading directions.
      if(!visiblePaper&&i%2===0)i++;
    }
    // Already tightly framed scans still use the original local detector.
    if(visiblePaper&&frames.length===1&&found?.boxes.length!==4){
      const whole=check(scene);
      if(!found)return withLocalCells(whole||smaller());
      if(whole?.boxes.length===4&&Math.cos(found.angle-whole.angle)>.995)return whole;
    }
    if(!found&&!frames.length)return smaller();
    return withLocalCells(found);
  }
  function paint(ctx,bitmap,plan,r,factor,gap,top){
    const {width,height,angle,scale,cx,cy}=plan;
    ctx.save();
    ctx.beginPath();ctx.rect(gap,top,r.width,r.height);ctx.clip();
    if(r.map){
      // Invert the measured row curvature back into the source. The
      // scratch buffer never goes to the encoder and is cleared per row.
      const scratch=document.createElement('canvas');
      const {mappedY}=SnoteRegistrationRegions;
      const left=Math.floor(gap*factor),right=Math.ceil((gap+r.width)*factor);
      const xs=[],ys=[];
      let low=height,high=0;
      for(let column=left;column<right;column++){
        const x=r.x+(column+.5)/factor-gap;
        const a=mappedY(r.map,x,r.y),b=mappedY(r.map,x,r.y+r.height);
        if(a<0||b>height||b-a<r.height*.7||b-a>r.height*1.3){ctx.restore();return false;}
        low=Math.min(low,a);high=Math.max(high,b);
        xs.push(a);ys.push(b);
      }
      scratch.width=right-left;scratch.height=Math.ceil((high-low)*factor);
      const src=scratch.getContext('2d');
      src.scale(factor,factor);
      src.translate(width/2-r.x+gap-left/factor,height/2-low);
      src.rotate(angle);
      src.drawImage(bitmap,-cx*scale,-cy*scale,bitmap.width*scale,bitmap.height*scale);
      ctx.setTransform(1,0,0,1,0,0);
      for(let i=0;i<xs.length;i++){
        ctx.drawImage(scratch,i,(xs[i]-low)*factor,1,(ys[i]-xs[i])*factor,
          i+left,top*factor,1,r.height*factor);
      }
      scratch.width=scratch.height=0;
    }else{
      ctx.translate(gap-r.x+width/2,top-r.y+height/2);
      ctx.rotate(angle);
      ctx.drawImage(bitmap,-cx*scale,-cy*scale,bitmap.width*scale,bitmap.height*scale);
    }
    ctx.restore();
    return true;
  }
  // Distinguish a closed "8" from an open "S" by counting enclosed
  // white regions. Never synthesize a character from this test.
  function doubleLoop(ctx,{x0,y0,x1,y1}){
    const w=x1-x0,h=y1-y0;
    if(w<6||h<10||w*h>24000)return false;
    const pixels=ctx.getImageData(x0,y0,w,h).data;
    const white=new Uint8Array(w*h);
    for(let j=0;j<white.length;j++){
      const p=j*4;
      white[j]=pixels[p]+2*pixels[p+1]+pixels[p+2]>4*214;
    }
    let holes=0;
    for(let j=0;j<white.length;j++){
      if(!white[j])continue;
      const queue=[j];
      white[j]=0;
      let edge=false;
      for(let k=0;k<queue.length;k++){
        const p=queue[k];
        if(p%w===0||p%w===w-1||p<w||p>=white.length-w){edge=true;continue;}
        for(const n of [p-1,p+1,p-w,p+w])if(white[n]){white[n]=0;queue.push(n);}
      }
      if(!edge&&queue.length>=Math.max(3,w*h*.018))holes++;
    }
    return holes===2;
  }
  // A run of letters may be interpreted as a word. Break the word
  // before a suspect glyph, in the local-only canvas, preserving all ink.
  function splitVinWord(canvas,ctx,symbols,previous){
    if(symbols?.length!==17)return -1;
    const {width,height}=canvas;
    for(let i=1;i<symbols.length;i++){
      const {text,bbox}=symbols[i];
      if(text!=='S'||!bbox||bbox.x0<1||bbox.y0<0||bbox.x1>width||bbox.y1>height)continue;
      if(i!==previous&&!doubleLoop(ctx,bbox))continue;
      const gap=Math.round((symbols[16].bbox.x1-symbols[0].bbox.x0)/17*.88);
      if(gap<=0||gap>width/10)continue;
      const frame=ctx.getImageData(0,0,width,height),cut=bbox.x0;
      canvas.width=width+gap;
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,height);
      ctx.putImageData(frame,0,0,0,0,cut,height);
      ctx.putImageData(frame,gap,0,cut,0,width-cut,height);
      return i;
    }
    return -1;
  }
  // Repaint just the VIN at photo resolution, then enlarge locally. A
  // light unsharp mask restores edges softened by the interpolation.
  function resampleVin(canvas,ctx,bitmap,plan,cell,scale,sourceScale){
    const source=document.createElement('canvas');
    const base=Math.min(scale,Math.max(1,sourceScale/(plan.scale||1)));
    source.width=Math.ceil((cell.width+16)*base);
    source.height=Math.ceil((cell.height+16)*base);
    const src=source.getContext('2d');
    try{
      src.fillStyle='#fff';src.fillRect(0,0,source.width,source.height);
      src.scale(base,base);
      if(!paint(src,bitmap,plan,cell,base,8,8))return false;
      ctx.save();
      ctx.imageSmoothingEnabled=true;
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(source,0,0,source.width/base,source.height/base);
      ctx.restore();
    }finally{source.width=source.height=0;}
    const sharpen=.55;
    const {width:w,height:h}=canvas;
    const frame=ctx.getImageData(0,0,w,h);
    const data=frame.data,original=data.slice();
    const r=Math.max(1,Math.round(scale/base));
    for(let y=r;y<h-r;y++)for(let x=r;x<w-r;x++){
      const i=(y*w+x)*4,dx=4*r,dy=w*dx;
      for(let j=i;j<i+3;j++){
        const avg=(original[j-dx]+original[j+dx]+original[j-dy]+original[j+dy])/4;
        data[j]=original[j]+(original[j]-avg)*sharpen;
      }
    }
    ctx.putImageData(frame,0,0);
    return true;
  }
  // A weak character is read in isolation. If confidence is low for the
  // whole word, split at the VIN descriptor and production serial instead.
  // Report the whole joined string and the weakest component's score.
  async function recheckVin(worker,canvas,symbols,live,retry,compact,focus){
    if(symbols?.length!==17)return;
    const weak=symbols.reduce((worst,s,i)=>s.confidence<symbols[worst].confidence?i:worst,0);
    if(symbols.some(s=>!s.bbox||!Number.isFinite(s.confidence))||symbols.filter(s=>s.confidence<78).length>4)return;
    const groups=focus||symbols[weak].confidence>=85||retry>=2;
    if(!groups&&(weak<1||weak>15))return;
    const boundaries=focus||(
      compact&&retry>=2?[0,2,3,6,8,9,17]:groups?[0,9,11,17]:[0,weak,weak+1,17]);
    const w=canvas.width,h=canvas.height;
    if(symbols.some(({bbox})=>!Number.isFinite(bbox.x0)||!Number.isFinite(bbox.x1)||
      bbox.x0<0||bbox.x0>=bbox.x1||bbox.x1>w))return;
    const pixels=canvas.getContext('2d').getImageData(0,0,w,h).data;
    const cuts=[0];
    for(const k of boundaries.slice(1,-1)){
      const mid=Math.round((symbols[k-1].bbox.x1+symbols[k].bbox.x0)/2);
      let best=Infinity,cut=mid;
      for(let x=Math.max(1,mid-5);x<=Math.min(w-1,mid+5);x++){
        let dark=Math.abs(x-mid)*20;
        for(let y=0;y<h;y++)dark+=Math.max(0,200-pixels[(y*w+x)*4]);
        if(dark<best){cut=x;best=dark;}
      }
      if(cut<=cuts.at(-1)||cut>=w)return;
      cuts.push(cut);
    }
    cuts.push(w);
    const piece=document.createElement('canvas'),ctx=piece.getContext('2d');
    let text='',confidence=100;
    try{
      const pad=Math.round(h*.15);
      for(let i=0;i<cuts.length-1;i++){
        if(!live())return;
        const left=cuts[i],width=cuts[i+1]-left;
        piece.width=width+2*pad;piece.height=h;
        ctx.fillStyle='#fff';ctx.fillRect(0,0,piece.width,h);
        ctx.drawImage(canvas,left,0,width,h,pad,0,width,h);
        const single=boundaries[i+1]-boundaries[i]===1;
        if(single)await worker.setParameters({tessedit_pageseg_mode:'10'});
        if(!live())return;
        const {data}=await worker.recognize(piece);
        if(single&&live())await worker.setParameters({tessedit_pageseg_mode:'7'});
        const part=data.text.trim().replace(/\s/g,'');
        if(part.length!==boundaries[i+1]-boundaries[i])confidence=0;
        text+=part;
        confidence=Math.min(confidence,data.confidence);
      }
      return {text,confidence};
    }finally{piece.width=piece.height=0;}
  }
  // Estimate the ink and paper levels inside the cell, excluding the
  // synthetic margin and the dark printed rules around its edges.
  function stretchVinInk(canvas,ctx,scale,dilate){
    const {width:w,height:h}=canvas,pad=Math.ceil(9*scale);
    const frame=ctx.getImageData(0,0,w,h),a=frame.data;
    const gray=new Uint8ClampedArray(w*h).fill(255),bins=new Uint32Array(256);
    for(let y=pad;y<h-pad;y++)for(let x=pad;x<w-pad;x++){
      const i=y*w+x,p=i*4;
      gray[i]=(a[p]+2*a[p+1]+a[p+2])>>2;
      bins[gray[i]]++;
    }
    const count=(w-2*pad)*(h-2*pad);
    let black=0,white=255;
    for(let n=0;black<255&&(n+=bins[black])<count*.015;black++);
    for(let n=0;white>0&&(n+=bins[white])<count*.29;white--);
    const range=white-black;
    if(range<20)return false;
    const low=black+range*(dilate ? .5 : .32),high=white-range*(dilate ? .12 : .26);
    for(let i=0;i<gray.length;i++){
      let ink=gray[i];
      // Expand faint strokes gently into their immediate neighbours. Keep
      // pure white pixels and the margins white, so separate words stay apart.
      if(dilate&&ink<255){
        ink=ink*.3+.7*Math.min(ink,gray[i-w],gray[i+w],gray[i-1],gray[i+1]);
      }
      a[4*i]=a[4*i+1]=a[4*i+2]=(ink-low)*255/(high-low);
    }
    ctx.putImageData(frame,0,0);
    return true;
  }
  function trimVinMargins(canvas,ctx){
    const {width:w,height:h}=canvas,frame=ctx.getImageData(0,0,w,h);
    let left=w,right=0,top=h,bottom=0;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(frame.data[(y*w+x)*4]<128){
      left=Math.min(left,x);right=Math.max(right,x);
      top=Math.min(top,y);bottom=Math.max(bottom,y);
    }
    if(bottom-top<8||right-left<4*(bottom-top))return false;
    const pad=Math.ceil((bottom-top)*.28);
    canvas.width=right-left+2*pad;canvas.height=bottom-top+2*pad;
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.putImageData(frame,pad-left,pad-top);
    return true;
  }
  function drawVinVariant(source,wide,bitmap,plan,cell,height,stretch,contrast,dilate=false,trim=false){
    const scale=Math.min(4,height/Math.max(16,cell.height));
    source.width=Math.ceil((cell.width+16)*scale);source.height=Math.ceil((cell.height+16)*scale);
    const ctx=source.getContext('2d',{willReadFrequently:true});
    ctx.fillStyle='#fff';ctx.fillRect(0,0,source.width,source.height);ctx.scale(scale,scale);
    if(!paint(ctx,bitmap,plan,cell,scale,8,8))return false;
    if(contrast)balance(ctx,source.width,source.height,null,contrast);
    else if(!stretchVinInk(source,ctx,scale,dilate))return false;
    if(!wide)return true;
    wide.width=Math.ceil(source.width*stretch);wide.height=source.height;
    const out=wide.getContext('2d');
    out.imageSmoothingQuality='high';out.drawImage(source,0,0,wide.width,wide.height);
    return !trim||trimVinMargins(wide,out);
  }
  const vinAlphabet='ABCDEFGHJKLMNPRSTUVWXYZ0123456789';
  // An excluded glyph can cause a 16-character line. Use a broader alphabet
  // for its location only, then reread every part with the VIN alphabet.
  async function locateVinGap(worker,canvas,live){
    await worker.setParameters({tessedit_char_whitelist:'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'});
    if(!live())return;
    const {data}=await worker.recognize(canvas);
    if(!live())return;
    await worker.setParameters({tessedit_char_whitelist:vinAlphabet});
    const line=data.text.trim().replace(/\s/g,''),pos=line.search(/[IOQ]/);
    if(!live()||line.length!==17||pos<3||pos>10||/[IOQ]/.test(line.slice(pos+1)))return;
    const check=await recheckVin(worker,canvas,data.symbols,live,0,false,[0,pos,pos+1,17]);
    if(!check||!(check.confidence>=78)||check.text.slice(0,pos)!==line.slice(0,pos)||
        check.text.slice(pos+1)!==line.slice(pos+1))return;
    return check.text;
  }
  // Two weak lines cannot identify a car. Retry only if the serial agrees,
  // then require a full match at two distinct enlargement scales.
  async function readDilatedVin(worker,bitmap,plan,cell,first,second,live){
    const short=first.length===16,suffix=first.slice(short?-6:-4);
    if(!/\d{4}$/.test(suffix)||!second.endsWith(suffix))return;
    if(short&&first.slice(0,3)!==second.slice(0,3))return;
    const source=document.createElement('canvas'),wide=document.createElement('canvas');
    let confirmed='';
    try{
      for(const height of short?[80,92]:[76,90]){
        if(!live()||!drawVinVariant(source,wide,bitmap,plan,cell,height,1.12,0,true,!short))return;
        let vin;
        if(short){
          vin=await locateVinGap(worker,wide,live);
          if(!vin||!vin.startsWith(first.slice(0,3)))return;
        }else{
          const {data}=await worker.recognize(wide);
          if(!live()||!(data.confidence>=78))return;
          vin=data.text.trim().replace(/\s/g,'');
          if([first,second].some(v=>[...v].filter((c,i)=>c===vin[i]).length<11))return;
        }
        if(!zc77Valid('vin',vin)||!vin.endsWith(suffix)||confirmed&&vin!==confirmed)return;
        confirmed=vin;
      }
      return confirmed;
    }finally{source.width=source.height=wide.width=wide.height=0;}
  }
  // Only a new draft can retry. Require two more independent confirmations
  // including at least one complete line. A conflicting value (null) stops
  // the scan, while an inconclusive retry (false) adds no evidence.
  async function confirmVinDraft(worker,bitmap,plan,cell,original,proposal,score,live){
    if(!/\d{4}$/.test(proposal)||[...original].filter((c,i)=>c!==proposal[i]).length>2)return false;
    const faint=original===proposal;
    const serial=!faint&&original.slice(0,11)===proposal.slice(0,11);
    if(serial?score<78:original.slice(11)!==proposal.slice(11))return false;
    const source=document.createElement('canvas'),wide=document.createElement('canvas');
    let confirmed=0,whole=false;
    // Preserve every pixel of the cell. Slightly wider text separates
    // narrow strokes, while serial numbers are checked by group as well.
    const variants=faint?[[56,1],[56,.87]]:serial?[[64,1,1.46],[80,1,1.46]]:
      [[48,1.12,2.2],[64,1.12,2.2],[48,1.25,1.35]];
    try{
      for(const [height,stretch,contrast] of variants){
        if(!live())return false;
        if(!drawVinVariant(source,serial?null:wide,bitmap,plan,cell,height,stretch,contrast))return false;
        const {data}=await worker.recognize(serial?source:wide);
        if(!live())return false;
        const raw=data.text.trim().replace(/\s/g,'');
        if(!zc77Valid('vin',raw))continue;
        if(raw!==proposal&&(!serial||raw!==original||data.confidence!==0))return null;
        if(raw===proposal)whole=true;
        if(serial){
          const check=await recheckVin(worker,source,data.symbols,live,0,false,[0,3,6,8,9,11,17]);
          if(!check||check.text!==proposal||!(check.confidence>=78))return false;
        }else if(!(data.confidence>=78))continue;
        if(++confirmed===2)return whole;
      }
      return false;
    }finally{source.width=source.height=wide.width=wide.height=0;}
  }
  // A repeated full line can still have a poor word score. Repaint from
  // the local cell, crop excess paper and check shorter groups at new
  // scales. The earlier reads only nominate a candidate, never a vote.
  async function retryVinLine(worker,bitmap,plan,cell,candidate,live){
    if(!zc77Valid('vin',candidate)||!/[0-9]{4}$/.test(candidate))return;
    const source=document.createElement('canvas'),line=document.createElement('canvas');
    let confirmed=0;
    try{
      for(const [height,stretch,contrast] of [[44,1.18,1.35],[60,1.08,1.8],[52,1.25,0]]){
        if(!live())return;
        if(!drawVinVariant(source,line,bitmap,plan,cell,height,stretch,contrast,false,true))continue;
        const {data}=await worker.recognize(line);
        if(!live())return;
        const raw=data.text.trim().replace(/\s/g,'');
        if(!zc77Valid('vin',raw))continue;
        if(raw!==candidate)return;
        if(!(data.confidence>=78)){
          const pieces=await recheckVin(worker,line,data.symbols,live,0,false,[0,3,7,11,17]);
          if(!live())return;
          if(!pieces)continue;
          if(pieces.text!==candidate)return;
          if(!(pieces.confidence>=78))continue;
        }
        if(++confirmed===2)return candidate;
      }
    }finally{source.width=source.height=line.width=line.height=0;}
  }
  // Draft only. Run after both local identifiers agree, with the kor
  // worker alone, an empty fuel field and no conflicting evidence.
  async function readPrintedHybrid(worker,bitmap,sheet,live,ids,missingFuel){
    const spec=sheet.boxes[3];
    if(!live()||missingFuel!==true||!ids?.vin||!ids?.plate||!spec||spec.layout==='modern'||spec.dividersY?.length!==5)return;
    const {width,height,rules}=spec,top=spec.dividersY[4];
    if(!rules?.length || !(top>0 && top<height))return;
    const row=rules.filter(([,y,,h])=>y<=top&&y+h>=height).sort((a,b)=>a[0]-b[0]);
    if(row.length!==3||row[1][0]<.43*width||row[1][0]>.57*width||
       row[2][0]<.65*width||row[2][0]>.84*width||spec.x<0||spec.x+width>sheet.width*.6||
       spec.y+height>sheet.height||spec.y<=sheet.boxes[2].y+sheet.boxes[2].height)return;
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
    try{
      await worker.setParameters({tessedit_pageseg_mode:'7',tessedit_char_whitelist:''});
      let first;
      for(const [factor,contrast,inset] of [[3.4,1.8,0],[3.5,1.6,.015],[5,1.4,.03]]){
        const start=Math.ceil(row[1][0]+row[1][2]+width*inset);
        const cell={x:spec.x+start,y:spec.y+top+1,width:width-start,
          height:Math.floor((height-top-2)*.48),map:spec.map};
        if(!live()||cell.height<6||cell.width<18)return;
        canvas.width=Math.ceil((cell.width+16)*factor);
        canvas.height=Math.ceil((cell.height+16)*factor);
        ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.scale(factor,factor);
        if(!paint(ctx,bitmap,sheet,cell,factor,8,8))return;
        balance(ctx,canvas.width,canvas.height,null,contrast);
        const dx=Math.floor((spec.x+row[2][0]-cell.x+8)*factor);
        if(dx<0||dx+Math.ceil(row[2][2]*factor)>canvas.width)return;
        // Flatten the measured divider without erasing dark characters
        // that cross it. All three complete readings must agree.
        const frame=ctx.getImageData(0,0,canvas.width,canvas.height),px=frame.data;
        for(let x=dx;x<dx+Math.ceil(row[2][2]*factor);x++){
          let sum=0,n=0;
          for(let y=Math.ceil(factor*8);y<=Math.floor((8+cell.height)*factor);y++){
            sum+=px[4*(y*canvas.width+x)];n++;
          }
          for(let y=0;y<canvas.height;y++){
            const p=(y*canvas.width+x)*4;
            px[p]=px[p+1]=px[p+2]=255+(px[p]-sum/n)*1.65;
          }
        }
        ctx.putImageData(frame,0,0);
        const {data}=await worker.recognize(canvas);
        const text=data.text.trim().replace(/\s/g,'');
        if(!live()||!(data.confidence>=85)||!data.symbols?.length||
           !data.symbols.every(s=>s.confidence>=90)||
           !/^[|.:_\-]?하이브리드\((?:휘발유|경유|LPG|엘피지)\+전기\)$/.test(text))return;
        const value=text.replace(/^[|.:_\-]/,'');
        if(first&&first!==value)return;
        first=value;
      }
      return first;
    }finally{canvas.width=canvas.height=0;}
  }
  // Intersect a missing value with the approved lower grid. The seat
  // count moved from the left of row five to the right of row three.
  function specRetryCell(spec,key,paired=false){
    const {dividersY:cuts,rules,width,height,layout}=spec;
    const modern=layout==='modern';
    if(cuts?.length!==(modern?7:5)||!rules?.length||
      !cuts.every((y,i)=>y>(cuts[i-1]||0)&&y<height))return;
    const rows=[0,...cuts,height];
    const lines=i=>rules.filter(([,y,,h])=>y<=rows[i]&&y+h>=rows[i+1]).sort((a,b)=>a[0]-b[0]);
    const end=r=>Math.ceil(r[0]+r[2]);
    let left,right=width,i;
    if(key==='specManagementNumber'){
      i=0;
      const first=lines(0);
      if(first.length===1)left=end(first[0]);
      else if(!first.length){
        // Some editions omit this divider. Only infer its position
        // when all three following rows have the same column boundary.
        const paired=[1,2,3].map(lines);
        if(paired.some(row=>row.length!==3))return;
        const starts=paired.map(row=>end(row[0]));
        left=Math.max(...starts);
        if(left-Math.min(...starts)>width*.025)return;
      }else return;
      if(!(left>=width*.15&&left<=width*.43))return;
    }else{
      i=modern?(paired?3:2):4;
      const row=lines(i);
      if(row.length!==3)return;
      left=end(row[modern&&!paired?2:0]);
      if(!modern||paired)right=Math.floor(row[1][0]);
      if(!(left>0&&right<=width&&right-left>=width*.1&&right-left<=width*.4))return;
    }
    const top=rows[i]+(i?2:0),bottom=rows[i+1]-2;
    if(bottom-top<10||right-left<20)return;
    return {x:spec.x+left,y:spec.y+top,width:right-left,height:bottom-top,map:spec.map};
  }
  const specCode=/^(?:(?:[A-Z]\d{2}|\d{3})-\d-\d{5}-\d{4}-\d{4}|0\d[A-HJ-NPR-Z]-2-\d{5}-\d{4}-[1-4][1-4]\d{2})$/;
  const specSeats=/^(?:[1-9]|[1-5]\d|60)명$/;
  // Keep the entire ink run in the measured value column. A caption can
  // extend a few pixels into an undivided first row, separated from the
  // long code by clear paper. Never trim an individual character in a run.
  function prepareSpecLine(src,line,code,wide){
    const w=src.width,h=src.height,ctx=src.getContext('2d',{willReadFrequently:true});
    const frame=ctx.getImageData(0,0,w,h),a=frame.data;
    const bins=new Uint32Array(256),lum=new Uint8ClampedArray(w*h);
    for(let i=0;i<lum.length;i++){
      const p=i*4;
      lum[i]=(a[p]+2*a[p+1]+a[p+2])>>2;bins[lum[i]]++;
    }
    let lo=0,hi=255;
    for(let n=0;lo<255&&(n+=bins[lo])<w*h*.015;lo++);
    for(let n=0;hi>0&&(n+=bins[hi])<w*h*.25;hi--);
    if(hi-lo<20)return false;
    const threshold=lo+(hi-lo)*(code?(wide?.56:.41):(wide?.64:.50));
    const parts=[];
    for(let x=0;x<w;x++){
      let ink=0;
      for(let y=0;y<h;y++)if(lum[y*w+x]<threshold)ink++;
      if(ink<=h*.045)continue;
      if(!parts.length||x-parts.at(-1)[1]>h*(code?.45:.25))parts.push([x,x]);
      parts.at(-1)[1]=x;
    }
    if(!parts.length)return false;
    if(code&&parts.length>=2&&parts[0][0]<w*.02&&parts[0][1]<w*.09&&
       parts[1][0]-parts[0][1]>h*.6&&parts.at(-1)[1]-parts[1][0]>w*.38)parts.shift();
    const x0=parts[0][0],x1=parts.at(-1)[1];
    if(code?(x1-x0<w*.38):(parts.length<2||parts.length>3))return false;
    let top=h,last=-1;
    for(let y=0;y<h;y++){
      let ink=0;
      for(let x=x0;x<=x1;x++)if(lum[y*w+x]<threshold)ink++;
      if(ink<w*(code?.018:.012))continue;
      top=Math.min(top,y);last=y;
    }
    const gh=last-top+1;
    if(gh<8||gh>h*.94)return false;
    const margin=Math.ceil(gh*(wide?.16:.08)),pad=Math.ceil(h*.05),gap=Math.round(gh*.14);
    const bounds=(code?[[x0,x1]]:parts).map(([a,b])=>[Math.max(0,a-pad),Math.min(w-1,b+pad)]);
    const y=Math.max(0,top-pad),height=Math.min(h,last+pad+1)-y;
    for(let i=0;i<lum.length;i++)a[i*4]=a[i*4+1]=a[i*4+2]=(lum[i]-lo)*255/((hi-lo)*.98);
    ctx.putImageData(frame,0,0);
    line.width=margin*2+bounds.reduce((n,[a,b])=>n+b-a+1,0)+gap*(bounds.length-1);
    line.height=margin*2+height;
    const target=line.getContext('2d',{willReadFrequently:true});
    target.fillStyle='#fff';target.fillRect(0,0,line.width,line.height);
    let at=margin;
    for(const [a,b] of bounds){
      target.drawImage(src,a,y,b-a+1,height,at,margin,b-a+1,height);
      at+=b-a+1+gap;
    }
    return parts;
  }
  // On the revised table a broad gap may separate one centred count
  // from 명. Require two distinct ink clusters with clean margins, and
  // confirm the complete printed unit in the Korean model at each scale.
  async function readSeatPair(worker,src,line,parts,live){
    if(parts.length!==2)return;
    const {width:w,height:h}=src,[[left,right],[u,v]]=parts;
    if(left<w*.25||right>w*.74||u<w*.835||v<w*.9||u-right<h*.25||
       right-left<h*.10||right-left>h*.82)return;
    const data=src.getContext('2d').getImageData(0,0,w,h).data;
    let top=h,bottom=-1;
    for(let y=0;y<h;y++)for(let x=left;x<=right;x++)if(data[(w*y+x)*4]<138){
      top=Math.min(top,y);bottom=Math.max(bottom,y);
    }
    const height=bottom-top+1;
    if(top<h*.07||bottom>h*.93||height<h*.3||height>h*.8)return;
    function draw(x,y,width,height,pad){
      line.width=width+2*pad;line.height=height+2*pad;
      const ctx=line.getContext('2d');
      ctx.fillStyle='#fff';ctx.fillRect(0,0,line.width,line.height);
      ctx.drawImage(src,x,y,width,height,pad,pad,width,height);
    }
    const divider=Math.round(w*.82);
    draw(divider,0,w-divider,h,Math.round(h*.1));
    const {data:unit}=await worker.recognize(line);
    if(!live()||unit.text.trim()!=='명'||!(unit.confidence>=85))return;
    draw(left-2,top-2,right-left+5,height+4,Math.ceil(height*.16)+2);
    const count=await window.SnoteLocalLine.read(line);
    if(!live()||!(count?.confidence>=.97&&count.minConfidence>=.95)||
       !/^(?:[1-9]|[1-5]\d|60)$/.test(count.text.trim()))return;
    return count.text.trim()+unit.text.trim();
  }
  // Low-resolution traditional forms can have two narrow numerals and a
  // distant preprinted unit. Only remove measured blank paper, leaving both
  // complete ink groups inside the original value cell. No glyph templates.
  async function readSeparatedSeat(bitmap,sheet,live){
    const spec=sheet.boxes[3],cuts=spec?.dividersY;
    if(cuts?.length!==5||spec.layout==='modern'||spec.map||!window.SnoteLocalLine?.read)return;
    const cell=specRetryCell(spec,'seatingCapacity');
    if(!cell||cell.height>40||cell.width<3*cell.height||cell.width>9*cell.height||
       cell.x<0||cell.y<=sheet.boxes[2].y+sheet.boxes[2].height||
       cell.x+cell.width>sheet.width*.6||cell.y+cell.height>sheet.height)return;
    const step=cell.height+4;
    for(let i=0;i<3;i++){
      const height=cuts[i+1]-cuts[i];
      if(Math.abs(height-step)>step*.12)return;
      const row=spec.rules.filter(([,y,,h])=>y<=cuts[i]&&y+h>=cuts[i+1]).sort((a,b)=>a[0]-b[0]);
      if(row.length!==3||Math.abs(spec.x+row[0][0]+row[0][2]-cell.x)>step*.2||
         Math.abs(spec.x+row[1][0]-cell.x-cell.width)>step*.2)return;
    }
    const src=document.createElement('canvas'),line=document.createElement('canvas');
    const ctx=src.getContext('2d',{willReadFrequently:true});
    let prior;
    try{
      for(const f of [2,3]){
        if(!live())return;
        const w=src.width=cell.width*f,h=src.height=cell.height*f;
        ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.scale(f,f);
        if(!paint(ctx,bitmap,sheet,cell,f,0,0))return;
        const frame=ctx.getImageData(0,0,w,h),a=frame.data;
        const parts=prepareSpecLine(src,line,false,f>=3);
        if(parts?.length!==2)return;
        const [[l,r],[u,v]]=parts;
        if(l<w*.35||r>w*.75||u<w*.82||v<w*.92||u-r<=h||r-l<h*.4||r-l>h*1.1)return;
        const gray=new Uint8ClampedArray(w*h);
        for(let i=0;i<gray.length;i++)gray[i]=(a[4*i]+2*a[4*i+1]+a[4*i+2])>>2;
        const sorted=gray.slice().sort(),lo=sorted[Math.floor(w*h*.01)],hi=sorted[Math.floor(w*h*.8)];
        if(hi-lo<40)return;
        // Demand two unobstructed components with matching baselines.
        const runs=[];
        for(let x=0;x<=r;x++){
          let top=h,bottom=-1,ink=0;
          for(let y=0;y<h;y++)if(gray[y*w+x]<(lo+hi)*.5){
            top=Math.min(top,y);bottom=y;ink++;
          }
          if(ink<h*.08)continue;
          let band=runs.at(-1);
          if(!band||x>band.end+1)runs.push(band={start:x,top:h,bottom:-1});
          band.end=x;band.top=Math.min(band.top,top);band.bottom=Math.max(band.bottom,bottom);
        }
        if(runs.length!==2||runs.some(b=>b.top<h*.06||b.bottom>=h*.94||
          b.bottom-b.top<h*.4||b.bottom-b.top>h*.8||b.end-b.start<h*.07||b.end-b.start>h*.45)||
          Math.abs(runs[0].bottom-runs[1].bottom)>h*.10||Math.abs(runs[0].top-runs[1].top)>h*.10)return;
        const offset=Math.round(f*1.25);
        for(let y=0;y<h;y++)for(let x=0;x<w;x++){
          const i=y*w+x;
          const blur=(gray[Math.max(0,y-offset)*w+x]+gray[Math.min(h-1,y+offset)*w+x]+
                      gray[y*w+Math.max(0,x-offset)]+gray[y*w+Math.min(w-1,x+offset)])/4;
          a[4*i]=a[4*i+1]=a[4*i+2]=(gray[i]+.5*(gray[i]-blur)-lo)*255/(hi-lo);
        }
        ctx.putImageData(frame,0,0);
        const start=l-Math.round(h*.375),mid=r+1+Math.round(h*.5),tail=u-Math.round(h*.5);
        if(mid>tail||start<0)return;
        line.width=mid-start+w-tail+Math.round(h*.25);line.height=h;
        const target=line.getContext('2d');
        target.fillStyle='#fff';target.fillRect(0,0,line.width,h);
        target.drawImage(src,start,0,mid-start,h,0,0,mid-start,h);
        target.drawImage(src,tail,0,w-tail,h,mid-start,0,w-tail,h);
        const joined=await window.SnoteLocalLine.read(line);
        if(!live()||!joined||!/^\d{2} ?명$/.test(joined.text)||!Array.isArray(joined.scores)||joined.scores.length!==joined.text.length)return;
        // CTC may emit a literal space for the measured gap. Score the
        // three printed characters, never omit a digit or a unit glyph.
        const score=joined.scores.filter((_,i)=>joined.text[i]!==' ');
        const count=joined.text.slice(0,2);
        if(!specSeats.test(joined.text.replace(' ',''))||prior&&prior!==count||
           score.length!==3||!score.every(s=>Number.isFinite(s)&&s>=.9&&s<=1)||score[0]+score[1]+score[2]<2.91)return;
        line.width=r+1-start+Math.round(h*.375);line.height=h;
        target.drawImage(src,start,0,line.width,h,0,0,line.width,h);
        const number=await window.SnoteLocalLine.read(line);
        if(!live()||number?.text!==count||!(number.confidence>=.97&&number.minConfidence>=.95))return;
        prior=count;
      }
      return Number(prior);
    }finally{src.width=src.height=line.width=line.height=0;}
  }
  // The numeric overprint may straddle the next rule. A circular offset
  // alone then cannot tell "half a row down" from "half a row up". Require
  // long values in every preceding left column, the same offset in the
  // first right column, and one short value after the last long value.
  function boundarySeat(bitmap,sheet,src,factor,topTrim=false,pairedShift=false,raised=0,level=false){
    const spec=sheet.boxes[3],seat=spec.layout==='modern'?3:4;
    const cuts=[0,...spec.dividersY,spec.height],shifts=[];
    let alignedRight=0,firstRight;
    const centers=[];
    const ctx=src.getContext('2d',{willReadFrequently:true});
    // i=0 verifies the opposite value column on the first paired row.
    // On a tilted modern print the opposite column provides all three
    // offsets independently, including the last row beside the count.
    // A shift near half a row can also be an upward overprint on the
    // old form. Confirm the upper rule against both opposite dimensions
    // and all three long measurements directly above the count.
    for(let i=pairedShift?-2:raised?-1:0;i<=seat;i++){
      const right=i<=0,k=right?1-i:i,y=cuts[k],dy=cuts[k+1]-y,extra=Math.round(dy*(raised?.97:.58));
      const rules=spec.rules.filter(r=>r[1]<=y&&r[1]+r[3]>=cuts[k+1]).sort((a,b)=>a[0]-b[0]);
      if(rules.length!==3||dy<12||dy>100||y<extra||cuts[k+1]+extra>spec.height)return;
      if(level&&(dy>20||spec.layout!=='modern'||!pairedShift))return;
      const start=rules[right?2:0],x=Math.ceil(start[0]+start[2]),end=right?spec.width:Math.floor(rules[1][0]);
      if(x<0||end>spec.width||end-x<spec.width*.10||end-x>spec.width*.4||
         spec.x+x<0||spec.x+end>sheet.width*.6||spec.y+spec.height>sheet.height||
         spec.y<=sheet.boxes[2].y+sheet.boxes[2].height)return;
      const cell={x:spec.x+x,y:spec.y+y-extra,width:end-x,height:dy+2*extra,map:spec.map};
      const w=src.width=cell.width*factor,h=src.height=cell.height*factor,step=dy*factor;
      ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.scale(factor,factor);
      if(!paint(ctx,bitmap,sheet,cell,factor,0,0))return;
      const frame=ctx.getImageData(0,0,w,h),a=frame.data;
      const hist=new Uint32Array(256),gray=new Uint8Array(w*h);
      for(let j=0;j<w*h;j++){
        gray[j]=(a[j*4]+2*a[j*4+1]+a[j*4+2])>>2;
        hist[gray[j]]++;
      }
      let lo=0,hi=255;
      for(let n=0;lo<255&&(n+=hist[lo])<w*h*.018;lo++);
      for(let n=0;hi>0&&(n+=hist[hi])<w*h*.2;hi--);
      if(hi-lo<20)return;
      // Some overprints are also shifted right. Only move the unit split
      // if all three preceding numeric runs reached the ordinary boundary.
      const inset=k===seat&&alignedRight===3,limit=Math.round(w*(right?.74:pairedShift?.78:inset?.9:.82)),bands=[];
      // Only the first measurement abuts the wider approval-code heading.
      // Ignore that left margin when locating its baseline, never the count.
      const startInk=raised&&i===1?Math.ceil(w*.16):0;
      for(let b=0;b<h;b++){
        // Subtract only long horizontal ink at measured row dividers.
        let rule=0;
        if(Math.abs(Math.abs(b-h/2)-step/2)<step*.16){
          hist.fill(0);
          for(let j=b*w;j<(b+1)*w;j++)hist[gray[j]]++;
          const quantile=level?Math.floor(w*.38)+1:w*.5;
          let m=0;for(let n=0;m<255&&(n+=hist[m])<quantile;m++);
          rule=Math.max(0,Math.min(1,(hi-m)/(hi-lo)));
          if(!level&&rule<.08)rule=0;
        }
        let ink=0;
        for(let u=0;u<w;u++){
          const j=b*w+u;
          const v=Math.min(1,(hi-gray[j])/(hi-lo))-rule;
          a[j*4]=a[j*4+1]=a[j*4+2]=255*(1-v);
          if(u>=startInk&&u<limit&&v>.38)ink++;
        }
        if(ink<=step*.035||ink>=limit*.57)continue;
        if(!bands.length||b-bands.at(-1).last>step*.12)bands.push({top:b});
        bands.at(-1).last=b;
      }
      // On small, almost level grids a thin horizontal rule can join
      // otherwise distinct glyphs. Keep columns with real vertical ink,
      // and require the same overprint across both sides of all three rows.
      if(level){
        const edge=Math.floor(w*.82),stop=i===seat?edge:limit;
        let l=stop,r=-1,top=h,last=-1;
        for(let u=0;u<stop;u++){
          let n=0,t=h,b=-1;
          for(let j=Math.ceil(h/2+step*.04);j<=h/2+step*.88;j++){
            if(a[(j*w+u)*4]>=158)continue;
            n++;t=Math.min(t,j);b=j;
          }
          if(n<step*.12)continue;
          if(r>=0&&u-r>step*.32)return;
          l=Math.min(l,u);r=u;top=Math.min(top,t);last=Math.max(last,b);
        }
        const span=r-l+1,gh=last-top+1,shift=(top+last+1-h)/(2*step);
        if(l<w*.25||r>=stop-2||gh<step*.4||gh>step*.64||shift<.36||shift>.64||
           top>=(h+step)/2-step*.08||last<=(h+step)/2+step*.08)return;
        if(k===seat?span<step*.18||span>step*.44:span<step*1.1||span>step*1.6)return;
        const center=(l+r+1)/(2*w);
        if(right){
          shifts[k]=shift;
          centers[k]=center;
        }else{
          if(Math.abs(shift-shifts[k])>.07)return;
          centers[k+3]=center;
        }
        if(i!==seat)continue;
        if(Math.abs(shifts[1]-shifts[2])>.07||Math.abs(shifts[2]-shifts[3])>.16)return;
        for(const side of [centers.slice(1,4),centers.slice(4,7)])
          if(Math.max(...side)-Math.min(...side)>.05)return;
        ctx.putImageData(frame,0,0);
        return {x:l,y:top,width:span,height:gh,step,edge};
      }
      const chosen=bands.filter(b=>b.last-b.top>step*.24&&
        (raised?Math.abs(b.top+b.last+1-h+step)<step*.42:topTrim?Math.abs(b.top+b.last+1-h)<step*.8:b.last>h/2));
      if(chosen.length!==1)return;
      const {top,last}=chosen[0],height=last-top+1,shift=(last+1+top-h)/(2*step);
      if(height<step*.3||height>step*.66)return;
      if(pairedShift){
        if(shift<(right?.35:.53)||shift>(right?.60:.73)||height<step*.4||last>=h-2)return;
      }else if(!raised&&(topTrim?(shift>-.12||shift<-.3):(shift<.35||shift>2/3)))return;
      shifts.push(shift);
      if(pairedShift){
        const offsets=right?shifts:shifts.slice(3);
        if(Math.max(...offsets)-Math.min(...offsets)>.10)return;
        if(!right){
          const delta=shift-shifts[3-k];
          if(delta<.08||delta>.22||Math.abs(delta-(shifts[3]-shifts[2]))>.06)return;
        }
      }else if(raised){
        const positions=right?shifts:shifts.slice(2);
        if(Math.max(...positions)-Math.min(...positions)>.12 ||
           Math.max(...shifts)-Math.min(...shifts)>.18 ||
           !right&&Math.abs(shift+1-raised)>.10)return;
      }else if(Math.max(...shifts)-Math.min(...shifts)>.13)return;
      let l=limit,r=-1;
      for(let u=startInk;u<limit;u++){
        let ink=0;
        for(let b=top;b<=last;b++)if(a[(b*w+u)*4]<158)ink++;
        if(ink>step*.05){l=Math.min(l,u);r=u;}
      }
      const span=r-l+1;
      if(raised && !right){
        // The short count must share the right edge of the three values.
        firstRight??=r/w;
        if(Math.abs(firstRight-r/w)>.07||r>=limit-2)return;
      }
      if(k!==seat){
        if(span<step*.78||span>step*1.65)return;
        if((raised||pairedShift)&&span<step*1.1)return;
        if(i&&r>=limit-2)alignedRight++;
        continue;
      }
      if(l<w*.28||r>(inset?limit-3:w*.79)||span<step*.13||span>step*.46)return;
      if(pairedShift){
        if(r>=limit-step*.10)return;
        if(right)continue;
      }
      if(topTrim){
        const border=(h-step)/2,trim=border+2*factor;
        if(top<border||top>=trim||last<trim+height*.6)return;
        // The same stroke must cross the cut. A nearby speck or horizontal
        // rule on its own cannot invalidate an otherwise intact cell.
        let crossing=0;
        for(let u=l;u<=r;u++)if(a[((trim-1)*w+u)*4]<158&&a[(trim*w+u)*4]<158)crossing++;
        if(crossing<span*.12)return;
      }
      ctx.putImageData(frame,0,0);
      return {x:l-2,y:top-2,width:span+4,height:height+4,step,edge:limit};
    }
  }
  async function readBoundarySeat(worker,bitmap,sheet,live,topTrim=false,offset=0,level=false){
    const src=document.createElement('canvas'),line=document.createElement('canvas');
    const ctx=line.getContext('2d',{willReadFrequently:true});
    let prior='',pairedShift=level,raised=0;
    try{
      for(const factor of level?[3,4]:[2,3]){
        if(!live())return;
        let box=boundarySeat(bitmap,sheet,src,factor,topTrim,pairedShift,raised,level);
        if(!box&&factor===2&&!topTrim&&offset>=.35&&offset<=.485&&sheet.boxes[3].dividersY?.length===5){
          raised=offset;
          box=boundarySeat(bitmap,sheet,src,factor,false,false,raised);
        }
        if(!box&&factor===2&&!topTrim&&sheet.boxes[3].layout==='modern'){
          pairedShift=true;
          box=boundarySeat(bitmap,sheet,src,factor,false,true);
          if(!box)return readBoundarySeat(worker,bitmap,sheet,live,false,0,true);
        }
        if(!box)return topTrim&&factor===2?null:undefined;
        const {x,y,width,height,step}=box;
        function draw(l,t,w,h,pad){
          line.width=w+pad*2;line.height=h+pad*2;ctx.fillStyle='#fff';ctx.fillRect(0,0,line.width,line.height);
          ctx.drawImage(src,l,t,w,h,pad,pad,w,h);
        }
        const edge=box.edge;
        if(level)draw(edge,(src.height-step)/2,src.width-edge,step,Math.ceil(step*.14));
        else draw(edge,(src.height-step)/2+2*factor,src.width-edge,step-4*factor,Math.round(step*.12));
        const {data:unit}=await worker.recognize(line);
        if(!live()||unit.text.trim()!=='명'||!(unit.confidence>=85))return;
        if(level){
          const checked=await window.SnoteLocalLine.read(line);
          if(!live()||!(checked?.minConfidence>=.95&&checked.confidence>=.97)||checked.text.trim()!=='명')return;
        }
        draw(x,y,width,height,Math.round(Math.max(width,height)*.16)+2);
        const count=await window.SnoteLocalLine.read(line);
        if(!live()||!(count?.confidence>=.97&&count.minConfidence>=.95))return;
        if(level&&!/^[1-9]$/.test(count.text.trim()))return;
        if(topTrim||pairedShift||raised){
          const {data:num}=await worker.recognize(line);
          if(!live()||!(num.confidence>=85)||num.text.trim()!==count.text.trim())return;
        }
        const value=count.text.trim()+unit.text.trim();
        if(!specSeats.test(value)||prior&&prior!==value)return;
        prior=value;
      }
      return Number(prior.slice(0,-1));
    }finally{src.width=src.height=line.width=line.height=0;}
  }
  // A legacy count may touch its printed unit or the two-pixel trim.
  // Read the unaltered pair twice, never just the numeral. A downward
  // offset must agree at both scales and across the other measured cells.
  async function fullLegacySeat(bitmap,sheet,cell,live,prior,shift){
    const spec=sheet.boxes[3];
    if(!live()||spec?.dividersY?.length!==5||!prior&&!shift)return;
    const src=document.createElement('canvas'),ctx=src.getContext('2d',{willReadFrequently:true});
    try{
      for(const factor of [2,3]){
        if(!live())return;
        const delta=offsetNumbers(bitmap,sheet,spec,factor);
        if(delta)delta.canvas.width=delta.canvas.height=0;
        if(shift ? !delta||delta.shift<=0||delta.shift>=.35||Math.abs(delta.shift-shift)>.04 : delta)return;
        // With no measured offset restore one pixel within the cell.
        // A displaced count must agree before and after including the rule.
        for(const extra of delta?[0,2+Math.ceil(delta.step*delta.shift/(2*factor))]:[1]){
          const box={...cell,height:cell.height+extra};
          if(box.y+box.height>=spec.y+spec.height||box.y+box.height>sheet.height)return;
          src.width=box.width*factor;src.height=box.height*factor;
          ctx.fillStyle='#fff';ctx.fillRect(0,0,src.width,src.height);ctx.scale(factor,factor);
          if(!paint(ctx,bitmap,sheet,box,factor,0,0))return;
          const result=await window.SnoteLocalLine.read(src);
          if(!live()||!(result?.confidence>=.98&&result.minConfidence>=.95))return;
          const count=result.text.trim().replace(/\s/g,'');
          if(!specSeats.test(count)||prior&&prior!==count)return;
          prior=count;
        }
      }
      return Number(prior.slice(0,-1));
    }finally{src.width=src.height=0;}
  }
  // Some imported special vehicles have a digit-letter-digit prefix.
  // Never derive a character from a check digit or substitute a lookalike.
  const specialCode=/^[1-9][A-HJ-NPR-Z]\d-2-\d{5}-\d{4}-4[1-4]\d{2}$/;
  const collapsedCode=/^[1-9][A-HJ-NPR-Z]\d-2-\d{5}-(\d)\1\1-4[1-4]\d{2}$/;
  // A line recognizer can collapse repeated characters. Stretch the
  // complete measured line horizontally and require two fresh, identical
  // whole reads. A shorter initial read is never used to supply digits.
  async function readSpacedCode(bitmap,sheet,cell,initial,live){
    const src=document.createElement('canvas'),line=document.createElement('canvas');
    const wide=document.createElement('canvas'),ctx=src.getContext('2d',{willReadFrequently:true});
    let prior;
    try{
      for(const factor of [2,3]){
        if(!live())return;
        src.width=cell.width*factor;src.height=cell.height*factor;
        ctx.fillStyle='#fff';ctx.fillRect(0,0,src.width,src.height);ctx.scale(factor,factor);
        if(!paint(ctx,bitmap,sheet,cell,factor,0,0)||!prepareSpecLine(src,line,true,false))return;
        wide.width=Math.round(line.width*1.5);wide.height=line.height;
        wide.getContext('2d').drawImage(line,0,0,wide.width,wide.height);
        const result=await window.SnoteLocalLine.read(wide);
        if(!live()||!(result?.confidence>=.98&&result.minConfidence>=.90))return;
        const value=result.text.trim().replace(/\s/g,'');
        if(!specialCode.test(value)||prior&&prior!==value||
           value!==initial&&value.replace(/-(\d)\1\1\1-/,'-$1$1$1-')!==initial)return;
        prior=value;
      }
      return prior;
    }finally{src.width=src.height=line.width=line.height=wide.width=wide.height=0;}
  }
  // The worker gets only the bounded value pixels. Two fresh renders must
  // agree in full, including every separator or the Korean passenger unit.
  async function retrySpecLine(bitmap,sheet,cell,code,prior,live,retryWorker,crossed,trackedCode){
    if(!window.SnoteLocalLine?.read||!live()||cell.width>1500||cell.height>140)return;
    const src=document.createElement('canvas'),line=document.createElement('canvas');
    const ctx=src.getContext('2d',{willReadFrequently:true});
    let shifted=0,clearCodes=0,crossCheck=false,firstClear=false,narrow=false;
    try{
      for(const factor of code?[2,3,2.5,4]:[2,3]){
        if(!live())return;
        src.width=cell.width*factor;src.height=cell.height*factor;
        ctx.fillStyle='#fff';ctx.fillRect(0,0,src.width,src.height);ctx.scale(factor,factor);
        if(!paint(ctx,bitmap,sheet,cell,factor,0,0))return;
        let shift;
        if(!code&&sheet.boxes[3]?.dividersY?.length===5){
          // Follow the same measured overprint offset as the masked table.
          // The unit remains at its printed position. A shifted digit needs
          // the same independent five-cell support at both resolutions.
          const spec=sheet.boxes[3],delta=offsetNumbers(bitmap,sheet,spec,factor);
          if(delta){
            shift=delta.shift;shifted++;
            const {x,end}=delta.cols[6],cuts=spec.dividersY;
            const y=(cuts[3]+cuts[4])*factor/2+delta.step*delta.shift;
            ctx.resetTransform();
            ctx.drawImage(delta.canvas,x,y-src.height/2,end-x,src.height,0,0,end-x,src.height);
            delta.canvas.width=delta.canvas.height=0;
          }
        }
        let parts=prepareSpecLine(src,line,code,factor>=3);
        // The high threshold can merge the code with the rule on a
        // widening page. A rejected preparation leaves the source intact.
        // Keep the same cell and demand three strong, identical full lines.
        if(!parts&&code&&trackedCode&&factor===3&&firstClear){
          parts=prepareSpecLine(src,line,true,false);
          narrow=true;
        }
        if(!parts&&!prior&&factor===2&&shift>0&&shift<.35){
          const value=await crossed?.();
          return value??fullLegacySeat(bitmap,sheet,cell,live,null,shift);
        }
        if(!parts)return prior?undefined:crossed?.(shift);
        const data=await window.SnoteLocalLine.read(line);
        if(!live()||!data)return;
        let text=data.text.trim().replace(/\s/g,'');
        if(code){
          // Small print can leave one uncertain glyph at a single scale.
          // We need two clear whole codes. A weaker pass can veto but
          // never counts toward that minimum or contributes any digits.
          if(!prior&&factor===2&&sheet.boxes[3]?.dividersY?.length===5&&
             (specialCode.test(text)||collapsedCode.test(text))&&data.confidence>=.93)
            return readSpacedCode(bitmap,sheet,cell,text,live);
          if(!specCode.test(text)||prior&&prior!==text)return;
          if(trackedCode){
            const clear=data.confidence>=.99&&data.minConfidence>=.97;
            if(factor===2)firstClear=clear;
            if(narrow){
              if(!clear)return;
              if(factor===3)continue;
              if(factor!==2.5)return;
              trackedCode.confirmed=true;
              return text;
            }
          }
          if(crossCheck){
            // Require agreement at every subsequent scale, including a
            // fractional render, and two separate English-model reads.
            if(!(data.confidence>=.98&&data.minConfidence>=.95))return;
            if(!Number.isInteger(factor))continue;
            const {data:check}=await retryWorker.recognize(line);
            if(!live()||!(check.confidence>=78)||check.text.trim()!==text)return;
          }else if(!(data.confidence>=.94&&data.minConfidence>=.70)){
            // A single uncertain glyph can veto later readings but it
            // never contributes to acceptance or supplies any characters.
            if(prior||factor!==2||!retryWorker||sheet.boxes[3]?.layout!=='modern'||
               !(data.confidence>=.97)||data.text!==text||data.scores?.length!==text.length||
               data.scores.filter(s=>s<.85).length!==1)return;
            crossCheck=true;
            prior=text;
            continue;
          }
          prior=text;
          if(data.confidence>=.97&&data.minConfidence>=.85&&++clearCodes===2)return text;
          continue;
        }
        if(!(data.confidence>=.97&&data.minConfidence>=.85)||!specSeats.test(text)){
          if(!retryWorker&&!prior&&factor===2&&!shift&&data.confidence>=.90&&
             data.minConfidence>=.8&&specSeats.test(text))
            return fullLegacySeat(bitmap,sheet,cell,live,text);
          if(!retryWorker||text!=='명'&&!specSeats.test(text))return prior||/^\d{1,2}명$/.test(text)?undefined:crossed?.(shift);
          const pair=await readSeatPair(retryWorker,src,line,parts,live);
          if(!pair||specSeats.test(text)&&pair!==text)return;
          text=pair;
        }
        if(!specSeats.test(text)||prior&&prior!==text)return;
        prior=text;
      }
      if(!code&&shifted!==1)return Number(prior.slice(0,-1));
    }catch{return;}
    finally{src.width=src.height=line.width=line.height=0;}
  }
  // On a low-resolution form the rule can run through the centres of
  // the glyphs. Follow actual ink on both sides. Estimate the background
  // separately in overlapping, two-row-height windows and interpolate
  // between them. A stroke darker than the rule survives. No character
  // is inserted, mirrored or supplied by a different field.
  function crossingCode(data,gray,paper,w,h,center,step,lo,hi,legacy){
    const ink=new Float32Array(h);
    let top=-1;
    for(let y=0;y<h;y++){
      const cut=paper[y]-.46*Math.max((hi-lo)*.55,paper[y]-lo);
      for(let j=y*w;j<(y+1)*w;j++)if(gray[j]<cut)ink[y]++;
      ink[y]/=w;
      if(top<0&&ink[y]>=.04)top=y;
    }
    const above=(center-top)/step;
    if(top<0||above<.14||above>.36)return;
    for(let y=center-Math.round(step*.1);y<=center+Math.round(step*.1);y++)
      if(ink[y]<.06||ink[y]>.45)return;
    // Printed numerals span about half the row. Stay clear of the first
    // pair of numeric cells and require a visible dip after the line.
    const middle=above<.24,tail=legacy?.20:middle?1/3:.19;
    let valley=1;
    for(let y=center+Math.ceil(step*tail);y<center+step*(tail+.12);y++)
      valley=Math.min(valley,ink[y]);
    if(!(valley<.09)||legacy&&(middle||valley>.04))return;
    // For a flat, six-row grid with a measured repeated print offset,
    // use a single background estimate across the entire horizontal rule.
    if(legacy){
      for(let i=0;i<gray.length;i++){
        const y=Math.floor(i/w),base=paper[y];
        const dark=(base-gray[i])/Math.max((hi-lo)*.55,base-lo);
        const value=y<center-step*.65||y>center+step*tail?255:255*(1-dark*1.25);
        data[i*4]=data[i*4+1]=data[i*4+2]=value;
      }
      return 'legacy';
    }
    const levels=new Uint8Array(Math.ceil(w/step)+1);
    for(let y=0;y<h;y++){
      if(y<center-step*.65||y>center+step*tail){
        data.fill(255,y*w*4,(y+1)*w*4);
        continue;
      }
      for(let k=0;k<levels.length;k++){
        const values=gray.slice(y*w+Math.max(0,(k-1)*step),y*w+Math.min(w,(k+1)*step)).sort();
        levels[k]=values[Math.floor(values.length*.58)];
      }
      for(let x=0;x<w;x++){
        const k=Math.floor(x/step),t=x/step-k,j=y*w+x;
        const base=levels[k]+(levels[k+1]-levels[k])*t;
        const dark=(base-gray[j])/Math.max((hi-lo)*.55,base-lo);
        data[j*4]=data[j*4+1]=data[j*4+2]=255*(1-dark*1.25);
      }
    }
    return middle?'middle':'lower';
  }
  // The nominal two-pixel gutter can cut through an entire line of
  // printing. Confirm the physical rule and the ink crossing the cut on
  // every render. Use only the already measured, non-personal grid.
  function codeAtRule(bitmap,sheet,cell,src,factor){
    const spec=sheet.boxes[3], [first,next]=spec.dividersY,dy=next-first;
    const box={...cell,height:first+Math.floor(dy/2)};
    const legacy=spec.dividersY.length===5;
    if((!legacy&&spec.layout!=='modern')||cell.y!==spec.y||cell.height!==first-2||
       dy<12||dy>100||first<dy*.8||first>dy*1.6||cell.width>1500||
       box.y+box.height>sheet.height||box.height>=spec.height)return;
    const w=src.width=box.width*factor,h=src.height=box.height*factor,step=dy*factor;
    const ctx=src.getContext('2d',{willReadFrequently:true});
    ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.scale(factor,factor);
    if(!paint(ctx,bitmap,sheet,box,factor,0,0))return;
    const frame=ctx.getImageData(0,0,w,h),data=frame.data;
    const gray=new Uint8Array(w*h),hist=new Uint32Array(256),paper=new Uint8Array(h);
    let rule=0;
    for(let y=0;y<h;y++){
      for(let i=y*w;i<(y+1)*w;i++){
        gray[i]=(data[i*4]+2*data[i*4+1]+data[i*4+2])>>2;
        hist[gray[i]]++;
      }
      paper[y]=gray.slice(w*y,w*(y+1)).sort()[Math.floor(w/2)];
      if(paper[y]<paper[rule])rule=y;
    }
    let lo=0,hi=255;
    for(let n=0;lo<255&&(n+=hist[lo])<w*h*.015;lo++);
    for(let n=0;hi>0&&(n+=hist[hi])<w*h*.25;hi--);
    const range=hi-lo;
    if(range<25||Math.abs(rule-first*factor)>step*.08||hi-paper[rule]<range*.35)return;
    const crossing=crossingCode(data,gray,paper,w,h,first*factor,step,lo,hi,legacy);
    if(legacy){
      if(!crossing||spec.width*factor>2600||spec.height*factor>1200)return;
      const offset=offsetNumbers(bitmap,sheet,spec,factor);
      if(!offset)return;
      offset.canvas.width=offset.canvas.height=0;
      if(offset.shift>-.37||offset.shift<-.47)return;
    }
    if(crossing){
      ctx.putImageData(frame,0,0);
      return crossing;
    }
    if(hi-paper[rule]<range*.55)return;
    // The first pass keeps crossing strokes by subtracting the median
    // horizontal ink. Confirm twice more strictly above the same rule.
    let firstInk=-1;
    for(let y=0;y<h;y++){
      let ink=0;
      for(let i=y*w;i<(y+1)*w;i++){
        const dark=(paper[y]-gray[i])/range;
        if(dark>.45)ink++;
        const value=factor===2?y<=rule+step*.19:y<rule-1;
        data[4*i]=data[4*i+1]=data[4*i+2]=value?255*(1-dark*1.15):255;
      }
      if(ink>w*.04&&firstInk<0)firstInk=y;
      if(y>=rule-step*.35&&y<=rule-step*.08&&(ink<w*.08||ink>w*.45))return;
    }
    if(firstInk<0||rule-firstInk<step*.36||rule-firstInk>step*.7)return;
    ctx.putImageData(frame,0,0);
    return 'trimmed';
  }
  // Legacy printing runs through the separators. Confirm the terminal
  // group independently without ever splicing digits into a code. A short
  // or inconsistent group cannot vote. A complete disagreement vetoes.
  async function legacyCodeEnd(worker,line,code,live){
    if(!specCode.test(code))return;
    const w=line.width,h=line.height,ctx=line.getContext('2d',{willReadFrequently:true});
    const a=ctx.getImageData(0,0,w,h).data,sums=new Float32Array(w);
    for(let i=0;i<w*h;i++)sums[i%w]+=Math.max(0,(245-a[4*i])/245);
    const left=sums.findIndex(x=>x>h*.09),right=sums.findLastIndex(x=>x>h*.09);
    const pitch=(right-left)/20.75;
    if(left<0||pitch<h*.28||pitch>h*.58)return;
    // The first and last digits have no outside side bearing. Locate
    // whole-pixel centres first, then include half a pitch on each side.
    const center=index=>Math.round(left+pitch*(index+.375));
    const x=Math.round(center(17)-pitch*.5),end=Math.min(w,Math.round(center(20)+pitch*.5));
    const suffix=document.createElement('canvas'),pad=Math.round(h*.16);
    try{
      suffix.width=end-x+2*pad;suffix.height=h;
      const target=suffix.getContext('2d');
      target.fillStyle='#fff';target.fillRect(0,0,suffix.width,h);
      target.drawImage(line,x,0,end-x,h,pad,0,end-x,h);
      const expected=code.slice(-4),local=await window.SnoteLocalLine.read(suffix);
      if(!live()||local?.text!==expected||!(local.confidence>=.98&&local.minConfidence>=.95))return;
      await worker.setParameters({tessedit_char_whitelist:'0123456789'});
      if(!live())return;
      const {data}=await worker.recognize(suffix);
      const text=data.text.trim().replace(/\s/g,'');
      if(!live()||/^\d{4}$/.test(text)&&text!==expected)return;
      return text===expected&&data.confidence>=90;
    }finally{
      suffix.width=suffix.height=0;
      if(live())await worker.setParameters({tessedit_char_whitelist:'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-'});
    }
  }
  async function readCodeAtRule(worker,bitmap,sheet,cell,live){
    const src=document.createElement('canvas'),line=document.createElement('canvas');
    let prior,mode,confirmed=0,checkNarrow=false;
    try{
      for(const factor of [2,3,4]){
        if(!live())return;
        const measured=codeAtRule(bitmap,sheet,cell,src,factor);
        if(!measured)return factor===2?null:undefined;
        if(mode&&mode!==measured)return;
        mode=measured;
        if(!prepareSpecLine(src,line,true,factor>=3&&!checkNarrow))return;
        const result=await window.SnoteLocalLine.read(line);
        if(!live()||!(result?.confidence>=.98&&result.minConfidence>=.90)||
           !specCode.test(result.text)||prior&&prior!==result.text)return;
        if(mode!=='trimmed'&&!(result.confidence>=.985&&result.minConfidence>=.92))return;
        if(checkNarrow&&!(result.confidence>=.99&&result.minConfidence>=.97))return;
        if(mode==='legacy'){
          const end=await legacyCodeEnd(worker,line,result.text,live);
          if(end===undefined||!live())return;
          if(end)confirmed++;
        }else if(factor===2||mode!=='trimmed'){
          const {data}=await worker.recognize(line);
          const witness=data.text.trim().replace(/\s/g,'');
          if(!live()||specCode.test(witness)&&witness!==result.text)return;
          // An intact competing English reading always vetoes, even if
          // it has low confidence. A trimmed line also needs a positive
          // English confirmation. Crossings require three clear lines.
          if(mode==='trimmed'){
            if(!(data.confidence>=70)||data.text.trim()!==result.text)return;
            // A borderline English word needs the original stroke width,
            // exact spelling, and stronger per-glyph checks at both scales.
            if(data.confidence<78){
              if(!(result.confidence>=.99&&result.minConfidence>=.94))return;
              checkNarrow=true;
            }
          }
        }
        prior=result.text;
      }
      if(mode!=='legacy'||confirmed>=2)return prior;
    }finally{src.width=src.height=line.width=line.height=0;}
  }
  // Never encode these cells. Use the already loaded local language
  // model for two complete reads and keep the unit on a passenger count.
  // Only a weak, positioned digit in a new draft can trigger this check.
  // A replacement needs the untouched cell read with the Korean engine and
  // the complete two-part line on three fresh renders of that same cell.
  async function recheckSeatLine(bitmap,sheet,cell,candidate,live){
    if(!window.SnoteLocalLine?.read||!specSeats.test(candidate)||cell.width>1500||cell.height>140)return;
    const src=document.createElement('canvas'),line=document.createElement('canvas');
    const ctx=src.getContext('2d',{willReadFrequently:true});
    try{
      for(const zoom of [2,3,4]){
        if(!live())return;
        src.width=cell.width*zoom;src.height=cell.height*zoom;
        ctx.fillStyle='#fff';ctx.fillRect(0,0,src.width,src.height);
        ctx.scale(zoom,zoom);
        if(!paint(ctx,bitmap,sheet,cell,zoom,0,0))return;
        const parts=prepareSpecLine(src,line,false,zoom>=3);
        if(parts?.length!==2)return;
        const data=await window.SnoteLocalLine.read(line);
        if(!live()||!(data?.confidence>=.97&&data.minConfidence>=.95)||
          data.text.trim().replace(/\s/g,'')!==candidate)return;
      }
      return Number(candidate.slice(0,-1));
    }finally{src.width=src.height=line.width=line.height=0;}
  }
  // A narrow printed 명 may be almost entirely inside the usual gutter.
  // This alternate is a complete measured cell, never an upload strip.
  // Require both untouched reads to agree on every digit and the unit.
  async function readTrackedSeat(bitmap,sheet,cell,live){
    const box=cell.interior,rows=box?.map;
    if(!box||rows?.length!==7||box.y!==rows[4].y+1||box.y+box.height!==rows[5].y-1||
       box.x<0||box.y<=sheet.boxes[2].y+sheet.boxes[2].height||
       box.x+box.width>sheet.width*.6||box.y+box.height>sheet.height||
       box.width>400||box.height<12||box.height>28)return;
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
    try{
      let prior;
      for(const factor of [2,4]){
        if(!live())return;
        canvas.width=box.width*factor;canvas.height=box.height*factor;
        ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.scale(factor,factor);
        if(!paint(ctx,bitmap,sheet,box,factor,0,0))return;
        const result=await window.SnoteLocalLine.read(canvas);
        if(!live()||!(result?.confidence>=.98&&result.minConfidence>=.95))return;
        const text=result.text.trim().replace(/\s/g,'');
        if(!specSeats.test(text)||prior&&prior!==text)return;
        prior=text;
      }
      return Number(prior.slice(0,-1));
    }finally{canvas.width=canvas.height=0;}
  }
  // On some older forms every measurement is printed low and far right.
  // The last numeral can then touch the preprinted 명. Use three preceding
  // four-digit runs to measure its baseline and height on this sheet only.
  function overlapSeatInk(src,spec,f){
    const w=src.width,h=src.height,px=src.getContext('2d').getImageData(0,0,w,h).data;
    const gray=new Uint8Array(w*h),hist=new Uint32Array(256);
    for(let i=0;i<w*h;i++)hist[gray[i]=(px[4*i]+2*px[4*i+1]+px[4*i+2])>>2]++;
    let lo=0,hi=255;
    for(let n=0;lo<255&&(n+=hist[lo])<w*h*.018;lo++);
    for(let n=0;hi>0&&(n+=hist[hi])<w*h*.25;hi--);
    if(hi-lo<40)return;
    const ink=hi-(hi-lo)*.47,cuts=spec.dividersY;
    let baseline=0,height=0;
    for(let k=0;k<4;k++){
      const rules=spec.rules.filter(r=>r[1]===cuts[k]).sort((a,b)=>a[0]-b[0]);
      if(rules.length!==3||rules.some(([x,,width],i)=>!(width>0&&width<=spec.width*.025&&
         Math.abs(x/spec.width-[.205,.465,.735][i])<=.015)))return;
      const start=Math.ceil(rules[0][0]+rules[0][2])*f,end=Math.floor(rules[1][0])*f;
      const y=cuts[k]*f,dy=(cuts[k+1]-cuts[k])*f;
      const bottom=y+Math.round(.94*dy);
      let l=w,r=-1,t=h,b=-1;
      for(let x=start;x<end;x++){
        let n=0,a=h,d=-1;
        for(let j=y+Math.round(.11*dy);j<bottom;j++){
          if(gray[j*w+x]>=ink)continue;
          n++;a=Math.min(a,j);d=j;
        }
        if(n<dy*.08)continue;
        l=Math.min(l,x);r=x;t=Math.min(t,a);b=Math.max(b,d);
      }
      const wide=r-l+1,tall=b-t+1,base=(b+1-y)/dy;
      if(r<l||end-r>dy*.09||base<.78||base>.93)return;
      if(k<3){
        if(wide<1.17*dy||wide>1.48*dy||tall<.38*dy||tall>.5*dy)return;
        baseline+=base/3;height+=tall/dy/3;
        continue;
      }
      // A lone unit, a second digit to the left, or a cropped/broken
      // stroke at the divider cannot identify the number.
      if(wide<.35*dy||wide>.51*dy||tall<dy*.55||tall>dy*.72||
         Math.abs(base-baseline)>.055||tall/dy-height<.11)return;
      let left=0,right=0;
      for(let x=l;x<=r;x++)for(let j=b;j>=t;j--){
        if(gray[j*w+x]>=ink)continue;
        if(x-l<.63*wide)left=Math.max(left,j);
        if(x-l>=.8*wide)right=Math.max(right,j);
        break;
      }
      if(!right||b-left>.035*dy||left-right<.055*dy||left-right>.25*dy)return;
      const size=Math.round(dy*height*(f===3?1.01:.94));
      return {x:l-1,y:b+1-size,w:1+Math.round(wide*(f===3?.61:.65)),h:size+1,pad:Math.round(.16*tall)};
    }
  }
  async function readOverlapSeat(bitmap,sheet,live){
    const spec=sheet.boxes[3],cuts=spec?.dividersY,reader=window.SnoteLocalLine;
    if(!live()||!reader?.read||spec?.layout==='modern'||spec?.map||cuts?.length!==5||
       spec.rules?.length!==15||spec.rowStarts?.length!==6||
       !spec.rowStarts.every(x=>Math.abs(x-spec.x)<spec.width*.04)||
       spec.width>800||spec.width<180||spec.height>350||spec.x<0||spec.x+spec.width>sheet.width*.6||
       spec.y<=sheet.boxes[2].y+sheet.boxes[2].height||spec.y+spec.height>sheet.height)return;
    const y=cuts[3],step=cuts[4]-y;
    if(step<14||step>55||y<step*3.95||spec.height<y+step*2.3||
       !cuts.every(Number.isInteger)||cuts.slice(1).some((t,i)=>Math.abs((t-cuts[i])/step-1)>.08))return;
    const src=document.createElement('canvas'),line=document.createElement('canvas');
    const ctx=src.getContext('2d',{willReadFrequently:true}),out=line.getContext('2d');
    let prior;
    try{
      for(const f of [3,4]){
        if(!live())return;
        const w=src.width=f*spec.width,dy=f*step;
        src.height=spec.height*f;ctx.scale(f,f);
        if(!paint(ctx,bitmap,sheet,spec,f,0,0))return;
        const digit=overlapSeatInk(src,spec,f);
        if(!digit)return;
        async function read(x,t,width,height,pad,limit){
          if(!live())return;
          line.width=width+2*pad;line.height=height+2*pad;
          out.fillStyle='#fff';out.fillRect(0,0,line.width,line.height);
          out.drawImage(src,x,t,width,height,pad,pad,width,height);
          const result=await reader.read(line);
          if(live()&&result?.confidence>=limit&&result.minConfidence>=limit)
            return result.text?.replace(/\s/g,'');
        }
        if(f===3){
          const title=(a,b)=>read(Math.round(a*w),y*f+Math.round(.09*dy),
            Math.round(b*w)-Math.round(a*w),Math.round(.9*dy)-Math.round(.09*dy),7,.95);
          if(await title(.047,.21)!=='승차정원'||await title(.53,.73)!=='최대적재량')return;
        }
        const d=await read(digit.x,digit.y,digit.w,digit.h,digit.pad,.99);
        if(!/^[1-9]$/.test(d)||prior&&d!==prior)return;
        prior=d;
      }
      if(live())return Number(prior);
    }finally{src.width=src.height=line.width=line.height=0;}
  }
  // The extra grid is local only. Read the code as a single line and
  // compare the count to its caption, the three earlier dimension rows
  // and the unit on the same measured side of the cell.
  async function readDarkGrid(bitmap,grid,live){
    const {rows,xs}=grid,reader=window.SnoteLocalLine;
    if(!live()||!reader?.read||rows?.length!==7||xs?.length!==5)return;
    const [a,b,c,d]=xs,dy=(rows[5].y-rows[1].y)/4,dx=b-a;
    if(d>bitmap.width*.54||a<=10||dy<14||dy>26||rows[0].y<bitmap.height*.4||
       rows[6].y>bitmap.height-6||dx<dy*3.7||dx>dy*4.7)return;
    const src=document.createElement('canvas'),line=document.createElement('canvas');
    const ctx=src.getContext('2d',{willReadFrequently:true}),out=line.getContext('2d');
    try{
      src.width=d;src.height=Math.ceil(rows[6].y)-Math.floor(rows[0].y)+8;
      const top=Math.floor(rows[0].y)-4;
      ctx.drawImage(bitmap,0,top,d,src.height,0,0,d,src.height);
      const pixels=ctx.getImageData(0,0,d,src.height).data,gray=new Uint8Array(d*src.height);
      for(let i=0;i<gray.length;i++)gray[i]=(pixels[4*i]+2*pixels[4*i+1]+pixels[4*i+2])>>2;
      const at=(row,x)=>row.y+(x-row.mid)*row.drift-top;
      function ink(j,lo,hi,level){
        const runs=[];
        for(let x=lo;x<hi;x++){
          const y0=Math.round(at(rows[j],x))+2,y1=Math.round(at(rows[j+1],x))-2;
          const col=[];
          for(let y=y0;y<=y1;y++)col.push(gray[y*d+x]);
          const paper=col.slice().sort((a,b)=>a-b)[Math.floor(col.length*.88)];
          let n=0,t=1e4,u=-1;
          for(let i=0;i<col.length;i++)if(paper-col[i]>=level){n++;t=Math.min(t,i);u=i;}
          if(n<2)continue;
          let r=runs.at(-1);
          if(!r||x>r.end+2)runs.push(r={x,y:t,bottom:u});
          r.end=x;r.y=Math.min(r.y,t);r.bottom=Math.max(r.bottom,u);
        }
        return runs;
      }
      const code=ink(0,a+Math.round(dx*.25),d-4,16);
      const dims=[1,2,3,4].map(j=>ink(j,a+3,b-1,10));
      const candidate=code[0],last=code.at(-1);
      if(!candidate||candidate.x<a+dx*.32||last.end>d-dx*.25||
         last.end-candidate.x<dy*5.3||last.end-candidate.x>dy*8.9)return;
      // Work only inside a measured cell. Estimate the local light
      // background from highlights in a one-pixel neighbourhood.
      async function read(j,x,w,cut,h,z,mode){
        if(!live()||x<0||x+w>d||w<=0||h<=0||cut<0||cut+h>rows[j+1].y-rows[j].y)return;
        const pad=z*2,W=w*z,H=h*z;
        line.width=W+2*pad;line.height=H+2*pad;
        const im=out.createImageData(W,H),p=im.data,q=new Uint8ClampedArray(W*H);
        // Deterministic bicubic sampling around the measured rule. Browser
        // interpolation quality varies substantially on eight-pixel glyphs.
        const cubic=(a,b,c,d,t)=>b+t*((c-a)+t*(2*a-2*b+c-d+t*(d-c-a+b)));
        const sample=(k,u)=>cubic(gray[k-1],gray[k],gray[k+1],gray[k+2],u);
        for(let i=0;i<W;i++){
          const col=x+(i+.5)/z-.5,ix=Math.floor(col),fx=col-ix;
          const y0=at(rows[j],col+.5)+cut;
          for(let t=0;t<H;t++){
            const y=y0+(t+.5)/z-.5,iy=Math.floor(y),k=iy*d+ix;
            q[t*W+i]=cubic(sample(k-d,fx),sample(k,fx),sample(k+d,fx),sample(k+2*d,fx),y-iy);
            p[4*(t*W+i)+3]=255;
          }
        }
        if(mode){
          const tmp=new Uint8Array(q.length),paper=new Float32Array(q.length);
          for(let y=0;y<H;y++)for(let x=0;x<W;x++){
            let v=0;
            for(let i=Math.max(x-z,0);i<=Math.min(x+z,W-1);i++)v=Math.max(v,q[y*W+i]);
            tmp[y*W+x]=v;
          }
          for(let y=0;y<H;y++)for(let x=0;x<W;x++){
            let v=0;
            for(let i=Math.max(y-z,0);i<=Math.min(y+z,H-1);i++)v=Math.max(v,tmp[i*W+x]);
            paper[y*W+x]=v;
          }
          for(let i=0;i<q.length;i++){
            let n=0;
            for(const k of [-z,0,z])for(const u of [-z,0,z])
              n+=i%W+u<0||i%W+u>=W?paper[i]:(paper[i+k*W+u]??paper[i]);
            p[i*4]=p[i*4+1]=p[i*4+2]=255-(n/9-q[i])*mode;
          }
        }else{
          const sorted=q.slice().sort(),lo=sorted[Math.floor(q.length*.01)],hi=sorted[Math.floor(q.length*.99)];
          if(hi-lo<20)return;
          for(let i=0;i<q.length;i++)p[i*4]=p[i*4+1]=p[i*4+2]=(q[i]-lo)*255/(hi-lo);
        }
        out.fillStyle='#fff';out.fillRect(0,0,line.width,line.height);
        out.putImageData(im,pad,pad);
        const value=await reader.read(line);
        if(live()&&value)return {...value,text:value.text.replace(/\s/g,'')};
      }
      const h=Math.round(dy*.87),pad=Math.round(dy*.4),cut=Math.round(rows[1].y-rows[0].y+1)/2-h/2;
      let codeText;
      for(const z of [4,6]){
        for(const gain of [2.5,2.8]){
          const result=await read(0,candidate.x-pad,last.end-candidate.x+2*pad+2,cut,h,z,gain);
          if(!live()||!(result?.confidence>=.99&&result.minConfidence>=.95)||
             !specCode.test(result.text)||codeText&&result.text!==codeText)return;
          codeText=result.text;
        }
      }
      const confirmed={darkGrid:true,specManagementNumber:codeText};
      const [digit,unit]=dims[3];
      if(dims.some(row=>row.length!==2)||unit.end>=b||b-unit.end>dy*.25||
         digit.x<a+dx*.48||digit.end-digit.x<dy*.12||digit.end-digit.x>dy*.36||
         unit.end-unit.x<dy*.21||unit.end-unit.x>dy*.51||unit.x-digit.end<dy*.43||
         digit.bottom-digit.y<dy*.3||digit.bottom-digit.y>dy*.61||
         unit.bottom-unit.y<dy*.3||unit.bottom-unit.y>dy*.61||
         Math.abs(unit.y-digit.y)>2||Math.abs(unit.bottom-digit.bottom)>2||
         dims.slice(0,3).some(([number,mm])=>Math.abs(mm.end-unit.end)>2||
           Math.abs(number.end-digit.end)>dy*.18||number.end-number.x<dy*.85||
           mm.end-mm.x<dy*.4||mm.x-number.end<dy*.18))return confirmed;
      let count,marked=true;
      for(const z of [4,6]){
        const inset=Math.round(dy),height=Math.round(dy*.81);
        const left=await read(4,inset,a-2-inset,1.5,height,z,0);
        const right=await read(4,b+inset,c-b-3-inset,1.5,height,z,0);
        if(!live())return;
        if(left?.text!=='승차정원'||right?.text!=='최대적재량'||
           ![left,right].every(t=>t.confidence>=.9&&t.minConfidence>=.8))return confirmed;
        const n=await read(4,digit.x-4,digit.end-digit.x+8,2.5,Math.round(dy*.7),z,0);
        if(!live())return;
        if(!(n?.minConfidence>=.99&&n.confidence>=.99)||!/^[1-9]$/.test(n.text)||count&&n.text!==count)return confirmed;
        count=n.text;
        // The trailing unit may touch the grid. Its right edge is checked
        // against the three independent unit marks, not a page percentage.
        const top=unit.y+2+Math.round(rows[4].y)-rows[4].y;
        const mark=await read(4,unit.x-3,unit.end-unit.x+5,top,unit.bottom-unit.y+2,z,0);
        if(!live())return;
        if(mark?.text!=='명'||!(mark.minConfidence>=.85&&mark.confidence>=.85))marked=false;
      }
      if(marked)confirmed.seatingCapacity=Number(count);
      else confirmed.hint=Number(count);
      return confirmed;
    }finally{src.width=src.height=line.width=line.height=0;}
  }
  // A local code suggestion only. Applicable to a measured compact table
  // after an accepted legacy header, never to an upload or identity check.
  async function compactCodeCandidate(bitmap,spec,live){
    const reader=window.SnoteLocalLine,ys=spec?.dividersY,map=spec?.map;
    if(!live()||!reader?.read||ys?.length!==5||map?.length!==7||spec.rules?.length!==15||
       !(spec.width>=210&&spec.width<=310&&spec.height>=84&&spec.height<140)||
       !map.every((r,i)=>Number.isFinite(r.drift)&&Math.abs(r.drift)<.016&&r.drift===map[0].drift&&
         r.mid===map[0].mid&&r.bend===0&&r.y===spec.y+[0,...ys,spec.height][i]))return;
    const {mid,drift}=map[0],anchor=spec.y+ys[0],half=Math.round((ys[4]-ys[0])*.115);
    const rule=spec.rules[0],from=spec.x+Math.round(spec.width*.24),to=spec.x+spec.width-2;
    if(half<6||half>9||from<=spec.x+rule[0]+rule[2]||!(from<mid&&mid<to)||
       !(spec.x>=0&&spec.x+spec.width<=bitmap.width*.55&&spec.y>bitmap.height*.4&&
         spec.y+spec.height<=bitmap.height&&anchor+40<spec.y+ys[3]))return;
    const raw=document.createElement('canvas'),src=document.createElement('canvas'),line=document.createElement('canvas');
    const base=raw.getContext('2d',{willReadFrequently:true}),ctx=src.getContext('2d',{willReadFrequently:true});
    const out=line.getContext('2d');
    let prior;
    try{
      raw.width=spec.width;raw.height=spec.height;
      base.drawImage(bitmap,spec.x,spec.y,raw.width,raw.height,0,0,raw.width,raw.height);
      const frame=base.getImageData(0,0,raw.width,raw.height),pixels=frame.data;
      // Estimate only the two measured divider strokes, from their actual
      // continuation through later rows, leaving the darker glyphs intact.
      for(const r of spec.rules.slice(1,3)){
        const x=r[0]+1,levels=[];
        if(!(Number.isInteger(x)&&x>raw.width*.42&&x<raw.width*.80&&r[1]===ys[0]))return;
        for(let j=ys[0]+2;j<=ys[0]+40;j++)levels.push(pixels[(j*raw.width+x)*4+1]);
        levels.sort((a,b)=>a-b);
        if(levels[33]>238||levels[28]<195||levels[33]-levels[18]>20)return;
        const strength=255-levels[28];
        for(let j=ys[0]+1;j<ys[0]+9;j++)for(let q=0;q<3;q++)pixels[(j*raw.width+x)*4+q]+=strength;
      }
      base.putImageData(frame,0,0);
      for(const f of [4,6]){
        if(!live())return;
        const w=src.width=(to-from)*f,h=src.height=half*f*2;
        ctx.scale(f,f);ctx.translate(mid-from,half);ctx.rotate(-Math.atan(drift));
        ctx.translate(spec.x-mid,spec.y-anchor);ctx.drawImage(raw,0,0);ctx.resetTransform();
        const im=ctx.getImageData(0,0,w,h),d=im.data,g=new Uint8Array(w*h),paper=[];
        for(let j=0;j<g.length;j++)g[j]=(d[j*4]+2*d[j*4+1]+d[j*4+2])>>2;
        for(let y=0;y<h;y++)paper.push(g.slice(y*w,(y+1)*w).sort()[Math.floor(w*.66)]);
        const border=half*f;
        if(Math.min(...paper.slice(border-f,border+f))>235)return;
        let left=w,right=-1;
        for(let x=0;x<w;x++){
          let n=0;
          for(let y=border-3*f;y<border+5*f;y++)if(paper[y]-g[w*y+x]>23)n++;
          if(n>f*.45){left=Math.min(left,x);right=x;}
        }
        const width=right-left+1+2*f;
        if(left<=w*.07||right>=w*.94||width<w*.43||width>w*.77)return;
        // Independent intensities and scales, never splice characters.
        const y=border-2.6*f,height=Math.round(f*8.1),pad=Math.ceil(f*1.2);
        line.width=width*1.10+pad*2;line.height=height+pad*2;
        for(const gain of [3,3.8]){
          if(!live())return;
          for(let j=0;j<g.length;j++)d[j*4]=d[j*4+1]=d[j*4+2]=255-(paper[Math.floor(j/w)]-g[j])*gain;
          ctx.putImageData(im,0,0);
          out.fillStyle='#fff';out.fillRect(0,0,line.width,line.height);
          out.drawImage(src,left-f,y,width,height,pad,pad,width*1.10,height);
          const v=await reader.read(line);
          if(!live()||!(v?.confidence>=.99&&v.minConfidence>=.95)||
             !specCode.test(v.text)||prior&&v.text!==prior)return;
          prior=v.text;
        }
      }
      if(live())return prior;
    }finally{raw.width=raw.height=src.width=src.height=line.width=line.height=0;}
  }
  // Some legacy sheets have a mismatched print pitch. Verify the actual
  // paired columns: both measurements start high, the third sits lower,
  // and BOTH short overprints fall just below their otherwise empty row.
  // A lone number below a rule (or anywhere else) cannot identify a seat.
  function staggeredInk(src,spec,cell,f){
    const w=src.width,h=src.height,seat=spec.dividersY[3],dy=(cell.height+4)*f;
    const pixels=src.getContext('2d').getImageData(0,0,w,h).data;
    const gray=new Uint8Array(w*h),bins=new Uint32Array(256);
    for(let j=0;j<w*h;j++){
      gray[j]=(pixels[j*4]+2*pixels[j*4+1]+pixels[j*4+2])>>2;
      bins[gray[j]]++;
    }
    let lo=0,hi=255;
    for(let n=0;lo<255&&(n+=bins[lo])<w*h*.018;lo++);
    for(let n=0;hi>0&&(n+=bins[hi])<w*h*.25;hi--);
    if(hi-lo<40)return;
    const ink=hi-(hi-lo)*.47;
    const columns=[];
    for(const right of [false,true]){
      const start=right?spec.rules.find(r=>r[1]===seat&&r[0]>spec.width*.65):null;
      const x=right?Math.ceil(start[0]+start[2])*f:(cell.x-spec.x)*f;
      const width=right?w-x:cell.width*f;
      function run(a,b,reference=false){
        let l=w,r=-1,t=h,d=-1;
        for(let i=reference?Math.floor(width*.12):0;i<width*(right?.80:.87);i++){
          let n=0,u=h,v=-1;
          for(let j=seat*f+Math.round(dy*a);j<=seat*f+dy*b;j++){
            if(gray[j*w+x+i]>=ink)continue;
            n++;u=Math.min(u,j);v=j;
          }
          if(n<=.09*dy)continue;
          l=Math.min(l,i);r=i;t=Math.min(t,u);d=Math.max(d,v);
        }
        if(r>=0)return {x:x+l,y:t,w:r-l+1,h:d-t+1,end:r/width};
      }
      if(run(.11,.91))return;
      // Exclude the last grid line and the following caption. Thin
      // ringing along the rule survives JPEG compression at 3x.
      const short=run(1.115,right?1.63:1.67);
      if(!short||short.w<dy*.16||short.w>dy*.35||short.h<dy*.34||short.h>dy*.5||
        short.y+short.h>seat*f+dy*1.65||short.y<seat*f+dy*1.105||short.end<.5||short.end>(right?.76:.84))return;
      for(let row=0;row<(right?2:3);row++){
        // Work back from each measured rule. Pixel rounding can change
        // adjacent row heights when a browser downscales the sheet.
        const a=(spec.dividersY[row]-seat)*f/dy;
        const other=run(a+(row===2?.18:.105),a+(row===2?.88:.56),true);
        if(!other||Math.abs(other.end-short.end)>.045||other.h<dy*.15||other.h>dy*.52||
          other.w<dy*(row<2?.89:.7)||other.w>dy*1.45)return;
      }
      columns.push(short);
    }
    const [left,right]=columns;
    if(Math.abs(left.y-right.y)>dy*.09||Math.abs(left.h-right.h)>dy*.08)return;
    // A payload of zero must have a closed centre, with strokes on
    // both sides through the middle. A solid speck or a broken rule
    // cannot supply it, even if OCR happens to return a zero.
    const {x,y,w:width,h:height}=right;
    const dark=(i,j)=>gray[(y+j)*w+x+i]<ink;
    const mx=Math.floor(width/2);
    let rings=0,top=false,bottom=false;
    for(let j=0;j<height;j++){
      if(j<height*.3||j>=height*.7){
        if(dark(mx,j)){
          if(j<height*.3)top=true;
          else bottom=true;
        }
        continue;
      }
      let a=0,b=width-1;
      while(a<mx&&!dark(a,j))a++;
      while(b>mx&&!dark(b,j))b--;
      if(a<width*.28&&b>width*.68&&!dark(mx,j))rings++;
    }
    return {left,right,ring:top&&bottom&&rings>=height*.32,paper:hi};
  }
  // At the right edge of a low-resolution copy the g in kg can
  // disappear. Compare that unit with the gross-weight unit on the
  // same document. A near-blank patch or a common rule is not a match.
  function matchingUnits(ctx,spec,f){
    const cuts=spec.dividersY,h=cuts[4]-cuts[3];
    const width=Math.floor(spec.width*.048*f),height=Math.floor(h*f*.68);
    const x=spec.width*f-width;
    const unit=idx=>ctx.getImageData(x,(cuts[idx]+h*.16)*f,width,height).data;
    const a=unit(1),b=unit(3);
    for(let dy=-2*f;dy<=2*f;dy+=2)for(let dx=-f;dx<=f;dx++){
      let aa=0,bb=0,ab=0;
      for(let j=0;j<height;j++)for(let i=0;i<width;i++){
        if(j+dy<0||j+dy>=height||i+dx<0||i+dx>=width)continue;
        const u=Math.max(0,215-a[(j*width+i)*4]);
        const v=Math.max(0,215-b[((j+dy)*width+i+dx)*4]);
        aa+=u*u;bb+=v*v;ab+=u*v;
      }
      if(Math.min(aa,bb)>width*height*240&&ab>.86*Math.sqrt(aa*bb))return true;
    }
    return false;
  }
  // A non-powered trailer may actually print 0명. Keep this observation
  // separate from passenger counts and from empty cells or the payload 0.
  async function trailerSeatMark(bitmap,sheet,live){
    const spec=sheet?.boxes[3],reader=window.SnoteLocalLine;
    if(!spec||spec.layout==='modern'||!reader?.read||!live())return false;
    const cell=specRetryCell(spec,'seatingCapacity');
    if(!cell||cell.width>400||cell.height>100)return false;
    const src=document.createElement('canvas'),line=document.createElement('canvas');
    const g=src.getContext('2d',{willReadFrequently:true}),o=line.getContext('2d');
    async function check(text,avg,min){
      if(!live())return false;
      const d=await reader.read(line);
      return live()&&d?.text?.replace(/\s/g,'')===text&&d.confidence>=avg&&d.minConfidence>=min;
    }
    function clear(w,h){
      line.width=w;line.height=h;
      o.fillStyle='#fff';o.fillRect(0,0,w,h);
    }
    try{
      for(const raised of [false,true]){
        const dy=raised?Math.round(.54*cell.height):0;
        const region={...cell,y:cell.y-dy,height:cell.height+dy};
        if(region.y<spec.y)return false;
        let matched=true;
        for(const f of raised?[3,4]:[2,4]){
          if(!live())return false;
          const w=src.width=f*cell.width,h=src.height=f*region.height;
          g.scale(f,f);
          if(!paint(g,bitmap,sheet,region,f,0,0))return false;
          if(!raised){
            clear(w+16,h+16);o.drawImage(src,8,8);
            if(!await check('0명',.97,.95)){matched=false;break;}
            continue;
          }
          // A single digit straddles the rule above 명. Remove only the
          // stroke spanning the row, preserving ink crossing it vertically.
          const frame=g.getImageData(0,0,w,h),a=frame.data;
          const dark=(x,y)=>a[(y*w+x)*4]<155;
          const rules=[];
          for(let y=0;y<h;y++){
            let n=0;
            for(let x=0;x<w;x++)if(dark(x,y))n++;
            if(n>w*.8)rules.push(y);
          }
          const top=rules[0],bottom=rules.at(-1);
          if(!rules.length||bottom-top+1!==rules.length||top<h*.12||bottom>h*.45||rules.length>h*.1)return false;
          for(const y of rules)for(let x=0;x<w;x++)if(!dark(x,top-1)||!dark(x,bottom+1)){
            const i=(y*w+x)*4;a[i]=a[i+1]=a[i+2]=255;
          }
          g.putImageData(frame,0,0);
          let l=w,r=0,t=h,b=0;
          for(let y=0;y<h;y++)for(let x=0;x<w*.83;x++)if(a[4*(y*w+x)]<110){
            l=Math.min(x,l);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y);
          }
          const dw=r-l+1,dh=b-t+1;
          if(l<w*.45||t<2||t>top-2||b<bottom+2||dh<h*.2||dh>h*.52||dw<dh*.4||dw>dh*.9)return false;
          clear(dw+8,dh+8);o.drawImage(src,l,t,dw,dh,4,4,dw,dh);
          if(!await check('0',.93,.93))return false;
          // Confirm the unit too, with both readings at the same baseline.
          const x=Math.floor(.84*w),ch=h-dy*f;
          clear(w+16,ch+16);
          o.drawImage(src,l,t,dw,dh,8+l,8+Math.floor((ch-dh)/2),dw,dh);
          o.drawImage(src,x,dy*f,w-x,ch,x+8,8,w-x,ch);
          if(!await check('0명',f===4 ? .85 : .72,f===4 ? .75 : .50))return false;
        }
        if(matched)return live();
      }
      return false;
    }finally{src.width=src.height=line.width=line.height=0;}
  }
  // This is a final, local-only retry for an empty count, never a review
  // or an attachment check. Read both titles, both units and the following
  // fuel caption before accepting a separated single digit at two scales.
  async function readStaggeredSeat(bitmap,sheet,cell,live,pair,soft=false){
    const spec=sheet.boxes[3],cuts=spec?.dividersY,reader=window.SnoteLocalLine;
    if(!live()||!reader?.read||spec?.layout==='modern'||cuts?.length!==5||spec.rules?.length!==15||
       (!spec.map&&!(spec.rowStarts?.length===6&&spec.rowStarts.every(x=>Math.abs(x-spec.x)<spec.width*.04)))||
       spec.width>800||spec.width<180||spec.height>350||
       spec.x<0||spec.x+spec.width>sheet.width*.6||spec.y<=sheet.boxes[2].y+sheet.boxes[2].height||
       spec.y+spec.height>sheet.height)return;
    const y=cuts[3],step=cuts[4]-y;
    if(step<14||step>55||y<step*3.95||spec.height<y+step*2.3||
       cuts.slice(1).some((t,i)=>Math.abs((t-cuts[i])/step-1)>.08))return;
    for(const cut of cuts.slice(0,4)){
      const rules=spec.rules.filter(r=>r[1]===cut).sort((a,b)=>a[0]-b[0]);
      if(rules.length!==3||rules.some(([x,,w],i)=>!(w>0&&w<=spec.width*.025)||
         !(Math.abs(x/spec.width-[.205,.465,.735][i])<=.015)))return;
    }
    const src=document.createElement('canvas'),line=document.createElement('canvas');
    const ctx=src.getContext('2d',{willReadFrequently:true}),out=line.getContext('2d');
    let prior,zero=true,unitMatched=false;
    try{
      for(const f of [3,4]){
        if(!live())return;
        const w=src.width=f*spec.width;
        src.height=spec.height*f;ctx.scale(f,f);
        if(!paint(ctx,bitmap,sheet,spec,f,0,0))return;
        const glyphs=staggeredInk(src,spec,cell,f);
        if(!glyphs)return;
        const {left:digit,right:payload}=glyphs;
        if(soft&&(!spec.map||!glyphs.ring||glyphs.paper>200||glyphs.paper<100))return;
        const dy=step*f;
        // Flat scans can retain the gray paper background. Improve
        // local contrast inside this measured table, without altering the file.
        if(!spec.map||soft){
          const frame=ctx.getImageData(0,0,w,src.height);
          const a=frame.data;
          for(let i=0;i<a.length;i+=4){
            const lum=soft?a[i]:Math.min(a[i],a[i+1],a[i+2]);
            a[i]=a[i+1]=a[i+2]=(lum-glyphs.paper+8)*(soft?1.6:1.8)+252;
          }
          ctx.putImageData(frame,0,0);
        }
        async function read(x,t,width,height,pad,pattern,score=.97,min=.95){
          if(!live())return;
          line.width=width+pad*2;line.height=height+pad*2;
          out.fillStyle='#fff';out.fillRect(0,0,line.width,line.height);
          out.drawImage(src,x,t,width,height,pad,pad,width,height);
          const d=await reader.read(line),s=d?.text?.replace(/\s/g,'');
          if(live()&&d?.confidence>=score&&d.minConfidence>=min&&pattern.test(s))return s;
        }
        if(soft){
          // When the image has lost contrast, compare the full captions
          // and the paired digit on BOTH passes. Do not accept fragments.
          if(!await read(.047*w,y*f+.07*dy,.163*w,.87*dy,7,/^승차정원$/,.70,.28)||
             !await read(.53*w,y*f+.08*dy,.20*w,.86*dy,7,/^최대적재량$/,.78,.25)||
             !await read(.53*w,y*f+1.68*dy,.205*w,.63*dy,7,/^연료의종류$/,.84,.5)||
             !matchingUnits(ctx,spec,f))return;
          unitMatched=true;
        }else if(f===3){
          const retry=()=>spec.map&&pair&&glyphs.ring&&live()?
            readStaggeredSeat(bitmap,sheet,cell,live,pair,true):undefined;
          if(!(await read(.047*w,y*f+.07*dy,.163*w,.87*dy,7,/^승차정원$/,.94,.80)||
               await read(.042*w,y*f+.025*dy,.168*w,.94*dy,3,/^승차정원$/,.91,.68)||
               await read(.074*w,y*f+.05*dy,.13*w,.86*dy,6,/^차정원$/,.92,.75))||
             !await read(.53*w,y*f+.08*dy,.20*w,.86*dy,7,/^최대적재량$/,.92,.80))return retry();
          unitMatched=!!(await read(.91*w,y*f+.08*dy,.09*w,.86*dy,7,/^kg$/i,.88,.84)||
            await read(.947*w,y*f+.145*dy,.053*w,.75*dy,3,/^kg$/i,.85,.74));
          if(!await read(.53*w,y*f+1.68*dy,.205*w,.63*dy,7,/^연료(?:의)?종류$/,.84,.58)&&
             !(glyphs.ring&&await read(.53*w,y*f+1.665*dy,.205*w,.65*dy,5,/^연료의종류$/,.88,.5)))return retry();
        }
        if(!unitMatched&&(spec.map||!glyphs.ring||!matchingUnits(ctx,spec,f)))return;
        const threshold=soft ? .65 : spec.map ? .94 : .74;
        if(!await read(.42*w,y*f+.055*dy,.05*w,.895*dy,7,/^명$/,threshold,threshold))return;
        const count=await read(digit.x-4,digit.y-4,digit.w+8,digit.h+8,Math.ceil(digit.h*(soft ? .12 : .18)),/^[1-9]$/,.99,.99);
        if(!count||prior&&prior!==count)return;
        prior=count;
        if(pair&&zero){
          const q=payload;
          const min=soft||!unitMatched ? .90 : .75;
          zero=glyphs.ring&&!!await read(q.x-4,q.y-4,q.w+8,q.h+8,Math.ceil(q.h*.25),/^0$/,min,min);
        }
      }
      if((soft||!unitMatched)&&!zero)return;
      if(pair&&live()){
        pair.offset=true;
        if(zero)pair.maxPayloadKg=0;
      }
      return Number(prior);
    }finally{src.width=src.height=line.width=line.height=0;}
  }
  // On a second legacy layout *all* values are one line low. In
  // particular, the nominal seat row contains a battery capacity and
  // a power/speed ratio. A single digit at the next rule has no meaning
  // unless the surrounding measurements and captions prove this offset.
  async function readOffsetGrid(bitmap,sheet,live){
    const spec=sheet.boxes[3],reader=window.SnoteLocalLine;
    if(!sheet.nativeGrid||!reader?.read||!spec?.map||spec.dividersY?.length!==5)return;
    const [a,b,c,d,e]=spec.dividersY,unit=(e-a)/4;
    const source=document.createElement('canvas'),line=document.createElement('canvas');
    const ctx=source.getContext('2d'),out=line.getContext('2d',{willReadFrequently:true});
    let previous,exact=false;
    try{
      for(const scale of [4,6]){
        if(!live())return;
        source.width=spec.width*scale;source.height=spec.height*scale;
        ctx.scale(scale,scale);
        if(!paint(ctx,bitmap,sheet,spec,scale,0,0))return;
        // Coordinates are fractions of the measured grid, never the page.
        async function read(x,y,width,height,pattern,min=.94){
          if(!live())return;
          const at=Math.round(x*source.width),top=Math.round(y*scale);
          const w=Math.round(width*source.width),h=Math.round(height*unit*scale);
          if(at<0||top<0||at+w>source.width||top+h>source.height)return;
          line.width=w+10;line.height=h+10;
          out.fillStyle='#fff';out.fillRect(0,0,line.width,line.height);
          out.drawImage(source,at,top,w,h,5,5,w,h);
          const result=await reader.read(line),text=result?.text?.replace(/\s/g,'');
          if(live()&&result?.minConfidence>=min&&pattern.test(text))return text;
        }
        const count=await read(.381,e,.064,.59,/^[1-9]$/,.99);
        if(!count||!await read(.536,d+1,.187,.85,/^최대적재량$/,.74))return;
        const title=await read(.056,d+1,.151,.85,/^승차[가-힣]원$/,.45);
        if(!title)return;
        exact ||= title==='승차정원';
        const values=[
          count,await read(.377,d+1,.06,.655,/^[1-9]\d{2}$/),
          await read(.766,d,.171,.655,/^[1-9]\d{1,2}\/[1-9]\d{3,4}$/),
          await read(.865,e+unit*.85,.071,.72,/^전기$/,.85),
          await read(.369,e+unit*1.245,.071,.655,/^[1-9]\d{2}$/),
          await read(.341,c+1,.099,.59,/^[1-9]\d{3}$/),
          await read(.837,b+1,.099,.59,/^[1-9]\d{3}$/)
        ];
        if(!live()||values.some(v=>!v)||previous&&values.some((v,i)=>v!==previous[i]))return;
        previous=values;
      }
      if(exact&&live())return Number(previous[0]);
    }finally{source.width=source.height=line.width=line.height=0;}
  }
  async function readLocalCell(worker,bitmap,sheet,key,live,reviewSeat,trackedCode,staggered=false){
    const cell=sheet.boxes[3]?specRetryCell(sheet.boxes[3],key):sheet.boxes[2].localSpecs[key];
    const code=key==='specManagementNumber';
    const review=!code&&reviewSeat!=null;
    if(review&&(!Number.isInteger(reviewSeat)||reviewSeat<1||reviewSeat>60||
       sheet.boxes[3]?.dividersY?.length!==5))return;
    if(!cell||cell.x<0||cell.y<=sheet.boxes[2].y+sheet.boxes[2].height||
       cell.x+cell.width>sheet.width*.6||cell.y+cell.height>sheet.height)return;
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
    let first;
    try{
      await worker.setParameters({tessedit_pageseg_mode:'7',
        tessedit_char_whitelist:code?'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-':''});
      for(const factor of code?[2,2.1]:[3,3.5]){
        if(!live())return;
        canvas.width=Math.ceil((cell.width+16)*factor);
        canvas.height=Math.ceil((cell.height+16)*factor);
        ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.scale(factor,factor);
        if(!paint(ctx,bitmap,sheet,cell,factor,8,8))return;
        balance(ctx,canvas.width,canvas.height,null,1.6);
        if(!review&&!code&&factor===3&&sheet.boxes[3]?.dividersY?.length===5&&window.SnoteLocalLine?.read){
          // A two-pixel trim may cut a digit even though the whole numeral
          // fits inside the measured row. Check before reading the clipped image.
          const edge=ctx.getImageData(8*factor,8*factor,Math.floor(cell.width*factor*.82),1).data;
          if(edge.some((v,i)=>!(i%4)&&v<165)){
            const complete=await readBoundarySeat(worker,bitmap,sheet,live,true);
            if(complete&&staggered)staggered.method='edge';
            if(complete!==null||!live())return complete;
          }
        }
        const {data}=await worker.recognize(canvas);
        const text=data.text.trim().replace(/\s/g,'');
        if(!live()||first&&first!==text)return;
        const valid=(code?specCode:specSeats).test(text);
        if(review){
          if(!valid||!(data.confidence>=85)||text===reviewSeat+'명')return;
          return recheckSeatLine(bitmap,sheet,cell,text,live);
        }
        if(!valid||!(data.confidence>=78)){
          if(code&&!first&&!valid&&sheet.boxes[3]&&window.SnoteLocalLine?.read){
            const complete=await readCodeAtRule(worker,bitmap,sheet,cell,live);
            if(complete!==null||!live())return complete;
          }
          // Some modern forms put seats to the left of payload on the
          // next row. The margin beside total weight cannot supply 명.
          const alt=!code&&sheet.boxes[3]?.layout==='modern'&&!valid;
          const target=alt?specRetryCell(sheet.boxes[3],key,true):cell;
          if(!target||target.x<0||target.y<=sheet.boxes[2].y+sheet.boxes[2].height||
             target.x+target.width>sheet.width*.6||target.y+target.height>sheet.height)return;
          if(!code&&!first&&!valid&&!sheet.boxes[3]&&sheet.boxes[2].trackedAddress&&
             trackedCode?.confirmed&&target.interior&&window.SnoteLocalLine?.read&&
             !(data.confidence>=95&&/^\d{1,2}$/.test(text))){
            const seat=await readTrackedSeat(bitmap,sheet,target,live);
            if(seat||!live())return seat;
          }
          // A tilted value cell can lose a narrow printed unit during
          // contrast normalization. Require two reads of the untouched
          // bounded cell, including the unit, with no existing candidate.
          if(!code&&!first&&!valid&&!sheet.boxes[3]&&target.receding&&window.SnoteLocalLine?.read){
            let previous;
            for(const zoom of [2,3]){
              if(!live())return;
              canvas.width=(target.width+8)*zoom;canvas.height=(target.height+8)*zoom;
              ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
              ctx.scale(zoom,zoom);
              if(!paint(ctx,bitmap,sheet,target,zoom,4,4))return;
              const d=await window.SnoteLocalLine.read(canvas);
              if(!live()||!(d?.confidence>=.98&&d.minConfidence>=.95))return;
              const value=d.text.trim().replace(/\s/g,'');
              if(!specSeats.test(value)||previous&&value!==previous)return;
              previous=value;
            }
            return Number(previous.slice(0,-1));
          }
          let triedOffset=false;
          if(staggered&&!code&&!first&&!valid&&sheet.boxes[3]&&live()&&!(data.confidence>=70&&/\d/.test(text))){
            // Verified local feedback may move a bounded retry earlier.
            // Never interrupt an existing reading or use history as a value.
            if(staggered.prefer==='offset'){
              triedOffset=true;
              const count=await readStaggeredSeat(bitmap,sheet,cell,live,staggered);
              if(count&&live())staggered.method='offset';
              if(count||!live())return count;
            }else if(staggered.prefer==='edge'&&window.SnoteLocalLine?.read){
              const count=await readBoundarySeat(worker,bitmap,sheet,live);
              if(count&&live()){staggered.method='edge';staggered.accelerated=true;}
              if(count||!live())return count;
            }
            const seat=await readOverlapSeat(bitmap,sheet,live);
            if(seat&&live()){staggered.overlap=true;staggered.method='overlap';}
            if(seat||!live())return seat;
          }
          const crossed=!code&&!valid&&sheet.boxes[3]&&!first?
            async shift=>{
              const value=await readBoundarySeat(worker,bitmap,sheet,live,false,shift);
              if(value&&staggered)staggered.method='edge';
              if(value==null&&staggered&&!shift&&!triedOffset&&live()&&!(data.confidence>=70&&/\d/.test(text))){
                const count=await readStaggeredSeat(bitmap,sheet,cell,live,staggered);
                if(count)staggered.method='offset';
                return count;
              }
              return value;
            }:undefined;
          return retrySpecLine(bitmap,sheet,target,code,valid?text:first,live,code||alt?worker:null,crossed,trackedCode);
        }
        first=text;
      }
      return code?first:Number(first.slice(0,-1));
    }finally{canvas.width=canvas.height=0;}
  }
  // A plate can occupy a small part of the number cell. Measure ink and
  // paper inside that cell only, keeping the whole identifier on one line.
  function preparePlateLine(source,line,bitmap,plan,cell,height,low,high,stretch){
    const scale=Math.min(5,height/cell.height);
    source.width=Math.ceil((cell.width+16)*scale);source.height=Math.ceil((cell.height+16)*scale);
    const ctx=source.getContext('2d',{willReadFrequently:true});
    ctx.fillStyle='#fff';ctx.fillRect(0,0,source.width,source.height);ctx.scale(scale,scale);
    if(!paint(ctx,bitmap,plan,cell,scale,8,8))return;
    const {width:w,height:h}=source,pad=Math.ceil(8*scale);
    const frame=ctx.getImageData(0,0,w,h),a=frame.data;
    const gray=new Uint8ClampedArray(w*h).fill(255),bins=new Uint32Array(256);
    for(let y=pad;y<h-pad;y++)for(let x=pad;x<w-pad;x++){
      const i=y*w+x,p=i*4;
      gray[i]=(a[p]+2*a[p+1]+a[p+2])>>2;
      bins[gray[i]]++;
    }
    const count=(w-2*pad)*(h-2*pad);
    let black=0,white=255;
    for(let n=0;black<255&&(n+=bins[black])<count*.015;black++);
    for(let n=0;white>0&&(n+=bins[white])<count*.29;white--);
    const range=white-black;
    if(range<20)return;
    const from=black+range*low,to=white-range*high;
    const columns=new Uint32Array(w);
    let left=w,right=0,top=h,bottom=0;
    for(let i=0;i<gray.length;i++){
      const level=(gray[i]-from)*255/(to-from);
      a[4*i]=a[4*i+1]=a[4*i+2]=level;
      if(level<64){
        const x=i%w,y=Math.floor(i/w);
        columns[x]++;
        left=Math.min(left,x);right=Math.max(right,x);
        top=Math.min(top,y);bottom=Math.max(bottom,y);
      }
    }
    // A distant ink speck may be interpreted as an extra character.
    // Discard only an isolated trace far smaller than the main line.
    const groups=[];
    for(let x=0;x<w;x++)if(columns[x]>height*.06){
      if(!groups.length||x-groups.at(-1).end>height*.7)groups.push({start:x,end:x,count:0});
      const group=groups.at(-1);
      group.end=x;group.count+=columns[x];
    }
    if(!groups.length)return;
    if(groups.length>1){
      groups.sort((a,b)=>b.count-a.count);
      if(groups.length!==2||groups[1].count>=groups[0].count*.045)return;
      left=Math.max(0,groups[0].start-Math.ceil(height*.07));
      right=Math.min(w-1,groups[0].end+Math.ceil(height*.07));
    }
    const width=right-left+1,rows=bottom-top+1;
    if(rows<8||width<rows*2)return;
    ctx.putImageData(frame,0,0);
    const margin=Math.ceil(height*.3),wide=Math.ceil(width*stretch);
    line.width=wide+2*margin;line.height=rows+2*margin;
    const out=line.getContext('2d');
    out.fillStyle='#fff';out.fillRect(0,0,line.width,line.height);
    out.imageSmoothingQuality='high';
    out.drawImage(source,left,top,width,rows,margin,margin,wide,rows);
    return {margin,wide};
  }
  // The middle Hangul syllable may split into two digits. Insert white
  // gutters at the least-ink columns, preserving every pixel for a new OCR.
  function spacePlateLine(line,spaced,{margin,wide},prefix,height){
    const w=line.width,h=line.height;
    const raw=line.getContext('2d').getImageData(0,0,w,h).data;
    // The four trailing digits follow a syllable about 1.6 digits wide.
    const digit=wide/(prefix+5.6);
    const cut=k=>{
      const middle=margin+digit*k;
      let best=Infinity,pos=-1;
      for(let x=Math.round(middle-.4*digit);x<=middle+.4*digit;x++){
        let dark=Math.abs(x-middle)*15;
        for(let y=0;y<h;y++)dark+=Math.max(0,210-raw[(y*w+x)*4]);
        if(dark<best){best=dark;pos=x;}
      }
      return pos;
    };
    const first=cut(prefix),second=cut(prefix+1.6),gap=Math.ceil(height*.25);
    spaced.width=w+2*gap;spaced.height=h;
    const ctx=spaced.getContext('2d');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,spaced.width,h);
    for(const [x,end,i] of [[0,first,0],[first,second,1],[second,w,2]]){
      ctx.drawImage(line,x,0,end-x,h,x+i*gap,0,end-x,h);
    }
  }
  // Only an unfilled purchase draft can retry. Count each image size
  // once, even if we read both the original and spaced layout.
  async function readPlateDraft(worker,bitmap,plan,cell,prior,live,prefixHint){
    const source=document.createElement('canvas'),line=document.createElement('canvas');
    const spaced=document.createElement('canvas');
    const scales=new Set();
    const valid=v=>/^\d{2,3}[가-힣]\d{4}$/.test(v)&&zc77Valid('plate',v);
    const clean=t=>t.trim().replace(/[.\s·-]/g,'');
    let candidate='',confirmed=0,weakSplit=false;
    try{
      // A third confirmation after an initial conflict uses a larger
      // rendering. Otherwise retry at a size between the first two.
      const variants=[[56,.32,.26,.95],[88,.18,.18,1],[72,.32,.26,.95]];
      for(const [size,low,high,stretch] of variants){
        const height=confirmed===2?92:size;
        if(!live())return;
        const scale=Math.min(5,height/cell.height);
        if(scales.has(scale))continue;
        scales.add(scale);
        const bounds=weakSplit&&confirmed===2
          ? preparePlateLine(source,line,bitmap,plan,cell,height,.12,.08,1.1)
          : preparePlateLine(source,line,bitmap,plan,cell,height,low,high,stretch);
        if(!bounds)continue;
        let {data}=await worker.recognize(line);
        if(!live())return;
        let value=clean(data.text);
        if(valid(value)&&candidate&&candidate!==value)return;
        if(!valid(value)||!(data.confidence>=78)){
          const prefix=valid(value)?value.length-5:candidate?candidate.length-5:
            // Eight digits can also be a three-digit prefix with the
            // Hangul syllable flattened to one digit. Use only the length
            // of an earlier structured read, never its digit values.
            /^\d{8}$/.test(value)&&prefixHint===3?3:
            /^\d{8,9}$/.test(value)?value.length-6:0;
          if(!prefix)continue;
          const whole=value;
          spacePlateLine(line,spaced,bounds,prefix,height);
          ({data}=await worker.recognize(spaced));
          if(!live())return;
          value=clean(data.text);
          if(!valid(value)||value.length!==prefix+5)continue;
          if(valid(whole)&&whole!==value){
            // A low-contrast syllable can lose its top stroke. Require
            // identical digit groups and three complete independent reads.
            if(whole.replace(/[가-힣]/,'')!==value.replace(/[가-힣]/,''))return;
            weakSplit=true;
          }
          if(/^\d{8,9}$/.test(whole)&&(!value.startsWith(whole.slice(0,prefix))||
            !value.endsWith(whole.slice(-4))))return;
        }
        if(candidate&&candidate!==value)return;
        if(!(data.confidence>=78))continue;
        candidate=value;
        // If the original scans disagreed, insist on a third full reading.
        if(prior.length&&!prior.some(v=>v.length===candidate.length&&
          [...v].filter((c,i)=>c!==candidate[i]).length<=1))return;
        const conflict=weakSplit||prior.some(v=>v!==candidate);
        if(++confirmed===(conflict?3:2))return candidate;
      }
    }finally{source.width=source.height=line.width=line.height=spaced.width=spaced.height=0;}
  }
  // Independent stroke test for the overprinted date on older certificates.
  // The prototypes are synthetic serif numerals, drawn on a 20 x 32 grid.
  // No image data, year from another field or calendar-based guessing.
  function dateDigitShapes(){
    const digits=Array.from({length:10},()=>new Float32Array(640));
    for(let i=0;i<640;i++){
      const x=i%20+.5,y=Math.floor(i/20)+.5;
      const ink=(n,d)=>{digits[n][i]=Math.max(digits[n][i],Math.min(1,.5-d));};
      function line(n,p,w=2.8){
        for(let k=2;k<p.length;k+=2){
          const u=x-p[k-2],v=y-p[k-1],a=p[k]-p[k-2],b=p[k+1]-p[k-1];
          const t=Math.max(0,Math.min(1,(a*u+b*v)/(a*a+b*b)));
          ink(n,Math.hypot(u-t*a,v-t*b)-w/2);
        }
      }
      function ring(n,cy,rx,ry,stroke=2.25){
        const core=(a,b)=>Math.hypot((x-10)/a,(y-cy)/b);
        ink(n,Math.max((core(rx,ry)-1)*rx,(1-core(rx-stroke,ry-stroke))*(rx-stroke)));
      }
      ring(0,16,10,16,2.75);
      line(1,[4,4,10,1,10,31],3);line(1,[4,31,16,31],1.5);
      line(2,[2,8,3,4,7,1,13,1,17,4,18,8,16,13,11,18,6,23,2,30,17,30,19,26]);
      line(3,[2,7,4,3,8,1,13,1,17,5,17,10,15,13,10,15,7,15,13,15,17,18,18,24,16,28,12,31,6,31,2,27,2,25]);
      line(4,[14,32,14,1,1,21,20,21]);
      line(5,[17,2,4,2,3,15,8,11,14,11,18,16,18,24,15,29,11,31,6,31,2,28,2,25]);
      ring(6,21,9,11);line(6,[2,21,2,13,4,6,8,2,13,1,17,3,18,7]);
      line(7,[1,6,2,2,19,2,12,15,9,24,8,32]);
      ring(8,8,8,8);ring(8,23,9.5,9.5);
      ring(9,11,9,11);line(9,[18,11,18,19,16,26,12,30,7,31,3,29,2,25]);
    }
    return digits;
  }

  function overprintedDate({data,width:w,height:h}){
    if(h!==100||w<1050||w>1550||data?.length!==4*w*h)return;
    const bins=new Uint32Array(256),ink=new Float32Array(w*h);
    for(let i=0;i<ink.length;i++)bins[ink[i]=Math.round(data[4*i]*.299+data[4*i+1]*.587+data[4*i+2]*.114)]++;
    function quantile(q){
      let rest=w*h*q;
      for(let i=0;i<256;i++)if((rest-=bins[i])<=0)return i;
    }
    const bg=quantile(.68),range=bg-quantile(.005);
    if(range<60)return;
    const columns=new Uint16Array(w),weights=new Float32Array(w);
    for(let i=0;i<ink.length;i++){
      const a=ink[i]=Math.max(0,Math.min(1,(bg-ink[i])/range));
      weights[i%w]+=a;
      if(a>.4)columns[i%w]++;
    }
    const runs=[];
    for(let x=0;x<w;x++)if(columns[x]>1){
      const prev=runs.at(-1);
      if(!prev||x-prev[1]>15)runs.push([x,x+1]);
      else prev[1]=x+1;
    }
    // Raised units can separate 년 from the four year digits while 월
    // and 일 just touch the two lower pairs. Confirm the three printed
    // unit strokes at a shared height before reading the lower digits.
    const raised=runs.length===5;
    if(!raised&&runs.length!==4)return;
    const [label,year]=runs,[month,day]=runs.slice(-2);
    if(raised){
      const unit=runs[2],gap=unit[0]-year[1];
      if(gap<16||gap>32||unit[1]-unit[0]<25||unit[1]-unit[0]>42||
         year[1]-year[0]<84||year[1]-year[0]>102||Math.abs((day[1]-day[0])-(month[1]-month[0]))>5)return;
    }
    if(label[0]<w*.17||label[1]>w*.42||label[1]-label[0]<w*.15||
      year[0]<w*.54||year[0]>w*.61||(!raised&&(year[1]-year[0]<109||year[1]-year[0]>135))||
      month[0]<w*.73||month[0]>w*.79||day[0]<w*.85||day[0]>w*.91||
      [month,day].some(([a,b])=>raised?b-a<74||b-a>91:b-a<48||b-a>70))return;
    const digits=dateDigitShapes();
    // The preprinted unit overlaps the right-hand strokes. Compare the
    // entire patch and a left-emphasised patch, without erasing strokes.
    // Require both to choose the same digit with a clear runner-up gap.
    const weightsLeft=Float32Array.from({length:640},(_,i)=>1+Math.max(0,1-(i%20)/14));
    const size=digits.map(glyph=>glyph.reduce((s,a)=>s+a*a,0));
    const leftSize=digits.map(glyph=>glyph.reduce((s,a,i)=>s+a*a*weightsLeft[i],0));
    function read(x,y,width,height){
      const scores=new Float32Array(10),left=new Float32Array(10),patch=new Float32Array(640);
      // Vary the width and origin slightly to allow for ink and skew.
      for(let dw=-1;dw<=1;dw++)
      for(let dx=-3;dx<=3;dx++)for(let dy=-3;dy<=3;dy++){
        if(y+dy<0||y+dy+height>=h)continue;
        let norm=0,leftNorm=0;
        for(let j=0;j<32;j++){
          const v=j*(height-1)/31,fy=Math.floor(v),t=v-fy;
          const row=(y+dy+fy)*w+x+dx;
          for(let i=0;i<20;i++){
            const u=i*(width+dw-1)/19,fu=Math.floor(u),s=u-fu;
            const k=row+fu;
            const a=patch[j*20+i]=(1-t)*((1-s)*ink[k]+s*ink[k+1])+t*((1-s)*ink[k+w]+s*ink[k+w+1]);
            norm+=a*a;leftNorm+=a*a*weightsLeft[j*20+i];
          }
        }
        if(!norm)continue;
        const penalty=.007*Math.hypot(dx,dy);
        for(let n=0;n<10;n++){
          let dot=0,weighted=0;
          const glyph=digits[n];
          for(let i=0;i<640;i++){
            const a=patch[i]*glyph[i];
            dot+=a;weighted+=a*weightsLeft[i];
          }
          scores[n]=Math.max(scores[n],dot/Math.sqrt(size[n]*norm)-penalty);
          left[n]=Math.max(left[n],weighted/Math.sqrt(leftSize[n]*leftNorm)-penalty);
        }
      }
      const best=Math.max(...scores),index=scores.indexOf(best),second=left[index];
      scores[index]=left[index]=0;
      if(raised&&(best<.80||second<.78||best-Math.max(...scores)<.05||second-Math.max(...left)<.05))return;
      if(best>=.71&&second>=.70&&best-Math.max(...scores)>=.015&&second-Math.max(...left)>=.04)
        return String(index);
    }
    let result='',base,baseline,unitBase;
    for(const [x,end] of [year,month,day]){
      let top=h,bottom=0;
      for(let i=x;i<x+13;i++)for(let y=0;y<h;y++)if(ink[y*w+i]>.4){top=Math.min(top,y);bottom=Math.max(bottom,y);}
      const height=bottom-top+1;
      if(!base)base=height;
      if(top<5||height<30||height>37||Math.abs(height-base)>2||bottom>(raised?97:94))return;
      if(raised){
        const right=x===year[0]?runs[2][1]:end;
        let a=h,b=0;
        for(let i=right-25;i<right;i++)for(let y=0;y<h;y++)if(ink[y*w+i]>.4){a=Math.min(a,y);b=Math.max(b,y);}
        baseline??=bottom;unitBase??=b;
        if(b-a<29||b-a>43||top-a<14||top-a>30||bottom-b<10||bottom-b>22||
           Math.abs(bottom-baseline)>3||Math.abs(b-unitBase)>4)return;
      }
      const first=x===year[0],pitch=first?(day[0]-month[0])*.16:base*.75;
      const offset=!first&&Math.max(...weights.slice(x,x+11))>.78*height?4:0;
      for(let j=0;j<(first?4:2);j++){
        const d=read(x+Math.round(pitch*j-offset),top,Math.round(base*.61),height);
        if(!d)return;
        result+=d;
      }
    }
    const value=result.slice(0,4)+'-'+result.slice(4,6)+'-'+result.slice(6);
    const stamp=Date.parse(value+'T00:00:00Z');
    if(result>='19800101'&&stamp<=Date.now()&&new Date(stamp).toISOString().slice(0,10)===value)return value;
  }

  function readDraftDate(bitmap,plan,canvas,ctx){
    const cell=plan.boxes[0]?.date;
    if(!cell)return;
    const scale=100/cell.height,width=Math.ceil(cell.width*scale);
    if(!(width>=1050&&width<=1550))return;
    canvas.width=width;canvas.height=100;
    ctx.fillStyle='#fff';ctx.fillRect(0,0,width,100);ctx.scale(scale,scale);
    if(paint(ctx,bitmap,plan,cell,scale,0,0))return overprintedDate(ctx.getImageData(0,0,width,100));
  }

  // Compare the last ring of a hyphenated format to the zero in the
  // adjoining 20xx model year. This is only a visual hint for a separate
  // catalogue check. Never substitute a glyph in an identifier.
  function wideSuffix({width:w,height:h,data},length){
    function compare(threshold){
      const runs=[];
      const dark=(x,y)=>data[4*(y*w+x)+1]<threshold;
      for(let x=Math.floor(.65*w);x<w*.975;x++){
        let t=h,b=-1;
        for(let y=0;y<h;y++)if(dark(x,y)){t=Math.min(t,y);b=y;}
        if(b<=t)continue;
        let r=runs.at(-1);
        if(!r||x!==r.right){
          r={x,right:x,top:t,bottom:b};
          runs.push(r);
        }
        r.right++;r.top=Math.min(t,r.top);r.bottom=Math.max(b,r.bottom);
      }
      if(runs.length!==length+4)return false;
      for(const r of runs){r.w=r.right-r.x;r.h=r.bottom-r.top+1;}
      const [dash,letter,two,zero]=runs.slice(-6);
      const height=zero.h;
      if(height<28||height>h*.64||height<h*.20||two.x-letter.right<height*1.5||
        dash.h>height*.17||dash.w<height*.32||dash.w>height*.75||
        Math.abs((dash.top+dash.bottom-letter.top-letter.bottom)/2)>height*.16||
        letter.x-dash.right>height*.35||zero.w<height*.5||zero.w>height*.70||
        letter.w<height*.76||letter.w>height*.95||letter.w<zero.w*1.18)return false;
      if(runs.slice(-5).some(r=>Math.abs(r.top-zero.top)>height*.16||Math.abs(r.h-height)>height*.1))return false;
      // Both glyphs must have ink on all four sides and a clear centre.
      for(const r of [letter,zero]){
        for(const vertical of [true,false]){
          const size=vertical?r.h:r.w;
          let start=false,end=false;
          for(let j=0;j<size;j++){
            if(!dark(r.x+(vertical?r.w>>1:j),r.top+(vertical?j:r.h>>1)))continue;
            if(j<size*.26)start=true;
            else if(j>size*.74)end=true;
            else return false;
          }
          if(!start||!end)return false;
        }
      }
      return true;
    }
    return compare(100)&&compare(165);
  }

  function draftFormatHint(bitmap,plan,canvas,ctx,format){
    const cell=plan.boxes[1],scale=3.2;
    if(!cell||!(/^[A-Z][A-Z0-9]{2,11}-[A-Z]-0$/).test(format))return false;
    const w=Math.ceil((cell.width+16)*scale),h=Math.ceil((cell.height+16)*scale);
    if(!(w>=1500&&w<=5000&&h>=80&&h<=260))return false;
    canvas.width=w;canvas.height=h;
    ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.scale(scale,scale);
    if(!paint(ctx,bitmap,plan,cell,scale,8,8))return false;
    balance(ctx,w,h,null,1.6);
    return wideSuffix(ctx.getImageData(0,0,w,h),format.length);
  }

  // The ISO 3779 check digit is optional in some markets. Use it only as
  // supporting evidence for a complete observed value, never to fill a gap.
  function vinDigitAgrees(vin){
    if(!/^[A-HJ-NPR-Z0-9]{8}[0-9X][A-HJ-NPR-Z0-9]{4}\d{4}$/.test(vin))return false;
    const weights=[8,7,6,5,4,3,2,10,0,9,8,7,6,5,4,3,2];
    let sum=0;
    for(let i=0;i<17;i++){
      const letter='ABCDEFGHJKLMNPRSTUVWXYZ'.indexOf(vin[i]);
      sum+=weights[i]*Number(letter<0?vin[i]:'12345678123457923456789'[letter]);
    }
    return vin[8]==='0123456789X'[sum%11];
  }
  function competingVin(value,other){
    if(value===other)return false;
    // Never settle a disagreement about the manufacturer, year, plant,
    // serial or check digit. Require one isolated descriptor error.
    return !vinDigitAgrees(value)||vinDigitAgrees(other)||
      value.slice(0,3)!==other.slice(0,3)||value.slice(8)!==other.slice(8)||
      [...value].filter((ch,i)=>other[i]!==ch).length!==1;
  }
  // A narrow glyph may collapse in the line reader. Re-space only
  // independently measured paper gaps. No source pixel is replaced.
  function spacedDescriptor(bitmap,plan,cell,src,line,at,factor,spacing){
    const wide=1.12;
    if(cell.height<10||cell.height>120||cell.width>1100)return;
    const w=src.width=cell.width*factor,h=src.height=cell.height*factor;
    const ctx=src.getContext('2d',{willReadFrequently:true});
    ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.scale(factor,factor);
    if(!paint(ctx,bitmap,plan,cell,factor,0,0))return;
    const frame=ctx.getImageData(0,0,w,h),a=frame.data,hist=new Uint32Array(256);
    const gray=new Uint8ClampedArray(w*h);
    for(let j=0;j<w*h;j++){
      gray[j]=(a[j*4]+2*a[j*4+1]+a[j*4+2])>>2;
      hist[gray[j]]++;
    }
    let lo=0,hi=255;
    for(let n=0;lo<255&&(n+=hist[lo])<w*h*.025;lo++);
    for(let n=0;hi>0&&(n+=hist[hi])<w*h*.22;hi--);
    if(hi-lo<25)return;
    const columns=new Uint16Array(w),rows=new Uint16Array(h);
    for(let j=0;j<w*h;j++){
      const level=255*(gray[j]-lo)/(hi-lo);
      a[j*4]=a[j*4+1]=a[j*4+2]=level;
      if(level<145){columns[j%w]++;rows[Math.floor(j/w)]++;}
    }
    let x=0,r=w-1,y=0,b=h-1;
    while(x<r&&columns[x]<=h*.06)x++;
    while(r>x&&columns[r]<=h*.06)r--;
    while(y<b&&rows[y]<=w*.026)y++;
    while(b>y&&rows[b]<=w*.026)b--;
    const height=b+1-y,width=r+1-x,pitch=width/17;
    if(height<12||pitch<height*.4||pitch>height*1.35)return;
    const gaps=[];
    for(let u=x;u<=r;u++){
      let ink=0;
      for(let j=y;j<=b;j++)if(a[(j*w+u)*4]<171)ink++;
      if(ink>Math.max(1,height*.04))continue;
      if(!gaps.length||gaps.at(-1).end!==u)gaps.push({start:u});
      gaps.at(-1).end=u+1;
    }
    const positions=gaps.filter(g=>g.end-g.start>=2).map(g=>Math.floor((g.start+g.end)/2));
    const near=t=>positions.filter(p=>Math.abs((p-x)/pitch-t)<.63);
    const first=near(at+1),second=near(at+2);
    if(first.length!==1||second.length!==1||second[0]-first[0]<.45*pitch)return;
    const gap=Math.round(height*spacing),pad=Math.round(height*.21);
    ctx.putImageData(frame,0,0);
    const zoom=(width+gap*2)*wide;
    line.width=Math.round(zoom)+pad*2;line.height=height+pad*2;
    const out=line.getContext('2d',{willReadFrequently:true});
    out.fillStyle='#fff';out.fillRect(0,0,line.width,line.height);
    out.imageSmoothingQuality='high';
    let start=x,dest=pad;
    for(const cut of [first[0],second[0],r+1]){
      const span=cut-start,stretch=Math.round(span*wide);
      out.drawImage(src,start,y,span,height,dest,pad,stretch,height);
      start=cut;dest+=stretch+Math.round(gap*wide);
    }
    return true;
  }
  // Two full renders must read the VIN. The shorter line and the weak
  // first reader locate a single disagreement inside the descriptor only.
  // They never supply any character for the returned string.
  async function confirmDescriptor(weak,partial,hits,render,live){
    if(!weak.size||hits.size>1||partial.length<2||new Set(partial).size!==1)return;
    const brief=partial[0];
    if(brief.length!==16)return;
    let at;
    for(const value of weak){
      const mismatch=[...brief].findIndex((c,i)=>c!==value[i]);
      if(mismatch<3||mismatch>6||vinDigitAgrees(value)||
         brief.slice(mismatch+1)!==value.slice(mismatch+2)||
         at!==undefined&&at!==mismatch+1)return;
      at=mismatch+1;
    }
    let first;
    for(const [factor,gap] of [[2,.25],[3,.40]]){
      if(!live())return;
      const read=await render(at,factor,gap);
      if(!live()||!(read?.confidence>=.98&&read.minConfidence>=.80))return;
      const value=read.text.toUpperCase().replace(/\s/g,'');
      if(!vinDigitAgrees(value)||!zc77Valid('vin',value)||first&&value!==first||
         hits.size&&!hits.has(value)||[...weak].some(v=>competingVin(value,v))||
         value.slice(0,at)+value.slice(at+1)!==brief)return;
      first=value;
    }
    return first;
  }
  // Reconstruct a dropped glyph only from complete, independently rendered
  // lines. Fragments locate the break but never supply a missing character.
  async function recoverVinGlyph(partial,read,live){
    if(partial.length<2||new Set(partial).size!==1||partial[0].length!==16)return;
    const brief=partial[0];
    let confirmed;
    for(const [height,margin] of [[37,3],[60,3],[50,1]]){
      if(!live())return;
      const line=await read(height,margin);
      if(!live())return;
      if(!(line?.confidence>=.98&&line.minConfidence>=.8))continue;
      const value=line.text.toUpperCase().replace(/\s/g,'');
      if(!vinDigitAgrees(value)||!zc77Valid('vin',value)||confirmed&&confirmed!==value)return;
      // Only one missing stroke group, outside the year, plant and serial.
      const gaps=[];
      for(let i=2;i<8;i++)if(value.slice(0,i)+value.slice(i+1)===brief)gaps.push(i);
      if(gaps.length!==1)return;
      if(confirmed===value)return value;
      confirmed=value;
    }
  }
  // Some forms use a letter at position nine. Never replace it with a
  // calculated digit. Require an actual full reading from both engines, or
  // an independent segmented reading agreeing on the ambiguous glyph and
  // the entire suffix. This is for a draft only.
  function repeatedVin(hits,{strong,full,segments}){
    if(hits.size!==2)return;
    const [[value,a],[other,b]]=[...hits].sort((x,y)=>y[1].clear-x[1].clear);
    if(a.clear<6||a.exact<6||a.clear<3*b.strong||b.clear||
       value.slice(0,8)!==other.slice(0,8)||value.slice(9)!==other.slice(9))return;
    const digit=vinDigitAgrees(value);
    if(vinDigitAgrees(other)||[...strong,...segments].some(v=>v.slice(9)!==value.slice(9)))return;
    if(digit&&full.has(value)&&[...full,...segments].every(v=>hits.has(v))&&
       ['5S','8B','2Z','6G'].includes(value[8]+other[8]))return value;
    if(!digit&&/^[A-HJ-NPR-Z]$/.test(value[8])&&!strong.size&&segments.size===1&&
       [...segments][0].slice(7)===value.slice(7)&&[...segments][0].slice(0,3)===value.slice(0,3)&&
       full.size&&[...full].every(v=>v.slice(0,3)===value.slice(0,3)&&v.slice(7,11)===value.slice(7,11)))return value;
  }
  // Re-read fuzzy domestic VINs only when the two weak readings already
  // agree on the entire serial, and the printed model year discriminates.
  async function compareYearGlyph(worker,bitmap,plan,cell,evidence,year,live){
    if(evidence.strong.size||evidence.segments.size||evidence.full.size!==2||
       !/^20[0-2]\d$/.test(year)||cell.height<22)return;
    const code='Y123456789ABCDEFGHJKLMNPRSTVWX'[Number(year)-2000];
    const matches=[...evidence.full].filter(v=>v[9]===code);
    if(matches.length!==1)return;
    const value=matches[0],other=[...evidence.full].find(v=>v!==value);
    if(!/^(?:KM[HJT]|KN[ADHM])/.test(value)||!/^\d{6}$/.test(value.slice(-6))||
       value.slice(0,3)!==other.slice(0,3)||value.slice(10)!==other.slice(10)||
       value[8]!==other[8]||[...value].filter((c,i)=>c!==other[i]).length>2)return;
    const source=document.createElement('canvas'),line=document.createElement('canvas');
    let good=0;
    try{
      for(const [height,stretch] of [[56,1.05],[90,1.05],[43,1.15],[90,.84]]){
        if(!live()||!drawVinVariant(source,line,bitmap,plan,cell,height,stretch,0))return;
        const {data}=await worker.recognize(line);
        if(!live()||data.text.replace(/\s/g,'')!==value||data.symbols?.length!==17||
           !data.symbols.slice(11).every((sym,i)=>sym.text===value[11+i]&&sym.confidence>=85))return;
        if(data.symbols.slice(11).every(sym=>sym.confidence>=90))good++;
      }
      if(good>=2)return value;
    }finally{source.width=source.height=line.width=line.height=0;}
  }
  // A second local recognizer sees the VIN cell only. The save/attachment
  // challenge below remains independent and never consults draft evidence.
  async function readVinLine(bitmap,plan,cell,evidence,live,draft){
    const reader=window.SnoteLocalLine;
    if(!reader?.read)return;
    const {strong,segments,full}=evidence;
    const source=document.createElement('canvas'),line=document.createElement('canvas');
    const options=[[56,1.18,1.35],[76,1.05,1.72],[48,1.09,0],[52,1.1,1.2],[68,1.35,1.15],[45,1.3,1.9],
      [51,1.06,0],[61,1.5,1.32],[43,1.16,0,true],[74,.91,1.15],
      [64,1.18,1.35,false,2],[56,1.10,1.6,false,3],[58,1.08,1.3,false,0,2],[61,1.05,1.1,false,0,1]];
    const hits=new Map(),partial=[];
    const inset=Math.max(2,Math.ceil(plan.width*.003))-1;
    try{
      for(const [height,width,contrast,dilate=false,left=0,vertical=0] of options){
        if(!live())return;
        // Recover clipped strokes within the measured VIN rules. The
        // original padding retains at least one pixel on every side.
        const dx=Math.min(left,inset),dy=Math.min(vertical,inset);
        const box={...cell,x:cell.x-dx,width:cell.width+dx,y:cell.y-dy,height:cell.height+dy*2};
        if(!drawVinVariant(source,line,bitmap,plan,box,height,width,contrast,dilate,true))continue;
        const read=await reader.read(line);
        if(!live())return;
        if(!read)break;
        const raw=read.text.toUpperCase().replace(/\s/g,'');
        if(/^[A-HJ-NPR-Z0-9]{8,12}\d{4}$/.test(raw)&&read.confidence>=.97&&read.minConfidence>=.7)partial.push(raw);
        // O is excluded from VINs. Require an extra pass for this ambiguity.
        const value=raw.replace(/O/g,'0');
        if(!/^[A-HJ-NPR-Z0-9]{13}\d{4}$/.test(value)||!zc77Valid('vin',value)||
           !(read.confidence>=.91&&read.minConfidence>=.45))continue;
        const vote=hits.get(value)||{strong:0,exact:0,total:0,clear:0};
        hits.set(value,vote);
        vote.total++;
        if(raw===value)vote.exact++;
        if(read.confidence>=.96&&read.minConfidence>=.5)vote.strong++;
        if(read.confidence>=.98&&read.minConfidence>=.8)vote.clear++;
        const conflict=[...strong].filter(v=>v!==value);
        if(conflict.length&&(vote.clear<4||conflict.some(v=>competingVin(value,v))))continue;
        if([...hits].some(([v,h])=>v!==value&&h.strong>0))continue;
        // A high score for isolated fragments is not the score for an
        // entire VIN. Require a matching whole line or three extra-clear reads.
        if(segments.size&&(!segments.has(value)||segments.size>1)&&vote.clear<3&&!full.has(value))continue;
        if(vote.strong>=2&&(vote.exact>=2||vote.total>=3))return value;
        if(vote.total>=5&&hits.size===1&&vinDigitAgrees(value)&&
          (full.has(value)||vote.strong>=1&&vote.total>=7))return value;
      }
      if(!live())return;
      const repeated=repeatedVin(hits,evidence);
      if(repeated){draft.restoredVin=true;return repeated;}
      if(!strong.size&&!segments.size&&!full.size&&!hits.size&&partial.length>=2){
        const recovered=await recoverVinGlyph(partial,(height,margin)=>{
          const dx=Math.min(inset,1),dy=Math.min(inset,margin);
          const box={...cell,x:cell.x-dx,width:cell.width+dx,y:cell.y-dy,height:cell.height+dy*2};
          if(drawVinVariant(source,line,bitmap,plan,box,height,.88,0,false,true))return reader.read(line);
        },live);
        if(recovered){draft.restoredVin=true;return recovered;}
      }
      if(!strong.size&&!segments.size&&full.size&&live()){
        return await confirmDescriptor(full,partial,hits,(at,factor,gap)=>{
          if(spacedDescriptor(bitmap,plan,cell,source,line,at,factor,gap))return reader.read(line);
        },live);
      }
      if(!strong.size&&!segments.size&&!full.size&&!hits.size&&partial.length>=2)draft.vinFragments=partial;
    }catch{/* An unavailable model must not prevent plate recognition. */}
    finally{source.width=source.height=line.width=line.height=0;}
  }

  // Return only independently repeated values. Verification uses the two identifiers alone.
  async function verifyIdentity(file,plan,expected,active,observed,draftFormat,missingSpecs){
    const fill=expected===null, unknown=fill?{}:'unknown', ids={};
    if(!active()||!fill&&!expected?.vin&&!expected?.plate)return unknown;
    const clean=(k,text)=>String(text||'').normalize('NFKC').trim().toUpperCase()
      .replace(k==='plate'?/[.\s·-]/g:/\s/g,'');
    let worker,timer,stopped=false,watch,onError;
    let completed=0,lastProgress=0;
    const live=()=>!stopped&&active();
    // A confirmed VIN can still be offered as a draft if loading the Korean
    // model fails. A partial read must never authorize a save or attachment.
    const incomplete=()=>{
      if(!fill||!live()||!ids.vin)return unknown;
      // Optional retries must not discard already confirmed draft values.
      return missingSpecs&&plan.boxes[3]&&ids.plate?{...ids}:{vin:ids.vin,...(ids.restoredVin?{restoredVin:true}:{})};
    };
    const read=async()=>{
      const lib=await loadVinOcrEngine();
      if(!live())return unknown;
      // Read VINs with the English model alone. During verification, keep
      // checking the plate first so a mismatch can stop the scan immediately.
      const cells=[['vin',2,['eng']],['plate',0,['kor','eng']]];
      if(!fill)cells.reverse();
      // Separate the English fast model from Tesseract's default
      // IndexedDB entries. Old cached language data would override langPath.
      const instance=await lib.createWorker(cells[0][2],1,{
        langPath:'/assets/vendor/registration-ocr-1',cachePath:'snote-registration-ocr-1',
        logger:()=>{},errorHandler:onError
      });
      if(!live()){await instance.terminate();return unknown;}
      worker=instance;
      const bitmap=await createImageBitmap(file);
      const canvas=document.createElement('canvas');
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      let match=false,missing=false,localCode;
      const trackedCode=fill&&missingSpecs?.readVin===true&&plan.localSheet?.boxes[2]?.trackedAddress&&
        !plan.localSheet.boxes[3]?{confirmed:false}:null;
      try{
        for(const [key,index,languages] of cells){
          const cell=plan.boxes[index].numberCell;
          if(!live()||!cell)return unknown;
          if(key!==cells[0][0]){
            await worker.reinitialize?.(languages,1);
            if(!live())return unknown;
          }
          const wanted=clean(key,expected?.[key]),values=[],readings=[];
          const vin=key==='vin',compact=vin&&cell.height<20;
          const plateReads=[],vinEvidence={strong:new Set(),segments:new Set(),full:new Set()};
          let invalidPlateReads=0,peakPlateScore=0;
          const alphabet=vinAlphabet;
          await worker.setParameters({tessedit_pageseg_mode:lib.PSM?.SINGLE_LINE||'7',
            tessedit_char_whitelist:vin?alphabet:''});
          // Tiny rows lose the distinction between 5 and S when enlarged.
          // Try two smaller, horizontally shifted readings before the original.
          const normal=compact?[34,38,40,52,48,56,64,80,96,36]:[48,56,64,72,52,76,80,96,104,40,36];
          const heights=vin?[...normal,60,76,52,72,80,84,62,78,86]:[105,132,88,64,48,40,80];
          let candidate='',shortFirst='',zeroFirst=false,nearLength=0,rechecks=0,split=-1;
          let draftLines=0,vinConflict=false;
          const balanced=new Set();
          for(const [pass,height] of heights.entries()){
            if(!live())return unknown;
            // Reserve extra retries for consistent readings. Two separate
            // high-confidence passes are still required to return any VIN.
            const strong=vin&&pass>=normal.length;
            // Stronger contrast can separate joined strokes. A partial
            // string may trigger retries but can never count as a match.
            if(strong&&nearLength<2)break;
            if(vin&&!strong&&pass>=(compact?7:3)&&(!candidate||!values.length&&readings.length<2&&rechecks<2))continue;
            // If small rescalings keep returning a weak word, move on
            // to a fresh high-quality enlargement of the original cell.
            if(vin&&!compact&&!strong&&!values.length&&rechecks>=2&&(height===52||height===76))continue;
            // On a short row the 4x cap otherwise collapses every VIN pass
            // to the same pixels. Keep the first three scales distinct.
            const scale=vin?Math.min(4,height/Math.max(16,cell.height)):
              Math.min(height===132?5:4,height/cell.height);
            // Never count the same rendered plate twice on a small crop.
            const adjust=vin||pass<heights.length-1;
            if(adjust&&balanced.has(scale))continue;
            if(adjust)balanced.add(scale);
            canvas.width=Math.ceil((cell.width+16)*scale);canvas.height=Math.ceil((cell.height+16)*scale);
            ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.scale(scale,scale);
            if(compact&&pass<2)ctx.translate(.5/scale,0);
            if(compact&&pass===3)ctx.translate(.5/scale,.5/scale);
            const enlarge=vin&&!compact&&!strong&&height>=80&&!values.length&&rechecks>=2;
            if(enlarge){
              if(!resampleVin(canvas,ctx,bitmap,plan,cell,scale,height===80?1:1.5))return unknown;
            }else if(!paint(ctx,bitmap,plan,cell,scale,8,8))return unknown;
            // A dark VIN cell against the white margin can be mistaken
            // for an extra letter on the final, lower-resolution pass.
            if(adjust&&(!compact||pass!==2))balance(ctx,canvas.width,canvas.height,null,enlarge?1.35:compact&&pass<2?1:strong?2.4:undefined);
            let result=await worker.recognize(canvas);
            if(!live())return unknown;
            completed++;lastProgress=Date.now();
            let v=clean(key,result?.data?.text);
            if(vin&&v.length===17&&v.includes('S')){
              // Never let a second reading override a conflicting, valid
              // identifier when attaching to an existing vehicle.
              if(wanted&&v!==wanted&&zc77Valid(key,v))return 'mismatch';
              const cut=splitVinWord(canvas,ctx,result.data.symbols,split);
              if(cut>=0){
                if(split<0)await worker.setParameters({tessedit_char_whitelist:alphabet+' '});
                split=cut;
                if(!live())return unknown;
                result=await worker.recognize(canvas);
                if(!live())return unknown;
                const spaced=clean(key,result?.data?.text);
                if(spaced[cut]!=='8')continue;
                if(spaced.slice(0,cut)!==v.slice(0,cut)||spaced.slice(cut+1)!==v.slice(cut+1))break;
                v=spaced;
              }
            }
            if(vin&&/^[A-HJ-NPR-Z0-9]{16,18}$/.test(v))nearLength++;
            // At a height of 20 or less both enlargement passes hit the 4x cap.
            if(fill&&vin&&cell.height>20&&pass<2&&split<0&&result.data.confidence===0&&
                /^[A-HJ-NPR-Z0-9]{16}$/.test(v)){
              if(pass===0)shortFirst=v;
              else if(shortFirst){
                const retry=await readDilatedVin(worker,bitmap,plan,cell,shortFirst,v,live);
                if(!live())return unknown;
                if(retry)ids.vin=retry;
                break;
              }
            }
            if(!zc77Valid(key,v)){
              if(fill&&!vin&&v.length>=7)invalidPlateReads++;
              continue;
            }
            if(wanted&&v!==wanted)return 'mismatch';
            let confidence=result.data.confidence;
            if(fill&&vin){
              vinEvidence.full.add(v);
              if(confidence>=78)vinEvidence.strong.add(v);
            }
            if(vin&&candidate&&v!==candidate){
              vinConflict=true;
              if(fill&&!compact&&pass===1&&zeroFirst&&confidence===0&&split<0){
                const retry=await readDilatedVin(worker,bitmap,plan,cell,candidate,v,live);
                if(!live())return unknown;
                if(retry)ids.vin=retry;
              }
              break;
            }
            // Only retry with a different ink estimate if two independent
            // full reads agree but the word itself is still unconfirmed.
            if(fill&&vin&&!compact&&pass===1&&candidate===v&&!readings.length&&confidence===0&&split<0){
              const retry=await confirmVinDraft(worker,bitmap,plan,cell,v,v,0,live);
              if(!live())return unknown;
              if(retry)ids.vin=v;
              if(retry!==false){vinConflict=!retry;break;}
            }
            if(vin&&confidence<78&&rechecks<6){
              const pieces=await recheckVin(worker,canvas,result.data.symbols,live,rechecks,compact);
              if(!live())return unknown;
              if(pieces){
                rechecks++;
                const joined=clean(key,pieces.text);
                if(fill&&pieces.confidence>=78&&zc77Valid(key,joined))vinEvidence.segments.add(joined);
                if(zc77Valid(key,joined)&&joined!==v){
                  vinConflict=true;
                  if(wanted)return 'mismatch';
                  if(fill&&pass===0&&!compact&&split<0&&confidence<70&&pieces.confidence>=70&&
                    await confirmVinDraft(worker,bitmap,plan,cell,v,joined,pieces.confidence,live)){
                    if(!live())return unknown;
                    ids.vin=joined;
                  }else if(fill&&pass===0&&!compact&&split<0&&confidence===0&&pieces.confidence===0&&
                     result.data.symbols?.some((s,i)=>i<11&&s.confidence<85)){
                    // Neither the first line nor its failed segmentation
                    // counts as evidence. Only two fresh full readings
                    // matching the original line can recover a draft.
                    const retry=await confirmVinDraft(worker,bitmap,plan,cell,v,v,0,live);
                    if(!live())return unknown;
                    if(retry)ids.vin=v;
                  }
                  break;
                }
                if(joined===v)confidence=Math.max(confidence,pieces.confidence);
              }
            }
            if(fill&&!vin&&confidence>=78){
              plateReads.push(v);
              peakPlateScore=Math.max(peakPlateScore,confidence);
            }
            if(pass===0)zeroFirst=confidence===0;
            if(fill&&vin)draftLines++;
            candidate=v;
            if(!wanted&&values.length&&values[0]!==v){values.length=0;break;}
            if(!wanted)missing=true;
            if(confidence>=70)readings.push(v);
            if(confidence>=78)values.push(v);
            if(vin&&!compact&&pass===0&&rechecks&&values.length){
              // Confirm a segmented first read at a more distinct scale.
              heights.splice(heights.indexOf(76),1);
              heights.splice(1,0,76);
            }
            if(values.length===2)break;
          }
          // Repeated malformed strings followed by only borderline
          // agreement can repeat the very same digit error on two scales.
          const unstable=fill&&!vin&&invalidPlateReads>=3&&peakPlateScore<85;
          if(values.length===2&&!unstable){
            ids[key]=values[0];
            if(fill&&vin&&missingSpecs?.trackRegion===true)ids.directVin=true;
          }
          else if(fill&&vin&&!ids.vin&&draftLines>=2&&!vinConflict&&split<0&&live()){
            const retry=await retryVinLine(worker,bitmap,plan,cell,candidate,live);
            if(!live())return unknown;
            if(retry)ids.vin=retry;
          }
          else if(fill&&!vin&&live()){
            const plate=await readPlateDraft(worker,bitmap,plan,cell,plateReads,live,candidate.length-5);
            if(!live())return unknown;
            if(plate)ids.plate=plate;
          }
          if(fill&&vin&&!ids.vin&&missingSpecs?.readVin===true&&live()){
            const line=await readVinLine(bitmap,plan,cell,vinEvidence,live,ids);
            if(!live())return unknown;
            if(line)ids.vin=line;
            else if(!ids.vinFragments&&missingSpecs.modelYear){
              const restored=await compareYearGlyph(worker,bitmap,plan,cell,vinEvidence,missingSpecs.modelYear,live);
              if(!live())return unknown;
              if(restored){ids.vin=restored;ids.restoredVin=true;}
            }
          }
          if(fill&&plan.localSheet&&ids.vin&&live()){
            if(plan.localSheet.darkGrid){
              if(!vin&&ids.plate&&!ids.restoredVin&&missingSpecs?.readVin===true){
                const value=await readDarkGrid(bitmap,plan.localSheet.darkGrid,live);
                if(!live())return unknown;
                if(value)ids.localSpecs=value;
              }
            }else if(plan.localSheet.nativeGrid){
              if(!vin&&ids.plate&&!ids.restoredVin&&missingSpecs?.readVin===true){
                const seat=await readOffsetGrid(bitmap,plan.localSheet,live);
                if(!live())return unknown;
                if(seat){
                  const code=await compactCodeCandidate(bitmap,plan.localSheet.boxes[3],live);
                  if(!live())return unknown;
                  ids.localSpecs={seatingCapacity:seat,offset:true,...(code?{specManagementNumber:code}:{})};
                }
              }
            }else if(vin)localCode=await readLocalCell(worker,bitmap,plan.localSheet,'specManagementNumber',live,null,trackedCode);
            else if(plan.localSheet.codeOnly){
              if(localCode&&specialCode.test(localCode)&&ids.plate&&!ids.restoredVin&&live())
                ids.localSpecs={specManagementNumber:localCode};
            }else if(localCode&&(!trackedCode?.confirmed||ids.plate&&!ids.restoredVin)){
              const seats=await readLocalCell(worker,bitmap,plan.localSheet,'seatingCapacity',live,null,trackedCode);
              if(seats&&live())ids.localSpecs={specManagementNumber:localCode,seatingCapacity:seats};
              else if(trackedCode?.confirmed&&live())ids.localSpecs={specManagementNumber:localCode};
            }
          }
          // Every saved identifier needs two confirmed reads. Continue after
          // an unreadable plate so a conflicting VIN still wins over unknown.
          if(wanted&&ids[key]===wanted)match=true;
          else if(expected?.[key])missing=true;
        }
        if(fill&&ids.plate&&ids.vin&&live()){
          try{
            const date=readDraftDate(bitmap,plan,canvas,ctx);
            if(date&&live())ids.firstRegistrationDate=date;
            if(draftFormat&&live()&&draftFormatHint(bitmap,plan,canvas,ctx,draftFormat))ids.wideFormatLetter=true;
          }catch{/* Draft hints are optional. Preserve the two confirmed identifiers. */}
        }
        if(fill&&ids.vin&&live()){
          // Only purchase drafts request missing cells. Keep the Korean
          // plate model for 명, then switch back to English for the code.
          if(plan.boxes[3]&&missingSpecs){
            if(missingSpecs.reviewSeat!=null&&missingSpecs.seatingCapacity===false){
              const reviewed=await readLocalCell(worker,bitmap,plan,'seatingCapacity',live,missingSpecs.reviewSeat);
              if(!live())return unknown;
              if(reviewed)(ids.localSpecs??={}).reviewedSeat=reviewed;
            }
            // A higher historical correction rate can request exactly one
            // local comparison. It cannot change a crop or overwrite a value.
            const check=missingSpecs.verifyField;
            if(ids.plate&&!ids.restoredVin&&missingSpecs.reviewSeat==null&&
               missingSpecs.seatingCapacity===false&&missingSpecs.specManagementNumber===false&&
               (check==='seatingCapacity'||check==='specManagementNumber')&&live()){
              if(check==='specManagementNumber')await worker.reinitialize?.(['eng'],1);
              if(!live())return unknown;
              const value=await readLocalCell(worker,bitmap,plan,check,live);
              if(!live())return unknown;
              if(value)ids.regionCheck={field:check,value};
            }
            const first=missingSpecs.specFirst===true&&missingSpecs.specManagementNumber===true&&missingSpecs.seatingCapacity===true;
            const order=first?['specManagementNumber','seatingCapacity']:['seatingCapacity','specManagementNumber'];
            for(const field of order){
              if(missingSpecs[field]!==true||!live())continue;
              if(field==='specManagementNumber')await worker.reinitialize?.(['eng'],1);
              else if(first)await worker.reinitialize?.(['kor'],1);
              if(!live())return unknown;
              const staggered=field==='seatingCapacity'&&ids.plate&&!ids.restoredVin&&missingSpecs.reviewSeat==null?
                {prefer:missingSpecs.preferredMethod}:null;
              const value=await readLocalCell(worker,bitmap,plan,field,live,null,null,staggered);
              if(!live())return unknown;
              if(value){
                (ids.localSpecs??={})[field]=value;
                if(staggered?.method){
                  const {prefer,...details}=staggered;
                  Object.assign(ids.localSpecs,details);
                }
              }
            }
            if(ids.plate&&missingSpecs.fuelType===true&&plan.boxes[3].dividersY?.length===5&&live()){
              await worker.reinitialize?.(['kor'],1);
              if(!live())return unknown;
              const fuel=await readPrintedHybrid(worker,bitmap,plan,live,ids,missingSpecs.fuelType);
              if(!live())return unknown;
              if(fuel)(ids.localSpecs??={}).fuelType=fuel;
            }
          }
        }
        if(fill&&plan.boxes[3]&&missingSpecs?.separateCount===true&&missingSpecs.seatingCapacity===true&&
           !ids.restoredVin&&ids.localSpecs?.seatingCapacity==null&&live()){
          const count=await readSeparatedSeat(bitmap,plan,live);
          if(!live())return unknown;
          if(count)ids.seatHint=count;
        }
        if(fill&&missingSpecs?.trailer===true&&ids.plate&&ids.vin&&!ids.restoredVin&&live()&&
           ids.localSpecs?.seatingCapacity==null&&specialCode.test(ids.localSpecs?.specManagementNumber||'')){
          const sheet=plan.boxes[3]?plan:plan.localSheet;
          if(await trailerSeatMark(bitmap,sheet,live))ids.localSpecs.trailerZero=true;
        }
        if(fill)return ids;
        if(observed&&live())Object.assign(observed,ids);
        return match&&!missing?'match':unknown;
      }finally{bitmap.close();canvas.width=canvas.height=0;}
    };
    try{
      // A language load can emit a worker error before initialization
      // settles. Handle it here instead of throwing into the page.
      const interrupted=new Promise(resolve=>{
        onError=()=>resolve(incomplete());
        // Allow one short grace period on busy devices while the local OCR
        // is still completing passes. A stalled worker, saved-car verification,
        // cancellation and the overall request deadline keep their old limits.
        timer=setTimeout(()=>{
          if(fill&&missingSpecs&&live()&&completed>=2&&Date.now()-lastProgress<6000)
            timer=setTimeout(onError,8000);
          else onError();
        },fill&&missingSpecs?.readVin===true?36000:18000);
        watch=setInterval(()=>{if(!live())resolve(unknown);},180);
      });
      return await Promise.race([read(),interrupted]);
    }catch{return incomplete();}
    finally{
      stopped=true;clearTimeout(timer);clearInterval(watch);
      try{await worker?.terminate();}catch{/* no reusable worker */}
    }
  }
  // Older forms sometimes print all the numeric values several mm above
  // or below the preprinted labels. Measure the recurring ink offset in
  // the numeric columns only, staying inside the approved spec rectangle.
  function offsetNumbers(bitmap,plan,spec,factor){
    const cuts=spec.dividersY;
    if(cuts?.length!==5||spec.rules.length!==15)return null;
    const canvas=document.createElement('canvas');
    const w=canvas.width=Math.floor(spec.width*factor),h=canvas.height=Math.floor(spec.height*factor);
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.scale(factor,factor);
    if(!paint(ctx,bitmap,plan,spec,factor,0,0))return null;
    balance(ctx,w,h,null);
    const img=ctx.getImageData(0,0,w,h),p=img.data;
    const step=(cuts[4]-cuts[0])*factor/4;
    if(step<10||cuts[0]*factor<step*.6||h-cuts[4]*factor<step)return null;
    const cols=[];
    for(let i=0;i<4;i++){
      const rules=spec.rules.filter(r=>r[1]===cuts[i]).sort((a,b)=>a[0]-b[0]);
      if(rules.length!==3)return null;
      for(const left of [0,2]){
        const x=Math.ceil((rules[left][0]+rules[left][2])*factor);
        const end=left===0?Math.floor(rules[1][0]*factor):w;
        if(x<0||end>w||end-x<w*.15||end-x>w*.34)return null;
        cols.push({i,x,end:end-Math.round((end-x)*(left===0 ? .155 : i===2 ? .265 : .22))});
      }
    }
    // A rule crosses almost the entire cell. Only remove a thin band
    // near a measured separator. Subtract the local line intensity so the
    // darker parts of crossing strokes remain visible.
    const gray=(x,y)=>p[(y*w+x)*4+1];
    const band=Math.round(step*.14);
    for(const k of cuts){
      const center=Math.round(k*factor);
      for(let a=0;a<w;a+=Math.ceil(step*2)){
        const b=Math.min(w,a+Math.ceil(step*2));
        let lo=h,hi=-1;
        for(let y=center-band;y<=center+band;y++){
          let dark=0;
          for(let x=a;x<b;x++)if(gray(x,y)<200)dark++;
          if(dark>(b-a)*.6){lo=Math.min(lo,y);hi=y;}
        }
        if(hi<lo||hi-lo>step*.13)continue;
        for(let y=lo-1;y<=hi+1;y++){
          let avg=0;
          for(let x=a;x<b;x++)avg+=gray(x,y);
          avg/=b-a;
          for(let x=a;x<b;x++){
            const j=(y*w+x)*4;
            p[j]=p[j+1]=p[j+2]=255-(avg-gray(x,y))*1.8;
          }
        }
      }
    }
    // Treat the vertical ink distribution as a circle to keep both
    // halves of glyphs straddling the edge together. Require agreement
    // from five of the eight cells before adjusting any crop.
    const shifts=[];
    for(const {i,x,end} of cols){
      const y0=cuts[i]*factor,dy=(cuts[i+1]-cuts[i])*factor;
      let re=0,im=0,total=0;
      for(let y=Math.ceil(y0);y<y0+dy;y++){
        const t=2*Math.PI*((y-y0)/dy-.5);
        let n=0;
        for(let j=x;j<end;j++)if(gray(j,y)<155)n++;
        if(n>(end-x)*.55)continue;
        re+=n*Math.cos(t);im+=n*Math.sin(t);total+=n;
      }
      if(total>dy*dy*.025&&Math.hypot(re,im)>total*.38)
        shifts.push(Math.atan2(im,re)/(2*Math.PI));
    }
    shifts.sort((a,b)=>a-b);
    const shift=shifts[Math.floor(shifts.length/2)];
    if(shifts.filter(d=>Math.abs(d-shift)<.105).length<5||Math.abs(shift)<.25||Math.abs(shift)>.485)return null;
    ctx.putImageData(img,0,0);
    return {canvas,cols,shift,step};
  }

  // A photo stopped before transmission. The table lines decide both where the
  // vehicle cells are and where the owner's cells begin, so one picture fixes it.
  const issues=new WeakMap();
  function advice(file){
    const size=file&&typeof file==='object'&&issues.get(file);
    if(!size)return '';
    return '등록증 표의 선과 개인정보 경계를 확인하지 못해 사진을 전송하지 않았습니다. 등록증을 한 장만 펴 놓고 네 모서리와 표의 선이 모두 보이게, 그림자 없이 다시 찍거나 직접 입력하세요.'+
      (size<1000?' 사진이 작습니다. 화면을 캡처한 것이면 원본 사진을 선택하세요.':'');
  }
  async function compose(file,audit,active){
    const bitmap=await createImageBitmap(file), canvas=document.createElement('canvas');
    try{
      if(!active())return null;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      const plan=locate(bitmap,canvas,ctx,true,!audit);
      if(!active())return null;
      // Kept until a masked crop exists, so any stop below can be explained.
      if(file&&typeof file==='object')issues.set(file,Math.max(bitmap.width,bitmap.height));
      if(!plan)return null;

      // Keep each labelled row intact. Stack with white gutters so Vision
      // cannot read a neighbouring cell from another strip on the same line.
      const {boxes,width,height,scale}=plan;
      // Never send partial tables, ambiguous boundaries or arbitrary
      // manual selections through the stored-document audit bridge.
      const [first,second,third,spec]=boxes;
      const date=first?.date;
      // Recheck the measured identifier cuts independently of the
      // recognition result. Never trust a proposed crop or whole page.
      function separated(row){
        const cell=row?.numberCell;
        return cell&&cell.x>second.x+second.width*.08&&cell.width>second.width*.19&&
          cell.y===row.y&&cell.height===row.height&&cell.x+cell.width<=row.x-4&&
          row.x-(cell.x+cell.width)<width*.02;
      }
      if(!third||boxes.length>4||!date||audit&&!spec||!separated(first)||!separated(third)||
        Math.abs(first.x-third.x)>second.width*.028||
        date.x<second.x+second.width*.37||date.x>first.x||
        date.y+date.height>first.y||first.y+first.height>second.y||
        second.y+second.height>third.y||
        first.x<second.x+second.width*.42||third.x<second.x+second.width*.42||
        spec&&(third.y+third.height>=spec.y||spec.x+spec.width>second.x+second.width*.60)||
        [date,...boxes].some(r=>!(r.x>=0&&r.y>=0&&r.width>0&&r.height>0&&
          r.x+r.width<=width&&r.y+r.height<=height)))return null;
      const strips=[date];
      if(!audit&&first.usageX>first.x+first.width*.45&&first.usageX<first.x+first.width*.8){
        const cut=first.usageX-first.x;
        strips.push({...first,width:cut},{...first,x:first.usageX,width:first.width-cut,
          rules:first.rules.map(([x,...rule])=>[x-cut,...rule])});
      }else strips.push(first);
      strips.push(second,third);
      // Isolate the specification lines in the same request. Keep units
      // beside the values and remove only measured rules, never a fixed
      // fraction of the image. Audits keep their original layout metadata.
      if(spec&&audit)strips.push(spec);
      else if(spec){
        const cuts=[0,...spec.dividersY,spec.height];
        for(let i=1;i<cuts.length;i++){
          const start=cuts[i-1]+(i>1?1:0),end=cuts[i]-(i<cuts.length-1?1:0);
          if(end-start<5)return null;
          const x=spec.rowStarts[i-1],extra=spec.x-x;
          if(x<0||extra<0||extra>width*.02)return null;
          const rules=spec.rules.filter(([,y,,h])=>y<end&&y+h>start)
            .map(([left,y,w,h])=>[left+extra,y-start,w,h]);
          strips.push({specIndex:i-2,codeRow:i===1,x,y:spec.y+start,width:spec.width+extra,height:end-start,map:spec.map,rules});
        }
      }
      const gap=Math.max(8,Math.round(width*.014));
      const w=Math.max(...strips.map(r=>r.width))+gap*2;
      const h=strips.reduce((n,r)=>n+r.height+gap,gap);
      const factor=Math.min(3000/w,3600/h,Math.max(1800/w,1.25/scale));
      canvas.width=Math.ceil(w*factor);canvas.height=Math.ceil(h*factor);
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.scale(factor,factor);
      const shifted=!audit&&spec&&offsetNumbers(bitmap,plan,spec,factor);
      let top=gap,codeRow;
      const layout=[];
      for(const r of strips){
        if(audit)layout.push({...r,top});
        if(r.codeRow)codeRow={top:Math.floor(top*factor),bottom:Math.ceil((top+r.height)*factor),right:Math.ceil((gap+r.width)*factor)};
        if(!paint(ctx,bitmap,plan,r,factor,gap,top))return null;
        if(shifted&&r.specIndex>=0&&r.specIndex<4){
          // Keep labels, units and untouched boxes in their original positions.
          const {cols,canvas:source,shift}=shifted;
          const sy=Math.round((r.y-spec.y+r.height*shift)*factor);
          const sh=Math.round(r.height*factor);
          for(const {i,x,end} of cols)if(i===r.specIndex&&(i===3 || (i===2&&x<source.width/2) || (i===1&&shift>.35))){
            const dx=gap+spec.x-r.x+x/factor;
            ctx.drawImage(source,x,sy,end-x,sh,dx,top,(end-x)/factor,r.height);
          }
        }
        if(r.rules){
          ctx.save();
          ctx.translate(gap,top);
          ctx.beginPath();ctx.rect(0,0,r.width,r.height);ctx.clip();
          for(const rule of r.rules)ctx.fillRect(...rule);
          ctx.restore();
        }
        if(shifted&&r.specIndex===4&&shifted.shift<0){
          // Fuel can be printed across both the upper and left divider.
          // Read its top line from the same verified table, before the
          // vertical divider was removed from the label.
          const {canvas:source,step,shift,cols}=shifted;
          const x=Math.max(cols[6].end,Math.floor(cols[7].x-step*.7));
          const sy=Math.round((r.y-spec.y)*factor+(shift-.15)*step);
          const sh=Math.round(step*.80),dx=gap+spec.x-r.x+x/factor;
          ctx.drawImage(source,x,sy,source.width-x,sh,dx,top,(source.width-x)/factor,sh/factor);
        }
        top+=r.height+gap;
      }
      balance(ctx,canvas.width,canvas.height,codeRow);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.95));
      if(!active()||!blob?.size||blob.size>6*1024*1024)return null;
      if(audit){
        proposed.add(blob);
        layouts.set(blob,{strips:layout,factor,gap});
      }
      if(audit)return {blob};
      masked.add(blob);
      issues.delete(file);
      return {blob,hasSpecs:!!spec,layout:spec?.layout||(spec?.dividersY?.length===5?'legacy':'unknown'),identifiers:(live,format,missing)=>verifyIdentity(file,plan,null,live,null,format,missing),
        verify:(expected,live,observed)=>verifyIdentity(file,plan,expected||{},live,observed)};
    }finally{bitmap.close();canvas.width=canvas.height=0;}
  }
  async function choose(file,{specsOnly=false}={}){
    cancel();
    const ticket=++epoch;
    const bitmap=await createImageBitmap(file);
    if(ticket!==epoch){bitmap.close();return null;}
    const dialog=document.createElement('dialog');
    dialog.id='registration-crop';
    dialog.setAttribute('aria-labelledby','crop-caption');
    dialog.innerHTML=`<h2 id="crop-caption">등록증 분석 영역 확인</h2>
      <p>표의 차량 정보와 제원을 자동 선택합니다. 미리보기에서 개인정보를 확인하세요. 잘못 선택된 경우 다시 선택 후 항목명과 값을 드래그하세요.</p>
      <div class="crop-tools"><button type="button" data-crop="auto">영역 자동 설정</button><button type="button" data-crop="rotate">90° 회전</button><button type="button" data-crop="undo">한 영역 취소</button><button type="button" data-crop="clear">다시 선택</button></div>
      <div class="crop-panes"><canvas aria-label="등록증에서 영역 선택"></canvas>
        <div><strong>Google Vision 전송 미리보기</strong><p aria-live="polite"></p><canvas aria-label="전송할 차량 정보"></canvas></div></div>
      <footer><button type="button" data-crop="cancel">전송 안 함</button><button type="button" data-crop="confirm" disabled>선택 영역만 분석</button></footer>`;
    const [canvas,preview]=dialog.querySelectorAll('canvas'),button=k=>dialog.querySelector('[data-crop="'+k+'"]');
    const src=document.createElement('canvas'),ctx=canvas.getContext('2d'),pctx=preview.getContext('2d');
    const note=dialog.querySelector('[aria-live]');
    let rects=[],origin,rotation=0,busy=false,automatic=false;
    if(specsOnly)button('confirm').textContent='선택 영역 사용';
    const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
    function draw(rect){
      ctx.drawImage(src,0,0);ctx.fillStyle='rgba(18,31,54,.48)';ctx.fillRect(0,0,canvas.width,canvas.height);
      for(const r of rect?[...rects,rect]:rects){
        ctx.drawImage(src,r.x,r.y,r.width,r.height,r.x,r.y,r.width,r.height);
        ctx.strokeStyle='#215cff';ctx.lineWidth=Math.max(2,canvas.width/260);ctx.strokeRect(r.x,r.y,r.width,r.height);
      }
    }
    function paint(){
      draw();
      button('undo').disabled=button('clear').disabled=button('confirm').disabled=rects.length===0;
      note.textContent=rects.length?(automatic?'자동 선택 ':'선택 ')+rects.length+'개 영역 · 소유자, 주소, 차량번호와 차대번호를 제외하세요.':'표 경계를 확인할 수 없습니다. 항목명과 값만 직접 선택하세요.';
      preview.hidden=!rects.length;
      preview.width=preview.height=1;
      if(!rects.length)return;
      const w=Math.max(...rects.map(r=>r.width)), h=rects.reduce((n,r)=>n+r.height+16,0);
      const factor=Math.min(1/scale,3000/w,3600/h);
      preview.width=Math.ceil(w*factor);preview.height=Math.ceil(h*factor);
      pctx.fillStyle='#fff';pctx.fillRect(0,0,preview.width,preview.height);
      const original=document.createElement('canvas');
      original.width=rotation%2?bitmap.height:bitmap.width;original.height=rotation%2?bitmap.width:bitmap.height;
      const context=original.getContext('2d');context.translate(original.width/2, original.height/2);
      context.rotate(rotation*Math.PI/2);context.drawImage(bitmap,-bitmap.width/2,-bitmap.height/2);
      let y=0;
      for(const r of rects){
        pctx.drawImage(original,r.x/scale,r.y/scale,r.width/scale,r.height/scale,0,y,r.width*factor,r.height*factor);
        y+=(r.height+16)*factor;
      }
      original.width=original.height=0;
    }
    function prepare(){
      canvas.width=src.width=Math.round(scale*(rotation%2?bitmap.height:bitmap.width));
      canvas.height=src.height=Math.round(scale*(rotation%2?bitmap.width:bitmap.height));
      const c=src.getContext('2d',{willReadFrequently:true});
      c.fillStyle='#fff';c.fillRect(0,0,src.width,src.height);
      c.translate(src.width/2,src.height/2);c.rotate(rotation*Math.PI/2);c.scale(scale,scale);
      c.drawImage(bitmap,-bitmap.width/2,-bitmap.height/2);
      const raw=c.getImageData(0,0,src.width,src.height).data, data=new Uint8Array(raw.length/4);
      for(let i=0;i<data.length;i++)data[i]=(raw[4*i]+2*raw[4*i+1]+raw[4*i+2])>>2;
      rects=window.SnoteRegistrationRegions.detect({width:src.width,height:src.height,data},{specsOnly});
      automatic=rects.length>0;
      paint();
    }
    function point(e){
      const b=canvas.getBoundingClientRect();
      return [Math.round(Math.max(0,Math.min(1,(e.clientX-b.x)/b.width))*canvas.width),
        Math.round(Math.max(0,Math.min(1,(e.clientY-b.y)/b.height))*canvas.height)];
    }
    function box(e){
      const [x,y]=point(e),[i,j]=origin;
      return {x:Math.min(x,i),y:Math.min(y,j),width:Math.abs(i-x),height:Math.abs(j-y)};
    }
    canvas.onpointerdown=e=>{if(!e.isPrimary||busy||rects.length>=6)return;origin=point(e);canvas.setPointerCapture(e.pointerId);};
    canvas.onpointermove=e=>{if(origin&&e.isPrimary)draw(box(e));};
    canvas.onpointerup=e=>{
      if(!origin||!e.isPrimary)return;
      const r=box(e);origin=null;
      if(r.width>16&&r.height>8&&r.width*r.height<canvas.width*canvas.height*.66){rects.push(r);automatic=false;}
      paint();
    };
    canvas.onpointercancel=()=>{origin=null;paint();};
    button('auto').onclick=()=>{origin=null;prepare();};
    button('rotate').onclick=()=>{rotation=(rotation+1)%4;prepare();};
    button('undo').onclick=()=>{automatic=false;rects.pop();paint();};
    button('clear').onclick=()=>{rects=[];paint();};
    document.body.append(dialog);
    try{
      prepare();
      dialog.showModal();
      return await new Promise(resolve=>{
        cancel=()=>resolve(null);
        button('cancel').onclick=cancel;
        dialog.oncancel=dialog.onclose=cancel;
        button('confirm').onclick=()=>{
          if(busy||!rects.length)return;
          busy=true;button('confirm').disabled=true;
          preview.toBlob(blob=>{
            if(!blob||ticket!==epoch){resolve(null);return;}
            reviewed.add(blob);resolve(blob);
          },'image/jpeg',.95);
        };
      });
    }finally{
      if(ticket===epoch)cancel=()=>{};
      bitmap.close();dialog.close();dialog.remove();
      canvas.width=src.width=preview.width=0;
    }
  }
  window.SnoteRegistrationCrop=Object.freeze({choose,checkDigit:vinDigitAgrees,
    // Geometry only. Local recognition never grants OCR transmission permission.
    layout:blob=>proposed.has(blob)?layouts.get(blob):undefined,
    purchase:(file,active)=>compose(file,false,active),advice,
    masked:blob=>masked.delete(blob),
    async propose(file){
      const ticket=epoch;
      return (await compose(file,true,()=>epoch===ticket))?.blob||null;
    },
    confirmPreview(blob){
      if(!proposed.has(blob))return false;
      proposed.delete(blob);approvedAudit.add(blob);return true;
    },
    consume:blob=>approvedAudit.delete(blob),
    approved:blob=>reviewed.has(blob)||approvedAudit.has(blob),
    cancel(){epoch++;proposed=new WeakSet();approvedAudit=new WeakSet();masked=new WeakSet();cancel();cancel=()=>{};}});
  window.addEventListener('snote:auth-reset',()=>window.SnoteRegistrationCrop.cancel());
})();
