'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('./encar/node_modules/jsdom');
const asset = name => fs.readFileSync(require.resolve('../assets/' + name), 'utf8');
const message = (n, patch={}) => ({
  id:'11111111-1111-4111-8111-' + String(n).padStart(12,'0'), sender:'operator', sequence:n, text:'상담 답변 ' + n,
  createdAt:'2026-12-30T00:00:00Z', readAt:null, ...patch
});
const tick = () => new Promise(resolve => setImmediate(resolve));
function fixture(t, {mobile=true, accountant=false}={}) {
  const dom = new JSDOM('<button id="snote-profile-trigger"></button><button id="snote-profile-notifications"></button>',
    {pretendToBeVisual:true, runScripts:'outside-only'});
  const w = dom.window, d = w.document, by = selector => d.querySelector(selector);
  t.after(() => w.close());
  const ctx = {key:'fixture',companyId:'A',userId:'owner'};
  const f = {w,d,by,ctx,history:[],read:[],vehicle:[],refresh:0,visible:new Set(),active:true,
    page:{messages:[message(1)],unreadCount:1,hasMore:false,conversation:{userId:'owner',companyId:'A'}}};
  const query = new w.EventTarget();
  query.matches = mobile;
  f.resize = mobile => { query.matches = mobile; query.dispatchEvent(new w.Event('change')); };
  const frames = new Map(); let serial = 0;
  f.paint = async () => { await tick(); for (const [id,run] of frames) { frames.delete(id); run(); } await tick(); };
  w.requestAnimationFrame = fn => { frames.set(++serial,fn); return serial; };
  w.cancelAnimationFrame = id => frames.delete(id);
  w.matchMedia = () => query;
  w.HTMLDialogElement.prototype.showModal = function(){ this.open = true; };
  w.HTMLDialogElement.prototype.close = function(){ this.open = false; };
  w.HTMLElement.prototype.getBoundingClientRect = function(){
    if (this.tagName === 'DIALOG') return {top:50,bottom:400,width:320,height:350};
    const top = f.visible.has(this.textContent) ? 120 : 480;
    return {top,bottom:top+25,width:280,height:25};
  };
  f.setCount = n => w.SnoteProfileNotificationBadge.update('support',n,ctx);
  w.addEventListener('snote:support-refresh',()=>{f.refresh++;f.setCount(f.left || 0);});
  w.snoteSupportChatBridge = {
    context:()=>f.active?ctx:null, current:c=>f.active && c===ctx,
    async history(c,args){assert.equal(c,ctx);f.history.push(args.before);return f.page;},
    async read(c,{messageIds}){assert.equal(c,ctx);f.read.push([...messageIds]);if(f.failRead)throw Error('private');return {unreadCount:f.left || 0};}
  };
  w.snoteVehicleShareBridge = {
    context:()=>accountant?null:ctx, current:c=>!accountant && c===ctx,
    async notification(c,{p_action}){f.vehicle.push(p_action);return {items:[],unread:0};}
  };
  d.head.appendChild(d.createElement('style')).textContent=asset('mobile-support-replies.css');
  for (const name of ['profile-notification-badge','vehicle-notifications','mobile-support-replies']) w.eval(asset(name+'.js'));
  f.open = async n => { f.setCount(n); await w.snoteOpenNotifications(); await tick(); };
  f.dialog = by('#snote-notifications-dialog');
  f.toggle = by('#mobile-support-toggle');
  f.section = by('#mobile-support-replies');
  f.scroll = () => f.dialog.dispatchEvent(new w.Event('scroll'));
  return f;
}

