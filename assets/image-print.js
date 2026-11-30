/* Private image printing. The caller owns the source URL and its access scope. */
(()=>{'use strict';
 if(window.SnoteImagePrint)return;
 function create({kind='image'}={}){
  if(typeof kind!=='string'||!/^[a-z][a-z0-9-]{0,39}$/.test(kind))throw Error('INVALID_IMAGE_PRINT_KIND');
  let active=null,destroyed=false;
  const valid=job=>{try{return !destroyed&&active===job&&job.current()===true;}catch{return false;}};
  const busy=(job,value)=>{try{job.onBusyChange?.(value);}catch{/* A view update must not interrupt cleanup. */}};
  function cancel(){const job=active;if(!job)return;active=null;clearTimeout(job.timer);clearInterval(job.guard);job.cancelLoad?.();job.cancelDecode?.();job.frame.onload=null;if(job.image){job.image.onload=null;job.image.onerror=null;job.image.removeAttribute('src');}window.removeEventListener('afterprint',job.done);job.frame.remove();busy(job,false);}
  async function print({src,isCurrent,title='이미지',alt=title,onBusyChange}={}){
   if(destroyed||active||typeof src!=='string'||!src||typeof isCurrent!=='function')return false;
   let allowed=false;try{allowed=isCurrent()===true;}catch{}if(!allowed)return false;
   const sheet=document.createElement('iframe'),job={frame:sheet,current:isCurrent,onBusyChange};active=job;
   sheet.dataset.snoteImagePrint=kind;sheet.title=String(title||'이미지').slice(0,160)+' 인쇄';sheet.setAttribute('aria-hidden','true');sheet.tabIndex=-1;sheet.style.cssText='position:fixed;left:-10000px;top:0;width:800px;height:1100px;border:0;pointer-events:none';job.done=()=>{if(active===job)cancel();};busy(job,true);
   job.guard=setInterval(()=>{if(active===job&&!valid(job))cancel();},150);
   try{
    const loaded=await new Promise(resolve=>{let settled=false;const finish=value=>{if(settled)return;settled=true;clearTimeout(job.timer);if(job.image){job.image.onload=null;job.image.onerror=null;}resolve(value);};job.cancelLoad=()=>finish(false);job.timer=setTimeout(()=>finish(false),15000);
     sheet.onload=()=>{sheet.onload=null;if(!valid(job)){finish(false);return;}try{const doc=sheet.contentDocument;doc.title=String(title||'이미지').slice(0,160);const image=doc.createElement('img');job.image=image;image.alt=String(alt||title||'이미지').slice(0,160);image.onload=()=>finish(image.naturalWidth>0&&image.naturalHeight>0);image.onerror=()=>finish(false);image.src=src;doc.body.append(image);}catch{finish(false);}};
     sheet.srcdoc='<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>이미지 인쇄</title></head><body></body></html>';document.body.append(sheet);
    });
    if(active!==job)return false;if(!loaded)throw Error('IMAGE_PRINT_LOAD_FAILED');
    if(typeof job.image.decode==='function'){const decoded=await new Promise(resolve=>{let settled=false;const finish=value=>{if(settled)return;settled=true;clearTimeout(job.timer);job.cancelDecode=null;resolve(value);};job.cancelDecode=()=>finish(false);job.timer=setTimeout(()=>finish(false),15000);Promise.resolve().then(()=>job.image.decode()).then(()=>finish(true),()=>finish(false));});if(active!==job)return false;if(!decoded)throw Error('IMAGE_PRINT_DECODE_FAILED');}
    if(!valid(job)||job.image.getAttribute('src')!==src){if(active===job)cancel();return false;}
    const image=job.image,doc=sheet.contentDocument,landscape=image.naturalWidth>image.naturalHeight,w=landscape?277:190,h=landscape?189:276,scale=Math.min(w/image.naturalWidth,h/image.naturalHeight),style=doc.createElement('style');
    style.textContent='@page{size:A4 '+(landscape?'landscape':'portrait')+';margin:10mm}html{margin:0;padding:0}body{box-sizing:border-box;margin:0;padding:0;width:'+w+'mm;height:'+h+'mm;display:flex;align-items:center;justify-content:center;overflow:hidden}img{display:block;flex:none;max-width:100%;max-height:100%;object-fit:contain;print-color-adjust:exact;-webkit-print-color-adjust:exact}';doc.head.append(style);image.style.width=(image.naturalWidth*scale)+'mm';image.style.height=(image.naturalHeight*scale)+'mm';
    sheet.contentWindow.addEventListener('afterprint',job.done,{once:true});window.addEventListener('afterprint',job.done,{once:true});job.timer=setTimeout(job.done,60000);sheet.contentWindow.focus();if(!valid(job)){if(active===job)cancel();return false;}sheet.contentWindow.print();return true;
   }catch(error){const report=valid(job);if(active===job)cancel();if(!report)return false;throw Object.assign(Error('이미지 인쇄를 준비하지 못했습니다.'),{code:'IMAGE_PRINT_FAILED',cause:error});}
  }
  const pagehide=()=>cancel();window.addEventListener('pagehide',pagehide);
  return Object.freeze({print,cancel,active:()=>active!==null,destroy(){if(destroyed)return;cancel();destroyed=true;window.removeEventListener('pagehide',pagehide);}});
 }
 window.SnoteImagePrint=Object.freeze({create});
})();
