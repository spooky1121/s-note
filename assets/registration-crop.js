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
  function locate(bitmap,canvas,ctx,specsOnly){
    function read({width,height,cx,cy,tilt}){
      const scale=Math.min(1,1600/Math.max(width,height));
      canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.save();ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(-tilt);
      ctx.drawImage(bitmap,-cx*scale,-cy*scale,bitmap.width*scale,bitmap.height*scale);
      ctx.restore();
      const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data,data=new Uint8Array(rgba.length/4);
      for(let i=0;i<data.length;i++)data[i]=(rgba[i*4]+rgba[i*4+1]*2+rgba[i*4+2])>>2;
      return {image:{width:canvas.width,height:canvas.height,data},scale,cx,cy,tilt};
    }
    function check({image,scale,cx,cy,tilt}){
      const plan=SnoteRegistrationRegions.plan(image,{specsOnly});
      return plan&&{...plan,scale,cx,cy,angle:plan.angle-tilt};
    }
    const {width,height}=bitmap;
    const scene=read({width,height,cx:width/2,cy:height/2,tilt:0});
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
      if(original)return original;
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
      if(!found||whole?.boxes.length===4&&Math.cos(found.angle-whole.angle)>.995)return whole;
    }
    return found;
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
  // Recheck the two neighbouring groups and a single uncertain glyph.
  // A divided reading can confirm an existing candidate, never replace it.
  async function recheckVin(worker,canvas,symbols,live){
    if(symbols?.length!==17)return;
    const weak=symbols.reduce((worst,s,i)=>s.confidence<symbols[worst].confidence?i:worst,0);
    if(weak<1||weak>15||symbols.some(s=>!s.bbox||!Number.isFinite(s.confidence))||symbols[weak].confidence>=85||symbols.filter(s=>s.confidence<78).length>4)return;
    const boundaries=[0,weak,weak+1,17];
    const w=canvas.width,h=canvas.height;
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
        const {data}=await worker.recognize(piece);
        const part=data.text.trim().replace(/\s/g,'');
        if(part.length!==boundaries[i+1]-boundaries[i])confidence=0;
        text+=part;
        confidence=Math.min(confidence,data.confidence);
      }
      return {text,confidence};
    }finally{piece.width=piece.height=0;}
  }
  // Read only the two identifier cells locally. Return only independently repeated values.
  async function verifyIdentity(file,plan,expected,active,observed){
    const fill=expected===null, unknown=fill?{}:'unknown', ids={};
    if(!active()||!fill&&!expected?.vin&&!expected?.plate)return unknown;
    const clean=(k,text)=>String(text||'').normalize('NFKC').trim().toUpperCase()
      .replace(k==='plate'?/[.\s·-]/g:/\s/g,'');
    let worker,timer,stopped=false,watch,onError;
    const live=()=>!stopped&&active();
    // A confirmed VIN can still be offered as a draft if loading the Korean
    // model fails. A partial read must never authorize a save or attachment.
    const incomplete=()=>fill&&live()&&ids.vin?{vin:ids.vin}:unknown;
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
      let match=false,missing=false;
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
          const alphabet='ABCDEFGHJKLMNPRSTUVWXYZ0123456789';
          await worker.setParameters({tessedit_pageseg_mode:lib.PSM?.SINGLE_LINE||'7',
            tessedit_char_whitelist:vin?alphabet:''});
          // Tiny rows lose the distinction between 5 and S when enlarged.
          // Try two smaller, horizontally shifted readings before the original.
          const normal=compact?[34,38,40,52,48,56,64,80,96,36]:[48,56,64,80,96,40,36];
          const heights=vin?[...normal,60,76,52,72,80,84,62,78,86]:[105,132,88,64,48,40,80];
          let candidate='',nearLength=0,rechecks=0,split=-1;
          const balanced=new Set();
          for(const [pass,height] of heights.entries()){
            if(!live())return unknown;
            // Reserve extra retries for consistent readings. Two separate
            // high-confidence passes are still required to return any VIN.
            const strong=vin&&pass>=normal.length;
            // Stronger contrast can separate joined strokes. A partial
            // string may trigger retries but can never count as a match.
            if(strong&&nearLength<2)break;
            if(vin&&!strong&&pass>=(compact?7:3)&&(!candidate||!values.length&&readings.length<2))continue;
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
            if(!paint(ctx,bitmap,plan,cell,scale,8,8))return unknown;
            // A dark VIN cell against the white margin can be mistaken
            // for an extra letter on the final, lower-resolution pass.
            if(adjust&&(!compact||pass!==2))balance(ctx,canvas.width,canvas.height,null,compact&&pass<2?1:strong?2.4:undefined);
            let result=await worker.recognize(canvas);
            if(!live())return unknown;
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
            if(!zc77Valid(key,v))continue;
            if(wanted&&v!==wanted)return 'mismatch';
            if(vin&&candidate&&v!==candidate)break;
            let confidence=result.data.confidence;
            if(vin&&confidence<78&&rechecks<4){
              const pieces=await recheckVin(worker,canvas,result.data.symbols,live);
              if(!live())return unknown;
              if(pieces){
                rechecks++;
                const joined=clean(key,pieces.text);
                if(zc77Valid(key,joined)&&joined!==v){
                  if(wanted)return 'mismatch';
                  break;
                }
                if(joined===v)confidence=Math.max(confidence,pieces.confidence);
              }
            }
            candidate=v;
            if(!wanted&&values.length&&values[0]!==v){values.length=0;break;}
            if(!wanted)missing=true;
            if(confidence>=70)readings.push(v);
            if(confidence>=78)values.push(v);
            if(values.length===2)break;
          }
          if(values.length===2)ids[key]=values[0];
          // Every saved identifier needs two confirmed reads. Continue after
          // an unreadable plate so a conflicting VIN still wins over unknown.
          if(wanted&&ids[key]===wanted)match=true;
          else if(expected?.[key])missing=true;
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
        timer=setTimeout(onError,18000);
        watch=setInterval(()=>{if(!live())resolve(unknown);},180);
      });
      return await Promise.race([read(),interrupted]);
    }catch{return incomplete();}
    finally{
      stopped=true;clearTimeout(timer);clearInterval(watch);
      try{await worker?.terminate();}catch{/* no reusable worker */}
    }
  }
  async function compose(file,audit,active){
    const bitmap=await createImageBitmap(file), canvas=document.createElement('canvas');
    try{
      if(!active())return null;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      const plan=locate(bitmap,canvas,ctx,true);
      if(!plan||!active())return null;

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
          strips.push({codeRow:i===1,x,y:spec.y+start,width:spec.width+extra,height:end-start,map:spec.map,rules});
        }
      }
      const gap=Math.max(8,Math.round(width*.014));
      const w=Math.max(...strips.map(r=>r.width))+gap*2;
      const h=strips.reduce((n,r)=>n+r.height+gap,gap);
      const factor=Math.min(3000/w,3600/h,Math.max(1800/w,1.25/scale));
      canvas.width=Math.ceil(w*factor);canvas.height=Math.ceil(h*factor);
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.scale(factor,factor);
      let top=gap,codeRow;
      const layout=[];
      for(const r of strips){
        if(audit)layout.push({...r,top});
        if(r.codeRow)codeRow={top:Math.floor(top*factor),bottom:Math.ceil((top+r.height)*factor),right:Math.ceil((gap+r.width)*factor)};
        if(!paint(ctx,bitmap,plan,r,factor,gap,top))return null;
        if(r.rules){
          ctx.save();
          ctx.translate(gap,top);
          ctx.beginPath();ctx.rect(0,0,r.width,r.height);ctx.clip();
          for(const rule of r.rules)ctx.fillRect(...rule);
          ctx.restore();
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
      return {blob,hasSpecs:!!spec,identifiers:live=>verifyIdentity(file,plan,null,live),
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
  window.SnoteRegistrationCrop=Object.freeze({choose,
    // Geometry only. Local recognition never grants OCR transmission permission.
    layout:blob=>proposed.has(blob)?layouts.get(blob):undefined,
    purchase:(file,active)=>compose(file,false,active),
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
