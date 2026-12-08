'use strict';
// Actual app/cloud HTTP bridge -> actual migration RPC in local PGlite. All
// accounts, JWTs, records and transport routing are synthetic, never production.
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {chromium}=require('./encar/node_modules/playwright');
const {backend,boot,constants:{DB}}=require('./normal-login.browser.cjs');
const {fixture,A,B,C,D}=require('./friends-company-alerts.sql.cjs');
const headers={'access-control-allow-origin':'*','access-control-allow-methods':'POST,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type'};
(async()=>{const sql=await fixture(),state=backend(),browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});let f,serial=Promise.resolve();const calls=[];const dbCall=fn=>{const task=serial.then(fn);serial=task.catch(()=>{});return task;};
 try{
  await sql.raw('update public.zc_members set company_id=$1 where user_id=any($2::uuid[])',['bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',[C,D]]);
  f=await boot(browser,state,'social-sql');const p=f.page;
  await p.route(DB+'/rest/v1/rpc/snote_social_v2',async route=>{
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});const args=route.request().postDataJSON(),token=route.request().headers().authorization?.replace(/^Bearer /,'');assert(state.valid(token));calls.push(args);
   const task=dbCall(()=>sql.ownV2(A,args.p_action,{peer:args.p_peer,pair:args.p_pair,version:args.p_version,loginId:args.p_login_id,clientId:args.p_client_id,body:args.p_body,before:args.p_before,readTo:args.p_read_to}));
   try{const value=await task;await route.fulfill({headers,contentType:'application/json',body:JSON.stringify(value)});}catch(error){try{await route.fulfill({status:error.code==='42501'?403:error.code==='40001'?409:error.code==='22023'?400:500,headers,contentType:'application/json',body:JSON.stringify({code:error.code||'NETWORK',message:error.message})});}catch{}}
  });
  await p.evaluate(()=>{window.__sqlSummary=[];addEventListener('snote:social-summary',e=>__sqlSummary.push({incoming:e.detail.incomingCount,unread:e.detail.unreadCount}));});await f.login();await f.ready();await p.waitForFunction(()=>__sqlSummary.some(value=>value.incoming===0&&value.unread===0));assert(calls.every(args=>args.p_action==='summary'));
  console.log('PASS real migration summary passes the actual pinned cloud bridge and eager closed UI fetches no bodies');

  const pending=await p.evaluate(()=>snoteFriendsBridge.request(snoteFriendsBridge.context(),{loginId:'BETA@example.invalid'}));assert.equal(pending.state,'pending');const outgoing=await p.evaluate(()=>snoteFriendsBridge.snapshot(snoteFriendsBridge.context()));assert.equal(outgoing.outgoing[0].id,pending.pairId);assert.equal(outgoing.self.loginId,'alpha@example.invalid');
  await dbCall(()=>sql.ownV2(B,'accept',{pair:pending.pairId,version:pending.version}));const accepted=await p.evaluate(()=>snoteFriendsBridge.snapshot(snoteFriendsBridge.context()));assert.equal(accepted.friends[0].id,B);assert.equal(accepted.friends[0].loginId,'beta@example.invalid');
  console.log('PASS real cross-company dealer/accountant friendship request and accepted snapshot satisfy the client contract');

  const clientId=randomUUID(),body='  계약\r\n본문\r다음 줄  ';const sent=await p.evaluate(({peerId,clientId,body})=>snoteFriendsBridge.send(snoteFriendsBridge.context(),{peerId,clientId,body}),{peerId:B,clientId,body});assert.equal(sent.message.body,'  계약\n본문\n다음 줄  ');assert.equal(sent.message.seq,'1');
  const replay=await p.evaluate(({peerId,clientId,body})=>snoteFriendsBridge.send(snoteFriendsBridge.context(),{peerId,clientId,body}),{peerId:B,clientId,body});assert.equal(replay.alreadyProcessed,true);assert.equal(replay.message.id,sent.message.id);
  await dbCall(()=>sql.ownV2(B,'send',{peer:A,clientId:randomUUID(),body:'상대의 답장'}));const history=await p.evaluate(peerId=>snoteFriendsBridge.history(snoteFriendsBridge.context(),{peerId}),B);assert.deepEqual(history.items.map(item=>[item.seq,item.senderId]),[['1',A],['2',B]]);const read=await p.evaluate(peerId=>snoteFriendsBridge.read(snoteFriendsBridge.context(),{peerId,readTo:'2'}),B);assert.equal(read.lastReadSeq,'2');const retained=await p.evaluate(peerId=>snoteFriendsBridge.read(snoteFriendsBridge.context(),{peerId,readTo:'0'}),B);assert.equal(retained.lastReadSeq,'2');
  console.log('PASS real send/history/read preserve meaningful whitespace, normalize CRLF/lone CR and reuse one stable send UUID');

  const canceled=await p.evaluate(()=>snoteFriendsBridge.request(snoteFriendsBridge.context(),{loginId:'charlie@example.invalid'}));const cancelAck=await p.evaluate(value=>snoteFriendsBridge.respond(snoteFriendsBridge.context(),{action:'cancel',pairId:value.pairId,version:value.version}),canceled);assert.equal(cancelAck.state,'removed');
  const incoming=await dbCall(()=>sql.ownV2(D,'request',{loginId:'alpha@example.invalid'}));const declineAck=await p.evaluate(value=>snoteFriendsBridge.respond(snoteFriendsBridge.context(),{action:'decline',pairId:value.pairId,version:value.version}),incoming);assert.equal(declineAck.state,'removed');
  const friend=accepted.friends[0],removed=await p.evaluate(friend=>snoteFriendsBridge.remove(snoteFriendsBridge.context(),{peerId:friend.id,pairId:friend.pairId,version:friend.version}),friend);assert.equal(removed.state,'removed');assert.equal(await p.evaluate(async peerId=>{try{await snoteFriendsBridge.history(snoteFriendsBridge.context(),{peerId});return null;}catch(e){return e.code;}},B),'NOT_FRIEND');assert.equal(await p.evaluate(()=>!!snoteFriendsBridge.context()),true);
  console.log('PASS real cancel/decline/remove acknowledgements validate and removed-peer history fails without revoking the actor');

  const stale=await dbCall(()=>sql.ownV2(C,'request',{loginId:'alpha@example.invalid'}));await dbCall(()=>sql.raw('update public.zc_members set active=false where user_id=$1',[C]));
  const peerInactive=await p.evaluate(async value=>{try{await snoteFriendsBridge.respond(snoteFriendsBridge.context(),{action:'accept',pairId:value.pairId,version:value.version});return null;}catch(e){return e.code;}},stale);assert.equal(peerInactive,'NOT_FRIEND');assert.equal(await p.evaluate(()=>!!snoteFriendsBridge.context()),true);
  await dbCall(()=>sql.raw('update public.zc_members set active=true where user_id=$1',[C]));await dbCall(()=>sql.ownV2(C,'cancel',{pair:stale.pairId,version:stale.version}));const reversed=await p.evaluate(()=>snoteFriendsBridge.request(snoteFriendsBridge.context(),{loginId:'charlie@example.invalid'}));
  const wrongDirection=await p.evaluate(async value=>{try{await snoteFriendsBridge.respond(snoteFriendsBridge.context(),{action:'accept',pairId:value.pairId,version:value.version});return null;}catch(e){return e.code;}},stale);assert.equal(wrongDirection,'NOT_FRIEND');assert.equal(await p.evaluate(()=>!!snoteFriendsBridge.context()),true);
  const missing=await p.evaluate(async pairId=>{try{await snoteFriendsBridge.respond(snoteFriendsBridge.context(),{action:'accept',pairId,version:1});return null;}catch(e){return e.code;}},randomUUID());assert.equal(missing,'NOT_FRIEND');assert.equal(await p.evaluate(()=>!!snoteFriendsBridge.context()),true);assert.equal((await p.evaluate(()=>snoteFriendsBridge.summary(snoteFriendsBridge.context()))).actorId,A);
  console.log('PASS inactive peer, stale request direction and missing pair errors preserve the valid actor social scope');

  await dbCall(()=>sql.raw('update public.zc_members set active=false where user_id=$1',[A]));assert.equal(await p.evaluate(async()=>{try{await snoteFriendsBridge.summary(snoteFriendsBridge.context());return null;}catch(e){return e.code;}}),'FORBIDDEN');assert.equal(await p.evaluate(()=>snoteFriendsBridge.context()),null);
  console.log('PASS actual SQL active-member denial latches and clears the client social scope');
 }finally{if(f)await f.finish();await browser.close();await serial;await sql.db.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
