'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {JSDOM}=require('./encar/node_modules/jsdom');
function fixture(t){
 const dom=new JSDOM('<button id="snote-profile-trigger"><span id="profile-name">내 계정</span></button><div id="snote-profile-menu"><button id="snote-profile-friends"><span data-social-count hidden></span></button><button id="snote-profile-messages"><span data-social-count hidden></span></button></div>',{runScripts:'outside-only'}),w=dom.window;
 w.setInterval=()=>0;let social={id:'first'},enabled=true;const notification={},support={};
 w.snoteVehicleShareBridge={current:c=>enabled&&c===notification};w.snoteSupportChatBridge={current:c=>enabled&&c===support};w.snoteFriendsBridge={current:c=>enabled&&c===social};
 w.eval(fs.readFileSync(require.resolve('../assets/profile-notification-badge.js'),'utf8'));t.after(()=>w.close());
 const push=(incomingCount,unreadCount,context=social)=>w.dispatchEvent(new w.CustomEvent('snote:social-summary',{detail:{context,incomingCount,unreadCount}}));
 return {w,notification,support,push,get social(){return social;},switch(){social={id:'second'};return social;},reset(){enabled=false;w.SnoteProfileNotificationBadge.refresh();},profile:w.document.getElementById('snote-profile-trigger'),badge:()=>w.document.getElementById('snote-profile-unread-badge'),counter:name=>w.document.querySelector('#snote-profile-'+name+' [data-social-count]')};
}
test('friend requests and unread messages join the existing profile streams without erasing them',t=>{
 const f=fixture(t);f.w.SnoteProfileNotificationBadge.update('notifications',2,f.notification);f.w.SnoteProfileNotificationBadge.update('support',3,f.support);f.push(2,4);
 assert.equal(f.badge().textContent,'11');assert.equal(f.counter('friends').textContent,'2');assert.equal(f.counter('messages').textContent,'4');assert.equal(f.counter('friends').hidden,false);
 assert.match(f.profile.getAttribute('aria-label'),/새 알림 2개, 새 상담 메시지 3개/);assert.match(f.profile.getAttribute('aria-label'),/받은 친구 요청 2개/);assert.match(f.profile.getAttribute('aria-label'),/읽지 않은 메세지 4개/);
 f.push(0,0);assert.equal(f.badge().textContent,'5');assert.equal(f.counter('friends').hidden,true);assert.equal(f.counter('messages').hidden,true);
});
test('old account replies cannot clear or replace the new account counts',t=>{
 const f=fixture(t),old=f.social;f.push(1,2);f.switch();f.push(3,4);f.push(900,900,old);assert.equal(f.badge().textContent,'7');assert.equal(f.counter('friends').textContent,'3');assert.equal(f.counter('messages').textContent,'4');
 f.push(0,0,null);assert.equal(f.badge().textContent,'7');f.reset();assert.equal(f.badge().hidden,true);assert.equal(f.counter('friends').hidden,true);assert.equal(f.profile.dataset.unreadCount,'0');
});
test('counters cap visually at 99+ and reject invalid event counts',t=>{
 const f=fixture(t);f.push(101,205);assert.equal(f.badge().textContent,'99+');assert.equal(f.counter('friends').textContent,'99+');assert.equal(f.counter('messages').textContent,'99+');
 f.push(NaN,-1);assert.equal(f.profile.dataset.unreadCount,'306');f.push(0,0);assert.equal(f.badge().hidden,true);
});
test('account reset clears every stream immediately and a new social context prunes old counts',t=>{
 const f=fixture(t);f.w.SnoteProfileNotificationBadge.update('notifications',2,f.notification);f.w.SnoteProfileNotificationBadge.update('support',3,f.support);f.push(1,4);
 f.w.dispatchEvent(new f.w.Event('snote:auth-reset'));assert.equal(f.badge().hidden,true);assert.equal(f.profile.dataset.unreadCount,'0');assert.equal(f.counter('friends').hidden,true);assert.equal(f.counter('messages').hidden,true);
 f.push(2,5);f.switch();f.w.dispatchEvent(new f.w.Event('snote:social-context-changed'));assert.equal(f.badge().hidden,true);f.push(1,3);assert.equal(f.profile.dataset.unreadCount,'4');
});
