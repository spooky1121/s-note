'use strict';
// Chromium + the actual notification/receipt SQL in PGlite. Auth and transport
// are synthetic. Only a committed change of the recipient's signal wakes pages.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {chromium}=require('./encar/node_modules/playwright');
const {backend,boot,constants:{USER,COMPANY}}=require('./normal-login.browser.cjs');
const {createWakeFixture,migration}=require('./notification-wake.sql.cjs');
const {OP}=require('./operator-core.sql.cjs');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function test(){
 const sql=await createWakeFixture(),{db,as,scalar,notes,signals,insertVehicles,unread}=sql;
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
 const state=backend(),base=state.rpc,views=[],calls=[];
 let revision=0,serial=Promise.resolve(),drop=false;
 function transaction(actor,query){
  const job=serial.then(async()=>{
   if(actor)await as(actor);else await db.exec('reset role');
   const value=await query();
   await as(USER);
   const next=(await signals())[0];
   if(next&&next.revision!==revision){
    const event=revision?'UPDATE':'INSERT';revision=next.revision;
    if(!drop)await Promise.all(views.map(v=>v.p.evaluate(({event,next})=>window.__deliver(event,next),{event,next})));
   }
   return value;
  });
  serial=job.catch(()=>{});return job;
 }
 state.rpc=async(label,req)=>{
  const {name,args}=req;
  if(!['snote_vehicle_notifications','snote_support_unread','snote_support_messages','snote_support_read'].includes(name))return base(label,req);
  assert(state.valid(req.token));
  calls.push([label,name,args.p_action]);
  const data=await transaction(USER,()=>{
   if(name==='snote_vehicle_notifications')return notes(args.p_action,args.p_ids);
   assert.equal(args.p_expected_company_id,COMPANY);assert.equal(args.p_expected_user_id,USER);
   if(name==='snote_support_unread')return unread(USER);
   if(name==='snote_support_messages')return scalar('select public.snote_support_messages($1,$2,$3,$4)',[COMPANY,USER,args.p_limit,args.p_before]);
   return scalar('select public.snote_support_read($1,$2,$3)',[COMPANY,USER,args.p_message_ids]);
  });
  return {data,error:null};
 };
 async function start(width){
  const f=await boot(browser,state,'wake-'+width,{width,clock:true}),p=f.page;
  const mobile=width===390,cn=await p.locator('html.cnote').count()>0;
  await p.evaluate(()=>{
   const factory=window.__normalFactory;
   window.__normalFactory=(...params)=>{
    const client=factory(...params),channel=client.channel;
    client.channel=name=>{
     if(!name.startsWith('snote-notifications:'))return channel(name);
     const socket=window.__personal={handlers:[],on(type,filter,fn){this.handlers.push({type,filter,fn});return this;},
      subscribe(callback){this.status=callback;queueMicrotask(()=>callback('SUBSCRIBED'));return this;}};
     window.__deliver=(event,row)=>{for(const h of socket.handlers)if(h.filter.event===event)h.fn({eventType:event,new:row});};
     return socket;
    };
    return client;
   };
  });
  await f.login();await f.ready();await p.waitForFunction(()=>window.SnoteNotificationSignal?.connected());
  assert.deepEqual(await p.evaluate(()=>__personal.handlers.map(h=>[h.type,h.filter])),['INSERT','UPDATE'].map(event=>['postgres_changes',{event,schema:'public',table:'snote_notification_wake',filter:'user_id=eq.'+USER}]));
  const profile=cn?'.cn-me':'#snote-profile-trigger',menu=cn?'#cn-topbar [data-cn=side]':'#mobile-menu-trigger';
  const badge=cn?(mobile?'#cn-topbar .cn-unread-badge':'.cn-me .cn-unread-badge'):(mobile?'#snote-mobile-unread-badge':'#snote-profile-unread-badge');
  const open=async()=>{
   if(mobile)await p.locator(menu).click();
   await p.locator(profile).click();
   await (cn?p.locator('.cn-mepop [data-cn=profile]').filter({hasText:/^알림/}).first():p.locator('#snote-profile-notifications')).click();
   await p.locator('#snote-notifications-dialog[open]').waitFor();
  };
  await p.evaluate(()=>{window.__pageIdentity=performance.timeOrigin;});
  const count=async n=>{
   await p.waitForFunction(({n,badge})=>{
    const el=document.querySelector(badge),profile=document.querySelector('#snote-profile-trigger');
    return profile.dataset.unreadCount===String(n)&&el&&(n?!el.hidden&&el.textContent===(n>=100?'99+':String(n)):el.hidden);
   },{n,badge},{timeout:5500});
   if(!await p.locator('dialog[open]').count())assert.equal(await p.locator(badge).isVisible(),!!n);
  };
  return {p,f,count,open,cn};
 }
 const all=n=>Promise.all(views.map(view=>view.count(n)));
 const vehicles=n=>transaction(null,()=>insertVehicles(USER,n));
 try{
  await db.exec(migration);
  const sent=await transaction(USER,()=>scalar('select public.snote_support_send($1,$2,$3,$4)',[COMPANY,USER,'test question',randomUUID()]));
  const [desktop,mobile]=await Promise.all([start(1440),start(390)]);
  views.push(desktop,mobile);await all(0);await sleep(1600);
  const countBefore=calls.length;
  for(const v of views)await v.p.clock.fastForward(31000);
  await sleep(450);assert.equal(calls.length,countBefore,'No periodic queries on a healthy subscription');
  await desktop.p.evaluate(()=>__deliver('INSERT',{user_id:'00000000-0000-4000-8000-999999999999'}));await sleep(220);
  assert.equal(calls.length,countBefore,'Foreign signal ignored');
  console.log('PASS subscribed, idle for 31s without notification RPCs, ignored other user');
  let t=Date.now();await vehicles(1);await all(1);console.log('PASS INSERT to both badges (ms)',Date.now()-t);
  await vehicles(98);await all(99);await vehicles(1);await all(100);await vehicles(1);await all(101);
  console.log('PASS 1, 99, 99+, 99+ on desktop and mobile');
  await desktop.open();await all(1);
  await desktop.p.locator('.notification-more').click();await all(0);
  await desktop.p.getByRole('button',{name:'알림 닫기',exact:true}).click();
  console.log('PASS 101 read as 100+1, mobile receipt mirrored');
  const reply=()=>transaction(OP,()=>scalar('select public.snote_operator_support_reply($1,$2,$3)',[sent.conversation.id,'테스트 답변',randomUUID()]));
  t=Date.now();await reply();await all(1);console.log('PASS support reply to both badges (ms)',Date.now()-t);
  assert(!calls.some(c=>c[1]==='snote_support_messages'),'Only counts before explicit open');
  await mobile.open();await mobile.p.locator('#mobile-support-toggle').waitFor({state:'visible'});
  await all(1);await mobile.p.locator('#mobile-support-toggle').click();
  await mobile.p.locator('.mobile-support-reply').waitFor();await all(0);
  await mobile.p.getByRole('button',{name:'알림 닫기',exact:true}).click();
  console.log('PASS mobile reads actual support reply, desktop badge cleared');
  drop=true;for(const v of views)await v.p.evaluate(()=>__personal.status('CHANNEL_ERROR'));
  await vehicles(1);await sleep(250);await all(0);
  await desktop.p.clock.fastForward(31000);await desktop.count(1);
  for(const v of views)await v.p.evaluate(()=>__personal.status('SUBSCRIBED'));
  drop=false;await all(1);
  await desktop.open();await all(0);
  for(const v of views)assert(await v.p.evaluate(()=>window.__pageIdentity===performance.timeOrigin));
  assert.equal((await transaction(USER,()=>notes('summary'))).unread,0);
  console.log('PASS fallback on interruption, reconnect and no page reload');
  await serial;
  for(const v of views)await v.f.finish();
 }finally{await browser.close();await serial;await db.close();}
}
test().catch(e=>{console.error(e.message,e.stack?.slice(0,1300));process.exitCode=1;});
