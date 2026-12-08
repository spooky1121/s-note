/* Metadata-only in-app message alerts. No OS notification, permission prompt,
   message body, contact prefetch or automatic conversation read is involved. */
(()=>{'use strict';
 if(window.SnoteFriendsAlerts)return;
 const bridge=()=>window.snoteFriendsMessagesBridge||window.snoteFriendsBridge;
 const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
 const visible=()=>document.visibilityState!=='hidden'&&!document.hidden;
 const tabId=typeof crypto?.randomUUID==='function'?crypto.randomUUID():String(Math.random()).slice(2);
 let scope=null,api=null,host=null,audio=null,unlocked=false,audioEpoch=0,positionFrame=0,batchTimer=null,lastChime=-Infinity;
 const toasts=new Map(),seen=new Set(),pending=new Map(),nodes=new Set();
 const node=(tag,cls,text)=>{const value=document.createElement(tag);if(cls)value.className=cls;if(text!==undefined)value.textContent=text;return value;};
 function current(context=scope){try{return !!context&&api===bridge()&&api.current(context)===true;}catch{return false;}}
 function viewing(peerId){try{return window.SnoteFriendsMessages?.isViewing?.(peerId)===true;}catch{return false;}}
 function storageKey(kind){return scope?'snote-social-alerts:v1:'+scope.companyId+':'+scope.actorId+':'+kind:null;}
 function stored(key){try{return key?JSON.parse(localStorage.getItem(key)||'null'):null;}catch{return null;}}
 function record(key,value){try{if(!key)return false;localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}}
 function releaseLease(){const key=storageKey('sound'),lease=stored(key);if(lease?.owner===tabId)try{localStorage.removeItem(key);}catch{}}
 function clearOwnedReading(force=false){const key=storageKey('reading'),lease=stored(key);if(lease?.owner===tabId&&(force===true||!viewing(lease.peerId)))try{localStorage.removeItem(key);}catch{}}
 function stopAudio(){audioEpoch++;unlocked=false;for(const item of nodes)try{item.stop?.();item.disconnect?.();}catch{}nodes.clear();const old=audio;audio=null;if(old)try{void old.close().catch(()=>{});}catch{}}
 function remove(peerId){const toast=toasts.get(peerId);if(!toast)return;clearTimeout(toast.timer);toasts.delete(peerId);toast.element.remove();if(!toasts.size&&host)try{host.hidePopover?.();}catch{}}
 function pause(toast){if(!toast||!toast.timer)return;clearTimeout(toast.timer);toast.timer=null;toast.remaining=Math.max(1,toast.remaining-(performance.now()-toast.started));}
 function resume(toast){if(!toast||toast.timer||!visible()||toast.element.matches(':hover')||toast.element.contains(document.activeElement))return;toast.started=performance.now();toast.timer=setTimeout(()=>remove(toast.peerId),toast.remaining);}
 function modalHost(){let parent=null;try{parent=document.activeElement?.closest('dialog:modal')||[...document.querySelectorAll('dialog:modal')].at(-1);}catch{parent=document.activeElement?.closest('dialog[open]')||[...document.querySelectorAll('dialog[open]')].at(-1);}return parent||document.body;}
 function ensureHost(){
  if(!host){host=node('section','snote-friends-alerts');host.id='snote-friends-alerts';host.setAttribute('role','region');host.setAttribute('aria-label','새 메세지 알림');host.setAttribute('popover','manual');}
  const parent=modalHost();if(host.parentNode!==parent)parent.append(host);position();if(toasts.size&&typeof host.showPopover==='function')try{if(!host.matches(':popover-open'))host.showPopover();}catch{}return host;
 }
 function position(){if(!host?.isConnected)return;const vv=window.visualViewport,top=vv?.offsetTop||0,height=vv?.height||innerHeight,width=vv?.width||innerWidth,offsetLeft=vv?.offsetLeft||0,insideTop=Math.min(76,Math.max(12,height-180));host.style.setProperty('--snote-alert-top',(top+insideTop)+'px');host.style.setProperty('--snote-alert-right',Math.max(12,innerWidth-offsetLeft-width+12)+'px');host.style.setProperty('--snote-alert-width',Math.max(180,Math.min(360,width-24))+'px');host.style.setProperty('--snote-alert-height',Math.max(60,height-insideTop-12)+'px');}
 function schedulePosition(){if(positionFrame||!toasts.size)return;positionFrame=requestAnimationFrame(()=>{positionFrame=0;ensureHost();});}
 function reset(){lastChime=-Infinity;clearTimeout(batchTimer);batchTimer=null;pending.clear();seen.clear();for(const peerId of [...toasts.keys()])remove(peerId);releaseLease();clearOwnedReading(true);stopAudio();scope=null;api=null;if(host){host.replaceChildren();host.remove();}}
 function adopt(context){const nextApi=bridge();if(!context||nextApi?.current?.(context)!==true)return false;if(!scope||api!==nextApi||scope.key!==context.key){reset();scope=context;api=nextApi;}return true;}
 function unlock(event){
  if(!event.isTrusted)return;if(!current()){try{if(!adopt(bridge()?.context?.()))return;}catch{return;}}const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;
  const epoch=audioEpoch;try{if(!audio)audio=new Audio();const candidate=audio;void Promise.resolve(candidate.resume()).then(()=>{if(audio===candidate&&audioEpoch===epoch&&current())unlocked=candidate.state==='running';}).catch(()=>{});}catch{}
 }
 function chime(){
  if(!current()||!unlocked||audio?.state!=='running'||Date.now()-lastChime<1400)return false;lastChime=Date.now();
  try{const start=audio.currentTime;for(const [frequency,offset,duration]of [[660,0,.12],[880,.13,.14]]){const tone=audio.createOscillator(),gain=audio.createGain();tone.type='sine';tone.frequency.setValueAtTime(frequency,start+offset);gain.gain.setValueAtTime(0,start+offset);gain.gain.linearRampToValueAtTime(.055,start+offset+.015);gain.gain.exponentialRampToValueAtTime(.0001,start+offset+duration);tone.connect(gain);gain.connect(audio.destination);nodes.add(tone);nodes.add(gain);tone.onended=()=>{nodes.delete(tone);nodes.delete(gain);try{tone.disconnect();gain.disconnect();}catch{}};tone.start(start+offset);tone.stop(start+offset+duration+.02);}return true;}catch{return false;}
 }
 function suppressed(item){clearOwnedReading();const value=stored(storageKey('reading'));return value?.peerId===item.senderId&&value.noticeId===item.id&&Number.isFinite(value.until)&&value.until>Date.now()&&value.until<Date.now()+3000;}
 function show(item){
  if(!current())return;const name=item.senderName.replace(/\s+/g,' ').trim()||'친구',text=name+'님이 메세지를 보냈습니다.';let toast=toasts.get(item.senderId);
  if(toast){toast.text.textContent=text;toast.remaining=6000;pause(toast);toast.remaining=6000;toasts.delete(item.senderId);toasts.set(item.senderId,toast);ensureHost().append(toast.element);resume(toast);return;}
  while(toasts.size>=3)remove(toasts.keys().next().value);
  const element=node('article','snote-friend-alert'),open=node('button','snote-friend-alert-open'),icon=node('span','snote-friend-alert-icon'),textNode=node('span','snote-friend-alert-text',text),close=node('button','snote-friend-alert-close');
  element.setAttribute('role','status');element.setAttribute('aria-live','polite');element.setAttribute('aria-atomic','true');element.dataset.peerId=item.senderId;open.type='button';icon.setAttribute('aria-hidden','true');icon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11.5a7.8 7.8 0 0 1-8 7.5 8.6 8.6 0 0 1-3.2-.6L4 20l1.5-4.3A7.2 7.2 0 0 1 4 11.5 7.8 7.8 0 0 1 12 4a7.8 7.8 0 0 1 8 7.5Z"/><path d="M8 10h8M8 13h5"/></svg>';open.append(icon,textNode);close.type='button';close.setAttribute('aria-label','메세지 알림 닫기');close.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';element.append(open,close);
  const context=scope;open.onclick=()=>{if(!current(context))return;remove(item.senderId);if(typeof window.snoteOpenFriendsMessages==='function')void Promise.resolve(window.snoteOpenFriendsMessages('messages',item.senderId)).catch(()=>{});};close.onclick=()=>remove(item.senderId);
  toast={peerId:item.senderId,element,text:textNode,timer:null,remaining:6000,started:0};element.onmouseenter=()=>pause(toast);element.onmouseleave=()=>resume(toast);element.onfocusin=()=>pause(toast);element.onfocusout=()=>queueMicrotask(()=>resume(toast));toasts.set(item.senderId,toast);ensureHost().append(element);ensureHost();resume(toast);
 }
 async function deliver(context,items){
  if(!current(context))return;const visibleItems=[];
  for(const item of items){if(viewing(item.senderId)){record(storageKey('reading'),{owner:tabId,peerId:item.senderId,noticeId:item.id,until:Date.now()+1500});continue;}visibleItems.push(item);}
  if(!visibleItems.length)return;
  // A short shared-origin lease coalesces simultaneous wake delivery across tabs.
  // It stores only account-scoped metadata; no name or message body is persisted.
  const eligible=unlocked&&audio?.state==='running'&&Date.now()-lastChime>=1400,key=storageKey('sound'),previous=stored(key),now=Date.now(),claim=!previous||!Number.isFinite(previous.until)||previous.until<=now||previous.until>now+3000||previous.owner===tabId;
  let owns=eligible&&claim&&record(key,{owner:tabId,until:now+1500});await new Promise(resolve=>setTimeout(resolve,60));if(!current(context))return;
  const actionable=visibleItems.filter(item=>!viewing(item.senderId)&&!suppressed(item));for(const item of actionable)show(item);
  if(!actionable.length)return;const lease=stored(key);if(owns&&lease?.owner!==tabId)owns=false;if(eligible&&(owns||!key||lease===null))chime();
 }
 function incoming(event){
  const value=event.detail;if(!adopt(value?.context)||!Array.isArray(value.items)||value.items.length>50)return;
  for(const item of value.items){if(!item||!uuid(item.id)||!uuid(item.messageId)||!uuid(item.senderId)||item.senderId===scope.actorId||typeof item.senderName!=='string'||Array.from(item.senderName).length>100||seen.has(item.id))continue;seen.add(item.id);pending.set(item.id,{id:item.id,messageId:item.messageId,senderId:item.senderId,senderName:item.senderName});}
  while(seen.size>2048)seen.delete(seen.values().next().value);if(!pending.size||batchTimer)return;const context=scope;batchTimer=setTimeout(()=>{batchTimer=null;const items=[...pending.values()];pending.clear();void deliver(context,items);},80);
 }
 window.SnoteFriendsAlerts=Object.freeze({reset});
 window.addEventListener('snote:social-summary',event=>{if(event.detail?.reset){if(scope?.key===event.detail.context?.key)reset();return;}adopt(event.detail?.context);});
 window.addEventListener('snote:social-notices',incoming);window.addEventListener('snote:social-notices-reset',event=>{if(!scope||scope.key===event.detail?.context?.key)reset();});window.addEventListener('snote:auth-reset',reset);window.addEventListener('pagehide',reset);
 document.addEventListener('pointerdown',unlock,{capture:true,passive:true});document.addEventListener('keydown',unlock,{capture:true});
 document.addEventListener('focusin',()=>clearOwnedReading(),true);window.addEventListener('blur',()=>clearOwnedReading());
 document.addEventListener('visibilitychange',()=>{if(!current()){reset();return;}for(const toast of toasts.values())if(visible())resume(toast);else pause(toast);});
 document.addEventListener('toggle',event=>{if(event.target?.tagName==='DIALOG'&&toasts.size)schedulePosition();},true);
 window.addEventListener('resize',schedulePosition);window.visualViewport?.addEventListener('resize',schedulePosition);window.visualViewport?.addEventListener('scroll',schedulePosition);
})();
