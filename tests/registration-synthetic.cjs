'use strict';
const assert=require('node:assert/strict');
async function attach(p,kind,scene,canvasOnly=false){
 return p.evaluate(async ({kind,scene,canvasOnly})=>{
   const c=document.createElement('canvas'),rotate=kind==='sideways';
   c.width=rotate?1344:960;c.height=rotate?960:1344;
   const g=c.getContext('2d');
   g.fillStyle='white';g.fillRect(0,0,c.width,c.height);
   if(rotate){g.translate(672,480);g.rotate(Math.PI/2+.082);g.translate(-480,-672);}
   if(kind==='inverted'){g.translate(c.width,c.height);g.rotate(Math.PI);}
   if(kind!=='blank'){
     function table(top,span,rows){
       // Keep the rules about a pixel wide after shrinking a page onto the desk.
       const rule=scene?2:1;
       g.fillStyle='black';
       for(let i=0;i<=rows.length;i++){
         g.fillRect(80,top+i*32,span+rule,rule);
         if(i<rows.length)for(const r of [0,...rows[i],1])g.fillRect(80+Math.round(span*r),top+i*32,rule,32);
       }
     }
     const additional=kind==='usage-row';
     table(172,800,[[.16,.50,.66,.8,.89],[.16,.50,.66,.85],[.16,.50,.66],...(additional?[[.16]]:[]),[.06,.16,.5,.66],[.06,.16]]);
     table(452,400,[[.30],...Array(5).fill([.27,.50,.76])]);
     g.font='14px sans-serif';
     for(const [x,y,s] of [[615,193,'중형 승용'],[800,193,'자가용'],[216,225,'Model Y Long Range'],
       [615,225,'003'],[772,225,'2025'],[615,257,'3D3'],[87,472,'제원관리번호'],[87,633,'연료'],[200,633,'전기']])g.fillText(s,x,y);
     // Red sentinels in the owner, address and adjacent inspection cells.
     g.fillStyle='red';for(const [x,y] of [[220,275],[220,307],[486,455]])g.fillRect(x,y,110,16);
     if(additional)g.fillRect(220,339,110,16);
     // Audit examines the same layout but excludes both vehicle identifiers.
     g.fillStyle='blue';for(const y of [178,242])g.fillRect(215,y,90,16);
     if(rotate){
       const shade=g.createLinearGradient(0,0,960,0);
       shade.addColorStop(0,'rgba(0,0,0,.48)');shade.addColorStop(1,'rgba(0,0,0,0)');
       g.fillStyle=shade;g.fillRect(0,0,960,1344);
     }
   }
   if(scene){
     const desk=document.createElement('canvas');desk.width=1800;desk.height=1300;
     const surface=desk.getContext('2d');
     surface.fillStyle=scene==='white'?'white':'#463a34';surface.fillRect(0,0,desk.width,desk.height);
     // A larger blank sheet competes with the off-centre registration.
     if(scene==='pair')surface.drawImage(c,100,160,600,840);
     else if(scene!=='empty'){
       surface.fillStyle='white';surface.fillRect(80,100,680,952);
     }
     surface.translate(1280,760);
     surface.rotate((scene==='landscape'?93:scene==='white'?-17:3)*Math.PI/180);
     surface.drawImage(c,-300,-420,600,840);
     const blob=await new Promise(r=>desk.toBlob(r));
     window.syntheticDocument=new File([blob],'desk.png',{type:'image/png'});
     return;
   }
   if(canvasOnly){
     window.syntheticDocument=await new Promise(r=>c.toBlob(r));
     return window.syntheticDocument.size;
   }
   const dt=new DataTransfer(),blob=await new Promise(r=>c.toBlob(r));
   dt.items.add(new File([blob],'synthetic.png',{type:'image/png'}));
   const file=document.querySelector('#purchase-doc input');file.files=dt.files;file.dispatchEvent(new Event('change'));
   window.syntheticDocument=blob;
   return blob.size;
 },{kind,scene,canvasOnly});
}
async function checkCrops(p,scene,data){
  const pixels=await p.evaluate(async data=>{
    async function sample(blob){
      const image=await createImageBitmap(blob);
      const c=document.createElement('canvas');c.width=image.width;c.height=image.height;
      const g=c.getContext('2d');g.drawImage(image,0,0);image.close();
      const rgba=g.getImageData(0,0,c.width,c.height).data;
      let ink=0,red=0,blue=0;
      for(let i=0;i<rgba.length;i+=4){
        if(rgba[i]<130)ink++;
        if(rgba[i]>rgba[i+1]+90&&rgba[i]>rgba[i+2]+90)red++;
        if(rgba[i+2]>rgba[i]+90&&rgba[i+2]>rgba[i+1]+90)blue++;
      }
      return {ink,red,blue};
    }
    const file=window.syntheticDocument;
    const purchase=data?new Blob([Uint8Array.from(atob(data),v=>v.charCodeAt(0))])
      :(await SnoteRegistrationCrop.purchase(file,()=>true))?.blob;
    const crop=await SnoteRegistrationCrop.propose(file);
    const approved=SnoteRegistrationCrop.approved(crop);
    return {purchase:purchase?await sample(purchase):null,audit:crop?await sample(crop):null,approved};
  },data);
  if(scene==='pair'||scene==='empty'){
    assert.equal(pixels.purchase,null,scene+' purchase');assert.equal(pixels.audit,null,scene+' audit');
    return;
  }
  assert(pixels.purchase&&pixels.audit,'Expected both crops for '+scene);
  for(const part of [pixels.purchase,pixels.audit]){
    assert(part.ink>300);assert.equal(part.red,0,'No owner/address/inspection marks sent to OCR');
  }
  assert.equal(pixels.purchase.blue,0);assert.equal(pixels.audit.blue,0);assert.equal(pixels.approved,false);
}
module.exports={attach,checkCrops};
