// Source stays on the device. The user reviews the exact composite which will
// go to the existing registration OCR endpoint. Never default to a full scan.
(() => {
  'use strict';
  const reviewed=new WeakSet(),proposed=new WeakSet();
  let cancel=()=>{},epoch=0;
  async function choose(file,{specsOnly=false,analyze=false,suggest=false}={}){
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
    if(analyze)button('confirm').textContent='영역 확인 후 1회 분석';
    else if(specsOnly)button('confirm').textContent='선택 영역 사용';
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
      if(suggest){
        if(!specsOnly||!automatic||rects.length<3)return null;
        const blob=await new Promise(resolve=>preview.toBlob(resolve,'image/jpeg',.95));
        if(ticket!==epoch||!blob?.size)return null;
        proposed.add(blob);
        return blob;
      }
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
    propose:file=>choose(file,{specsOnly:true,suggest:true}),
    confirmPreview(blob){
      if(!proposed.has(blob))return false;
      proposed.delete(blob);reviewed.add(blob);return true;
    },approved:blob=>reviewed.has(blob),cancel(){epoch++;cancel();cancel=()=>{};}});
  window.addEventListener('snote:auth-reset',()=>window.SnoteRegistrationCrop.cancel());
})();
