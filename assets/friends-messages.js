/* Friends and private text conversations use the verified social bridge only. */
(()=>{
 'use strict';
 if(window.SnoteFriendsMessages)return;
 let active=null,serial=0;
 const mobile=matchMedia('(max-width:760px)');
 const limit=4000;
 const node=(tag,copy,cls)=>{const e=document.createElement(tag);if(copy!=null)e.textContent=copy;if(cls)e.className=cls;return e;};
 const button=(copy,cls)=>{const e=node('button',copy,cls);e.type='button';return e;};
 const clean=(value,max=500)=>typeof value==='string'?value.slice(0,max):'';
 const preview=value=>Array.from(clean(value,limit)).slice(0,120).join('');
 const digits=value=>typeof value==='string'&&/^[0-9]{1,24}$/.test(value);
 const compare=(a,b)=>{try{const x=BigInt(a),y=BigInt(b);return x<y?-1:x>y?1:0;}catch{return 0;}};
 const stamp=value=>{const d=new Date(value);return Number.isFinite(d.getTime())?d:null;};
 const time=value=>{const d=stamp(value);return d?new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit'}).format(d):'';};
 const dateKey=value=>{const d=stamp(value);return d?new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(d):'';};
 const dateLabel=value=>{const d=stamp(value);return d?new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'long',day:'numeric',weekday:'short'}).format(d):'';};
 const name=peer=>clean(peer?.name,120)||clean(peer?.loginId,254)||'사용자';
 const avatar=peer=>node('span',Array.from(name(peer))[0]||'친','sm-avatar');
 const errors={USER_NOT_FOUND:'입력한 아이디의 사용자를 찾지 못했습니다.',INVALID_LOGIN_ID:'로그인 아이디(이메일)를 확인해 주세요.',SELF_REQUEST:'내 아이디는 친구로 추가할 수 없습니다.',NOT_FRIEND:'친구 등록 상태가 변경되었습니다. 친구 목록을 확인해 주세요.',SOCIAL_FORBIDDEN:'현재 계정에서는 이 작업을 완료할 수 없습니다.',REQUEST_CHANGED:'친구 요청 상태가 변경되었습니다. 최신 목록을 확인해 주세요.',CONFLICT:'친구 요청 상태가 변경되었습니다. 최신 목록을 확인해 주세요.',SOCIAL_LIMIT:'요청이 많습니다. 잠시 후 다시 시도해 주세요.',LIMIT:'요청이 많습니다. 잠시 후 다시 시도해 주세요.',INVALID_MESSAGE:'메세지는 1자부터 4,000자까지 입력할 수 있습니다.',CLIENT_ID_REUSED:'메세지 내용을 다시 확인한 뒤 전송해 주세요.'};
 function errorText(error,fallback){const code=String(error?.code||error?.message||'');for(const[key,value]of Object.entries(errors))if(code.includes(key)||String(error?.message||'').includes(key))return value;return fallback;}
 function current(s){try{return active===s&&s.dialog.open&&s.bridge.current(s.context)===true;}catch{return false;}}
 function status(s,copy='',tone='info'){s.status.textContent=copy;s.status.dataset.tone=tone;s.status.hidden=!copy;}
 function reset({restoreFocus=false}={}){
  const s=active;active=null;if(!s)return;let canRestore=false;try{canRestore=s.bridge.current(s.context)===true;}catch{}
  s.closed=true;s.threadTicket++;clearTimeout(s.refreshTimer);clearInterval(s.guard);s.unsubscribe?.();
  s.drafts.clear();s.attempts.clear();s.messages=[];s.snapshot=null;s.composer.value='';s.login.value='';s.messageList.replaceChildren();s.friendList.replaceChildren();s.contacts.replaceChildren();
  if(s.dialog.open)s.dialog.close();s.dialog.remove();
  if(restoreFocus&&canRestore){let target;try{target=typeof s.focus==='function'?s.focus():s.focus;}catch{}if(target?.isConnected&&!target.closest('[hidden],[inert]'))try{target.focus({preventScroll:true});}catch{}}
 }
 function close(options={}){reset({restoreFocus:options.restoreFocus!==false});return true;}
 function rememberDraft(s){if(s.peerId)s.drafts.set(s.peerId,s.composer.value);}
 function navigation(s){
  const page=mobile.matches&&s.mode==='messages';
  if(page)s.dialog.dataset.mobilePage='true';else delete s.dialog.dataset.mobilePage;
  // The shared close renderer owns red X buttons. A page Back control must
  // leave that selector so its arrow is not replaced by a close drawing.
  s.closeButton.classList.toggle('snote-popup-close',!page);s.closeButton.classList.toggle('sm-page-back',page);
  if(page){s.closeButton.dataset.snoteIconSizing='static';if(s.closeButton.dataset.back!=='true'){s.closeButton.removeAttribute('style');s.closeButton.classList.remove('snote-flat-icon-control');}}
  else delete s.closeButton.dataset.snoteIconSizing;
  s.closeButton.setAttribute('aria-label',page?(s.peerId?'대화 목록으로 돌아가기':'이전 화면으로 돌아가기'):'친구와 메세지 닫기');
  if(page&&s.closeButton.dataset.back!=='true'){
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS('http://www.w3.org/2000/svg','path');
   svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');path.setAttribute('d','M19 12H5m7-7-7 7 7 7');svg.append(path);s.closeButton.replaceChildren(svg);s.closeButton.dataset.back='true';
  }else if(!page&&s.closeButton.dataset.back==='true'){s.closeButton.textContent='×';delete s.closeButton.dataset.back;}
 }
 function leaveThread(s){
  ++s.openIntent;status(s);rememberDraft(s);s.peerId=null;s.messages=[];s.historyLoaded=false;s.threadTicket++;s.historyTask=null;s.historyAgain=false;
  renderContacts(s);renderConversation(s);(mobile.matches?s.closeButton:s.contactQuery).focus({preventScroll:true});
 }
 function navigateBack(s){
  if(!current(s))return;
  if(mobile.matches&&s.mode==='messages'&&s.peerId)leaveThread(s);else close();
 }
 function setMode(s,mode){
  if(!current(s))return;
  ++s.openIntent;rememberDraft(s);s.mode=mode==='messages'?'messages':'friends';s.dialog.dataset.mode=s.mode;
  s.title.textContent=s.mode==='friends'?'친구':'메세지';s.subtitle.textContent=s.mode==='friends'?'아이디로 친구를 추가하고 메세지를 주고받으세요.':'추가한 친구와 나누는 일대일 대화';
  s.friendsPanel.hidden=s.mode!=='friends';s.messagesPanel.hidden=s.mode!=='messages';status(s);
  if(s.mode==='friends'){renderFriends(s);s.login.focus({preventScroll:true});}
  else{renderContacts(s);if(s.peerId)void loadHistory(s,{quiet:true});else renderConversation(s);}navigation(s);
 }
 function validateSnapshot(data){
  if(!data||typeof data.self?.id!=='string'||!['friends','incoming','outgoing','conversations'].every(key=>Array.isArray(data[key])&&data[key].length<=2000))throw Error('INVALID_SNAPSHOT');
  if(data.friends.some(peer=>!peer||typeof peer.id!=='string'||peer.isCompanyFriend!==undefined&&typeof peer.isCompanyFriend!=='boolean'||peer.canRemove!==undefined&&typeof peer.canRemove!=='boolean'||!(typeof peer.pairId==='string'&&Number.isInteger(peer.version)||peer.isCompanyFriend===true&&peer.pairId===null&&peer.version===null)))throw Error('INVALID_SNAPSHOT');
  if([...data.incoming,...data.outgoing].some(row=>!row||typeof row.id!=='string'||typeof row.peer?.id!=='string'||!Number.isInteger(row.version)))throw Error('INVALID_SNAPSHOT');
  const friends=new Map();for(const peer of data.friends){if(peer.id===data.self.id)continue;const prior=friends.get(peer.id);if(!prior||peer.isCompanyFriend===true&&prior.isCompanyFriend!==true)friends.set(peer.id,peer);}
  const companyIds=new Set([...friends.values()].filter(peer=>peer.isCompanyFriend===true).map(peer=>peer.id));
  return {...data,friends:[...friends.values()],incoming:data.incoming.filter(row=>!companyIds.has(row.peer.id)),outgoing:data.outgoing.filter(row=>!companyIds.has(row.peer.id))};
 }
 function queueRefresh(s){if(!current(s))return reset();s.refreshAgain=true;if(s.refreshTask||s.refreshTimer)return;s.refreshTimer=setTimeout(()=>{s.refreshTimer=null;void refresh(s);},100);}
 async function refresh(s){
  if(!current(s))return;if(s.refreshTask){s.refreshAgain=true;return s.refreshTask;}
  s.refreshAgain=false;
  s.refreshTask=Promise.resolve().then(async()=>{
   try{
    const value=validateSnapshot(await s.bridge.snapshot(s.context));if(!current(s))return;
    s.snapshot=value;s.self.textContent='내 아이디 · '+(clean(value.self.loginId,254)||'확인 중');
    if(s.peerId&&!value.friends.some(peer=>peer.id===s.peerId)){rememberDraft(s);s.drafts.delete(s.peerId);s.attempts.delete(s.peerId);s.peerId=null;s.messages=[];s.historyLoaded=false;s.threadTicket++;status(s,'친구 등록 상태가 변경되어 대화를 종료했습니다.');}
    renderFriends(s);renderContacts(s);renderConversation(s,{paintOnly:true});
    if(s.mode==='messages'&&s.peerId)void loadHistory(s,{quiet:true});return true;
   }catch(error){if(current(s))status(s,errorText(error,'친구와 메세지를 불러오지 못했습니다. 다시 시도해 주세요.'),'error');}
   finally{s.refreshTask=null;if(current(s)&&s.refreshAgain)queueRefresh(s);}
  });return s.refreshTask;
 }
 function empty(copy,detail){const e=node('div',null,'sm-empty');e.append(node('strong',copy));if(detail)e.append(node('p',detail));return e;}
 async function mutate(s,operation,success){
  if(!current(s)||s.mutating)return;s.mutating=true;controls(s);status(s);
  try{const result=await operation();if(!current(s))return;status(s,typeof success==='function'?success(result):success,'success');await refresh(s);}
  catch(error){if(current(s)){status(s,errorText(error,'요청을 완료하지 못했습니다. 다시 시도해 주세요.'),'error');queueRefresh(s);}}
  finally{if(current(s)){s.mutating=false;controls(s);}}
 }
 function controls(s){
  const busy=s.mutating||!s.snapshot;s.add.disabled=busy;s.login.disabled=s.mutating;
  for(const e of s.friendList.querySelectorAll('button'))e.disabled=busy;
  const peer=s.snapshot?.friends.find(row=>row.id===s.peerId),sending=s.sending.has(s.peerId);
  s.composer.disabled=!peer||sending;s.send.disabled=!peer||sending||!s.composer.value.trim()||s.composer.value.length>limit;
  s.send.textContent=sending?'전송 중…':'전송';s.counter.textContent=s.composer.value.length.toLocaleString('ko-KR')+' / 4,000';
 }
 function renderFriends(s){
  if(!s.snapshot){s.friendList.replaceChildren(empty('친구 목록을 불러오고 있습니다.'));return;}
  const tabs=[['friends','친구',s.snapshot.friends.length],['incoming','받은 요청',s.snapshot.incoming.length],['outgoing','보낸 요청',s.snapshot.outgoing.length]];
  for(const[key,label,count]of tabs){const target=s.tabs.get(key);target.textContent=label+' '+count;target.setAttribute('aria-selected',String(s.tab===key));}
  const rows=s.snapshot[s.tab],fragment=document.createDocumentFragment();
  const signature=JSON.stringify([s.tab,rows]);if(s.friendsSignature===signature){controls(s);return;}s.friendsSignature=signature;
  const targets=new Map();
  if(s.tab==='friends')for(const group of friendGroups(rows)){
   const section=node('section',null,'sm-friend-group');section.dataset.friendGroup=group.id;section.setAttribute('aria-label',group.title);section.append(groupHeading(group));
   if(group.id==='company')section.append(node('p','같은 상사의 직원은 자동으로 표시됩니다.','sm-group-hint'));
   if(!group.rows.length)section.append(node('p',group.id==='company'?'같은 상사에 등록된 다른 직원이 없습니다.':'아이디로 추가한 친구가 없습니다.','sm-group-empty'));
   targets.set(group.id,section);fragment.append(section);
  }
  else if(!rows.length)fragment.append(empty(s.tab==='incoming'?'받은 친구 요청이 없습니다.':'보낸 친구 요청이 없습니다.'));
  for(const row of rows){
   const peer=s.tab==='friends'?row:row.peer,item=node('article',null,'sm-friend-row'),info=node('div',null,'sm-peer-info'),actions=node('div',null,'sm-row-actions');info.append(node('strong',name(peer)),node('span',clean(peer.loginId,254)));item.append(avatar(peer),info,actions);
   if(s.tab==='friends'){
    const chat=button('메세지','sm-button sm-button-soft');chat.setAttribute('aria-label',name(peer)+'에게 메세지');
    chat.onclick=()=>{setMode(s,'messages');selectPeer(s,peer.id);};
    actions.append(chat);
    if(peer.isCompanyFriend!==true&&peer.canRemove!==false){const remove=button('삭제','sm-button sm-button-text');remove.setAttribute('aria-label',name(peer)+' 친구 삭제');remove.onclick=async()=>{if(!current(s)||s.mutating)return;const accepted=await window.snoteConfirm(name(peer)+'님을 친구 목록에서 삭제하시겠습니까?',{title:'친구 삭제',danger:true,isCurrent:()=>current(s),returnFocus:remove});if(accepted===true&&current(s))void mutate(s,()=>s.bridge.remove(s.context,{peerId:peer.id,pairId:peer.pairId,version:peer.version}),'친구 목록에서 삭제했습니다.');};actions.append(remove);}
   }else{
    const action=s.tab==='incoming'?'accept':'cancel',accept=button(s.tab==='incoming'?'수락':'취소','sm-button '+(s.tab==='incoming'?'sm-button-primary':'sm-button-text'));
    accept.onclick=()=>void mutate(s,()=>s.bridge.respond(s.context,{action,pairId:row.id,version:row.version}),action==='accept'?'친구로 등록했습니다.':'친구 요청을 취소했습니다.');actions.append(accept);
    if(s.tab==='incoming'){const decline=button('거절','sm-button sm-button-text');decline.onclick=()=>void mutate(s,()=>s.bridge.respond(s.context,{action:'decline',pairId:row.id,version:row.version}),'친구 요청을 거절했습니다.');actions.append(decline);}
   }
   if(s.tab==='friends')targets.get(peer.isCompanyFriend===true?'company':'personal').append(item);else fragment.append(item);
  }
  s.friendList.replaceChildren(fragment);controls(s);
 }
 function friendGroups(rows){return [{id:'company',title:'상사 친구',rows:rows.filter(peer=>peer.isCompanyFriend===true)},{id:'personal',title:'친구',rows:rows.filter(peer=>peer.isCompanyFriend!==true)}];}
 function groupHeading(group){const heading=node('h3',null,'sm-group-heading');heading.append(node('span',group.title),node('span',String(group.rows.length),'sm-group-count'));return heading;}
 function conversation(s,peerId){return s.snapshot?.conversations.find(row=>row.friendId===peerId);}
 function renderContacts(s){
  if(!s.snapshot){s.contacts.replaceChildren(empty('친구 목록을 불러오고 있습니다.'));return;}
  const query=s.contactQuery.value.trim().toLocaleLowerCase('ko-KR'),rows=s.snapshot.friends.filter(peer=>[peer.name,peer.loginId].some(value=>String(value||'').toLocaleLowerCase('ko-KR').includes(query))).sort((a,b)=>String(conversation(s,b.id)?.lastMessage?.createdAt||'').localeCompare(String(conversation(s,a.id)?.lastMessage?.createdAt||''))||name(a).localeCompare(name(b),'ko'));
  const signature=JSON.stringify([query,s.peerId,rows,s.snapshot.conversations]);if(s.contactsSignature===signature)return;s.contactsSignature=signature;
  const fragment=document.createDocumentFragment();
  if(!rows.length){const e=empty(query?'일치하는 친구가 없습니다.':'친구를 추가하고 대화를 시작하세요.');if(!query){const add=button('친구 추가','sm-button sm-button-soft');add.onclick=()=>setMode(s,'friends');e.append(add);}fragment.append(e);}
  for(const group of friendGroups(rows)){
   if(!group.rows.length)continue;const section=node('section',null,'sm-contact-group');section.dataset.contactGroup=group.id;section.setAttribute('aria-label',group.title);section.append(groupHeading(group));
   for(const peer of group.rows){
   const c=conversation(s,peer.id),entry=button(null,'sm-contact'),copy=node('span',null,'sm-contact-copy'),line=node('span',null,'sm-contact-title');entry.dataset.peerId=peer.id;entry.setAttribute('aria-pressed',String(peer.id===s.peerId));
   line.append(node('strong',name(peer)));if(c?.lastMessage?.createdAt)line.append(node('time',time(c.lastMessage.createdAt)));
   copy.append(line,node('span',preview(c?.lastMessage?.body)||clean(peer.loginId,254),'sm-contact-preview'));entry.append(avatar(peer),copy);
   if(Number.isSafeInteger(c?.unreadCount)&&c.unreadCount>0)entry.append(node('span',c.unreadCount>99?'99+':String(c.unreadCount),'sm-unread'));
   entry.onclick=()=>selectPeer(s,peer.id);section.append(entry);
   }
   fragment.append(section);
  }
  s.contacts.replaceChildren(fragment);
 }
 function selectPeer(s,peerId){
  if(!current(s)||!s.snapshot?.friends.some(peer=>peer.id===peerId))return;
  ++s.openIntent;status(s);rememberDraft(s);s.peerId=peerId;s.messages=[];s.historyLoaded=false;s.before=null;s.hasMore=false;s.lastReadSeq='0';s.threadTicket++;s.historyTask=null;s.historyAgain=false;s.dialog.dataset.conversation='true';s.composer.value=s.drafts.get(peerId)||'';s.chatStatus.textContent='';s.chatStatus.hidden=true;
  renderContacts(s);renderConversation(s);void loadHistory(s);if(!mobile.matches)s.composer.focus({preventScroll:true});else s.closeButton.focus({preventScroll:true});
 }
 function renderConversation(s,{paintOnly=false,older=false,stick=false}={}){
  const peer=s.snapshot?.friends.find(row=>row.id===s.peerId);s.chat.hidden=!peer;s.noChat.hidden=!!peer;navigation(s);
  if(!peer){delete s.dialog.dataset.conversation;s.historyLoaded=false;s.chatName.textContent='';s.chatId.textContent='';s.messageList.replaceChildren();controls(s);return;}
  if(s.chatName.textContent!==name(peer))s.chatName.textContent=name(peer);if(s.chatId.textContent!==clean(peer.loginId,254))s.chatId.textContent=clean(peer.loginId,254);controls(s);if(paintOnly)return;
  const top=s.messageList.scrollTop,height=s.messageList.scrollHeight,nearBottom=height-top-s.messageList.clientHeight<90,fragment=document.createDocumentFragment();let previousDay='';
  if(!s.messages.length&&s.historyLoaded)fragment.append(empty('첫 메세지를 보내보세요.',name(peer)+'님과 대화를 시작합니다.'));
  for(const message of s.messages){
   const day=dateKey(message.createdAt);if(day&&day!==previousDay){fragment.append(node('div',dateLabel(message.createdAt),'sm-day'));previousDay=day;}
   const row=node('article',null,'sm-message '+(message.senderId===s.snapshot.self.id?'is-own':'is-peer'));row.dataset.seq=message.seq;
   const bubble=node('p',message.body,'sm-bubble'),clock=node('time',time(message.createdAt),'sm-message-time');clock.dateTime=message.createdAt;row.append(bubble,clock);fragment.append(row);
  }
  s.messageList.replaceChildren(fragment);s.older.hidden=!s.hasMore;s.older.disabled=!!s.historyTask;
  if(older)s.messageList.scrollTop=top+s.messageList.scrollHeight-height;
  else if(stick||nearBottom)s.messageList.scrollTop=s.messageList.scrollHeight;
  else{s.messageList.scrollTop=top;s.newMessages.hidden=false;}
 }
 function mergeMessages(s,items){
  const previous=s.messages,merged=new Map(previous.map(row=>[row.seq,row]));
  for(const row of items){if(!row||typeof row.id!=='string'||!digits(row.seq)||typeof row.senderId!=='string'||typeof row.body!=='string'||row.body.length>limit||!stamp(row.createdAt))throw Error('INVALID_HISTORY');const old=merged.get(row.seq);if(!old||['id','seq','senderId','body','createdAt'].some(key=>old[key]!==row[key]))merged.set(row.seq,{id:row.id,seq:row.seq,senderId:row.senderId,body:row.body,createdAt:row.createdAt});}
  const next=[...merged.values()].sort((a,b)=>compare(a.seq,b.seq)),changed=next.length!==previous.length||next.some((row,index)=>row!==previous[index]);if(changed)s.messages=next;return changed;
 }
 async function loadHistory(s,{older=false,quiet=false}={}){
  if(!current(s)||!s.peerId)return;
  if(s.historyTask){s.historyAgain=!older;return s.historyTask;}
  const peerId=s.peerId,ticket=s.threadTicket,before=older?s.before:null;if(older&&!before)return;
  if(!quiet&&!older){s.chatStatus.textContent='대화를 불러오고 있습니다.';s.chatStatus.hidden=false;}
  const task=Promise.resolve().then(async()=>{
   try{
    const result=await s.bridge.history(s.context,{peerId,before});if(!current(s)||s.peerId!==peerId||s.threadTicket!==ticket)return;
    if(result?.peerId!==peerId||!Array.isArray(result.items)||result.items.length>50||!digits(result.lastReadSeq))throw Error('INVALID_HISTORY');
    const changed=mergeMessages(s,result.items);s.historyLoaded=true;s.lastReadSeq=result.lastReadSeq;
    if(older||!s.before){s.before=digits(result.nextBefore)?result.nextBefore:null;s.hasMore=result.hasMore===true&&!!s.before;}
    s.chatStatus.textContent='';s.chatStatus.hidden=true;if(changed||!s.messageList.childElementCount)renderConversation(s,{older,stick:!quiet&&!older});else{s.older.hidden=!s.hasMore;s.older.disabled=false;}void markRead(s);
   }catch(error){if(current(s)&&s.peerId===peerId&&s.threadTicket===ticket){s.chatStatus.textContent=errorText(error,'대화를 불러오지 못했습니다. 다시 시도해 주세요.');s.chatStatus.hidden=false;}}
   finally{if(s.historyTask===task)s.historyTask=null;if(current(s)&&s.peerId===peerId&&s.threadTicket===ticket){s.older.disabled=false;if(!s.messages.length)renderConversation(s);if(s.historyAgain){s.historyAgain=false;void loadHistory(s,{quiet:true});}}}
  });s.historyTask=task;return task;
 }
 async function markRead(s){
  if(!current(s)||!isViewing(s.peerId)||s.reading||s.messageList.scrollHeight-s.messageList.scrollTop-s.messageList.clientHeight>=90)return;
  const peerId=s.peerId,latest=s.messages.at(-1)?.seq;if(!digits(latest)||compare(latest,s.lastReadSeq)<=0)return;
  s.reading=true;
  try{const reply=await s.bridge.read(s.context,{peerId,readTo:latest});if(current(s)&&s.peerId===peerId&&reply?.peerId===peerId&&digits(reply.lastReadSeq)){s.lastReadSeq=reply.lastReadSeq;const c=conversation(s,peerId);if(c){if(!digits(c.lastMessage?.seq)||compare(c.lastMessage.seq,reply.lastReadSeq)<=0)c.unreadCount=0;c.lastReadSeq=reply.lastReadSeq;renderContacts(s);}}}
  catch{/* History remains usable when a read acknowledgement is delayed. */}
  finally{s.reading=false;if(current(s)&&s.peerId!==peerId)void markRead(s);}
 }
 async function send(s,event){
  event?.preventDefault();if(!current(s)||!s.peerId||s.sending.has(s.peerId))return;
  const peerId=s.peerId,body=s.composer.value;if(!body.trim()||body.length>limit)return;
  let attempt=s.attempts.get(peerId);if(!attempt||attempt.body!==body){attempt={body,clientId:crypto.randomUUID()};s.attempts.set(peerId,attempt);}
  s.sending.add(peerId);controls(s);s.chatStatus.textContent='';s.chatStatus.hidden=true;
  try{
   const response=await s.bridge.send(s.context,{peerId,clientId:attempt.clientId,body});if(!current(s))return;
   if(response?.peerId!==peerId||!response.message)throw Error('INVALID_SEND');
   s.attempts.delete(peerId);s.drafts.delete(peerId);
   if(s.peerId===peerId){if(s.composer.value===body)s.composer.value='';mergeMessages(s,[response.message]);s.historyLoaded=true;renderConversation(s,{stick:true});void markRead(s);}
   queueRefresh(s);
  }catch(error){if(current(s)&&s.peerId===peerId){s.chatStatus.textContent=errorText(error,'전송 결과를 확인하지 못했습니다. 같은 내용으로 다시 전송해도 중복 저장되지 않습니다.');s.chatStatus.hidden=false;}}
  finally{s.sending.delete(peerId);if(current(s)){controls(s);if(s.peerId===peerId&&!s.composer.disabled)s.composer.focus({preventScroll:true});}}
 }
 function build(bridge,context,mode,friendId){
  const dialog=node('dialog',null,'snote-popup-native sm-dialog');dialog.id='snote-friends-messages';dialog.dataset.mode=mode;dialog.setAttribute('aria-labelledby','snote-social-title');
  const closeButton=button('×','snote-popup-close sm-navigation');closeButton.setAttribute('aria-label','친구와 메세지 닫기');
  const header=node('header',null,'sm-header'),title=node('h2','친구'),subtitle=node('p','');title.id='snote-social-title';header.append(title,subtitle);
  const statusLine=node('p','', 'sm-status');statusLine.setAttribute('role','status');statusLine.setAttribute('aria-live','polite');statusLine.hidden=true;
  const friendsPanel=node('section',null,'sm-friends-panel'),addPanel=node('div',null,'sm-add-panel'),form=node('form',null,'sm-add-form'),label=node('label','아이디(이메일)'),login=node('input'),add=node('button','친구 요청','sm-button sm-button-primary');
  login.id='snote-social-login-'+(++serial);login.type='text';login.inputMode='email';login.autocomplete='off';login.maxLength=254;login.spellcheck=false;login.placeholder='친구의 로그인 아이디를 입력하세요';label.htmlFor=login.id;add.type='submit';form.append(label,login,add);const self=node('p','내 아이디 확인 중','sm-self');addPanel.append(form,self);friendsPanel.append(addPanel);
  const tablist=node('div',null,'sm-tabs');tablist.setAttribute('role','tablist');tablist.setAttribute('aria-label','친구 목록');const tabs=new Map();
  for(const[key,label]of [['friends','친구'],['incoming','받은 요청'],['outgoing','보낸 요청']]){const tab=button(label);tab.setAttribute('role','tab');tab.setAttribute('aria-selected',String(key==='friends'));tab.dataset.socialTab=key;tabs.set(key,tab);tablist.append(tab);}
  const friendList=node('div',null,'sm-friends-list');friendList.setAttribute('role','tabpanel');friendsPanel.append(tablist,friendList);
  const messagesPanel=node('section',null,'sm-messages-panel'),sidebar=node('aside',null,'sm-sidebar'),sideHeader=node('div',null,'sm-side-header'),addFriend=button('친구 추가','sm-button sm-button-text'),contactQuery=node('input');
  sideHeader.append(node('strong','친구'),addFriend);contactQuery.type='search';contactQuery.placeholder='친구 검색';contactQuery.setAttribute('aria-label','대화할 친구 검색');contactQuery.autocomplete='off';const contacts=node('div',null,'sm-contacts');sidebar.append(sideHeader,contactQuery,contacts);
  const noChat=empty('대화할 친구를 선택하세요.','친구와 나눈 메세지는 이곳에서 확인할 수 있습니다.');noChat.classList.add('sm-no-chat');
  const chat=node('section',null,'sm-chat'),chatHeader=node('header',null,'sm-chat-header'),back=button('‹','sm-chat-back'),peerInfo=node('div'),chatName=node('strong'),chatId=node('span');back.setAttribute('aria-label','친구 목록으로 돌아가기');peerInfo.append(chatName,chatId);chatHeader.append(back,peerInfo);
  const older=button('이전 메세지 더 보기','sm-history-more'),messageList=node('div',null,'sm-message-list');messageList.setAttribute('role','log');messageList.setAttribute('aria-label','대화 내용');messageList.tabIndex=-1;const newMessages=button('새 메세지 보기 ↓','sm-new-messages');newMessages.hidden=true;older.hidden=true;
  const chatStatus=node('p','', 'sm-chat-status');chatStatus.setAttribute('role','status');chatStatus.hidden=true;
  const composerForm=node('form',null,'sm-composer'),composer=node('textarea'),sendButton=node('button','전송','sm-button sm-button-primary'),counter=node('span','0 / 4,000','sm-counter');composer.rows=2;composer.maxLength=limit;composer.placeholder='메세지를 입력하세요';composer.setAttribute('aria-label','메세지 입력');composer.setAttribute('aria-describedby','snote-social-compose-hint');sendButton.type='submit';const composeHint=node('span','Enter 전송 · Shift+Enter 줄바꿈','sm-compose-hint');composeHint.id='snote-social-compose-hint';composerForm.append(composer,sendButton,composeHint,counter);chat.append(chatHeader,older,messageList,newMessages,chatStatus,composerForm);messagesPanel.append(sidebar,noChat,chat);
  dialog.append(closeButton,header,statusLine,friendsPanel,messagesPanel);document.body.append(dialog);
  const s={dialog,closeButton,bridge,context,mode,friendId,focus:document.activeElement,title,subtitle,status:statusLine,friendsPanel,messagesPanel,form,login,add,self,tabs,tab:'friends',friendList,contacts,contactQuery,chat,noChat,chatName,chatId,chatStatus,older,messageList,newMessages,composer,send:sendButton,counter,back,snapshot:null,peerId:null,messages:[],drafts:new Map(),attempts:new Map(),sending:new Set(),lastReadSeq:'0',before:null,hasMore:false,threadTicket:0,openIntent:0,historyTask:null,historyLoaded:false,historyAgain:false,reading:false,mutating:false,refreshTask:null,refreshAgain:false,refreshTimer:null,guard:null,unsubscribe:null};
  closeButton.onclick=()=>navigateBack(s);dialog.addEventListener('cancel',event=>{event.preventDefault();event.stopImmediatePropagation();navigateBack(s);});dialog.addEventListener('close',()=>{if(active===s&&!dialog.open)reset();});
  form.onsubmit=event=>{event.preventDefault();const loginId=login.value.trim();if(!loginId){status(s,'추가할 친구의 아이디를 입력해 주세요.','error');login.focus();return;}if(loginId.length>254||/[\u0000-\u0020]/.test(loginId)){status(s,'로그인 아이디(이메일)를 확인해 주세요.','error');return;}void mutate(s,async()=>{const result=await bridge.request(context,{loginId});if(current(s))login.value='';return result;},result=>result?.state==='accepted'?'이미 친구로 등록된 사용자입니다.':result?.alreadyProcessed?'기존 친구 요청이 있습니다. 받은 요청과 보낸 요청 목록을 확인해 주세요.':'친구 요청을 보냈습니다. 상대방이 수락하면 친구로 등록됩니다.');};
  for(const[key,tab]of tabs)tab.onclick=()=>{s.tab=key;renderFriends(s);};
  addFriend.onclick=()=>setMode(s,'friends');contactQuery.oninput=()=>renderContacts(s);back.onclick=()=>leaveThread(s);
  older.onclick=()=>void loadHistory(s,{older:true});newMessages.onclick=()=>{messageList.scrollTop=messageList.scrollHeight;messageList.focus({preventScroll:true});newMessages.hidden=true;void markRead(s);};messageList.onscroll=()=>{if(messageList.scrollHeight-messageList.scrollTop-messageList.clientHeight<90){if(document.activeElement===newMessages)messageList.focus({preventScroll:true});newMessages.hidden=true;void markRead(s);}};
  composer.oninput=()=>{rememberDraft(s);controls(s);};composer.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing&&event.keyCode!==229){event.preventDefault();void send(s);}});composerForm.onsubmit=event=>void send(s,event);
  return s;
 }
 function isViewing(peerId){
  const s=active;return !!s&&current(s)&&s.mode==='messages'&&typeof peerId==='string'&&s.peerId===peerId&&s.historyLoaded===true&&document.visibilityState!=='hidden'&&!document.hidden&&document.hasFocus()&&s.dialog.contains(document.activeElement)&&s.chat.getClientRects().length>0;
 }
 function raise(s){
  if(!current(s))return false;if(s.dialog.contains(document.activeElement))return true;
  // A native dialog keeps its top-layer position while open. Reopen this same
  // element synchronously to raise it, retaining drafts and other dialogs.
  // The queued close event is ignored above when the element is open again.
  try{s.dialog.close();if(active!==s||s.bridge.current(s.context)!==true){if(active===s)reset();return false;}s.dialog.showModal();window.SnoteMobilePopupHistory?.refresh();return current(s);}
  catch{if(active===s)reset();return false;}
 }
 async function openPeer(s,peerId){
  const intent=++s.openIntent,unchanged=()=>current(s)&&s.openIntent===intent&&s.mode==='messages';
  status(s,'대화 상대를 확인하고 있습니다.');
  // Do not select from an old snapshot or let a late alert replace a more
  // recent manual choice. A snapshot already in flight predates this request.
  if(s.refreshTask)await s.refreshTask;if(!unchanged())return false;
  const refreshed=await refresh(s);if(!unchanged())return false;
  if(refreshed!==true){status(s,'대화 상대를 확인하지 못했습니다. 다시 시도해 주세요.','error');return false;}
  if(!s.snapshot.friends.some(peer=>peer.id===peerId)){status(s,'친구를 찾지 못했습니다. 친구 등록 상태를 확인해 주세요.','error');return false;}
  selectPeer(s,peerId);return true;
 }
 function open(mode='friends',{bridge=window.snoteFriendsMessagesBridge,friendId=null,returnFocus=null}={}){
  if(active&&current(active)&&active.bridge===bridge){const s=active;if(!raise(s))return false;if(returnFocus)s.focus=returnFocus;setMode(s,mode);if(friendId)return openPeer(s,friendId);queueRefresh(s);return true;}
  reset();let context;try{context=bridge?.context?.();if(!context||bridge.current(context)!==true)return false;}catch{return false;}
  const s=build(bridge,context,mode==='messages'?'messages':'friends',friendId);if(returnFocus)s.focus=returnFocus;active=s;
  try{s.dialog.showModal();}catch{reset();return false;}
  setMode(s,s.mode);s.unsubscribe=bridge.subscribe?.(context,event=>{if(event?.reason==='reset'||!current(s))reset();else queueRefresh(s);});s.guard=setInterval(()=>{if(!current(s))reset();},600);
  if(friendId)return openPeer(s,friendId);void refresh(s);return true;
 }
 addEventListener('snote:auth-reset',()=>reset());addEventListener('pagehide',()=>reset());
 mobile.addEventListener('change',()=>{if(active)navigation(active);});
 document.addEventListener('visibilitychange',()=>{const s=active;if(s&&!document.hidden){if(current(s)){queueRefresh(s);void markRead(s);}else reset();}});
 addEventListener('focus',()=>{const s=active;if(s&&current(s)){queueRefresh(s);void markRead(s);}});
 window.SnoteFriendsMessages=Object.freeze({open,close,reset,isViewing,active:()=>!!active});
})();
