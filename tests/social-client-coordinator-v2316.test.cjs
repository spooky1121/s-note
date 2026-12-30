'use strict';
// Counts-only coordinator with deterministic timers and synthetic wake channels.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../assets/friends-realtime.js'),'utf8');
const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
class DetailEvent extends Event{constructor(type,{detail}={}){super(type);this.detail=detail;}}
function fixture({autoSubscribe=true,throwWatch=false}={}){
 const w=new EventTarget(),d=new EventTarget(),timers=new Map(),events=[],reads=[],sockets=[];let clock=0,id=0;
 d.hidden=false;d.visibilityState='visible';w.document=d;w.navigator={onLine:true};w.ctx={key:'session-A',actorId:'actor-A',companyId:'company-A'};w.counts={incomingCount:1,unreadCount:2};w.hold=null;
 const timer=(fn,delay,repeat)=>{const key=++id;timers.set(key,{fn,at:clock+delay,repeat});return key;};
 w.snoteFriendsBridge={context:()=>w.ctx,current:c=>!!c&&c===w.ctx,summary:async c=>{reads.push(c.key);if(w.summaryError)throw w.summaryError;if(w.hold)return w.hold;return{actorId:c.actorId,companyId:c.companyId,...w.counts};},watch(c,wake,status){if(throwWatch){throwWatch=false;throw Error('Unavailable');}const socket={context:c,wake,status,closed:false};sockets.push(socket);if(autoSubscribe)status('SUBSCRIBED');return()=>{socket.closed=true;};}};
 w.addEventListener('snote:social-summary',event=>events.push(event.detail));
 const context=vm.createContext({window:w,document:d,navigator:w.navigator,CustomEvent:DetailEvent,queueMicrotask,setTimeout:(fn,ms)=>timer(fn,ms,0),clearTimeout:key=>timers.delete(key),setInterval:(fn,ms)=>timer(fn,ms,ms),clearInterval:key=>timers.delete(key)});vm.runInContext(source,context);
 const advance=async ms=>{await flush();const target=clock+ms;let steps=0;for(;;){let selected=null;for(const[key,value]of timers)if(value.at<=target&&(!selected||value.at<selected[1].at))selected=[key,value];if(!selected)break;if(++steps>10000)throw Error('Timer loop');const[key,item]=selected;clock=item.at;if(item.repeat)item.at+=item.repeat;else timers.delete(key);item.fn();await flush();}clock=target;await flush();};
 const visibility=hidden=>{d.hidden=hidden;d.visibilityState=hidden?'hidden':'visible';d.dispatchEvent(new Event('visibilitychange'));};
 return{w,d,events,reads,sockets,advance,visibility};
}
test('healthy wake channel stays idle and only a broken subscription triggers periodic reads',async()=>{
 const f=fixture();await f.advance(100);assert.deepEqual(f.reads,['session-A']);assert.equal(f.sockets.length,1);
 const callbacks=[];const stop=f.w.SnoteFriendsRealtime.subscribe(f.w.ctx,e=>callbacks.push(e.reason));
 await f.advance(90000);assert.equal(f.reads.length,1);assert.deepEqual(callbacks,[]);
 for(let i=0;i<20;i++)f.sockets[0].wake();await f.advance(100);assert.equal(f.reads.length,2);assert.deepEqual(callbacks,['wake']);
 f.sockets[0].status('CHANNEL_ERROR');await f.advance(29999);assert.equal(f.reads.length,2);
 await f.advance(101);assert.equal(f.reads.length,3);assert.equal(callbacks.at(-1),'poll');
 await f.advance(30000);assert.equal(f.reads.length,4);
 f.sockets[0].status('SUBSCRIBED');await f.advance(100);assert.equal(f.reads.length,5);assert.equal(callbacks.at(-1),'reconnect');
 await f.advance(90000);assert.equal(f.reads.length,5);assert.equal(f.sockets.length,1);stop();
});
test('subscription acknowledgement before the first read avoids a duplicate initial snapshot',async()=>{
 const f=fixture({autoSubscribe:false});await f.advance(50);f.sockets[0].status('SUBSCRIBED');
 await f.advance(90000);assert.equal(f.reads.length,1);
});
test('late acknowledgement and rapid reconnects during the initial read coalesce into one catch-up',async()=>{
 const f=fixture({autoSubscribe:false});let release;
 f.w.hold=new Promise(resolve=>{release=resolve;});await f.advance(100);
 for(const status of ['SUBSCRIBED','TIMED_OUT','SUBSCRIBED','CHANNEL_ERROR','SUBSCRIBED'])f.sockets[0].status(status);
 await f.advance(1000);assert.equal(f.reads.length,1);
 f.w.hold=null;release({actorId:'actor-A',companyId:'company-A',incomingCount:0,unreadCount:0});
 await f.advance(100);assert.equal(f.reads.length,2);assert.equal(f.events.at(-1).unreadCount,2);
 await f.advance(90000);assert.equal(f.reads.length,2);assert.equal(f.sockets.length,1);
});
test('a failed watch and a terminated watch recover without accepting a stale callback',async()=>{
 const f=fixture({throwWatch:true});await f.advance(100);assert.equal(f.sockets.length,0);assert.equal(f.reads.length,1);
 await f.advance(30000);assert.equal(f.reads.length,2);assert.equal(f.sockets.length,1);
 const old=f.sockets[0];old.status('CLOSED');await f.advance(30100);
 assert(old.closed);assert.equal(f.sockets.length,2);assert.equal(f.reads.length,3);
 old.wake();old.status('CHANNEL_ERROR');await f.advance(90000);assert.equal(f.reads.length,3);
 f.sockets[1].wake();await f.advance(100);assert.equal(f.reads.length,4);
});
test('a failed summary retries without invalidating subscribers and stops after success',async()=>{
 const f=fixture();f.w.summaryError=Error('Network');await f.advance(100);
 const callbacks=[];f.w.SnoteFriendsRealtime.subscribe(f.w.ctx,e=>callbacks.push(e.reason));
 await f.advance(29999);assert.equal(f.reads.length,1);assert.equal(f.events.length,0);
 f.w.summaryError=null;await f.advance(101);assert.equal(f.reads.length,2);assert.equal(f.events.at(-1).unreadCount,2);
 await f.advance(90000);assert.equal(f.reads.length,2);assert.deepEqual(callbacks,[]);
});
test('page suspension and sign-out cancel pending recovery and ignore old wake callbacks',async()=>{
 const f=fixture();await f.advance(100);f.sockets[0].status('TIMED_OUT');
 f.w.dispatchEvent(new Event('pagehide'));f.sockets[0].wake();await f.advance(90000);
 assert(f.sockets[0].closed);assert.equal(f.reads.length,1);assert.equal(f.sockets.length,1);
 f.w.dispatchEvent(new Event('pageshow'));await f.advance(100);assert.equal(f.reads.length,2);
 f.sockets[1].status('CHANNEL_ERROR');f.w.ctx=null;f.w.dispatchEvent(new Event('snote:auth-reset'));
 f.sockets[1].wake();f.sockets[1].status('SUBSCRIBED');await f.advance(90000);
 assert(f.sockets[1].closed);assert.equal(f.reads.length,2);assert.equal(f.events.at(-1).reset,true);
});
test('hidden/offline events fetch nothing and reconnect/visibility catch up without opening another channel',async()=>{
 const f=fixture();await f.advance(100);f.visibility(true);for(let i=0;i<10;i++)f.sockets[0].wake();await f.advance(90000);assert.equal(f.reads.length,1);f.w.counts={incomingCount:3,unreadCount:4};f.visibility(false);await f.advance(100);assert.equal(f.reads.length,2);assert.equal(f.events.at(-1).unreadCount,4);
 f.w.navigator.onLine=false;f.w.dispatchEvent(new Event('offline'));f.sockets[0].wake();await f.advance(30000);assert.equal(f.reads.length,2);f.w.navigator.onLine=true;f.w.dispatchEvent(new Event('online'));await f.advance(100);assert.equal(f.reads.length,3);
 f.sockets[0].status('CHANNEL_ERROR');f.sockets[0].status('SUBSCRIBED');await f.advance(100);assert.equal(f.reads.length,4);assert.equal(f.sockets.length,1);
});
test('scope replacement clears badges/subscribers and a late old summary cannot repopulate counts',async()=>{
 const f=fixture();await f.advance(100);const callbacks=[];f.w.SnoteFriendsRealtime.subscribe(f.w.ctx,e=>callbacks.push(e.reason));let release;f.w.hold=new Promise(resolve=>{release=resolve;});f.sockets[0].wake();await f.advance(100);assert.equal(f.reads.length,2);
 f.w.ctx={key:'session-B',actorId:'actor-B',companyId:'company-B'};f.w.hold=null;f.w.dispatchEvent(new DetailEvent('snote:social-context-changed',{detail:{reason:'auth'}}));await f.advance(100);assert(callbacks.includes('reset'));assert(f.sockets[0].closed);assert.equal(f.sockets.length,2);release({actorId:'actor-A',companyId:'company-A',incomingCount:99,unreadCount:99});await flush();assert(!f.events.some(event=>event.unreadCount===99));assert(f.events.some(event=>event.reset&&event.unreadCount===0));assert.equal(f.events.at(-1).context.actorId,'actor-B');
});
