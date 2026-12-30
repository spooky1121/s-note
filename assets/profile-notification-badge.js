/* Reuse the authenticated unread streams; do not add another server poll. */
(()=>{'use strict';
 if(window.SnoteProfileNotificationBadge)return;
 const sources=new Map(),names=new Set(['notifications','support','friends','messages']);
 const byId=id=>document.getElementById(id);
 const bridge=source=>source==='notifications'?window.snoteVehicleShareBridge:source==='support'?window.snoteSupportChatBridge:window.snoteFriendsBridge;
 function current(source,context){try{return !!context&&bridge(source)?.current(context)===true;}catch{return false;}}
 function attribute(element,name,value){if(element.getAttribute(name)!==value)element.setAttribute(name,value);}
 function showCount(host,id,total){
  let badge=byId(id);
  if(!badge){
   badge=document.createElement('span');badge.id=id;badge.className='snote-profile-unread-badge';
   badge.setAttribute('aria-hidden','true');badge.hidden=true;host.append(badge);
  }
  const label=total>99?'99+':String(total);
  if(badge.textContent!==label)badge.textContent=label;
  if(badge.hidden!==(total===0))badge.hidden=total===0;
  attribute(badge,'data-overflow',String(total>99));
 }
 function render(){
  const profile=byId('snote-profile-trigger');if(!profile)return;
  for(const[source,value]of sources)if(!current(source,value.context))sources.delete(source);
  const notifications=sources.get('notifications')?.count||0,support=sources.get('support')?.count||0,friends=sources.get('friends')?.count||0,messages=sources.get('messages')?.count||0;
  const total=Math.min(Number.MAX_SAFE_INTEGER,notifications+support+friends+messages);
  showCount(profile,'snote-profile-unread-badge',total);
  const mobileMenu=byId('mobile-menu-trigger');
  if(mobileMenu){
   showCount(mobileMenu,'snote-mobile-unread-badge',total);
   if(total)attribute(mobileMenu,'aria-description','새 알림 '+total+'개');
   else mobileMenu.removeAttribute('aria-description');
  }
  profile.classList.toggle('snote-has-notifications',total>0);
  attribute(profile,'data-unread-count',String(total));
  attribute(profile,'data-notification-count',String(notifications));
  attribute(profile,'data-support-count',String(support));
  attribute(profile,'data-friend-count',String(friends));attribute(profile,'data-message-count',String(messages));
  for(const[source,count,label,description]of [['friends',friends,'친구','받은 친구 요청'],['messages',messages,'메세지','읽지 않은 메세지']]){
   const item=byId('snote-profile-'+source),counter=item?.querySelector('[data-social-count]');
   if(counter){const copy=count>99?'99+':String(count);if(counter.textContent!==copy)counter.textContent=copy;counter.hidden=count===0;}
   if(item){attribute(item,'aria-label',label+(count?', '+description+' '+count+'개':''));attribute(item,'data-unread-count',String(count));}
  }
  const account=byId('profile-name')?.textContent.trim()||'프로필';
  const labels=[];if(notifications||support)labels.push('새 알림 '+notifications+'개, 새 상담 메시지 '+support+'개');if(friends)labels.push('받은 친구 요청 '+friends+'개');if(messages)labels.push('읽지 않은 메세지 '+messages+'개');
  attribute(profile,'aria-label',account+(labels.length?', '+labels.join(', '):''));
 }
 function update(source,count,context){
  if(!names.has(source)||!Number.isSafeInteger(count)||count<0)return;
  if(current(source,context))sources.set(source,{context,count});
  else if(!current(source,sources.get(source)?.context))sources.delete(source);
  render();
 }
 window.SnoteProfileNotificationBadge=Object.freeze({update,refresh:render});
 window.addEventListener('snote:social-summary',event=>{const value=event.detail||{};for(const[source,count]of [['friends',value.incomingCount],['messages',value.unreadCount]]){if(!Number.isSafeInteger(count)||count<0)continue;if(current(source,value.context))sources.set(source,{context:value.context,count});else if(!current(source,sources.get(source)?.context))sources.delete(source);}render();});
 const name=byId('profile-name');if(name)new MutationObserver(render).observe(name,{childList:true,subtree:true,characterData:true});
 setInterval(render,250);
 window.addEventListener('pagehide',()=>{sources.clear();render();});
 document.addEventListener('visibilitychange',render);
 render();
})();
