/* Owner-scoped Google Calendar preferences. Credentials never enter this module. */
(function (root) {
 'use strict';
 if (!root?.document || root.SnoteGoogleCalendarSettings) return;
 const doc=root.document, UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
 const DIRECTIONS=new Set(['bidirectional','to_google','from_google']), panels=new Set(), mounted=new WeakMap();
 let state=null, epoch=0, poll=null, dialog=null, dialogPanel=null, returnFocus=null, closing=false, callbackResult=null,callbackError='';
 const callbackErrors=Object.freeze({GOOGLE_SETUP_REQUIRED:'Google 캘린더 서버 설정을 확인해 주세요.',GOOGLE_OAUTH_BROWSER_REQUIRED:'Google 연결 확인용 쿠키를 확인하지 못했습니다. 쿠키를 허용한 뒤 S-NOTE에서 다시 연결해 주세요.',GOOGLE_OAUTH_STATE_INVALID:'Google 연결 요청이 만료되었거나 이미 사용되었습니다. S-NOTE에서 다시 연결해 주세요.',GCAL_INVALID_STATE:'Google 연결 요청이 만료되었거나 이미 사용되었습니다. S-NOTE에서 다시 연결해 주세요.',GCAL_CONTEXT_CHANGED:'S-NOTE 로그인 상태가 바뀌었습니다. 현재 계정에서 Google 연결을 다시 시작해 주세요.',GCAL_AUTH_REQUIRED:'S-NOTE에 로그인한 뒤 Google 계정을 다시 연결해 주세요.',GCAL_FORBIDDEN:'현재 계정의 Google 연결 권한을 확인해 주세요.',GOOGLE_PERMISSION_REQUIRED:'Google 동의 화면에서 보조 Google Calendar의 생성·일정 조회·변경 권한을 선택한 뒤 계속해 주세요.',GOOGLE_RECONNECT_REQUIRED:'Google 계정의 연결을 다시 승인해 주세요.',GOOGLE_IDENTITY_INVALID:'Google 계정을 확인하지 못했습니다. S-NOTE에서 다시 연결해 주세요.',GOOGLE_CREDENTIAL_ERROR:'Google OAuth 클라이언트 설정을 관리자에게 확인해 주세요.',GOOGLE_RATE_LIMIT:'Google 요청이 많아 연결을 완료하지 못했습니다. 잠시 후 다시 시도해 주세요.',GOOGLE_UNAVAILABLE:'Google 응답을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.',GOOGLE_TIMEOUT:'Google 응답 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요.',GOOGLE_CALENDAR_UNAVAILABLE:'Google 계정 연결 상태를 다시 확인해 주세요.'});
 try{const url=new URL(root.location.href),result=url.searchParams.get('google_calendar');if(['connected','cancelled','unavailable'].includes(result)){callbackResult=result;const reason=url.searchParams.get('google_calendar_error');callbackError=Object.hasOwn(callbackErrors,reason)?reason:'';url.searchParams.delete('google_calendar');url.searchParams.delete('google_calendar_error');root.history.replaceState(root.history.state,'',url.href);}}catch{/* Optional return notices do not change connection authority. */}
 const node=(tag,text,cls)=>{const e=doc.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
 const bridge=()=>root.snoteGoogleCalendarBridge;
 const actor=ctx=>ctx?.actorId||ctx?.userId;
 function context(){try{const value=bridge()?.context?.();return value&&typeof value.key==='string'&&value.key&&UUID.test(actor(value)||'')&&UUID.test(value.companyId||'')?value:null;}catch{return null;}}
 function current(s){try{return !!s&&state===s&&s.epoch===epoch&&s.bridge===bridge()&&s.bridge.current(s.context)===true;}catch{return false;}}
 function ensure(){const ctx=context(),api=bridge();if(!ctx||!api)return null;if(!state||!current(state)||state.context.key!==ctx.key){stopPoll();stopWatch();state={epoch:++epoch,context:ctx,bridge:api,metadata:null,at:0,pending:null,busy:null,error:'',notice:'',followups:0,conflicts:null};}let returned;try{returned=api.takeReturnNotice?.(ctx);}catch{}if(returned&&['connected','cancelled','unavailable'].includes(returned.result)){callbackResult=returned.result;callbackError=Object.hasOwn(callbackErrors,returned.errorCode)?returned.errorCode:'';}return state;}
 function bounded(value,max){return typeof value==='string'&&Array.from(value).length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);}
 function stamp(value){return value===null||typeof value==='string'&&value.length<=60&&Number.isFinite(Date.parse(value));}
 function metadata(value,ctx){
  value=value?.metadata||value;
  if(!value||typeof value!=='object'||Array.isArray(value)||value.companyId!==ctx.companyId||(value.userId??value.ownerId)!==actor(ctx)||typeof value.configured!=='boolean'||!Array.isArray(value.availableTopics)||value.availableTopics.length>40)throw Error('INVALID_RESPONSE');
  const ids=new Set(),topics=value.availableTopics.map(row=>{if(!row||typeof row.id!=='string'||!/^[a-z][a-z0-9_]{0,63}$/.test(row.id)||ids.has(row.id)||!bounded(row.label,100)||!row.label||typeof row.available!=='boolean'||row.reason!=null&&!bounded(row.reason,200))throw Error('INVALID_RESPONSE');ids.add(row.id);return{id:row.id,label:row.label,available:row.available,reason:row.reason||''};});
  let connection=null;
  if(value.connection!==null){
   const c=value.connection,email=c?.email??c?.googleEmail,direction=c?.direction??c?.mode;
   if(!c||!UUID.test(c.id||'')||!bounded(email,320)||!email||!bounded(c.calendarName||'',200)||typeof c.enabled!=='boolean'||!DIRECTIONS.has(direction)||!Array.isArray(c.topics)||c.topics.length>40||c.topics.some(id=>typeof id!=='string'||!ids.has(id))||new Set(c.topics).size!==c.topics.length||!Number.isSafeInteger(c.revision)||c.revision<0||!bounded(c.status||'',80)||!stamp(c.lastSyncAt??null))throw Error('INVALID_RESPONSE');
   const error=typeof c.lastError==='string'?c.lastError:typeof c.lastErrorCode==='string'?c.lastErrorCode:typeof c.lastError?.code==='string'?c.lastError.code:'';
   const count=c.conflictCount??(Array.isArray(value.conflicts)?value.conflicts.length:0);if(!Number.isSafeInteger(count)||count<0||count>1000000)throw Error('INVALID_RESPONSE');
   connection={id:c.id,email,calendarName:c.calendarName||'S-NOTE 업무 일정',enabled:c.enabled,direction,topics:[...c.topics],revision:c.revision,status:c.status||'connected',lastSyncAt:c.lastSyncAt??null,lastError:/^[A-Z0-9_:-]{0,100}$/.test(error)?error:'SYNC_FAILED',conflictCount:count,includeDescriptions:(c.includeDescriptions??c.includeNotes)===true,includeLocations:(c.includeLocations??c.includeLocation)===true};
  }
  return {companyId:value.companyId,userId:actor(ctx),configured:value.configured,connection,availableTopics:topics};
 }
 const errorText=error=>{
  const code=String(error?.code||error?.message||'');
  if(code==='GOOGLE_RETURN_STORAGE_REQUIRED')return '현재 탭의 저장공간을 사용할 수 없어 Google 연결을 시작하지 못했습니다. 브라우저 저장공간 설정을 확인해 주세요.';
  if(/CONTEXT|AUTH|FORBIDDEN|SESSION|401|403/.test(code))return '로그인 상태가 바뀌었습니다. 다시 확인해 주세요.';
  if(/CONFLICT|40001/.test(code))return '다른 화면에서 설정이 변경되었습니다. 다시 불러와 주세요.';
  if(/NOT_CONFIGURED|SETUP_REQUIRED|CONFIGURATION/.test(code))return 'Google 캘린더 연결 설정을 준비하고 있습니다.';
  if(/RECONNECT|INVALID_GRANT|TOKEN_REVOKED|AUTHORIZATION/.test(code))return 'Google 계정에 다시 연결해 주세요.';
  if(/CALENDAR_CREATION_UNCERTAIN/.test(code))return '전용 캘린더 생성 여부를 먼저 확인해 주세요.';
  if(/INVALID_RESPONSE/.test(code))return '연동 응답을 확인하지 못했습니다. 다시 불러와 주세요.';
  return '요청을 완료하지 못했습니다. 다시 시도해 주세요.';
 };
 function dateText(value){if(!value)return '아직 동기화하지 않았습니다.';try{return new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value));}catch{return '확인 필요';}}
 const reconnect=c=>!!c&&/reconnect|reauth_required|auth_error|invalid_grant|revoked|expired/i.test(c.status+' '+c.lastError);
 const uncertain=c=>!!c&&/calendar_(?:creation_)?uncertain/i.test(c.status+' '+c.lastError);
 function presentation(m){
  const c=m?.connection;
  if(!m)return{tone:'neutral',label:'연동 상태 확인'};
  if(!m.configured)return{tone:'neutral',label:'설정 필요'};
  if(!c)return{tone:'neutral',label:'연결 안 됨'};
  if(reconnect(c))return{tone:'warning',label:'재연결 필요'};
  if(uncertain(c))return{tone:'warning',label:'캘린더 확인 필요'};
  if(!c.enabled)return{tone:'paused',label:'일시 중지'};
  if(c.conflictCount)return{tone:'warning',label:'충돌 '+c.conflictCount+'건'};
  if(/syncing|queued|running/i.test(c.status))return{tone:'syncing',label:/queued/i.test(c.status)?'동기화 대기':'동기화 중'};
  if(c.lastError||/error|retry|backoff/i.test(c.status))return{tone:'error',label:'다시 확인'};
  return{tone:'connected',label:'연결됨'};
 }
 function stopPoll(){clearTimeout(poll);poll=null;}
 function stopWatch(){if(!state)return;clearTimeout(state.statusTimer);state.statusTimer=null;try{state.unwatch?.();}catch{}state.unwatch=null;}
 function visibleInterest(){return !doc.hidden&&doc.visibilityState!=='hidden'&&root.navigator?.onLine!==false&&([...panels].some(p=>p.host.isConnected&&p.host.getClientRects().length)||doc.querySelector('[data-google-calendar-status]')?.getClientRects().length);}
 function scheduleStatus(s){if(!current(s)||!visibleInterest()||!s.liveStatusDirty||s.statusTimer||s.pending||s.busy)return;s.statusTimer=setTimeout(()=>{s.statusTimer=null;if(current(s)&&visibleInterest()&&!s.pending&&!s.busy){s.liveStatusDirty=false;void refresh(true,{fromLive:true});}},150);}
 function watchStatus(){const s=state;if(!current(s)||!visibleInterest()||typeof s.bridge.watch!=='function'){stopWatch();return;}if(!s.unwatch)try{s.unwatch=s.bridge.watch(s.context,()=>{},status=>{if(current(s)&&['CHANGED','SUBSCRIBED'].includes(status)){s.liveStatusDirty=true;scheduleStatus(s);}});}catch{/* Explicit refresh remains available if the private stream is unavailable. */}scheduleStatus(s);}
 function schedulePoll(){
  stopPoll();const s=state;if(!current(s)||!visibleInterest())return;
  if(!s.followups)return;
  const delay=Math.min(30000,5000*Math.pow(2,Math.max(0,6-s.followups)));
  poll=setTimeout(()=>{poll=null;if(!current(s)||!visibleInterest())return;s.followups--;void refresh(true);},delay);
 }
 function refresh(force=false,{fromLive=false}={}){
  const s=ensure();if(!s){paint();return Promise.resolve(false);}if(s.pending)return s.pending;if(s.busy)return Promise.resolve(false);
  watchStatus();
  if(!force&&s.metadata&&Date.now()-s.at<30000){paint();watchStatus();return Promise.resolve(true);}
  s.error='';const job=Promise.resolve().then(async()=>{
   try{if(typeof s.bridge.status!=='function')throw Error('SETUP_REQUIRED');const value=await s.bridge.status(s.context);if(!current(s))return false;const previous=s.metadata,initial=!previous;let callbackFailure='';s.metadata=metadata(value,s.context);const pending=/syncing|queued|running/i.test(s.metadata.connection?.status||'');if(initial&&pending)s.followups=3;else if(!pending)s.followups=0;if(callbackResult){const failed=callbackResult==='unavailable',text=callbackResult==='connected'&&s.metadata.connection?'Google 계정이 연결되었습니다.':callbackResult==='cancelled'?'Google 계정 연결을 취소했습니다.':callbackErrors[callbackError]||'Google 계정 연결 상태를 다시 확인해 주세요.';s.notice=failed?'':text;callbackFailure=failed?text:'';callbackResult=null;callbackError='';root.snoteNotify?.(text,{tone:failed?'warning':'info',key:'google-calendar-return',isCurrent:()=>current(s)});}if(!fromLive&&!s.liveStatusDirty&&previous&&previous.connection?.lastSyncAt!==s.metadata.connection?.lastSyncAt&&s.metadata.connection?.lastSyncAt)root.dispatchEvent(new CustomEvent('snote:scheduler-context-changed'));s.at=Date.now();s.error=callbackFailure;paint();return true;}
   catch(error){if(current(s)){s.error=errorText(error);paint();}return false;}
   finally{if(current(s)&&s.pending===job){s.pending=null;paint();schedulePoll();watchStatus();}}
  });s.pending=job;paint();return job;
 }
 async function run(method,payload,{panel=null,notice='',followups=0}={}){
  const s=ensure();if(!s||s.busy||s.pending)return false;
  const fn=s.bridge[method];if(typeof fn!=='function'){s.error='연동 기능을 준비하고 있습니다.';paint();return false;}
  s.busy=method;s.error='';s.notice='';stopPoll();paint();
  try{
   const result=await fn.call(s.bridge,s.context,payload);if(!current(s))return false;
   if(method==='connect'){
    const url=new URL(result?.authorizationUrl||'');if(url.protocol!=='https:'||url.hostname!=='accounts.google.com'||url.pathname!=='/o/oauth2/v2/auth'||url.username||url.password)throw Error('INVALID_RESPONSE');root.location.assign(url.href);return true;
   }
   if(result?.companyId===s.context.companyId&&(result?.userId??result?.ownerId)===actor(s.context)&&Object.hasOwn(result,'connection')||result?.metadata){s.metadata=metadata(result,s.context);s.at=Date.now();}
   else s.at=0;
   if(panel){panel.dirty=false;panel.valuesKey='';}s.notice=notice;s.followups=followups;return true;
  }catch(error){if(current(s))s.error=errorText(error);return false;}
  finally{if(current(s)){s.busy=null;paint();if(!s.at)void refresh(true);else{schedulePoll();watchStatus();}}}
 }
 function prefs(p){return{enabled:p.enabled.checked,direction:p.direction.value,topics:[...p.topics.querySelectorAll('input:checked')].filter(e=>e.dataset.available==='true').map(e=>e.value),includeDescriptions:p.notes.checked,includeLocations:p.location.checked};}
 function valuesFor(c){return{enabled:c?.enabled!==false,direction:c?.direction||'bidirectional',topics:c?.topics||['personal'],includeDescriptions:c?.includeDescriptions===true,includeLocations:c?.includeLocations===true};}
 function setValues(p,m){
  const value=valuesFor(m?.connection),key=JSON.stringify([m?.connection?.id||'',m?.connection?.revision||0,value,m?.availableTopics]);
  if(p.valuesKey===key||p.dirty)return;p.valuesKey=key;p.baseRevision=m?.connection?.revision??null;p.baseConnectionId=m?.connection?.id??null;p.enabled.checked=value.enabled;p.direction.value=value.direction;p.notes.checked=value.includeDescriptions;p.location.checked=value.includeLocations;
  p.topics.replaceChildren();const unavailable=(m?.availableTopics||[]).filter(topic=>!topic.available);let extra=null;if(unavailable.length){extra=node('details',undefined,'snote-gcal-unavailable-topics');extra.append(node('summary','연동 준비 중인 일정 '+unavailable.length+'개'));}
  for(const topic of m?.availableTopics||[]){const label=node('label',undefined,'snote-gcal-topic'),input=node('input'),copy=node('span',topic.label);input.type='checkbox';input.value=topic.id;input.checked=value.topics.includes(topic.id);input.disabled=!topic.available;input.dataset.available=String(topic.available);label.append(input,copy);if(!topic.available){label.classList.add('is-unavailable');if(topic.reason){label.title=topic.reason;copy.append(node('small',topic.reason));}extra.append(label);}else p.topics.append(label);}if(extra)p.topics.append(extra);
 }
 function checkbox(text){const label=node('label',undefined,'snote-gcal-toggle'),input=node('input');input.type='checkbox';label.append(input,node('span',text));return{label,input};}
 function button(text,cls=''){const b=node('button',text,'snote-gcal-button '+cls);b.type='button';return b;}
 function mount(host=doc.getElementById('snote-google-calendar-settings'),{inDialog=false}={}){
  if(!host)return null;if(mounted.has(host)){paint();void refresh();return mounted.get(host);}
  host.classList.add('snote-gcal-panel');host.setAttribute('aria-label','Google 캘린더 연동');host.replaceChildren();
  const p={host,dirty:false,valuesKey:'',inDialog},header=node('header',undefined,'snote-gcal-header'),title=node('h3',inDialog?'연동 상태':'Google 캘린더 연동'),badge=node('span','연동 상태 확인','snote-gcal-state');p.badge=badge;header.append(title,badge);host.append(header);
  const explanation=node('p','S-NOTE 로그인과 별도로 본인의 Google 계정을 연결합니다. 다른 직원의 연결과 일정은 공유되지 않습니다.','snote-gcal-description'),identity=node('div',undefined,'snote-gcal-identity'),email=node('strong','연결된 계정 없음'),calendar=node('span','S-NOTE 업무 일정');p.email=email;p.calendar=calendar;identity.append(email,calendar);
  const setup=node('p',undefined,'snote-gcal-setup');p.setup=setup;setup.hidden=true;
  const controls=node('div',undefined,'snote-gcal-account-actions'),connect=button('Google 계정 연결','is-primary'),change=button('계정 변경'),disconnect=button('연동 해제','is-danger');p.connect=connect;p.change=change;p.disconnect=disconnect;controls.append(connect,change,disconnect);
  const form=node('form',undefined,'snote-gcal-form'),enabled=checkbox('연동 사용');p.enabled=enabled.input;
  const directionLabel=node('label',undefined,'snote-gcal-direction'),direction=node('select');direction.setAttribute('aria-label','동기화 방향');for(const[value,text]of[['bidirectional','S-NOTE ↔ Google 양방향'],['to_google','S-NOTE → Google'],['from_google','Google → S-NOTE']]){const o=node('option',text);o.value=value;direction.append(o);}p.direction=direction;directionLabel.append(node('span','동기화 방향'),direction);
  const topicsField=node('fieldset',undefined,'snote-gcal-topics-field'),legend=node('legend','동기화할 일정'),topics=node('div',undefined,'snote-gcal-topics');p.topics=topics;topicsField.append(legend,topics);
  const privacy=node('div',undefined,'snote-gcal-privacy'),notes=checkbox('일정 설명 포함'),location=checkbox('일정 장소 포함');p.notes=notes.input;p.location=location.input;privacy.append(notes.label,location.label,node('small','설명과 장소는 선택한 경우에만 Google로 보냅니다.'));
  const footer=node('div',undefined,'snote-gcal-footer'),last=node('p',undefined,'snote-gcal-last-sync'),apply=button('설정 적용','is-primary'),sync=button('지금 동기화'),retry=button('다시 불러오기');p.last=last;p.apply=apply;p.sync=sync;p.retry=retry;apply.type='submit';footer.append(apply,sync,retry);form.append(enabled.label,directionLabel,topicsField,privacy,last,footer);
  const message=node('p',undefined,'snote-gcal-message');message.setAttribute('role','status');message.setAttribute('aria-live','polite');p.message=message;
  const recovery=node('section',undefined,'snote-gcal-recovery'),recoveryLabel=node('label','기존 전용 캘린더 ID'),recoveryInput=node('input'),recover=button('기존 캘린더 확인');recoveryInput.type='text';recoveryInput.maxLength=1024;recoveryInput.autocomplete='off';recoveryInput.setAttribute('aria-label','기존 전용 캘린더 ID');recoveryLabel.append(recoveryInput);recovery.append(node('p','전용 캘린더 생성 여부를 확인한 뒤 기존 캘린더를 연결할 수 있습니다.'),recoveryLabel,recover);p.recovery=recovery;p.recover=recover;p.recoveryInput=recoveryInput;
  const conflicts=node('details',undefined,'snote-gcal-conflicts'),summary=node('summary','충돌 일정 확인'),conflictList=node('div',undefined,'snote-gcal-conflict-list');p.conflicts=conflicts;p.conflictSummary=summary;p.conflictList=conflictList;conflicts.append(summary,conflictList);
  host.append(explanation,identity,setup,controls,form,message,recovery,conflicts);panels.add(p);mounted.set(host,p);
  form.addEventListener('change',()=>{p.dirty=true;paint();});
  form.onsubmit=event=>{event.preventDefault();const s=ensure(),c=s?.metadata?.connection;if(!current(s)||!c||!form.reportValidity())return;if(p.baseConnectionId!==c.id||p.baseRevision!==c.revision){s.error='다른 화면에서 설정이 변경되었습니다. 다시 불러와 주세요.';paint();return;}const value=prefs(p);void run('configure',{...value,expectedRevision:p.baseRevision},{panel:p,notice:'연동 설정을 적용했습니다.',followups:6});};
  async function connectAccount(replace){const s=ensure();if(!current(s)||p.dirty)return;try{const ready=root.snotePrepareRouteChange?.(()=>current(s));if(ready!==undefined&&await ready!==true||!current(s))return;void run('connect',{replace});}catch{if(current(s)){s.error='이동 전 입력 내용을 확인해 주세요.';paint();}}}
  connect.onclick=()=>void connectAccount(false);change.onclick=()=>void connectAccount(true);sync.onclick=()=>{const s=ensure();if(/syncing|queued|running/i.test(s?.metadata?.connection?.status||''))void refresh(true);else void run('sync',{}, {notice:'동기화를 요청했습니다.',followups:6});};retry.onclick=async()=>{const s=ensure();if(!current(s))return;if(p.dirty){const valid=()=>current(s)&&host.isConnected;if(typeof root.snoteConfirm!=='function'||!await root.snoteConfirm('입력한 설정 대신 최신 내용을 불러올까요?',{isCurrent:valid})||!valid())return;}p.dirty=false;p.valuesKey='';void refresh(true);};
  disconnect.onclick=async()=>{const s=ensure(),c=s?.metadata?.connection;if(!current(s)||!c||s.busy||s.pending)return;const valid=()=>current(s)&&s.metadata?.connection?.id===c.id&&s.metadata?.connection?.revision===c.revision&&host.isConnected;const accepted=typeof root.snoteConfirm==='function'?await root.snoteConfirm('Google 캘린더 연동을 해제할까요? 기존 일정은 삭제되지 않습니다.',{isCurrent:valid}):false;if(accepted&&valid())void run('disconnect',{expectedRevision:c.revision},{panel:p,notice:'연동을 해제했습니다.'});};
  recover.onclick=()=>{const value=recoveryInput.value.trim();if(!value||value.length>1024||/[\s\u0000-\u001f\u007f]/.test(value)){if(current(state)){state.error='캘린더 ID를 확인해 주세요.';paint();}return;}void run('recoverCalendar',{calendarId:value},{notice:'전용 캘린더를 확인했습니다.',followups:6});};
  conflicts.addEventListener('toggle',()=>{if(conflicts.open)void loadConflicts(p);});
  paint();void refresh();return p;
 }
 function paintPanel(p,s){
  const valid=current(s),m=valid?s.metadata:null,c=m?.connection,busy=valid&&(!!s.busy||!!s.pending),stateText=presentation(m);
  p.host.setAttribute('aria-busy',String(busy));p.badge.textContent=stateText.label;p.badge.dataset.tone=stateText.tone;p.email.textContent=c?.email||'연결된 계정 없음';p.calendar.textContent=c?.calendarName||'연결하면 S-NOTE 업무 일정 캘린더가 생성됩니다.';
  if(p.scopeKey!==(s?.context.key||'')){p.scopeKey=s?.context.key||'';p.dirty=false;p.valuesKey='';p.recoveryInput.value='';p.conflictList.replaceChildren();p.conflicts.open=false;}
  setValues(p,m);p.setup.hidden=!m||m.configured;p.setup.textContent='관리자가 Google 캘린더 연결 설정을 준비하고 있습니다. 준비가 끝나면 본인의 Google 계정을 연결해 주세요. 현재 동기화는 사용할 수 없습니다.';
  p.connect.hidden=!!c&&!reconnect(c);p.connect.textContent=reconnect(c)?'Google 계정 재연결':'Google 계정 연결';p.connect.disabled=!valid||!m?.configured||busy||uncertain(c)||p.dirty;p.change.hidden=!c;p.change.disabled=!valid||!m?.configured||busy||p.dirty;p.disconnect.hidden=!c;p.disconnect.disabled=!valid||busy;
  for(const input of [p.enabled,p.direction,p.notes,p.location])input.disabled=!c||busy;
  for(const input of p.topics.querySelectorAll('input'))input.disabled=!c||busy||input.dataset.available!=='true';
  p.apply.disabled=!c||busy||!p.dirty;p.sync.disabled=!c||!m?.configured||!c.enabled||busy||reconnect(c)||uncertain(c)||p.dirty;p.sync.textContent=s?.busy==='sync'?'요청 중…':/syncing|queued|running/i.test(c?.status||'')?'상태 확인':'지금 동기화';
  p.last.textContent='마지막 동기화 · '+dateText(c?.lastSyncAt);p.retry.hidden=!s?.error&&!(c?.lastError&&!reconnect(c)&&!uncertain(c));p.retry.disabled=!valid||busy;
  p.message.textContent=s?.error||s?.notice||(reconnect(c)?'인증을 다시 확인하려면 Google 계정을 재연결해 주세요.':c?.lastError?errorText({code:c.lastError}):!valid?'로그인 후 Google 캘린더를 연결할 수 있습니다.':'');p.message.dataset.tone=s?.error?'error':s?.notice?'success':'';p.message.hidden=!p.message.textContent;
  p.recovery.hidden=!uncertain(c);p.recover.disabled=!valid||busy||typeof s?.bridge.recoverCalendar!=='function';p.recoveryInput.disabled=busy;
  p.conflicts.hidden=!c?.conflictCount;p.conflictSummary.textContent='충돌 일정 '+(c?.conflictCount||0)+'건 확인';
 }
 function paint(){
  const s=state;
  for(const p of [...panels]){if(!p.host.isConnected){panels.delete(p);continue;}paintPanel(p,s);}
  const display=presentation(current(s)?s.metadata:null);for(const button of doc.querySelectorAll('[data-google-calendar-status]')){button.dataset.googleCalendarTone=display.tone;button.setAttribute('aria-label','Google 캘린더 연동 · '+display.label);button.title='Google 캘린더 연동 · '+display.label;button.setAttribute('aria-busy',String(current(s)&&(!!s.busy||!!s.pending)));}
  if(dialog){const close=dialog.querySelector('.snote-popup-close');if(close)close.disabled=current(s)&&!!s.busy;}
 }
 async function loadConflicts(p){
  const s=ensure();if(!current(s)||!s.metadata?.connection||typeof s.bridge.conflicts!=='function'||s.busy||s.pending)return;p.conflictList.replaceChildren(node('p','충돌 일정을 불러오는 중…'));const id=s.metadata.connection.id;
  try{const result=await s.bridge.conflicts(s.context);if(!current(s)||s.metadata?.connection?.id!==id||!p.host.isConnected||!p.conflicts.open)return;if(result?.companyId!==s.context.companyId||(result?.userId??result?.ownerId)!==actor(s.context)||!Array.isArray(result.items)||result.items.length>100)throw Error('INVALID_RESPONSE');
   p.conflictList.replaceChildren();for(const row of result.items){const mappingId=row.mappingId||row.id;if(!UUID.test(mappingId||'')||!Number.isSafeInteger(row.version)||row.version<1||!bounded(row.title||'',200))throw Error('INVALID_RESPONSE');const item=node('article',undefined,'snote-gcal-conflict'),title=node('strong',row.title||'일정'),actions=node('div');item.append(title,node('p','동시에 변경된 일정입니다. 적용할 내용을 선택해 주세요.'));for(const[resolution,label]of[['local','S-NOTE 일정 사용'],['google','Google 일정 사용']]){const b=button(label);b.onclick=async()=>{const ok=await run('resolveConflict',{mappingId,expectedVersion:row.version,resolution},{notice:'선택한 내용으로 다시 동기화합니다.',followups:6});if(ok&&current(s)&&p.conflicts.open)void loadConflicts(p);};actions.append(b);}item.append(actions);p.conflictList.append(item);}if(!result.items.length)p.conflictList.append(node('p','확인할 충돌 일정이 없습니다.'));
  }catch(error){if(current(s)&&p.host.isConnected)p.conflictList.replaceChildren(node('p',errorText(error)));}
 }
 function decorateCalendar(target){
  if(!target)return null;const button=target.matches?.('[data-google-calendar-status]')?target:target.querySelector?.('[data-google-calendar-status]');if(!button)return null;button.classList.add('snote-gcal-calendar-status');paint();void refresh();return button;
 }
 async function requestClose(){
  if(!dialog?.open||closing||state?.busy)return false;const p=dialogPanel;
  if(p?.dirty){closing=true;try{const s=state,valid=()=>dialog.open&&current(s);if(typeof root.snoteConfirm!=='function'||!await root.snoteConfirm('적용하지 않은 연동 설정을 닫을까요?',{isCurrent:valid})||!valid())return false;}finally{closing=false;}}
  dialog.close();if(p){p.dirty=false;p.valuesKey='';}watchStatus();const focus=returnFocus;returnFocus=null;if(focus?.isConnected)try{focus.focus({preventScroll:true});}catch{}return true;
 }
 async function beforeLeave(){
  if(current(state)&&state.busy)return false;
  const dirty=[...panels].filter(p=>p.host.isConnected&&p.host.getClientRects().length&&p.dirty);
  if(dirty.length){const s=state,valid=()=>current(s);if(typeof root.snoteConfirm!=='function'||!await root.snoteConfirm('적용하지 않은 연동 설정을 닫을까요?',{isCurrent:valid})||!valid())return false;for(const p of dirty){p.dirty=false;p.valuesKey='';}}
  if(dialog?.open)dialog.close();stopPoll();return true;
 }
 async function open({returnFocus:explicitFocus=null}={}){
  const s=ensure();if(!current(s))return false;returnFocus=explicitFocus||doc.activeElement;
  if(!dialog){dialog=node('dialog',undefined,'snote-popup-native snote-gcal-dialog');dialog.id='snote-google-calendar-dialog';dialog.setAttribute('aria-labelledby','snote-google-calendar-dialog-title');const body=node('div',undefined,'snote-popup-native-body'),heading=node('h2','Google 캘린더 연동'),close=button('×','snote-popup-close');heading.id='snote-google-calendar-dialog-title';close.setAttribute('aria-label','Google 캘린더 연동 닫기');close.className='snote-popup-close';close.onclick=()=>void requestClose();const host=node('section');host.id='snote-google-calendar-dialog-panel';body.append(heading,host);dialog.append(body,close);doc.body.append(dialog);dialogPanel=mount(host,{inDialog:true});dialog.addEventListener('cancel',event=>{event.preventDefault();void requestClose();});dialog.addEventListener('close',()=>{if(!dialog.open&&dialogPanel){dialogPanel.dirty=false;dialogPanel.valuesKey='';stopPoll();watchStatus();}});}
  if(!dialog.open)dialog.showModal();paint();await refresh();return current(s)&&dialog.open;
 }
 function reset(){stopPoll();stopWatch();epoch++;state=null;callbackResult=null;callbackError='';for(const p of panels){p.dirty=false;p.valuesKey='';p.scopeKey='';p.recoveryInput.value='';p.conflictList.replaceChildren();}if(dialog?.open)dialog.close();returnFocus=null;paint();}
 const markup=()=>'<section id="snote-google-calendar-settings" class="snote-gcal-panel" aria-label="Google 캘린더 연동"></section>';
 root.SnoteGoogleCalendarSettings=Object.freeze({markup,mount,open,refresh,reset,decorateCalendar,beforeLeave,model:Object.freeze({metadata,presentation})});
 if(typeof root.snoteOpenGoogleCalendarSettings!=='function')root.snoteOpenGoogleCalendarSettings=()=>open();
 root.addEventListener('snote:auth-reset',reset);root.addEventListener('pagehide',reset);
 root.addEventListener('snote:route-changed',()=>{paint();if(doc.getElementById('snote-google-calendar-settings'))mount();else schedulePoll();watchStatus();});
 doc.addEventListener('visibilitychange',()=>{if(doc.hidden){stopPoll();stopWatch();}else if(visibleInterest()){void refresh();watchStatus();}});
 for(const name of ['pageshow','focus','online'])root.addEventListener(name,()=>{if(visibleInterest()){void refresh();watchStatus();}});
 root.addEventListener('offline',()=>{stopPoll();stopWatch();});
 if(doc.getElementById('snote-google-calendar-settings'))mount();
 for(const button of doc.querySelectorAll('[data-google-calendar-status]'))decorateCalendar(button);
})(typeof window!=='undefined'?window:globalThis);
