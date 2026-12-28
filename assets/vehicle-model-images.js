/* Generation references are display-only. Do not insert them into car or media data. */
(()=>{
 'use strict';
 if(window.SnoteModelImages)return;
 const text=value=>typeof value==='string'?value.replace(/\s+/gu,' ').trim():'';
 function key(car){
  if(!car)return '';
  const ref=car.taxonomyCatalogRef;
  const id=text(ref?.researchId),version=text(ref?.datasetVersion);
  if(ref&&(!/^bravi-[0-9a-f]{24}$/.test(id)||!version))return '';
  const spec={make:text(car.make||ref?.make),family:text(car.group||ref?.group),
   generation:text(car.generation||ref?.model),grade:text(car.grade),subgrade:text(car.subgrade),id,version};
  if(!spec.make||!spec.generation||Object.values(spec).some(s=>s.length>240))return '';
  const value=JSON.stringify(spec);
  return new TextEncoder().encode(value).length<=1800?value:'';
 }

 // Share lookups across desktop/mobile projections and the current page only.
 let session=null;
 const bridge=()=>window.snoteVehicleTaxonomyBridge;
 function reset(){
  if(!session)return;
  for(const resolve of session.queue.values())resolve('');
  session=null;
 }
 function current(s){return s===session&&s.context.key===bridge()?.context?.()?.key;}
 async function flush(s){
  if(!current(s)){for(const resolve of s.queue.values())resolve('');s.queue.clear();return;}
  if(s.running)return;
  s.running=true;
  try{
   while(s.queue.size&&current(s)){
    const work=Array.from(s.queue).slice(0,16);
    for(const [key] of work)s.queue.delete(key);
    const results=new Map();
    let ok=false;
    try{
     const response=await bridge().modelImages(s.context,work.map(([key])=>JSON.parse(key)));
     if(Array.isArray(response)&&current(s)){
      for(const row of response){
       if(!Number.isInteger(row?.idx)||row.idx<0||row.idx>=work.length)continue;
       const data=row.webp;
       if(typeof data==='string'&&data.length<=65536&&/^UklGR[A-Za-z0-9+/]+={0,2}$/.test(data))
        results.set(row.idx,'data:image/webp;base64,'+data);
      }
      ok=true;
     }
    }catch{/* Keep the original placeholder on transient or permission errors. */}
    work.forEach(([k,resolve],i)=>{
     if(!ok)s.cache.delete(k);
     resolve(results.get(i)||'');
    });
    while(s.cache.size>128)s.cache.delete(s.cache.keys().next().value);
   }
  }finally{
   s.running=false;
   if(!current(s)){for(const resolve of s.queue.values())resolve('');s.queue.clear();}
  }
 }
 function lookup(k){
  const context=bridge()?.context?.();
  if(!k||!context?.key||!bridge().modelImages)return Promise.resolve('');
  if(session?.context.key!==context.key){
   reset();session={context,cache:new Map(),queue:new Map(),running:false};
  }
  const s=session;
  if(!s.cache.has(k)){
   s.cache.set(k,new Promise(resolve=>s.queue.set(k,resolve)));
   if(s.queue.size===1&&!s.running)queueMicrotask(()=>flush(s));
  }
  return s.cache.get(k).then(src=>current(s)?src:'');
 }
 function apply(img,k){
  if(!k||!img?.isConnected||img.hasAttribute('data-model-image'))return;
  const before=img.getAttribute('src');
  img.dataset.modelKey=k;
  void lookup(k).then(src=>{
   if(!src||!img.isConnected||img.dataset.modelKey!==k||img.getAttribute('src')!==before)return;
   const oldAlt=img.alt;
   img.onerror=()=>{
    img.onerror=null;
    if(img.getAttribute('src')!==src)return;
    delete img.dataset.modelImage;img.alt=oldAlt;img.removeAttribute('title');img.src=before;
   };
   img.dataset.modelImage='';img.title='차종 기본 이미지';img.alt='차종 기본 이미지 · '+JSON.parse(k).generation;
   img.src=src;
  });
 }
 function scan(host){
  if(!host)return;
  for(const img of host.querySelectorAll('img[data-model-key]:not([data-model-image])'))apply(img,img.dataset.modelKey);
 }
 window.addEventListener('snote:auth-reset',reset);
 window.addEventListener('snote:social-context-changed',event=>{
  if(event.detail?.reason==='ready')scan(document.getElementById('list-screen'));
 });
 window.SnoteModelImages=Object.freeze({key,lookup,scan,apply,reset});
})();