test('opening vehicle notifications never reads support and only exposed unread operator replies are acknowledged',async t=>{
  const f=fixture(t), html='<img src=x onerror=alert(1)>';
  f.page.messages=[message(1,{sender:'user'}),message(2,{readAt:'2026-12-30'}),message(3),message(4,{text:html}),message(4,{text:html}),message(5,{id:'invalid'})];
  f.left=1;
  await f.open(100);
  assert.equal(f.toggle.textContent,'미확인 상담 99+건 보기');
  assert.equal(f.w.getComputedStyle(f.by('.notification-status')).display,'none');
  assert.deepEqual(f.history,[]);assert.deepEqual(f.read,[]);
  f.toggle.click();await tick();
  assert.equal(f.by('.mobile-support-reply p').textContent,html);
  assert.equal(f.section.querySelector('img'),null);
  assert.equal(f.d.querySelectorAll('.mobile-support-reply').length,2);
  assert.deepEqual(f.read,[]);
  f.visible.add(html);await f.paint();
  assert.deepEqual(f.read,[[message(4).id]]);
  assert.equal(f.refresh,1);
  f.visible.add(message(3).text);f.left=0;f.scroll();await f.paint();
  assert.deepEqual(f.read,[[message(4).id],[message(3).id]]);
  assert.equal(f.refresh,2);
  assert.deepEqual(f.vehicle,['list']);
  assert.equal(f.by('#snote-profile-trigger').dataset.unreadCount,'0');
  assert.equal(f.section.hidden,false);
  f.dialog.close();await tick();
  assert.equal(f.by('.mobile-support-reply'),null);
});
test('support-only mobile role uses no vehicle RPC and older unread pages remain reachable',async t=>{
  const f=fixture(t,{accountant:true});
  await f.open(99);
  assert.equal(f.toggle.textContent,'미확인 상담 99건 보기');
  f.page={messages:[message(7,{sender:'user'})],hasMore:true,nextBefore:7,unreadCount:1};
  f.toggle.click();await f.paint();assert.deepEqual(f.read,[]);
  f.page={messages:[message(2)],hasMore:false,unreadCount:1};
  f.visible.add(message(2).text);f.by('.mobile-support-older').click();await f.paint();
  assert.deepEqual(f.history,[null,7]);assert.deepEqual(f.read,[[message(2).id]]);
  assert.deepEqual(f.vehicle,[]);
});
test('desktop, hidden documents, collapse and resize cannot acknowledge unviewed replies',async t=>{
  const f=fixture(t,{mobile:false});
  await f.open(1);assert.equal(f.section.hidden,true);
  f.toggle.click();assert.deepEqual(f.history,[]);
  f.resize(true);f.toggle.click();await tick();f.visible.add(message(1).text);
  Object.defineProperty(f.d,'hidden',{value:true,configurable:true});
  await f.paint();assert.deepEqual(f.read,[]);
  Object.defineProperty(f.d,'hidden',{value:false});
  f.scroll();f.toggle.click();await f.paint();assert.deepEqual(f.read,[]);
  f.toggle.click();await tick();f.resize(false);await f.paint();
  assert.deepEqual(f.read,[]);assert.equal(f.by('.mobile-support-reply'),null);
});
test('late or mismatched support history never discloses another account or writes read receipts',async t=>{
  const f=fixture(t);
  await f.open(1);
  f.page.conversation.userId='foreign';f.toggle.click();await f.paint();
  assert.equal(f.by('.mobile-support-reply'),null);assert.deepEqual(f.read,[]);
  let finish;
  f.page = new Promise(resolve=>{finish=resolve;});
  f.by('.mobile-support-older').click();await tick();
  f.active=false;f.w.dispatchEvent(new f.w.Event('snote:auth-reset'));
  finish({messages:[message(1)],unreadCount:1,hasMore:false});await f.paint();
  assert.equal(f.by('.mobile-support-reply'),null);assert.deepEqual(f.read,[]);
  assert.equal(f.section.hidden,true);
});
test('failed receipt keeps the unread badge until a successful explicit retry',async t=>{
  const f=fixture(t);f.failRead=true;f.visible.add(message(1).text);
  await f.open(1);f.toggle.click();await f.paint();f.scroll();await f.paint();
  assert.equal(f.read.length,1);assert.equal(f.refresh,0);
  assert.equal(f.by('#snote-profile-trigger').dataset.unreadCount,'1');
  assert.equal(f.section.textContent.includes('private'),false);
  f.failRead=false;f.by('.mobile-support-retry').click();await tick();
  assert.equal(f.refresh,1);assert.equal(f.by('#snote-profile-trigger').dataset.unreadCount,'0');
});
