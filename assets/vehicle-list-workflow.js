/* One private list-position snapshot. Filters and application data stay with the list. */
(function(root,factory){'use strict';const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.SnoteVehicleListWorkflow=api;})(typeof window==='object'?window:globalThis,function(root){
 'use strict';
 function create(options={}){
  const host=options.window||root,document=options.document||host.document,frames=new Set();let saved=null,epoch=0,restoring=0;
  const finite=value=>typeof value==='number'&&Number.isFinite(value)?value:0;
  const rootFor=value=>value||document?.getElementById?.('list-screen');
  const connected=node=>!!node&&node.isConnected===true&&(!node.ownerDocument||node.ownerDocument===document);
  const inside=(parent,node)=>connected(node)&&(parent===node||parent.contains?.(node)===true);
  const scope=value=>typeof value==='string'&&value.length>0&&value.length<=8192;
  function visible(node){
   if(!connected(node)||node.hidden)return false;
   try{const box=node.getBoundingClientRect(),style=host.getComputedStyle?.(node);return box.width>0&&box.height>0&&node.getClientRects().length>0&&style?.display!=='none'&&!['hidden','collapse'].includes(style?.visibility);}catch{return false;}
  }
  function anchorFor(screen,carId,preferred){
   const matches=node=>inside(screen,node)&&node.getAttribute?.('data-registration-car-id')===carId&&visible(node);
   const near=preferred?.closest?.('[data-registration-car-id]');if(matches(near))return near;
   const matchesAll=Array.from(screen.querySelectorAll?.('[data-registration-car-id]')||[]).filter(matches),height=finite(host.innerHeight)||finite(document?.documentElement?.clientHeight);
   return matchesAll.find(node=>{const rect=node.getBoundingClientRect();return rect.bottom>0&&rect.top<height;})||matchesAll[0]||null;
  }
  function cancelFrames(){for(const frame of frames){if(frame.id!==null){if(frame.timer)host.clearTimeout?.(frame.id);else host.cancelAnimationFrame?.(frame.id);}frame.resolve(false);}frames.clear();}
  function reset(){epoch++;restoring++;saved=null;cancelFrames();}
  function capture(value={}){
   reset();if(!value||typeof value!=='object')return false;const screen=rootFor(value.root),carId=typeof value.carId==='number'&&Number.isFinite(value.carId)?String(value.carId):value.carId;
   if(!scope(value.key)||!scope(value.fingerprint)||typeof carId!=='string'||!carId||carId.length>2048||!connected(screen))return false;
   const trigger=inside(screen,value.trigger)&&visible(value.trigger)?value.trigger:inside(screen,document?.activeElement)&&visible(document.activeElement)?document.activeElement:null;
   const anchor=anchorFor(screen,carId,trigger),box=anchor?.getBoundingClientRect(),positions=[],seen=new Set();
   for(const start of [anchor?.parentElement,screen])for(let node=start,depth=0;node&&depth++<100;node=node.parentElement){
    if(seen.has(node))continue;seen.add(node);if(!connected(node)||node===document?.scrollingElement)continue;
    positions.push({node,left:finite(node.scrollLeft),top:finite(node.scrollTop)});
   }
   saved={epoch,key:value.key,fingerprint:value.fingerprint,root:screen,carId,anchor,trigger:trigger||anchor,positions,left:finite(host.scrollX??host.pageXOffset),top:finite(host.scrollY??host.pageYOffset),box:box?{left:finite(box.left),top:finite(box.top)}:null};return true;
  }
  function slot(check){return new Promise(resolve=>{
   if(!check()){resolve(false);return;}const frame={id:null,timer:false,resolve};frames.add(frame);
   const done=()=>{if(!frames.delete(frame))return;resolve(check());};
   try{if(typeof host.requestAnimationFrame==='function')frame.id=host.requestAnimationFrame(done);else if(typeof host.setTimeout==='function'){frame.timer=true;frame.id=host.setTimeout(done,0);}else{frames.delete(frame);resolve(false);}}catch{frames.delete(frame);resolve(false);}
  });}
  function scrollWindow(left,top){host.scrollTo?.({left,top,behavior:'instant'});}
  function ancestors(node){const result=[];for(let parent=node?.parentElement,depth=0;parent&&depth++<100;parent=parent.parentElement)if(connected(parent)&&parent!==document?.scrollingElement)result.push(parent);return result;}
  function scrollable(node,axis){
   let style;try{style=host.getComputedStyle?.(node);}catch{return false;}
   const overflow=axis==='top'?style?.overflowY:style?.overflowX;
   return /^(?:auto|scroll|overlay)$/.test(overflow||'')&&(axis==='top'?finite(node.scrollHeight)>finite(node.clientHeight)+1:finite(node.scrollWidth)>finite(node.clientWidth)+1);
  }
  function align(anchor,box,check){
   for(const axis of ['top','left']){
    const property=axis==='top'?'scrollTop':'scrollLeft';
    for(const node of ancestors(anchor)){
     if(!check())return false;const delta=finite(anchor.getBoundingClientRect()[axis])-box[axis];if(Math.abs(delta)<1)break;
     if(scrollable(node,axis)){node[property]=finite(node[property])+delta;if(!check())return false;}
    }
    if(!check())return false;const delta=finite(anchor.getBoundingClientRect()[axis])-box[axis];
    if(Math.abs(delta)>=1){scrollWindow(finite(host.scrollX??host.pageXOffset)+(axis==='left'?delta:0),finite(host.scrollY??host.pageYOffset)+(axis==='top'?delta:0));if(!check())return false;}
   }return true;
  }
  function focus(node,check){
   if(!node||typeof node.focus!=='function'||!check())return;
   const add=node.tabIndex<0&&!node.hasAttribute?.('tabindex');
   try{if(add)node.setAttribute?.('tabindex','-1');if(check())node.focus({preventScroll:true});}catch{/* Scroll restoration remains useful when a browser refuses focus. */}finally{if(add)node.removeAttribute?.('tabindex');}
  }
  async function restore(value={}){
   if(!value||typeof value!=='object')return false;
   const snapshot=saved,screen=rootFor(value.root),attempt=++restoring;
   const check=()=>{try{return saved===snapshot&&!!snapshot&&epoch===snapshot.epoch&&restoring===attempt&&value.key===snapshot.key&&value.fingerprint===snapshot.fingerprint&&screen===snapshot.root&&connected(screen)&&(value.current===undefined||typeof value.current==='function'&&value.current()===true);}catch{return false;}};
   if(!check()||!await slot(check)||!check()||!await slot(check)||!check())return false;
   for(const position of snapshot.positions){if(!check())return false;if(connected(position.node)){position.node.scrollLeft=position.left;if(!check())return false;position.node.scrollTop=position.top;}}
   if(!check())return false;scrollWindow(snapshot.left,snapshot.top);if(!check())return false;
   const anchor=anchorFor(screen,snapshot.carId,snapshot.anchor);if(anchor&&snapshot.box&&!align(anchor,snapshot.box,check))return false;
   const target=inside(screen,snapshot.trigger)&&visible(snapshot.trigger)?snapshot.trigger:anchor;
   focus(target,check);if(!check())return false;saved=null;epoch++;cancelFrames();return true;
  }
  if(options.listen===true){host.addEventListener?.('snote:auth-reset',reset);host.addEventListener?.('snote:route-changed',reset);}
  return Object.freeze({capture,restore,reset});
 }
 const api=create({listen:true});return Object.freeze({capture:api.capture,restore:api.restore,reset:api.reset,create});
});
