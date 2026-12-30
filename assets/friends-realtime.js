/* One personal wake stream serves profile counts and metadata-only new-message
   notices. Private contact/history bodies remain owned by an open friends UI. */
(()=>{'use strict';
 if(window.SnoteFriendsRealtime)return;
 const bridge=()=>window.snoteFriendsMessagesBridge||window.snoteFriendsBridge;
 let active=null,suspended=false,checkQueued=false;
 const visible=()=>!suspended&&document.visibilityState!=='hidden'&&!document.hidden;
 const online=()=>navigator.onLine!==false;
 function context(){try{return bridge()?.context?.()||null;}catch{return null;}}
 function valid(state){try{return !!state&&active===state&&state.bridge===bridge()&&state.bridge.current(state.context)===true;}catch{return false;}}
 function publish(state,incomingCount,unreadCount,reset=false){window.dispatchEvent(new CustomEvent('snote:social-summary',{detail:{context:state?.context||null,incomingCount,unreadCount,reset}}));}
 function notify(state,reason){for(const listener of [...state.listeners])try{listener({reason});}catch{/* UI callbacks do not control synchronization. */}}
 function reset(reason='reset'){
  const state=active;if(!state)return;active=null;clearTimeout(state.timer);clearTimeout(state.poll);
  try{state.unwatch?.();}catch{}notify(state,'reset');state.listeners.clear();state.seen.clear();state.noticeCursor=null;publish(state,0,0,true);
  window.dispatchEvent(new CustomEvent('snote:social-notices-reset',{detail:{context:state.context,reason}}));
 }
 function canRead(state){return valid(state)&&online()&&(visible()&&state.dirty&&!state.countJob||state.noticeDirty&&!state.noticeJob&&typeof state.bridge.notices==='function'&&(visible()||state.backgroundNotice));}
 function schedule(state){if(!canRead(state)||state.timer)return;state.timer=setTimeout(()=>{state.timer=null;void refresh(state);},100);}
 function queue(state,reason='wake',{backgroundNotice=false}={}){
  if(!valid(state)){if(active===state)reset('context');return;}
  if(reason!=='notice-page'){state.dirty=true;state.reasons.add(reason);}state.noticeDirty=typeof state.bridge.notices==='function';
  // Only a genuine server wake can start one hidden metadata request. Hidden
  // timers, counts, UI invalidations and full message/history reads stay idle.
  state.backgroundNotice=state.backgroundNotice||backgroundNotice;schedule(state);
 }
 // A healthy channel needs no timer-driven network reads. When only a
 // single request fails, retry just that stream, without reopening the UI.
 function fallback(state){
  if(!valid(state)||!visible()||!online()||state.subscribed&&!state.countFailed&&!state.noticeFailed){
   clearTimeout(state.poll);state.poll=null;return;
  }
  if(state.poll!==null)return;
  state.poll=setTimeout(()=>{
   state.poll=null;
   if(!valid(state)||!visible()||!online())return;
   if(!state.subscribed){
    if(state.retryWatch)watch(state);
    queue(state,'poll');
   }else{
    if(state.countFailed&&!state.countJob)state.dirty=true;
    if(state.noticeFailed&&!state.noticeJob)state.noticeDirty=true;
    schedule(state);
   }
   fallback(state);
  },30000);
 }
 async function readNotices(state){
  const baseline=!state.noticesReady,cursor=state.noticeCursor,value=await state.bridge.notices(state.context,{cursor,baseline});if(!valid(state)||!online())return;
  if(value?.actorId!==state.context.actorId||value?.companyId!==state.context.companyId||!Array.isArray(value.items)||value.items.length>50||typeof value.hasMore!=='boolean'||value.cursor!==null&&typeof value.cursor!=='string'||value.hasMore&&value.cursor===cursor)return;
  if(baseline){if(value.items.length||value.hasMore)return;state.noticeCursor=value.cursor;state.noticesReady=true;return true;}
  state.noticeCursor=value.cursor;const fresh=[];
  for(const item of value.items){if(state.seen.has(item.id))continue;state.seen.add(item.id);fresh.push({id:item.id,messageId:item.messageId,senderId:item.senderId,senderName:item.senderName,seq:item.seq,createdAt:item.createdAt});}
  while(state.seen.size>2048)state.seen.delete(state.seen.values().next().value);
  if(fresh.length)window.dispatchEvent(new CustomEvent('snote:social-notices',{detail:{context:state.context,items:fresh}}));
  if(value.hasMore)state.noticeDirty=true;
  return true;
 }
 function refresh(state){
  if(!canRead(state))return;
  state.started=true;
  const counts=visible()&&state.dirty&&!state.countJob,notices=typeof state.bridge.notices==='function'&&state.noticeDirty&&!state.noticeJob&&(visible()||state.backgroundNotice);
  if(counts){
   state.dirty=false;const reasons=[...state.reasons];state.reasons.clear();const reason=reasons.find(value=>value!=='initial');if(reason)notify(state,reason);
   const job=Promise.resolve().then(async()=>{
    if(!valid(state)||!visible()||!online()){state.dirty=true;return;}
    const value=await state.bridge.summary(state.context);
    if(!valid(state))return;
    if(!visible()||!online()){state.dirty=true;return;}
    if(value?.actorId!==state.context.actorId||value?.companyId!==state.context.companyId||!Number.isSafeInteger(value.incomingCount)||value.incomingCount<0||!Number.isSafeInteger(value.unreadCount)||value.unreadCount<0){state.countFailed=true;return;}
    state.countFailed=false;
    if(state.incomingCount!==value.incomingCount||state.unreadCount!==value.unreadCount){
     state.incomingCount=value.incomingCount;state.unreadCount=value.unreadCount;
     publish(state,value.incomingCount,value.unreadCount);
    }
   }).catch(()=>{state.countFailed=true;}).finally(()=>{state.countJob=null;fallback(state);schedule(state);});
   state.countJob=job;
  }
  if(notices){
   state.noticeDirty=false;state.backgroundNotice=false;
   const job=Promise.resolve().then(async()=>{
    if(valid(state)&&online())state.noticeFailed=!(await readNotices(state));
   }).catch(error=>{
    state.noticeFailed=true;
    if(valid(state)&&error?.code==='INVALID_CURSOR'&&state.noticesReady){
     state.noticesReady=false;state.noticeCursor=null;state.noticeDirty=true;state.seen.clear();
    }
   }).finally(()=>{state.noticeJob=null;fallback(state);schedule(state);});
   state.noticeJob=job;
  }
 }
 function watch(state){
  const generation=++state.watchId,current=()=>state.watchId===generation&&valid(state);
  try{state.unwatch?.();}catch{}
  state.unwatch=null;state.retryWatch=false;
  try{
   state.unwatch=state.bridge.watch(state.context,()=>{
    if(current())queue(state,'wake',{backgroundNotice:true});
   },status=>{
    if(!current())return;
    state.subscribed=status==='SUBSCRIBED';
    // The client rejoins transiently interrupted channels itself. CLOSED is terminal.
    state.retryWatch=status==='CLOSED';
    // If the initial request already started, catch events that might have
    // been committed between that snapshot and subscription acknowledgement.
    if(state.subscribed&&state.started)queue(state,'reconnect');
    fallback(state);
   });
  }catch{state.subscribed=false;state.retryWatch=true;}
 }
 function start(value){
  const state={bridge:bridge(),context:value,listeners:new Set(),timer:null,poll:null,countJob:null,noticeJob:null,
   unwatch:null,watchId:0,retryWatch:false,started:false,subscribed:false,countFailed:false,noticeFailed:false,
   dirty:false,reasons:new Set(),incomingCount:null,unreadCount:null,noticeDirty:false,backgroundNotice:false,noticesReady:false,noticeCursor:null,seen:new Set()};
  active=state;watch(state);fallback(state);queue(state,'initial');return state;
 }
 function check(){checkQueued=false;const next=context();if(active&&(!valid(active)||!next||next.key!==active.context.key))reset('context');if(!active&&next&&visible())start(next);return active;}
 function scheduleCheck(){if(checkQueued)return;checkQueued=true;queueMicrotask(check);}
 function subscribe(expected,callback){if(typeof callback!=='function')return()=>{};const state=check();if(!state||state.context.key!==expected?.key||state.bridge.current(expected)!==true){queueMicrotask(()=>callback({reason:'reset'}));return()=>{};}state.listeners.add(callback);let subscribed=true;return()=>{if(!subscribed)return;subscribed=false;state.listeners.delete(callback);};}
 function invalidate(expected,reason='mutation'){const state=check();if(state&&state.context.key===expected?.key&&state.bridge.current(expected)===true)queue(state,reason);}
 window.SnoteFriendsRealtime=Object.freeze({subscribe,invalidate,reset,refresh:()=>{const state=check();if(state)queue(state,'visible');}});
 window.addEventListener('snote:social-context-changed',()=>{reset('context');scheduleCheck();});window.addEventListener('snote:auth-reset',()=>reset('auth'));
 window.addEventListener('online',()=>{const state=check();if(state){queue(state,'reconnect');fallback(state);}});
 window.addEventListener('offline',()=>{if(active){clearTimeout(active.timer);active.timer=null;clearTimeout(active.poll);active.poll=null;}});
 document.addEventListener('visibilitychange',()=>{if(!visible()){if(active)fallback(active);return;}const state=check();if(state){queue(state,'visible');fallback(state);}});
 window.addEventListener('pagehide',()=>{suspended=true;reset('pagehide');});window.addEventListener('pageshow',()=>{suspended=false;const state=check();if(state)queue(state,'visible');});
 setInterval(check,1000);scheduleCheck();
})();
