/* Vehicle-scoped sharing. Foreign datasets are never copied into this dealer's caches. */
(()=>{'use strict';if(window.snoteVehicleSharing)return;window.snoteVehicleSharing=true;
 const bridge=()=>window.snoteVehicleShareBridge,UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
 const accepted=item=>item?.state==='accepted',states={pending:'응답 대기',accepted:'수락 완료',rejected:'거부 완료'};
 const permissions=Object.freeze({read:{label:'읽기',edit:false,delete:false,description:'차량 정보와 사진·서류 조회'},edit:{label:'수정',edit:true,delete:false,description:'조회 및 차량 정보 수정'},delete:{label:'삭제',edit:false,delete:true,description:'조회 및 차량을 휴지통으로 이동'},all:{label:'모든 권한',edit:true,delete:true,description:'조회·차량 정보 수정·휴지통 이동'}});
 const preset=value=>typeof value==='string'&&Object.hasOwn(permissions,value)?permissions[value]:null;
 const routePage=()=>typeof route==='string'?route:'',inSales=()=>routePage()==='sell';
 const symbol='<svg class="snote-share-action-symbol" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
 const disk='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M5 3h12l4 4v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM7 3v6h9V3M7 21v-7h10v7M13 5v2"/></svg>';
 const trash='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg>';
 const dialog=document.createElement('dialog');dialog.id='snote-vehicle-sharing';dialog.setAttribute('aria-labelledby','vehicle-sharing-title');dialog.innerHTML='<div class="vehicle-sharing-frame"><button type="button" class="snote-popup-close" aria-label="차량 공유 닫기">×</button><header><h2 id="vehicle-sharing-title">차량 공유</h2><p id="vehicle-sharing-subtitle"></p></header><p id="vehicle-sharing-status" role="status"></p><main id="vehicle-sharing-body"></main></div>';document.body.append(dialog);
 const body=dialog.querySelector('main'),status=dialog.querySelector('[role=status]'),title=dialog.querySelector('h2'),subtitle=dialog.querySelector('header p');let session=null,sequence=0,urls=[];
 const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
 const current=s=>!!s&&session===s&&dialog.open&&!inSales()&&routePage()===s.route&&bridge()?.current(s.context)&&(s.mode!=='owner'||s.carId==null||String(activeCarId)===String(s.carId));
 const grant=value=>UUID.test(value?.invitationId||'')&&Number.isSafeInteger(value?.version)&&value.version>0?{invitationId:value.invitationId,version:value.version}:null;
 const sameGrant=(a,b)=>a===null&&b===null||!!a&&!!b&&a.invitationId===b.invitationId&&a.version===b.version;
 function capability(value){const p=preset(value?.permission),access=grant(value),native=value?.nativeAccess===true&&value.permission==='all'&&value.invitationId===null&&value.version===null;
  const valid=value?.apiVersion===2&&value.canRead===true&&!!p&&value.canEdit===p.edit&&value.canDelete===p.delete&&(native||value.nativeAccess===false&&!!access);
  return {permission:valid?value.permission:null,canEdit:valid&&p.edit,canDelete:valid&&p.delete,access:native?null:access,valid};}
 function release(){urls.forEach(URL.revokeObjectURL);urls=[];}
 function close(){++sequence;if(session?.timer)clearInterval(session.timer);if(session?.permissionTimer)clearInterval(session.permissionTimer);session=null;release();dialog.close();body.replaceChildren();status.textContent='';}
 dialog.querySelector('.snote-popup-close').onclick=close;dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
 function error(e){const message=String(e?.message||'');return /RECIPIENT_CHANGED|FRIEND_CHANGED/.test(message)?'선택한 친구의 정보가 변경되었습니다. 친구 목록에서 다시 선택해 주세요.':/FRIENDS_UNAVAILABLE/.test(message)?'친구 목록을 확인하지 못했습니다. 다시 불러온 뒤 선택해 주세요.':/INVALID_VEHICLE_MEMO/.test(message)?'차량 메모는 제어문자 없이 2,000자 이내로 입력해 주세요.':/SHARE_ACCESS_CHANGED/.test(message)?'공유 권한이 변경되었습니다. 최신 권한을 확인해 주세요.':/CAR_NOT_FOUND/.test(message)?'차량이 삭제되었거나 더 이상 공유되지 않습니다.':/CONFLICT/.test(message)?'다른 딜러가 먼저 수정했습니다. 다시 불러온 뒤 변경해 주세요.':/DEALER_NOT_FOUND/.test(message)?'아이디가 일치하는 활성 딜러 계정을 찾을 수 없습니다.':/SELF_SHARE/.test(message)?'본인 차량은 본인에게 공유할 수 없습니다.':/SHARE_LIMIT/.test(message)?'차량당 최대 30명까지 공유할 수 있습니다.':/FORBIDDEN|SHARE_ACCESS_REQUIRED|42501/.test(message+' '+e?.code)?'차량 공유 권한이 없거나 공유가 해제되었습니다.':/PGRST202|42P01/.test(e?.code||'')?'차량 공유 DB 연결을 확인해 주세요.':'서버 응답을 확인하지 못했습니다. 입력은 유지되며 다시 시도할 수 있습니다.';}
 function note(message,bad=false,success=false){const popup=!!message&&(bad||success),s=session,generation=sequence,view=s?.view,mode=s?.mode,carId=s?.carId;status.textContent=popup?'':message;status.classList.toggle('is-error',!popup&&bad);if(popup)window.snoteNotify(message,{tone:bad?'error':'success',isCurrent:s?()=>current(s)&&s.view===view&&s.mode===mode&&s.carId===carId:()=>dialog.open&&sequence===generation});}
 const scope=(s,action,extra={})=>({p_action:action,p_company:s.companyId,p_owner:s.ownerId,p_car:s.carId,...extra});
 async function request(s,action,extra={}){const view=s.view;if(!current(s))throw Error('CONTEXT_CHANGED');const value=await bridge().rpc(s.context,scope(s,action,extra));if(!current(s)||s.view!==view)throw Error('CONTEXT_CHANGED');return value;}
 function changed(){window.dispatchEvent(new Event('snote-vehicle-sharing-updated'));window.dispatchEvent(new Event('snote-vehicle-changed'));}
 function permissionSelect(value,label){const select=node('select');select.setAttribute('aria-label',label);for(const[key,p]of Object.entries(permissions)){const option=node('option',p.label);option.value=key;select.append(option);}select.value=preset(value)?value:'read';return select;}
 function begin(label){if(inSales())return null;close();const context=bridge()?.context();title.textContent=label;subtitle.textContent='';dialog.showModal();if(!context){note('온라인 딜러 계정으로 로그인한 뒤 이용해 주세요.',true);return null;}const s={context,route:routePage(),id:++sequence,permissionDrafts:new Map()};session=s;note('불러오는 중…');s.timer=setInterval(()=>{if(session!==s){clearInterval(s.timer);return;}if(!current(s))close();},250);return s;}
 async function outgoing(s){
  const revision=s.outgoingVersion=(s.outgoingVersion||0)+1,entries=await request(s,'outgoing');if(!current(s)||s.outgoingVersion!==revision)return;if(!Array.isArray(entries))throw Error('INVALID_RESPONSE');
  const list=body.querySelector('.vehicle-sharing-recipients');if(!list)return;list.replaceChildren();if(!entries.length)list.append(node('p','아직 초대한 딜러가 없습니다.','vehicle-sharing-empty'));
  for(const item of entries){const row=node('div',null,'vehicle-sharing-recipient'),info=node('div'),actions=node('div',null,'vehicle-sharing-recipient-actions');row.dataset.shareState=states[item.state]?item.state:'unknown';
   const access=grant(item),known=!!preset(item.permission)&&!!access,editable=known&&item.state!=='rejected',draft=s.permissionDrafts.get(item.invitationId);
   info.append(node('strong',item.name||'딜러'),node('small',item.email),node('span',(states[item.state]||'상태 확인 필요')+' · '+(preset(item.permission)?.label||'권한 확인 필요'),'vehicle-sharing-state'));
   const select=permissionSelect(item.permission,(item.email||'딜러')+' 공유 권한');if(!known){const unknown=node('option','권한 확인 필요');unknown.value='';select.prepend(unknown);select.value='';}
   if(draft&&draft.version===item.version&&preset(draft.permission))select.value=draft.permission;
   const save=node('button',null,'vehicle-sharing-permission-save');save.type='button';save.innerHTML=disk;save.setAttribute('aria-label',(item.email||'딜러')+' 공유 권한 저장');save.dataset.tooltip='공유 권한 저장';select.disabled=!editable;save.disabled=!editable||select.value===item.permission;
   select.onchange=()=>{if(!editable)return;s.permissionDrafts.set(item.invitationId,{permission:select.value,version:item.version});save.disabled=select.value===item.permission;};
   const text=accepted(item)?'공유 해제':item.state==='pending'?'초대 취소':'초대 기록 삭제',remove=node('button',text);remove.type='button';
   save.onclick=async()=>{if(!current(s)||!editable||!preset(select.value)||select.value===item.permission||row.dataset.busy==='true')return;const desired=select.value;row.dataset.busy='true';select.disabled=true;save.disabled=true;remove.disabled=true;
    try{const result=await request(s,'permissions',{p_target:item.id,p_permission:desired,p_access:access});
     if(result?.ok!==true||result.apiVersion!==2||result.recipientId!==item.id||result.invitationId!==access.invitationId||!Number.isSafeInteger(result.version)||result.version<=access.version||result.permission!==desired||!states[result.state])throw Error('INVALID_RESPONSE');
     if(current(s)){s.permissionDrafts.delete(item.invitationId);await outgoing(s);if(!current(s))return;note('공유 권한을 저장했습니다.',false,true);changed();}
    }catch(e){if(current(s)){note(error(e),true);select.value=item.permission;s.permissionDrafts.delete(item.invitationId);try{await outgoing(s);}catch(_){}}}
    finally{row.dataset.busy='false';if(current(s)&&row.isConnected){select.disabled=!editable;save.disabled=select.value===item.permission;remove.disabled=false;}}
   };
   remove.onclick=async()=>{if(!current(s)||row.dataset.busy==='true'||row.dataset.confirming==='true')return;const generation=s.outgoingVersion,valid=()=>current(s)&&s.outgoingVersion===generation&&row.isConnected&&row.dataset.busy!=='true'&&row.dataset.confirming==='true';row.dataset.confirming='true';let acceptedAction;try{acceptedAction=await window.snoteConfirm((item.email||'딜러')+'님의 '+(accepted(item)?'차량 공유를 해제할까요?':item.state==='pending'?'차량 공유 초대를 취소할까요?':'초대 기록을 삭제할까요?'),{isCurrent:valid});if(!acceptedAction||!valid())return;}finally{row.dataset.confirming='false';}row.dataset.busy='true';remove.disabled=true;select.disabled=true;save.disabled=true;
    try{const result=await request(s,'revoke',{p_target:item.id});if(result?.ok!==true||result.apiVersion!==2)throw Error('INVALID_RESPONSE');if(current(s)){s.permissionDrafts.delete(item.invitationId);await outgoing(s);if(!current(s))return;note(accepted(item)?'공유를 해제했습니다.':'초대 기록을 삭제했습니다.',false,true);changed();}}
    catch(e){if(current(s)){note(error(e),true);row.dataset.busy='false';remove.disabled=false;select.disabled=!editable;save.disabled=!editable||select.value===item.permission;}}
   };
   actions.append(select,save,remove);row.append(info,actions);list.append(row);
  }
 }
 const socialBridge=()=>window.snoteFriendsBridge||window.snoteFriendsMessagesBridge,shareEmail=value=>typeof value==='string'&&value.trim().length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
 const friendCurrent=s=>{try{return current(s)&&!!s.friendContext&&typeof s.friendBridge?.current==='function'&&s.friendBridge.current(s.friendContext)===true;}catch{return false;}};
 function inviteState(s){
  if(!current(s)||!s.invite)return;const ui=s.invite,busy=s.sending===true;
  for(const tab of ui.tabs)tab.disabled=busy;ui.permission.disabled=busy;
  ui.submit.disabled=busy||s.inviteMode==='friends'&&(s.friendLoading||!s.selectedFriend||!s.selectedFriend.shareable||!friendCurrent(s));
  for(const input of ui.friends.querySelectorAll('input[type=radio]'))input.disabled=busy||input.dataset.shareable!=='true';
  ui.selection.hidden=s.inviteMode!=='friends'||!s.selectedFriend;ui.selection.textContent=s.selectedFriend?s.selectedFriend.name+' · '+s.selectedFriend.email:'';
 }
 function renderFriends(s){
  if(!current(s)||!s.invite)return;const ui=s.invite,list=ui.friends;list.replaceChildren();
  const copy=s.friendLoading?'친구 목록을 불러오는 중…':s.friendError||s.friendNotice||'';ui.friendStatus.textContent=copy;ui.friendStatus.hidden=!copy;ui.retry.hidden=!s.friendError||s.friendLoading;
  if(!s.friendLoading&&!s.friendError){const query=ui.search.value.trim().toLocaleLowerCase('ko'),friends=(s.friends||[]).filter(peer=>!query||[peer.name,peer.email].some(value=>value.toLocaleLowerCase('ko').includes(query)));
   if(!friends.length)list.append(node('p',query?'검색 결과가 없습니다.':'등록된 친구가 없습니다.','vehicle-sharing-empty'));
   for(const company of [true,false]){const peers=friends.filter(peer=>peer.isCompanyFriend===company);if(!peers.length)continue;const group=node('section',null,'vehicle-sharing-friend-group'),heading=node('h3',company?'상사 친구':'친구');heading.append(node('span',String(peers.length),'vehicle-sharing-group-count'));group.append(heading);
    for(const peer of peers){const label=node('label',null,'vehicle-sharing-friend'),radio=node('input'),avatar=node('span',Array.from(peer.name)[0]||'친','vehicle-sharing-avatar'),info=node('span',null,'vehicle-sharing-friend-info');radio.type='radio';radio.name='vehicle-sharing-friend';radio.value=peer.id;radio.dataset.shareable=String(peer.shareable);radio.disabled=!!s.sending||!peer.shareable;radio.checked=s.selectedFriend?.id===peer.id;label.dataset.peerId=peer.id;label.dataset.companyFriend=String(company);label.classList.toggle('is-selected',radio.checked);label.classList.toggle('is-unavailable',!peer.shareable);radio.setAttribute('aria-label',peer.name+' · '+peer.email);
     info.append(node('strong',peer.name),node('small',peer.email));if(!peer.shareable)info.append(node('small',peer.id===s.ownerId?'차량 소유자':'차량 공유 불가','vehicle-sharing-friend-unavailable'));
     radio.onchange=()=>{if(!current(s)||s.sending||!peer.shareable||!friendCurrent(s))return;s.selectedFriend=peer;s.friendNotice='';ui.friendStatus.textContent='';ui.friendStatus.hidden=true;for(const row of list.querySelectorAll('.vehicle-sharing-friend'))row.classList.toggle('is-selected',row.dataset.peerId===peer.id);inviteState(s);};
     radio.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();if(!radio.disabled){radio.checked=true;radio.dispatchEvent(new Event('change',{bubbles:true}));}}};label.append(radio,avatar,info);group.append(label);
    }list.append(group);
   }
  }inviteState(s);
 }
 function friendRows(s,data){
  if(data?.actorId!==s.context.userId||data?.companyId!==s.companyId||data?.self?.id!==s.context.userId||!Array.isArray(data.friends)||data.friends.length>2000)throw Error('INVALID_RESPONSE');const seen=new Set();
  return data.friends.map(peer=>{if(!UUID.test(peer?.id||'')||peer.id===s.context.userId||typeof peer.name!=='string'||typeof peer.loginId!=='string'||peer.loginId.length>320||typeof peer.isCompanyFriend!=='boolean'||typeof peer.canReceiveVehicleShare!=='boolean'||seen.has(peer.id))throw Error('INVALID_RESPONSE');seen.add(peer.id);return{id:peer.id,name:peer.name.trim().slice(0,120)||'딜러',email:peer.loginId.trim(),isCompanyFriend:peer.isCompanyFriend,shareable:peer.canReceiveVehicleShare&&peer.id!==s.ownerId&&shareEmail(peer.loginId)};}).sort((a,b)=>a.name.localeCompare(b.name,'ko')||a.id.localeCompare(b.id));
 }
 async function loadFriends(s){
  if(!current(s))return null;const ticket=s.friendRequest=(s.friendRequest||0)+1;s.friendLoading=true;s.friendError='';s.friendNotice='';renderFriends(s);
  try{const api=socialBridge(),context=api?.context?.();if(!context||context.userId!==s.context.userId||context.companyId!==s.companyId||api.current(context)!==true)throw Error('FRIENDS_UNAVAILABLE');s.friendBridge=api;s.friendContext=context;
   const response=await api.snapshot(context);if(!current(s)||s.friendRequest!==ticket)return null;if(!friendCurrent(s))throw Error('CONTEXT_CHANGED');const rows=friendRows(s,response),selected=s.selectedFriend;
   s.friends=rows;s.friendLoading=false;if(selected){const fresh=rows.find(peer=>peer.id===selected.id&&peer.email.toLowerCase()===selected.email.toLowerCase()&&peer.shareable);s.selectedFriend=fresh||null;if(!fresh)s.friendNotice='친구 정보가 변경되었습니다. 다시 선택해 주세요.';}
   renderFriends(s);return rows;
  }catch(e){if(current(s)&&s.friendRequest===ticket){s.friendLoading=false;s.friendError='친구 목록을 불러오지 못했습니다.';s.selectedFriend=null;renderFriends(s);}return null;}
 }
 async function ownerOpen(){
  if(inSales())return;const car=typeof cars!=='undefined'?cars.find(c=>c.id===activeCarId):null,s=begin('차량 공유');if(!s)return;s.mode='owner';s.companyId=s.context.companyId;s.ownerId=bridge().owner(car);s.carId=car?.id;
  if(!s.ownerId||!s.carId){note('차량 소유자를 확인하지 못했습니다.',true);return;}subtitle.textContent=[car.model,car.plate].filter(Boolean).join(' · ');s.inviteMode='friends';s.friends=[];s.selectedFriend=null;
  const form=node('form',null,'vehicle-sharing-invite'),tabs=node('div',null,'vehicle-sharing-methods'),content=node('div',null,'vehicle-sharing-method-content'),friends=node('section',null,'vehicle-sharing-method-panel'),emailPanel=node('section',null,'vehicle-sharing-method-panel');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','공유 대상 선택 방법');friends.id='vehicle-sharing-friends-panel';emailPanel.id='vehicle-sharing-email-panel';
  const friendTab=node('button','친구 선택'),emailTab=node('button','아이디 입력');for(const [tab,key,panel]of[[friendTab,'friends',friends],[emailTab,'email',emailPanel]]){tab.type='button';tab.setAttribute('role','tab');tab.dataset.inviteMethod=key;tab.id='vehicle-sharing-method-'+key;tab.setAttribute('aria-controls',panel.id);panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',tab.id);tabs.append(tab);}
  const search=node('input'),friendStatus=node('p',null,'vehicle-sharing-friend-status'),friendList=node('div',null,'vehicle-sharing-friends'),retry=node('button','다시 불러오기','vehicle-sharing-friends-retry');search.type='text';search.inputMode='search';search.setAttribute('role','searchbox');search.maxLength=254;search.placeholder='이름 또는 아이디 검색';search.setAttribute('aria-label','공유할 친구 검색');friendStatus.setAttribute('role','status');retry.type='button';retry.hidden=true;friends.append(search,friendStatus,retry,friendList);
  const label=node('label','공유할 딜러 아이디'),input=node('input');input.type='email';input.maxLength=254;input.autocomplete='off';input.placeholder='로그인 아이디를 입력하세요';input.setAttribute('aria-label','공유할 딜러 아이디');label.append(input);emailPanel.append(label);
  const rights=node('label','공유 권한'),select=permissionSelect('read','새 공유 권한'),footer=node('div',null,'vehicle-sharing-invite-footer'),selection=node('p',null,'vehicle-sharing-selection');rights.className='vehicle-sharing-invite-permission';rights.append(select);friends.append(selection);content.append(friends,emailPanel);const add=node('button','공유 초대','vehicle-sharing-invite-submit');add.type='submit';footer.append(rights,add);form.append(tabs,content,footer);
  const existing=node('section',null,'vehicle-sharing-existing');existing.setAttribute('aria-label','공유 현황');existing.append(node('h3','공유 현황'),node('section',null,'vehicle-sharing-recipients'));body.append(form,node('p','상대방 수락 후 공유됩니다.','vehicle-sharing-help'),existing);
  s.invite={tabs:[friendTab,emailTab],friends:friendList,friendStatus,retry,search,permission:select,submit:add,selection};
  function method(key,{reload=false}={}){if(!current(s)||s.sending)return;s.inviteMode=key;const isFriend=key==='friends';friends.hidden=!isFriend;emailPanel.hidden=isFriend;input.disabled=isFriend;input.required=!isFriend;for(const tab of s.invite.tabs){const active=tab.dataset.inviteMethod===key;tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;}inviteState(s);if(isFriend){if(reload)void loadFriends(s);friendTab.focus({preventScroll:true});}else emailTab.focus({preventScroll:true});}
  friendTab.onclick=()=>method('friends',{reload:true});emailTab.onclick=()=>method('email');tabs.onkeydown=event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const key=event.key==='Home'?'friends':event.key==='End'?'email':s.inviteMode==='friends'?'email':'friends';method(key,{reload:key==='friends'});(key==='friends'?friendTab:emailTab).focus();};
  search.oninput=()=>renderFriends(s);search.onkeydown=event=>{if(event.key==='Enter')event.preventDefault();};retry.onclick=()=>void loadFriends(s);method('friends');note('');void loadFriends(s);
  form.onsubmit=async event=>{event.preventDefault();if(!current(s)||s.sending||!preset(select.value)||!form.reportValidity())return;const mode=s.inviteMode,target=mode==='friends'?s.selectedFriend:null,email=target?.email||input.value.trim(),permission=select.value;if(mode==='friends'&&(!target?.shareable||!friendCurrent(s)))return;s.sending=true;inviteState(s);
   try{if(target){const fresh=await loadFriends(s);if(!current(s))return;if(!fresh)throw Error('FRIENDS_UNAVAILABLE');if(!friendCurrent(s)||!fresh.some(peer=>peer.id===target.id&&peer.email.toLowerCase()===email.toLowerCase()&&peer.shareable))throw Error('FRIEND_CHANGED');}
    await bridge().flush(s.context);if(!current(s)||target&&!friendCurrent(s))return;const result=await request(s,'grant',{p_email:email,p_permission:permission,...(target?{p_target:target.id}:{})});
    if(result?.ok!==true||result.apiVersion!==2||!UUID.test(result.recipientId||'')||target&&result.recipientId!==target.id||!states[result.state]||!UUID.test(result.invitationId||'')||!Number.isSafeInteger(result.version)||result.version<1||result.permission!==permission)throw Error('INVALID_RESPONSE');
    if(current(s)){await outgoing(s);if(!current(s))return;if(mode==='email'&&input.value.trim()===email)input.value='';if(target&&s.selectedFriend?.id===target.id)s.selectedFriend=null;note(result.state==='pending'?'차량 공유 초대를 보냈습니다. 상대가 수락하면 공유됩니다.':result.state==='accepted'?'이미 초대를 수락한 딜러입니다.':'이미 거부한 초대입니다. 초대 기록을 삭제한 뒤 다시 보낼 수 있습니다.',false,true);changed();renderFriends(s);}
   }catch(e){if(current(s)){if(/RECIPIENT_CHANGED/.test(String(e?.message||''))){s.selectedFriend=null;void loadFriends(s);}note(error(e),true);}}finally{s.sending=false;if(current(s))inviteState(s);}
  };
  try{await bridge().flush(s.context);await outgoing(s);if(current(s))note('');}catch(e){if(current(s))note(error(e),true);}
 }
 async function inbox(){const s=begin('공유받은 차량');if(!s)return;s.mode='inbox';try{const response=await bridge().rpc(s.context,{p_action:'incoming'});if(!current(s))return;if(!Array.isArray(response))throw Error('INVALID_RESPONSE');const items=response.filter(accepted);note('수락한 차량만 표시합니다. 공유 초대는 프로필의 알림에서 확인해 주세요.');const list=node('div',null,'vehicle-sharing-cars');body.append(list);if(!items.length)list.append(node('p','수락한 공유 차량이 없습니다.','vehicle-sharing-empty'));
   for(const item of items){const button=node('button',null,'vehicle-sharing-car');button.type='button';button.append(node('strong',window.SnoteVehicleListName?.car(item)||item.model||'차량'),node('span',[item.plate,item.ownerName,preset(item.permission)?.label||'권한 확인 필요'].filter(Boolean).join(' · ')));button.onclick=()=>edit(s,item);list.append(button);}
  }catch(e){if(current(s))note(error(e),true);}}
 async function openReceived(item){const s=begin('공유받은 차량');if(!s)return;try{const response=await bridge().rpc(s.context,{p_action:'incoming'});if(!current(s))return;if(!Array.isArray(response))throw Error('INVALID_RESPONSE');const found=response.filter(accepted).find(row=>row.companyId===item?.companyId&&row.ownerId===item?.ownerId&&row.carId===item?.carId);if(!found){note('차량이 삭제되었거나 공유가 해제되었습니다.',true);changed();return;}await edit(s,found);}catch(e){if(current(s))note(error(e),true);}}
 window.SnoteVehicleSharing=Object.freeze({openReceived});
 const fields=[['model','차명'],['plate','차량번호'],['make','제조사'],['year','연식'],['vin','차대번호'],['mileage','주행거리'],['color','색상'],['purchaseAt','매입일'],['buy','매입가'],['sell','판매예정가'],['vehicleMemo','차량 메모']];
 function normalizeVehicleMemo(value){const text=value.replace(/\r\n?/g,'\n');if(text.length>2000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text))throw Error('INVALID_VEHICLE_MEMO');return text;}
 function setCapabilities(s,value){s.capabilities=capability(value);const p=preset(s.capabilities.permission);if(s.permissionLabel)s.permissionLabel.textContent=p?'공유 권한 · '+p.label+' — '+p.description:'공유 권한을 확인하지 못해 읽기 전용으로 표시합니다.';
  if(s.form)for(const[key]of fields){const input=s.form.elements.namedItem(key);if(input)input.readOnly=!s.capabilities.canEdit;}
  if(s.save){s.save.hidden=!s.capabilities.canEdit;s.save.disabled=s.saving===true||!s.capabilities.canEdit;}
  if(s.remove){s.remove.hidden=!s.capabilities.canDelete;s.remove.disabled=s.deleting===true||!s.capabilities.canDelete;}
  return s.capabilities;
 }
 function editorGuard(s,form){const view=s.view,revision=s.revision,permission=s.capabilities?.permission,access=s.capabilities?.access,inputs=JSON.stringify([...new FormData(form)]);return()=>current(s)&&s.mode==='editor'&&s.view===view&&s.form===form&&s.revision===revision&&s.capabilities?.permission===permission&&sameGrant(s.capabilities?.access,access)&&!s.saving&&!s.deleting&&JSON.stringify([...new FormData(form)])===inputs;}
 function denyEditor(s,e){if(!current(s))return;setCapabilities(s,{});if(/FORBIDDEN|CAR_NOT_FOUND|42501/.test(String(e?.message)+' '+e?.code)){s.view++;release();body.replaceChildren(node('p','차량이 삭제되었거나 공유가 해제되었습니다. 공유 목록을 다시 확인해 주세요.','vehicle-sharing-empty'));const back=node('button','공유 목록');back.type='button';back.onclick=inbox;body.append(back);s.mode='unavailable';}note(error(e),true);}
 async function checkAccess(s){if(!current(s)||s.mode!=='editor'||s.checking)return false;const view=s.view;s.checking=true;try{const value=await request(s,'read');if(!current(s)||s.view!==view)return false;setCapabilities(s,value);return s.capabilities.valid;}catch(e){if(current(s)&&s.view===view)denyEditor(s,e);return false;}finally{s.checking=false;}}
 async function edit(s,item){
  s.view=(s.view||0)+1;s.mode='editor';Object.assign(s,{companyId:item.companyId,ownerId:item.ownerId,carId:item.carId,saving:false,deleting:false,deleteRequest:null});s.form=null;s.save=null;s.remove=null;body.replaceChildren();release();note('차량 정보를 불러오는 중…');
  try{const result=await request(s,'read');if(!current(s)||!result?.car||!Number.isSafeInteger(result.revision)||result.revision<0)throw Error('INVALID_RESPONSE');
   const raw=result.car,car=window.SnoteMoney.car(raw);subtitle.textContent=[item.ownerName,car.plate].filter(Boolean).join(' · ');const form=node('form',null,'vehicle-sharing-editor'),grid=node('div',null,'vehicle-sharing-fields');
   s.permissionLabel=node('p',null,'vehicle-sharing-permission-label');body.append(s.permissionLabel);
   for(const[key,labelText]of fields){const label=node('label',labelText),input=node(key==='vehicleMemo'?'textarea':'input');input.name=key;input.maxLength=key==='vehicleMemo'?2000:200;input.setAttribute('aria-label',labelText);
    if(key==='vehicleMemo'){input.rows=4;input.className='vehicle-sharing-memo-input';label.classList.add('vehicle-sharing-memo-field');}
    input.value=key==='vehicleMemo'?(typeof car[key]==='string'?car[key]:''):car[key]??'';
    if(['buy','sell','mileage'].includes(key)){input.inputMode='numeric';input.value=Number(car[key]||0).toLocaleString('ko-KR');input.oninput=()=>{const value=input.value.replace(/\D/g,'');input.value=value?Number(value).toLocaleString('ko-KR'):'';};}else if(key==='purchaseAt')input.type='date';
    if(['model','plate'].includes(key))input.required=true;label.append(input);grid.append(label);
   }
   const save=node('button',null,'vehicle-sharing-save');save.type='submit';save.setAttribute('aria-label','공유 차량 저장');save.dataset.tooltip='공유 차량 저장';save.innerHTML=disk;
   const remove=node('button',null,'vehicle-sharing-delete');remove.type='button';remove.setAttribute('aria-label','공유 차량 삭제');remove.dataset.tooltip='공유 차량 삭제';remove.innerHTML=trash;
   const back=node('button','공유 목록');back.type='button';back.onclick=async()=>{const valid=editorGuard(s,form);if(!valid())return;if(s.capabilities?.canEdit&&!await window.snoteConfirm('입력한 내용을 닫고 공유 목록으로 돌아갈까요?',{isCurrent:valid}))return;if(valid())void inbox();};
   const actions=node('div',null,'vehicle-sharing-editor-actions');actions.append(back,save,remove);form.append(grid,actions);body.append(form);Object.assign(s,{form,save,remove,revision:result.revision});setCapabilities(s,result);note(s.capabilities.valid?'서버에서 불러온 최신 차량입니다.':'공유 권한을 확인하지 못해 읽기 전용으로 표시합니다.',!s.capabilities.valid);
   form.onsubmit=async event=>{event.preventDefault();if(!current(s)||!s.capabilities?.canEdit||!form.reportValidity()||s.saving||s.deleting)return;
    s.saving=true;save.disabled=true;const view=s.view,submitted=JSON.stringify([...new FormData(form)]),patch={};
    try{for(const[key]of fields){const value=form.elements.namedItem(key).value;patch[key]=key==='vehicleMemo'?normalizeVehicleMemo(value):['buy','sell','mileage'].includes(key)?Number(value.replace(/,/g,'')):value.trim();}
     if(raw.moneyUnit!=='KRW'){patch.buy=SnoteMoney.legacy(patch.buy);patch.sell=SnoteMoney.legacy(patch.sell);}
     const access=s.capabilities.access,saved=await request(s,'update',{p_expected:s.revision,p_patch:patch,p_access:access});
     if(saved?.apiVersion!==2||!Number.isSafeInteger(saved.revision)||saved.revision<=s.revision)throw Error('INVALID_RESPONSE');
     if(current(s)&&s.view===view&&s.capabilities.canEdit&&sameGrant(s.capabilities.access,access)){s.revision=saved.revision;note(submitted===JSON.stringify([...new FormData(form)])?'공유 차량을 서버에 저장했습니다.':'저장 중 추가로 수정한 내용이 있습니다. 다시 저장해 주세요.',false,true);}
    }catch(e){if(current(s)&&s.view===view){note(error(e),true);if(/FORBIDDEN|SHARE_ACCESS|42501/.test(String(e?.message)+' '+e?.code))await checkAccess(s);}}
    finally{s.saving=false;if(current(s)&&s.view===view)save.disabled=!s.capabilities?.canEdit;}
   };
   remove.onclick=async()=>{if(!current(s)||!s.capabilities?.canDelete||s.saving||s.deleting||s.deletePrompt)return;const prompt={},validEditor=editorGuard(s,form),valid=()=>validEditor()&&s.capabilities?.canDelete&&s.deletePrompt===prompt;s.deletePrompt=prompt;try{if(!await window.snoteConfirm('이 공유 차량을 휴지통으로 이동할까요? 차량 소유자가 휴지통에서 복원할 수 있습니다.',{isCurrent:valid})||!valid())return;}finally{if(s.deletePrompt===prompt)s.deletePrompt=null;}
    const view=s.view,op=s.deleteRequest||(s.deleteRequest={requestId:crypto.randomUUID(),expected:s.revision,access:s.capabilities.access});s.deleting=true;remove.disabled=true;save.disabled=true;
    try{const result=await request(s,'delete',{p_expected:op.expected,p_patch:{requestId:op.requestId},p_access:op.access});
     if(result?.ok!==true||result.carId!==s.carId||result.requestId!==op.requestId||result.deleted!==true||typeof result.alreadyProcessed!=='boolean')throw Error('INVALID_RESPONSE');
     if(current(s)&&s.view===view){s.view++;s.mode='deleted';release();body.replaceChildren(node('p','차량을 휴지통으로 이동했습니다. 차량 소유자가 복원할 수 있습니다.','vehicle-sharing-empty'));const back=node('button','공유 목록');back.type='button';back.onclick=inbox;body.append(back);note('공유 차량을 삭제했습니다.',false,true);changed();}
    }catch(e){if(current(s)&&s.view===view){note(error(e),true);if(/FORBIDDEN|SHARE_ACCESS|CONFLICT|42501|40001/.test(String(e?.message)+' '+e?.code))s.deleteRequest=null;if(/FORBIDDEN|SHARE_ACCESS|42501/.test(String(e?.message)+' '+e?.code))await checkAccess(s);}}
    finally{s.deleting=false;if(current(s)&&s.view===view){remove.disabled=!s.capabilities?.canDelete;save.disabled=!s.capabilities?.canEdit;}}
   };
   const refresh=node('button','최신 정보 다시 불러오기','vehicle-sharing-refresh');refresh.type='button';refresh.onclick=async()=>{const valid=editorGuard(s,form);if(!valid())return;if(s.capabilities?.canEdit&&!await window.snoteConfirm('현재 입력 대신 서버의 최신 정보를 불러올까요?',{isCurrent:valid}))return;if(valid())void edit(s,item);};body.append(refresh);await files(s);
   if(!s.permissionTimer)s.permissionTimer=setInterval(()=>void checkAccess(s),15000);
  }catch(e){if(current(s))note(error(e),true);}
 }
 async function files(s){const view=s.view;try{const items=await request(s,'media',{p_access:s.capabilities?.access});if(!current(s)||s.view!==view||!Array.isArray(items)||!items.length)return;const gallery=node('section',null,'vehicle-sharing-files');gallery.append(node('h3','사진 · 서류'));body.append(gallery);
  for(const item of items){const button=node('button',item.group==='photos'?'차량 사진':item.group==='registration'?'자동차등록증':'성능기록부');button.type='button';button.onclick=async()=>{button.disabled=true;try{const blob=await bridge().file(s.context,item.path);if(!current(s)||s.view!==view)return;const url=URL.createObjectURL(blob);urls.push(url);const image=node('img');image.src=url;image.alt=item.name||button.textContent;button.replaceWith(image);}catch(e){if(current(s)){note(error(e),true);button.disabled=false;}}};gallery.append(button);}
 }catch(e){if(current(s))note('사진·서류를 불러오지 못했습니다. 공유 상태를 다시 확인해 주세요.',true);}}
 function mount(){const save=document.getElementById('vehicle-header-save');if(save&&!document.getElementById('vehicle-header-share')){const button=node('button',null,'vehicle-header-action');button.id='vehicle-header-share';button.type='button';button.setAttribute('aria-label','딜러와 차량 공유');button.dataset.tooltip='딜러와 차량 공유';button.innerHTML=symbol;button.onclick=ownerOpen;save.after(button);}const group=document.querySelector('#list-screen .zc-list-actions');if(group&&!document.getElementById('vehicle-shared-inbox')){const button=node('button',null,'vehicle-header-action');button.id='vehicle-shared-inbox';button.type='button';button.setAttribute('aria-label','공유받은 차량');button.dataset.tooltip='공유받은 차량';button.innerHTML=symbol;button.onclick=inbox;group.append(button);}}
 function routeVisibility(){const hidden=inSales(),received=window.SnoteSharedVehicleDetail?.active()===true;for(const id of ['vehicle-header-share','vehicle-shared-inbox']){const button=document.getElementById(id);if(button)button.hidden=hidden||id==='vehicle-header-share'&&received;}if(hidden&&dialog.open)close();}
 mount();routeVisibility();window.addEventListener('snote:route-changed',routeVisibility);window.addEventListener('snote-vehicle-sharing-updated',()=>{if(session?.mode==='editor')void checkAccess(session);});document.addEventListener('visibilitychange',()=>{if(!document.hidden&&session?.mode==='editor')void checkAccess(session);});
 new MutationObserver(routeVisibility).observe(document.getElementById('list-screen')||document.body,{subtree:true,childList:true});
 window.addEventListener('pagehide',close);
})();
