/* One personal wake stream and counts-only refresh serve both profile badges and
   the lazy friends/chat UI. Message bodies are read only by an open UI session. */
(()=>{'use strict';
 if(window.SnoteFriendsRealtime)return;
 const bridge=()=>window.snoteFriendsMessagesBridge||window.snoteFriendsBridge;
 let active=null,suspended=false,checkQueued=false;
 const visible=()=>!suspended&&document.visibilityState!=='hidden'&&!document.hidden;
 const online=()=>navigator.onLine!==false;
 function context(){try{return bridge()?.context?.()||null;}catch{return null;}}
 function valid(state){try{return !!state&&active===state&&state.bridge===bridge()&&state.bridge.current(state.context)===true;}catch{return false;}}
 function publish(state,incomingCount,unreadCount,reset=false){
  window.dispatchEvent(new CustomEvent('snote:social-summary',{detail:{context:state?.context||null,incomingCount,unreadCount,reset}}));
 }
 function notify(state,reason){for(const listener of [...state.listeners])try{listener({reason});}catch{/* A UI callback does not control synchronization. */}}
 function reset(reason='reset'){
  const state=active;if(!state)return;active=null;clearTimeout(state.timer);clearInterval(state.poll);
  try{state.unwatch?.();}catch{}notify(state,'reset');state.listeners.clear();publish(state,0,0,true);
 }
 function queue(state,reason='wake'){
  if(!valid(state)){if(active===state)reset('context');return;}
  state.dirty=true;state.reasons.add(reason);
  if(!visible()||!online()||state.job||state.timer)return;
  state.timer=setTimeout(()=>{state.timer=null;void refresh(state);},100);
 }
 async function refresh(state){
  if(!valid(state)||!visible()||!online()||state.job||!state.dirty)return;
  state.dirty=false;const reasons=[...state.reasons];state.reasons.clear();
  const reason=reasons.find(value=>value!=='initial');if(reason)notify(state,reason);
  // Set the job before calling the bridge, including a synchronous test adapter.
  const job=Promise.resolve().then(()=>{if(!valid(state)||!visible()||!online())return null;return state.bridge.summary(state.context);});state.job=job;
  try{
   const value=await job;if(!valid(state))return;
   if(!visible()||!online()){state.dirty=true;return;}
   if(value?.actorId!==state.context.actorId||value?.companyId!==state.context.companyId||!Number.isSafeInteger(value.incomingCount)||value.incomingCount<0||!Number.isSafeInteger(value.unreadCount)||value.unreadCount<0)return;
   if(state.incomingCount!==value.incomingCount||state.unreadCount!==value.unreadCount){state.incomingCount=value.incomingCount;state.unreadCount=value.unreadCount;publish(state,value.incomingCount,value.unreadCount);}
  }catch{/* Preserve the last acknowledged counts until a visible wake/retry. */}
  finally{if(state.job===job)state.job=null;if(valid(state)&&state.dirty)queue(state,'wake');}
 }
 function start(value){
  const api=bridge(),state={bridge:api,context:value,listeners:new Set(),timer:null,poll:null,job:null,unwatch:null,dirty:false,reasons:new Set(),subscribed:false,incomingCount:null,unreadCount:null};active=state;
  try{state.unwatch=api.watch(value,()=>queue(state,'wake'),status=>{if(!valid(state))return;if(status==='SUBSCRIBED'){if(state.subscribed)queue(state,'reconnect');state.subscribed=true;}});}catch{/* Counts still have a bounded visible-page fallback. */}
  state.poll=setInterval(()=>{if(!valid(state)){if(active===state)reset('context');return;}if(visible()&&online())queue(state,'poll');},30000);
  queue(state,'initial');return state;
 }
 function check(){
  checkQueued=false;const next=context();if(active&&(!valid(active)||!next||next.key!==active.context.key))reset('context');
  if(!active&&next&&visible())start(next);return active;
 }
 function scheduleCheck(){if(checkQueued)return;checkQueued=true;queueMicrotask(check);}
 function subscribe(expected,callback){
  if(typeof callback!=='function')return()=>{};const state=check();
  if(!state||state.context.key!==expected?.key||state.bridge.current(expected)!==true){queueMicrotask(()=>callback({reason:'reset'}));return()=>{};}
  state.listeners.add(callback);let subscribed=true;return()=>{if(!subscribed)return;subscribed=false;state.listeners.delete(callback);};
 }
 function invalidate(expected,reason='mutation'){const state=check();if(state&&state.context.key===expected?.key&&state.bridge.current(expected)===true)queue(state,reason);}
 window.SnoteFriendsRealtime=Object.freeze({subscribe,invalidate,reset,refresh:()=>{const state=check();if(state)queue(state,'visible');}});
 window.addEventListener('snote:social-context-changed',()=>{reset('context');scheduleCheck();});
 window.addEventListener('snote:auth-reset',()=>reset('auth'));
 window.addEventListener('online',()=>{const state=check();if(state)queue(state,'reconnect');});
 window.addEventListener('offline',()=>{if(active){clearTimeout(active.timer);active.timer=null;}});
 document.addEventListener('visibilitychange',()=>{if(!visible())return;const state=check();if(state)queue(state,'visible');});
 window.addEventListener('pagehide',()=>{suspended=true;reset('pagehide');});
 window.addEventListener('pageshow',()=>{suspended=false;const state=check();if(state)queue(state,'visible');});
 // Identity checking carries no private payload and catches role/member changes
 // made by an existing controller without a full authentication transition.
 setInterval(check,1000);scheduleCheck();
})();
