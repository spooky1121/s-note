// Only cropped vehicle cells go to OCR. A purchase scan and an admin audit
// have separate permissions: audit crops exclude both identifiers and must
// still be reviewed. Never fall back to sending a full scan.
(() => {
  'use strict';
  const reviewed=new WeakSet(),layouts=new WeakMap();
  let proposed=new WeakSet(),approvedAudit=new WeakSet();
  let cancel=()=>{},epoch=0;
  // Estimate paper brightness in small tiles. Keep anti-aliased character
  // edges and colour, including when one side of a photo is in shadow.
  function balance(ctx,w,h){
    const frame=ctx.getImageData(0,0,w,h), pixels=frame.data;
    const step=Math.round(w/48), hist=new Uint32Array(256);
    for(let y=0;y<h;y+=step)for(let x=0;x<w;x+=step){
      const bottom=Math.min(h,y+step),right=Math.min(w,x+step);
      hist.fill(0);
      for(let j=y;j<bottom;j++)for(let i=x;i<right;i++){
        const p=(j*w+i)*4;
        hist[(pixels[p]+2*pixels[p+1]+pixels[p+2])>>2]++;
      }
      let paper=0,remaining=(bottom-y)*(right-x)*.70;
      while(paper<255&&(remaining-=hist[paper])>0)paper++;
      const gain=255/Math.max(100,paper);
      for(let j=y;j<bottom;j++)for(let i=x;i<right;i++){
        const p=(j*w+i)*4;
        for(let k=p;k<p+3;k++)pixels[k]=(pixels[k]*gain-155)*1.23+155;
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
    return found||(visiblePaper&&frames.length===1?check(scene):null);
  }
  async function compose(file,specsOnly,active){
    const bitmap=await createImageBitmap(file), canvas=document.createElement('canvas');
    try{
      if(!active())return null;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      const plan=locate(bitmap,canvas,ctx,specsOnly);
      if(!plan||!active())return null;

      // Keep each labelled row intact. Stack with white gutters so Vision
      // cannot read a neighbouring cell from another strip on the same line.
      const {boxes,width,height,angle,scale,cx,cy}=plan;
      // Never send partial tables, ambiguous boundaries or arbitrary
      // manual selections through the stored-document audit bridge.
      if(specsOnly){
        const [first,second,third,spec]=boxes;
        if(boxes.length!==4||!first.date||first.date.x!==first.x||
          first.date.y+first.date.height>first.y||first.y+first.height>second.y||
          second.y+second.height>third.y||third.y+third.height>=spec.y||
          first.x<second.x+second.width*.42||third.x<second.x+second.width*.42||
          spec.x+spec.width>second.x+second.width*.52||
          [first.date,...boxes].some(r=>!(r.x>=0&&r.y>=0&&r.width>0&&r.height>0&&
            r.x+r.width<=width&&r.y+r.height<=height)))return null;
      }
      const strips=boxes[0].date?[boxes[0].date,...boxes]:boxes;
      const gap=Math.max(8,Math.round(width*.014));
      const w=Math.max(...strips.map(r=>r.width))+gap*2;
      const h=strips.reduce((n,r)=>n+r.height+gap,gap);
      const factor=Math.min(3000/w,3600/h,Math.max(1800/w,1.25/scale));
      canvas.width=Math.ceil(w*factor);canvas.height=Math.ceil(h*factor);
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.scale(factor,factor);
      let top=gap;
      const layout=[];
      for(const r of strips){
        if(specsOnly)layout.push({...r,top});
        ctx.save();
        ctx.beginPath();ctx.rect(gap,top,r.width,r.height);ctx.clip();
        ctx.translate(gap-r.x+width/2,top-r.y+height/2);
        ctx.rotate(angle);
        ctx.drawImage(bitmap,-cx*scale,-cy*scale,bitmap.width*scale,bitmap.height*scale);
        ctx.restore();
        if(r.rules){
          ctx.save();
          ctx.translate(gap,top);
          ctx.beginPath();ctx.rect(0,0,r.width,r.height);ctx.clip();
          for(const rule of r.rules)ctx.fillRect(...rule);
          ctx.restore();
        }
        top+=r.height+gap;
      }
      balance(ctx,canvas.width,canvas.height);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.95));
      if(!active()||!blob?.size||blob.size>6*1024*1024)return null;
      if(specsOnly){
        proposed.add(blob);
        layouts.set(blob,{strips:layout,factor,gap});
      }
      return {blob,hasSpecs:boxes.length===4};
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
    cancel(){epoch++;proposed=new WeakSet();approvedAudit=new WeakSet();cancel();cancel=()=>{};}});
  window.addEventListener('snote:auth-reset',()=>window.SnoteRegistrationCrop.cancel());
})();
