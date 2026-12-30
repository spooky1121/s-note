'use strict';
// Deterministic metadata-only notice stream. No production request or message body.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../assets/friends-realtime.js'),'utf8'),flush=async()=>{for(let i=0;i<16;i++)await Promise.resolve();};
class DetailEvent extends Event{constructor(type,{detail}={}){super(type);this.detail=detail;}}
const item=n=>({id:'notice-'+n,messageId:'message-'+n,senderId:'peer',senderName:'합성 친구',seq:String(n),createdAt:'2026-12-08T00:00:00Z'});
function fixture({autoSubscribe=true}={}){
 const w=new EventTarget(),d=new EventTarget(),timers=new Map(),events=[],counts=[],notices=[],sockets=[],invalidations=[];let clock=0,id=0;
 d.hidden=false;d.visibilityState='visible';const navigator={onLine:true};w.ctx={key:'session-A',actorId:'actor-A',companyId:'company-A'};w.pages=[];w.countHold=null;w.noticeHold=null;w.noticeError=null;
 const timer=(fn,delay,repeat)=>{const key=++id;timers.set(key,{fn,at:clock+delay,repeat});return key;};
 w.snoteFriendsBridge={context:()=>w.ctx,current:c=>c===w.ctx,summary:async c=>{counts.push(c.key);if(w.countHold)return w.countHold;return{actorId:c.actorId,companyId:c.companyId,incomingCount:0,unreadCount:0};},notices:async(c,args)=>{notices.push({...args,key:c.key});if(w.noticeError)throw w.noticeError;if(w.noticeHold)return w.noticeHold;return{actorId:c.actorId,companyId:c.companyId,...(args.baseline?{cursor:'baseline',items:[],hasMore:false}:w.pages.shift()||{cursor:args.cursor,items:[],hasMore:false})};},watch(c,wake,status){const socket={wake,status,closed:false};sockets.push(socket);if(autoSubscribe)status('SUBSCRIBED');return()=>{socket.closed=true;};}};
 w.addEventListener('snote:social-notices',e=>events.push(e.detail));
 vm.runInContext(source,vm.createContext({window:w,document:d,navigator,CustomEvent:DetailEvent,queueMicrotask,setTimeout:(fn,ms)=>timer(fn,ms,0),clearTimeout:key=>timers.delete(key),setInterval:(fn,ms)=>timer(fn,ms,ms),clearInterval:key=>timers.delete(key)}));
 const advance=async ms=>{await flush();const target=clock+ms;for(let guard=0;;guard++){let next;for(const entry of timers)if(entry[1].at<=target&&(!next||entry[1].at<next[1].at))next=entry;if(!next)break;if(guard>10000)throw Error('Timer loop');const[key,value]=next;clock=value.at;if(value.repeat)value.at+=value.repeat;else timers.delete(key);value.fn();await flush();}clock=target;await flush();};
 const hide=value=>{d.hidden=value;d.visibilityState=value?'hidden':'visible';d.dispatchEvent(new Event('visibilitychange'));};
 return{w,d,navigator,events,counts,notices,sockets,invalidations,advance,hide};
}
test('initial baseline is silent, own/read wakes are silent, pages deduplicate incoming notices',async()=>{
 const f=fixture();await f.advance(100);assert.equal(f.notices[0].baseline,true);assert.equal(f.events.length,0);f.w.SnoteFriendsRealtime.subscribe(f.w.ctx,e=>f.invalidations.push(e.reason));
 f.w.pages=[{cursor:'page-1',items:[item(1),item(2)],hasMore:true},{cursor:'page-2',items:[item(2),item(3)],hasMore:false}];f.sockets[0].wake();await f.advance(200);assert.deepEqual(f.events.flatMap(e=>e.items.map(x=>x.id)),['notice-1','notice-2','notice-3']);assert.equal(f.notices.at(-1).cursor,'page-1');
 f.sockets[0].wake();await f.advance(100);assert.equal(f.events.flatMap(e=>e.items).length,3);assert(!f.events.some(e=>e.items.some(x=>'body'in x)));
});
test('real hidden wake performs one metadata request while counts, subscriber refresh and hidden polls remain idle',async()=>{
 const f=fixture();await f.advance(100);f.w.SnoteFriendsRealtime.subscribe(f.w.ctx,e=>f.invalidations.push(e.reason));f.hide(true);f.w.pages=[{cursor:'hidden-1',items:[item(1)],hasMore:true},{cursor:'hidden-2',items:[item(2)],hasMore:false}];
 for(let i=0;i<20;i++)f.sockets[0].wake();await f.advance(100);assert.equal(f.notices.length,2);assert.equal(f.counts.length,1);assert.equal(f.events.length,1);assert.equal(f.invalidations.length,0);await f.advance(120000);assert.equal(f.notices.length,2);assert.equal(f.counts.length,1);
 f.hide(false);await f.advance(100);assert.equal(f.notices.length,3);assert.equal(f.events.length,2);assert.equal(f.counts.length,2);assert.equal(f.invalidations.length,1);
});
test('a slow counts read cannot block background new-message metadata delivery',async()=>{
 const f=fixture();await f.advance(100);let release;f.w.countHold=new Promise(resolve=>{release=resolve;});f.w.SnoteFriendsRealtime.refresh();await f.advance(100);assert.equal(f.counts.length,2);f.hide(true);f.w.pages=[{cursor:'next',items:[item(1)],hasMore:false}];f.sockets[0].wake();await f.advance(100);assert.equal(f.events.length,1);assert.equal(f.events[0].items[0].id,'notice-1');assert.equal(f.counts.length,2);release({actorId:'actor-A',companyId:'company-A',incomingCount:0,unreadCount:0});await flush();
});
test('scope change discards a late notice and establishes a fresh silent baseline',async()=>{
 const f=fixture();await f.advance(100);let release;f.w.noticeHold=new Promise(resolve=>{release=resolve;});f.sockets[0].wake();await f.advance(100);f.w.ctx={key:'session-B',actorId:'actor-B',companyId:'company-B'};f.w.noticeHold=null;f.w.dispatchEvent(new DetailEvent('snote:social-context-changed',{detail:{reason:'auth'}}));await f.advance(100);assert.equal(f.notices.at(-1).baseline,true);release({actorId:'actor-A',companyId:'company-A',cursor:'late',items:[item(99)],hasMore:false});await flush();assert.equal(f.events.length,0);assert(f.sockets[0].closed);
});

