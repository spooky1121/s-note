/* Use the browser's photo chooser in the initiating tap; uploads validate files separately. */
(()=>{'use strict';
 if(window.SnotePhotoPicker)return;
 const media=matchMedia('(max-width:760px), (pointer:coarse)'),originals=new WeakMap();
 const file=input=>input instanceof HTMLInputElement&&input.type==='file';
 function imageOnly(input){
  if(!file(input))return false;
  const types=(input.getAttribute('accept')||'').split(',').map(value=>value.trim()).filter(Boolean);
  return types.length>0&&types.every(value=>/^image\/(?:\*|[a-z0-9.+-]+)$/i.test(value)||/^\.(?:jpe?g|png|webp|gif|bmp|avif|heic|heif|tiff?|svg)$/i.test(value));
 }
 function configure(input){
  if(!file(input))return;
  let prior=originals.get(input);
  if(!media.matches){
   originals.delete(input);
   if(prior&&input.getAttribute('accept')==='image/*'&&!input.hasAttribute('capture')){
    if(prior.accept===null)input.removeAttribute('accept');else input.setAttribute('accept',prior.accept);
    if(prior.capture!==null)input.setAttribute('capture',prior.capture);
   }
   return;
  }
  if(!imageOnly(input)){originals.delete(input);return;}
  if(!prior){prior={accept:input.getAttribute('accept'),capture:input.getAttribute('capture')};originals.set(input,prior);}
  else{
   if(input.getAttribute('accept')!=='image/*')prior.accept=input.getAttribute('accept');
   if(input.hasAttribute('capture'))prior.capture=input.getAttribute('capture');
  }
  if(input.getAttribute('accept')!=='image/*')input.setAttribute('accept','image/*');
  if(input.hasAttribute('capture'))input.removeAttribute('capture');
 }
 function scan(root=document){
  if(file(root))configure(root);
  for(const input of root.querySelectorAll?.('input[type="file"]')||[])configure(input);
 }
 function open(input){
  if(typeof input==='string')input=document.getElementById(input);
  if(!file(input)||input.disabled||!input.isConnected)return false;
  configure(input);
  if(media.matches&&imageOnly(input)&&typeof input.showPicker==='function'){
   try{input.showPicker();return true;}catch{/* Older browsers and embedded views retain the normal file input path. */}
  }
  try{input.click();return true;}catch{return false;}
 }
 // Existing click handlers keep their permission checks and native user activation.
 document.addEventListener('click',event=>{if(file(event.target))configure(event.target);},true);
 const observer=new MutationObserver(records=>{
  for(const record of records){
   if(record.type==='attributes')configure(record.target);
   else for(const child of record.addedNodes)if(child.nodeType===1)scan(child);
  }
 });
 observer.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['accept','capture','type']});
 if(media.addEventListener)media.addEventListener('change',()=>scan());else media.addListener(()=>scan());
 window.SnotePhotoPicker=Object.freeze({open,refresh:scan});scan();
})();
