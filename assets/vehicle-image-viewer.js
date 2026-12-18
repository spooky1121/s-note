/* Presentation only; callers retain media scope, permissions and downloads. */
(()=>{'use strict';
 if(window.SnoteVehicleImageViewer)return;
 const overlay=document.getElementById('zoom-overlay'),frame=document.getElementById('zoom-image-frame'),picture=document.getElementById('zoom-image'),status=document.getElementById('zoom-status'),downloadButton=document.getElementById('zoom-download'),closeButton=document.getElementById('zoom-close'),shareButton=document.getElementById('zoom-share'),printButton=document.getElementById('zoom-print');
 if(!overlay||!frame||!picture||!status||!downloadButton||!closeButton||!shareButton)return;
 let session=null;
 const reduced=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 function current(s){try{return session===s&&s.isCurrent()===true;}catch{return false;}}
 function sourceBox(source){const el=source instanceof Element?(source.matches('img')?source:source.querySelector('img')||source):null;if(!el)return null;const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&r.right>0&&r.bottom>0&&r.left<innerWidth&&r.top<innerHeight?{left:r.left,top:r.top,width:r.width,height:r.height}:null;}
 function originNode(s){if(s.origin?.isConnected&&sourceBox(s.origin))return s.origin;try{const origin=s.resolveOrigin?.();if(origin?.isConnected&&sourceBox(origin))return origin;}catch{}if(s.mediaId)for(const el of document.querySelectorAll('#vehicle-overlay [data-snote-media-id]'))if(el.dataset.snoteMediaId===s.mediaId&&sourceBox(el))return el;return null;}
 function canShare(s){try{return !!s.ready&&!s.closing&&current(s)&&typeof s.share?.open==='function'&&s.share.current()===true;}catch{return false;}}
 function shareControl(s){const available=canShare(s);if(shareButton.hidden===available)shareButton.hidden=!available;shareButton.disabled=!available;}
 function canPrint(s){return !!s?.printable&&!!s.ready&&!s.closing&&current(s)&&picture.getAttribute('src')===s.src;}
 function printControl(s){if(!printButton)return;const label=(s?.printable?s.printLabel:'차량 서류')+' 인쇄';if(printButton.getAttribute('aria-label')!==label){printButton.setAttribute('aria-label',label);printButton.title=label;}const available=canPrint(s);printButton.hidden=!available;printButton.disabled=!available||!!s.printJob;printButton.setAttribute('aria-busy',String(!!s.printJob));}
 function controls(s){shareControl(s);printControl(s);}
 function clearPrint(s){const job=s.printJob;if(!job)return;s.printJob=null;clearTimeout(job.timer);job.cancelLoad?.();job.frame.onload=null;job.image?.removeAttribute('src');job.frame.contentWindow?.removeEventListener('afterprint',job.done);job.frame.remove();window.removeEventListener('afterprint',job.done);if(session===s)printControl(s);}
 function fit(s){if(session!==s)return;const css=getComputedStyle(overlay),width=Math.max(1,overlay.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight)),height=Math.max(1,overlay.clientHeight-parseFloat(css.paddingTop)-parseFloat(css.paddingBottom));
  if(!s.ready){frame.style.width=Math.min(360,width)+'px';frame.style.height=Math.min(180,height)+'px';return;}
  const scale=Math.min(Math.min(1440,width)/picture.naturalWidth,height/picture.naturalHeight);frame.style.width=Math.max(1,picture.naturalWidth*scale)+'px';frame.style.height=Math.max(1,picture.naturalHeight*scale)+'px';
 }
 function invalidate(s){if(session!==s)return;window.closeZoom?.({restoreFocus:false});if(session===s)close({restoreFocus:false});}
 function failure(s){if(!current(s)){invalidate(s);return false;}s.ready=false;clearPrint(s);picture.hidden=true;picture.removeAttribute('src');downloadButton.disabled=true;controls(s);overlay.setAttribute('aria-busy','false');overlay.dataset.imageState='error';status.hidden=false;status.textContent='이미지를 불러오지 못했습니다.';fit(s);return false;}
 function dispose(s,{restoreFocus=true}={},completed=false){if(session!==s)return false;const target=originNode(s)||s.returnFocus;session=null;clearInterval(s.guard);clearPrint(s);s.cancelLoad?.();s.animation?.cancel();s.backdrop?.cancel();if(s.drawer?.isConnected)s.drawer.inert=s.wasInert;
  overlay.classList.remove('open');overlay.setAttribute('aria-hidden','true');overlay.setAttribute('aria-busy','false');delete overlay.dataset.imageState;picture.hidden=true;picture.removeAttribute('src');s.src='';picture.alt='선택한 차량 이미지 크게 보기';status.hidden=true;status.textContent='';downloadButton.disabled=true;downloadButton.hidden=false;shareButton.hidden=true;shareButton.disabled=true;
  if(printButton){printButton.hidden=true;printButton.disabled=true;printButton.setAttribute('aria-busy','false');}frame.style.removeProperty('width');frame.style.removeProperty('height');
  if(restoreFocus){if(target?.isConnected&&target.getClientRects().length&&!target.closest('[inert]'))target.focus({preventScroll:true});else if(s.drawer?.classList.contains('open'))s.drawer.querySelector('.detail-close')?.focus({preventScroll:true});}
  const resolve=s.resolveClose;s.resolveClose=null;resolve?.(completed);return true;
 }
 function close({restoreFocus=true,animate=false}={}){const s=session;if(!s)return Promise.resolve(true);
  if(s.closing&&animate)return s.closeTask;
  if(!animate||!s.ready||!current(s)||reduced()||typeof frame.animate!=='function'){dispose(s,{restoreFocus});return Promise.resolve(true);}
  const start={transform:getComputedStyle(frame).transform,opacity:getComputedStyle(frame).opacity};s.animation?.cancel();
  const target=sourceBox(originNode(s)),box=frame.getBoundingClientRect(),end=target?'translate('+(target.left-box.left)+'px,'+(target.top-box.top)+'px) scale('+(target.width/box.width)+','+(target.height/box.height)+')':'scale(.96)';
  s.closing=true;clearPrint(s);overlay.dataset.imageState='closing';downloadButton.disabled=true;controls(s);s.closeTask=new Promise(resolve=>{s.resolveClose=resolve;});
  s.animation=frame.animate([start,{transform:end,opacity:0}],{duration:220,easing:'cubic-bezier(.3,0,.25,1)',fill:'forwards'});
  s.backdrop=overlay.animate([{opacity:1},{opacity:0}],{duration:220,easing:'ease-out',fill:'forwards'});s.backdrop.finished.catch(()=>{});
  s.animation.finished.then(()=>{if(session!==s)return;if(!current(s)){invalidate(s);return;}dispose(s,{restoreFocus},true);},()=>{if(session===s)dispose(s,{restoreFocus});});
  return s.closeTask;
 }
 function open({src,origin=null,resolveOrigin=null,isCurrent,download,share=null,printable=false,printKind='registration',alt='선택한 차량 이미지 크게 보기'}={}){
  const returning=origin instanceof HTMLElement?origin:document.activeElement,from=sourceBox(origin||document.activeElement);close({restoreFocus:false});
  if(typeof src!=='string'||!src||typeof isCurrent!=='function')return Promise.resolve(false);
  const original=origin instanceof Element?origin:document.activeElement,s={src,isCurrent,download,share,printable:printable===true,printKind:printKind==='intake'?'intake':printKind==='inspection'?'inspection':'registration',printLabel:printKind==='intake'?(typeof alt==='string'&&alt.trim()?alt.trim().slice(0,80):'고객 제출 이미지'):printKind==='inspection'?'성능·상태점검기록부':'자동차등록증',from,origin:original,resolveOrigin,mediaId:original?.closest?.('[data-snote-media-id]')?.dataset.snoteMediaId,returnFocus:returning,ready:false,animation:null,drawer:document.getElementById('vehicle-overlay')};session=s;
  s.wasInert=!!s.drawer?.inert;if(!current(s)){close({restoreFocus:false});return Promise.resolve(false);}if(s.drawer)s.drawer.inert=true;
  downloadButton.hidden=typeof download!=='function';overlay.classList.add('open');overlay.setAttribute('aria-hidden','false');overlay.setAttribute('aria-busy','true');overlay.dataset.imageState='loading';picture.alt=alt;picture.hidden=true;status.hidden=false;status.textContent='이미지를 불러오는 중입니다.';downloadButton.disabled=true;controls(s);fit(s);closeButton.focus({preventScroll:true});
  s.guard=setInterval(()=>{if(session!==s)return;if(!current(s))invalidate(s);else if(!s.closing)controls(s);},200);
  const loaded=new Promise(resolve=>{let settled=false;const finish=value=>{if(settled)return;settled=true;clearTimeout(timer);picture.removeEventListener('load',onLoad);picture.removeEventListener('error',onError);resolve(value);},onLoad=()=>finish(picture.naturalWidth>0&&picture.naturalHeight>0),onError=()=>finish(false),timer=setTimeout(()=>finish(false),15000);s.cancelLoad=()=>finish(false);picture.addEventListener('load',onLoad);picture.addEventListener('error',onError);picture.src=src;if(picture.complete&&picture.naturalWidth>0)queueMicrotask(onLoad);});
  return(async()=>{if(!await loaded){if(session===s)return failure(s);return false;}if(!current(s)){invalidate(s);return false;}
   try{if(typeof picture.decode==='function')await picture.decode();}catch{if(session===s)return failure(s);return false;}
   if(!current(s)||picture.getAttribute('src')!==s.src){invalidate(s);return false;}
   s.ready=true;fit(s);picture.hidden=false;status.hidden=true;status.textContent='';downloadButton.disabled=false;controls(s);overlay.setAttribute('aria-busy','false');overlay.dataset.imageState='ready';
   if(!reduced()&&typeof frame.animate==='function'){const box=frame.getBoundingClientRect(),start=s.from?{transform:'translate('+(s.from.left-box.left)+'px,'+(s.from.top-box.top)+'px) scale('+(s.from.width/box.width)+','+(s.from.height/box.height)+')',opacity:.55}:{transform:'scale(.96)',opacity:0};s.animation=frame.animate([start,{transform:'none',opacity:1}],{duration:280,easing:'cubic-bezier(.2,.75,.25,1)',fill:'none'});s.animation.finished.catch(()=>{});}
   return true;
  })();
 }
 function download(){const s=session;if(!s?.ready||s.closing||!current(s))return false;try{s.download?.();return true;}catch{window.toast?.('이미지를 저장하지 못했습니다. 다시 시도해 주세요.');return false;}}
 async function print(){const s=session;if(!canPrint(s)||s.printJob)return false;
  const sheet=document.createElement('iframe'),job={frame:sheet};s.printJob=job;printControl(s);sheet.dataset.snoteVehiclePrint=s.printKind;sheet.title=s.printLabel+' 인쇄';sheet.setAttribute('aria-hidden','true');sheet.tabIndex=-1;sheet.style.cssText='position:fixed;left:-10000px;top:0;width:800px;height:1100px;border:0;pointer-events:none';job.done=()=>{if(s.printJob!==job)return;clearPrint(s);if(canPrint(s)&&printButton)printButton.focus({preventScroll:true});};
  try{
   const loaded=await new Promise(resolve=>{let settled=false;const finish=value=>{if(settled)return;settled=true;clearTimeout(job.timer);if(job.image){job.image.onload=null;job.image.onerror=null;}resolve(value);};job.cancelLoad=()=>finish(false);job.timer=setTimeout(()=>finish(false),15000);
    sheet.onload=()=>{sheet.onload=null;if(!canPrint(s)||s.printJob!==job){finish(false);return;}try{const doc=sheet.contentDocument,landscape=picture.naturalWidth>picture.naturalHeight,w=landscape?297:210,h=landscape?210:297,style=doc.createElement('style');
     style.textContent='@page{size:A4 '+(landscape?'landscape':'portrait')+';margin:0}html{margin:0;padding:0}body{box-sizing:border-box;margin:0;padding:0;width:'+w+'mm;height:'+h+'mm;display:flex;align-items:center;justify-content:center;overflow:hidden}img{display:block;flex:none;max-width:100%;max-height:100%;object-fit:'+(s.printKind==='intake'?'contain':'fill')+';print-color-adjust:exact;-webkit-print-color-adjust:exact}';doc.head.append(style);doc.title='';
     const image=doc.createElement('img');job.image=image;image.alt=s.printLabel;image.style.width=w+'mm';image.style.height=h+'mm';image.onload=()=>finish(image.naturalWidth>0&&image.naturalHeight>0);image.onerror=()=>finish(false);image.src=s.src;doc.body.append(image);}catch{finish(false);}
    };sheet.srcdoc='<!doctype html><html lang="ko"><head><meta charset="utf-8"><title></title></head><body></body></html>';document.body.append(sheet);
   });
   if(s.printJob!==job)return false;if(!loaded)throw Error('IMAGE_LOAD_FAILED');if(typeof job.image.decode==='function')await job.image.decode();
   if(!canPrint(s)||s.printJob!==job||job.image.getAttribute('src')!==s.src){clearPrint(s);return false;}
   sheet.contentWindow.addEventListener('afterprint',job.done,{once:true});window.addEventListener('afterprint',job.done,{once:true});job.timer=setTimeout(job.done,60000);sheet.contentWindow.focus();if(!canPrint(s)||s.printJob!==job){clearPrint(s);return false;}sheet.contentWindow.print();return true;
  }catch{clearPrint(s);if(canPrint(s))window.toast?.(s.printLabel+' 인쇄를 준비하지 못했습니다. 다시 시도해 주세요.');return false;}
 }
 async function share(){const s=session,dialog=document.getElementById('snote-document-mms');if(!canShare(s)||dialog?.open)return false;const action=s.share;const closed=await window.closeZoom?.({animate:true,restoreFocus:false});if(closed!==true||session!==null)return false;try{if(action.current()!==true)return false;}catch{return false;}const restore=()=>{try{if(session||action.current()!==true)return;const target=originNode(s)||s.drawer?.querySelector('.detail-close');if(target?.isConnected&&target.getClientRects().length&&!target.closest('[inert]'))target.focus({preventScroll:true});}catch{}};dialog?.addEventListener('close',restore,{once:true});try{await action.open();if(!dialog?.open){dialog?.removeEventListener('close',restore);restore();}return true;}catch{if(!dialog?.open){dialog?.removeEventListener('close',restore);restore();}window.toast?.('서류 공유를 열지 못했습니다. 다시 시도해 주세요.');return false;}}
 const resize=()=>{const s=session;if(!s)return;if(!current(s)){invalidate(s);return;}if(s.closing){window.closeZoom?.();return;}s.animation?.cancel();fit(s);};window.addEventListener('resize',resize);window.visualViewport?.addEventListener('resize',resize);
 document.addEventListener('keydown',event=>{if(!session)return;if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();window.closeZoom?.({animate:true});return;}if(event.key!=='Tab')return;const buttons=[printButton,shareButton,downloadButton,closeButton].filter(b=>b&&!b.disabled&&!b.hidden),at=buttons.indexOf(document.activeElement);if(at<0||!event.shiftKey&&at===buttons.length-1||event.shiftKey&&at===0){event.preventDefault();buttons[event.shiftKey?buttons.length-1:0]?.focus();}},true);
 window.addEventListener('pagehide',()=>{if(session)window.closeZoom?.({restoreFocus:false});});
 window.SnoteVehicleImageViewer=Object.freeze({open,close,download,share,print,active:()=>session!==null});
})();