test('a deleted server cursor recovers with one silent baseline and does not create a retry loop',async()=>{
 const f=fixture();await f.advance(100);f.w.noticeError={code:'INVALID_CURSOR'};f.sockets[0].wake();await f.advance(200);assert.equal(f.notices.length,3);assert.equal(f.notices.at(-1).baseline,true);await f.advance(1000);assert.equal(f.notices.length,3);f.w.noticeError=null;f.sockets[0].wake();await f.advance(100);assert.equal(f.notices.at(-1).baseline,true);assert.equal(f.events.length,0);
});

test('a late subscription catches notices after the baseline with no idle network reads',async()=>{
 const f=fixture({autoSubscribe:false});await f.advance(100);
 f.w.pages=[{cursor:'caught',items:[item(1)],hasMore:false}];f.sockets[0].status('SUBSCRIBED');
 await f.advance(100);assert.equal(f.notices[1].cursor,'baseline');assert.equal(f.events[0].items[0].id,'notice-1');
 await f.advance(90000);assert.equal(f.notices.length,2);assert.equal(f.counts.length,2);
});
test('a transient metadata failure retries only notices, preserving the last cursor',async()=>{
 const f=fixture();await f.advance(100);f.w.noticeError=Error('Network');f.sockets[0].wake();await f.advance(100);
 f.w.SnoteFriendsRealtime.subscribe(f.w.ctx,e=>f.invalidations.push(e.reason));
 await f.advance(29999);assert.equal(f.notices.length,2);f.w.noticeError=null;
 f.w.pages=[{cursor:'retry',items:[item(1)],hasMore:false}];await f.advance(101);
 assert.equal(f.notices.at(-1).cursor,'baseline');assert.equal(f.events[0].items[0].id,'notice-1');
 await f.advance(90000);assert.equal(f.counts.length,2);assert.equal(f.notices.length,3);assert.deepEqual(f.invalidations,[]);
});
test('an invalid summary retries independently of a working metadata stream',async()=>{
 const f=fixture();f.w.countHold=Promise.resolve({actorId:'wrong',companyId:'company-A',incomingCount:0,unreadCount:0});
 await f.advance(100);f.w.countHold=null;await f.advance(30100);
 assert.equal(f.notices.length,1);assert.equal(f.counts.length,2);
 await f.advance(90000);assert.equal(f.notices.length,1);assert.equal(f.counts.length,2);
});
test('a broken channel polls only while online and visible and stops on rapid rejoin',async()=>{
 const f=fixture();await f.advance(100);f.sockets[0].status('CHANNEL_ERROR');
 f.hide(true);await f.advance(90000);assert.equal(f.counts.length,1);assert.equal(f.notices.length,1);
 f.hide(false);await f.advance(30100);assert.equal(f.counts.length,3);assert.equal(f.notices.length,3);
 f.navigator.onLine=false;f.w.dispatchEvent(new Event('offline'));await f.advance(90000);
 assert.equal(f.counts.length,3);assert.equal(f.notices.length,3);
 f.navigator.onLine=true;f.w.dispatchEvent(new Event('online'));f.sockets[0].status('SUBSCRIBED');
 await f.advance(90000);assert.equal(f.counts.length,4);assert.equal(f.notices.length,4);
});
