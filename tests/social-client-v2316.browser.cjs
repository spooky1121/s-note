'use strict';
// Actual cloud bridge and eager coordinator. Auth, RPC responses and wake events
// are synthetic; every request is intercepted. No production account or write.
const assert=require('node:assert/strict');
const {chromium}=require('./encar/node_modules/playwright');
const {backend,boot,deferred,started,constants:{USER,COMPANY,DB}}=require('./normal-login.browser.cjs');
const PEER='22222222-2222-4222-8222-222222222222',PAIR='33333333-3333-4333-8333-333333333333',MESSAGE='44444444-4444-4444-8444-444444444444',CLIENT='55555555-5555-4555-8555-555555555555',stamp='2026-12-08T12:00:00Z',seq='9007199254740993';
const headers={'access-control-allow-origin':'*','access-control-allow-methods':'POST,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type'};
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function setup(browser,label){
 const state=backend(),f=await boot(browser,state,label),social={calls:[],counts:{incomingCount:2,unreadCount:3},onCall:null,sends:new Map()};
 const peer={id:PEER,name:'합성 친구',loginId:'friend@example.invalid'},message={id:MESSAGE,seq,senderId:PEER,body:'합성 메세지',createdAt:stamp};
 social.reply=args=>{const base={actorId:USER,companyId:COMPANY};switch(args.p_action){
  case'summary':return{...base,...social.counts};
  case'snapshot':return{...base,self:{id:USER,name:'가상 딜러',loginId:'dealer@example.invalid'},friends:[{...peer,pairId:PAIR,version:2,createdAt:stamp,isCompanyFriend:false,canRemove:true,canReceiveVehicleShare:false}],incoming:[],outgoing:[],conversations:[{friendId:PEER,pairId:PAIR,lastMessage:{...message,isPreview:true},unreadCount:3,lastReadSeq:'0'}]};
  case'history':return{...base,peerId:args.p_peer,pairId:PAIR,items:[message],hasMore:false,nextBefore:seq,lastReadSeq:'0'};
  case'send':{const prior=social.sends.has(args.p_client_id);social.sends.set(args.p_client_id,args.p_body);return{...base,peerId:args.p_peer,pairId:PAIR,message:{...message,senderId:USER,body:args.p_body},alreadyProcessed:prior};}
  case'read':return{...base,peerId:args.p_peer,pairId:PAIR,lastReadSeq:args.p_read_to};
  default:return{...base,ok:true,pairId:args.p_pair||PAIR,version:2,state:args.p_action==='request'?'pending':args.p_action==='accept'?'accepted':'removed',alreadyProcessed:false};
 }};
 await f.page.route(DB+'/rest/v1/rpc/snote_social_v2',async route=>{if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});const args=route.request().postDataJSON(),token=route.request().headers().authorization?.replace(/^Bearer /,'');assert(state.valid(token));const call={args,token};social.calls.push(call);if(social.onCall&&await social.onCall(route,call)===true)return;await route.fulfill({contentType:'application/json',headers,body:JSON.stringify(social.reply(args))});});
 await f.page.evaluate(()=>{
  const factory=__normalFactory;window.__socialSockets=[];window.__socialSummaries=[];window.__socialInvalidations=[];
  window.__normalFactory=(...args)=>{const client=factory(...args),channel=client.channel;client.channel=name=>{if(!name.startsWith('snote-social:'))return channel(name);const socket={name,handlers:[],closed:false,on(type,filter,handler){this.handlers.push({type,filter,handler});return this;},subscribe(callback){this.status=callback;__socialSockets.push(this);setTimeout(()=>callback?.('SUBSCRIBED'),0);return this;}};return socket;};const remove=client.removeChannel;client.removeChannel=async socket=>{socket.closed=true;return remove(socket);};return client;};
  window.__socialWake=()=>{for(const socket of __socialSockets)if(!socket.closed)for(const item of socket.handlers)item.handler({new:{user_id:'malicious-ignored',body:'wake payload never becomes message authority'}});};
  window.__socialVisibility=hidden=>{Object.defineProperty(document,'hidden',{configurable:true,value:hidden});Object.defineProperty(document,'visibilityState',{configurable:true,value:hidden?'hidden':'visible'});document.dispatchEvent(new Event('visibilitychange'));};
  addEventListener('snote:social-summary',event=>__socialSummaries.push({incomingCount:event.detail.incomingCount,unreadCount:event.detail.unreadCount,reset:!!event.detail.reset}));
 });
 await f.login();await f.ready();await f.page.waitForFunction(()=>!!window.snoteFriendsBridge?.context()&&__socialSummaries.some(value=>value.incomingCount===2&&value.unreadCount===3));
 return{f,state,social};
}
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'}),fixtures=[];
 try{
  const {f,state,social}=await setup(browser,'social-main');fixtures.push(f);const p=f.page;
  assert.equal(await p.evaluate(()=>snoteFriendsBridge===snoteFriendsMessagesBridge),true);assert(social.calls.every(call=>call.args.p_action==='summary'));assert.equal(await p.evaluate(()=>__socialSockets.filter(socket=>!socket.closed).length),1);assert.deepEqual(await p.evaluate(()=>__socialSockets[0].handlers.map(item=>item.filter)),[{event:'*',schema:'public',table:'snote_social_wake',filter:'user_id=eq.'+USER}]);
  console.log('PASS authenticated eager startup uses one own-user wake subscription and summary counts only');

  assert.equal(await p.evaluate(()=>{const c=snoteFriendsBridge.context();return snoteFriendsBridge.current({...c});}),false);const before=social.calls.length;assert.equal(await p.evaluate(async()=>{try{await snoteFriendsBridge.snapshot({...snoteFriendsBridge.context()});return false;}catch(e){return e.code;}}),'CONTEXT_CHANGED');assert.equal(social.calls.length,before);
  const history=await p.evaluate(peerId=>snoteFriendsBridge.history(snoteFriendsBridge.context(),{peerId}),PEER);assert.equal(history.items[0].seq,seq);assert.equal(history.nextBefore,seq);
  console.log('PASS forged contexts make no request and bigint message cursors remain exact strings');

  await p.evaluate(()=>{window.__socialContext=snoteFriendsBridge.context();window.__socialUnsubscribe=snoteFriendsBridge.subscribe(__socialContext,value=>__socialInvalidations.push(value.reason));for(let i=0;i<20;i++)__socialWake();});
  const summaryBefore=social.calls.filter(call=>call.args.p_action==='summary').length;await p.waitForFunction(()=>__socialInvalidations.includes('wake'));await p.waitForTimeout(300);assert.equal(social.calls.filter(call=>call.args.p_action==='summary').length,summaryBefore+1);assert.equal(await p.evaluate(()=>__socialSockets.filter(socket=>!socket.closed).length),1);
  console.log('PASS open UI subscribers piggyback the existing wake stream and a burst coalesces to one summary query');

  await p.evaluate(()=>__socialVisibility(true));const hiddenBefore=social.calls.length;social.counts={incomingCount:4,unreadCount:5};await p.evaluate(()=>{for(let i=0;i<10;i++)__socialWake();});await p.waitForTimeout(350);assert.equal(social.calls.length,hiddenBefore);await p.evaluate(()=>__socialVisibility(false));await p.waitForFunction(()=>__socialSummaries.some(value=>value.incomingCount===4&&value.unreadCount===5));assert(!social.calls.slice(hiddenBefore).some(call=>['snapshot','history'].includes(call.args.p_action)));
  console.log('PASS hidden wake traffic performs no fetch; visibility catches up counts without private-body prefetch');

  const gate=deferred(),began=deferred();social.onCall=async(route,call)=>{if(call.args.p_action==='send'){began.resolve();await gate.promise;}return false;};
  await p.evaluate(({peerId,clientId})=>{const c=snoteFriendsBridge.context(),args={peerId,clientId,body:'  같은 전송 한 번  '};window.__socialDouble=Promise.all([snoteFriendsBridge.send(c,args),snoteFriendsBridge.send(c,args)]);},{peerId:PEER,clientId:CLIENT});await started(began,'coalesced send');gate.resolve();const sent=await p.evaluate(()=>__socialDouble);assert.equal(social.calls.filter(call=>call.args.p_action==='send').length,1);assert.equal(sent[0].message.body,'  같은 전송 한 번  ');assert.equal(sent[1].message.id,sent[0].message.id);social.onCall=null;
  console.log('PASS identical in-flight sends coalesce under the caller stable UUID and a pinned verified bearer');

  const lost='66666666-6666-4666-8666-666666666666';let dropped=false;social.onCall=async(route,call)=>{if(call.args.p_action==='send'&&call.args.p_client_id===lost&&!dropped){dropped=true;social.reply(call.args);await route.abort('failed');return true;}return false;};
  const unknown=await p.evaluate(async({peerId,clientId})=>{try{await snoteFriendsBridge.send(snoteFriendsBridge.context(),{peerId,clientId,body:'확인 응답 유실'});return null;}catch(e){return{code:e.code,uncertain:e.uncertain};}},{peerId:PEER,clientId:lost});assert.deepEqual(unknown,{code:'NETWORK',uncertain:true});await sleep(250);assert.equal(social.calls.filter(call=>call.args.p_client_id===lost).length,1);const retried=await p.evaluate(({peerId,clientId})=>snoteFriendsBridge.send(snoteFriendsBridge.context(),{peerId,clientId,body:'확인 응답 유실'}),{peerId:PEER,clientId:lost});assert.equal(retried.alreadyProcessed,true);assert.equal(social.calls.filter(call=>call.args.p_client_id===lost).length,2);social.onCall=null;
  console.log('PASS a lost send ACK is uncertain, never auto-retried, and explicit same-UUID retry returns the original message');

  social.onCall=async(route,call)=>{if(call.args.p_action==='snapshot'){await route.fulfill({headers,contentType:'application/json',body:JSON.stringify({...social.reply(call.args),actorId:PEER})});return true;}return false;};assert.equal(await p.evaluate(async()=>{try{await snoteFriendsBridge.snapshot(snoteFriendsBridge.context());return false;}catch(e){return e.code;}}),'INVALID_RESPONSE');social.onCall=async(route,call)=>{if(call.args.p_action==='history'){await route.fulfill({status:403,headers,contentType:'application/json',body:'{"code":"42501","message":"NOT_FRIEND"}'});return true;}return false;};assert.equal(await p.evaluate(async peerId=>{try{await snoteFriendsBridge.history(snoteFriendsBridge.context(),{peerId});return false;}catch(e){return e.code;}},PEER),'NOT_FRIEND');assert.equal(await p.evaluate(()=>!!snoteFriendsBridge.context()),true);
  console.log('PASS wrong-actor ACK is rejected and a removed friendship does not revoke the whole account');

  social.onCall=async(route,call)=>{if(call.args.p_action==='summary'){await route.fulfill({status:403,headers,contentType:'application/json',body:'{"code":"42501","message":"SOCIAL_FORBIDDEN"}'});return true;}return false;};await p.evaluate(()=>__socialWake());await p.waitForFunction(()=>snoteFriendsBridge.context()===null&&__socialInvalidations.includes('reset'));assert.equal(await p.evaluate(()=>__socialSockets.filter(socket=>!socket.closed).length),0);assert.deepEqual(await p.evaluate(()=>__socialSummaries.at(-1)),{incomingCount:0,unreadCount:0,reset:true});await p.waitForTimeout(1200);assert.equal(await p.evaluate(()=>snoteFriendsBridge.context()),null);
  console.log('PASS authoritative permission denial latches unavailable scope, clears badges and closes the private stream');

  const next=await setup(browser,'social-late');fixtures.push(next.f);const late=deferred(),waiting=deferred();let pinned;
  next.social.onCall=async(route,call)=>{if(call.args.p_action==='history'){pinned=call.token;waiting.resolve();await late.promise;try{await route.fulfill({headers,contentType:'application/json',body:JSON.stringify(next.social.reply(call.args))});}catch{}return true;}return false;};
  await next.f.page.evaluate(peerId=>{window.__socialLate=snoteFriendsBridge.history(snoteFriendsBridge.context(),{peerId}).then(()=>({ok:true}),e=>({code:e.code})).then(value=>(window.__socialLateResult=value));},PEER);await started(waiting,'pending history');assert(next.state.valid(pinned));await next.f.page.evaluate(()=>{__normalState.user={...__normalState.user};window.dispatchEvent(new CustomEvent('snote:social-context-changed',{detail:{reason:'test actor replacement'}}));});await next.f.page.waitForFunction(()=>__socialLateResult?.code==='CONTEXT_CHANGED');late.resolve();assert.equal((await next.f.page.evaluate(()=>__socialLate)).code,'CONTEXT_CHANGED');
  console.log('PASS a response crossing actor object/session scope replacement cannot expose old private messages');

  next.state.getUser=()=>({data:{user:null},error:{code:'bad_jwt',status:401}});const authDenied=await next.f.page.evaluate(async()=>{try{await snoteFriendsBridge.summary(snoteFriendsBridge.context());return null;}catch(e){return e.code;}});assert.equal(authDenied,'FORBIDDEN');assert.equal(await next.f.page.evaluate(()=>snoteFriendsBridge.context()),null);
  console.log('PASS an authoritative SDK JWT rejection clears the social scope before any private RPC');
 }finally{for(const f of fixtures)await f.finish();await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
