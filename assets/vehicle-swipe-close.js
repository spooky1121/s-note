/* v2.366: on phones the vehicle drawer closes with Back or a right swipe (no close icon).
   The swipe uses the drawer's own close button, so unsaved-change prompts stay the same. */
(()=>{
 'use strict';
 if(window.SnoteVehicleSwipeClose)return;
 const media=matchMedia('(max-width: 760px)'),DISTANCE=96,SPEED=.55,SLOP=10;
 const SKIP='input,textarea,select,[contenteditable="true"],[role="slider"],.design-vehicle-tabs,.photo-grid,.vehicle-media-grid,[data-snote-no-swipe]';
 let drag=null;const touches=new Set();
 function frame(){return document.querySelector('#vehicle-overlay.open .vehicle-detail-frame');}
 function reset(node,animate){
  if(!node)return;node.removeAttribute('data-snote-swiping');
  if(animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches){node.setAttribute('data-snote-swipe-return','');node.style.transform='';setTimeout(()=>node.removeAttribute('data-snote-swipe-return'),260);}
  else node.style.transform='';
 }
 // Any area that scrolls sideways keeps horizontal gestures for itself, even at its left edge.
 function scrollsSideways(target,stop){for(let n=target;n&&n!==stop;n=n.parentElement){if(n.scrollWidth>n.clientWidth+1&&/(auto|scroll)/.test(getComputedStyle(n).overflowX))return true;}return false;}
 function start(event){
  if(event.pointerType==='touch')touches.add(event.pointerId);
  // A second finger (pinch zoom) cancels any swipe in progress and never starts one.
  if(touches.size>1){if(drag){const node=drag.node;drag=null;reset(node,true);}return;}
  if(!media.matches||event.pointerType!=='touch'||!event.isPrimary)return;
  const node=frame();if(!node||!node.contains(event.target)||event.target.closest(SKIP)||scrollsSideways(event.target,node))return;
  if(document.querySelector('dialog[open]'))return;
  drag={node,id:event.pointerId,x:event.clientX,y:event.clientY,t:event.timeStamp,dx:0,active:false};
 }
 function move(event){
  if(!drag||event.pointerId!==drag.id)return;
  if(touches.size>1){const node=drag.node;drag=null;reset(node,true);return;}
  const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
  if(!drag.active){
   if(Math.abs(dx)<SLOP&&Math.abs(dy)<SLOP)return;
   if(dx<=0||Math.abs(dy)*1.4>Math.abs(dx)){drag=null;return;}
   drag.active=true;drag.node.setAttribute('data-snote-swiping','');
  }
  drag.dx=Math.max(0,dx);drag.node.style.transform=`translateX(${drag.dx}px)`;
  if(event.cancelable)event.preventDefault();
 }
 function end(event){
  touches.delete(event.pointerId);
  if(!drag||event.pointerId!==drag.id)return;
  const {node,dx,active,t}=drag;drag=null;
  if(!active)return;
  const fast=dx/Math.max(1,event.timeStamp-t)>SPEED&&dx>40;
  if(event.type==='pointerup'&&(dx>DISTANCE||fast)){
   const close=node.querySelector(':scope>button.detail-close');
   node.removeAttribute('data-snote-swiping');
   if(close&&!close.disabled)close.click();
   // If closing was held (e.g. an unsaved-change prompt), bring the drawer back.
   requestAnimationFrame(()=>{if(node.closest('#vehicle-overlay.open'))reset(node,true);else node.style.transform='';});
  }else reset(node,true);
 }
 addEventListener('pointerdown',start,{capture:true,passive:true});
 addEventListener('pointermove',move,{capture:true,passive:false});
 addEventListener('pointerup',end,{capture:true});
 addEventListener('pointercancel',end,{capture:true});
 window.SnoteVehicleSwipeClose={active:()=>!!drag?.active};
})();
