
/* S-NOTE v1.86 — cloud authority layer.
   All server credentials are PUBLIC publishable credentials only. No secret/service_role key.
   The UI is the original app; the server is authoritative after authentication.
*/
(function(){
'use strict';
const S={client:null,user:null,company:null,members:[],alias:null,ready:false,busy:false,loading:false,
 revisions:new Map(),companyOwners:new Map(),carScopes:new WeakMap(),queue:new Set(),timer:null,saving:false,conflict:false,authPassword:null};
const NIL='00000000-0000-0000-0000-000000000000';
const SNOTE_SIGNUP_URL='https://s-note.kr/';
const BUCKET='zc-vehicle-private';
const byId=id=>document.getElementById(id);
const gate=byId('zc-cloud-gate'),setup=byId('zc-cloud-setup'),login=byId('zc-cloud-login'),info=byId('zc-cloud-message'),status=byId('zc-cloud-status');
const keyConfig='zc86-supabase-public-config';
let snote312LoginAutofill=null;
const snote95RememberKey='snote95-remember-login';
const snote95Remember=()=>{try{return localStorage.getItem(snote95RememberKey)==='1';}catch{return false;}};
function snote95RememberRestore(project){try{return window.SnoteRememberLogin?.create({project:new URL(project).origin,storage:localStorage})||null;}catch{return null;}}
let snote352OAuthReturnState=null,snote352GoogleReturnNotice=null;
function snote352OAuthReturn(project){
 try{const origin=new URL(project).origin;if(snote352OAuthReturnState?.project!==origin){snote352OAuthReturnState?.api.clear();snote352GoogleReturnNotice=null;const api=window.SnoteRememberLogin?.createOAuthReturn?.({project:origin,storage:sessionStorage});snote352OAuthReturnState=api?{project:origin,api}:null;}return snote352OAuthReturnState?.api||null;}catch{return null;}
}
function snote352ClearOAuthReturn(){snote352OAuthReturnState?.api.clear();snote352GoogleReturnNotice=null;}
function snote352RememberGoogleNotice(captured,notice){
 const context=snote321CalendarContext();if(!notice||!context||context.actorId!==captured.userId||context.companyId!==captured.companyId)return;
 snote352GoogleReturnNotice=Object.freeze({key:context.key,actorId:context.actorId,companyId:context.companyId,sessionId:captured.sessionId,result:notice.result,errorCode:notice.errorCode});
}
function snote352TakeGoogleNotice(expected){
 snote321CalendarAssert(expected);const notice=snote352GoogleReturnNotice;snote352GoogleReturnNotice=null;
 return notice&&notice.key===expected.key&&notice.actorId===expected.actorId&&notice.companyId===expected.companyId&&notice.sessionId===snoteIdleVerifiedSessions.get(S.client)?.sessionId?{result:notice.result,errorCode:notice.errorCode}:null;
}

window.snoteRecoveryAvailable=()=>!window.SnoteRecoveryRedirecting&&!S.user&&!S.ready&&!S.busy&&!gate.hidden&&gate.dataset.authMode==='login'&&!currentUser;
const snote95AuthStore={
 getItem:key=>(snote95Remember()?localStorage:sessionStorage).getItem(key),
 setItem:(key,value)=>{const store=snote95Remember()?localStorage:sessionStorage;store.setItem(key,value);(store===localStorage?sessionStorage:localStorage).removeItem(key)},
 removeItem:key=>{localStorage.removeItem(key);sessionStorage.removeItem(key)}
};

// S-NOTE public deployment settings. These values are public: NEVER use sb_secret/service_role.
// Set both fields once in the published index.html to enable registration on every device.
// Deployment note: copy your existing SNOTE_PUBLIC_CONFIG (public URL and publishable key) from the deployed repository before replacing index.html.
// Blank public config means first-time browsers will see the server connection setup. Never embed a secret/service_role key.
const SNOTE_PUBLIC_CONFIG={url:'https://rmlycycleuscfqywbihj.supabase.co',key:'sb_publishable_sNBW_Qz-1H2vi1rG-ayUJg_aOWD2fHn'};
const publicDefault=validConfig(SNOTE_PUBLIC_CONFIG);
const LEGACY={finance:'s-note-office-v182-inventory-finance-ledger',finance_limits:'s-note-office-v157-finance-companies',prestock:'s-note-office-v148-prestock-ledger',monthly:'s-note-office-v165-monthly-ledger',categories:'s-note-office-v170-monthly-category-settings'};
const ownerAlias=uid=>'cld_'+uid.replace(/-/g,'').slice(0,18);
// Read company settings from the authenticated dataset snapshot, never another
// tab's shared legacy cache. Existing finance_limits payloads stay unchanged.
let snote184FinanceSettingsState=null;
function snote184FinanceSettingsCurrent(write=false){
 const context=snoteCompanyPurchaseContext(),state=snote184FinanceSettingsState;
 return !!context?.ready&&context.canRead&&!!state&&state.companyId===context.companyId&&state.user===S.user&&state.client===S.client&&state.epoch===snote220CatalogEpoch&&(!write||context.role==='admin');
}
function snote184CaptureFinanceSettings(rows){
 snote184FinanceSettingsState={companyId:S.company?.id,user:S.user,client:S.client,epoch:snote220CatalogEpoch,rows:JSON.parse(JSON.stringify(Array.isArray(rows)?rows:[]))};
}
window.snotePrestockSettingsBridge=Object.freeze({
 meta(){if(!snote184FinanceSettingsCurrent())return {};const rows=snote184FinanceSettingsState.rows;return JSON.parse(JSON.stringify(rows.find(row=>row&&typeof row==='object'&&!Array.isArray(row)&&row[SNOTE203_META])?.[SNOTE203_META]||{}));},
 rows(){return snote184FinanceSettingsCurrent()?JSON.parse(JSON.stringify(snote184FinanceSettingsState.rows)):null;},
 canWrite:()=>snote184FinanceSettingsCurrent(true),
 canWriteTotal:()=>snote306PrestockTotalAllowed(),
 updateTotal:total=>snote306PrestockTotalUpdate(total)
});

let snote306PrestockTotalPending=null;
function snote306PrestockTotalAllowed(){
 return snote184FinanceSettingsCurrent()&&['admin','accountant'].includes(snoteCompanyPurchaseContext()?.role)&&!S.conflict;
}
function snote306PrestockTotalPayload(rows,total){
 if(!Array.isArray(rows))throw Error('PRESTOCK_TOTAL_INVALID_PAYLOAD');
 const next=structuredClone(rows);let meta=null;
 for(const row of next){
  if(!row||typeof row!=='object')throw Error('PRESTOCK_TOTAL_INVALID_PAYLOAD');
  if(!Array.isArray(row)&&Object.hasOwn(row,SNOTE203_META)){
   if(meta||!row[SNOTE203_META]||typeof row[SNOTE203_META]!=='object'||Array.isArray(row[SNOTE203_META]))throw Error('PRESTOCK_TOTAL_INVALID_PAYLOAD');
   meta=row[SNOTE203_META];
  }
 }
 if(!meta){meta={};next.push({[SNOTE203_META]:meta});}
 if(Object.hasOwn(meta,'prestock')&&(!meta.prestock||typeof meta.prestock!=='object'||Array.isArray(meta.prestock)))throw Error('PRESTOCK_TOTAL_INVALID_PAYLOAD');
 meta.prestock={...meta.prestock,total};return next;
}
async function snote306PrestockTotalUpdate(total){
 if(!Number.isSafeInteger(total)||total<0||total>9999999999999)throw Error('총액은 0 이상의 원 단위 정수로 입력해 주세요. (최대 13자리)');
 if(!snote306PrestockTotalAllowed()||snote306PrestockTotalPending)throw Error('설정의 저장 상태를 확인한 뒤 다시 시도해 주세요.');
 const context=snoteCompanyPurchaseContext(),client=S.client,user=S.user,actor=currentUser,epoch=snote220CatalogEpoch;
 const entry={};snote306PrestockTotalPending=entry;
 const current=()=>snote306PrestockTotalAllowed()&&snoteCompanyPurchaseCurrent(context)&&S.client===client&&S.user===user&&currentUser===actor&&snote220CatalogEpoch===epoch;
 const check=()=>{if(!current())throw Error('로그인 또는 상사 연결이 변경되었습니다.');};
 let timer;
 try{
  const flushed=await flush();check();if(flushed?.ok!==true)throw Error('대기 중인 변경사항을 저장한 뒤 다시 시도해 주세요.');
  const key=cloudKey('finance_limits',NIL),state=snote184FinanceSettingsState,expected=Number(S.revisions.get(key)||0),payload=snote306PrestockTotalPayload(state.rows,total);
  if(!Number.isSafeInteger(expected)||expected<0||expected>2147483647)throw Error('설정의 서버 버전을 확인하지 못했습니다.');
  const revision=cloudSamePayload(payload,state.rows)?expected:expected+1;
  const unchanged=()=>current()&&snote184FinanceSettingsState===state&&Number(S.revisions.get(key)||0)===expected&&!S.saving&&!S.queue.has(key)&&!cloudPendingWrites.has(key);
  const valid=data=>data?.ok===true&&data.companyId===context.companyId&&Number.isSafeInteger(data.revision)&&data.revision===revision&&cloudSamePayload(data.payload,payload);
  let result;
  try{
   result=await Promise.race([client.rpc('snote_prestock_total_update',{p_company:context.companyId,p_expected:expected,p_total:total}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('PRESTOCK_TOTAL_TIMEOUT')),15000);})]);
  }catch(error){result={error};}finally{clearTimeout(timer);}
  check();if(!unchanged())throw Error('저장 중 설정이 변경되었습니다. 서버 자료를 다시 확인해 주세요.');
  if(result?.error?.code){
   if(result.error.code==='40001'||String(result.error.message||'').includes('PRESTOCK_TOTAL_CONFLICT')){
    S.conflict=true;showStatus('● 서버 자료를 다시 불러와 주세요','error');
    throw Error('다른 곳에서 설정이 변경되었습니다. 화면의 서버 상태 버튼으로 자료를 다시 불러온 뒤 수정해 주세요.');
   }
   throw Error('서버가 설정 변경을 승인하지 않았습니다. 로그인과 입력값을 확인해 주세요.');
  }
  let data=result?.data;
  if(result?.error||!valid(data)){
   // An interrupted response may have committed. A read acknowledges only the
   // exact total-only payload and revision sent by this request.
   const remote=await Promise.race([client.from('zc_datasets').select('company_id,dataset,owner_id,payload,revision').eq('company_id',context.companyId).eq('dataset','finance_limits').eq('owner_id',NIL).maybeSingle(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('저장 확인 응답이 지연되고 있습니다. 잠시 후 다시 시도해 주세요.')),15000);})]);clearTimeout(timer);
   check();if(!unchanged())throw Error('저장 중 설정이 변경되었습니다. 서버 자료를 다시 확인해 주세요.');
   const row=remote?.data;
   data=!remote?.error&&row?.company_id===context.companyId&&row.dataset==='finance_limits'&&row.owner_id===NIL?{ok:true,companyId:row.company_id,revision:row.revision,payload:row.payload}:null;
   if(!valid(data)){
    throw Error('저장 결과를 확인하지 못했습니다. 입력한 금액은 유지됩니다. 다시 시도해 주세요.');
   }
  }
  const raw=JSON.stringify(data.payload);originalSet.call(localStorage,LEGACY.finance_limits,raw);
  S.revisions.set(key,data.revision);snote184CaptureFinanceSettings(data.payload);
  if(typeof restoreFinanceCompanies==='function')restoreFinanceCompanies(data.payload);
  return {saved:true,total};
 }finally{clearTimeout(timer);if(snote306PrestockTotalPending===entry)snote306PrestockTotalPending=null;}
}

// Finance rows use the verified hydration body, not the shared cross-tab cache.
let snote184FinanceLedgerState=null;
function snote184FinanceLedgerCurrent(){
 const context=snoteCompanyPurchaseContext(),state=snote184FinanceLedgerState;
 return !!context?.ready&&context.canRead&&!!state&&state.companyId===context.companyId&&state.user===S.user&&state.client===S.client&&state.epoch===snote220CatalogEpoch;
}
function snote184CaptureFinanceLedger(rows){
 snote184FinanceLedgerState={companyId:S.company?.id,user:S.user,client:S.client,epoch:snote220CatalogEpoch,rows:JSON.parse(JSON.stringify(Array.isArray(rows)?rows:[]))};
}
window.snoteInventoryFinanceLedgerBridge=Object.freeze({
 rows(){return snote184FinanceLedgerCurrent()?JSON.parse(JSON.stringify(snote184FinanceLedgerState.rows)):null;},
 company(){return snote184FinanceLedgerCurrent()?snote184FinanceLedgerState.companyId:null;},
 canWrite:()=>snote184FinanceLedgerCurrent()
});

// Prestock has the same company-bound body and epoch as the finance datasets.
let snote184PrestockLedgerState=null;
function snote184PrestockLedgerCurrent(){
 const context=snoteCompanyPurchaseContext(),state=snote184PrestockLedgerState;
 return !!context?.ready&&context.canRead&&!!state&&Array.isArray(state.rows)&&state.companyId===context.companyId&&state.user===S.user&&state.client===S.client&&state.epoch===snote220CatalogEpoch;
}
function snote184CapturePrestockLedger(rows){
 snote184PrestockLedgerState={companyId:S.company?.id,user:S.user,client:S.client,epoch:snote220CatalogEpoch,rows:Array.isArray(rows)?JSON.parse(JSON.stringify(rows)):null};
}
window.snotePrestockLedgerBridge=Object.freeze({
 rows(){return snote184PrestockLedgerCurrent()?JSON.parse(JSON.stringify(snote184PrestockLedgerState.rows)):null;},
 ready:()=>snote184PrestockLedgerCurrent(),
 canWrite:()=>snote184PrestockLedgerCurrent()
});

function snoteCompanyActor(){return S.user&&S.company?S.members.find(m=>m.user_id===S.user.id&&m.company_id===S.company.id&&m.active===true&&['admin','dealer','accountant'].includes(m.role))||null:null;}
function snoteCompanyOwnerRows(){
 const company=S.company?.id,rows=new Map(S.members.filter(m=>m.company_id===company).map(m=>[m.user_id,m]));
 if(['admin','accountant'].includes(snoteCompanyActor()?.role))for(const [uid,member]of S.companyOwners)if(member.company_id===company&&!rows.has(uid))rows.set(uid,member);
 return [...rows.values()];
}
function snoteCompanyOwnerLabel(alias){const member=snoteCompanyOwnerRows().find(m=>ownerAlias(m.user_id)===alias);if(!member)return null;const name=String(member.display_name||'').trim();return member.former?'이전 직원':member.active===false?(name?name+' · 비활성':'비활성 직원'):(name||'담당 딜러');}
function snoteReadCompanyOwnerCars(alias){
 const actor=snoteCompanyActor(),uid=getOwnUuid(alias);if(!S.ready||!actor||!currentUser||currentUser.username!==ownerAlias(S.user.id)||currentUser.role!==actor.role||!uid||(actor.role==='dealer'&&uid!==S.user.id))return [];
 const raw=parsePayload(localStorage.getItem(storageKey('cars',alias))||'[]');if(!Array.isArray(raw))return [];
 const records=normalizedCars(raw.map(car=>car&&typeof car==='object'?{...car,ownerId:alias}:car),alias);
 if(S.revisions.has(cloudKey('cars',uid)))for(const car of records)S.carScopes.set(car,{companyId:S.company.id,ownerId:uid,carId:String(car.id),epoch:snote220CatalogEpoch});
 return records;
}
function snoteCompanyCarAllowed(car){const context=snoteCompanyPurchaseContext(),source=car&&S.carScopes.get(car);return !!context?.ready&&context.canRead&&(!isAccountant()||window.snoteCompanyPurchaseIsReady?.()===true)&&!!source&&source.companyId===context.companyId&&source.ownerId===getOwnUuid(car.ownerId)&&source.carId===String(car.id)&&source.epoch===snote220CatalogEpoch;}
function snoteCompanyPurchaseContext(){
 const member=snoteCompanyActor();if(!member||!S.client||!currentUser||currentUser.username!==ownerAlias(S.user.id)||currentUser.role!==member.role)return null;
 return {key:JSON.stringify([S.company.id,S.user.id,snote220CatalogEpoch,member.role]),companyId:S.company.id,userId:S.user.id,ownerAlias:ownerAlias(S.user.id),role:member.role,canCompany:member.role==='admin',canRead:['admin','accountant'].includes(member.role),ready:S.ready&&!S.loading};
}
function snoteCompanyPurchaseCurrent(context){const now=snoteCompanyPurchaseContext();return !!context&&!!now&&context.key===now.key;}
function snoteCompanyPurchaseError(code){return Object.assign(Error(code),{code});}
let snote2184CompanyPurchasePending=null;
function snoteCompanyPurchaseLoad(context){
 if(!snoteCompanyPurchaseCurrent(context)||!context.canRead||!snoteCompanyPurchaseContext()?.ready)return Promise.reject(snoteCompanyPurchaseError('FORBIDDEN'));
 const client=S.client,pending=snote2184CompanyPurchasePending;
 if(pending?.key===context.key&&pending.client===client)return pending.task;
 const entry={key:context.key,client,task:null};snote2184CompanyPurchasePending=entry;
 entry.task=snote2184CompanyPurchaseRead(context).finally(()=>{if(snote2184CompanyPurchasePending===entry)snote2184CompanyPurchasePending=null;});return entry.task;
}
async function snote2184CompanyPurchaseRead(context){
 if(!snoteCompanyPurchaseCurrent(context)||!context.canRead||!snoteCompanyPurchaseContext()?.ready)throw snoteCompanyPurchaseError('FORBIDDEN');
 if(typeof snoteVehicleHasChanges==='function'&&snoteVehicleHasChanges())throw snoteCompanyPurchaseError('DIRTY_VEHICLE');
 const acknowledged=await flush();if(!snoteCompanyPurchaseCurrent(context)||acknowledged?.ok!==true||S.conflict)throw snoteCompanyPurchaseError('CONFLICT');
 const client=S.client,raw=new Map(),revisions=new Map(S.revisions),ownersBefore=new Map(S.companyOwners);
 for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key&&(key.startsWith('s-note-office-v12-cars-')||key.startsWith('s-note-office-v12-covers-')))raw.set(key,localStorage.getItem(key));}
 const result=await client.rpc('snote_company_purchase_rows',{p_company:context.companyId});
 if(!snoteCompanyPurchaseCurrent(context)||client!==S.client||!snoteCompanyPurchaseContext()?.ready)throw snoteCompanyPurchaseError('CONTEXT_CHANGED');
 if(result.error)throw snoteCompanyPurchaseError(result.error.code==='42501'?'FORBIDDEN':['PGRST202','42883'].includes(result.error.code)?'SETUP_REQUIRED':'NETWORK');
 const data=result.data;if(!data||data.companyId!==context.companyId||!Array.isArray(data.datasets)||!Array.isArray(data.owners))throw snoteCompanyPurchaseError('INVALID_RESPONSE');
 await snoteLoadDealerRates();if(!snoteCompanyPurchaseCurrent(context)||client!==S.client)throw snoteCompanyPurchaseError('CONTEXT_CHANGED');
 const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)&&value!==NIL,rows=new Map(),ids=new Set();
 for(const row of data.datasets){if(!row||!['cars','covers'].includes(row.dataset)||!uuid(row.ownerId)||!Number.isSafeInteger(row.revision)||row.revision<0||(row.dataset==='cars'?!Array.isArray(row.payload):!row.payload||typeof row.payload!=='object'||Array.isArray(row.payload)))throw snoteCompanyPurchaseError('INVALID_RESPONSE');const key=cloudKey(row.dataset,row.ownerId);if(rows.has(key))throw snoteCompanyPurchaseError('INVALID_RESPONSE');rows.set(key,row);ids.add(row.ownerId);}
 const ownerRows=new Map();for(const owner of data.owners){if(!owner||!uuid(owner.id)||!ids.has(owner.id)||ownerRows.has(owner.id))throw snoteCompanyPurchaseError('INVALID_RESPONSE');ownerRows.set(owner.id,{user_id:owner.id,company_id:context.companyId,display_name:String(owner.name||'').slice(0,120),active:owner.active===true,former:owner.memberExists===false});}
 for(const uid of ids)if(!ownerRows.has(uid))ownerRows.set(uid,{user_id:uid,company_id:context.companyId,display_name:'',active:false,former:true});
 const affected=new Set([...snoteCompanyOwnerRows().map(m=>m.user_id),...ids]);
 if(S.queue.size||S.saving||S.conflict||(typeof snoteVehicleHasChanges==='function'&&snoteVehicleHasChanges()))throw snoteCompanyPurchaseError('CONFLICT');
 for(const uid of affected)for(const ds of ['cars','covers']){const key=cloudKey(ds,uid),storage=storageKey(ds,ownerAlias(uid));if(localStorage.getItem(storage)!==(raw.get(storage)??null)||Number(S.revisions.get(key)||0)!==Number(revisions.get(key)||0))throw snoteCompanyPurchaseError('CONFLICT');}
 try{
  S.companyOwners.clear();for(const[uid,member]of ownerRows)S.companyOwners.set(uid,member);
  for(const uid of affected)for(const ds of ['cars','covers']){const row=rows.get(cloudKey(ds,uid));originalSet.call(localStorage,storageKey(ds,ownerAlias(uid)),row?JSON.stringify(row.payload):defaultBody(ds));cloudTabWrites.delete(cloudKey(ds,uid));if(row)S.revisions.set(cloudKey(ds,uid),row.revision);else S.revisions.delete(cloudKey(ds,uid));}
 }catch(error){S.companyOwners.clear();for(const[uid,member]of ownersBefore)S.companyOwners.set(uid,member);S.revisions.clear();for(const[key,revision]of revisions)S.revisions.set(key,revision);for(const uid of affected)for(const ds of ['cars','covers']){const storage=storageKey(ds,ownerAlias(uid)),before=raw.get(storage);if(before==null)localStorage.removeItem(storage);else originalSet.call(localStorage,storage,before);}throw snoteCompanyPurchaseError('LOCAL_CACHE_ERROR');}
 loadCarsForUser();loadCovers();buildStats();renderCars();return {count:[...rows.values()].filter(row=>row.dataset==='cars').reduce((sum,row)=>sum+row.payload.length,0)};
}
window.snoteCompanyPurchaseBridge=Object.freeze({context:snoteCompanyPurchaseContext,current:snoteCompanyPurchaseCurrent,load:snoteCompanyPurchaseLoad,carAllowed:snoteCompanyCarAllowed,financeLedgerCompany(){return window.snoteInventoryFinanceLedgerBridge.company();},ownerAllowed(alias){const c=snoteCompanyPurchaseContext();return !!c?.canRead&&snoteCompanyOwnerRows().some(m=>ownerAlias(m.user_id)===alias);}});
window.snoteAccountantDirectoryBridge=Object.freeze({snapshot(){
 const context=snoteCompanyPurchaseContext();
 if(route!=='acctInfo'||!S.ready||!isAccountant()||!context?.ready||context.role!=='accountant'||!context.canRead||!snoteCompanyPurchaseCurrent(context)||context.companyId!==S.company?.id||context.ownerAlias!==currentUser?.username)return {ready:false,members:[]};
 const seen=new Set(),text=(value,limit)=>String(value??'').replace(/[\u0000-\u001f\u007f]/g,'').slice(0,limit),members=[];
 for(const member of S.members){if(member.company_id!==context.companyId||member.active!==true||!['admin','dealer','accountant'].includes(member.role)||typeof member.user_id!=='string'||seen.has(member.user_id))continue;seen.add(member.user_id);members.push({memberId:member.user_id,name:text(member.display_name,120)||'이름 미등록',role:member.role,phone:text(member.phone,40)});}
 return {ready:true,members};
}});
// Company information is independent of dealer payment accounts and financial datasets.
let snote240InformationEpoch=0,snote240InformationIdentity=null,snote240InformationDenied=null;
const snote240InformationContexts=new WeakMap();
function snote240InformationError(code){return Object.assign(new Error(code),{code});}
function snote240InformationContext(){
 const member=snoteCompanyActor();
 if(route!=='acctInfo'||!S.ready||S.loading||!S.client||!S.user?.id||!S.company?.id||!member||member.role!=='accountant'||!isAccountant()||currentUser.username!==ownerAlias(S.user.id)||gate.hidden!==true)return null;
 const session=snoteIdleVerifiedSessions.get(S.client)?.sessionId||null,old=snote240InformationIdentity,denied=snote240InformationDenied;
 if(denied&&denied.actor===currentUser&&denied.client===S.client&&denied.user===S.user&&denied.companyId===S.company.id&&denied.session===session&&denied.navigation===snoteNavigationSession&&denied.catalogEpoch===snote220CatalogEpoch)return null;
 if(!old||old.actor!==currentUser||old.client!==S.client||old.user!==S.user||old.companyId!==S.company.id||old.session!==session||old.navigation!==snoteNavigationSession||old.catalogEpoch!==snote220CatalogEpoch){
  snote240InformationIdentity={actor:currentUser,client:S.client,user:S.user,companyId:S.company.id,session,navigation:snoteNavigationSession,catalogEpoch:snote220CatalogEpoch};snote240InformationEpoch++;
 }
 const context=Object.freeze({ready:true,key:JSON.stringify([S.company.id,S.user.id,'accountant',snote240InformationEpoch]),actorId:S.user.id,companyId:S.company.id,role:'accountant'});
 snote240InformationContexts.set(context,{identity:snote240InformationIdentity,epoch:snote240InformationEpoch});return context;
}
function snote240InformationCurrent(context){
 const saved=context&&snote240InformationContexts.get(context);if(!saved)return false;
 const now=snote240InformationContext();return !!now&&saved.identity===snote240InformationIdentity&&saved.epoch===snote240InformationEpoch&&['key','actorId','companyId','role','ready'].every(key=>context[key]===now[key]);
}
function snote240InformationAssert(context){if(!snote240InformationCurrent(context))throw snote240InformationError('INFORMATION_CONTEXT_CHANGED');}
window.snoteResetAccountantInformation=()=>{snote240InformationEpoch++;snote240InformationIdentity=null;};
function snote240InformationRevoke(expected){
 const saved=snote240InformationContexts.get(expected);if(!saved||saved.identity!==snote240InformationIdentity||saved.epoch!==snote240InformationEpoch)return;
 snote240InformationDenied=saved.identity;window.snoteResetAccountantInformation();window.SnoteAccountantInformation?.reset();
 if(route==='acctInfo')byId('alt-content').textContent='정보 이용 권한을 확인하지 못했습니다. 다시 로그인해 주세요.';
}
window.addEventListener('snote:route-changed',event=>{if(event.detail?.page!=='acctInfo')window.snoteResetAccountantInformation();});
async function snote240InformationRpc(expected,name,args){
 snote240InformationAssert(expected);
 const profile=snoteProfileContext();if(!profile||profile.userId!==expected.actorId||profile.companyId!==expected.companyId)throw snote240InformationError('INFORMATION_CONTEXT_CHANGED');
 let authTimer,bound;
 try{bound=await Promise.race([snoteProfilePinned(profile),new Promise((_,reject)=>{authTimer=setTimeout(()=>reject(snote240InformationError('INFORMATION_NETWORK')),10000);})]);}
 catch(error){snote240InformationAssert(expected);const code=error?.code==='42501'||[401,403].includes(Number(error?.status))?'INFORMATION_FORBIDDEN':error?.code==='SNOTE_PROFILE_CONTEXT'?'INFORMATION_CONTEXT_CHANGED':'INFORMATION_NETWORK';if(code==='INFORMATION_FORBIDDEN')snote240InformationRevoke(expected);throw snote240InformationError(code);}
 finally{clearTimeout(authTimer);}
 snote240InformationAssert(expected);snoteProfileAssert(profile);
 if(bound.user?.id!==expected.actorId){snote240InformationRevoke(expected);throw snote240InformationError('INFORMATION_FORBIDDEN');}
 const origin=new URL(bound.url);if(origin.protocol!=='https:'||!origin.hostname.endsWith('.supabase.co')||origin.username||origin.password||origin.port)throw snote240InformationError('INFORMATION_FORBIDDEN');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);let reader;
 try{
  const response=await fetch(origin.origin+'/rest/v1/rpc/'+name,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{apikey:bound.key,Authorization:'Bearer '+bound.token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(args),signal:controller.signal});
  snote240InformationAssert(expected);snoteProfileAssert(profile);
  reader=response.body?.getReader();if(!reader)throw snote240InformationError('INFORMATION_INVALID_RESPONSE');
  const chunks=[];let size=0;
  for(;;){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>67108864)throw snote240InformationError('INFORMATION_INVALID_RESPONSE');chunks.push(part.value);snote240InformationAssert(expected);}
  snote240InformationAssert(expected);snoteProfileAssert(profile);
  const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.length;}
  let data;try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw snote240InformationError('INFORMATION_INVALID_RESPONSE');}
  if(!response.ok||data?.ok===false){
   const known=new Set(['INFORMATION_CONTEXT_CHANGED','INFORMATION_CONFLICT','INFORMATION_INVALID_RECORD','INFORMATION_INVALID_KIND','INFORMATION_INVALID_REVISION','INFORMATION_RECORD_UNAVAILABLE','INFORMATION_GROUP_IN_USE','INFORMATION_GROUP_UNAVAILABLE','INFORMATION_GROUP_EXISTS','INFORMATION_LIMIT_REACHED']);
   const raw=data?.code,code=known.has(data?.message)?data.message:known.has(raw)?raw:raw==='40001'?'INFORMATION_CONFLICT':raw==='42501'||[401,403].includes(response.status)?'INFORMATION_FORBIDDEN':raw==='22023'?'INFORMATION_INVALID_RECORD':['PGRST202','42883','42P01'].includes(raw)?'INFORMATION_SETUP_REQUIRED':'INFORMATION_NETWORK';
   if(['INFORMATION_CONTEXT_CHANGED','INFORMATION_FORBIDDEN'].includes(code))snote240InformationRevoke(expected);throw snote240InformationError(code);
  }
  return data;
 }catch(error){snote240InformationAssert(expected);if(typeof error?.code==='string'&&/^INFORMATION_[A-Z_]+$/.test(error.code))throw error;throw snote240InformationError('INFORMATION_NETWORK');}
 finally{clearTimeout(timer);controller.abort();if(reader)try{void reader.cancel().catch(()=>{});}catch{}}
}
window.snoteAccountantInformationBridge=Object.freeze({
 context:snote240InformationContext,current:snote240InformationCurrent,
 list(expected){return snote240InformationRpc(expected,'snote_information_list_v2',{p_expected_company_id:expected.companyId});},
 save(expected,kind,record,revision){return snote240InformationRpc(expected,'snote_information_save_v2',{p_expected_company_id:expected.companyId,p_kind:kind,p_record:record,p_expected_revision:revision});},
 remove(expected,kind,id,revision){return snote240InformationRpc(expected,'snote_information_delete_v2',{p_expected_company_id:expected.companyId,p_kind:kind,p_id:id,p_expected_revision:revision});}
});
window.snoteCreateAccountantInformationStore=({onChange,version=1}={})=>{
 if(!window.SnoteAccountantInformationData)throw snote240InformationError('INFORMATION_SETUP_REQUIRED');
 return window.SnoteAccountantInformationData.create({bridge:window.snoteAccountantInformationBridge,onChange,version,isActive:()=>route==='acctInfo'&&isAccountant(),timeoutMs:30000});
};

// Scanner images use a separate inbox and do not depend on vehicle/catalog loading.
let snote247ScannerEpoch=0,snote247ScannerIdentity=null,snote247ScannerDenied=null,snote247ScannerClient=null;
const snote247ScannerContexts=new WeakMap(),snote247ScannerRequests=new Set();
function snote247ScannerError(code,uncertain=false){return Object.assign(Error('스캐너 요청을 완료하지 못했습니다.'),{code,uncertain});}
function snote247ScannerContext(){
 if(route!=='acctScanner'||!isAccountant()||!S.ready||S.loading||!snoteWorkspaceVisible())return null;
 const office=snote130OfficeContext(),profile=snoteProfileContext(),sessionId=snoteIdleVerifiedSessions.get(S.client)?.sessionId;
 if(!office?.ready||!profile||profile.companyId!==office.companyId||profile.userId!==office.userId||typeof sessionId!=='string'||!sessionId)return null;
 const identityKey=JSON.stringify([office.key,profile.key,sessionId,snoteNavigationSession]);if(snote247ScannerDenied===identityKey)return null;
 if(!snote247ScannerIdentity||snote247ScannerIdentity.key!==identityKey||snote247ScannerIdentity.actor!==currentUser||snote247ScannerIdentity.client!==S.client){
  snote247ScannerIdentity={key:identityKey,actor:currentUser,client:S.client};snote247ScannerEpoch++;
 }
 const context=Object.freeze({ready:true,key:JSON.stringify([identityKey,snote247ScannerEpoch]),deviceKey:JSON.stringify([office.companyId,office.userId,sessionId]),credentialScope:JSON.stringify([office.companyId,office.userId]),companyId:office.companyId,userId:office.userId});
 snote247ScannerContexts.set(context,{identity:snote247ScannerIdentity,epoch:snote247ScannerEpoch,office,profile,sessionId});return context;
}
function snote247ScannerCurrent(context){
 const saved=context&&snote247ScannerContexts.get(context);if(!saved)return false;const now=snote247ScannerContext();
 return !!now&&saved.identity===snote247ScannerIdentity&&saved.epoch===snote247ScannerEpoch&&now.key===context.key&&now.companyId===context.companyId&&now.userId===context.userId&&snote130OfficeCurrent(saved.office)&&snoteProfileCurrent(saved.profile);
}
function snote247ScannerAssert(context,isCurrent=()=>true){if(!snote247ScannerCurrent(context)||!isCurrent())throw snote247ScannerError('SCANNER_CONTEXT_CHANGED');}
function snote247ScannerReset({clearDenied=false}={}){
 snote247ScannerEpoch++;snote247ScannerIdentity=null;if(clearDenied)snote247ScannerDenied=null;
 for(const controller of snote247ScannerRequests)controller.abort();snote247ScannerRequests.clear();snote247ScannerClient?.reset();snote247ScannerClient=null;
}
function snote247ScannerRevoke(context){
 const saved=snote247ScannerContexts.get(context);if(!saved||saved.identity!==snote247ScannerIdentity)return;
 snote247ScannerDenied=saved.identity.key;snote247ScannerReset();window.SnoteScanner?.reset();
 if(route==='acctScanner')$('alt-content').textContent='스캐너 이용 권한을 확인하지 못했습니다. 다시 로그인해 주세요.';
}
async function snote247ScannerRequest(context,value,isCurrent=()=>true,analysis=false){
 snote247ScannerAssert(context,isCurrent);const saved=snote247ScannerContexts.get(context),controller=new AbortController();snote247ScannerRequests.add(controller);
 const transferAction=value.action==='list-transfers'?'list':value.action==='transfer-document'?'transfer':null,mutation=['upload','delete','transfer-document'].includes(value.action);let sent=false,authTimer,requestTimer;
 try{
  const bound=await Promise.race([snoteProfilePinned(saved.profile),new Promise((_,reject)=>{authTimer=setTimeout(()=>reject(snote247ScannerError('NETWORK')),10000);})]);clearTimeout(authTimer);snote247ScannerAssert(context,isCurrent);
  if(bound.user.id!==context.userId||snoteIdleSessionId(bound.session)!==saved.sessionId)throw snote247ScannerError('SCANNER_CONTEXT_CHANGED');
  let body;const scopedSave=value.action==='upload'&&typeof value.proof==='string',headers={Authorization:'Bearer '+bound.token,Accept:value.action==='read'?'image/jpeg,image/png,image/webp':'application/json','X-Snote-Scanner-Format':'v2302'};
  if(analysis==='draft'){body=new FormData();body.append('phase',value.phase);body.append('companyId',context.companyId);body.append('requestId',value.requestId);body.append('file',value.file,value.file.name||'registration-header.jpg');if(value.phase==='registration')body.append('proof',value.proof);else if(typeof value.previousProof==='string')body.append('previousProof',value.previousProof);}
  else if(scopedSave){body=new FormData();body.append('companyId',context.companyId);body.append('requestId',value.requestId);body.append('file',value.file);body.append('proof',value.proof);}
  else if(analysis==='registration'){body=new FormData();body.append('companyId',context.companyId);body.append('id',value.id);body.append('revision',String(value.revision));body.append('file',value.file,'registration-header.jpg');}
  else if(value.action==='upload'){body=new FormData();body.append('action','upload');body.append('companyId',context.companyId);body.append('requestId',value.requestId);body.append('file',value.file);}
  else if(transferAction){headers['Content-Type']='application/json';body=JSON.stringify({...value,action:transferAction,companyId:context.companyId});}
  else{headers['Content-Type']='application/json';body=JSON.stringify(analysis?{companyId:context.companyId,id:value.id,revision:value.revision}:{...value,companyId:context.companyId});}
  requestTimer=setTimeout(()=>controller.abort(),analysis||scopedSave||transferAction==='transfer'?90000:30000);sent=true;
  const response=await fetch(transferAction?'/api/scanner-transfer':analysis==='draft'?'/api/scanner-draft':scopedSave?'/api/scanner-save':analysis==='registration'?'/api/scanner-registration':analysis?'/api/scanner-analysis':'/api/scanner',{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers,body,signal:controller.signal});snote247ScannerAssert(context,isCurrent);
  const reader=response.body?.getReader();if(!reader)throw snote247ScannerError('SCANNER_INVALID_RESPONSE',mutation);
  const chunks=[],limit=value.action==='read'&&response.ok?5*1024*1024:65536;let size=0;
  try{for(;;){const part=await reader.read();snote247ScannerAssert(context,isCurrent);if(part.done)break;size+=part.value.byteLength;if(size>limit)throw snote247ScannerError('SCANNER_INVALID_RESPONSE',mutation);chunks.push(part.value);}}finally{await reader.cancel().catch(()=>{});}
  const bytes=new Uint8Array(size);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.byteLength;}snote247ScannerAssert(context,isCurrent);
  if(value.action==='read'&&response.ok){const type=response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();if(!['image/jpeg','image/png','image/webp'].includes(type))throw snote247ScannerError('SCANNER_INVALID_RESPONSE');return new Blob([bytes],{type});}
  let data;try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw snote247ScannerError('SCANNER_INVALID_RESPONSE',mutation);}
  if(!response.ok){
   const statuses={UNAUTHORIZED:401,FORBIDDEN:403,INVALID_REQUEST:400,CONFLICT:409,DRAFT_EXPIRED:409,BUSY:429,LIMIT:429,PAYLOAD_TOO_LARGE:413,UNSUPPORTED_MEDIA_TYPE:415,SETUP_REQUIRED:503,NETWORK:502,METHOD_NOT_ALLOWED:405,OCR_SETUP_REQUIRED:503,OCR_RATE_LIMITED:429,OCR_UPSTREAM:502};
   const code=Object.hasOwn(statuses,data?.code)&&statuses[data.code]===response.status?data.code:response.status===401||response.status===403?'FORBIDDEN':response.status===409?'CONFLICT':'NETWORK';
   if(['UNAUTHORIZED','FORBIDDEN'].includes(code))snote247ScannerRevoke(context);
   throw snote247ScannerError(code,mutation&&code==='NETWORK');
  }
  return data;
 }catch(error){
  if(!snote247ScannerCurrent(context)||!isCurrent())throw snote247ScannerError('SCANNER_CONTEXT_CHANGED');
  if(error?.code==='42501'){snote247ScannerRevoke(context);throw snote247ScannerError('FORBIDDEN');}
  if(typeof error?.code==='string'&&/^(?:SCANNER_[A-Z_]+|OCR_SETUP_REQUIRED|OCR_RATE_LIMITED|OCR_UPSTREAM|DRAFT_EXPIRED|NETWORK|CONFLICT|BUSY|LIMIT|FORBIDDEN|UNAUTHORIZED|INVALID_REQUEST|UNSUPPORTED_MEDIA_TYPE|PAYLOAD_TOO_LARGE|SETUP_REQUIRED|METHOD_NOT_ALLOWED)$/.test(error.code))throw error;
  throw snote247ScannerError('NETWORK',mutation&&sent);
 }finally{clearTimeout(authTimer);clearTimeout(requestTimer);controller.abort();snote247ScannerRequests.delete(controller);}
}
function snote247Scans(){
 if(!snote247ScannerClient){if(!window.SnoteScannerClient)throw snote247ScannerError('SETUP_REQUIRED');snote247ScannerClient=window.SnoteScannerClient.create({current:snote247ScannerCurrent,companyId:context=>context.companyId,request:snote247ScannerRequest,
  openViewer:options=>window.SnoteVehicleImageViewer?.open(options)||false,
  closeViewer:url=>{if($('zoom-image')?.getAttribute('src')===url)void window.SnoteVehicleImageViewer?.close({restoreFocus:false});}});}
 return snote247ScannerClient;
}
// The vehicle viewer can read attachments without opening the scanner route.
function snoteReviewClient(context,active){
 const office=snote130OfficeContext(),profile=snoteProfileContext(),sessionId=snoteIdleVerifiedSessions.get(S.client)?.sessionId;
 const current=()=>!!(office?.ready&&profile&&sessionId&&profile.companyId===office.companyId&&profile.userId===office.userId&&
  snote130OfficeCurrent(office)&&snoteProfileCurrent(profile)&&snoteIdleVerifiedSessions.get(S.client)?.sessionId===sessionId&&active()&&
  (context?snote247ScannerCurrent(context)&&office.companyId===context.companyId:isAccountant()&&snoteWorkspaceVisible()));
 const assert=()=>{if(!current())throw snote247ScannerError('SCANNER_CONTEXT_CHANGED');};
 async function request(value,blob,signal){
  assert();
  if(!context&&!['attached','image'].includes(value.action))throw snote247ScannerError('FORBIDDEN');
  const bound=await snoteProfilePinned(profile);assert();
  if(bound.user.id!==office.userId||snoteIdleSessionId(bound.session)!==sessionId)throw snote247ScannerError('SCANNER_CONTEXT_CHANGED');
  const body=JSON.stringify({...value,companyId:office.companyId}),headers={Authorization:'Bearer '+bound.token,'Content-Type':blob?.type||'application/json'};
  if(blob)headers['X-Snote-Review']=body;
  const res=await fetch('/api/scanner-review',{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',redirect:'error',headers,body:blob||body,signal});
  assert();
  if(res.ok&&['image','original'].includes(value.action)){const file=await res.blob();assert();return file;}
  const json=await res.json();assert();
  if(!res.ok||!json.ok||json.companyId!==office.companyId)throw snote247ScannerError(json.code||'NETWORK');
  return json.result;
 }
 return {current,request};
}
window.snoteScannerBridge=Object.freeze({context:snote247ScannerContext,current:snote247ScannerCurrent,review:snoteReviewClient,
 draft(context,value,isCurrent){snote247ScannerAssert(context,isCurrent);if(!value||!['analyze','registration'].includes(value.phase)||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value.requestId||'')||!(value.file instanceof Blob)||value.file.size<1||value.file.size>5*1024*1024||!['image/jpeg','image/png','image/webp'].includes(value.file.type)||value.phase==='registration'&&(value.file.type!=='image/jpeg'||typeof value.proof!=='string'||!value.proof||value.proof.length>4096 )||value.previousProof!==undefined&&(value.phase!=='analyze'||typeof value.previousProof!=='string'||value.previousProof.length<3||value.previousProof.length>4096||!/^[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+$/.test(value.previousProof)))throw snote247ScannerError('INVALID_REQUEST');return snote247ScannerRequest(context,value,isCurrent,'draft');},
 async saveDraft(context,value,isCurrent){snote247ScannerAssert(context,isCurrent);if(typeof value?.proof!=='string'||!value.proof||value.proof.length>4096)throw snote247ScannerError('INVALID_REQUEST');const ack=await snote247Scans().upload(context,value,isCurrent);snote247ScannerAssert(context,isCurrent);if(ack.linkage?.status==='linked'){snote238RegistrationReset();snote174VehicleDocumentSnapshot=null;}return ack;},
 listScannerTransfers(context,value,isCurrent){snote247ScannerAssert(context,isCurrent);return snote247Scans().listTransfers(context,value,isCurrent);},
 async transferScannerDocument(context,value,isCurrent){snote247ScannerAssert(context,isCurrent);const ack=await snote247Scans().transferDocument(context,value,isCurrent);snote247ScannerAssert(context,isCurrent);if(ack.item.status==='linked'){snote238RegistrationReset();snote174VehicleDocumentSnapshot=null;}return ack;},
 list(context,options,isCurrent){snote247ScannerAssert(context,isCurrent);return snote247Scans().list(context,options,isCurrent);},
 analyze(context,value,isCurrent){snote247ScannerAssert(context,isCurrent);if(!value||value.revision!==1||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value.id||''))throw snote247ScannerError('INVALID_REQUEST');return snote247ScannerRequest(context,{id:value.id,revision:value.revision},isCurrent,true);},
 registration(context,value,isCurrent){snote247ScannerAssert(context,isCurrent);if(!value||value.revision!==1||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value.id||'')||!(value.file instanceof Blob)||value.file.type!=='image/jpeg'||value.file.size<1||value.file.size>5*1024*1024)throw snote247ScannerError('INVALID_REQUEST');return snote247ScannerRequest(context,value,isCurrent,'registration');},
 read(context,value,isCurrent){snote247ScannerAssert(context,isCurrent);return snote247Scans().read(context,value,isCurrent);},
 upload(context,value,isCurrent){snote247ScannerAssert(context,isCurrent);return snote247Scans().upload(context,value,isCurrent);},
 remove(context,value,isCurrent){snote247ScannerAssert(context,isCurrent);return snote247Scans().remove(context,value,isCurrent);},
 open(context,value,origin,isCurrent,style){snote247ScannerAssert(context,isCurrent);return snote247Scans().open(context,value,origin,isCurrent,style);},
 download(context,value,isCurrent,style){snote247ScannerAssert(context,isCurrent);return snote247Scans().download(context,value,isCurrent,style);}
});
window.addEventListener('snote:auth-reset',()=>snote247ScannerReset({clearDenied:true}));window.addEventListener('pagehide',()=>snote247ScannerReset({clearDenied:true}));
window.addEventListener('snote:route-changed',event=>{if(event.detail?.page!=='acctScanner')snote247ScannerReset();});

// Company form library is separate from office workflow documents and vehicle media.
let snote274FormsEpoch=0,snote274FormsIdentity=null,snote274FormsDenied=null,snote274FormsClient=null;
const snote274FormsContexts=new WeakMap(),snote274FormsRequests=new Set();
function snote274FormsError(code,uncertain=false){return Object.assign(Error('양식지함 요청을 완료하지 못했습니다.'),{code,uncertain});}
function snote274FormsContext(){
 if(route!=='dealerForms'||!snoteWorkspaceVisible()||!S.ready||S.loading)return null;
 const member=snoteCompanyActor(),profile=snoteProfileContext(),sessionId=snoteIdleVerifiedSessions.get(S.client)?.sessionId;
 if(!profile||!member||!['dealer','admin','accountant'].includes(member.role)||member.role!==currentUser?.role||currentUser.username!==ownerAlias(S.user?.id)||typeof sessionId!=='string'||!sessionId)return null;
 const identityKey=JSON.stringify([profile.key,member.role,sessionId,snoteNavigationSession]);if(snote274FormsDenied===identityKey)return null;
 if(!snote274FormsIdentity||snote274FormsIdentity.key!==identityKey||snote274FormsIdentity.actor!==currentUser||snote274FormsIdentity.client!==S.client){snote274FormsIdentity={key:identityKey,actor:currentUser,client:S.client};snote274FormsEpoch++;}
 const context=Object.freeze({ready:true,key:JSON.stringify([identityKey,snote274FormsEpoch]),companyId:profile.companyId,ownerId:profile.userId,role:member.role,canManage:member.role==='accountant'});
 snote274FormsContexts.set(context,{identity:snote274FormsIdentity,epoch:snote274FormsEpoch,profile,sessionId});return context;
}
function snote274FormsCurrent(context){const saved=context&&snote274FormsContexts.get(context);if(!saved)return false;const now=snote274FormsContext();return !!now&&saved.identity===snote274FormsIdentity&&saved.epoch===snote274FormsEpoch&&now.key===context.key&&snoteProfileCurrent(saved.profile);}
function snote274FormsAssert(context,isCurrent=()=>true){if(!snote274FormsCurrent(context)||isCurrent()!==true)throw snote274FormsError('FORMS_CONTEXT_CHANGED');}
function snote274FormsReset({clearDenied=false}={}){snote274FormsEpoch++;snote274FormsIdentity=null;if(clearDenied)snote274FormsDenied=null;for(const controller of snote274FormsRequests)controller.abort();snote274FormsRequests.clear();snote274FormsClient?.reset();snote274FormsClient=null;}
function snote274FormsRevoke(context){const saved=snote274FormsContexts.get(context);if(!saved||saved.identity!==snote274FormsIdentity)return;snote274FormsDenied=saved.identity.key;snote274FormsReset();window.SnoteDealerForms?.reset();if(route==='dealerForms')$('alt-content').textContent='양식지함 이용 권한을 확인하지 못했습니다. 다시 로그인해 주세요.';}
const snote276FormsMimeTypes=Object.freeze(["image/jpeg","image/png","image/webp","application/pdf","application/x-hwp","application/vnd.hancom.hwpx","application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document","application/vnd.ms-excel","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","application/vnd.ms-powerpoint","application/vnd.openxmlformats-officedocument.presentationml.presentation"]);
async function snote274FormsRequest(context,value,isCurrent=()=>true){
 snote274FormsAssert(context,isCurrent);const saved=snote274FormsContexts.get(context),controller=new AbortController(),mutation=['upload','delete'].includes(value.action);snote274FormsRequests.add(controller);let sent=false,authTimer,timer;
 try{
  const bound=await Promise.race([snoteProfilePinned(saved.profile),new Promise((_,reject)=>{authTimer=setTimeout(()=>reject(snote274FormsError('NETWORK')),10000);})]);clearTimeout(authTimer);snote274FormsAssert(context,isCurrent);
  if(bound.user.id!==context.ownerId||snoteIdleSessionId(bound.session)!==saved.sessionId)throw snote274FormsError('FORMS_CONTEXT_CHANGED');
  const headers={Authorization:'Bearer '+bound.token,Accept:value.action==='read'?snote276FormsMimeTypes.join(','):'application/json'};let body;
  if(value.action==='upload'){body=new FormData();body.append('action','upload');body.append('companyId',context.companyId);body.append('requestId',value.requestId);body.append('title',value.title);body.append('file',value.file);}
  else{headers['Content-Type']='application/json';body=JSON.stringify({...value,companyId:context.companyId});}
  timer=setTimeout(()=>controller.abort(),45000);sent=true;
  const response=await fetch('/api/dealer-forms',{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers,body,signal:controller.signal});snote274FormsAssert(context,isCurrent);
  const reader=response.body?.getReader(),limit=value.action==='read'&&response.ok?5*1024*1024:256*1024;if(!reader)throw snote274FormsError('FORMS_INVALID_RESPONSE',mutation);const chunks=[];let size=0;
  try{for(;;){const part=await reader.read();snote274FormsAssert(context,isCurrent);if(part.done)break;size+=part.value.byteLength;if(size>limit)throw snote274FormsError('FORMS_INVALID_RESPONSE',mutation);chunks.push(part.value);}}finally{await reader.cancel().catch(()=>{});}
  const bytes=new Uint8Array(size);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.byteLength;}snote274FormsAssert(context,isCurrent);
  if(value.action==='read'&&response.ok){const type=response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();if(!snote276FormsMimeTypes.includes(type))throw snote274FormsError('FORMS_INVALID_RESPONSE');return new Blob([bytes],{type});}
  let data;try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw snote274FormsError('FORMS_INVALID_RESPONSE',mutation);}
  if(!response.ok){const statuses={UNAUTHORIZED:401,FORBIDDEN:403,INVALID_REQUEST:400,CONFLICT:409,BUSY:429,LIMIT:429,PAYLOAD_TOO_LARGE:413,UNSUPPORTED_MEDIA_TYPE:415,SETUP_REQUIRED:503,NETWORK:502,METHOD_NOT_ALLOWED:405},code=Object.hasOwn(statuses,data?.code)&&statuses[data.code]===response.status?data.code:response.status===401||response.status===403?'FORBIDDEN':response.status===409?'CONFLICT':'NETWORK';if(['UNAUTHORIZED','FORBIDDEN'].includes(code))snote274FormsRevoke(context);throw snote274FormsError(code,mutation&&code==='NETWORK');}
  return data;
 }catch(error){
  if(['UNAUTHORIZED','FORBIDDEN'].includes(error?.code))throw error;
  if(!snote274FormsCurrent(context)||isCurrent()!==true)throw snote274FormsError('FORMS_CONTEXT_CHANGED');
  if(error?.code==='42501'||error?.status===401){snote274FormsRevoke(context);throw snote274FormsError('FORBIDDEN');}
  if(typeof error?.code==='string'&&['NETWORK','FORMS_INVALID_RESPONSE','FORMS_CONTEXT_CHANGED','INVALID_REQUEST','CONFLICT','BUSY','LIMIT','PAYLOAD_TOO_LARGE','UNSUPPORTED_MEDIA_TYPE','SETUP_REQUIRED','METHOD_NOT_ALLOWED'].includes(error.code))throw error;
  throw snote274FormsError('NETWORK',sent&&mutation);
 }finally{clearTimeout(authTimer);clearTimeout(timer);controller.abort();snote274FormsRequests.delete(controller);}
}
function snote274FormsStore(){if(!snote274FormsClient){if(!window.SnoteDealerFormsClient)throw snote274FormsError('SETUP_REQUIRED');snote274FormsClient=window.SnoteDealerFormsClient.create({current:snote274FormsCurrent,companyId:context=>context.companyId,ownerId:context=>context.ownerId,request:snote274FormsRequest});}return snote274FormsClient;}
window.snoteDealerFormsBridge=Object.freeze({context:snote274FormsContext,current:snote274FormsCurrent,
 load(context){snote274FormsAssert(context);return snote274FormsStore().load(context);},
 upload(context,value,isCurrent){snote274FormsAssert(context,isCurrent);if(context.canManage!==true)throw snote274FormsError('FORBIDDEN');return snote274FormsStore().upload(context,value,isCurrent);},
 remove(context,value,isCurrent){snote274FormsAssert(context,isCurrent);if(context.canManage!==true)throw snote274FormsError('FORBIDDEN');return snote274FormsStore().remove(context,value,isCurrent);},
 read(context,value,isCurrent){snote274FormsAssert(context,isCurrent);return snote274FormsStore().read(context,value,isCurrent);}
});
window.addEventListener('snote:auth-reset',()=>{snote274FormsReset({clearDenied:true});window.SnoteDealerForms?.reset();});window.addEventListener('pagehide',()=>snote274FormsReset({clearDenied:true}));
window.addEventListener('snote:route-changed',event=>{if(event.detail?.page!=='dealerForms'){snote274FormsReset();window.SnoteDealerForms?.reset();}});
window.addEventListener('pageshow',event=>{if(event.persisted&&route==='dealerForms'&&snoteWorkspaceVisible()&&snotePageAllowed('dealerForms'))buildAlt();});

// Company listings use their own read-only projection, never the full car cache.
const snote385ListingContexts=new WeakMap();
function snote385ListingError(code){return Object.assign(Error('상사 매물을 불러오지 못했습니다.'),{code});}
function snote385ListingContext(){
 if(route!=='companyListings'||!S.ready||S.loading||!snoteWorkspaceVisible()||!snotePageAllowed('companyListings'))return null;
 const member=snoteCompanyActor(),profile=snoteProfileContext();
 if(!member||!profile||!currentUser||currentUser.username!==ownerAlias(S.user.id)||currentUser.role!==member.role||profile.companyId!==S.company.id||profile.userId!==S.user.id)return null;
 const context=Object.freeze({key:JSON.stringify([profile.key,member.role,snoteNavigationSession,snote220CatalogEpoch]),actorId:profile.userId,companyId:profile.companyId,role:member.role,ready:true});
 snote385ListingContexts.set(context,{profile,actor:currentUser,user:S.user,client:S.client,role:member.role,navigation:snoteNavigationSession,epoch:snote220CatalogEpoch});
 return context;
}
function snote385ListingCurrent(context){
 const saved=context&&snote385ListingContexts.get(context),member=snoteCompanyActor();
 return !!saved&&route==='companyListings'&&S.ready&&!S.loading&&snoteWorkspaceVisible()&&snotePageAllowed('companyListings')&&saved.actor===currentUser&&saved.user===S.user&&saved.client===S.client&&saved.navigation===snoteNavigationSession&&saved.epoch===snote220CatalogEpoch&&member?.role===saved.role&&currentUser?.role===saved.role&&currentUser?.username===ownerAlias(context.actorId)&&member.company_id===context.companyId&&snoteProfileCurrent(saved.profile);
}
function snote385ListingAssert(context){if(!snote385ListingCurrent(context))throw snote385ListingError('CONTEXT_CHANGED');}
async function snote385ListingRequest(context,{signal,thumbnail=null,documentImage=null,documents=null}={}){
 snote385ListingAssert(context);const saved=snote385ListingContexts.get(context),controller=new AbortController();
 const cancel=()=>controller.abort();signal?.addEventListener('abort',cancel,{once:true});if(signal?.aborted)controller.abort();
 const timer=setTimeout(cancel,20000);let rejectAbort;
 const aborted=new Promise((_,reject)=>{rejectAbort=()=>reject(snote385ListingError(signal?.aborted?'CANCELLED':'NETWORK'));controller.signal.addEventListener('abort',rejectAbort,{once:true});if(controller.signal.aborted)rejectAbort();});
 try{
  const bound=await Promise.race([snoteProfilePinned(saved.profile),aborted]);snote385ListingAssert(context);if(controller.signal.aborted)throw snote385ListingError('CANCELLED');
  const binary=!!thumbnail||!!documentImage,target=thumbnail||documentImage;
  const path=binary?(documentImage?'/api/company-listing-document':'/api/company-listing-thumbnail'):bound.url+'/rest/v1/rpc/'+(documents?'snote_company_listing_documents':'snote_company_listings');
  const payload=binary?{companyId:context.companyId,...target}:documents?{p_company:context.companyId,p_owner:documents.ownerId,p_id:documents.id}:{p_company:context.companyId};
  const response=await Promise.race([fetch(path,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{...(!binary?{apikey:bound.key}:{}),Authorization:'Bearer '+bound.token,'Content-Type':'application/json',...(binary?{Accept:'image/jpeg,image/png,image/webp'}:{})},body:JSON.stringify(payload),signal:controller.signal}),aborted]);
  snote385ListingAssert(context);if(binary&&response.status===204)return null;
  const reader=response.body?.getReader();if(!reader)throw snote385ListingError('INVALID_RESPONSE');
  const maximum=response.ok?(binary?10*1024*1024:documents?64*1024:8*1024*1024):65536;
  const chunks=[];let size=0;
  try{for(;;){const part=await Promise.race([reader.read(),aborted]);snote385ListingAssert(context);if(controller.signal.aborted)throw snote385ListingError('CANCELLED');if(part.done)break;size+=part.value.byteLength;if(size>maximum)throw snote385ListingError('INVALID_RESPONSE');chunks.push(part.value);}}finally{void reader.cancel().catch(()=>{});}
  const bytes=new Uint8Array(size);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.byteLength;}
  snote385ListingAssert(context);
  if(binary&&response.ok){const type=(response.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase();if(!size||!['image/jpeg','image/png','image/webp'].includes(type))throw snote385ListingError('INVALID_RESPONSE');return new Blob([bytes],{type});}
  let data;try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw snote385ListingError('INVALID_RESPONSE');}
  snote385ListingAssert(context);
  if(!response.ok){const code=[401,403].includes(response.status)||data?.code==='42501'?'FORBIDDEN':['PGRST202','42883','SETUP_REQUIRED'].includes(data?.code)?'SETUP_REQUIRED':data?.message==='COMPANY_LISTINGS_TOO_LARGE'?'TOO_LARGE':'NETWORK';throw snote385ListingError(code);}
  if(documents){if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).length!==4||Object.keys(data).some(key=>!['companyId','ownerId','id','kinds'].includes(key))||data.companyId!==context.companyId||data.ownerId!==documents.ownerId||data.id!==documents.id||!Array.isArray(data.kinds)||data.kinds.length>3||new Set(data.kinds).size!==data.kinds.length||data.kinds.some(kind=>!['registration','inspection1','inspection2'].includes(kind)))throw snote385ListingError('INVALID_RESPONSE');return data;}
  if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).some(key=>!['companyId','complete','vehicles'].includes(key))||data.companyId!==context.companyId||data.complete!==true||!Array.isArray(data.vehicles)||data.vehicles.length>5000)throw snote385ListingError('INVALID_RESPONSE');
  return data;
 }catch(error){
  if(error?.code==='42501'||[401,403].includes(error?.status))throw snote385ListingError('FORBIDDEN');
  if(error?.code==='SNOTE_PROFILE_CONTEXT')throw snote385ListingError('CONTEXT_CHANGED');
  if(['CONTEXT_CHANGED','CANCELLED','NETWORK','FORBIDDEN','SETUP_REQUIRED','TOO_LARGE','INVALID_RESPONSE'].includes(error?.code))throw error;
  throw snote385ListingError(signal?.aborted?'CANCELLED':'NETWORK');
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);controller.signal.removeEventListener('abort',rejectAbort);controller.abort();}
}
function snote385ListingLoad(context,options){return snote385ListingRequest(context,options);}
function snote386ListingTarget(context,target){
 snote385ListingAssert(context);
 if(!target||typeof target!=='object'||Array.isArray(target)||Object.keys(target).length!==2||typeof target.id!=='string'||target.id.length<1||target.id.length>200||!target.id.trim()||/[\u0000-\u001f\u007f]/.test(target.id)||typeof target.ownerId!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(target.ownerId))throw snote385ListingError('INVALID_RESPONSE');
 return{id:target.id,ownerId:target.ownerId.toLowerCase()};
}
async function snote386ListingThumbnail(context,target,{signal}={}){return snote385ListingRequest(context,{signal,thumbnail:snote386ListingTarget(context,target)});}
async function snote386ListingDocuments(context,target,{signal}={}){return snote385ListingRequest(context,{signal,documents:snote386ListingTarget(context,target)});}
async function snote386ListingDocument(context,target,kind,{signal}={}){const checked=snote386ListingTarget(context,target);if(!['registration','inspection1','inspection2'].includes(kind))throw snote385ListingError('INVALID_RESPONSE');return snote385ListingRequest(context,{signal,documentImage:{...checked,kind}});}
window.snoteCompanyListingsBridge=Object.freeze({context:snote385ListingContext,current:snote385ListingCurrent,load:snote385ListingLoad,thumbnail:snote386ListingThumbnail,documents:snote386ListingDocuments,document:snote386ListingDocument});
window.addEventListener('pageshow',event=>{if(event.persisted&&route==='companyListings'&&snoteWorkspaceVisible()&&snotePageAllowed('companyListings'))buildAlt();});

// These views receive minimal, live company projections, never resident identities.
const snote244BusinessContexts=new WeakMap();
function snote244BusinessContext(page=route){
 if(!['acctCustomers','acctDealerIncome','acctOperations','acctTax'].includes(page)||route!==page||!isAccountant()||!S.ready||S.loading||!snoteWorkspaceVisible())return null;
 const office=snote130OfficeContext(),purchase=snoteCompanyPurchaseContext();
 if(!office?.ready||!purchase?.ready||!purchase.canRead||purchase.role!=='accountant'||!snoteCompanyPurchaseCurrent(purchase))return null;
 const context=Object.freeze({ready:true,key:JSON.stringify([office.key,purchase.key,page,snoteNavigationSession,snote220CatalogEpoch])});
 snote244BusinessContexts.set(context,{office,purchase,page,actor:currentUser,navigation:snoteNavigationSession,epoch:snote220CatalogEpoch});return context;
}
function snote244BusinessCurrent(context){
 const saved=context&&snote244BusinessContexts.get(context);
 return !!saved&&saved.page===route&&saved.actor===currentUser&&saved.navigation===snoteNavigationSession&&saved.epoch===snote220CatalogEpoch&&isAccountant()&&snoteWorkspaceVisible()&&snote130OfficeCurrent(saved.office)&&snoteCompanyPurchaseCurrent(saved.purchase)&&snoteCompanyPurchaseContext()?.ready===true;
}
function snote244BusinessAssert(context){if(!snote244BusinessCurrent(context))throw Object.assign(Error('로그인 또는 상사 연결이 변경되었습니다.'),{code:'CONTEXT_CHANGED'});}
const snote244Clean=(value,max=120)=>String(value??'').replace(/[\u0000-\u001f\u007f]/g,'').slice(0,max);
const snote244Date=value=>{const day=snotePurchaseDateSortKey(value);return day&&!day.startsWith('0000')?day:'';};
// v2.389 Only a uniquely linked purchase document may suggest a supplier.
// No identification numbers in the projection. Broker lookup is explicit and per vehicle.
async function snote389TaxProjection(context,byId){
 const math=await import('./assets/income-settlement-model.js?v=2.174');snote244BusinessAssert(context);
 const office=snote244BusinessContexts.get(context).office,suppliers=new Map();
 const plate=v=>String(v||'').replace(/[\s-]+/g,'');
 let records=[];
 try{records=await window.snoteContractOfficeBridge.list(office,'purchase');}
 catch(error){snote244BusinessAssert(context);if(['FORBIDDEN','42501','CONTEXT_CHANGED'].includes(error?.code))throw error;}
 snote244BusinessAssert(context);
 for(const row of records){
  if(row.documentKind!=='purchase'||!row.carOwnerId||row.carId==null)continue;
  const key=JSON.stringify([row.carOwnerId,String(row.carId)]),car=byId.get(key);
  if(!car)continue;
  const printed=plate(row.payload?.plate),name=snote244Clean(row.payload?.sellerName,120).trim();
  suppliers.set(key,suppliers.has(key)||(printed&&printed!==plate(car.plate))?'':name);
 }
 const whole=v=>{const n=typeof v==='number'?v:typeof v==='string'&&v.trim()?Number(v):NaN;return Number.isSafeInteger(n)&&n>=0?n:null;};
 const vehicles=[];
 for(const [key,car] of byId){
  if(!car)continue;const scope=S.carScopes.get(car),costs=[];
  for(const [field,label] of COST_FIELDS){const amount=whole(car.costs?.[field]);if(amount)costs.push({key:field,label,amount});}
  const interest=whole(normalizeCosts(car).inventoryInterest);if(interest)costs.push({key:'inventoryInterest',label:'재고 이자',amount:interest});
  for(const item of normalizeRepairItems(car)){const amount=whole(item.amount);if(amount)costs.push({key:'repair',label:snote244Clean(item.memo,60)||'수리비',amount});}
  const custom=globalThis.SnoteCustomCosts?.normalize(car.customCosts)||{},labels=car.customCostLabels&&typeof car.customCostLabels==='object'?car.customCostLabels:{};
  for(const [id,amount] of Object.entries(custom))if(amount>0)costs.push({key:id,label:snote244Clean(labels[id],60)||'추가 비용',amount});
  let income=null,invoice=false;
  if(car.status==='판매완료'){
   income={complete:false};
   if(snote135IncomeComplete(car)){try{const record=car.incomeSettlement,document=math.normalizeDocument(record.document),totals=math.calculate(document,{customCostsWon:globalThis.SnoteCustomCosts.sum(custom)}).totals;
    invoice=document.purchaseKind==='invoice'||document.cells.D10>0;
    income={complete:true,dealerAmount:Number.isSafeInteger(totals.purchaseIncome)?totals.purchaseIncome:null,brokerAmount:Number.isSafeInteger(totals.brokerIncome)?totals.brokerIncome:null,brokerName:snote244Clean(document.cells?.H49,100),brokerIdentityStored:Object.hasOwn(record,'privateCipher')};}catch{income={complete:false};}}
  }
  vehicles.push({id:key,supplierName:suppliers.get(key)||'',invoice,plate:snote244Clean(car.plate,32),model:snote244Clean(car.model,200),vin:snote244Clean(car.vin,40),year:snote244Clean(car.year,8),status:snote244Clean(car.status,20),purchaseAt:snote244Date(car.purchaseAt),soldAt:snote244Date(car.soldAt),buy:whole(car.buy),dealerName:snote244Clean(dealerLabel(car),100),dealerKey:snote244Clean(scope?.ownerId,80),costs,income});
 }
 snote244BusinessAssert(context);return {complete:true,vehicles};
}
async function snote389RevealBroker(context,vehicleId,isCurrent=()=>true){
 snote244BusinessAssert(context);const saved=snote244BusinessContexts.get(context);
 if(saved.page!=='acctTax'||typeof vehicleId!=='string')throw Object.assign(Error('요청을 확인해 주세요.'),{code:'TAX_REQUEST_INVALID'});
 let owner,carId;try{[owner,carId]=JSON.parse(vehicleId);}catch{}
 const matches=()=>cars.filter(c=>snoteCompanyCarAllowed(c)&&S.carScopes.get(c)?.ownerId===owner&&String(c.id)===carId);
 const found=matches(),car=found[0],record=car?.incomeSettlement;
 if(found.length!==1||car.status!=='판매완료'||!snote135IncomeComplete(car)||!Object.hasOwn(record,'privateCipher'))throw Object.assign(Error('저장된 알선딜러 번호가 없습니다.'),{code:'TAX_IDENTITY_MISSING'});
 const profile=snoteProfileContext(),assert=()=>{snote244BusinessAssert(context);snoteProfileAssert(profile);if(!isCurrent()||profile?.companyId!==saved.office.companyId||profile?.userId!==saved.office.userId)throw Object.assign(Error('로그인 또는 상사 연결이 변경되었습니다.'),{code:'CONTEXT_CHANGED'});};
 assert();const math=await import('./assets/income-settlement-model.js?v=2.174'),expected=await math.documentFingerprint(record);assert();
 const bound=await snoteProfilePinned(profile);assert();
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
 try{
  const response=await fetch('/api/income-settlement',{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal,
   headers:{Authorization:'Bearer '+bound.token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({action:'load',companyId:saved.office.companyId,ownerId:owner,carId})});
  assert();let data=null;try{data=await response.json();}catch{}assert();
  if(!response.ok)throw Object.assign(Error('알선딜러 번호를 불러오지 못했습니다.'),{code:response.status===403||response.status===401?'FORBIDDEN':'NETWORK'});
  const current=matches();
  if(!data?.ok||!data.stored||data.source?.ownerId!==owner||data.source?.carId!==carId||data.baseVersion!==expected||
     current.length!==1||current[0]!==car||car.incomeSettlement!==record||data.document?.cells?.H49!==record.document.cells.H49)
   throw Object.assign(Error('정산 자료가 변경되었습니다. 새로고침 후 확인해 주세요.'),{code:'TAX_SETTLEMENT_CHANGED'});
  const value=data.document.cells.H50;data=null;
  if(typeof value!=='string'||!/^\d{13}$/.test(value))throw Object.assign(Error('저장된 알선딜러 번호를 확인하지 못했습니다.'),{code:'TAX_IDENTITY_MISSING'});
  return value;
 }catch(error){if(error?.name==='AbortError')throw Object.assign(Error('응답 시간이 초과되었습니다.'),{code:'NETWORK'});throw error;}
 finally{clearTimeout(timer);controller.abort();}
}
let snote246OfficeDocumentClient=null;
async function snote246OfficeRequest(context,value,isCurrent=()=>true){
 snote244BusinessAssert(context);const saved=snote244BusinessContexts.get(context),profile=snoteProfileContext();
 const assert=()=>{snote244BusinessAssert(context);snoteProfileAssert(profile);if(!isCurrent()||saved.page!=='acctOperations'||profile?.userId!==saved.office.userId||profile?.companyId!==saved.office.companyId)throw Object.assign(Error('로그인 또는 상사 연결이 변경되었습니다.'),{code:'OFFICE_CONTEXT_CHANGED'});};
 assert();const controller=new AbortController();let authTimer;
 try{
  const bound=await Promise.race([snoteProfilePinned(profile),new Promise((_,reject)=>{authTimer=setTimeout(()=>reject(Error('OFFICE_NETWORK')),10000);})]);clearTimeout(authTimer);assert();
  const timer=setTimeout(()=>controller.abort(),30000);
  try{
   const headers={Authorization:'Bearer '+bound.token,Accept:value.action==='read'?Object.keys(window.SnoteOfficeDocumentClient.TYPES).join(','):'application/json'};let body;
   if(value.action==='upload'){body=new FormData();body.append('action','upload');for(const key of ['kind','expectedRevision','requestId'])body.append(key,String(value[key]));body.append('companyId',saved.office.companyId);body.append('file',value.file);}
   else{headers['Content-Type']='application/json';body=JSON.stringify({...value,companyId:saved.office.companyId});}
   const response=await fetch('/api/office-documents',{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers,body,signal:controller.signal});assert();
   const limit=value.action==='read'&&response.ok?5*1024*1024:65536,reader=response.body?.getReader();if(!reader)throw Error('OFFICE_INVALID_RESPONSE');
   const chunks=[];let size=0;
   try{for(;;){const part=await reader.read();assert();if(part.done)break;size+=part.value.byteLength;if(size>limit)throw Error('OFFICE_INVALID_RESPONSE');chunks.push(part.value);}}finally{await reader.cancel().catch(()=>{});}
   assert();const bytes=new Uint8Array(size);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.byteLength;}
   if(value.action==='read'&&response.ok){const type=response.headers.get('Content-Type')?.split(';')[0].trim();if(!Object.hasOwn(window.SnoteOfficeDocumentClient.TYPES,type))throw Error('OFFICE_INVALID_RESPONSE');return new Blob([bytes],{type});}
   let data;try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw Error('OFFICE_INVALID_RESPONSE');}
   if(!response.ok){
    const statuses={UNAUTHORIZED:401,FORBIDDEN:403,INVALID_REQUEST:400,CONFLICT:409,BUSY:429,PAYLOAD_TOO_LARGE:413,UNSUPPORTED_MEDIA_TYPE:415,SETUP_REQUIRED:503,NETWORK:502,METHOD_NOT_ALLOWED:405};
    const code=Object.hasOwn(statuses,data?.code)&&statuses[data.code]===response.status?data.code:response.status===409?'CONFLICT':response.status===403||response.status===401?'FORBIDDEN':'NETWORK';
    throw Object.assign(Error('운영서류 요청을 완료하지 못했습니다.'),{code});
   }
   return data;
  }finally{clearTimeout(timer);}
 }finally{clearTimeout(authTimer);controller.abort();}
}
function snote246OfficeDocuments(){
 if(!snote246OfficeDocumentClient){
  if(!window.SnoteOfficeDocumentClient)throw Error('운영서류 연결을 준비하고 있습니다.');
  snote246OfficeDocumentClient=window.SnoteOfficeDocumentClient.create({current:snote244BusinessCurrent,companyId:context=>snote244BusinessContexts.get(context)?.office.companyId,request:snote246OfficeRequest,
   openViewer:options=>window.SnoteVehicleImageViewer?.open(options)||false,
   closeViewer:url=>{if($('zoom-image')?.getAttribute('src')===url)void window.SnoteVehicleImageViewer?.close({restoreFocus:false});}});
 }return snote246OfficeDocumentClient;
}
function snote246ResetOfficeDocuments(){snote246OfficeDocumentClient?.reset();snote246OfficeDocumentClient=null;}
window.addEventListener('snote:auth-reset',snote246ResetOfficeDocuments);window.addEventListener('pagehide',snote246ResetOfficeDocuments);
window.addEventListener('snote:route-changed',()=>{if(route!=='acctOperations')snote246ResetOfficeDocuments();});
window.snoteAccountantBusinessBridge=Object.freeze({
 context:snote244BusinessContext,current:snote244BusinessCurrent,
 uploadDocument(context,value,isCurrent){snote244BusinessAssert(context);return snote246OfficeDocuments().upload(context,value,isCurrent);},
 deleteDocument(context,value,isCurrent){snote244BusinessAssert(context);return snote246OfficeDocuments().remove(context,value,isCurrent);},
 openDocument(context,kind,origin,isCurrent){snote244BusinessAssert(context);return snote246OfficeDocuments().open(context,kind,origin,isCurrent);},
 revealBrokerIdentity(context,vehicleId,isCurrent){return snote389RevealBroker(context,vehicleId,isCurrent);},
 async load(context,page){
  snote244BusinessAssert(context);const saved=snote244BusinessContexts.get(context);if(page!==saved.page)throw Error('BUSINESS_PAGE_INVALID');
  if(page==='acctOperations')return snote246OfficeDocuments().load(context);
  await window.snoteWaitCompanyPurchase();snote244BusinessAssert(context);
  const soldMap=()=>{const byId=new Map();for(const car of cars.filter(snoteCompanyCarAllowed)){const scope=S.carScopes.get(car),key=JSON.stringify([scope.ownerId,String(car.id)]);if(byId.has(key))byId.set(key,null);else byId.set(key,car);}return byId;};
  if(page==='acctCustomers'){
   const result=await saved.office.client.rpc('snote_accountant_sold_customers',{p_expected_company_id:saved.office.companyId});snote244BusinessAssert(context);
   if(result.error)throw Error('고객 목록을 불러오지 못했습니다.');const data=result.data;
   if(!data||data.companyId!==saved.office.companyId||data.ownerId!==saved.office.userId||data.complete!==true||!Array.isArray(data.customers)||data.customers.length>5000)throw Error('CUSTOMER_RESPONSE_INVALID');
   const seen=new Set(),customers=[],byId=soldMap();
   for(const row of data.customers){
    if(!row||typeof row.carOwnerId!=='string'||typeof row.carId!=='string'||typeof row.name!=='string'||typeof row.phone!=='string')throw Error('CUSTOMER_RESPONSE_INVALID');
    const key=JSON.stringify([row.carOwnerId,row.carId]),car=byId.get(key);if(!car||car.status!=='판매완료'||seen.has(key))continue;seen.add(key);
    customers.push({id:key,name:snote244Clean(row.name),phone:snote244Clean(row.phone,40),plate:snote244Clean(car.plate,32),model:snote244Clean(car.model,200),soldAt:snote244Date(car.soldAt),dealerName:snote244Clean(dealerLabel(car))});
   }return {complete:true,customers};
  }
  if(page==='acctTax')return snote389TaxProjection(context,soldMap());
  const math=await import('./assets/income-settlement-model.js?v=2.174');snote244BusinessAssert(context);
  const incomes=[];for(const [key,car] of soldMap()){if(!car||car.status!=='판매완료'||window.snoteWorkPriorityFilter?.matches?.(car,'acctDealerIncome')===false)continue;let amount=null;const record=car.incomeSettlement;
   if(snote135IncomeComplete(car)){try{const value=math.calculate(math.normalizeDocument(record.document)).totals.purchaseIncome;if(Number.isSafeInteger(value)&&Math.abs(value)<=9999999999999)amount=value;}catch{}}
   incomes.push({id:key,plate:snote244Clean(car.plate,32),model:snote244Clean(car.model,200),soldAt:snote244Date(car.soldAt),dealerName:snote244Clean(dealerLabel(car)),savedIncomeAmount:amount,reportedAmount:null,reportedDate:null,reportStatus:'unverified'});
  }return {complete:true,incomes};
 }
});
let snote130OfficeIdentity=null,snote130OfficeEpoch=0;
function snote130OfficeContext(){
 const member=snoteCompanyActor();
 if(!member||member.role!=='accountant'||!S.client||!currentUser||currentUser.role!==member.role||currentUser.username!==ownerAlias(S.user.id))return null;
 const identity=snote130OfficeIdentity;
 if(!identity||identity.company!==S.company.id||identity.user!==S.user.id||identity.client!==S.client||identity.actor!==currentUser){snote130OfficeIdentity={company:S.company.id,user:S.user.id,client:S.client,actor:currentUser};snote130OfficeEpoch++;}
 return {key:JSON.stringify([S.company.id,S.user.id,snote130OfficeEpoch]),companyId:S.company.id,userId:S.user.id,ready:S.ready&&!S.loading,canEdit:true,client:S.client,actor:currentUser};
}
function snote130OfficeCurrent(context){const now=snote130OfficeContext();return !!now&&!!context&&now.key===context.key&&now.client===context.client&&now.actor===context.actor;}
function snote130OfficeAssert(context){if(!snote130OfficeCurrent(context)||!snote130OfficeContext()?.ready)throw Object.assign(Error('로그인 또는 상사 연결을 확인해 주세요.'),{code:'CONTEXT_CHANGED'});}
// Mobile task counts use existing verified projections; no new reads or writes.
function snote184OfficeTaskContext(){
 if(route!=='contractOffice')return null;
 const office=snote130OfficeContext(),purchase=snotePurchaseContext();
 if(!office||!purchase||purchase.role!=='accountant'||!purchase.canRead||office.companyId!==purchase.companyId||office.userId!==purchase.userId)return null;
 return {key:JSON.stringify([office.key,purchase.key,snoteNavigationSession]),companyId:office.companyId,ready:office.ready&&purchase.ready&&window.snoteCompanyPurchaseIsReady?.()===true};
}
function snote184OfficeTaskSnapshot(){
 const context=snote184OfficeTaskContext();if(!context)return null;
 const settled=context.ready&&!S.conflict&&!S.saving&&!S.queue.size&&!cloudPendingWrites.size;
 let documents=null,finance=null;
 if(settled){
  const rows=cars.filter(car=>window.snoteCompanyPurchaseBridge?.carAllowed?.(car)===true);
  const source=snote174VehicleDocumentSnapshot;
  if(source?.complete===true&&source.requestEpoch===snoteServerMediaEpoch&&source.current()===true){
   const missing=[];for(const car of rows){if(car.status==='판매완료')continue;const groups=snote175DocumentGroups(car);if(groups!==null&&groups.length<SNOTE174_DOCUMENT_GROUPS.size)missing.push({id:String(car.id),ownerId:String(car.ownerId),model:String(car.model||''),registered:groups.length});}
   documents={count:missing.length,rows:missing.slice(0,3)};
  }
  const aggregate=window.snoteInventoryFinanceAggregate?.();
  if(aggregate?.ready===true&&aggregate.companyId===context.companyId&&window.snoteInventoryFinanceLedgerBridge?.company?.()===context.companyId){const usage=zc182Usage({allDealers:true});finance={count:usage.rows.length+usage.unmatched.length};}
 }
 return {...context,settled,documents,finance};
}
// Dashboard tasks project only existing, currently authorized data. Unknown
// verification/payment states stay unknown; no new task records are created.
function snote262WorkIdentity(){
 const scope=snoteCompanyPurchaseContext();
 if(!scope?.ready||!S.ready||S.loading||!currentUser||scope.role!==currentUser.role)return null;
 return {key:JSON.stringify([scope.key,snoteNavigationSession]),actor:currentUser,scope};
}
function snote262WorkRows(identity){return identity.scope.role==='accountant'?cars.filter(car=>window.snoteCompanyPurchaseBridge?.carAllowed?.(car)===true):cars.filter(car=>car?.ownerId===currentUser.username);}
function snote262WorkRow(car){return {id:String(car.id),ownerId:String(car.ownerId),model:String(car.model||''),plate:String(car.plate||''),status:String(car.status||''),purchaseAt:snotePurchaseDateSortKey(car.purchaseAt)};}
function snote262WorkToday(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
function snote262DocumentCarUnique(car,rows){
 const id=String(car.id);if(rows.filter(row=>String(row.id)===id).length!==1)return false;
 // Uploader IDs are not vehicle owners. A collision in another already-loaded
 // current-company dataset makes carId-only metadata ambiguous as well.
 for(const row of cars){if(row===car||String(row.id)!==id)continue;const scope=S.carScopes?.get?.(row);if(scope&&scope.companyId===S.company?.id&&scope.carId===id&&scope.epoch===snote220CatalogEpoch)return false;}
 return true;
}
function snote262DocumentGroups(car,rows){
 const snapshot=snote174VehicleDocumentSnapshot;
 if(!snapshot?.complete||snapshot.requestEpoch!==snoteServerMediaEpoch||typeof snapshot.current!=='function'||snapshot.current()!==true||!Array.isArray(snapshot.documentRows))return null;
 if(!snote262DocumentCarUnique(car,rows))return null;
 const groups=new Set(snapshot.documentRows.filter(row=>row.carId===String(car.id)).map(row=>row.group));
 return [...SNOTE174_DOCUMENT_GROUPS].filter(group=>groups.has(group));
}
window.snoteHomePrioritySources=function(context){
 const current=snoteHomeDashboardContext(),identity=snote262WorkIdentity();
 if(!context||!current||current.key!==context.key||!currentUser)return null;
 const accounting=currentUser.role==='accountant',ready=!!identity&&!context.loading&&!context.locked&&(!accounting||window.snoteCompanyPurchaseIsReady?.()===true),rows=ready?snote262WorkRows(identity):[];
 const state=ready?'ready':'loading',projected=rows.map(snote262WorkRow),settled=ready&&!S.conflict&&!S.saving&&!S.queue.size&&!cloudPendingWrites.size;
 let documents={state:state==='loading'?'loading':'unavailable',rows:[]},settlement={state:documents.state,rows:[]};
 if(accounting&&settled){
  const projectedDocuments=[];let complete=true;
  for(const car of rows){if(car.status==='판매완료')continue;const groups=snote262DocumentGroups(car,rows);if(groups===null){complete=false;break;}projectedDocuments.push({...snote262WorkRow(car),missingGroups:[...SNOTE174_DOCUMENT_GROUPS].filter(group=>!groups.includes(group))});}
  documents={state:complete?'ready':'unavailable',rows:complete?projectedDocuments:[]};
  settlement={state:'ready',rows:rows.filter(car=>car.status==='판매완료').map(car=>({...snote262WorkRow(car),needsReview:!snote135IncomeComplete(car)}))};
 }
 return {role:currentUser.role,asOf:snote262WorkToday(),vehicles:{state,rows:projected},customerInput:{state:'unavailable',rows:[]},documents,transferRegistration:{state:'unavailable'},settlement};
};
window.snoteVehicleDocumentPresence=function(car){
 const unknown={registration:'unknown',inspection1:'unknown',inspection2:'unknown'},identity=snote262WorkIdentity();if(!identity)return unknown;
 const rows=snote262WorkRows(identity);if(!rows.includes(car)||!snote262DocumentCarUnique(car,rows))return unknown;
 const groups=snote262DocumentGroups(car,rows),snapshot=snote174VehicleDocumentSnapshot;
 if(groups)return Object.fromEntries([...SNOTE174_DOCUMENT_GROUPS].map(group=>[group,groups.includes(group)?'present':'missing']));
 if(snapshot?.requestEpoch===snoteServerMediaEpoch&&typeof snapshot.current==='function'&&snapshot.current()&&Array.isArray(snapshot.documentRows))for(const item of snapshot.documentRows)if(item.carId===String(car.id)&&SNOTE174_DOCUMENT_GROUPS.has(item.group))unknown[item.group]='present';
 return unknown;
};
let snote262TaskFilter=null;
function snote262CurrentTaskFilter(){const identity=snote262WorkIdentity();if(!snote262TaskFilter||!identity||identity.key!==snote262TaskFilter.key||identity.actor!==snote262TaskFilter.actor){snote262TaskFilter=null;return null;}return snote262TaskFilter;}
function snote262RenderTaskFilter(){
 const value=snote262CurrentTaskFilter();
 for(const[id,page]of [['list-screen',route],['alt-screen',route]]){
  const host=byId(id);if(!host)continue;let bar=host.querySelector(':scope > .snote-workflow-filter');
  if(!bar){bar=document.createElement('div');bar.className='snote-workflow-filter';bar.hidden=true;const label=document.createElement('span'),clear=document.createElement('button');label.dataset.workflowFilterLabel='';clear.type='button';clear.textContent='필터 해제';clear.onclick=()=>window.snoteWorkPriorityFilter.clear();bar.append(label,clear);host.prepend(bar);}
  const active=!!value&&!value.pending&&value.page===page&&(['buy','sell','companyBuy'].includes(page)?id==='list-screen':id==='alt-screen');bar.hidden=!active;
  if(active)bar.querySelector('[data-workflow-filter-label]').textContent=value.label;
 }
}
function snote262RefreshTaskView(){snote262RenderTaskFilter();if(['buy','sell','companyBuy'].includes(route))renderCars();else if(['contractArchive','acctDealerIncome'].includes(route))buildAlt();}
window.snoteWorkPriorityFilter=Object.freeze({
 matches(car,page=route){const value=snote262CurrentTaskFilter();if(!value||value.pending||value.page!==page)return true;if(!value.keys.has(JSON.stringify([String(car.ownerId),String(car.id)])))return false;if(value.kind==='contract-progress')return car.status==='계약중';if(value.kind==='long-inventory'){const bought=window.SnoteHomePriorities?.date(snotePurchaseDateSortKey(car.purchaseAt)),now=window.SnoteHomePriorities?.date(snote262WorkToday());return bought!=null&&now!=null&&car.status!=='판매완료'&&Math.floor((now-bought)/86400000)>=90;}return true;},
 navigationCommitted(page){const value=snote262CurrentTaskFilter();if(value?.pending&&value.page===page)value.pending=false;else snote262TaskFilter=null;snote262RenderTaskFilter();},
 renderChip:snote262RenderTaskFilter,
 clear(){snote262TaskFilter=null;snote262RefreshTaskView();},
 fingerprint(){const value=snote262CurrentTaskFilter();return value&&!value.pending?JSON.stringify([value.key,value.kind,value.page,[...value.keys]]):'';}
});
window.snoteOpenHomePriorityTask=async function(kind,key,target=null){
 const context=snoteHomeDashboardContext(),identity=snote262WorkIdentity();
 if(!context||context.loading||context.locked||context.key!==key||!identity||typeof window.SnoteHomePriorities?.project!=='function')return false;
 const task=window.SnoteHomePriorities.project(window.snoteHomePrioritySources(context)).find(item=>item.kind===kind);if(!task)return false;
 if(target&&!task.items.some(item=>item.id===target.id&&item.ownerId===target.ownerId))return false;
 const page=identity.scope.role==='accountant'?(kind==='settlement-review'?'acctDealerIncome':'contractArchive'):'buy';
 const filter=task.state==='ready'?{key:identity.key,actor:identity.actor,page,kind,label:task.label,pending:true,keys:new Set(task.items.map(item=>JSON.stringify([item.ownerId,item.id])))}:null;
 snote262TaskFilter=filter;
 const moved=await Promise.resolve(navigate(page));
 const after=snote262WorkIdentity();if(moved!==true||!after||after.key!==identity.key||after.actor!==identity.actor||route!==page){if(snote262TaskFilter===filter)snote262TaskFilter=null;snote262RenderTaskFilter();return false;}
 if(filter){filter.pending=false;snote262RefreshTaskView();}
 if(target){const matches=snote262WorkRows(after).filter(car=>String(car.id)===target.id&&String(car.ownerId)===target.ownerId),car=matches[0];if(matches.length===1&&cars.find(row=>String(row.id)===target.id)===car)openVehicle(car.id);}
 return true;
};
window.addEventListener('snote:auth-reset',()=>{snote262TaskFilter=null;snote262RenderTaskFilter();});
window.addEventListener('snote:route-changed',snote262RenderTaskFilter);
// Public reference information is prepared only after the user opens it.
// Loading failures remain local to this auxiliary area, with a scoped retry.
async function snote262OpenNews(event){
 const detail=event?.detail;if(detail?.kind!=='news'||typeof detail.key!=='string')return;
 const actor=currentUser,key=detail.key;
 const current=()=>{const home=snoteHomeDashboardContext();return currentUser===actor&&actor?.role!=='accountant'&&home?.key===key&&byId('snote-home-auxiliary')?.open===true&&byId('snote-dashboard-news')?.isConnected===true;};
 if(!current()||!window.SnoteRouteFeatures)return;
 const paint=state=>{
  if(!current()||state.status==='ready')return;
  const host=byId('snote-dashboard-news'),message=document.createElement('p');message.setAttribute('role','status');message.textContent=state.status==='error'?'참고 정보를 불러오지 못했습니다.':'참고 정보를 불러오는 중입니다.';host.replaceChildren(message);host.dataset.newsState=state.status;
  if(state.status==='error'){const retry=document.createElement('button');retry.type='button';retry.className='snote-news-retry';retry.textContent='다시 불러오기';retry.onclick=()=>{if(current())void snote262OpenNews(event);};host.append(retry);}
 };
 try{const prepared=await window.SnoteRouteFeatures.prepare('dashboard',{role:actor.role,isCurrent:current,auxiliary:true,onState:paint});if(prepared&&current())window.SnoteDashboardNews?.mount?.(byId('snote-dashboard-news'));}catch{/* The scoped status above owns retry; the workspace remains usable. */}
}
window.addEventListener('snote:home-auxiliary-open',snote262OpenNews);
window.snoteMobileOfficeTasksBridge=Object.freeze({
 snapshot:snote184OfficeTaskSnapshot,
 current(key){return snote184OfficeTaskContext()?.key===key;},
 open(kind,key){
  const value=snote184OfficeTaskSnapshot();if(!value?.settled||value.key!==key)return false;
  if(kind==='finance'&&value.finance?.count>0)return navigate('inventoryFinance')===true;
  if(kind==='documents'&&value.documents?.count>0){
   const target=value.documents.rows[0],car=cars.find(car=>String(car.id)===target.id&&String(car.ownerId)===target.ownerId&&window.snoteCompanyPurchaseBridge?.carAllowed?.(car)===true);
   if(!car)return false;
   // The existing drawer accepts only an ID. Do not let an ambiguous legacy ID
   // open another dealer's row; the scoped purchase list remains a safe target.
   if(cars.find(row=>String(row.id)===target.id)!==car)return navigate('buy')===true;
   openVehicle(car.id);return true;
  }return false;
 }
});
function snote130OfficeRecord(record){
 const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
 if(!record||!['purchase','sale'].includes(record.documentKind)||!uuid(record.id)||!Number.isSafeInteger(record.revision)||record.revision<1||!record.payload||typeof record.payload!=='object'||Array.isArray(record.payload)||JSON.stringify(record.payload).length>24576||record.carOwnerId!==null&&!uuid(record.carOwnerId)||record.carId!==null&&(typeof record.carId!=='string'||record.carId.length>200)||typeof record.updatedAt!=='string'||!Number.isFinite(Date.parse(record.updatedAt)))throw Object.assign(Error('계약서 서버 응답을 확인하지 못했습니다.'),{code:'INVALID_RESPONSE'});
 return structuredClone({id:record.id,carOwnerId:record.carOwnerId,carId:record.carId,revision:record.revision,payload:record.payload,updatedAt:record.updatedAt,documentKind:record.documentKind});
}
async function snote130OfficeRpc(context,name,args){
 snote130OfficeAssert(context);const result=await context.client.rpc(name,args);snote130OfficeAssert(context);
 if(result.error){const raw=result.error.code,code=raw==='40001'?'CONFLICT':raw==='42501'?'FORBIDDEN':['PGRST202','42883','42P01'].includes(raw)?'SETUP_REQUIRED':raw==='22023'?'INVALID_DATA':'NETWORK';const messages={CONFLICT:'다른 직원이 계약서를 수정했습니다. 입력은 유지되며, 최신 자료를 확인한 뒤 다시 저장해 주세요.',FORBIDDEN:'서류 업무 권한을 확인해 주세요.',SETUP_REQUIRED:'계약서 저장 연결을 준비하고 있습니다. 잠시 후 다시 시도해 주세요.',INVALID_DATA:'계약서 입력 내용과 연결 차량을 확인해 주세요.',NETWORK:'계약서의 서버 저장 결과를 확인하지 못했습니다. 입력은 유지됩니다.'};throw Object.assign(Error(messages[code]),{code});}
 return result.data;
}
function snote133OfficeKind(kind){if(!['purchase','sale'].includes(kind))throw Object.assign(Error('문서 종류를 확인해 주세요.'),{code:'INVALID_DATA'});return kind;}
// One scoped metadata request serves the three document slots; bytes stay lazy.
let snote238RegistrationStore=null,snote238RegistrationEpoch='';
const snote244DocumentStores=new Map();let snote244DocumentMetadata=null;
function snote238RegistrationCurrent(context){return route==='contractArchive'&&snote130OfficeCurrent(context)&&snote130OfficeContext()?.ready===true&&window.snoteCompanyPurchaseIsReady?.()===true;}
function snote238RegistrationReset(){for(const store of snote244DocumentStores.values())store.reset();snote244DocumentStores.clear();snote238RegistrationStore=null;snote238RegistrationEpoch='';snote244DocumentMetadata=null;}
function snote238RegistrationResolve(context,target){
 if(!snote238RegistrationCurrent(context)||!target||typeof target.id!=='string'||!target.id||target.id.length>200||typeof target.ownerId!=='string')return null;
 const rows=cars.filter(car=>snoteCompanyCarAllowed(car)&&String(car.id)===target.id),matches=rows.filter(car=>S.carScopes.get(car).ownerId===target.ownerId);
 return matches.length===1?{id:target.id,ownerId:target.ownerId,ambiguous:rows.length!==1}:null;
}
async function snote244ReadDocumentMetadata(context){
 snote130OfficeAssert(context);const key=JSON.stringify([context.key,snote238RegistrationEpoch]);
 if(snote244DocumentMetadata?.key===key&&snote244DocumentMetadata.client===context.client)return snote244DocumentMetadata.task;
 const entry={key,client:context.client,task:null};snote244DocumentMetadata=entry;
 entry.task=(async()=>{
  const result=await context.client.from('zc_media').select('id,company_id,owner_id,car_id,group_name,file_path,original_name,mime_type,file_size,created_at',{count:'exact'}).eq('company_id',context.companyId).in('group_name',['registration','inspection1','inspection2']).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(3000);
  snote130OfficeAssert(context);if(snote244DocumentMetadata!==entry||!snote238RegistrationCurrent(context))throw Error('DOCUMENT_METADATA_STALE');
  if(result.error)throw result.error;if(!Array.isArray(result.data)||result.data.some(row=>row.company_id!==context.companyId||!['registration','inspection1','inspection2'].includes(row.group_name)))throw Error('DOCUMENT_METADATA_INVALID');
  return {rows:result.data,complete:Number.isSafeInteger(result.count)&&result.count===result.data.length};
 })().catch(error=>{if(snote244DocumentMetadata===entry)snote244DocumentMetadata=null;throw error;});return entry.task;
}
function snote238Registrations(groupName='registration'){
 if(!['registration','inspection1','inspection2'].includes(groupName))return null;
 const epoch=snoteServerMediaEpoch+':'+snote220CatalogEpoch;
 if(snote238RegistrationEpoch&&snote238RegistrationEpoch!==epoch)snote238RegistrationReset();
 if(!snote244DocumentStores.has(groupName)&&window.SnoteContractRegistrationStore){
  snote238RegistrationEpoch=epoch;
  const store=window.SnoteContractRegistrationStore.create({groupName,
   context:()=>snote130OfficeContext(),
   current:context=>snote238RegistrationEpoch===epoch&&snoteServerMediaEpoch+':'+snote220CatalogEpoch===epoch&&snote238RegistrationCurrent(context),resolveVehicle:snote238RegistrationResolve,
   async readMetadata(context){const result=await snote244ReadDocumentMetadata(context);return {rows:result.rows.filter(row=>row.group_name===groupName),complete:result.complete};},
   async download(context,record){snote130OfficeAssert(context);const result=await context.client.storage.from(BUCKET).download(record.file_path);snote130OfficeAssert(context);if(result.error)throw result.error;return result.data;},
   openViewer(options){if(!window.SnoteVehicleImageViewer)throw Error('IMAGE_VIEWER_UNAVAILABLE');return window.SnoteVehicleImageViewer.open(options);}
  });snote244DocumentStores.set(groupName,store);if(groupName==='registration')snote238RegistrationStore=store;
 }return snote244DocumentStores.get(groupName)||null;
}
window.addEventListener('snote:auth-reset',snote238RegistrationReset);window.addEventListener('pagehide',snote238RegistrationReset);
window.addEventListener('snote:route-changed',()=>{if(route!=='contractArchive')snote238RegistrationReset();});
window.snoteContractOfficeBridge=Object.freeze({
 context:snote130OfficeContext,current:snote130OfficeCurrent,
 async list(context,documentKind){const kind=snote133OfficeKind(documentKind),rows=await snote130OfficeRpc(context,'snote_transfer_document_list',{p_expected_company_id:context.companyId,p_document_kind:kind});if(!Array.isArray(rows))throw Error('서류 목록 응답을 확인하지 못했습니다.');return rows.map(row=>{const record=snote130OfficeRecord(row);if(record.documentKind!==kind)throw Object.assign(Error('서류 종류가 일치하지 않습니다.'),{code:'INVALID_RESPONSE'});return record;});},
 async read(context,id,documentKind){snote130OfficeAssert(context);const kind=snote133OfficeKind(documentKind);if(typeof id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id))throw Error('서류를 다시 선택해 주세요.');const record=snote130OfficeRecord(await snote130OfficeRpc(context,'snote_transfer_document_read',{p_id:id,p_expected_company_id:context.companyId,p_document_kind:kind}));if(record.id!==id||record.documentKind!==kind)throw Object.assign(Error('선택한 서류의 서버 응답이 일치하지 않습니다.'),{code:'INVALID_RESPONSE'});return record;},
 async save(context,value){snote130OfficeAssert(context);const kind=snote133OfficeKind(value.documentKind),record=snote130OfficeRecord(await snote130OfficeRpc(context,'snote_transfer_document_save',{p_expected_company_id:context.companyId,p_id:value.id,p_car_owner_id:value.carOwnerId??null,p_car_id:value.carId??null,p_expected_revision:value.expectedRevision,p_payload:value.payload,p_document_kind:kind}));if(record.documentKind!==kind)throw Object.assign(Error('저장된 서류 종류가 일치하지 않습니다.'),{code:'INVALID_RESPONSE'});return record;},
 async vehicles(context,{force=false}={}){snote130OfficeAssert(context);if(force)window.snoteRefreshCompanyPurchase?.();await window.snoteWaitCompanyPurchase();snote130OfficeAssert(context);return cars.filter(snoteCompanyCarAllowed).filter(car=>window.snoteWorkPriorityFilter?.matches?.(car,route)!==false).map(car=>({id:String(car.id),ownerId:S.carScopes.get(car).ownerId,model:String(car.model||''),plate:String(car.plate||''),year:car.year||'',vin:String(car.vin||''),km:Number(String(car.km??'').replaceAll(',',''))||0,status:car.status,ownerName:dealerLabel(car),purchaseAt:String(car.purchaseAt||''),buy:Number(car.buy)||0,sell:Number(car.sell)||0,soldPrice:car.soldPrice==null?null:Number(car.soldPrice)}));},
 documentSummary(context,target){
  const groups=[['registration','자동차등록증'],['inspection1','성능·상태점검기록부 1'],['inspection2','성능·상태점검기록부 2']].map(([key,name])=>{const value=snote238Registrations(key)?.registration(context,target)||{status:'unknown'};return {key,name,status:value.status,registered:['registered','ready'].includes(value.status)};});
  const ready=groups.every(group=>['missing','registered','ready'].includes(group.status));
  return {status:ready?'ready':groups.some(group=>group.status==='ambiguous')?'ambiguous':groups.some(group=>group.status==='unavailable')?'unavailable':'unknown',registered:ready?groups.filter(group=>group.registered).length:null,total:3,groups};
 },
 async prepareDocuments(context,{force=false}={}){
  snote130OfficeAssert(context);if(force)snote244DocumentMetadata=null;
  const targets=cars.filter(snoteCompanyCarAllowed).map(car=>({ownerId:S.carScopes.get(car).ownerId,id:String(car.id)}));
  return (await Promise.all(['registration','inspection1','inspection2'].map(group=>snote238Registrations(group)?.prepareRegistrations(context,targets,{force})))).every(Boolean);
 },
 openDocument(context,target,group,origin,isCurrent){const store=snote238Registrations(group);return store?store.openRegistration(context,target,origin,isCurrent):Promise.resolve(false);},
 registration(context,target){return snote238Registrations()?.registration(context,target)||{status:'unknown'};},
 prepareRegistrations(context,targets,options){if(options?.force)snote244DocumentMetadata=null;const store=snote238Registrations();if(!store)throw Error('REGISTRATION_VIEW_UNAVAILABLE');return store.prepareRegistrations(context,targets,options);},
 openRegistration(context,target,origin,isCurrent){const store=snote238Registrations();return store?store.openRegistration(context,target,origin,isCurrent):Promise.resolve(false);},
 async stamp(context){
  snote130OfficeAssert(context);let url;
  try{url=await snote128LoadCompanyAsset('companyStamp');}catch(_){snote130OfficeAssert(context);throw Object.assign(Error('등록된 법인도장을 불러오지 못했습니다. 다시 확인해 주세요.'),{code:'COMPANY_STAMP_UNAVAILABLE'});}
  snote130OfficeAssert(context);const state=snote128AssetStore().snapshot('companyStamp');
  if(state.companyId!==context.companyId||state.userId!==context.userId)throw Object.assign(Error('법인도장의 상사 연결을 다시 확인해 주세요.'),{code:'CONTEXT_CHANGED'});
  if(state.status==='missing'&&!url&&state.url===null)return {status:'missing',url:null};
  if(state.status==='ready'&&typeof url==='string'&&url.startsWith('blob:')&&state.url===url)return {status:'ready',url};
  throw Object.assign(Error('등록된 법인도장 상태를 확인하지 못했습니다.'),{code:'COMPANY_STAMP_UNAVAILABLE'});
 },
 stampCurrent(context,stamp){
  if(!snote130OfficeCurrent(context)||!snote130OfficeContext()?.ready)return false;
  const state=snote128AssetStore().snapshot('companyStamp');if(state.companyId!==context.companyId||state.userId!==context.userId)return false;
  return stamp?.status==='missing'?state.status==='missing'&&state.url===null:stamp?.status==='ready'&&state.status==='ready'&&typeof stamp.url==='string'&&stamp.url.startsWith('blob:')&&state.url===stamp.url;
 },
 async officeStamp(context){
  snote130OfficeAssert(context);let url;
  try{url=await snote128LoadCompanyAsset('companyOfficeStamp');}catch(_){snote130OfficeAssert(context);throw Object.assign(Error('등록된 법인직인을 불러오지 못했습니다. 다시 확인해 주세요.'),{code:'COMPANY_OFFICE_STAMP_UNAVAILABLE'});}
  snote130OfficeAssert(context);const state=snote128AssetStore().snapshot('companyOfficeStamp');
  if(state.companyId!==context.companyId||state.userId!==context.userId)throw Object.assign(Error('법인직인의 상사 연결을 다시 확인해 주세요.'),{code:'CONTEXT_CHANGED'});
  if(state.status==='missing'&&!url&&state.url===null)return {status:'missing',url:null};
  if(state.status==='ready'&&typeof url==='string'&&url.startsWith('blob:')&&state.url===url)return {status:'ready',url};
  throw Object.assign(Error('등록된 법인직인 상태를 확인하지 못했습니다.'),{code:'COMPANY_OFFICE_STAMP_UNAVAILABLE'});
 },
 officeStampCurrent(context,stamp){
  if(!snote130OfficeCurrent(context)||!snote130OfficeContext()?.ready)return false;
  const state=snote128AssetStore().snapshot('companyOfficeStamp');if(state.companyId!==context.companyId||state.userId!==context.userId)return false;
  return stamp?.status==='missing'?state.status==='missing'&&state.url===null:stamp?.status==='ready'&&state.status==='ready'&&typeof stamp.url==='string'&&stamp.url.startsWith('blob:')&&state.url===stamp.url;
 },
 company(context){snote130OfficeAssert(context);return {name:S.company.name||'',business_number:S.company.business_number||'',corporate_number:S.company.corporate_number||'',representative_name:S.company.representative_name||'',business_phone:S.company.business_phone||'',address:[S.company.business_address,S.company.business_address_detail].filter(Boolean).join(' '),agentName:currentUser.name||''};}
});
const getOwnUuid=owner=>snoteCompanyOwnerRows().find(m=>ownerAlias(m.user_id)===owner)?.user_id||null;
const isShared=dataset=>!['cars','covers'].includes(dataset);
const storageKey=(dataset,owner)=>dataset==='cars'?'s-note-office-v12-cars-'+owner:dataset==='covers'?'s-note-office-v12-covers-'+owner:LEGACY[dataset];
const defaultBody=dataset=>dataset==='covers'?'{}':dataset==='categories'?'null':'[]';
const kOf=(dataset,owner)=>dataset+':'+owner;
const msg=(v,tone='')=>{const text=String(v||'');info.textContent=text;info.hidden=false;if(text&&(tone||/실패|오류|만료|확인해|입력해|입력하세요|올바른|다시 로그인|완료하지|HTTPS로|더블클릭|잠갔|로그아웃|저장됨/.test(text)))snote253Feedback(info,text,tone||(/로그아웃|저장됨/.test(text)?'success':'error'));};
const showStatus=(t,cls='')=>{const changed=status.className!==cls||status.textContent!==t;status.hidden=false;status.className=cls;status.textContent=t;if(cls==='bad'&&S.ready){const banner=byId('zc-cloud-banner');if(banner){banner.hidden=!!window.snoteNotify;banner.textContent='서버 동기화 확인 필요: '+t+' · 연결 복구 후 다시 확인하세요.';}if(changed)window.snoteNotify?.(t,{tone:'error',key:'cloud-sync-error'});}};
const errMsg=e=>String(e?.message||e||'서버 오류');
function fail(e,context){console.error('S-NOTE '+context,e);showStatus('● '+context+' 실패 · 확인 필요','bad');msg(context+': '+errMsg(e),'error');}
function validConfig(x){try{let u=new URL(x.url);return u.protocol==='https:'&&u.hostname.endsWith('.supabase.co')&&/^(sb_publishable_|eyJ)/.test(x.key)?{url:u.origin,key:x.key.trim()}:null;}catch{return null;}}
function parsePayload(s){try{return JSON.parse(s)}catch{return null}}
function scrub(o){ // defense-in-depth: no plain resident identifiers or encrypted legacy RRN in ordinary cloud records
 if(typeof o==='string'&&/^\d{6}[- ]?\d{7}$/.test(o.trim()))return '';
 if(o==null||typeof o!=='object')return o;
 if(Array.isArray(o))return o.map(scrub);
 const v={};for(const [k,value] of Object.entries(o)){
  if(/rrn|jumin|resident(number|id)?|social.?security|ct-buyer-id|zc76-rrn|zc72-rrn|buyer.?id/i.test(k))continue;
  v[k]=scrub(value);
 }return v;
}
function cleanCustomer(rec){
 const safe=scrub(rec);
 // A valid account number can also be 13 digits; keep it only in its explicit field.
 if(safe&&typeof safe==='object'&&!Array.isArray(safe)&&typeof rec?.refundAccount==='string'){
  const account=rec.refundAccount.normalize('NFKC').replace(/\s/g,'');
  if(/^[0-9-]{6,32}$/.test(account)&&account.replace(/-/g,'').length>=6)safe.refundAccount=account;
 }
 return safe;
}
function cloudKey(dataset,owner){return kOf(dataset,isShared(dataset)?NIL:owner)}
function toEntry(k){
 for(const [ds,key] of Object.entries(LEGACY))if(key===k)return {ds,owner:NIL};
 for(const ds of ['cars','covers']){const prefix=ds==='cars'?'s-note-office-v12-cars-':'s-note-office-v12-covers-';if(k.startsWith(prefix)){
  let owner=getOwnUuid(k.slice(prefix.length));if(owner)return {ds,owner};
 }}return null;
}
const originalSet=Storage.prototype.setItem;
Storage.prototype.setItem=function(k,v){originalSet.call(this,k,v);if(this===localStorage&&S.ready&&!S.loading){const entry=toEntry(k);if(entry){if(entry.ds==='finance'){if(!snote184FinanceLedgerCurrent())return;snote184CaptureFinanceLedger(parsePayload(v));}if(entry.ds==='prestock'){if(!snote184PrestockLedgerCurrent())return;snote184CapturePrestockLedger(parsePayload(v));}if(entry.ds==='finance_limits'&&snote184FinanceSettingsCurrent())snote184CaptureFinanceSettings(parsePayload(v));if(entry.ds==='cars'||entry.ds==='covers')cloudTabRemember(cloudKey(entry.ds,entry.owner),k,v);enqueue(entry.ds,entry.owner)}}};
function snote184DatasetRaw(dataset,owner){
 if(dataset==='finance'||dataset==='finance_limits'||dataset==='prestock'){
  const rows=dataset==='finance'?window.snoteInventoryFinanceLedgerBridge.rows():dataset==='prestock'?window.snotePrestockLedgerBridge.rows():window.snotePrestockSettingsBridge.rows();
  if(!Array.isArray(rows))throw Error('CONTEXT_CHANGED');
  return JSON.stringify(rows);
 }
 return localStorage.getItem(isShared(dataset)?LEGACY[dataset]:storageKey(dataset,ownerAlias(owner)));
}
function enqueue(ds,owner){if(S.conflict)return;S.queue.add(cloudKey(ds,owner));showStatus('● 서버 저장 대기 중','busy');clearTimeout(S.timer);S.timer=setTimeout(flush,600)}
let cloudFlushTask=null,cloudWriteEpoch=0;
// Keep the exact in-flight payload until its revision is acknowledged. A lost
// response must be checked against the server before another CAS write is sent.
const cloudPendingWrites=new Map();
function cloudSamePayload(left,right){
 if(left===right)return true;
 if(left===null||right===null||typeof left!=='object'||typeof right!=='object'||Array.isArray(left)!==Array.isArray(right))return false;
 if(Array.isArray(left))return left.length===right.length&&left.every((value,index)=>cloudSamePayload(value,right[index]));
 const keys=Object.keys(left);return keys.length===Object.keys(right).length&&keys.every(key=>Object.hasOwn(right,key)&&cloudSamePayload(left[key],right[key]));
}
// v2.361: tabs of one browser share the vehicle/cover cache. Remember the exact text this
// tab queued; if another tab replaced it before this flush, sending the shared text would
// drop this tab's edit while both tabs report success, so the flush stops as a conflict.
// Restore and sign-out bump cloudWriteEpoch, which retires every remembered entry.
const cloudTabWrites=new Map();
function cloudTabRemember(key,storage,raw){cloudTabWrites.set(key,{storage,raw:String(raw),epoch:cloudWriteEpoch});}
// The text actually chosen for sending is compared itself; a second cache read could already differ from it.
function cloudTabCheck(key,raw,storage){const own=cloudTabWrites.get(key);if(!own)return;if(own.epoch!==cloudWriteEpoch){cloudTabWrites.delete(key);return;}if((own.storage===storage?raw:localStorage.getItem(own.storage))!==own.raw)throw Error('CONFLICT: TAB_CACHE 같은 브라우저의 다른 탭에서 차량 자료가 변경되었습니다.');}
function cloudTabSettled(key,raw){const own=cloudTabWrites.get(key);if(own&&(own.epoch!==cloudWriteEpoch||own.raw===raw))cloudTabWrites.delete(key);}
async function flush(){
 if(cloudFlushTask)return cloudFlushTask;
 if(!S.ready)return {ok:false,error:'온라인 로그인 상태를 확인해 주세요.'};
 if(S.conflict)return {ok:false,error:'다른 기기와의 수정 충돌을 먼저 해결해 주세요.'};
 if(!S.queue.size)return {ok:true};
 const scope={client:S.client,user:S.user,company:S.company?.id,epoch:cloudWriteEpoch};
 const current=()=>S.ready&&S.client===scope.client&&S.user===scope.user&&S.company?.id===scope.company&&cloudWriteEpoch===scope.epoch;
 const checkCurrent=()=>{if(!current())throw Error('CONTEXT_CHANGED');};
 const task=(async()=>{S.saving=true;clearTimeout(S.timer);
 try{while(S.queue.size){
  checkCurrent();
  const [key]=S.queue;S.queue.delete(key);
  try{
   const i=key.indexOf(':'),dataset=key.slice(0,i),owner=key.slice(i+1);
   let pending=cloudPendingWrites.get(key),recovered=null;
   const reconcile=async attempt=>{
    if(attempt.client!==scope.client||attempt.user!==scope.user||attempt.company!==scope.company||attempt.epoch!==scope.epoch)throw Error('CONTEXT_CHANGED');
    const {data:row,error}=await scope.client.from('zc_datasets').select('company_id,dataset,owner_id,payload,revision').eq('company_id',scope.company).eq('dataset',dataset).eq('owner_id',owner).maybeSingle();
    checkCurrent();if(error)throw error;
    if(row&&(row.company_id!==scope.company||row.dataset!==dataset||row.owner_id!==owner||!Number.isSafeInteger(row.revision)||row.revision<0))throw Error('서버 저장 확인 응답이 올바르지 않습니다.');
    if(row?.revision===attempt.expected+1&&attempt.payloads.some(payload=>cloudSamePayload(row.payload,payload))){
     S.revisions.set(key,row.revision);cloudPendingWrites.delete(key);return row;
    }
    if((row?.revision??0)!==attempt.expected)throw Error('CONFLICT: 서버 자료가 변경되었습니다.');
    // An unchanged read does not prove that a timed-out request has stopped.
    return null;
   };
   if(pending){recovered=await reconcile(pending);if(recovered)pending=null;}
   // Read after reconciliation so edits made while the read was pending survive.
   const raw=snote184DatasetRaw(dataset,owner);
   if(dataset==='cars'||dataset==='covers')cloudTabCheck(key,raw,storageKey(dataset,ownerAlias(owner)));
   S.queue.delete(key); // This snapshot includes any edit queued during reconciliation.
   const parsed=parsePayload(raw??defaultBody(dataset));
   if(dataset==='monthly'&&!Array.isArray(parsed))throw Error('월정산 자료 형식이 올바르지 않아 저장하지 않았습니다. 기존 자료를 확인해 주세요.');
   const payload=dataset==='monthly'?parsed:scrub(parsed);
   if(recovered&&cloudSamePayload(payload,recovered.payload)){cloudTabSettled(key,raw);continue;}
   const expected=S.revisions.get(key)||0;
   if(!pending)pending={...scope,expected,payloads:[]};
   if(!pending.payloads.some(previous=>cloudSamePayload(previous,payload)))pending.payloads.push(payload);
   cloudPendingWrites.set(key,pending);
   const {data,error}=await scope.client.rpc('zc_write_dataset',{p_company:scope.company,p_dataset:dataset,p_owner:owner,p_expected:expected,p_payload:payload});
   checkCurrent();
   if(error){
    if(!/CONFLICT/i.test(errMsg(error)))throw error;
    // The previous request may commit between our read and this CAS attempt.
    // Recover only one of this session's exact sent snapshots, never a merge.
    const confirmed=await reconcile(pending);
    if(!confirmed)throw Error('서버 저장 결과를 아직 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    const latestRaw=snote184DatasetRaw(dataset,owner);
    if(dataset==='cars'||dataset==='covers')cloudTabCheck(key,latestRaw,storageKey(dataset,ownerAlias(owner)));
    const latestParsed=parsePayload(latestRaw??defaultBody(dataset));
    const latest=dataset==='monthly'?latestParsed:scrub(latestParsed);
    S.queue.delete(key);if(!cloudSamePayload(latest,confirmed.payload))S.queue.add(key);else cloudTabSettled(key,latestRaw);
    continue;
   }
   if(!Number.isSafeInteger(data)||data!==expected+1)throw Error('서버 저장 확인 응답이 올바르지 않습니다.');
   S.revisions.set(key,data);cloudPendingWrites.delete(key);cloudTabSettled(key,raw);
  }catch(error){if(current())S.queue.add(key);throw error;}
 }
 if(typeof snoteIdleAcknowledgeRecovery==='function')void snoteIdleAcknowledgeRecovery(scope).catch(()=>console.warn('S-NOTE idle recovery marker cleanup deferred'));
 checkCurrent();showStatus('● 모든 변경사항 서버 저장 완료');
 return {ok:true};
 }catch(e){if(current()){S.conflict=/CONFLICT/i.test(errMsg(e));fail(e,S.conflict?'동시수정 충돌':'DB 저장');if(S.conflict&&/TAB_CACHE/.test(errMsg(e)))window.snoteAlert('같은 브라우저의 다른 탭에서 같은 차량 자료를 먼저 바꿨습니다. 이 탭의 차량 변경은 서버에 보내지 않고 중단했습니다. 한 탭만 남기고 상태 버튼으로 서버 자료를 다시 불러온 뒤 다시 입력해 주세요.');else if(S.conflict)window.snoteAlert('다른 기기에서 먼저 변경한 장부가 있습니다. 저장을 중단했습니다. 화면 우측 하단의 상태 버튼을 눌러 서버 데이터를 다시 불러온 뒤 수정하세요.');}return {ok:false,error:errMsg(e)};}
 })();
 cloudFlushTask=task;
 try{return await task}finally{if(cloudFlushTask===task){S.saving=false;cloudFlushTask=null}}
}
async function ensureConnection(conf){
 const lib=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0/+esm');
 if(typeof lib?.createClient!=='function')throw Error('Supabase 인증 라이브러리를 불러오지 못했습니다.');
 const authStorage=window.SnoteIdleAuthStorage.create({project:new URL(conf.url).origin,base:snote95AuthStore,local:localStorage,session:sessionStorage});
 const client=lib.createClient(conf.url,conf.key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storage:authStorage}});
 const {error}=await client.auth.getSession();if(error)throw error;
 // Keep client unset on a failed connection; do not leave a half-initialized client.
 S.client=client;S.rpcConfig={client,url:conf.url,key:conf.key};snoteIdleAuthAdapters.set(client,authStorage);
 client.auth.onAuthStateChange?.((event,session)=>{
  if(event!=='INITIAL_SESSION'&&S.client===client){snote352OAuthReturnState?.api.observe(session);const note=snote352GoogleReturnNotice,id=window.SnoteRememberLogin?.identity(session);if(event==='SIGNED_OUT'||note&&(!id||id.userId!==note.actorId||id.sessionId!==note.sessionId))snote352GoogleReturnNotice=null;}
  if(event!=='INITIAL_SESSION'&&S.client===client&&S.ready){
   const previous=snoteIdleVerifiedSessions.get(client),sid=snoteIdleSessionId(session);
   if(event==='SIGNED_OUT'||session?.user?.id!==S.user?.id||(previous?.sessionId&&sid&&previous.sessionId!==sid)){
    snote205SchedulerAuthInvalid=true;window.snoteResetDealerScheduler?.();
    snote316SocialAuthInvalid=event==='SIGNED_OUT'||session?.user?.id!==S.user?.id;snote316SocialReset({clearDenied:true,reason:'auth'});
   }
  }
  if(event!=='INITIAL_SESSION'&&S.client===client&&!(snoteRegistrationInstalling&&session?.access_token===snoteRegistrationInstalling.token&&session?.user?.id===snoteRegistrationInstalling.userId&&['SIGNED_IN','TOKEN_REFRESHED'].includes(event))){snoteRegistrationAuthEpoch++;window.SnoteRegistration?.authChanged?.();}
  const context=snoteIdleContext();if(!context?.ready||context.client!==client)return;
  const sid=snoteIdleSessionId(session),previous=context.sessionId;
  if(event!=='SIGNED_OUT'&&sid&&session?.user?.id===context.userId){
   snoteIdleVerifiedSessions.set(client,{userId:context.userId,sessionId:sid,token:session.access_token});
   if(previous&&sid!==previous){const account=currentUser;setTimeout(()=>{if(snoteIdleCurrent(context)&&S.ready&&snoteIdleVerifiedSessions.get(client)?.sessionId===sid){window.SnoteIdleSession?.reset();void window.SnoteIdleSession?.load(account);}},0);}
   return;
  }
  if(event==='SIGNED_OUT'||(previous&&sid&&sid!==previous))setTimeout(()=>{if(snoteIdleCurrent(context)&&S.ready)void snoteIdleExpire(context,{sessionId:previous,reason:'session-changed',preserveNewSession:true});},0);
 });
}
// A saved URL/key only restores the form on page reload, not the JS Auth client.
// Recreate the client on demand for BOTH registration and sign-in. Reuse concurrent requests.
let authInitPromise=null,snoteRegistrationOperation=null,snoteRegistrationAuthEpoch=0,snoteRegistrationInstalling=null;
async function requireAuthClient(){
 if(window.SnoteRecoveryRedirecting)throw Error('RECOVERY_NAVIGATION');
 if(S.client)return S.client;
 if(!authInitPromise){
  const conf=publicDefault||validConfig(parsePayload(localStorage.getItem(keyConfig))||{});
  if(!conf)throw Error('Supabase 연결 정보가 없습니다. 연결 설정 변경에서 URL과 공개 키를 저장하세요.');
  authInitPromise=ensureConnection(conf).then(()=>S.client).finally(()=>{authInitPromise=null});
 }
 return authInitPromise;
}
// Signup requests retain one auth/navigation generation; a late response cannot replace a newer actor.
function snoteRegistrationCurrent(operation){return snoteRegistrationOperation===operation&&operation&&S.busy&&!S.ready&&gate.dataset.authMode===operation.mode&&S.client===operation.client&&S.user===operation.user&&snoteRegistrationAuthEpoch===operation.epoch;}
function snoteRegistrationCheck(operation){if(!snoteRegistrationCurrent(operation))throw Error('REGISTRATION_CONTEXT_CHANGED');}
window.snoteRegistrationBridge=Object.freeze({
 async capture(){if(S.busy||S.ready||!['admin','dealer'].includes(gate.dataset.authMode))return null;const mode=gate.dataset.authMode,user=S.user;const client=await requireAuthClient();if(S.busy||S.ready||gate.dataset.authMode!==mode||S.user!==user||S.client!==client)return null;const epoch=snoteRegistrationAuthEpoch,result=await client.auth.getSession();if(result.error)throw result.error;if(S.busy||S.ready||gate.dataset.authMode!==mode||S.user!==user||S.client!==client||snoteRegistrationAuthEpoch!==epoch)return null;if(result.data?.session&&(!user||result.data.session.user?.id!==user.id))throw Error('이미 로그인된 계정이 있습니다. 로그인 화면에서 계정을 먼저 확인해 주세요.');const operation={mode,user,client,epoch,token:result.data?.session?.access_token||null};snoteRegistrationOperation=operation;S.busy=true;snoteSetAuthNavigationBusy(true);return operation;},
 current:snoteRegistrationCurrent,
 finish(operation){if(snoteRegistrationOperation!==operation)return;snoteRegistrationOperation=null;S.busy=false;S.authPassword=null;snoteSetAuthNavigationBusy(false);},
 async accept(operation,result,password){snoteRegistrationCheck(operation);const before=await operation.client.auth.getSession();snoteRegistrationCheck(operation);if(before.error||(before.data?.session?.access_token||null)!==operation.token)throw Error('REGISTRATION_CONTEXT_CHANGED');
  const session=result.session;if(typeof session?.access_token!=='string'||!session.access_token||typeof session.refresh_token!=='string'||!session.refresh_token)throw Error('REGISTRATION_INVALID_SESSION');let claims;try{const part=session.access_token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');claims=JSON.parse(atob(part.padEnd(Math.ceil(part.length/4)*4,'=')));}catch{throw Error('REGISTRATION_INVALID_SESSION');}if(!/^[a-f0-9-]{36}$/i.test(claims?.sub||''))throw Error('REGISTRATION_INVALID_SESSION');
  snoteRegistrationInstalling={token:session.access_token,userId:claims.sub};let installed;try{installed=await operation.client.auth.setSession({access_token:session.access_token,refresh_token:session.refresh_token});}finally{snoteRegistrationInstalling=null;}snoteRegistrationCheck(operation);if(installed.error)throw installed.error;const token=installed.data?.session?.access_token;if(token!==session.access_token||installed.data?.user?.id!==claims.sub)throw Error('REGISTRATION_INVALID_SESSION');
  const verified=await operation.client.auth.getUser(token);snoteRegistrationCheck(operation);if(verified.error)throw verified.error;const user=verified.data?.user;if(user?.id!==claims.sub||String(user.email||'').trim().toLowerCase()!==String(result.email||'').trim().toLowerCase())throw Error('REGISTRATION_INVALID_SESSION');const latest=await operation.client.auth.getSession();snoteRegistrationCheck(operation);if(latest.error||latest.data?.session?.access_token!==token||latest.data?.session?.user?.id!==user.id)throw Error('REGISTRATION_CONTEXT_CHANGED');
  S.user=user;operation.user=user;operation.token=token;S.authPassword=password;await hydrateWorkspace(password,()=>snoteRegistrationCurrent(operation));if(!S.ready)throw Error('가입 정보 연결을 확인한 뒤 다시 로그인해 주세요.');return true;},
 pending(operation,email,unknown=false){snoteRegistrationCheck(operation);byId('zc-cloud-email').value=email;snoteShowAuth('complete',false);byId('snote-signup-complete-message').textContent=unknown?'가입 요청의 처리 상태를 확인하지 못했습니다. '+email+' 주소의 인증 메일을 확인하거나 로그인해 주세요. 가입 요청을 반복해서 보내지 마세요.':email+' 주소로 보낸 인증 메일을 확인한 뒤 로그인해 주세요. '+(operation.mode==='admin'?'첨부서류는 안전하게 접수되었으며 로그인하면 가입한 업무공간에 연결됩니다.':'로그인하면 가입한 업무공간에 연결됩니다.');}
});
// Optional document identity is never borrowed from another actor or hydration.
let snote2184ProfileEpoch=0,snote2184ProfileState=null;
function snote2184ProfileContext(){
 const member=snoteCompanyActor();if(!S.ready||S.loading||!member||!currentUser||currentUser.username!==ownerAlias(S.user.id)||currentUser.role!==member.role)return null;
 return {client:S.client,user:S.user,companyId:S.company.id,actor:currentUser,epoch:snote2184ProfileEpoch};
}
function snote2184ProfileCurrent(context){const now=snote2184ProfileContext();return !!context&&!!now&&['client','user','companyId','actor','epoch'].every(key=>now[key]===context[key]);}
window.snoteDocumentCompanyReady=()=>!S.user&&!S.company?true:!!snote2184ProfileState?.ready&&snote2184ProfileCurrent(snote2184ProfileState.context);
window.snoteEnsureDocumentCompany=()=>{
 if(!S.user&&!S.company)return Promise.resolve(true);
 const context=snote2184ProfileContext();if(!context)return Promise.reject(Error('CONTEXT_CHANGED'));
 let state=snote2184ProfileState;
 if(!state||!snote2184ProfileCurrent(state.context)){state={context,ready:false,task:null};snote2184ProfileState=state;}
 if(state.ready)return Promise.resolve(true);if(state.task)return state.task;
 state.task=(async()=>{const result=await snoteReadCompanyProfile(context.companyId,context.client);if(!snote2184ProfileCurrent(context)||snote2184ProfileState!==state)throw Error('CONTEXT_CHANGED');if(result.error)throw result.error;if(result.data?.id!==context.companyId)throw Error('INVALID_COMPANY_PROFILE');S.company={...S.company,...result.data};state.ready=true;return true;})().finally(()=>{state.task=null;});return state.task;
};
async function readCompany(){
 const epoch=++snote2184ProfileEpoch;snote2184ProfileState=null;S.companyOwners.clear();
 const client=S.client,user=S.user,userId=user?.id;
 const current=()=>epoch===snote2184ProfileEpoch&&S.client===client&&S.user===user&&S.user?.id===userId;
 const checkCurrent=()=>{if(!current())throw Error('CONTEXT_CHANGED');};
 if(typeof client.rpc==='function'){
  const {data:login,error}=await client.rpc('snote_login_company');
  checkCurrent();
  if(!error){
   if(login===null)return false;
   if(!userId||login?.userId!==userId)throw Error('CONTEXT_CHANGED');
   if(login.active===false)throw Error('관리자가 비활성화한 계정입니다.');
   const {company,members}=login,ids=new Set();
   if(login.active!==true||typeof company?.id!=='string'||!company.id||!Array.isArray(members))throw Error('INVALID_LOGIN_COMPANY');
   for(const member of members){
    if(member?.company_id!==company.id||member.active!==true||typeof member.user_id!=='string'||!member.user_id||
       ids.has(member.user_id)||!['admin','dealer','accountant'].includes(member.role))throw Error('INVALID_LOGIN_COMPANY');
    ids.add(member.user_id);
   }
   if(!ids.has(userId))throw Error('INVALID_LOGIN_COMPANY');
   S.company=company;S.members=members;S.alias=ownerAlias(userId);return true;
  }
  // Older installations may lack the RPC or the optional phone column.
  if(!['PGRST202','42883','PGRST204','42703'].includes(error.code))throw error;
 }
 let {data,error}=await client.from('zc_members').select('user_id,company_id,role,display_name,active').eq('user_id',userId).maybeSingle();if(error)throw error;
 checkCurrent();
 if(!data)return false;
 if(!data.active)throw Error('관리자가 비활성화한 계정입니다.');
 const companyId=data.company_id;
 const companyTask=(async()=>{
  const result=await client.from('zc_companies').select('id,name,rrn_enabled').eq('id',companyId).single();
  if(result.error)throw result.error;return result.data;
 })();
 const memberFields='user_id,role,display_name,company_id,active';
 const membersTask=(async()=>{
  let result=await client.from('zc_members').select(memberFields+',phone').eq('company_id',companyId).eq('active',true);
  checkCurrent();
  if(['42703','PGRST204','42501'].includes(result.error?.code))result=await client.from('zc_members').select(memberFields).eq('company_id',companyId).eq('active',true);
  if(result.error)throw result.error;return result.data||[];
 })();
 const [company,members]=await Promise.all([companyTask,membersTask]);
 checkCurrent();
 S.company=company;S.members=members;
 S.alias=ownerAlias(userId);return true;
}
// Idle recovery stores only scoped revisions and hashes. Business payloads stay in
// their existing cache until a verified server read can safely acknowledge them.
function snoteIdleRecoveryScope(){
 const project=S.rpcConfig?.url;
 if(!project||!S.user?.id||!S.company?.id)return null;
 return {project,userId:S.user.id,companyId:S.company.id};
}
async function snote184CompleteFinancialRows(scope,rows,current){
 if(!['admin','accountant'].includes(snoteCompanyActor()?.role))return rows;
 const datasets=['finance','finance_limits','prestock'],seen=new Set();
 for(const row of rows)if(datasets.includes(row.dataset)){
  if(row.owner_id!==NIL||row.company_id!==scope.company||!Array.isArray(row.payload)||!Number.isSafeInteger(row.revision)||row.revision<0||seen.has(row.dataset))throw Error('SHARED_FINANCE_RESPONSE_INVALID');
  seen.add(row.dataset);
 }
 const missing=datasets.filter(dataset=>!rows.some(row=>row.dataset===dataset&&row.owner_id===NIL&&row.company_id===scope.company));
 const confirmed=await Promise.all(missing.map(async dataset=>{
  // A unique shared row cannot be hidden by the bulk read's server row cap.
  const result=await scope.client.from('zc_datasets').select('company_id,dataset,owner_id,payload,revision').eq('company_id',scope.company).eq('dataset',dataset).eq('owner_id',NIL).maybeSingle();
  if(!current())throw Error('CONTEXT_CHANGED');
  if(result.error)throw result.error;
  const row=result.data;if(row===null)return null;
  if(!row||row.company_id!==scope.company||row.dataset!==dataset||row.owner_id!==NIL||!Array.isArray(row.payload)||!Number.isSafeInteger(row.revision)||row.revision<0)throw Error('SHARED_FINANCE_RESPONSE_INVALID');
  return row;
 }));
 if(!current())throw Error('CONTEXT_CHANGED');
 return [...rows,...confirmed.filter(Boolean)];
}
function snoteIdleCanonical(value){
 if(Array.isArray(value))return '['+value.map(snoteIdleCanonical).join(',')+']';
 if(value!==null&&typeof value==='object')return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+snoteIdleCanonical(value[key])).join(',')+'}';
 return JSON.stringify(value);
}
async function snoteIdleRecoveryHash(dataset,raw){
 const recovery=window.SnoteIdleRecovery;
 try{const parsed=JSON.parse(raw??defaultBody(dataset)),payload=dataset==='monthly'?parsed:scrub(parsed);return {hash:await recovery.hash(snoteIdleCanonical(payload)),valid:dataset!=='monthly'||Array.isArray(parsed)};}
 catch(error){return {hash:await recovery.hash(String(raw??'')),valid:false};}
}
async function snoteIdleAcknowledgeRecovery(scope){
 const recovery=window.SnoteIdleRecovery,markerScope=snoteIdleRecoveryScope();
 const current=()=>S.ready&&!S.conflict&&!S.queue.size&&S.client===scope.client&&S.user===scope.user&&S.company?.id===scope.company&&cloudWriteEpoch===scope.epoch;
 if(!recovery||!markerScope||!current())return false;
 for(const pending of cloudPendingWrites.values())if(pending.client===scope.client&&pending.user===scope.user&&pending.company===scope.company&&pending.epoch===scope.epoch)return false;
 const markerKey=recovery.key(markerScope),rawMarker=localStorage.getItem(markerKey),marker=recovery.read(markerScope);
 if(!marker)return true;
 const retained=[],snapshots=[];
 for(const entry of marker.entries){
  const key=cloudKey(entry.dataset,entry.ownerId),revision=S.revisions.get(key),raw=snote184DatasetRaw(entry.dataset,entry.ownerId);
  const cached=await snoteIdleRecoveryHash(entry.dataset,raw);
  if(!current())return false;
  snapshots.push([entry.dataset,entry.ownerId,raw]);
  // A successful CAS must have advanced this marker's base. Equal/unknown
  // revisions cannot prove that a previously uncertain payload was committed.
  if(!cached.valid||raw===null||!Number.isSafeInteger(revision)||revision<=entry.revision)retained.push(entry);
 }
 if(!current()||localStorage.getItem(markerKey)!==rawMarker||snapshots.some(([dataset,owner,raw])=>snote184DatasetRaw(dataset,owner)!==raw))return false;
 if(retained.length)recovery.write(markerScope,retained);else recovery.remove(markerScope);
 return retained.length===0;
}
async function snoteIdleCaptureRecovery(scope){
 const recovery=window.SnoteIdleRecovery,markerScope=snoteIdleRecoveryScope();
 const current=()=>S.client===scope.client&&S.user===scope.user&&S.company?.id===scope.company&&cloudWriteEpoch===scope.epoch;
 if(!recovery||!markerScope||!current())throw Error('저장 복구 범위를 확인하지 못했습니다.');
 recovery.read(markerScope);const entries=new Map();
 const keys=new Set(S.queue);
 for(const[key,pending]of cloudPendingWrites)if(pending.client===scope.client&&pending.user===scope.user&&pending.company===scope.company&&pending.epoch===scope.epoch)keys.add(key);
 for(const key of keys){
  const split=key.indexOf(':'),dataset=key.slice(0,split),ownerId=key.slice(split+1);
  if(!['cars','covers',...Object.keys(LEGACY)].includes(dataset))throw Error('저장 복구 자료 형식이 올바르지 않습니다.');
  const cacheKey=isShared(dataset)?LEGACY[dataset]:storageKey(dataset,ownerAlias(ownerId));
  let raw,result;
  for(let attempt=0;attempt<4;attempt++){
   raw=snote184DatasetRaw(dataset,ownerId);result=await snoteIdleRecoveryHash(dataset,raw);
   if(!current())throw Error('CONTEXT_CHANGED');
   if(snote184DatasetRaw(dataset,ownerId)===raw)break;
   if(attempt===3)throw Error('변경 중인 자료의 저장 복구를 확인하지 못했습니다.');
  }
  const pending=cloudPendingWrites.get(key),revision=S.revisions.get(key)??pending?.expected??0;
  entries.set(key,{dataset,ownerId,storageKey:cacheKey,revision,hash:result.hash});
 }
 if(!current())throw Error('CONTEXT_CHANGED');
 const latest=recovery.read(markerScope),combined=new Map((latest?.entries||[]).map(entry=>[cloudKey(entry.dataset,entry.ownerId),entry]));
 for(const[key,entry]of entries)combined.set(key,entry);
 if(entries.size)recovery.write(markerScope,[...combined.values()]);
 return combined.size>0;
}
async function restoreDatasets(){
 const {discardIdleRecovery=false}=arguments[0]||{};
 const financeBefore={settings:snote184FinanceSettingsState,ledger:snote184FinanceLedgerState,prestock:snote184PrestockLedgerState,epoch:snote220CatalogEpoch};
 snote184FinanceSettingsState=null;snote184FinanceLedgerState=null;snote184PrestockLedgerState=null;let financeSettings=[],financeLedger=[],prestockLedger=[];
 snote221ResetIncome();snote220InvalidateCatalog();snote216ResetMonthly();
 const scope={client:S.client,user:S.user,company:S.company?.id,epoch:snote220CatalogEpoch},current=()=>S.client===scope.client&&S.user===scope.user&&S.company?.id===scope.company&&snote220CatalogEpoch===scope.epoch;
 const recovery=window.SnoteIdleRecovery,markerScope=recovery?snoteIdleRecoveryScope():null;
 // A malformed marker must never turn a normal login into a destructive reload.
 const markerRaw=!discardIdleRecovery&&recovery&&markerScope?localStorage.getItem(recovery.key(markerScope)):null;
 const marker=!discardIdleRecovery&&recovery&&markerScope?recovery.read(markerScope):null;
 const compatibility=window.SnoteStorageCompat;
 if(!compatibility||typeof compatibility.createAdapter!=='function')throw Error('저장소 호환 범위를 확인하지 못했습니다.');
 const namespace=compatibility.createAdapter(localStorage);
 S.loading=true;
 try{
 const {data,error}=await scope.client.from('zc_datasets').select('company_id,dataset,owner_id,payload,revision').eq('company_id',scope.company).limit(2000);if(error)throw error;
 if(!current())throw Error('CONTEXT_CHANGED');
 const rows=await snote184CompleteFinancialRows(scope,(data||[]).filter(d=>d.company_id==null||d.company_id===scope.company),current),map=new Map(rows.map(d=>[cloudKey(d.dataset,d.owner_id),d]));
 const decisions=new Map(),retained=[];let retry=false,conflict=false;
 const financial=dataset=>dataset==='finance'||dataset==='finance_limits'||dataset==='prestock';
 const previousFinanceRaw=dataset=>{
  const state=dataset==='finance'?financeBefore.ledger:dataset==='prestock'?financeBefore.prestock:financeBefore.settings,context=snoteCompanyPurchaseContext();
  if(!context?.canRead||!state||state.companyId!==scope.company||state.user!==scope.user||state.client!==scope.client||state.epoch!==financeBefore.epoch)return null;
  return JSON.stringify(state.rows);
 };
 const namespaceSnapshot=entry=>{
  const primaryKey=compatibility.canonicalKey(entry.storageKey),alias=primaryKey!==entry.storageKey;
  // Financial cache bytes are unscoped. Never inspect them as recovery authority;
  // an old alias's explicit deletion can still veto adoption of a server ACK.
  if(financial(entry.dataset))return {primaryKey,alias,primaryConflict:alias&&localStorage.getItem(compatibility.markerKey(primaryKey))!==null};
  return {...namespace.readRecovery(entry),alias};
 };
 const sameNamespace=(before,after)=>before.primaryKey===after.primaryKey&&before.alias===after.alias&&
  before.raw===after.raw&&before.primaryRaw===after.primaryRaw&&before.primaryConflict===after.primaryConflict;
 const writable=entry=>!!snoteCompanyActor()&&(isShared(entry.dataset)||entry.ownerId===scope.user.id);
 const changed=(key,pending)=>{
  decisions.set(key,{...pending,decision:'cache-changed'});
  if(!retained.includes(pending.entry))retained.push(pending.entry);
  conflict=true;
 };
 for(const entry of marker?.entries||[]){
  const key=cloudKey(entry.dataset,entry.ownerId),row=map.get(key),snapshot=namespaceSnapshot(entry),ownedRaw=financial(entry.dataset)?previousFinanceRaw(entry.dataset):null,raw=financial(entry.dataset)?ownedRaw:snapshot.raw;
  if(row&&(!Number.isSafeInteger(row.revision)||row.revision<0))throw Error('저장 복구의 서버 버전을 확인하지 못했습니다.');
  const cached=await snoteIdleRecoveryHash(entry.dataset,raw);
  const serverHash=row?await recovery.hash(snoteIdleCanonical(entry.dataset==='monthly'?row.payload:scrub(row.payload))):null;
  if(!current())throw Error('CONTEXT_CHANGED');
  let decision=recovery.reconcile(entry,{cacheHash:cached.hash,serverRevision:row?.revision??0,serverHash,serverExists:!!row});
  // A legacy hash marker cannot prove ownership of a shared raw browser key.
  // With no bound in-memory body, acknowledge only an exact authorized server row.
  const serverAck=financial(entry.dataset)&&!!row&&serverHash===entry.hash&&row.revision>=entry.revision;
  if(serverAck)decision='acknowledged';
  else if(!cached.valid||raw===null)decision='conflict';
  if(!writable(entry)||snapshot.primaryConflict)decision='conflict';
  decisions.set(key,{entry,decision,ownedRaw,namespace:snapshot});
  if(decision!=='acknowledged'){
   retained.push(entry);
   if(decision==='retry')retry=true;else conflict=true;
  }
 }
 // Hashing is asynchronous; do not adopt a decision about a cache changed meanwhile.
 for(const [key,pending]of decisions)if(pending.decision==='retry'||pending.decision==='acknowledged'){
  const {entry,decision,ownedRaw}=pending,before=namespaceSnapshot(entry);
  if(!writable(entry)||!sameNamespace(pending.namespace,before)){changed(key,pending);continue;}
  if(financial(entry.dataset)&&decision==='acknowledged'&&ownedRaw===null)continue;
  const latest=await snoteIdleRecoveryHash(entry.dataset,financial(entry.dataset)?ownedRaw:before.raw);
  if(!current())throw Error('CONTEXT_CHANGED');
  if(latest.hash!==entry.hash||!writable(entry)||!sameNamespace(before,namespaceSnapshot(entry)))changed(key,pending);
 }
 // A later entry's async hash may have yielded after an earlier check. Validate
 // every source and destination again without yielding before applying any row.
 for(const [key,pending]of decisions)if((pending.decision==='retry'||pending.decision==='acknowledged')&&
  (!writable(pending.entry)||!sameNamespace(pending.namespace,namespaceSnapshot(pending.entry))))changed(key,pending);
 if(!discardIdleRecovery&&recovery&&markerScope&&localStorage.getItem(recovery.key(markerScope))!==markerRaw)throw Error('다른 창에서 저장 복구 정보가 변경되었습니다. 다시 로그인해 주세요.');
 cloudWriteEpoch++;cloudPendingWrites.clear();S.revisions.clear();S.companyOwners.clear();S.queue.clear();
 if(['admin','accountant'].includes(snoteCompanyActor()?.role))for(const row of rows)if(['cars','covers'].includes(row.dataset)&&/^[0-9a-f-]{36}$/i.test(row.owner_id)&&row.owner_id!==NIL&&!S.members.some(m=>m.user_id===row.owner_id&&m.company_id===scope.company))S.companyOwners.set(row.owner_id,{user_id:row.owner_id,company_id:scope.company,display_name:'',active:false,former:true});
 const apply=(dataset,owner)=>{
  const key=cloudKey(dataset,owner),row=map.get(key);let pending=decisions.get(key);
  if(pending&&(pending.decision==='retry'||pending.decision==='acknowledged')&&
   (!writable(pending.entry)||!sameNamespace(pending.namespace,namespaceSnapshot(pending.entry)))){
   changed(key,pending);pending=decisions.get(key);
  }
  // Only a hash-confirmed retry cache belongs to this actor/company. A conflicting
  // shared cache remains preserved for recovery, but is never adopted as company data.
  if(dataset==='finance_limits')financeSettings=pending&&pending.decision!=='acknowledged'&&pending.ownedRaw!==null?parsePayload(pending.ownedRaw):row?.payload||[];
  if(dataset==='finance')financeLedger=pending&&pending.decision!=='acknowledged'&&pending.ownedRaw!==null?parsePayload(pending.ownedRaw):row?.payload||[];
  if(dataset==='prestock')prestockLedger=pending&&pending.decision!=='acknowledged'&&pending.ownedRaw!==null?parsePayload(pending.ownedRaw):row?row.payload:[];
  if(pending&&pending.decision!=='acknowledged'){
   S.revisions.set(key,pending.entry.revision);
   if(pending.decision==='retry'){
    if(!financial(dataset)&&pending.namespace.alias&&pending.namespace.primaryRaw===null){
     const target=storageKey(dataset,ownerAlias(owner));
     if(target!==pending.namespace.primaryKey)throw Error('저장 복구의 대상 범위가 변경되었습니다.');
     originalSet.call(localStorage,target,pending.namespace.raw);
    }
    S.queue.add(key);
   }
   return;
  }
  if(row)S.revisions.set(key,row.revision);
  // No server row does not confer ownership of a legacy browser cache.
  if(dataset==='prestock'&&!row)return;
  originalSet.call(localStorage,storageKey(dataset,ownerAlias(owner)),row?JSON.stringify(row.payload):defaultBody(dataset));
 };
 for(const m of snoteCompanyOwnerRows())for(const ds of ['cars','covers'])apply(ds,m.user_id);
 for(const ds of Object.keys(LEGACY))apply(ds,NIL);
 if(!current())throw Error('CONTEXT_CHANGED');
 if(recovery&&markerScope){
  if(discardIdleRecovery)localStorage.removeItem(recovery.key(markerScope));
  else if(marker){if(retained.length)recovery.write(markerScope,retained);else recovery.remove(markerScope);}
 }
 if(typeof restoreFinanceCompanies==='function')restoreFinanceCompanies(financeSettings);
S.conflict=conflict;S.idleRecoveryRetry=retry&&!conflict;
 S.idleRecoveryNotice=conflict?'● 미저장 변경사항을 보관했습니다 · 서버 자료와 비교가 필요합니다':retry?'● 이전 작업의 미저장 변경사항을 복구했습니다 · 서버 저장 대기 중':'';
 snote184CaptureFinanceSettings(financeSettings);snote184CaptureFinanceLedger(financeLedger);snote184CapturePrestockLedger(prestockLedger);
 }finally{if(current()){S.loading=false;if(S.ready){snote216InitMonthly();window.SnoteModelImages?.scan(byId('list-screen'));}}}
}
async function prepareLegacyAccount(pass){
 const {members,user,company}=S;
 const all=await Promise.all(members.map(async member=>{
  const alias=ownerAlias(member.user_id),own=member.user_id===user.id;
  const seed=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(member.user_id));
  const salt=[...new Uint8Array(seed).slice(0,16)].map(v=>v.toString(16).padStart(2,'0')).join('');
  return {username:alias,name:member.display_name||'직원',company:company.name,employeeNo:own?'CLOUD-STAFF':'CLOUD',role:member.role==='admin'?'admin':member.role==='accountant'?'accountant':'dealer',union:'',phone:member.phone||'',salt,
   passwordHash:own&&pass?await hashPassword(pass,salt):'requires-cloud-reauth',createdAt:Date.now()};
 }));
 const account=all[members.findIndex(member=>member.user_id===user.id)];
 if(!account)throw Error('로그인한 직원의 소속을 확인할 수 없습니다.');
 return {account,all};
}
async function persistLegacyAccounts(all,check){
 if(!accountDB)accountDB=await openAccountDB({migrate:false});
 check();
 await new Promise((resolve,reject)=>{let tx=accountDB.transaction('users','readwrite'),store=tx.objectStore('users');for(const a of all)store.put(a);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});
}
function snoteShowOnboarding(){
 const profile=S.user?.user_metadata?.snote_registration;
 gate.dataset.authMode='onboard';byId('zc86-onboard').hidden=false;byId('zc-cloud-login').hidden=true;
 byId('snote-registration-form').hidden=true;byId('snote-staff-signup').hidden=true;
 byId('snote-signup-complete').hidden=true;byId('snote-auth-back').hidden=false;
 byId('zc-cloud-title').textContent='업무공간 연결';
 byId('snote-login-description').textContent='이메일 인증과 가입 정보를 확인해 주세요. 초대받은 직원은 새로 받은 초대코드를 사용할 수 있습니다.';
 byId('zc86-display-name').value=profile?.display_name||'';byId('zc86-new-company').value=profile?.company_name||'';
 byId('zc86-new-company').closest('label').hidden=true;
 byId('zc86-create-company').hidden=false;
 byId('zc86-invite-token').value=profile?.invite_code||'';
 gate.scrollTop=0;
}
function snoteStartAccessTracking(){
 const client=S.client,actorId=S.user?.id;if(!S.ready||!client||!actorId)return;
 window.SnoteAccessTracker?.start({rpc:()=>client.rpc('snote_access_ping'),current:()=>S.ready&&S.client===client&&S.user?.id===actorId});
}
async function hydrateWorkspace(pass,registrationCurrent=null){
 window.SnoteAccountRecovery?.close?.({restoreFocus:false});
 const check=()=>{if(registrationCurrent&&registrationCurrent()!==true)throw Error('REGISTRATION_CONTEXT_CHANGED');};check();
 window.snoteResetDealerScheduler?.();snote205SchedulerAuthInvalid=false;
 window.SnoteIdleSession?.reset();
 window.SnoteAccessTracker?.stop();
 snote315StopLiveSync();
 window.snoteProfileEditor?.close({force:true});snoteProfileResetAssets();
 snote221ResetIncome();snote220InvalidateCatalog();snote216ResetMonthly();
 S.ready=false;snote316SocialAuthInvalid=false;snote316SocialReset({clearDenied:true,reason:'hydrate'});snoteMediaStartupDeferred=true;snoteResetLoginMedia();snoteRefreshSalesOverview();snoteFinanceLockEpoch++;closeDashboardGate();zcDashboardGateGranted=false;zcDashboardUnlocked=false;window.SnoteFinanceLock?.reset();window.SnoteDashboardDisplay?.reset();window.SnoteVehicleCostSettings?.reset?.();snoteResetDealerRates();
 if(!await readCompany()){
  check();let completed;
  try{completed=await snoteCompleteRegistration();}catch(e){if(!registrationCurrent)snoteShowOnboarding();throw e;}
  check();if(!completed){if(registrationCurrent)throw Error('가입한 이메일의 인증과 업무공간 연결을 확인한 뒤 다시 로그인해 주세요.');snoteShowOnboarding();return;}
  if(!await readCompany())throw Error('가입 정보가 처리되었지만 소속 상사를 확인하지 못했습니다. 다시 로그인해 주세요.');
 }
 check();byId('zc86-onboard').hidden=true;
 // restoreDatasets starts a new catalog epoch synchronously. Capture that scope.
 const datasets=restoreDatasets();
 const workspaceUser=S.user,workspaceCompany=S.company?.id,workspaceClient=S.client,workspaceEpoch=snote220CatalogEpoch;
 const workspaceCurrent=()=>S.user===workspaceUser&&S.company?.id===workspaceCompany&&S.client===workspaceClient&&snote220CatalogEpoch===workspaceEpoch&&(!registrationCurrent||registrationCurrent()===true);
 const checkWorkspace=()=>{check();if(!workspaceCurrent())throw Error('로그인 정보가 변경되었습니다. 다시 로그인해 주세요.');};
 // Only compute account data in parallel. Persist after both the data load and scope checks succeed.
 const [,,{account,all}]=await Promise.all([datasets,snoteLoadDealerRates({force:true}),prepareLegacyAccount(pass)]);checkWorkspace();
 if(typeof restoreFinanceCompanies==='function')restoreFinanceCompanies();
 await persistLegacyAccounts(all,checkWorkspace);checkWorkspace();
 if(pass)await zc80RememberLogin(pass,account,workspaceCurrent);else zc80SensitiveLock();
 checkWorkspace();
 const initialPage=['buy','sell','users','recycle','companyBuy'].includes(snotePendingPage)?snotePendingPage:'dashboard';
 if(window.SnoteRouteFeatures){const prepared=await window.SnoteRouteFeatures.prepare(initialPage,{role:account.role,isCurrent:workspaceCurrent});if(!prepared)throw Error('업무 화면 준비가 변경되었습니다. 다시 로그인해 주세요.');}
 checkWorkspace();await enterWorkspace(account,{deferMedia:true,isCurrent:workspaceCurrent});checkWorkspace();
 S.ready=true;snoteRefreshSalesOverview();snoteStartAccessTracking();S.authPassword=null;gate.hidden=true;byId('zc86-topbar').hidden=false;byId('zc-cloud-banner')&&(byId('zc-cloud-banner').hidden=false);
 window.dispatchEvent(new Event('snote:scheduler-context-changed'));
 document.body.classList.add('zc86-online');
 window.SnoteIdleSession?.render();
 if(S.idleRecoveryRetry&&!S.conflict){S.idleRecoveryRetry=false;void flush();}
 byId('zc86-company-name').textContent=S.company.name;
 byId('zc86-account').textContent=S.members.find(m=>m.user_id===S.user.id)?.display_name||'직원';
 byId('zc86-admin-tools').hidden=!S.members.some(m=>m.user_id===S.user.id&&m.role==='admin');
 byId('zc72-rrn').placeholder='000000-0000000 또는 000-00-00000';
 byId('zc86-rrn-mode').textContent='고객 식별번호 서버 암호화 저장 · 목록과 문서에 전체 표시';
 showStatus(S.idleRecoveryNotice||'● 서버 연결 및 저장 준비 완료');if(['contractOffice','contractArchive'].includes(route))buildAlt();
 snote216InitMonthly();void snoteProfileRefreshAvatar();
 snote315StartLiveSync();window.dispatchEvent(new CustomEvent('snote:social-context-changed',{detail:{reason:'ready'}}));
 void refreshMedia();
}
async function doSignIn(e){e?.preventDefault?.();if(S.busy||window.SnoteRecoveryRedirecting)return;snote352OAuthReturn(S.rpcConfig?.url||config?.url);snote352ClearOAuthReturn();window.SnoteAccountRecovery?.close?.({restoreFocus:false});S.busy=true;const button=byId('zc-cloud-submit');button.disabled=true;
 const email=byId('zc-cloud-email').value.trim(),pass=byId('zc-cloud-password').value,remember=byId('snote95-remember').checked;
 const autofillAttempt=snote312LoginAutofill?.begin();
 let restore=null,restoreAttempt=null;
  try{
  localStorage.setItem(snote95RememberKey,remember?'1':'0');
  restore=snote95RememberRestore(S.rpcConfig?.url||(typeof config!=='undefined'?config?.url:null));restoreAttempt=restore?.begin()||null;
  const client=await requireAuthClient();
  if(restoreAttempt&&snote95RememberRestore(S.rpcConfig?.url)?.key!==restore.key){restore.cancel(restoreAttempt);restore=null;restoreAttempt=null;}
  const {data,error}=await client.auth.signInWithPassword({email,password:pass});if(error)throw error;if(!data?.user)throw Error('로그인 정보를 확인하지 못했습니다');
 restore?.commit(restoreAttempt,data.session,remember);
 await snote312LoginAutofill?.verified(autofillAttempt,{email,password:pass,remember});
 S.user=data.user;S.authPassword=pass;
 await hydrateWorkspace(pass);
 msg(S.company?'':'회사 정보가 없으면 상사 생성 또는 초대 코드를 입력하세요.');
 }catch(e){if(['invalid_credentials','invalid_grant'].includes(e?.code)||/invalid login credentials/i.test(e?.message||''))msg('계정 ID 또는 비밀번호를 확인해주세요.','error');else if(['COMPANY_EXISTS','CONTACT_EXISTS'].includes(e?.code))msg(errMsg(e),'error');else fail(e,'로그인');}
 finally{restore?.cancel(restoreAttempt);snote312LoginAutofill?.cancel(autofillAttempt);S.busy=false;button.disabled=false;byId('zc-cloud-password').value='';snoteSetPasswordVisibility(false);if(S.user&&!S.ready&&typeof currentUser!=='undefined'&&!currentUser)void snote312LoginAutofill?.restore();}
}
async function afterOnboard(kind){
 if(S.busy)return;
 if(!S.user||!S.client)throw Error('먼저 계정으로 로그인해 주세요.');

 const display=byId('zc86-display-name').value.trim(),company=byId('zc86-new-company').value.trim(),code=byId('zc86-invite-token').value.trim();
 if(kind!=='new'&&!display)throw Error('직원 성명을 입력하세요.');

 if(kind!=='new'&&!code)throw Error('관리자가 발급한 초대코드를 입력해 주세요.');
 S.busy=true;byId('zc86-create-company').disabled=true;byId('zc86-join-company').disabled=true;
 try{
  if(kind==='new'){if(!await snoteCompleteRegistration())throw Error('가입한 이메일의 인증을 완료한 뒤 로그인해 주세요. 아직 가입하지 않았다면 상사대표 가입 또는 일반딜러 가입을 이용해 주세요.');}
  else{const {error}=await S.client.rpc('zc_join_company',{p_code:code,p_display_name:display});if(error)throw error;}
  if(kind!=='new')await snoteForgetInviteCode();
  byId('zc86-onboard').hidden=true;
  await hydrateWorkspace(S.authPassword);
 }finally{S.busy=false;byId('zc86-create-company').disabled=false;byId('zc86-join-company').disabled=false;}
}
function snoteSignupProfile(kind){
 if(kind!=='invite')throw Error('상사대표 가입 또는 일반딜러 가입을 이용해 주세요.');
 const prefix='snote-staff-';
 const get=name=>byId(prefix+name).value.trim();
 const profile={version:1,kind,display_name:get('name'),phone:get('phone').replace(/\D/g,'')};
 if(!profile.display_name||profile.display_name.length>40)throw Error('성명을 1~40자로 입력해 주세요.');
 if(!/^01[016789]\d{7,8}$/.test(profile.phone))throw Error('휴대전화 번호를 확인해 주세요.');
 profile.invite_code=get('code');
 if(!/^[A-Za-z0-9_-]{16,200}$/.test(profile.invite_code))throw Error('관리자에게 받은 초대코드를 확인해 주세요.');
 return profile;
}
async function snoteCompleteRegistration(){
 // Private, server-verified applications determine a new workspace and its role.
 // Editable Auth metadata is accepted only as an existing invitation code, never as admin authority.
 const completed=await S.client.rpc('snote_registration_complete');
 if(!completed.error&&completed.data?.ok===true)return true;
 const registrationError=String(completed.error?.message||'');
 for(const [code,message] of [['COMPANY_EXISTS','등록되어 있는 상사입니다. 채팅으로 문의 부탁드립니다'],['CONTACT_EXISTS','가입된 이메일 또는 휴대번 입니다.']])if(completed.data?.code===code||registrationError.includes(code))throw Object.assign(Error(message),{code});
 const required=completed.data?.code==='REGISTRATION_REQUIRED'||/REGISTRATION_REQUIRED/.test(registrationError);
 if(!required)throw completed.error||Error('가입 정보 연결 결과를 확인하지 못했습니다. 다시 로그인해 주세요.');
 const profile=S.user?.user_metadata?.snote_registration;
 if(profile?.version!==1||profile.kind!=='invite'||!profile.invite_code||!profile.display_name)return false;
 const result=await S.client.rpc('zc_join_company',{p_code:profile.invite_code,p_display_name:String(profile.display_name).trim()});
 if(result.error)throw result.error;
 await snoteForgetInviteCode();return true;
}
async function snoteForgetInviteCode(){
 const profile=S.user?.user_metadata?.snote_registration;if(!profile?.invite_code)return;
 const cleanProfile={...profile};delete cleanProfile.invite_code;
 try{
  const {data,error}=await S.client.auth.updateUser({data:{snote_registration:cleanProfile}});
  if(!error&&data?.user)S.user=data.user;
 }catch(_){/* Joining succeeded. A profile cleanup failure must not revoke membership. */}
}
async function registerAccount(kind){
 if(kind!=='invite'||S.busy)return;
 if(location.protocol!=='https:'&&location.hostname!=='localhost'){msg('HTTPS로 접속한 서비스 주소에서 가입해 주세요.');return;}
 const prefix='snote-staff-';
 const form=byId('snote-staff-signup');
 const passwordInput=byId(prefix+'password'),confirmation=byId(prefix+'password-confirm');
 confirmation.setCustomValidity(passwordInput.value===confirmation.value?'':'비밀번호가 일치하지 않습니다.');
 if(!form.reportValidity())return;
 let profile;
 try{profile=snoteSignupProfile(kind);}catch(e){msg(errMsg(e),'error');return;}
 const email=byId(prefix+'email').value.trim(),password=passwordInput.value,button=byId(prefix+'submit');
 const originalLabel=button.textContent;
 S.busy=true;button.disabled=true;button.textContent='가입 처리 중…';snoteSetAuthNavigationBusy(true);msg('');
 try{
  const client=await requireAuthClient();
  const {data,error}=await client.auth.signUp({email,password,options:{emailRedirectTo:SNOTE_SIGNUP_URL,data:{snote_registration:profile}}});
  if(error)throw error;
  if(!data?.user||Array.isArray(data.user.identities)&&data.user.identities.length===0){
   throw Error('이미 등록된 이메일일 수 있습니다. 기존 계정으로 로그인하거나 인증 메일을 확인해 주세요.');
  }
  byId('zc-cloud-email').value=email;
  if(data.session){
   S.user=data.user;S.authPassword=password;
   await hydrateWorkspace(password);
   if(S.ready){msg('');}
  }else{
   snoteShowAuth('complete',false);
   byId('snote-signup-complete-message').textContent=email+' 주소로 보낸 인증 메일을 확인한 뒤 로그인해 주세요. '+(kind==='admin'?'로그인하면 입력한 정보로 상사 관리자 등록을 이어갑니다.':'로그인하면 관리자에게 받은 초대코드로 소속 상사에 연결합니다.');
  }
 }catch(e){msg('가입을 완료하지 못했습니다: '+errMsg(e));}
 finally{
  S.busy=false;S.authPassword=null;button.disabled=false;button.textContent=originalLabel;snoteSetAuthNavigationBusy(false);
  passwordInput.value='';confirmation.value='';confirmation.setCustomValidity('');
 }
}
const prevUpdate=updateDB;
const prevRefresh=refreshMedia;
let snoteServerMediaEpoch=0,snoteServerModelEpoch=0;
const snoteMediaBindings=new WeakMap(),snoteMediaPending=new Map(),snoteMediaActive=new Set(),snoteMediaQueue=[];
function snoteMediaTargetCurrent(target){
 const image=target?.image;if(document.hidden||!image?.isConnected||target.page!==route||!image.getClientRects().length||getComputedStyle(image).visibility==='hidden')return false;
 const box=image.getBoundingClientRect();let left=Math.max(0,box.left),top=Math.max(0,box.top),right=Math.min(innerWidth,box.right),bottom=Math.min(innerHeight,box.bottom);
 for(let parent=image.parentElement;parent&&right>left&&bottom>top;parent=parent.parentElement){const style=getComputedStyle(parent);if(/auto|scroll|hidden|clip/.test(style.overflowX+' '+style.overflowY)){const clip=parent.getBoundingClientRect();if(/auto|scroll|hidden|clip/.test(style.overflowX)){left=Math.max(left,clip.left);right=Math.min(right,clip.right);}if(/auto|scroll|hidden|clip/.test(style.overflowY)){top=Math.max(top,clip.top);bottom=Math.min(bottom,clip.bottom);}}}
 return right>left&&bottom>top;
}
function snoteMediaBindingCurrent(row,binding=snoteMediaBindings.get(row)){
 if(!binding||!snoteMediaCurrent(binding.base)||snoteMediaBindings.get(row)!==binding)return false;
 return binding.kind==='model'?binding.request===snoteServerModelEpoch&&modelPhotos.includes(row):(mediaByCar[row.carId]||[]).includes(row);
}
// List thumbnails are private derivatives. Never assign a derivative to the
// original blob/url used by the viewer, attachments or downloads.
async function snoteVehicleThumbnailImage(blob,handle){
 const src=URL.createObjectURL(blob);
 try{
  const image=new Image();image.src=src;await image.decode();
  return handle(image);
 }finally{URL.revokeObjectURL(src);}
}
async function snoteEncodeVehicleThumbnail(blob){
 return snoteVehicleThumbnailImage(blob,image=>{
  const canvas=document.createElement('canvas');canvas.width=400;canvas.height=250;
  const ctx=canvas.getContext('2d'),w=image.naturalWidth,h=image.naturalHeight;
  const scale=Math.max(canvas.width/w,canvas.height/h);
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(image,(canvas.width-w*scale)/2,(canvas.height-h*scale)/2,w*scale,h*scale);
  for(const quality of [.8,.62,.45]){
   const data=canvas.toDataURL('image/webp',quality);
   if(!data.startsWith('data:image/webp;base64,'))break;
   const encoded=data.slice(data.indexOf(',')+1);
   if(encoded&&encoded.length<=87384&&atob(encoded).length<=65536)return encoded;
  }
  return null;
 });
}
async function snoteVehicleThumbnailRpc(client,name,args){
 const controller=new AbortController();let timer;
 try{
  const request=client.rpc('snote_vehicle_thumbnail_'+name,args);
  const result=await Promise.race([
   request.abortSignal?request.abortSignal(controller.signal):request,
   new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(null);},3500);})
  ]);
  return result&&!result.error?result.data:null;
 }finally{clearTimeout(timer);}
}
async function snoteSaveVehicleThumbnails(base,records,metadata){
 // Decode up to five originals one at a time to limit memory on phones.
 const writes=[];
 for(const [i,row] of records.entries()){
  if(row.group!=='photos'||!snoteRecycleCurrent(base))continue;
  try{
   const data=await snoteEncodeVehicleThumbnail(row.blob);
   if(!data||!snoteRecycleCurrent(base))continue;
   const file=metadata[i];
   writes.push(snoteVehicleThumbnailRpc(S.client,'save',{
    p_company:base.companyId,p_owner:base.userId,p_id:file.id,p_path:file.file_path,p_webp:data
   }).catch(()=>false));
  }catch(_){/* An unreadable image must not invalidate an accepted original. */}
 }
 await Promise.all(writes);
}
// For older uploads use only originals already needed on screen, and only
// in the uploader's own session. Never enumerate or download media to backfill.
let snoteThumbnailWork=Promise.resolve();
const snoteNewPhotoPaths=new Set();
function snoteQueueVehicleThumbnail(row,binding){
 if(row.thumbnailReady!==false||binding.thumbnailQueued||!row.blob||snoteNewPhotoPaths.has(row.filePath))return;
 const {base}=binding;
 if(base.user.id!==row.cloudOwnerId||!['dealer','admin'].includes(base.role))return;
 binding.thumbnailQueued=true;
 const current=()=>snoteMediaBindingCurrent(row,binding)&&row.thumbnailReady===false;
 snoteThumbnailWork=snoteThumbnailWork.then(async()=>{
  if(!current())return;
  const data=await snoteEncodeVehicleThumbnail(row.blob);
  if(!data||!current())return;
  const saved=await snoteVehicleThumbnailRpc(base.client,'save',{
   p_company:base.companyId,p_owner:row.cloudOwnerId,p_id:String(row.id),p_path:row.filePath,p_webp:data
  });
  if(saved===true&&current()){
   // Keep the exact bytes just generated. A repaint shouldn't fetch them again.
   row.thumbnailUrl=URL.createObjectURL(snoteVehicleThumbnailBlob(data));
   mediaObjectUrls.push(row.thumbnailUrl);row.thumbnailReady=true;
  }
 }).catch(()=>{}); // An optional derivative can be retried at the next login.
}
function snoteVehicleThumbnailBlob(data){
 return new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'image/webp'});
}
async function snoteReadVehicleThumbnail(row,base){
 const data=await snoteVehicleThumbnailRpc(base.client,'read',{
  p_company:base.companyId,p_owner:row.cloudOwnerId,p_id:String(row.id),p_path:row.filePath
 });
 if(typeof data!=='string'||!data||data.length>87384)return null;
 const blob=snoteVehicleThumbnailBlob(data);
 // A bad derivative must never strand the list on a broken image.
 return snoteVehicleThumbnailImage(blob,image=>image.naturalWidth===400&&image.naturalHeight===250?blob:null);
}
function snoteMediaCancelPending(){
 for(const [key,entry]of snoteMediaPending)if(!snoteMediaBindingCurrent(entry.row,entry.binding)){
  entry.cancelled=true;entry.resolve(null);snoteMediaPending.delete(key);
 }
 snoteMediaQueue.splice(0,snoteMediaQueue.length,...snoteMediaQueue.filter(entry=>!entry.cancelled));snoteMediaPump();
}
function snoteMediaPump(){
 while(snoteMediaActive.size<4&&snoteMediaQueue.length){
  const entry=snoteMediaQueue.shift();if(entry.cancelled)continue;
  const {row,binding,key}=entry;
  if(!snoteMediaBindingCurrent(row,binding)||!entry.explicit&&![...entry.targets.values()].some(snoteMediaTargetCurrent)){
   entry.resolve(null);if(snoteMediaPending.get(key)===entry)snoteMediaPending.delete(key);continue;
  }
  snoteMediaActive.add(entry);
  void snoteMediaDownload(entry).then(entry.resolve,error=>{
   if(!entry.cancelled&&snoteMediaBindingCurrent(row,binding))entry.reject(error);else entry.resolve(null);
  }).finally(()=>{
   clearTimeout(entry.timer);snoteMediaActive.delete(entry);
   if(snoteMediaPending.get(key)===entry)snoteMediaPending.delete(key);
   snoteMediaPump();
  });
 }
}
async function snoteMediaDownload(entry){
 const {row,binding,thumbnail}=entry;
 let blob;
 if(thumbnail){
  blob=await snoteReadVehicleThumbnail(row,binding.base);
  if(!blob)return null;
 }else{
  const result=await Promise.race([binding.base.client.storage.from(BUCKET).download(row.filePath),
   new Promise((_,reject)=>{entry.timer=setTimeout(()=>reject(Error('사진 응답이 지연되고 있습니다. 다시 눌러 주세요.')),15000);})]);
  if(result.error)throw result.error;
  if(!(result.data instanceof Blob))throw Error('사진을 불러오지 못했습니다. 다시 눌러 주세요.');
  blob=result.data;
 }
 if(entry.cancelled||!snoteMediaBindingCurrent(row,binding))return null;
 const url=URL.createObjectURL(blob);
 if(thumbnail)row.thumbnailUrl=url;else{row.blob=blob;row.url=url;}
 (binding.kind==='model'?modelPhotoUrls:mediaObjectUrls).push(url);
 return row;
}
function snoteMediaEnsure(row,target=null,thumbnail=false){
 if(!row?.filePath)return Promise.resolve(row?.blob&&row?.url?row:null);
 const binding=snoteMediaBindings.get(row);if(!snoteMediaBindingCurrent(row,binding))return Promise.resolve(null);
 if(thumbnail?row.thumbnailUrl:row.blob&&row.url)return Promise.resolve(row);
 // A pending thumbnail must never satisfy an explicit full-size request.
 const key=thumbnail?binding:row,prior=snoteMediaPending.get(key);
 if(prior?.binding===binding&&!prior.cancelled){if(target)prior.targets.set(target.image,target);else prior.explicit=true;return prior.promise;}
 let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
 const entry={key,row,binding,thumbnail,promise,resolve,reject,explicit:!target,targets:new Map(target?[[target.image,target]]:[]),cancelled:false,timer:null};
 snoteMediaPending.set(key,entry);snoteMediaQueue.push(entry);snoteMediaPump();return promise;
}
function snoteMediaRevoke(row){
 for(const key of ['url','thumbnailUrl']){
  const url=row?.[key];if(!url)continue;
  try{URL.revokeObjectURL(url);}catch{}
  mediaObjectUrls=mediaObjectUrls.filter(value=>value!==url);modelPhotoUrls=modelPhotoUrls.filter(value=>value!==url);
  delete row[key];
 }
 if(row)delete row.blob;
}
function snoteMediaFingerprint(row){return JSON.stringify([row.id,row.carId,row.ownerId,row.filePath,row.group,row.filename,row.createdAt,row.keySuffix]);}
const snoteMediaObserved=new WeakSet();let snoteMediaObserver=null;
function snoteMediaObserve(root=document,refresh=false){
 if(!snoteMediaObserver&&typeof IntersectionObserver==='function')snoteMediaObserver=new IntersectionObserver(entries=>{for(const entry of entries){const image=entry.target;if(!image.isConnected){snoteMediaObserver.unobserve(image);snoteMediaObserved.delete(image);continue;}if(entry.isIntersecting&&image.dataset.snoteMediaState!=='loading')void snoteMediaLoadImage(image);}});
 const images=[...(root.matches?.('img[data-snote-media-lazy]')?[root]:[]),...root.querySelectorAll('img[data-snote-media-lazy]')];
 for(const image of images){if(snoteMediaObserved.has(image)&&!refresh)continue;snoteMediaObserved.add(image);if(snoteMediaObserver){if(refresh)snoteMediaObserver.unobserve(image);snoteMediaObserver.observe(image);}else if(image.getClientRects().length)void snoteMediaLoadImage(image);}
}
async function snoteMediaLoadImage(image){
 const id=image.dataset.snoteMediaLazy,owner=image.dataset.snoteMediaOwner,matches=Object.values(mediaByCar).flat().filter(row=>String(row.id)===id&&row.ownerId===owner);if(matches.length!==1||!image.isConnected||!image.getClientRects().length)return;
 const row=matches[0],binding=snoteMediaBindings.get(row),target={image,page:route};image.dataset.snoteMediaState='loading';
 const listPhoto=image.hasAttribute('data-snote-list-thumbnail')&&row.group==='photos'&&row.thumbnailReady;
 try{
  let result=null;
  if(listPhoto&&!binding?.thumbnailFailed){
   result=await snoteMediaEnsure(row,target,true).catch(()=>null);
   if(!result&&snoteMediaTargetCurrent(target)&&snoteMediaBindingCurrent(row,binding))binding.thumbnailFailed=true;
  }
  if(!result&&(!listPhoto||snoteMediaTargetCurrent(target)))result=await snoteMediaEnsure(row,target);
  if(!result||!snoteMediaTargetCurrent(target)){if(image.isConnected&&snoteMediaBindingCurrent(row,binding))image.dataset.snoteMediaState='waiting';return;}
  if(!image.isConnected||!snoteMediaBindingCurrent(row,binding)||image.dataset.snoteMediaLazy!==id||image.dataset.snoteMediaOwner!==owner)return;
  if(image.hasAttribute('data-snote-list-thumbnail')&&row.group==='photos')snoteQueueVehicleThumbnail(row,binding);
  image.src=(listPhoto&&result.thumbnailUrl)||result.url;image.dataset.snoteMediaState='ready';snoteMediaObserver?.unobserve(image);
 }
 catch(_){if(image.isConnected&&snoteMediaBindingCurrent(row,binding)){image.dataset.snoteMediaState='error';image.title='사진을 불러오지 못했습니다. 눌러서 다시 시도해 주세요.';}}
}
window.snoteMediaDemand=Object.freeze({ensure:row=>snoteMediaEnsure(row),observe:snoteMediaObserve});
for(const id of ['list-table','list-mobile','photo-grid','doc-grid']){const root=byId(id);if(root){new MutationObserver(records=>{for(const record of records)for(const removed of record.removedNodes){const images=[...(removed.matches?.('img[data-snote-media-lazy]')?[removed]:[]),...(removed.querySelectorAll?.('img[data-snote-media-lazy]')||[])];for(const image of images)if(!image.isConnected){snoteMediaObserver?.unobserve(image);snoteMediaObserved.delete(image);}}snoteMediaObserve(root);}).observe(root,{childList:true,subtree:true});snoteMediaObserve(root);}}
let snoteMediaObserveScheduled=false;
function snoteMediaObserveVisible(){if(snoteMediaObserveScheduled)return;snoteMediaObserveScheduled=true;requestAnimationFrame(()=>{snoteMediaObserveScheduled=false;snoteMediaObserve(document,true);});}
const snoteMediaVisibilityObserver=new MutationObserver(snoteMediaObserveVisible);
for(const root of [document.querySelector('main.content'),byId('vehicle-overlay')])if(root)snoteMediaVisibilityObserver.observe(root,{attributes:true,attributeFilter:['data-route-transition','class','style','hidden','aria-hidden']});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)snoteMediaObserveVisible();});
function snoteResetLoginMedia(){
 snote315StopLiveSync();
 ++snoteServerMediaEpoch;++snoteServerModelEpoch;
 snoteMediaCancelPending();
 if(zoomRecordId)void closeZoom({restoreFocus:false});
 snote238RegistrationReset();
 snote174VehicleDocumentSnapshot=null;
 for(const url of [...mediaObjectUrls,...modelPhotoUrls])try{URL.revokeObjectURL(url)}catch{}
 mediaObjectUrls=[];modelPhotoUrls=[];mediaByCar={};modelPhotos=[];snoteMediaCancelPending();
}
function snoteMediaScope(){return {client:S.client,user:S.user,actor:currentUser,role:currentUser?.role,companyId:S.company?.id,epoch:snote220CatalogEpoch};}
function snoteMediaCurrent(base){return !!base.client&&!!base.user&&!!base.actor&&base.actor.username===ownerAlias(base.user.id)&&!!base.companyId&&S.client===base.client&&S.user===base.user&&currentUser===base.actor&&currentUser.role===base.role&&['dealer','admin','accountant'].includes(base.role)&&S.members.some(member=>member.user_id===base.user.id&&member.company_id===base.companyId&&member.active===true&&member.role===base.role)&&S.company?.id===base.companyId&&snote220CatalogEpoch===base.epoch;}
// Review only. Use the active company administrator's RLS-filtered session.
// Neither object paths nor document identifiers leave this closure.
(()=>{
 let base=null,records=[];
 function valid(scope=snoteMediaScope()){return location.origin==='https://s-note.kr'&&S.ready&&!S.loading&&scope?.role==='admin'&&snoteMediaCurrent(scope);}
 function check(scope){if(!scope||scope!==base||!valid(scope))throw snoteMediaScopeError();}
 window.addEventListener('snote:auth-reset',()=>{records=[];base=null;window.SnoteRegistrationAudit?.reset();});
 window.SnoteRegistrationAuditBridge=Object.freeze({
  valid:()=>valid(),
  finish(){records=[];},
  release(){base=null;records=[];},
  // Consent screen needs a count only. No object keys or originals here.
  async count(){
   const scope=base=snoteMediaScope();records=[];check(scope);
   const result=await scope.client.from('zc_media').select('id',{head:true,count:'exact'})
    .eq('company_id',scope.companyId).eq('group_name','registration');
   check(scope);
   if(result.error||!Number.isSafeInteger(result.count)||result.count<0)throw snoteMediaScopeError();
   return result.count;
  },
  current:()=>!!base&&valid(base),
  async list(){
   const scope=base=snoteMediaScope();records=[];check(scope);
   const response=await scope.client.from('zc_media').select('owner_id,car_id,file_path,mime_type',{count:'exact'})
    .eq('company_id',scope.companyId).eq('group_name','registration').order('id',{ascending:true});
   check(scope);
   if(response.error||!Array.isArray(response.data)||response.count!==response.data.length)throw Error('등록증 목록 전체를 확인할 수 없습니다.');
   records=response.data;
   return records.map((row,index)=>{
    const matches=cars.filter(c=>c.ownerId===ownerAlias(row.owner_id)&&String(c.id)===String(row.car_id));
    const car=matches.length===1?matches[0]:null;
    return {index,...window.SnoteRegistrationComparison.reference(car)};
   });
  },
  async image(index,{consent=false}={}){
   const scope=base;check(scope);
   if(consent!==true)throw Error('등록증을 읽으려면 먼저 동의하세요.');
   const row=Number.isInteger(index)&&records[index];
   if(!row||!['image/jpeg','image/webp','image/png'].includes(row.mime_type))throw Error('이미지를 확인해 주세요.');
   const response=await scope.client.storage.from(BUCKET).download(row.file_path);check(scope);
   if(response.error||!(response.data instanceof Blob))throw Error('등록증에 접근할 수 없습니다.');
   return response.data;
  },
  async recognize(blob,signal){
   const scope=base;check(scope);
   if(signal?.aborted||!window.SnoteRegistrationCrop?.consume(blob))throw Error('개인정보 제외를 먼저 확인해 주세요.');
   const timeout=AbortSignal.timeout(60000);
   const requestSignal=signal?AbortSignal.any([signal,timeout]):timeout;
   const fields=await snote334RecognizeVisionFields(blob,()=>base===scope&&valid(scope)&&!requestSignal.aborted,requestSignal,undefined,true);
   check(scope);
   const fallback={};
   for(const key of ['model','registrationFormat','manufactureYearMonth']){
    fallback[key]=window.SnoteRegistrationComparison.visionValue(key,fields[key]);
   }
   return {fields:fallback,taxEvidence:fields.taxEvidence,payloadZeroCandidate:fields.payloadZeroCandidate===true};
  }
 });
})();
function snoteMediaScopeError(){const error=new Error('로그인 또는 상사가 변경되었습니다.');error.code='CONTEXT_CHANGED';return error;}
async function snote315BoundedRead(query){
 const controller=new AbortController();let timer;
 const source=typeof query?.abortSignal==='function'?query.abortSignal(controller.signal):query;
 try{return await Promise.race([source,new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Object.assign(Error('서버 응답이 지연되고 있습니다. 잠시 후 다시 확인합니다.'),{code:'LIVE_READ_TIMEOUT'}));},12000);})]);}finally{clearTimeout(timer);}
}
// S2-07: a single read stops at the API row cap (Supabase default 1,000) even
// when the query asks for more. Read every page in a stable order instead and
// report the server's total so callers can tell a complete list from a cut one.
// buildQuery must return a fresh, ordered query on every call.
// Rows are told apart by their full scoped key (company, owner, id): two
// dealers can hold media with the same id, and both are real records.
function snoteRowScopedKey(row){if(!row||row.id===undefined||row.id===null)return null;return JSON.stringify([row.company_id??null,row.owner_id??null,row.id]);}
async function snoteReadAllRows(buildQuery,{pageSize=1000,maxRows=50000,keyOf=snoteRowScopedKey,isCurrent=null}={}){
 // A list is returned only when it is known to be whole. Anything else (a page
 // with no data, an early empty page, the safety limit reached, the total
 // changing mid-read, the account or company changing) is an error, so the
 // caller keeps the list it already has instead of showing a short one.
 const incomplete=reason=>({data:null,error:{message:'목록을 끝까지 읽지 못했습니다 ('+reason+')',code:'SNOTE_INCOMPLETE_READ',reason},count:null});
 const rows=[],seen=new Set();let total=null,from=0;
 for(;;){
  if(isCurrent&&!isCurrent())return incomplete('scope');
  if(from>=maxRows)return incomplete('limit');
  const r=await snote315BoundedRead(buildQuery().range(from,from+pageSize-1));
  if(r.error)return {data:null,error:r.error,count:null};
  if(isCurrent&&!isCurrent())return incomplete('scope');
  if(!Array.isArray(r.data))return incomplete('no-data');
  if(Number.isSafeInteger(r.count)){if(total===null)total=r.count;else if(r.count!==total)return incomplete('total-changed');}
  const page=r.data;
  for(const row of page){const key=keyOf(row);if(key!==undefined&&key!==null){if(seen.has(key))continue;seen.add(key);}rows.push(row);}
  if(!page.length){if(total!==null&&rows.length<total)return incomplete('early-end');break;}
  from+=page.length;
  if(total!==null){if(rows.length>=total)break;}else if(page.length<pageSize)break;
 }
 if(total!==null&&rows.length!==total)return incomplete('total-mismatch');
 return {data:rows,error:null,count:total};
}
let snote315MediaReadPending=null;
function serverMediaRefresh({afterPending=false}={}){
 const base=snoteMediaScope(),previous=snote315MediaReadPending;
 if(previous&&snoteMediaCurrent(previous.base))return afterPending?previous.task.then(()=>snoteMediaCurrent(base)?serverMediaRefresh():null):previous.task;
 const pending={base,task:null};snote315MediaReadPending=pending;
 pending.task=snote315ReadMedia(base).finally(()=>{if(snote315MediaReadPending===pending)snote315MediaReadPending=null;});return pending.task;
}
async function snote315ReadMedia(base){
 const request=++snoteServerMediaEpoch,next=Object.create(null),previous=Object.values(mediaByCar).flat(),cached=new Map(previous.filter(row=>snoteMediaCurrent(snoteMediaBindings.get(row)?.base||{})).map(row=>[snoteMediaFingerprint(row),row]));
 const current=()=>snoteMediaCurrent(base)&&request===snoteServerMediaEpoch;
 try{
  if(!current())throw snoteMediaScopeError();
  const countDocuments=true;
  const r=await snoteReadAllRows(()=>base.client.from('zc_media').select('*',countDocuments?{count:'exact'}:undefined).eq('company_id',base.companyId).order('owner_id',{ascending:true}).order('id',{ascending:true}),{isCurrent:current});if(!current())throw snoteMediaScopeError();if(r.error)throw r.error;
  const all=(r.data||[]).filter(m=>m.company_id===base.companyId&&!['modelPhoto','companyStamp','companyLogo','companyOfficeStamp'].includes(m.group_name)),documentSlots=new Map();
  for(const row of all)if(row.company_id===base.companyId&&typeof row.owner_id==='string'&&typeof row.car_id==='string'&&SNOTE174_DOCUMENT_GROUPS.has(row.group_name)){const key=ownerAlias(row.owner_id)+'\u0000'+row.car_id;if(!documentSlots.has(key))documentSlots.set(key,new Set());documentSlots.get(key).add(row.group_name);}
  for(const m of all){
   if(typeof m.owner_id!=='string'||typeof m.car_id!=='string'||typeof m.file_path!=='string')continue;
   const metadata={id:m.id,carId:m.car_id,ownerId:ownerAlias(m.owner_id),cloudOwnerId:m.owner_id,filePath:m.file_path,group:m.group_name,
    filename:m.original_name,createdAt:new Date(m.created_at).getTime(),thumbnailReady:m.group_name==='photos'?m.thumbnail_ready:undefined};
   const prior=cached.get(snoteMediaFingerprint(metadata));
   // Marking a derivative ready must not invalidate an open full-size viewer.
   const row=prior&&(!prior.thumbnailReady||metadata.thumbnailReady===true)?prior:metadata;
   if(row===metadata)snoteMediaBindings.set(row,{base,request,kind:'vehicle'});
   else row.thumbnailReady=metadata.thumbnailReady;
   (next[row.carId]||(next[row.carId]=[])).push(row);
  }
  if(!current())throw snoteMediaScopeError();const nextRows=Object.values(next).flat(),changed=previous.length!==nextRows.length||nextRows.some(row=>!previous.includes(row)),activeBefore=previous.filter(row=>row.carId===activeCarId),activeAfter=next[activeCarId]||[],activeChanged=activeBefore.length!==activeAfter.length||activeAfter.some(row=>!activeBefore.includes(row));mediaByCar=next;for(const row of previous)if(!(next[row.carId]||[]).includes(row))snoteMediaRevoke(row);snoteMediaCancelPending();
  const previousSnapshot=snote174VehicleDocumentSnapshot;
  snote174VehicleDocumentSnapshot={current:()=>snoteMediaCurrent(base),requestEpoch:request,complete:countDocuments&&Array.isArray(r.data)&&Number.isSafeInteger(r.count)&&r.count===r.data.length&&r.data.every(row=>row.company_id===base.companyId),documentRows:all.filter(row=>typeof row.car_id==='string'&&SNOTE174_DOCUMENT_GROUPS.has(row.group_name)).map(row=>({carId:row.car_id,group:row.group_name})),groups:new Map([...documentSlots].map(([key,present])=>[key,[...SNOTE174_DOCUMENT_GROUPS].filter(group=>present.has(group))]))};if(changed||!previousSnapshot||previousSnapshot.complete!==snote174VehicleDocumentSnapshot.complete){snote315PaintLiveChange(()=>{renderCars();window.dispatchEvent(new Event('snote:vehicle-documents-ready'));if(activeCarId&&activeChanged)snote315RefreshVehicleMedia();});}snoteMediaObserve(document,true);
 }finally{snoteMediaCancelPending();}
}
// Realtime messages invalidate scoped server reads; their payloads never become
// vehicle authority. A tab returning to the foreground keeps its current DOM.
let snote315Live=null;
function snote315RefreshVehicleMedia(){
 // Document/photo changes must not rebuild vehicle information or finance
 // inputs, including a dirty accountant draft and a shared read-only detail.
 if(window.SnoteSharedVehicleDetail?.active())return;
 const car=cars.find(row=>row.id===activeCarId);if(!car||!byId('vehicle-overlay')?.classList.contains('open')||!canManageCar(car))return;
 if(isAccountant()){void loadAccountingRegistrationPreview(car);return;}
 renderVehiclePhotos(car);renderDocTab();snoteRefreshVehiclePresentation();
}
function snote315PaintLiveChange(paint){
 const focused=document.activeElement,focusId=focused?.id,selection=typeof focused?.selectionStart==='number'?[focused.selectionStart,focused.selectionEnd,focused.selectionDirection]:null;
 const scrolling=[document.scrollingElement,...document.querySelectorAll('main.content,#vehicle-overlay,#vehicle-overlay .vehicle-modal,#vehicle-overlay .vehicle-detail-frame')].filter(Boolean).map(node=>({node,top:node.scrollTop,left:node.scrollLeft}));
 paint();
 for(const item of scrolling)if(item.node.isConnected){item.node.scrollTop=item.top;item.node.scrollLeft=item.left;}
 if(focusId&&focused!==document.activeElement){const next=byId(focusId);if(next?.isConnected&&!next.disabled&&!next.hidden){next.focus({preventScroll:true});if(selection&&typeof next.setSelectionRange==='function')try{next.setSelectionRange(...selection);}catch{}}}
}
function snote315LiveCurrent(state){return !!state&&snote315Live===state&&S.ready&&!S.loading&&snoteMediaCurrent(state.base);}
function snote315StopLiveSync(){
 const state=snote315Live;if(!state)return;snote315Live=null;clearTimeout(state.timer);clearInterval(state.poll);
 clearTimeout(state.wakeTimer);clearTimeout(state.wakeRetry);
 for(const channel of [state.channel,state.wakeChannel])if(channel)try{void state.base.client.removeChannel(channel);}catch{}
}
function snote315QueueLive(state,{datasets=false,media=false}={}){
 if(!snote315LiveCurrent(state)){if(snote315Live===state)snote315StopLiveSync();return;}
 state.datasets=state.datasets||datasets;state.media=state.media||media;
 if(document.hidden||navigator.onLine===false||state.task||state.timer)return;
 state.timer=setTimeout(()=>{state.timer=null;void snote315ReadLive(state);},120);
}
async function snote315ReadLive(state){
 if(!snote315LiveCurrent(state)||document.hidden||navigator.onLine===false||state.task)return;
 const datasets=state.datasets,media=state.media;state.datasets=false;state.media=false;
 state.task=Promise.allSettled([...(datasets?[snote315ReadVehicleDatasets(state)]:[]),...(media?[serverMediaRefresh()]:[])]);
 try{await state.task;}finally{state.task=null;if(snote315LiveCurrent(state)&&(state.datasets||state.media))snote315QueueLive(state);}
}
async function snote315ReadVehicleDatasets(state){
 if(!snote315LiveCurrent(state))return;
 const base=state.base,role=base.role,before=new Map(),cacheBefore=new Map(),revisionBefore=new Map(S.revisions),known=new Set(snoteCompanyOwnerRows().map(row=>row.user_id));
 for(let index=0;index<localStorage.length;index++){const key=localStorage.key(index);if(key?.startsWith('s-note-office-v12-cars-')||key?.startsWith('s-note-office-v12-covers-'))cacheBefore.set(key,localStorage.getItem(key));}
 for(const owner of known)for(const dataset of ['cars','covers']){const key=cloudKey(dataset,owner);before.set(key,{raw:localStorage.getItem(storageKey(dataset,ownerAlias(owner))),revision:S.revisions.get(key)});}
 let rows,owners=[];
 if(['admin','accountant'].includes(role)){
  const result=await snote315BoundedRead(base.client.rpc('snote_company_purchase_rows',{p_company:base.companyId}));
  if(!snote315LiveCurrent(state))return;if(result.error)throw result.error;
  const data=result.data;if(data?.companyId!==base.companyId||!Array.isArray(data.datasets)||!Array.isArray(data.owners))throw Error('INVALID_LIVE_RESPONSE');
  rows=data.datasets.map(row=>({...row,company_id:base.companyId,owner_id:row.ownerId}));owners=data.owners;
 }else{
  const result=await snote315BoundedRead(base.client.from('zc_datasets').select('company_id,dataset,owner_id,payload,revision').eq('company_id',base.companyId).eq('owner_id',base.user.id).in('dataset',['cars','covers']).limit(2000));
  if(!snote315LiveCurrent(state))return;if(result.error)throw result.error;rows=result.data;
 }
 if(!Array.isArray(rows)||rows.length>2000)throw Error('INVALID_LIVE_RESPONSE');
 const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)&&value!==NIL,keys=new Set();
 for(const row of rows){const key=cloudKey(row?.dataset,row?.owner_id);if(row?.company_id!==base.companyId||!['cars','covers'].includes(row.dataset)||!uuid(row.owner_id)||role==='dealer'&&row.owner_id!==base.user.id||!Number.isSafeInteger(row.revision)||row.revision<0||keys.has(key)||(row.dataset==='cars'?!Array.isArray(row.payload):!row.payload||typeof row.payload!=='object'||Array.isArray(row.payload)))throw Error('INVALID_LIVE_RESPONSE');keys.add(key);}
 // These are complete owner-scoped reads (a dealer has at most two dataset
 // rows; the company RPC returns the complete authorized inventory). Omitted
 // old rows are deletions, subject to exactly the same draft/write fences.
 for(const [key,snapshot]of before){const split=key.indexOf(':'),dataset=key.slice(0,split),owner=key.slice(split+1);if(!keys.has(key)&&(role!=='dealer'||owner===base.user.id)&&(snapshot.revision!==undefined||snapshot.raw!==null&&snapshot.raw!==defaultBody(dataset)))rows.push({company_id:base.companyId,dataset,owner_id:owner,payload:parsePayload(defaultBody(dataset)),revision:null,missing:true});}
 const ids=new Set(rows.filter(row=>!row.missing).map(row=>row.owner_id)),ownerRows=new Map();
 for(const owner of owners){if(!uuid(owner?.id)||!ids.has(owner.id)||ownerRows.has(owner.id))throw Error('INVALID_LIVE_RESPONSE');ownerRows.set(owner.id,{user_id:owner.id,company_id:base.companyId,display_name:String(owner.name||'').slice(0,120),active:owner.active===true,former:owner.memberExists===false});}
 if(!snote315LiveCurrent(state))return;
 let changed=false,ownersChanged=false;state.deferred=false;
 const active=cars.find(car=>car.id===activeCarId),dirtyOwner=typeof snoteVehicleHasChanges==='function'&&snoteVehicleHasChanges()?getOwnUuid(active?.ownerId):null;
 const currentCars=new Map(cars.map(car=>[String(car.ownerId)+'\u0000'+String(car.id),car]));
 for(const row of rows){
  const key=cloudKey(row.dataset,row.owner_id),storage=storageKey(row.dataset,ownerAlias(row.owner_id)),snapshot=before.get(key)||{raw:cacheBefore.get(storage)??null,revision:revisionBefore.get(key)},latestRevision=S.revisions.get(key);
  // An in-flight save, a dirty vehicle, or a changed cache retains its original
  // revision. Advancing it would let a later local write overwrite remote edits.
  if(S.queue.has(key)||cloudPendingWrites.has(key)||S.saving||S.conflict||dirtyOwner===row.owner_id||snoteVehicleSaveTask||snoteVehicleCloseTask||snoteVehicleUnconfirmedWrite||latestRevision!==snapshot.revision||localStorage.getItem(storage)!==snapshot.raw){state.deferred=true;continue;}
  if(row.missing){if(snapshot.raw!==defaultBody(row.dataset)){originalSet.call(localStorage,storage,defaultBody(row.dataset));cloudTabWrites.delete(key);changed=true;}if(S.revisions.has(key)){S.revisions.delete(key);changed=true;}continue;}
  if(Number.isSafeInteger(latestRevision)&&row.revision<latestRevision)continue;
  const payload=scrub(row.payload),prior=parsePayload(snapshot.raw),different=!cloudSamePayload(prior,payload);
  if(Number.isSafeInteger(latestRevision)&&row.revision===latestRevision&&different){state.deferred=true;continue;}
  if(different){originalSet.call(localStorage,storage,JSON.stringify(payload));cloudTabWrites.delete(key);changed=true;}
  // Another tab may already have replaced the shared browser cache while this
  // tab still holds the previous in-memory vehicles. A new revision reloads it.
  if(row.revision!==latestRevision)changed=true;
  S.revisions.set(key,row.revision);
  if(!known.has(row.owner_id)&&['admin','accountant'].includes(role)){S.companyOwners.set(row.owner_id,ownerRows.get(row.owner_id)||{user_id:row.owner_id,company_id:base.companyId,display_name:'',active:false,former:true});known.add(row.owner_id);ownersChanged=true;}
 }
 for(const[owner,member]of ownerRows)if(known.has(owner)&&!S.members.some(row=>row.user_id===owner&&row.company_id===base.companyId)&&!cloudSamePayload(S.companyOwners.get(owner),member)){S.companyOwners.set(owner,member);ownersChanged=true;}
 if(!changed&&!ownersChanged)return;
 snote315PaintLiveChange(()=>{
  loadCarsForUser();loadCovers();
  // Preserve unchanged object identities so an open detail draft and pending
  // document operations remain tied to the exact vehicle they started with.
  cars=cars.map(car=>{const previous=currentCars.get(String(car.ownerId)+'\u0000'+String(car.id));if(previous&&cloudSamePayload(previous,car)){const scope=S.carScopes.get(car);if(scope)S.carScopes.set(previous,scope);return previous;}return car;});
  buildStats();renderCars();
  const current=cars.find(car=>car.id===activeCarId);
  if(active&&current!==active){if(current){renderVehicle();snoteVehicleRememberDraft();}else if(typeof snoteVehicleCloseNow==='function')snoteVehicleCloseNow();}
  window.dispatchEvent(new CustomEvent('snote:company-cars-ready',{detail:{key:snoteCompanyPurchaseContext()?.key}}));
 });
}
// Personal changes carry no bodies or totals. Missing publication or a socket
// error must not interrupt the company inventory stream or disable fallback.
window.SnoteNotificationSignal=Object.freeze({
 connected:()=>snote315LiveCurrent(snote315Live)&&snote315Live.wakeConnected===true
});
function snoteQueueNotificationWake(state){
 if(!snote315LiveCurrent(state)||state.wakeTimer||document.hidden||navigator.onLine===false)return;
 state.wakeTimer=setTimeout(()=>{
  state.wakeTimer=null;
  if(snote315LiveCurrent(state)&&!document.hidden&&navigator.onLine!==false)
   window.dispatchEvent(new Event('snote:notification-wake'));
 },100);
}
// A terminal channel close needs a new subscription. Supabase automatically
// rejoins temporary errors and timeouts on the existing channel.
function snoteRetryNotifications(state){
 if(!snote315LiveCurrent(state)||state.wakeRetry)return;
 state.wakeRetry=setTimeout(()=>{
  state.wakeRetry=null;
  if(!snote315LiveCurrent(state)||state.wakeConnected)return;
  if(document.hidden||navigator.onLine===false){snoteRetryNotifications(state);return;}
  snoteWatchNotifications(state);
 },30000);
}
function snoteWatchNotifications(state){
 const {client,user}=state.base;
 if(typeof client.channel!=='function')return;
 try{
  const previous=state.wakeChannel;
  state.wakeChannel=null;
  if(previous)void client.removeChannel(previous);
  const channel=state.wakeChannel=client.channel('snote-notifications:'+user.id);
  for(const event of ['INSERT','UPDATE'])state.wakeChannel.on('postgres_changes',{
   event,schema:'public',table:'snote_notification_wake',filter:'user_id=eq.'+user.id
  },change=>{
   if(state.wakeChannel===channel&&change?.new?.user_id===user.id)snoteQueueNotificationWake(state);
  });
  channel.subscribe(status=>{
   if(state.wakeChannel!==channel||!snote315LiveCurrent(state))return;
   state.wakeConnected=status==='SUBSCRIBED';
   // Catch up even on the first join, including changes during login.
   if(state.wakeConnected)snoteQueueNotificationWake(state);
   else if(status==='CLOSED')snoteRetryNotifications(state);
  });
 }catch{state.wakeConnected=false;snoteRetryNotifications(state);}
}
function snote315StartLiveSync(){
 snote315StopLiveSync();const base=snoteMediaScope();if(!S.ready||!snoteMediaCurrent(base))return;
 const state={base,channel:null,timer:null,poll:null,task:null,datasets:false,media:false,connected:false,subscribed:false,deferred:false,wakeConnected:false,wakeTimer:null,wakeRetry:null,wakeChannel:null};snote315Live=state;
 snoteWatchNotifications(state);
 if(typeof base.client.channel==='function')try{
  state.channel=base.client.channel('snote-vehicles:'+base.companyId+':'+base.user.id)
   .on('postgres_changes',{event:'*',schema:'public',table:'zc_datasets',filter:'company_id=eq.'+base.companyId},()=>snote315QueueLive(state,{datasets:true}))
   .on('postgres_changes',{event:'*',schema:'public',table:'zc_media',filter:'company_id=eq.'+base.companyId},()=>snote315QueueLive(state,{media:true}))
   .subscribe(status=>{if(!snote315LiveCurrent(state))return;if(status==='SUBSCRIBED'){const reconnect=state.subscribed;state.subscribed=true;state.connected=true;if(reconnect)snote315QueueLive(state,{datasets:true,media:true});}else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status))state.connected=false;});
 }catch{state.connected=false;}
 // A bounded visible-page check also recovers missed websocket messages and
 // installations whose Realtime publication has not yet been configured.
 state.poll=setInterval(()=>{if(!snote315LiveCurrent(state)){if(snote315Live===state)snote315StopLiveSync();return;}if(!document.hidden)snote315QueueLive(state,{datasets:true,media:true});},20000);
}
function snote315RetryDeferred(){const state=snote315Live;if(state?.deferred&&!snoteVehicleHasChanges()&&!S.saving&&!S.conflict&&!S.queue.size)snote315QueueLive(state,{datasets:true});}
const snote315DetailObserver=new MutationObserver(snote315RetryDeferred);if(byId('vehicle-overlay'))snote315DetailObserver.observe(byId('vehicle-overlay'),{attributes:true,attributeFilter:['class','data-snote-history-dirty']});
window.addEventListener('snote:sales-data-changed',snote315RetryDeferred);
window.addEventListener('snote:auth-reset',snote315StopLiveSync);
window.addEventListener('pagehide',snote315StopLiveSync);
window.addEventListener('pageshow',event=>{if(event.persisted&&S.ready){snote315StartLiveSync();snote315QueueLive(snote315Live,{datasets:true,media:true});}});
window.addEventListener('online',()=>{if(snote315Live){snote315QueueLive(snote315Live,{datasets:true,media:true});snoteQueueNotificationWake(snote315Live);}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&snote315Live)snote315QueueLive(snote315Live,{datasets:true,media:true});});
refreshMedia=async function(){if(!S.ready&&!S.user)return prevRefresh();try{await serverMediaRefresh({afterPending:true})}catch(e){if(e?.code!=='CONTEXT_CHANGED')fail(e,'사진 조회')}};
updateDB=async function(records,removeIds=[]){
 if(!S.ready){if(removeIds.length||S.user||String(currentUser?.username||'').startsWith('cld_'))throw snoteRecycleError('RECYCLE_ONLINE_REQUIRED','사진·서류 삭제와 교체는 온라인 로그인 후 이용해 주세요.');return prevUpdate(records,removeIds);}
 if(!records.length&&!removeIds.length)return;
 await snoteRecycleWriteMedia(records,removeIds);
};


// Model/trim reference photos also live in private cloud Storage, not local IndexedDB.
const prevModelPhotos=refreshModelPhotos;
const prevSaveModel=saveReferencePhoto;
const prevImportModels=importModelPhotoBundle;
const prevRemoveModel=removeReferencePhoto;
async function modelPhotoRows(base=snoteMediaScope()){const {data,error}=await base.client.from('zc_media').select('*').eq('company_id',base.companyId).eq('owner_id',base.user.id).eq('group_name','modelPhoto').limit(400);if(!snoteMediaCurrent(base))throw snoteMediaScopeError();if(error)throw error;return data||[];}
refreshModelPhotos=async function(){if(!S.ready&&!S.user)return prevModelPhotos();
 const base=snoteMediaScope(),request=++snoteServerModelEpoch,next=[],previous=modelPhotos,cached=new Map(previous.filter(row=>snoteMediaCurrent(snoteMediaBindings.get(row)?.base||{})).map(row=>[snoteMediaFingerprint(row),row]));
 const current=()=>snoteMediaCurrent(base)&&request===snoteServerModelEpoch;
 try{
  if(!current())return false;const rows=await modelPhotoRows(base);if(!current())return false;
  for(const m of rows){if(m.company_id!==base.companyId||m.owner_id!==base.user.id||typeof m.meta?.keySuffix!=='string'||typeof m.file_path!=='string')continue;const metadata={id:m.id,key:base.actor.username+'|'+m.meta.keySuffix,keySuffix:m.meta.keySuffix,ownerId:base.actor.username,filePath:m.file_path,group:'modelPhoto',filename:m.original_name,createdAt:new Date(m.created_at).getTime()},row=cached.get(snoteMediaFingerprint(metadata))||metadata;snoteMediaBindings.set(row,{base,request,kind:'model'});next.push(row);}
  if(!current())return false;modelPhotos=next;for(const row of previous)if(!next.includes(row))snoteMediaRevoke(row);return true;
 }catch(error){if(current())for(const row of previous)if(modelPhotos.includes(row)&&snoteMediaCurrent(snoteMediaBindings.get(row)?.base||{}))snoteMediaBindings.set(row,{base,request,kind:'model'});throw error;}
 finally{snoteMediaCancelPending();}
};
async function storeModelPhoto(file,suffix){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10485760)throw Error('JPG/PNG/WEBP 최대 10MB 사진만 등록할 수 있습니다.');
 const raw=new TextEncoder().encode(suffix),digest=await crypto.subtle.digest('SHA-256',raw);
 const id='model-'+Array.from(new Uint8Array(digest).slice(0,16)).map(n=>n.toString(16).padStart(2,'0')).join('');
 const previous=(await modelPhotoRows()).find(m=>m.id===id);
 if(previous){let r=await S.client.storage.from(BUCKET).remove([previous.file_path]);if(r.error)throw r.error;
  let d=await S.client.from('zc_media').delete().eq('company_id',S.company.id).eq('owner_id',S.user.id).eq('id',id);if(d.error)throw d.error;
 }
 const ext=file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg';
 const path=[S.company.id,S.user.id,'models',id+'.'+ext].join('/');
 let r=await S.client.storage.from(BUCKET).upload(path,file,{contentType:file.type,upsert:false});if(r.error)throw r.error;
 let d=await S.client.from('zc_media').insert({company_id:S.company.id,owner_id:S.user.id,id,car_id:'model-ref',file_path:path,original_name:file.name,mime_type:file.type,file_size:file.size,group_name:'modelPhoto',meta:{keySuffix:suffix}});
 if(d.error){await S.client.storage.from(BUCKET).remove([path]);throw d.error;}
}
saveReferencePhoto=async function(e){if(!S.ready)return prevSaveModel(e);
 const f=e.target.files?.[0];e.target.value='';const car=cars.find(c=>c.id===activeCarId&&canManageCar(c));if(!f||!car)return;
 const current=snote253MessageCurrent(()=>S.ready&&cars.includes(car)&&canManageCar(car));
 if(!await window.snoteConfirm('이 이미지를 해당 차종의 기본 참고사진으로 저장할까요?',{isCurrent:current})||!current())return;
 try{await storeModelPhoto(f,modelImageKey(car));await refreshModelPhotos();renderCars();renderVehicle();toast('참고사진을 클라우드에 저장했습니다.');}
 catch(ex){fail(ex,'참고사진 저장');toast(errMsg(ex))}
};
importModelPhotoBundle=async function(e){if(!S.ready)return prevImportModels(e);
 const files=[...(e.target.files||[])];e.target.value='';if(!files.length)return;
 if(files.length>100)return toast('한 번에 100장 이하로 선택하세요.');
 const client=S.client,user=S.user,company=S.company?.id,current=snote253MessageCurrent(()=>S.ready&&S.client===client&&S.user===user&&S.company?.id===company);
 if(!await window.snoteConfirm(files.length+'장의 모델 사진을 클라우드에 등록할까요?',{isCurrent:current})||!current())return;
 let success=0,failed=0;
 for(const f of files){if(!current())return;let stem=f.name.replace(/\.(jpg|jpeg|png|webp)$/i,''),parts=stem.split('__').map(v=>v.trim());
  if(![3,4].includes(parts.length)||parts.slice(0,3).some(v=>!v)){failed++;continue;}
  try{await storeModelPhoto(f,parts.map(x=>x.toLocaleLowerCase('ko')).join('|'));success++;}catch(ex){failed++;console.error('참고사진 등록 실패',f.name,ex)}
 }
 await refreshModelPhotos();renderCars();toast('클라우드 참고사진: 성공 '+success+'장, 실패 '+failed+'장');
};
removeReferencePhoto=async function(){if(!S.ready)return prevRemoveModel();
 const car=cars.find(x=>x.id===activeCarId),photo=car&&matchingModelPhoto(car);if(!photo)return;
 const current=snote253MessageCurrent(()=>S.ready&&cars.includes(car)&&canManageCar(car)&&matchingModelPhoto(car)===photo);
 if(!await window.snoteConfirm('이 차종의 기본 참고사진을 클라우드에서 삭제할까요?',{isCurrent:current})||!current())return;
 try{const rows=await modelPhotoRows(),m=rows.find(x=>x.meta?.keySuffix===photo.keySuffix);if(!m)return;
  let r=await S.client.storage.from(BUCKET).remove([m.file_path]);if(r.error)throw r.error;
  r=await S.client.from('zc_media').delete().eq('company_id',S.company.id).eq('owner_id',S.user.id).eq('id',m.id);if(r.error)throw r.error;
  await refreshModelPhotos();renderCars();renderVehicle();toast('참고사진을 서버에서 삭제했습니다.');
 }catch(e){fail(e,'참고사진 삭제')}
};

// Customer database is now authoritative; no browser IndexedDB customer fallback when connected.
const originalReadCar=zc72ReadCar,originalReadOwner=zc72ReadOwner,originalWriteCustomer=zc72Write,originalDeleteCustomer=zc72Delete;
const snote214CustomerQueues=new Map();
const snote214LoadedCustomers=new WeakSet();
const snote214CustomerVersions=new WeakMap();
const SNOTE_RECYCLE_ZERO='00000000-0000-0000-0000-000000000000';
window.snoteCustomerRestoreGeneration=record=>record&&snote214CustomerVersions.get(record)?.generation||SNOTE_RECYCLE_ZERO;
window.snoteCustomerUpdatedAt=record=>record&&snote214CustomerVersions.get(record)?.updatedAt||null;
window.snoteCopyCustomerVersion=(from,to)=>{const version=from&&snote214CustomerVersions.get(from);if(version&&to&&typeof to==='object')snote214CustomerVersions.set(to,version);return to;};
function snote214CustomerContext(owner){
 const uid=getOwnUuid(owner);
 if(!S.ready||!S.user||!S.client||!S.company||!currentUser||uid!==S.user.id||currentUser.username!==owner)throw Error('본인 담당 고객정보는 온라인 로그인 후 이용해 주세요.');
 return {owner,uid,companyId:S.company.id,user:S.user,actor:currentUser,client:S.client};
}
function snote214CheckCustomerContext(ctx){
 if(!S.ready||S.user!==ctx.user||currentUser!==ctx.actor||S.client!==ctx.client||S.company?.id!==ctx.companyId||getOwnUuid(ctx.owner)!==ctx.uid)throw Error('로그인 정보가 변경되었습니다. 현재 화면을 다시 열어 주세요.');
}
function snote214QueueCustomer(ctx,car,task){
 const key=JSON.stringify([ctx.companyId,ctx.uid,String(car)]),previous=snote214CustomerQueues.get(key)||Promise.resolve();
 const next=previous.catch(()=>{}).then(()=>{snote214CheckCustomerContext(ctx);return task();});
 snote214CustomerQueues.set(key,next);
 return next.finally(()=>{if(snote214CustomerQueues.get(key)===next)snote214CustomerQueues.delete(key);});
}
function snote214IdentityFailure(code){
 if(code==='UNAUTHORIZED')return '로그인이 만료되었습니다. 다시 로그인해 주세요.';
 if(code==='FORBIDDEN')return '본인 담당 차량의 고객정보만 이용할 수 있습니다.';
 if(code==='VALIDATION_ERROR')return '주민번호 13자리 또는 사업자번호 10자리를 확인해 주세요.';
 if(code==='SERVER_SETUP_REQUIRED'||code==='RRN_SETUP_REQUIRED')return '식별번호 서버 연결 설정을 확인한 뒤 다시 시도해 주세요. 입력한 내용은 유지됩니다.';
 if(code==='IDENTITY_DECRYPT_FAILED')return '저장된 식별번호를 복원하지 못했습니다. 서버 암호화 설정을 확인해 주세요.';
 return '식별번호 서버에 연결하지 못했습니다. 입력한 내용을 유지한 채 다시 시도해 주세요.';
}
async function snote214IdentityRequest(ctx,action,fields){
 snote214CheckCustomerContext(ctx);
 const session=await ctx.client.auth.getSession();snote214CheckCustomerContext(ctx);
 const token=session?.data?.session?.access_token;if(session?.error||!token)throw Error(snote214IdentityFailure('UNAUTHORIZED'));
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
 try{
  const response=await fetch('/api/customer-identity',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action,...fields}),signal:controller.signal});
  snote214CheckCustomerContext(ctx);let result;try{result=await response.json()}catch(_){result=null}snote214CheckCustomerContext(ctx);
  if(!response.ok||result?.ok!==true)throw Error(snote214IdentityFailure(result?.code));
  return result;
 }catch(error){snote214CheckCustomerContext(ctx);if(error?.name==='AbortError'||error instanceof TypeError)throw Error(snote214IdentityFailure('UPSTREAM_ERROR'));throw error;}
 finally{clearTimeout(timer);}
}
async function snote214ReadCustomerRow(ctx,car){
 snote214CheckCustomerContext(ctx);
 const result=await ctx.client.from('zc_customers').select('payload,has_rrn,updated_at,restore_generation').eq('company_id',ctx.companyId).eq('owner_id',ctx.uid).eq('car_id',String(car)).maybeSingle();
 snote214CheckCustomerContext(ctx);if(result.error)throw Error('고객정보를 확인하지 못했습니다. 연결 상태를 확인해 주세요.');return result.data;
}
async function snote214EncryptIdentity(ctx,car,value){
 if(!/^(?:\d{10}|\d{13})$/.test(value))throw Error(snote214IdentityFailure('VALIDATION_ERROR'));
 if(S.saving||S.queue.has('cars:'+ctx.uid)){const saved=await flush();snote214CheckCustomerContext(ctx);if(saved?.ok!==true||S.conflict)throw Error('차량 정보가 아직 서버에 저장되지 않았습니다. 저장 상태를 확인해 주세요.');}
 const result=await snote214IdentityRequest(ctx,'encrypt',{carId:String(car),value});snote214CheckCustomerContext(ctx);
 if(typeof result.identityCipher!=='string'||!/^smi1\.[a-f0-9]{24}\.(?:[a-f0-9]{52}|[a-f0-9]{58})$/.test(result.identityCipher))throw Error('식별번호 암호화 응답을 확인하지 못했습니다. 다시 시도해 주세요.');
 return result.identityCipher;
}
async function snote214SaveCustomer(ctx,car,incoming,pending,identityOnly=false,requireExisting=false,expectation={}){
 const latest=await snote214ReadCustomerRow(ctx,car);snote214CheckCustomerContext(ctx);
 if(!latest&&(identityOnly||requireExisting))throw Error('고객정보가 삭제되었거나 아직 저장되지 않았습니다. 고객정보를 먼저 저장해 주세요.');
 const generation=expectation.generation===undefined?(latest?.restore_generation||SNOTE_RECYCLE_ZERO):expectation.generation;
 if(typeof generation!=='string'||generation!==(latest?.restore_generation||SNOTE_RECYCLE_ZERO))throw snoteRecycleError('RECYCLE_CONFLICT','고객정보가 복원되거나 변경되었습니다. 현재 입력은 유지한 채 고객 화면을 다시 열어 주세요.');
 const updatedAt=expectation.updatedAt===undefined?(latest?.updated_at??null):expectation.updatedAt;
 if(!latest&&updatedAt!==null)throw snoteRecycleError('RECYCLE_CONFLICT','고객정보가 삭제되었거나 변경되었습니다. 최신 정보를 다시 확인해 주세요.');
 const encrypted=pending?await snote214EncryptIdentity(ctx,car,pending):null;snote214CheckCustomerContext(ctx);
 const payload=cleanCustomer(identityOnly?latest.payload:incoming);
 delete payload.identityCipher;
 if(Object.hasOwn(latest?.payload||{},'identityCipher'))payload.identityCipher=latest.payload.identityCipher;
 const originalKeys=['customerSignature','customerSignatureSignedAt','intakeSource'],receiptKeys=[...originalKeys,'receiptDetails'];
 // JSONB may reorder object keys. Compare the immutable original and receipt by value.
 const metadata=(value,keys=receiptKeys)=>JSON.stringify(keys.map(key=>value?.[key]??null),(_key,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]])):item);
 const candidate=!identityOnly&&window.snoteIntakeSignatureForSave?.(incoming);
 const selectedSignature=candidate&&metadata(candidate)===metadata(incoming)&&
  (!Object.hasOwn(candidate,'jointOwnership')||candidate.jointOwnership===incoming.jointOwnership)?candidate:null;
 const selectedChanged=()=>Error('선택한 고객 접수 정보가 변경되었습니다. 판매 창에서 입력정보를 다시 불러온 뒤 저장해 주세요.');
 // A closed/reset/replaced selection cannot leave its receipt beside another original.
 // Explicit null still clears receipt fields for an ordinary manual customer edit.
 const claimsOriginal=originalKeys.some(key=>Object.hasOwn(incoming||{},key));
 if(!identityOnly&&!selectedSignature&&(claimsOriginal&&metadata(incoming,originalKeys)!==metadata(latest?.payload,originalKeys)||incoming?.receiptDetails!=null&&metadata(incoming,['receiptDetails'])!==metadata(latest?.payload,['receiptDetails'])))throw selectedChanged();
 if(!identityOnly&&Object.hasOwn(incoming||{},'jointOwnership')&&incoming.jointOwnership!==latest?.payload?.jointOwnership&&typeof selectedSignature?.jointOwnership!=='boolean')throw selectedChanged();
 for(const key of originalKeys)if(latest){if(Object.hasOwn(latest.payload||{},key))payload[key]=latest.payload[key];else delete payload[key];}
 // An omitted legacy choice cannot clear a saved selection or imply false.
 if(Object.hasOwn(latest?.payload||{},'jointOwnership'))payload.jointOwnership=latest.payload.jointOwnership;else delete payload.jointOwnership;
 if(selectedSignature)Object.assign(payload,selectedSignature);
 else if(!identityOnly&&!Object.hasOwn(incoming||{},'receiptDetails')){if(Object.hasOwn(latest?.payload||{},'receiptDetails'))payload.receiptDetails=latest.payload.receiptDetails;else delete payload.receiptDetails;}
 if(encrypted)payload.identityCipher=encrypted;
 if(identityOnly)payload.updatedAt=Date.now();
 const base=snoteRecycleContext();if(!base||base.userId!==ctx.uid||base.companyId!==ctx.companyId)throw snoteRecycleError('RECYCLE_CONTEXT_CHANGED','로그인 또는 상사가 변경되었습니다. 현재 화면을 다시 열어 주세요.');
 const bound=await snoteRecyclePinnedSession(base);snote214CheckCustomerContext(ctx);
 if(selectedSignature&&metadata(window.snoteIntakeSignatureForSave?.(incoming),[...receiptKeys,'jointOwnership'])!==metadata(selectedSignature,[...receiptKeys,'jointOwnership']))throw selectedChanged();
 const result=await snoteRecyclePinnedPost(bound,'snote_customer_save',{p_company:ctx.companyId,p_owner:ctx.uid,p_car_id:String(car),p_expected_updated_at:updatedAt,p_expected_generation:generation,p_payload:payload,p_has_rrn:Boolean(payload.identityCipher||latest?.has_rrn)});snoteRecycleCheck(base);
 snote214CheckCustomerContext(ctx);if(result.error)throw snoteRecycleMapError(result.error);
 if(result.data?.ok!==true||typeof result.data.updatedAt!=='string'||!Number.isFinite(Date.parse(result.data.updatedAt))||result.data.restoreGeneration!==generation)throw Error('고객정보 저장 결과를 확인하지 못했습니다. 현재 입력을 유지한 채 다시 확인해 주세요.');
 showStatus('● 고객정보 서버 저장 완료');return {updatedAt:result.data.updatedAt,generation:result.data.restoreGeneration};
}
function snote214CustomerMarker(payload,hasRrn,updatedAt=null,generation=SNOTE_RECYCLE_ZERO){
 const record={...payload};
 if(Object.hasOwn(payload||{},'identityCipher'))record.rrnCipher={serverIdentity:true};else if(hasRrn)record.rrnCipher={server:true};
 snote214LoadedCustomers.add(record);
 snote214CustomerVersions.set(record,{updatedAt,generation:generation||SNOTE_RECYCLE_ZERO});
 return record;
}
zc72ReadCar=async function(owner,car){if(!S.ready){if(S.user||String(owner).startsWith('cld_'))throw Error('온라인 고객정보 연결을 확인한 뒤 다시 시도해 주세요.');return originalReadCar(owner,car);}
 const ctx=snote214CustomerContext(owner),data=await snote214ReadCustomerRow(ctx,car);
 return data?snote214CustomerMarker(data.payload,data.has_rrn,data.updated_at,data.restore_generation):null;
};
// Adopt a new customer generation only after importing that exact verified intake.
// A restored customer, stale form, or late response must never unlock an old draft.
window.snoteIntakeAdoptCustomerVersion=async function({car,requestId,isCurrent}={}){
 if(!car||typeof requestId!=='string'||typeof isCurrent!=='function'||!isCurrent()||!currentUser||zc72SaleLoading)return false;
 const actor=currentUser,view=snote214SaleView,carId=zc72SaleCarId,signature=snote214SaleSignature(),company=S.company;
 if(String(car.id)!==String(carId)||snoteWorkCar(carId)!==car||snoteWorkActiveId()!==carId||$('zc72-sale-modal').hidden)return false;
 let ctx;try{ctx=snote214CustomerContext(actor.username);}catch{return false;}
 const current=()=>isCurrent()&&currentUser===actor&&S.company===company&&snote214SaleView===view&&zc72SaleCarId===carId&&
  snoteWorkCar(carId)===car&&snoteWorkActiveId()===carId&&!$('zc72-sale-modal').hidden&&!zc72SaleLoading&&snote214SaleSignature()===signature;
 try{
  const customer=await zc72ReadCar(actor.username,carId);snote214CheckCustomerContext(ctx);
  if(!current()||customer?.intakeSource?.requestId!==requestId)return false;
  const version=snote214CustomerVersions.get(customer);
  if(!version||typeof version.generation!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(version.generation)||
    typeof version.updatedAt!=='string'||!Number.isFinite(Date.parse(version.updatedAt)))return false;
  const normalized=value=>String(value||'').trim().replace(/\s+/g,' ');
  if(normalized(customer.name)!==normalized($('zc72-name').value)||zc72Digits(customer.phone)!==zc72Digits($('zc72-phone').value))return false;
  snote214SaleRestoreGeneration=version.generation;
  return true;
 }catch{return false;}
};
zc72ReadOwner=async function(owner){if(!S.ready){if(S.user||String(owner).startsWith('cld_'))throw Error('온라인 고객정보 연결을 확인한 뒤 다시 시도해 주세요.');return originalReadOwner(owner);}
 const ctx=snote214CustomerContext(owner);
 const {data,error,count}=await ctx.client.from('zc_customers').select('payload,has_rrn,updated_at,restore_generation',{count:'exact'}).eq('company_id',ctx.companyId).eq('owner_id',ctx.uid).limit(2000);
 snote214CheckCustomerContext(ctx);if(error)throw Error('고객 목록을 불러오지 못했습니다.');
 // S2-08: the row cap can cut this list silently. Tell the user when it did.
 if(Number.isSafeInteger(count)&&Array.isArray(data)&&count>data.length)window.snoteNotify?.('고객 '+count+'명 중 '+data.length+'명만 불러왔습니다. 관리자에게 알려 주세요.',{tone:'error',key:'customers-truncated',returnFocus:false});return (data||[]).map(r=>snote214CustomerMarker(r.payload,r.has_rrn,r.updated_at,r.restore_generation));
};
zc72Write=async function(record,options={}){if(!S.ready){if(S.user||String(record?.ownerId).startsWith('cld_')||record?.rrnCipher?.serverPending||record?.rrnCipher?.serverIdentity||Object.hasOwn(record||{},'identityCipher'))throw Error('온라인 고객정보 연결을 확인한 뒤 다시 저장해 주세요.');return originalWriteCustomer(record);}
 if(!record?.carId)throw Error('차량 연결 정보가 없습니다');
 const ctx=snote214CustomerContext(record.ownerId),incoming=structuredClone(record),pending=record?.rrnCipher?.serverPending||'',requireExisting=options.requireExisting===true||snote214LoadedCustomers.has(record);
 const version=snote214CustomerVersions.get(record),expectation={generation:Object.hasOwn(options,'expectedRestoreGeneration')?options.expectedRestoreGeneration:version?.generation||SNOTE_RECYCLE_ZERO};
 if(Object.hasOwn(options,'expectedUpdatedAt'))expectation.updatedAt=options.expectedUpdatedAt;else if(version)expectation.updatedAt=version.updatedAt;
 return snote214QueueCustomer(ctx,record.carId,async()=>{const saved=await snote214SaveCustomer(ctx,record.carId,incoming,pending,false,requireExisting,expectation);snote214CustomerVersions.set(record,saved);return saved;});
};
zc72Delete=async function(owner,car,options={}){if(!S.ready)throw snoteRecycleError('RECYCLE_ONLINE_REQUIRED','고객 삭제는 온라인 로그인 후 휴지통에서 복원할 수 있도록 처리합니다.');return snoteRecycleTrashCustomer(owner,car,options);};
const prevEncryptRrn=zc80EncryptRrn,prevDecryptRrn=zc80DecryptRrn;
zc80EncryptRrn=async function(raw){if(!S.user)return prevEncryptRrn(raw);
 if(!S.ready)throw Error('온라인 고객정보 연결을 확인한 뒤 다시 저장해 주세요.');
 const digits=String(raw||'').replace(/\D/g,'');
 if(!/^(?:\d{10}|\d{13})$/.test(digits))return null;
 return {serverPending:digits}; // only ephemeral memory; stripped from ordinary customer JSON.
};
zc80DecryptRrn=async function(record){if(!S.ready){const local=!!currentUser&&!String(currentUser.username).startsWith('cld_')&&!isAccountant()&&snote201CanUseLocal()&&(record?.ownerId===currentUser.username||record?.username===currentUser.username);return local?prevDecryptRrn(record):'';}
 const ctx=snote214CustomerContext(record.ownerId),car=String(record.carId);
 if(record?.rrnCipher?.serverIdentity||Object.hasOwn(record||{},'identityCipher')){
  const result=await snote214IdentityRequest(ctx,'read',{carId:car});
  if(result.value!==''&&(typeof result.value!=='string'||!/^(?:\d{10}|\d{13})$/.test(result.value)))throw Error('저장된 식별번호 응답을 확인하지 못했습니다.');
  return result.value?zc72RrnDisplay(result.value):'';
 }
 if(!record?.rrnCipher?.server)return '';
 const {data,error}=await ctx.client.rpc('zc_read_rrn',{p_company:ctx.companyId,p_owner:ctx.uid,p_car_id:car});snote214CheckCustomerContext(ctx);
 if(error)throw Error('기존 식별번호를 불러오지 못했습니다. 서버 저장 상태를 확인해 주세요.');return data?zc72RrnDisplay(String(data)):'';
};
zc80SaveRrnField=async function(owner,car,raw){
 if(!S.ready)return false;
 const digits=String(raw||'').replace(/\D/g,'');if(!/^(?:\d{10}|\d{13})$/.test(digits))return false;
 const ctx=snote214CustomerContext(owner);
 const expectation={};
 if(contractCarId!=null&&String(contractCarId)===String(car)&&$('contract-overlay').classList.contains('open'))expectation.generation=zc75TrackedContract?.restoreGeneration;
 else if(zc80ReceiptCarId!=null&&String(zc80ReceiptCarId)===String(car)&&!$('zc76-receipt-overlay').hidden)expectation.generation=snote214ReceiptRestoreGeneration;
 else if(zc72SaleCarId!=null&&String(zc72SaleCarId)===String(car)&&!$('zc72-sale-modal').hidden)expectation.generation=snote214SaleRestoreGeneration;
 await snote214QueueCustomer(ctx,car,()=>snote214SaveCustomer(ctx,car,null,digits,true,false,expectation));return true;
};
window.snote214ReadCustomerIdentities=async function(records){
 const actor=currentUser,values=new Map(),failed=new Set(),fresh=records.filter(record=>record.rrnCipher?.serverIdentity||Object.hasOwn(record,'identityCipher'));
 if(S.ready){
  const ctx=snote214CustomerContext(actor.username);
  for(let offset=0;offset<fresh.length;offset+=100){const group=fresh.slice(offset,offset+100),ids=group.map(record=>String(record.carId));
   try{const result=await snote214IdentityRequest(ctx,'read-many',{carIds:ids});if(!Array.isArray(result.identities))throw Error('Invalid identity response');
    for(const id of ids){const item=result.identities.find(value=>value?.carId===id);if(!item||typeof item.value!=='string'||(item.value!==''&&!/^(?:\d{10}|\d{13})$/.test(item.value)))failed.add(id);else values.set(id,item.value?zc72RrnDisplay(item.value):'');}
   }catch(_){snote214CheckCustomerContext(ctx);ids.forEach(id=>failed.add(id));}
  }
 }
 const legacy=records.filter(record=>record.rrnCipher&&!fresh.includes(record));let cursor=0;
 await Promise.all(Array.from({length:Math.min(4,legacy.length)},async()=>{while(cursor<legacy.length){const record=legacy[cursor++],id=String(record.carId);if(currentUser!==actor)throw Error('로그인 정보가 변경되었습니다.');try{values.set(id,await zc80DecryptRrn(record));}catch(_){failed.add(id);}if(currentUser!==actor)throw Error('로그인 정보가 변경되었습니다.');}}));
 return {values,failed};
};

// Company vehicle names use dedicated authenticated RPCs, separate from car snapshots.
let snote220CatalogEpoch=0,snote220CatalogModel=null;
function snote220CatalogError(code,message){return Object.assign(new Error(message),{code});}
function snote220CatalogContext(){
 if(!S.ready||S.loading||!S.client||!S.user||!S.company||!currentUser||currentUser.username!==ownerAlias(S.user.id))return null;
 const member=S.members.find(row=>row.user_id===S.user.id&&row.company_id===S.company.id&&row.active===true&&['admin','dealer','accountant'].includes(row.role));
 return member?{key:S.company.id+':'+S.user.id+':'+snote220CatalogEpoch,company_id:S.company.id,user_id:S.user.id,canWrite:member.role!=='accountant'}:null;
}
function snote220CheckCatalog(context){if(!context||snote220CatalogContext()?.key!==context.key)throw snote220CatalogError('CONTEXT_CHANGED','로그인 또는 상사가 변경되었습니다.');}
function snote220InvalidateCatalog(){snote316SocialReset({reason:'catalog'});snote220CatalogEpoch++;window.SnoteModelImages?.reset();S.companyOwners.clear();window.snoteResetPurchaseScope?.();window.snoteResetVehicleTaxonomy?.();if(byId('overlay')?.classList.contains('open'))closeAdd();}
function snote220MapCatalogError(error){
 const code=error?.code;
 if(['PGRST202','PGRST205','42P01','42883'].includes(code))return snote220CatalogError('SETUP_REQUIRED','상사 공용 차종 DB 설정이 필요합니다.');
 if(code==='42501')return snote220CatalogError('FORBIDDEN','차종 목록을 이용할 권한이 없습니다.');
 if(code==='22023')return snote220CatalogError('INVALID_DATA','차종 입력값을 확인해 주세요.');
 return snote220CatalogError('NETWORK','차종 목록의 서버 응답을 확인하지 못했습니다.');
}
async function snote220CatalogRpc(context,name,args={}){
 snote220CheckCatalog(context);const client=S.client;
 const result=await client.rpc(name,args);snote220CheckCatalog(context);
 if(result.error)throw snote220MapCatalogError(result.error);
 return result.data;
}
async function snote220ConfirmVehicle(context,carId,entry=null){
 snote220CheckCatalog(context);
 if(typeof carId!=='string'||!carId||carId.length>200)throw snote220CatalogError('INVALID_DATA','차량 식별자를 확인해 주세요.');
 const flushed=await flush();snote220CheckCatalog(context);
 if(flushed?.ok!==true)throw snote220CatalogError('CAR_NOT_SAVED','차량의 서버 저장을 먼저 확인해 주세요.');
 const result=await S.client.from('zc_datasets').select('payload').eq('company_id',context.company_id).eq('owner_id',context.user_id).eq('dataset','cars').maybeSingle();
 snote220CheckCatalog(context);
 if(result.error||!Array.isArray(result.data?.payload))throw snote220CatalogError('CAR_NOT_SAVED','차량의 서버 저장을 확인하지 못했습니다.');
 const matches=result.data.payload.filter(row=>row?.id===carId);
 if(matches.length!==1)throw snote220CatalogError('CAR_NOT_SAVED','서버에 저장된 차량을 확인해 주세요.');
 if(entry){
  if(!snote220CatalogModel)snote220CatalogModel=window.SnoteFeatures.module('taxonomyStore').catch(error=>{snote220CatalogModel=null;throw error;});
  const model=await snote220CatalogModel;snote220CheckCatalog(context);
  if(model.taxonomyIdentity(model.taxonomyEntryFromCar(matches[0]))!==model.taxonomyIdentity(entry))throw snote220CatalogError('CAR_NOT_SAVED','서버 차량의 분류와 저장할 목록이 다릅니다.');
 }
 return true;
}
window.snoteVehicleTaxonomyBridge={context:snote220CatalogContext,hasSession:()=>!!S.user||S.ready||S.busy,
 read:context=>snote220CatalogRpc(context,'snote_vehicle_taxonomy_list'),
 prices:(context,q)=>{
  if(!context?.canWrite||!snote220CatalogContext()?.canWrite)throw snote220CatalogError('FORBIDDEN','매입 권한을 확인해 주세요.');
  return snote220CatalogRpc(context,'snote_vehicle_price_lookup',{q});
 },
 regionStats:context=>{
  snote220CheckCatalog(context);
  if(!context.canWrite||!snote220CatalogContext()?.canWrite)throw snote220CatalogError('FORBIDDEN','매입 권한을 확인해 주세요.');
  return snote220CatalogRpc(context,'snote_registration_region_stats',{p_expected_company_id:context.company_id});
 },
 observeRegions:(context,{p_document_key,p_layout,p_car_id,p_regions})=>{
  snote220CheckCatalog(context);
  if(!context.canWrite||!snote220CatalogContext()?.canWrite)throw snote220CatalogError('FORBIDDEN','매입 권한을 확인해 주세요.');
  return snote220CatalogRpc(context,'snote_registration_region_observe',{p_document_key,p_layout,p_car_id,p_regions,p_expected_company_id:context.company_id});
 },
 format:async(context,args)=>{
  snote220CheckCatalog(context);
  if(!context.canWrite||!snote220CatalogContext()?.canWrite)throw snote220CatalogError('FORBIDDEN','매입 권한을 확인해 주세요.');
  let timer;
  try{
   return await Promise.race([
    snote220CatalogRpc(context,'snote_vehicle_format_compare',{...args,p_expected_company_id:context.company_id}),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(snote220CatalogError('NETWORK','형식 대조 시간이 초과되었습니다.')),4000);})
   ]);
  }finally{clearTimeout(timer);}
 },
 manifest:context=>snote220CatalogRpc(context,'snote_vehicle_catalog_manifest'),
 modelImages:(context,models)=>snote220CatalogRpc(context,'snote_vehicle_model_images',{p_models:models}),
 upsert:(context,entry)=>{snote220CheckCatalog(context);if(!context.canWrite)throw snote220CatalogError('FORBIDDEN','차종을 추가할 권한이 없습니다.');return snote220CatalogRpc(context,'snote_vehicle_taxonomy_upsert',{p_entry:entry,p_expected_company_id:context.company_id});},
 confirmVehicle:snote220ConfirmVehicle};

// Preferences belong to the signed-in dealer; each editor also has its own view fence.
function snoteCostPreferenceContext(view){
 const base=snote220CatalogContext();if(!base)return null;
 const member=S.members.find(row=>row.user_id===S.user.id&&row.company_id===S.company.id&&row.active===true&&row.role===currentUser.role);if(!member)return null;
 const registrationOpen=byId('overlay')?.classList.contains('open');
 if(view==null)view=registrationOpen?'new':'detail';if(!['new','detail'].includes(view))return null;
 if(view==='new')return registrationOpen?{...base,view,viewKey:base.key+':new:'+snote220RegistrationSession,actor:currentUser,client:S.client}:null;
 if(!activeCarId||!byId('vehicle-overlay')?.classList.contains('open'))return null;
 return {...base,view,viewKey:base.key+':detail:'+activeCarId+':'+snote224VehicleOpen,carId:activeCarId,actor:currentUser,client:S.client};
}
function snoteCostPreferenceCheck(context){const now=context&&snoteCostPreferenceContext(context.view);if(!now||!['key','view','viewKey','actor','client','canWrite'].every(key=>now[key]===context[key]))throw snote220CatalogError('CONTEXT_CHANGED','로그인 또는 입력 화면이 변경되었습니다.');}
async function snoteCostPreferenceRpc(context,name,args={}){
 snoteCostPreferenceCheck(context);const client=S.client,result=await client.rpc(name,args);snoteCostPreferenceCheck(context);
 if(result.error){if(result.error.code==='40001')throw snote220CatalogError('CONFLICT','다른 화면에서 설정이 변경되었습니다. 다시 불러온 뒤 저장해 주세요.');if(result.error.code==='42501')throw snote220CatalogError('FORBIDDEN','비용 항목을 설정할 권한이 없습니다. 로그인 상태를 확인해 주세요.');if(result.error.code==='22023')throw snote220CatalogError('INVALID_DATA','비용 항목의 이름과 표시 설정을 확인해 주세요.');throw snote220CatalogError('NETWORK','비용 항목 설정을 불러오거나 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.');}
 const data=result.data;if(!data||!Number.isSafeInteger(data.revision)||data.revision<0||!data.config)throw snote220CatalogError('NETWORK','설정 저장 응답을 확인하지 못했습니다.');return data;
}
window.snoteVehicleCostSettingsBridge={context:snoteCostPreferenceContext,
 load:context=>snoteCostPreferenceRpc(context,'snote_vehicle_cost_config_get'),
 save:(context,config,revision)=>{snoteCostPreferenceCheck(context);if(!context.canWrite)throw snote220CatalogError('FORBIDDEN','비용 항목을 설정할 권한이 없습니다.');return snoteCostPreferenceRpc(context,'snote_vehicle_cost_config_save',{p_expected_company_id:context.company_id,p_expected_user_id:context.user_id,p_config:config,p_expected_revision:revision});}
};

// Annual rates are personal financial preferences, independent of company limits.
let snoteDealerRatesEpoch=0,snoteDealerRatesModule=null,snoteDealerLenderCatalog=null;
function snoteDealerRatesContext(){
 if(!S.client||!S.user||!S.company||typeof S.user.id!=='string'||typeof S.company.id!=='string')return null;
 const members=S.members.filter(row=>row.user_id===S.user.id&&row.company_id===S.company.id&&row.active===true);
 if(members.length!==1||!['admin','dealer','accountant'].includes(members[0].role))return null;
 const member=members[0],alias=ownerAlias(S.user.id);
 if(S.ready&&(!currentUser||currentUser.username!==alias||currentUser.role!==member.role))return null;
 return {key:JSON.stringify([S.company.id,S.user.id,member.role,snoteDealerRatesEpoch]),companyId:S.company.id,userId:S.user.id,ownerAlias:alias,role:member.role,actor:S.user,client:S.client,canWrite:member.role!=='accountant'};
}
function snoteDealerRatesCurrent(base){const now=base&&snoteDealerRatesContext();return !!now&&['key','companyId','userId','ownerAlias','role','actor','client','canWrite'].every(key=>base[key]===now[key]);}
function snoteDealerCompanyLenderNames(){
 const context=snoteDealerRatesContext();
 if(snoteDealerLenderCatalog&&!snoteDealerRatesCurrent(snoteDealerLenderCatalog.context))snoteDealerLenderCatalog=null;
 if(!context)return S.user||S.company||String(currentUser?.username||'').startsWith('cld_')?[]:null;
 if(context.role!=='dealer')return null;
 return snoteDealerLenderCatalog&&snoteDealerRatesCurrent(snoteDealerLenderCatalog.context)?[...snoteDealerLenderCatalog.names]:[];
}
function snoteDealerRatesAssert(base,write=false){if(!snoteDealerRatesCurrent(base)||write&&(!base.canWrite||!S.ready||S.loading||S.busy))throw Object.assign(Error('현재 딜러의 로그인과 재고 이율 설정을 다시 확인해 주세요.'),{code:'CONTEXT_CHANGED'});}
async function snoteDealerRatesRpc(base,name,args={},write=false){
 snoteDealerRatesAssert(base,write);const result=await base.client.rpc(name,{p_expected_company_id:base.companyId,...args});snoteDealerRatesAssert(base,write);
 if(result.error){const code=result.error.code;throw Object.assign(Error(code==='40001'?'다른 창에서 이율이 변경되었습니다. 다시 불러온 뒤 저장해 주세요.':code==='42501'?'본인 계정의 재고 이율만 변경할 수 있습니다.':'재고 이율을 서버에서 확인하지 못했습니다. 다시 시도해 주세요.'),{code:code||'NETWORK'});}
 return result.data;
}
window.snoteDealerRatesBridge={context:snoteDealerRatesContext,current:snoteDealerRatesCurrent,companyLenderNames:snoteDealerCompanyLenderNames,
 load:base=>snoteDealerRatesRpc(base,'snote_dealer_finance_rates_list'),
 save:(base,rates,revision)=>snoteDealerRatesRpc(base,'snote_dealer_finance_rates_save',{p_expected_user_id:base.userId,p_rates:rates,p_expected_revision:revision},true),
 companyFor(car){const scope=car&&S.carScopes.get(car);if(scope&&scope.epoch===snote220CatalogEpoch&&scope.carId===String(car.id)&&ownerAlias(scope.ownerId)===car.ownerId)return scope.companyId;if(!car?.ownerId||car.ownerId===ownerAlias(S.user?.id||''))return S.company?.id;return undefined;}
};
function snoteResetDealerRates(){snoteDealerRatesEpoch++;snoteDealerLenderCatalog=null;window.SnoteDealerFinanceRates?.reset();}
function snoteAdoptDealerLenderCatalog(){
 INVENTORY_LENDERS=snote169CompanyLenderNames();
 if(!S.ready)return;
 const shared=window.SnoteSharedVehicleDetail?.active()===true;
 for(const [id,parent] of [['detail-inventory-lender','vehicle-overlay'],['new-inventory-lender','overlay'],['acct-edit-lender','vehicle-overlay']]){
  const select=byId(id);if(!select||!byId(parent)?.classList.contains('open')||shared&&id!=='new-inventory-lender')continue;
  const value=select.value,car=id==='new-inventory-lender'?null:cars.find(item=>item.id===activeCarId&&canManageCar(item));
  select.innerHTML=snote169LenderOptions(value,id==='new-inventory-lender'?'선택 안 함':'미지정',car?.inventoryLender);select.value=value;
 }
}
async function snoteLoadDealerRates({force=false}={}){
 if(!window.SnoteDealerFinanceRates){if(!snoteDealerRatesModule)snoteDealerRatesModule=import('./assets/dealer-finance-rates.js?v=2.320').catch(error=>{snoteDealerRatesModule=null;throw error;});await snoteDealerRatesModule;}
 const loaded=await window.SnoteDealerFinanceRates.refresh({force});if(loaded)snoteAdoptDealerLenderCatalog();return loaded;
}
document.addEventListener('snote:dealer-finance-rates-changed',event=>{
 if(event.detail?.source==='reset')snoteDealerLenderCatalog=null;
 // The authenticated own profile exposes registered company names without limits
 // or a personal-rate requirement. Only a confirmed current response replaces them.
 const context=snoteDealerRatesContext(),config=window.SnoteDealerFinanceRates?.config();
 if(context?.role==='dealer'&&event.detail?.ready===true&&event.detail.contextKey===context.key&&Array.isArray(config?.lenderNames))snoteDealerLenderCatalog={context,names:[...config.lenderNames]};
 snoteAdoptDealerLenderCatalog();
 if(!S.ready||!snoteDealerRatesContext())return;
 buildStats();renderCars();
 if(activeCarId&&byId('vehicle-overlay')?.classList.contains('open')&&window.SnoteSharedVehicleDetail?.active()!==true)updateDetailSummary();
 if(byId('overlay')?.classList.contains('open'))updateAddSummary();
 if(['finance','inventoryFinance','acctFinance'].includes(route))buildAlt();
});
window.addEventListener('snote-vehicle-sharing-updated',()=>{if(S.ready)void snoteLoadDealerRates({force:true}).catch(()=>{});});

// A personal screen lock; company/account authorization stays enforced independently.
let snoteFinanceLockEpoch=0;
function snoteFinanceLockContext(){
 if(!S.client||!S.user||!S.company||!currentUser||currentUser.username!==ownerAlias(S.user.id))return null;
 const member=S.members.find(m=>m.user_id===S.user.id&&m.company_id===S.company.id&&m.active===true&&m.role===currentUser.role&&['admin','dealer','accountant'].includes(m.role));
 if(!member)return null;
 return {key:JSON.stringify([S.company.id,S.user.id,member.role,snoteFinanceLockEpoch]),companyId:S.company.id,userId:S.user.id,username:currentUser.username,role:member.role,client:S.client};
}
function snoteFinanceLockCurrent(context){const now=snoteFinanceLockContext();return !!context&&!!now&&context.key===now.key&&context.client===now.client;}
function snoteFinanceLockAssert(context){if(!snoteFinanceLockCurrent(context))throw Object.assign(Error('로그인 또는 상사가 변경되었습니다.'),{code:'CONTEXT_CHANGED'});}
async function snoteFinanceLockRpc(context,name,args={}){
 snoteFinanceLockAssert(context);const result=await context.client.rpc(name,args);snoteFinanceLockAssert(context);
 if(result.error){const code=result.error.code;throw Object.assign(Error(code==='40001'?'다른 화면에서 잠금 설정이 변경되었습니다. 다시 불러와 주세요.':code==='42501'?'본인 계정의 잠금 설정만 변경할 수 있습니다.':'잠금 설정의 서버 응답을 확인하지 못했습니다. 다시 시도해 주세요.'),{code:code||'NETWORK'});}
 const data=result.data;if(typeof data?.enabled!=='boolean'||!Number.isSafeInteger(data.revision)||data.revision<0)throw Error('잠금 설정의 저장 결과를 확인하지 못했습니다.');return data;
}
// This editable account preference controls display only; it never grants finance access.
const SNOTE_DASHBOARD_MARGIN_METADATA='snote_dashboard_margin_hidden';
function snoteDashboardDisplayContext(){const context=snoteFinanceLockContext();return context&&['admin','dealer'].includes(context.role)?context:null;}
function snoteDashboardDisplayCurrent(context){const now=snoteDashboardDisplayContext();return !!context&&!!now&&snoteFinanceLockCurrent(context)&&['key','companyId','userId','username','role','client'].every(field=>context[field]===now[field]);}
function snoteDashboardDisplayAssert(context,write=false){if(!snoteDashboardDisplayCurrent(context)||write&&!S.ready)throw Object.assign(Error('현재 계정의 표시 설정을 확인해 주세요.'),{code:'CONTEXT_CHANGED'});}
function snoteDashboardDisplayValue(context,user){
 snoteDashboardDisplayAssert(context);if(user?.id!==context.userId)throw Error('본인 계정 인증을 확인해 주세요.');
 const value=user.user_metadata?.[SNOTE_DASHBOARD_MARGIN_METADATA];if(value!==undefined&&typeof value!=='boolean')throw Error('표시 설정의 저장 값을 확인하지 못했습니다.');
 return {hidden:value===true};
}
// Inactivity is a per-account browser preference, separate from authorization and finance locks.
const SNOTE_IDLE_METADATA='snote_idle_timeout_minutes';
const snoteIdleAuthAdapters=new WeakMap(),snoteIdleVerifiedSessions=new WeakMap();
let snoteIdleExpiring=null;
function snoteIdleSessionId(session){return window.SnoteIdleAuthStorage.identity(JSON.stringify(session||{}))?.sessionId||null;}
function snoteIdleContext(){const ctx=snoteFinanceLockContext();if(!ctx)return null;const conf=S.rpcConfig;if(conf?.client!==ctx.client)return null;const cached=snoteIdleVerifiedSessions.get(ctx.client);return {...ctx,project:new URL(conf.url).origin,ready:S.ready===true,sessionId:cached?.userId===ctx.userId?cached.sessionId:null};}
function snoteIdleCurrent(context){const now=snoteIdleContext();return !!context&&!!now&&['key','project','userId','companyId','username','role','client'].every(key=>context[key]===now[key]);}
function snoteIdleAssert(context,ready=false){if(!snoteIdleCurrent(context)||(ready&&!S.ready))throw Object.assign(Error('로그인 또는 상사가 변경되었습니다.'),{code:'CONTEXT_CHANGED'});}
function snoteIdleMinutes(value){return [5,10,15,30,60].includes(value)?value:30;}
function snoteIdleVeil(context){const veil=document.createElement('div');veil.id='snote-idle-veil';veil.setAttribute('role','status');veil.setAttribute('aria-live','polite');veil.textContent='개인정보 보호를 위해 로그아웃하고 있습니다…';Object.assign(veil.style,{position:'fixed',inset:'0',zIndex:'2147483647',background:'#f7f9fc',display:'grid',placeItems:'center',color:'#526174',fontSize:'15px'});document.body.appendChild(veil);document.body.classList.add('snote-idle-locking');for(const dialog of document.querySelectorAll('dialog[open]'))try{dialog.close();}catch(_){}const app=byId('snote-app');if(app)app.inert=true;return {veil,app};}
function snoteIdleClearPrivateUi(){
 snoteResetLoginMedia();
 const call=fn=>{try{fn();}catch(_){}};
 call(()=>window.snoteResetDealerScheduler?.());
 call(()=>window.SnoteMessages?.clear());
 call(()=>window.SnoteAccessTracker?.stop());call(()=>snote222ResetContractSession());
 call(()=>window.snoteProfileEditor?.close({force:true,immediate:true}));call(()=>snoteProfileResetAssets());
 call(()=>snote221ResetIncome());call(()=>snote220InvalidateCatalog());call(()=>snote216ResetMonthly());
 call(()=>window.SnoteDocumentImage?.cancel?.());call(()=>window.SnotePurchaseConfirmationEntry?.reset?.());call(()=>window.snoteResetWorkspaceUi?.());call(()=>window.snoteResetDocumentMms?.());call(()=>window.snoteResetCalculator?.());call(()=>window.snoteResetVehicleTaxonomy?.());
 call(()=>window.SnoteTutorial?.close(false,false));call(()=>window.SnoteChatbot?.reset());
 call(()=>closeSaleProgress());call(()=>snoteVehicleCloseNow());call(()=>closeAutoRegistration());call(()=>closeAdd());call(()=>closeQuotePreview());
 call(()=>window.snote250ReceiptSignature?.clear?.());call(()=>window.snote215ReceiptSignature?.(null));
 for(const id of ['contract-overlay','quote-overlay','zc76-receipt-overlay','zc72-sale-modal','vehicle-overlay','overlay']){const host=byId(id);if(!host)continue;host.classList.remove('open');host.setAttribute('aria-hidden','true');if(id==='zc76-receipt-overlay'||id==='zc72-sale-modal')host.hidden=true;for(const el of host.querySelectorAll('input,textarea')){if(el.type!=='button'&&el.type!=='submit'){el.value='';if(el.type==='checkbox')el.checked=false;}}for(const el of host.querySelectorAll('img'))el.removeAttribute('src');}
 for(const dialog of document.querySelectorAll('dialog[open]'))call(()=>dialog.close());
 for(const id of ['alt-content','list-table','list-mobile','list-pagination','stats','dashboard-analytics'])byId(id)?.replaceChildren();byId('vehicle-title')?.replaceChildren();for(const id of ['profile-name','profile-role','mobile-drawer-name','mobile-drawer-role','zc86-account','zc86-company-name'])byId(id)?.replaceChildren();byId('profile-name')?.removeAttribute('title');if(byId('list-query'))byId('list-query').value='';
 cars=[];covers={};mediaByCar={};modelPhotos=[];
 call(()=>modelPhotoUrls.forEach(url=>URL.revokeObjectURL(url)));modelPhotoUrls=[];call(()=>mediaObjectUrls.forEach(url=>URL.revokeObjectURL(url)));mediaObjectUrls=[];
 call(()=>zc80DismissUnlock(false));call(()=>zc80SensitiveLock());call(()=>closeDashboardGate());zcDashboardGateGranted=false;zcDashboardUnlocked=false;
 call(()=>window.SnoteFinanceLock?.reset());call(()=>window.SnoteDashboardDisplay?.reset());call(()=>window.SnoteVehicleCostSettings?.reset());call(()=>snoteResetDealerRates());
 call(()=>snoteResetWorkspaceNavigation());call(()=>closeMobileDrawer());
}
async function snoteIdleExpire(context,{sessionId,reason,preserveNewSession=false}={}){
 if(!context){if(!currentUser)return;const shield=snoteIdleVeil(null);window.SnoteMessages?.clear();currentUser=null;snoteIdleClearPrivateUi();sessionStorage.removeItem('snote-idle:v1:local-session:'+encodeURIComponent(window.SnoteIdleSession?.inspect()?.contextKey?.replace(/^local:/,'')||''));sessionStorage.removeItem('s-note-office-v12-session');window.SnoteIdleSession?.reset();byId('auth-shell')?.classList.remove('hidden');byId('login-id').value='';byId('login-pw').value='';showAuthMode('login');if(shield.app){shield.app.inert=true;shield.app.setAttribute('aria-hidden','true');}shield.veil.remove();document.body.classList.remove('snote-idle-locking');return;}
 if(!snoteIdleCurrent(context)||!S.ready||snoteIdleExpiring)return;
 snote352ClearOAuthReturn();
 const cached=snoteIdleVerifiedSessions.get(context.client);if(!cached||cached.userId!==context.userId||cached.sessionId!==sessionId)return;
 const adapter=snoteIdleAuthAdapters.get(context.client)||window.SnoteIdleAuthStorage.create({project:context.project,base:snote95AuthStore,local:localStorage,session:sessionStorage});adapter.beginExpiry?.({userId:context.userId,sessionId});
 const operation={context,sessionId};snoteIdleExpiring=operation;const shield=snoteIdleVeil(context),scope={client:S.client,user:S.user,company:S.company.id,epoch:cloudWriteEpoch};
 const still=()=>snoteIdleCurrent(context)&&S.user===scope.user;
 let recovered=false;
 try{localStorage.setItem(window.SnoteIdleSession.storageKeys(context.project,context.userId,sessionId).expired,JSON.stringify({version:1,project:context.project,userId:context.userId,sessionId,at:Date.now()}));}catch(_){}
 try{
  clearTimeout(S.timer);
  // The UI is already opaque/inert. A hung request cannot defer local logout indefinitely.
  if(!preserveNewSession)await Promise.race([flush(),new Promise(resolve=>setTimeout(resolve,5000))]);
  if(!still())return;
  if(S.queue.size||cloudPendingWrites.size||S.saving)try{recovered=await snoteIdleCaptureRecovery(scope);}catch(error){console.error('미확인 저장 복구 표시를 기록하지 못했습니다.',error?.message);}
  if(!still())return;
  const conf=S.rpcConfig,latest=snoteIdleVerifiedSessions.get(context.client);
  const changed=preserveNewSession||latest?.sessionId!==sessionId||adapter.hasDifferentSession?.({userId:context.userId,sessionId});
  S.ready=false;snote315StopLiveSync();cloudWriteEpoch++;snoteFinanceLockEpoch++;clearTimeout(S.timer);S.authPassword=null;
  try{context.client.auth.stopAutoRefresh?.();}catch(_){}
  adapter?.revoke({userId:context.userId,sessionId},{preserve:changed});
  if(!changed){try{localStorage.removeItem(snote95RememberKey);}catch(_){}const remember=byId('snote95-remember');if(remember)remember.checked=false;}
  S.client=null;S.rpcConfig=null;authInitPromise=null;cloudFlushTask=null;S.saving=false;S.user=null;S.company=null;S.members=[];S.companyOwners.clear();S.queue.clear();S.revisions.clear();S.conflict=false;cloudPendingWrites.clear();window.SnoteMessages?.clear();currentUser=null;
  window.SnoteIdleSession?.reset();snoteIdleClearPrivateUi();try{sessionStorage.removeItem('s-note-office-v12-session');}catch(_){}document.body.classList.remove('zc86-online','accountant-mode');
  byId('zc86-topbar').hidden=true;status.hidden=true;snoteShowAuth('login',true,true);byId('zc-cloud-password').value='';
  msg((reason==='session-changed'?'로그인 상태가 변경되어 화면을 잠갔습니다.':'일정 시간 사용하지 않아 자동 로그아웃되었습니다.')+(recovered?' 저장 확인이 필요한 변경사항은 다시 로그인한 뒤 복구합니다.':''));
  // Revoke the pinned old session only. A new login in another tab is never the target.
  if(!changed&&conf&&cached.token){const abort=new AbortController();const timer=setTimeout(()=>abort.abort(),4000);void fetch(conf.url+'/auth/v1/logout?scope=local',{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{apikey:conf.key,Authorization:'Bearer '+cached.token},signal:abort.signal}).catch(()=>{}).finally(()=>clearTimeout(timer));}
 }finally{if(snoteIdleExpiring===operation)snoteIdleExpiring=null;if(shield.app){shield.app.inert=!currentUser;if(!currentUser)shield.app.setAttribute('aria-hidden','true');}shield.veil.remove();document.body.classList.remove('snote-idle-locking');}
}
document.addEventListener('snote:idle-expired',event=>{if(!snoteIdleContext()&&currentUser)void snoteIdleExpire(null,event.detail||{});});
window.snoteIdleSessionBridge={context:snoteIdleContext,current:snoteIdleCurrent,
 async load(context){
  snoteIdleAssert(context);const result=await context.client.auth.getSession();snoteIdleAssert(context);if(result.error)throw result.error;
  const session=result.data?.session,sessionId=snoteIdleSessionId(session);if(session?.user?.id!==context.userId||!sessionId)throw Error('로그인 세션을 확인하지 못했습니다. 다시 로그인해 주세요.');
  snoteIdleVerifiedSessions.set(context.client,{userId:context.userId,sessionId,token:session.access_token});
  let minutes=30,fallback=false;try{const verified=await context.client.auth.getUser(session.access_token);snoteIdleAssert(context);if(verified.error)throw verified.error;if(verified.data?.user?.id!==context.userId)throw Error('계정 인증이 변경되었습니다.');minutes=snoteIdleMinutes(verified.data.user.user_metadata?.[SNOTE_IDLE_METADATA]);}catch(error){snoteIdleAssert(context);if(/변경되었습니다/.test(error?.message||''))throw error;fallback=true;}
  return {minutes,sessionId,fallback};
 },
 async save(context,minutes){
  snoteIdleAssert(context,true);if(!['dealer','admin'].includes(context.role)||![5,10,15,30,60].includes(minutes))throw Error('자동 로그아웃 시간을 확인해 주세요.');
  const profile=snoteProfileContext(),bound=await snoteProfilePinned(profile);snoteIdleAssert(context,true);if(bound.user.id!==context.userId||snoteIdleSessionId(bound.session)!==snoteIdleVerifiedSessions.get(context.client)?.sessionId)throw Error('로그인 세션이 변경되었습니다.');
  const response=await fetch(bound.url+'/auth/v1/user',{method:'PUT',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{apikey:bound.key,Authorization:'Bearer '+bound.token,'Content-Type':'application/json'},body:JSON.stringify({data:{[SNOTE_IDLE_METADATA]:minutes}})});
  const user=await snoteProfileResponse(response);snoteProfileAssert(profile);snoteIdleAssert(context,true);if(user?.id!==context.userId||user.user_metadata?.[SNOTE_IDLE_METADATA]!==minutes)throw Error('자동 로그아웃 설정의 저장 결과가 일치하지 않습니다.');
  const verified=await context.client.auth.getUser(bound.token);snoteProfileAssert(profile);snoteIdleAssert(context,true);if(verified.error)throw verified.error;if(verified.data?.user?.id!==context.userId||verified.data.user.user_metadata?.[SNOTE_IDLE_METADATA]!==minutes)throw Error('자동 로그아웃 설정의 서버 저장을 확인하지 못했습니다.');
  S.user.user_metadata={...S.user.user_metadata,[SNOTE_IDLE_METADATA]:minutes};return {minutes};
 },expire:snoteIdleExpire
};

window.snoteDashboardDisplayBridge={
 context:snoteDashboardDisplayContext,current:snoteDashboardDisplayCurrent,
 async load(context){snoteDashboardDisplayAssert(context);const result=await context.client.auth.getUser();snoteDashboardDisplayAssert(context);if(result.error)throw result.error;return snoteDashboardDisplayValue(context,result.data?.user);},
 async save(context,hidden){
  snoteDashboardDisplayAssert(context,true);if(typeof hidden!=='boolean')throw Error('표시 설정 값을 확인해 주세요.');
  const profile=snoteProfileContext(),bound=await snoteProfilePinned(profile);snoteDashboardDisplayAssert(context,true);if(bound.user.id!==context.userId)throw Error('본인 계정 인증을 확인해 주세요.');
  // Pin the verified token so a concurrent account switch cannot update another user's preference.
  const response=await fetch(bound.url+'/auth/v1/user',{method:'PUT',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{apikey:bound.key,Authorization:'Bearer '+bound.token,'Content-Type':'application/json'},body:JSON.stringify({data:{[SNOTE_DASHBOARD_MARGIN_METADATA]:hidden}})});
  const user=await snoteProfileResponse(response);snoteProfileAssert(profile);snoteDashboardDisplayAssert(context,true);
  const saved=snoteDashboardDisplayValue(context,user);if(saved.hidden!==hidden)throw Error('표시 설정의 저장 결과가 일치하지 않습니다.');
  const verified=await context.client.auth.getUser(bound.token);snoteProfileAssert(profile);snoteDashboardDisplayAssert(context,true);if(verified.error)throw verified.error;
  const confirmed=snoteDashboardDisplayValue(context,verified.data?.user);if(confirmed.hidden!==hidden)throw Error('표시 설정의 서버 저장을 확인하지 못했습니다.');
  S.user.user_metadata={...S.user.user_metadata,[SNOTE_DASHBOARD_MARGIN_METADATA]:hidden};return confirmed;
 }
};
window.snoteFinanceLockBridge={context:snoteFinanceLockContext,current:snoteFinanceLockCurrent,
 load:context=>snoteFinanceLockRpc(context,'snote_finance_lock_get'),
 save(context,enabled,revision){snoteFinanceLockAssert(context);if(!S.ready||!['admin','dealer'].includes(context.role)||typeof enabled!=='boolean')throw Error('현재 계정의 잠금 설정을 확인해 주세요.');return snoteFinanceLockRpc(context,'snote_finance_lock_save',{p_expected_company_id:context.companyId,p_expected_user_id:context.userId,p_enabled:enabled,p_expected_revision:revision});},
 async verifyPassword(password){
  const context=snoteFinanceLockContext();snoteFinanceLockAssert(context);if(!S.ready||!['admin','dealer'].includes(context.role))throw Error('현재 계정 인증을 확인해 주세요.');
  const profile=snoteProfileContext(),bound=await snoteProfilePinned(profile);snoteFinanceLockAssert(context);
  const lib=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0/+esm');snoteFinanceLockAssert(context);
  const transient=lib.createClient(bound.url,bound.key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'snote-finance-lock-reauth'}});
  try{
   const result=await transient.auth.signInWithPassword({email:bound.user.email,password});snoteFinanceLockAssert(context);
   if(result.error){if(['invalid_credentials','invalid_grant'].includes(result.error.code)||result.error.status===400)return false;throw result.error;}
   return result.data?.user?.id===context.userId;
  }finally{password=null;try{await Promise.race([transient.auth.signOut({scope:'local'}),new Promise(resolve=>setTimeout(resolve,3000))]);}catch(_){}snoteFinanceLockAssert(context); }
 }
};
document.addEventListener('snote:finance-lock-changed',()=>{
 closeDashboardGate();zcDashboardGateGranted=false;zcDashboardUnlocked=false;
 if(!currentUser)return;buildMenus();
 if(['finance','dashboard'].includes(route)&&!isAccountant()&&snoteFinanceLockEnabled()&&snoteWorkspaceVisible())navigate(snoteDefaultPage(),{history:'replace',landing:true});
});

// Personal friendship/chat authority is session-bound and independent of vehicle
// ownership. No private friend directory or message body is prefetched at login.
let snote316SocialEpoch=0,snote316SocialIdentity=null,snote316SocialDenied=null,snote316SocialAuthInvalid=false;
const snote316SocialContexts=new WeakMap(),snote316SocialRequests=new Set(),snote316SocialWrites=new Map();
const snote316SocialUuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)&&value!==NIL;
function snote316SocialCursor(value,{zero=false}={}){if(typeof value!=='string'||!(zero?/^(0|[1-9][0-9]{0,18})$/:/^[1-9][0-9]{0,18}$/).test(value))return false;try{return BigInt(value)<=9223372036854775807n;}catch{return false;}}
function snote316SocialError(code,{uncertain=false}={}){
 const messages={CONTEXT_CHANGED:'로그인 또는 상사가 변경되었습니다. 다시 열어 주세요.',FORBIDDEN:'친구와 메세지 이용 권한을 확인하지 못했습니다. 다시 로그인해 주세요.',NOT_FRIEND:'현재 친구 상태를 확인해 주세요. 친구를 수락한 뒤 대화할 수 있습니다.',CONFLICT:'친구 요청 상태가 변경되었습니다. 목록을 다시 확인해 주세요.',INVALID_LOGIN_ID:'친구의 가입 이메일을 정확히 입력해 주세요.',SELF_REQUEST:'본인에게 친구 요청을 보낼 수 없습니다.',USER_NOT_FOUND:'가입된 계정을 찾을 수 없습니다.',INVALID_MESSAGE:'메세지를 1자 이상 4,000자 이내로 입력해 주세요.',CLIENT_ID_REUSED:'전송 내용을 확인한 뒤 새 메세지로 다시 보내 주세요.',INVALID_CURSOR:'대화 목록을 다시 불러와 주세요.',INVALID_REQUEST:'친구 요청 정보를 다시 확인해 주세요.',LIMIT:'요청이 많거나 친구 한도에 도달했습니다. 잠시 후 다시 확인해 주세요.',SETUP_REQUIRED:'친구와 메세지 기능의 서버 연결을 준비하고 있습니다.',INVALID_RESPONSE:'친구와 메세지의 서버 응답을 확인하지 못했습니다.',NETWORK:'처리 결과를 확인하지 못했습니다. 입력한 내용을 유지하고 다시 시도해 주세요.'};
 return Object.assign(Error(messages[code]||messages.NETWORK),{code,uncertain});
}
function snote316SocialReset({clearDenied=false,reason='reset'}={}){
 snote316SocialEpoch++;snote316SocialIdentity=null;if(clearDenied)snote316SocialDenied=null;
 for(const controller of snote316SocialRequests)controller.abort();snote316SocialRequests.clear();snote316SocialWrites.clear();
 window.SnoteFriendsRealtime?.reset?.(reason);window.SnoteFriendsMessages?.reset?.();
 window.dispatchEvent(new CustomEvent('snote:social-context-changed',{detail:{reason}}));
}
function snote316SocialUnavailable(){if(snote316SocialIdentity||snote316SocialRequests.size){snote316SocialEpoch++;snote316SocialIdentity=null;for(const controller of snote316SocialRequests)controller.abort();snote316SocialRequests.clear();snote316SocialWrites.clear();}return null;}
function snote316SocialContext(){
 if(snote316SocialAuthInvalid||!S.ready||S.loading||!S.client||!S.user?.id||!S.company?.id||!currentUser||gate.hidden!==true||!snoteWorkspaceVisible())return snote316SocialUnavailable();
 const member=snoteCompanyActor(),session=snoteIdleVerifiedSessions.get(S.client),sessionId=session?.userId===S.user.id?session.sessionId:null;
 if(!member||!['dealer','admin','accountant'].includes(member.role)||currentUser.role!==member.role||currentUser.username!==ownerAlias(S.user.id)||typeof sessionId!=='string'||!sessionId)return snote316SocialUnavailable();
 const denied=snote316SocialDenied;if(denied&&denied.client===S.client&&denied.userId===S.user.id&&denied.companyId===S.company.id&&denied.role===member.role&&denied.sessionId===sessionId)return null;
 const old=snote316SocialIdentity;
 if(!old||old.client!==S.client||old.user!==S.user||old.actor!==currentUser||old.company!==S.company||old.role!==member.role||old.sessionId!==sessionId||old.catalog!==snote220CatalogEpoch||old.navigation!==snoteNavigationSession){
  for(const controller of snote316SocialRequests)controller.abort();snote316SocialRequests.clear();snote316SocialWrites.clear();
  snote316SocialIdentity={client:S.client,user:S.user,actor:currentUser,company:S.company,role:member.role,sessionId,catalog:snote220CatalogEpoch,navigation:snoteNavigationSession};snote316SocialEpoch++;
 }
 const context=Object.freeze({ready:true,key:JSON.stringify([S.company.id,S.user.id,member.role,sessionId,snote316SocialEpoch]),actorId:S.user.id,userId:S.user.id,companyId:S.company.id,role:member.role});
 snote316SocialContexts.set(context,{identity:snote316SocialIdentity,epoch:snote316SocialEpoch,sessionId});return context;
}
function snote316SocialCurrent(context){const saved=context&&snote316SocialContexts.get(context);if(!saved)return false;const now=snote316SocialContext();return !!now&&saved.identity===snote316SocialIdentity&&saved.epoch===snote316SocialEpoch&&context.key===now.key;}
function snote316SocialAssert(context){if(!snote316SocialCurrent(context))throw snote316SocialError('CONTEXT_CHANGED');}
function snote316SocialRevoke(context){const saved=snote316SocialContexts.get(context);if(!saved||saved.identity!==snote316SocialIdentity)return;snote316SocialDenied={client:saved.identity.client,userId:context.actorId,companyId:context.companyId,role:context.role,sessionId:saved.sessionId};snote316SocialReset({reason:'forbidden'});}
function snote316SocialValidate(context,action,data,args){
 const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value),stamp=value=>typeof value==='string'&&Number.isFinite(Date.parse(value)),count=value=>Number.isSafeInteger(value)&&value>=0,version=value=>Number.isSafeInteger(value)&&value>=1&&value<=2147483647;
 const peer=value=>object(value)&&snote316SocialUuid(value.id)&&typeof value.name==='string'&&value.name.length<=200&&typeof value.loginId==='string'&&value.loginId.length<=320;
 const message=(value,peerId,preview=false)=>object(value)&&snote316SocialUuid(value.id)&&snote316SocialCursor(value.seq)&&[context.actorId,peerId].includes(value.senderId)&&typeof value.body==='string'&&(preview?value.isPreview===true&&value.body.length>0&&Array.from(value.body).length<=120:value.body.trim().length>0&&value.body.length<=4000)&&stamp(value.createdAt);
 const invalid=()=>{throw snote316SocialError('INVALID_RESPONSE',{uncertain:!['summary','snapshot','history','notices'].includes(action)});};
 if(!object(data)||data.actorId!==context.actorId||data.companyId!==context.companyId)invalid();
 if(action==='notices'){
  if(!Array.isArray(data.items)||data.items.length>50||typeof data.hasMore!=='boolean'||data.cursor!==null&&!snote316SocialUuid(data.cursor))invalid();
  if(args.p_baseline&&(data.items.length!==0||data.hasMore)||data.hasMore&&data.cursor===args.p_cursor||data.items.length&&data.cursor===null)invalid();
  const ids=new Set(),fields=new Set(['id','messageId','senderId','senderName','seq','createdAt']);for(const item of data.items){if(!object(item)||Object.keys(item).some(key=>!fields.has(key))||!snote316SocialUuid(item.id)||!snote316SocialUuid(item.messageId)||!snote316SocialUuid(item.senderId)||item.senderId===context.actorId||typeof item.senderName!=='string'||Array.from(item.senderName).length>100||!snote316SocialCursor(item.seq)||!stamp(item.createdAt)||ids.has(item.id))invalid();ids.add(item.id);}return data;
 }
 if(action==='summary'){if(!count(data.incomingCount)||!count(data.unreadCount))invalid();return data;}
 if(action==='snapshot'){
  if(!peer(data.self)||data.self.id!==context.actorId||![data.friends,data.conversations].every(rows=>Array.isArray(rows)&&rows.length<=1200)||![data.incoming,data.outgoing].every(rows=>Array.isArray(rows)&&rows.length<=200))invalid();
  const friends=new Map();for(const row of data.friends){if(!peer(row)||row.id===context.actorId||typeof row.isCompanyFriend!=='boolean'||typeof row.canRemove!=='boolean'||row.canRemove===row.isCompanyFriend||typeof row.canReceiveVehicleShare!=='boolean'||!(row.isCompanyFriend&&row.pairId===null&&row.version===null||snote316SocialUuid(row.pairId)&&version(row.version))||!stamp(row.createdAt)||friends.has(row.id))invalid();friends.set(row.id,row);}
  const pairs=new Set();for(const row of [...data.incoming,...data.outgoing]){if(!object(row)||!snote316SocialUuid(row.id)||!peer(row.peer)||row.peer.id===context.actorId||!version(row.version)||!stamp(row.createdAt)||pairs.has(row.id))invalid();pairs.add(row.id);}
  const conversations=new Set();for(const row of data.conversations){if(!object(row)||!friends.has(row.friendId)||row.pairId!==friends.get(row.friendId).pairId||!count(row.unreadCount)||!snote316SocialCursor(row.lastReadSeq,{zero:true})||row.lastMessage!==null&&!message(row.lastMessage,row.friendId,true)||row.pairId===null&&(row.lastMessage!==null||row.unreadCount!==0||row.lastReadSeq!=='0')||conversations.has(row.friendId))invalid();conversations.add(row.friendId);}
  return data;
 }
 if(!snote316SocialUuid(data.pairId))invalid();
 if(['history','send','read'].includes(action)&&data.peerId!==args.p_peer)invalid();
 if(action==='history'){
  if(!Array.isArray(data.items)||data.items.length>50||typeof data.hasMore!=='boolean'||data.nextBefore!==null&&!snote316SocialCursor(data.nextBefore)||!snote316SocialCursor(data.lastReadSeq,{zero:true}))invalid();
  let previous=0n;const ids=new Set();for(const row of data.items){if(!message(row,data.peerId)||BigInt(row.seq)<=previous||ids.has(row.id)||args.p_before!==null&&BigInt(row.seq)>=BigInt(args.p_before))invalid();previous=BigInt(row.seq);ids.add(row.id);}
  if(data.nextBefore!==null&&(!data.items.length||data.nextBefore!==data.items[0].seq)||data.hasMore&&data.nextBefore===null)invalid();return data;
 }
 if(action==='send'){if(!message(data.message,data.peerId)||data.message.senderId!==context.actorId||data.message.body!==args.p_body||typeof data.alreadyProcessed!=='boolean')invalid();return data;}
 if(action==='read'){if(!snote316SocialCursor(data.lastReadSeq,{zero:true})||BigInt(data.lastReadSeq)<BigInt(args.p_read_to))invalid();return data;}
 if(data.ok!==true||!version(data.version)||!['pending','accepted','removed'].includes(data.state)||typeof data.alreadyProcessed!=='boolean'||args.p_pair!==null&&data.pairId!==args.p_pair)invalid();return data;
}
async function snote316SocialRpc(context,action,values={}){
 snote316SocialAssert(context);const saved=snote316SocialContexts.get(context),mutation=!['summary','snapshot','history','notices'].includes(action),args=action==='notices'?{p_cursor:values.p_cursor??null,p_baseline:values.p_baseline===true}:{p_action:action,p_peer:null,p_pair:null,p_version:null,p_login_id:null,p_client_id:null,p_body:null,p_before:null,p_read_to:null,...values};
 const signature=mutation?JSON.stringify([context.key,args]):null,existing=signature&&snote316SocialWrites.get(signature);if(existing)return existing;
 const run=(async()=>{const controller=new AbortController();snote316SocialRequests.add(controller);let timer,sent=false,reader;
  try{
   const profile=snoteProfileContext();if(!profile||profile.userId!==context.actorId||profile.companyId!==context.companyId)throw snote316SocialError('CONTEXT_CHANGED');
   const bound=await Promise.race([snoteProfilePinned(profile),new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(snote316SocialError('NETWORK'));},10000);})]);clearTimeout(timer);snote316SocialAssert(context);
   if(bound.user?.id!==context.actorId||snoteIdleSessionId(bound.session)!==saved.sessionId)throw snote316SocialError('CONTEXT_CHANGED');
   const origin=new URL(bound.url);if(origin.protocol!=='https:'||!origin.hostname.endsWith('.supabase.co')||origin.username||origin.password||origin.port)throw snote316SocialError('FORBIDDEN');
   timer=setTimeout(()=>controller.abort(),15000);sent=true;
   const response=await fetch(origin.origin+'/rest/v1/rpc/'+(action==='notices'?'snote_social_notices_v1':'snote_social_v2'),{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{apikey:bound.key,Authorization:'Bearer '+bound.token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(args),signal:controller.signal});snote316SocialAssert(context);
   reader=response.body?.getReader();if(!reader)throw snote316SocialError('INVALID_RESPONSE',{uncertain:mutation});const chunks=[];let size=0;
   for(;;){const part=await reader.read();snote316SocialAssert(context);if(part.done)break;size+=part.value.byteLength;if(size>8388608)throw snote316SocialError('INVALID_RESPONSE',{uncertain:mutation});chunks.push(part.value);}
   const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}let data;
   try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw snote316SocialError('INVALID_RESPONSE',{uncertain:mutation});}snote316SocialAssert(context);
   if(!response.ok){const name=String(data?.message||''),raw=data?.code;let code=name.includes('NOT_FRIEND')?'NOT_FRIEND':raw==='42501'||[401,403].includes(response.status)?'FORBIDDEN':raw==='40001'?'CONFLICT':raw==='P0001'?'LIMIT':['PGRST202','42883','42P01'].includes(raw)?'SETUP_REQUIRED':raw==='22023'?['INVALID_LOGIN_ID','SELF_REQUEST','USER_NOT_FOUND','INVALID_MESSAGE','CLIENT_ID_REUSED','INVALID_CURSOR','INVALID_REQUEST'].find(value=>name.includes(value))||'INVALID_REQUEST':'NETWORK';
    if(code==='FORBIDDEN')snote316SocialRevoke(context);else if(['NOT_FRIEND','CONFLICT'].includes(code))window.SnoteFriendsRealtime?.invalidate?.(context,'mutation');throw snote316SocialError(code,{uncertain:mutation&&code==='NETWORK'});
   }
   const result=snote316SocialValidate(context,action,data,args);snote316SocialAssert(context);if(mutation)window.SnoteFriendsRealtime?.invalidate?.(context,'mutation');return result;
  }catch(error){if(error?.code==='FORBIDDEN')throw error;if(!snote316SocialCurrent(context))throw snote316SocialError('CONTEXT_CHANGED');if(error?.code==='42501'||error?.status===401||['401','bad_jwt','invalid_jwt','session_not_found'].includes(error?.code)){snote316SocialRevoke(context);throw snote316SocialError('FORBIDDEN');}if(['CONTEXT_CHANGED','NOT_FRIEND','CONFLICT','INVALID_LOGIN_ID','SELF_REQUEST','USER_NOT_FOUND','INVALID_MESSAGE','CLIENT_ID_REUSED','INVALID_CURSOR','INVALID_REQUEST','LIMIT','SETUP_REQUIRED','INVALID_RESPONSE','NETWORK'].includes(error?.code))throw error;throw snote316SocialError('NETWORK',{uncertain:sent&&mutation});}
  finally{clearTimeout(timer);controller.abort();snote316SocialRequests.delete(controller);if(reader)try{void reader.cancel().catch(()=>{});}catch{}}
 })();
 if(!mutation)return run;snote316SocialWrites.set(signature,run);try{return await run;}finally{if(snote316SocialWrites.get(signature)===run)snote316SocialWrites.delete(signature);}
}
function snote316SocialPeer(peerId){if(!snote316SocialUuid(peerId))throw snote316SocialError('INVALID_REQUEST');return peerId;}
window.snoteFriendsMessagesBridge=Object.freeze({context:snote316SocialContext,current:snote316SocialCurrent,
 summary:context=>snote316SocialRpc(context,'summary'),snapshot:context=>snote316SocialRpc(context,'snapshot'),
 notices(context,{cursor=null,baseline=false}={}){if(cursor!==null&&!snote316SocialUuid(cursor)||typeof baseline!=='boolean')throw snote316SocialError('INVALID_CURSOR');return snote316SocialRpc(context,'notices',{p_cursor:cursor,p_baseline:baseline});},
 request(context,{loginId}={}){if(typeof loginId!=='string'||loginId.trim().length>320||!/^\S+@\S+\.\S+$/.test(loginId.trim()))throw snote316SocialError('INVALID_LOGIN_ID');return snote316SocialRpc(context,'request',{p_login_id:loginId.trim().toLowerCase()});},
 respond(context,{action,pairId,version}={}){if(!['accept','decline','cancel'].includes(action)||!snote316SocialUuid(pairId)||!Number.isSafeInteger(version)||version<1||version>2147483647)throw snote316SocialError('INVALID_REQUEST');return snote316SocialRpc(context,action,{p_pair:pairId,p_version:version});},
 remove(context,{peerId,pairId,version}={}){snote316SocialPeer(peerId);if(!snote316SocialUuid(pairId)||!Number.isSafeInteger(version)||version<1||version>2147483647)throw snote316SocialError('INVALID_REQUEST');return snote316SocialRpc(context,'remove',{p_peer:peerId,p_pair:pairId,p_version:version});},
 history(context,{peerId,before=null}={}){snote316SocialPeer(peerId);if(before!==null&&!snote316SocialCursor(before))throw snote316SocialError('INVALID_CURSOR');return snote316SocialRpc(context,'history',{p_peer:peerId,p_before:before});},
 send(context,{peerId,clientId,body}={}){snote316SocialPeer(peerId);const text=typeof body==='string'?body.replace(/\r\n?/g,'\n'):null;if(!snote316SocialUuid(clientId)||text===null||!text.trim()||text.length>4000)throw snote316SocialError('INVALID_MESSAGE');return snote316SocialRpc(context,'send',{p_peer:peerId,p_client_id:clientId,p_body:text});},
 read(context,{peerId,readTo}={}){snote316SocialPeer(peerId);if(!snote316SocialCursor(readTo,{zero:true}))throw snote316SocialError('INVALID_CURSOR');return snote316SocialRpc(context,'read',{p_peer:peerId,p_read_to:readTo});},
 subscribe(context,callback){snote316SocialAssert(context);if(typeof callback!=='function')throw snote316SocialError('INVALID_REQUEST');return window.SnoteFriendsRealtime?.subscribe(context,callback)||(()=>{});},
 watch(context,onWake,onStatus){snote316SocialAssert(context);const saved=snote316SocialContexts.get(context);let active=true;const channel=saved.identity.client.channel('snote-social:'+context.actorId+':'+saved.epoch).on('postgres_changes',{event:'*',schema:'public',table:'snote_social_wake',filter:'user_id=eq.'+context.actorId},()=>{if(active&&snote316SocialCurrent(context))onWake?.();}).subscribe(status=>{if(active&&snote316SocialCurrent(context))onStatus?.(status);});return()=>{if(!active)return;active=false;try{void saved.identity.client.removeChannel(channel);}catch{}};}
});
window.snoteFriendsBridge=window.snoteFriendsMessagesBridge;
window.addEventListener('snote:auth-reset',()=>snote316SocialReset({clearDenied:true,reason:'auth'}));

function snoteSupportChatContext(){const context=snoteFinanceLockContext();return S.ready&&!S.loading&&context?context:null;}
function snoteSupportChatCurrent(context){return !!context&&S.ready&&!S.loading&&snoteFinanceLockCurrent(context);}
function snoteSupportChatAssert(context){if(!snoteSupportChatCurrent(context))throw Object.assign(Error('로그인 또는 상사가 변경되었습니다.'),{code:'CONTEXT_CHANGED'});}
async function snoteSupportChatRpc(context,name,args={}){
 snoteSupportChatAssert(context);
 const result=await context.client.rpc(name,{p_expected_company_id:context.companyId,p_expected_user_id:context.userId,...args});
 snoteSupportChatAssert(context);
 if(result.error)throw Object.assign(Error(result.error.code==='42501'?'상담은 현재 로그인한 계정으로 이용해 주세요.':result.error.code==='54000'?'메세지가 많습니다. 잠시 후 다시 보내 주세요.':'상담 메세지를 확인하지 못했습니다. 다시 시도해 주세요.'),{code:result.error.code||'NETWORK'});
 if(!result.data||typeof result.data!=='object'||Array.isArray(result.data))throw Error('상담 메세지의 서버 응답을 확인하지 못했습니다.');return result.data;
}
window.snoteSupportChatBridge={context:snoteSupportChatContext,current:snoteSupportChatCurrent,
 async unread(context){
  try{return await snoteSupportChatRpc(context,'snote_support_unread');}
  catch(error){
   // Support servers still on the previous schema during rollout.
   if(!['PGRST202','42883'].includes(error?.code))throw error;
   return this.history(context,{limit:1,before:null});
  }
 },
 history(context,{limit=50,before=null}={}){if(!Number.isSafeInteger(limit)||limit<1||limit>100||before!==null&&(!Number.isSafeInteger(before)||before<1))throw Error('상담 조회 조건을 확인해 주세요.');return snoteSupportChatRpc(context,'snote_support_messages',{p_limit:limit,p_before:before});},
 send(context,{text,requestId}){if(typeof text!=='string'||!text.trim()||text.length>2000||typeof requestId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(requestId))throw Error('상담 내용을 확인해 주세요.');return snoteSupportChatRpc(context,'snote_support_send',{p_text:text.trim(),p_request_id:requestId});},
 read(context,{messageIds}){if(!Array.isArray(messageIds)||messageIds.length>100||messageIds.some(id=>typeof id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)))throw Error('확인한 메세지를 다시 불러와 주세요.');return snoteSupportChatRpc(context,'snote_support_read',{p_message_ids:messageIds});}
};

function snoteSalesOverviewContext(){
 if(!currentUser||route!=='sell')return null;
 const cloud=!!S.user||currentUser.username.startsWith('cld_'),context=cloud?snote220CatalogContext():null;
 const member=cloud&&S.members.find(m=>m.user_id===S.user?.id&&m.company_id===S.company?.id&&m.active===true&&m.role===currentUser.role);
 return {key:JSON.stringify([currentUser.username,currentUser.role,S.company?.id||'',S.user?.id||'',accountantFilter(),snote220CatalogEpoch]),
  month:snote226CurrentSalesMonth(),selectedMonth:snote226ActiveSalesMonth(),loading:!snoteWorkspaceSalesReady||cloud&&(!context||!member)||isAccountant()&&window.snoteCompanyPurchaseIsReady?.()!==true};
}
window.snoteSalesOverviewBridge={
 snapshot(){
  const context=snoteSalesOverviewContext();if(!context)return null;
  const dealer=accountantFilter(),rows=context.loading?[]:cars.filter(car=>(isAccountant()?window.snoteCompanyPurchaseBridge?.carAllowed?.(car)===true:isFinanceManager()||car.ownerId===currentUser.username)&&(dealer==='all'||car.ownerId===dealer));
  return {...context,cars:rows.map(car=>({id:car.id,ownerId:car.ownerId,status:car.status,soldAt:car.soldAt}))};
 },
 current(key){const context=snoteSalesOverviewContext();return !!context&&!context.loading&&context.key===key;},
 selectMonth(month){const context=snoteSalesOverviewContext();if(!context||context.loading||month!=='undated'&&!snote226IsSalesMonth(month))return false;snote226SetSalesMonth(month);return true;}
};

// Shared vehicle scope guards and read-only external advertisement lookup.
let snoteEncarLinksEpoch=0;
function snoteEncarLinksReset(){snoteEncarLinksEpoch++;window.SnoteEncarId?.reset();}
const snoteEncarLinksOverlay=byId('vehicle-overlay');
function snoteEncarLinksPlate(value){
 if(typeof value!=='string')return '';
 const plate=value.normalize('NFKC').replace(/[\s-]/g,'');
 return /^(?:(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주))?[0-9]{2,3}[가-힣][0-9]{4}$/.test(plate)?plate:'';
}
// General vehicle edits are authorized by account, company and row identity;
// a plate is optional at registration and is required only for Encar actions.
function snoteVehicleEditContext(carId){
 if(!S.ready||S.loading||S.busy||!S.client||!S.user||!S.company||!currentUser||!snoteEncarLinksOverlay?.classList.contains('open'))return null;
 if(typeof S.user.id!=='string'||typeof S.company.id!=='string'||currentUser.username!==ownerAlias(S.user.id))return null;
 carId=String(carId??'');
 if(!carId||carId.length>200||String(activeCarId)!==carId)return null;
 const matches=cars.filter(car=>String(car?.id)===carId);if(matches.length!==1)return null;
 const car=matches[0],plate=snoteEncarLinksPlate(car.plate);
 const actor=S.members.find(member=>member.user_id===S.user.id&&member.company_id===S.company.id&&member.active===true&&['dealer','admin','accountant'].includes(member.role));
 const owner=snoteCompanyOwnerRows().find(member=>member.company_id===S.company.id&&typeof member.user_id==='string'&&ownerAlias(member.user_id)===car.ownerId);
 if(!actor||!owner||currentUser.role!==actor.role||(actor.role==='dealer'&&owner.user_id!==S.user.id))return null;
 return {key:JSON.stringify([S.company.id,S.user.id,owner.user_id,carId,plate||String(car.plate||''),snoteEncarLinksEpoch,snote224VehicleOpen]),carId,plate,
  canWrite:actor.role==='admin'||actor.role==='dealer',actor:currentUser,client:S.client,user:S.user,company:S.company,
  ownerId:owner.user_id,ownerAlias:car.ownerId,car,epoch:snoteEncarLinksEpoch};
}
window.snoteVehicleEditBridge=Object.freeze({context:snoteVehicleEditContext});
// Public advertisement identifiers are read-only and bound to the current view.
function snote145EncarContext(carId,entry){
 if(!S.ready||S.loading||!S.client||!S.user||!S.company||!currentUser||currentUser.username!==ownerAlias(S.user.id))return null;
 if(typeof carId!=='string'||!carId||carId.length>200)return null;
 const actor=S.members.find(member=>member.user_id===S.user.id&&member.company_id===S.company.id&&member.active===true&&['dealer','admin','accountant'].includes(member.role));
 if(!actor||actor.role!==currentUser.role)return null;
 const matches=cars.filter(car=>String(car?.id)===carId);if(matches.length!==1)return null;
 const car=matches[0],plate=snoteEncarLinksPlate(car.plate);if(!plate||car.status==='판매완료')return null;
 const candidateVin=typeof car.vin==='string'?car.vin.normalize('NFKC').trim().toUpperCase():'',vin=/^[A-HJ-NPR-Z0-9]{17}$/.test(candidateVin)?candidateVin:'';
 entry=entry||(snoteEncarLinksOverlay?.classList.contains('open')&&String(activeCarId)===carId?'detail':'list');
 if(entry==='detail'){
  if(!snoteEncarLinksOverlay?.classList.contains('open')||String(activeCarId)!==carId)return null;
  const owner=snoteCompanyOwnerRows().find(member=>member.company_id===S.company.id&&ownerAlias(member.user_id)===car.ownerId);
  if(!owner||(actor.role==='dealer'&&owner.user_id!==S.user.id))return null;
 }else if(entry!=='list'||!isPurchaseListRoute()||!snotePurchaseCarVisible(car)||snoteEncarLinksOverlay?.classList.contains('open'))return null;
 return {key:JSON.stringify([S.company.id,S.user.id,actor.role,car.ownerId,carId,plate,vin,route,entry,entry==='detail'?snote224VehicleOpen:null,snoteEncarLinksEpoch]),carId,plate,vin,entry,actor:currentUser,user:S.user,company:S.company,client:S.client,car};
}
function snote145EncarCurrent(base){const now=base&&snote145EncarContext(base.carId,base.entry);return !!now&&now.key===base.key&&now.actor===base.actor&&now.user===base.user&&now.company===base.company&&now.client===base.client&&now.car===base.car;}
window.snoteEncarIdBridge=Object.freeze({context:snote145EncarContext,current:snote145EncarCurrent,
 async accessToken(base){if(!snote145EncarCurrent(base))return null;const{data,error}=await base.client.auth.getSession();return !error&&snote145EncarCurrent(base)&&data?.session?.user?.id===base.user.id&&typeof data.session.access_token==='string'&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(data.session.access_token)?data.session.access_token:null;}
});
// v2.159: persist only the selected advertisement fields through the existing
// owner dataset CAS transport and confirmed server revision.
const snote159EncarId=/^[1-9][0-9]{5,11}$/;
const snote159EncarMax=1000000000000;
const snote159EncarPending=new Map(),snote159EncarPriceCommits=new WeakMap();
let snote159EncarTail=Promise.resolve();
function snote159EncarError(code,message){return Object.assign(new Error(message),{code,userMessage:message});}
function snote159EncarUrl(id){return 'https://fem.encar.com/cars/detail/'+id+'?listAdvType=share&adnm=mo_detail_url';}
function snote159EncarDate(value){
 if(typeof value!=='string')return null;const date=new Date(value);
 return Number.isFinite(date.getTime())&&date.toISOString()===value&&date.getTime()<=Date.now()+60000?value:null;
}
function snote159EncarRecord(car,value=car?.encarLinks){
 const plate=snoteEncarLinksPlate(car?.plate),plain=item=>!!item&&typeof item==='object'&&!Array.isArray(item);
 if(!plate||!plain(value)||snoteEncarLinksPlate(value.plate)!==plate||!snote159EncarDate(value.verifiedAt))return null;
 if(value.version===1){
  // Multiple old advertisements have no unambiguous primary ID. Re-discover
  // instead of silently selecting one of them or trusting a bare saved hint.
  if(Object.keys(value).some(key=>!['version','plate','verifiedAt','listings'].includes(key))||!Array.isArray(value.listings)||value.listings.length!==1)return null;
  const item=value.listings[0];if(!plain(item)||typeof item.id!=='string'||!snote159EncarId.test(item.id)||![snote159EncarUrl(item.id),'https://fem.encar.com/cars/detail/'+item.id].includes(item.sellerUrl))return null;
  return {version:2,plate,id:item.id,url:snote159EncarUrl(item.id),verifiedAt:value.verifiedAt,priceWon:null,priceCheckedAt:null,priceSource:null};
 }
 const keys=['version','plate','id','url','verifiedAt','priceWon','priceCheckedAt','priceSource'];
 if(value.version!==2||Object.keys(value).some(key=>!keys.includes(key))||!keys.every(key=>Object.hasOwn(value,key))||typeof value.id!=='string'||!snote159EncarId.test(value.id)||value.url!==snote159EncarUrl(value.id))return null;
 const missing=value.priceWon===null&&value.priceCheckedAt===null&&value.priceSource===null;
 if(!missing&&(!Number.isSafeInteger(value.priceWon)||value.priceWon<=0||value.priceWon>snote159EncarMax||!snote159EncarDate(value.priceCheckedAt)||value.priceSource!=='encar'))return null;
 return {version:2,plate,id:value.id,url:snote159EncarUrl(value.id),verifiedAt:value.verifiedAt,priceWon:value.priceWon,priceCheckedAt:value.priceCheckedAt,priceSource:value.priceSource};
}
function snote159EncarSame(left,right){return JSON.stringify(left)===JSON.stringify(right);}
function snote309EncarFeedback(car,value=car?.encarLookupFeedback){
 const plate=snoteEncarLinksPlate(car?.plate);
 if(!plate||!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==3||!['version','plate','excludedIds'].every(key=>Object.hasOwn(value,key))||value.version!==1||value.plate!==plate||!Array.isArray(value.excludedIds)||value.excludedIds.length>100)return null;
 const ids=value.excludedIds;if(ids.some(id=>typeof id!=='string'||!snote159EncarId.test(id))||new Set(ids).size!==ids.length)return null;
 return {version:1,plate,excludedIds:[...ids]};
}
function snote159EncarScope(base,write=false){
 if(!snote145EncarCurrent(base))throw snote159EncarError('CONTEXT_CHANGED','현재 차량과 로그인 상태를 다시 확인해 주세요.');
 const member=S.members.find(item=>item.user_id===S.user.id&&item.company_id===S.company.id&&item.active===true&&item.role===currentUser.role);
 const owner=snoteCompanyOwnerRows().find(item=>item.company_id===S.company.id&&ownerAlias(item.user_id)===base.car.ownerId);
 if(!member||!owner)throw snote159EncarError('FORBIDDEN','차량의 담당 딜러를 확인해 주세요.');
 if(write&&(!['dealer','admin'].includes(member.role)||member.role==='dealer'&&owner.user_id!==member.user_id))throw snote159EncarError('FORBIDDEN','담당 딜러 또는 관리자만 엔카 정보를 저장할 수 있습니다.');
 return {...base,ownerId:owner.user_id,ownerAlias:base.car.ownerId,storage:storageKey('cars',base.car.ownerId),datasetKey:cloudKey('cars',owner.user_id),pendingKey:JSON.stringify([S.company.id,owner.user_id,base.carId])};
}
function snote159EncarRows(scope){
 let rows;try{rows=JSON.parse(localStorage.getItem(scope.storage)||'null');}catch(_){}
 const matches=Array.isArray(rows)?rows.map((row,index)=>({row,index})).filter(item=>String(item.row?.id)===scope.carId&&item.row.ownerId===scope.ownerAlias):[];
 const revision=Number(S.revisions.get(scope.datasetKey));
 if(matches.length!==1||!Number.isSafeInteger(revision)||revision<0||snoteEncarLinksPlate(matches[0].row.plate)!==scope.plate)throw snote159EncarError('CONTEXT_CHANGED','차량의 서버 저장 상태를 먼저 확인해 주세요.');
 return {rows,index:matches[0].index,row:matches[0].row,revision};
}
function snote159EncarPublish(pending){
 if(!S.ready||pending.companyId!==S.company?.id||S.saving||S.queue.has(pending.datasetKey)||S.conflict)return false;
 try{
  const stored=snote159EncarRows(pending),record=snote159EncarRecord(stored.row);
  if(stored.revision<=pending.revision||!snote159EncarSame(record,pending.record)||pending.clearLink&&Object.hasOwn(stored.row,'encarLinks'))return false;
  if(Object.hasOwn(pending,'feedback')&&(!snote159EncarSame(snote309EncarFeedback(stored.row),pending.feedback)||pending.feedback===null&&Object.hasOwn(stored.row,'encarLookupFeedback')))return false;
  if(snote159EncarPending.get(pending.pendingKey)===pending)snote159EncarPending.delete(pending.pendingKey);
  return true;
 }catch(_){return false;}
}
function snote309EncarPendingFor(scope,stored){
 const pending=snote159EncarPending.get(scope.pendingKey);
 // A later confirmed replacement of the plate supersedes an earlier attempt;
 // an unacknowledged local edit must keep the normal recovery guard in place.
 if(pending&&pending.plate!==scope.plate&&stored.revision>pending.revision&&!S.saving&&!S.conflict&&!S.queue.has(scope.datasetKey)){snote159EncarPending.delete(scope.pendingKey);return null;}
 return pending;
}
function snote159EncarSavedCar(car){
 if(!S.ready||S.loading||!S.client||!S.user||!S.company||!currentUser||currentUser.username!==ownerAlias(S.user.id))return null;
 const actor=S.members.find(item=>item.user_id===S.user.id&&item.company_id===S.company.id&&item.active===true&&item.role===currentUser.role&&['dealer','admin','accountant'].includes(item.role));
 if(!actor||actor.role==='dealer'&&car?.ownerId!==currentUser.username)return null;
 const owner=getOwnUuid(car?.ownerId),plate=snoteEncarLinksPlate(car?.plate);if(!owner||!plate)return null;
 const scope={carId:String(car.id),plate,ownerAlias:car.ownerId,storage:storageKey('cars',car.ownerId),datasetKey:cloudKey('cars',owner),pendingKey:JSON.stringify([S.company.id,owner,String(car.id)])};
 try{
  const stored=snote159EncarRows(scope),record=snote159EncarRecord(car),wire=snote159EncarRecord(stored.row),pending=snote309EncarPendingFor(scope,stored);
  if(pending&&!snote159EncarPublish(pending)){
   // A lost ACK is not a failed transaction. Keep only the previously confirmed
   // public link visible until the normal flush reconciliation establishes it.
   if(snote159EncarSame(wire,pending.record))return pending.previousFeedback?.excludedIds.includes(pending.previousRecord?.id)?null:snote159EncarRecord(car,pending.previousRecord);
   if(!snote159EncarSame(record,pending.record))snote159EncarPending.delete(scope.pendingKey);
   else return pending.previousFeedback?.excludedIds.includes(pending.previousRecord?.id)?null:snote159EncarRecord(car,pending.previousRecord);
  }
  const feedback=snote309EncarFeedback(car),wireFeedback=snote309EncarFeedback(stored.row);
  if(record&&snote159EncarSame(feedback,wireFeedback)&&feedback?.excludedIds.includes(record.id))return null;
  return stored.revision>=1&&record&&snote159EncarSame(record,wire)?structuredClone(record):null;
 }catch(_){return null;}
}
window.snoteEncarSavedAdvertisement=snote159EncarSavedCar;
function snote309EncarRejected(base){
 try{
  const scope=snote159EncarScope(base),stored=snote159EncarRows(scope),pending=snote309EncarPendingFor(scope,stored);
  if(pending&&Object.hasOwn(pending,'feedback')&&!snote159EncarPublish(pending))return [...(snote309EncarFeedback(scope.car,pending.previousFeedback)?.excludedIds||[])];
  const value=snote309EncarFeedback(scope.car),wire=snote309EncarFeedback(stored.row);
  return stored.revision>=1&&snote159EncarSame(value,wire)?[...(value?.excludedIds||[])]:[];
 }catch(_){return [];}
}
function snote159EncarChanged(scope){
 if(isPurchaseListRoute()&&typeof renderCars==='function')renderCars();
 window.dispatchEvent(new CustomEvent('snote:encar-advertisement-changed',{detail:{carId:scope.carId}}));
}
async function snote159EncarSaveMetadata(base,createRecord,createFeedback=null){
 let scope=snote159EncarScope(base,true);
 if(S.saving||S.conflict||snoteVehicleSaveTask||snoteVehicleCloseTask||snoteVehicleUnconfirmedWrite)throw snote159EncarError('PENDING','진행 중인 차량 저장을 먼저 확인해 주세요.');
 const view=base.entry==='detail'?snoteVehicleContext():null,job=view?{context:view,promise:null}:null;
 if(job){snoteVehicleSaveTask=job;snoteVehicleSaveBusy(true);}
 const task=snote159EncarTail.catch(()=>{}).then(async()=>{
  scope=snote159EncarScope(base,true);const prepared=await flush();scope=snote159EncarScope(base,true);
  if(prepared?.ok!==true||S.conflict||S.queue.size)throw snote159EncarError('NETWORK','기존 차량의 서버 저장을 먼저 확인해 주세요.');
  snote159EncarSavedCar(scope.car);
  const oldPending=snote159EncarPending.get(scope.pendingKey);
  if(oldPending&&!snote159EncarPublish(oldPending))throw snote159EncarError('NETWORK','이전 엔카 광고의 서버 저장을 먼저 확인해 주세요.');
  const stored=snote159EncarRows(scope),previousRecord=snote159EncarRecord(stored.row),previousFeedback=snote309EncarFeedback(stored.row),record=createRecord(previousRecord,previousFeedback),feedback=createFeedback?createFeedback(previousFeedback):previousFeedback;
  if(record===null?!createFeedback:!snote159EncarRecord(scope.car,record))throw snote159EncarError('INVALID_DATA','저장할 엔카 광고 정보를 확인해 주세요.');
  if(createFeedback&&feedback!==null&&!snote309EncarFeedback(scope.car,feedback))throw snote159EncarError('INVALID_DATA','제외할 엔카 광고 정보를 확인해 주세요.');
  const linkChanged=!snote159EncarSame(previousRecord,record)||!snote159EncarSame(snote159EncarRecord(scope.car),record),feedbackChanged=!!createFeedback&&(!snote159EncarSame(previousFeedback,feedback)||!snote159EncarSame(snote309EncarFeedback(scope.car),feedback)||feedback===null&&(Object.hasOwn(stored.row,'encarLookupFeedback')||Object.hasOwn(scope.car,'encarLookupFeedback')));
  if(stored.revision>=1&&!linkChanged&&!feedbackChanged)return {saved:true,record:structuredClone(record),excludedIds:[...(feedback?.excludedIds||[])]};
  const had=Object.hasOwn(scope.car,'encarLinks'),old=scope.car.encarLinks,hadFeedback=Object.hasOwn(scope.car,'encarLookupFeedback'),oldFeedback=scope.car.encarLookupFeedback;
  const pending={...scope,companyId:S.company.id,record,previousRecord,revision:stored.revision,clearLink:linkChanged&&record===null,...(createFeedback?{feedback,previousFeedback}:{})};
  snote159EncarPending.set(scope.pendingKey,pending);
  const rows=stored.rows.slice(),next={...stored.row};rows[stored.index]=next;
  if(linkChanged){if(record===null){delete scope.car.encarLinks;delete next.encarLinks;}else{scope.car.encarLinks=record;next.encarLinks=record;}}
  if(feedbackChanged){if(feedback===null){delete scope.car.encarLookupFeedback;delete next.encarLookupFeedback;}else{scope.car.encarLookupFeedback=feedback;next.encarLookupFeedback=feedback;}}
  try{localStorage.setItem(scope.storage,JSON.stringify(rows));}
  catch(_){if(linkChanged){if(had)scope.car.encarLinks=old;else delete scope.car.encarLinks;}if(feedbackChanged){if(hadFeedback)scope.car.encarLookupFeedback=oldFeedback;else delete scope.car.encarLookupFeedback;}snote159EncarPending.delete(scope.pendingKey);throw snote159EncarError('NETWORK','엔카 광고 정보를 저장하지 못했습니다.');}
  const saved=await flush(),published=snote159EncarPublish(pending);
  if(saved?.ok!==true||!published)throw snote159EncarError('NETWORK','엔카 광고의 서버 저장을 확인하지 못했습니다. 저장 상태를 다시 확인해 주세요.');
  // The authorized write may finish after the view closes, but never launch a
  // second operation or update that old view after its context has changed.
  scope=snote159EncarScope(base,true);snote159EncarChanged(scope);
  return {saved:true,record:structuredClone(record),excludedIds:[...(feedback?.excludedIds||[])]};
 });
 if(job)job.promise=task.then(()=>true,()=>false);snote159EncarTail=task.catch(()=>{});
 try{return await task;}finally{if(job&&snoteVehicleSaveTask===job){snoteVehicleSaveTask=null;if(snoteVehicleCurrent(view))snoteVehicleSaveBusy(false);}}
}
function snote159EncarPlanned(base){
 const scope=snote159EncarScope(base),value=base.entry==='detail'?readDetailMoney(byId('detail-sell')?.value):SnoteMoney.car(scope.car)?.sell??0;
 if(!Number.isSafeInteger(value)||value<0||value>snote159EncarMax)throw snote159EncarError('INVALID_DATA','판매예정가를 다시 확인해 주세요.');
 return value;
}
function snote159EncarPriceStored(base){
 const scope=snote159EncarScope(base,true),stored=snote159EncarRows(scope),record=snote159EncarSavedCar(scope.car);
 if(snote159EncarPending.has(scope.pendingKey))throw snote159EncarError('PENDING','엔카 광고가격의 서버 저장을 먼저 확인해 주세요.');
 if(!record||record.priceSource!=='encar'||!Number.isSafeInteger(record.priceWon)||record.priceWon<=0)throw snote159EncarError('INVALID_DATA','확인된 엔카 광고가격이 없습니다.');
 if(scope.car.moneyUnit!=='KRW'||!Number.isSafeInteger(scope.car.sell??0)||SnoteMoney.car(stored.row).sell!==(scope.car.sell??0))throw snote159EncarError('CONTEXT_CHANGED','판매예정가의 서버 저장 상태를 다시 확인해 주세요.');
 return {scope,stored,record,recordKey:JSON.stringify(record),price:scope.car.sell??0};
}
function snote159EncarPriceBaseline(context){
 if(!snoteVehicleCurrent(context)||!snoteVehicleDraftBase||!snoteVehicleSameView(snoteVehicleDraftBase.context))throw snote159EncarError('CONTEXT_CHANGED','현재 차량 입력을 다시 확인해 주세요.');
 let signature;try{signature=JSON.parse(snoteVehicleDraftBase.signature);}catch(_){}
 const fields=signature?.[0]?.filter(field=>Array.isArray(field)&&field[0]==='detail-sell');
 if(fields?.length!==1||typeof fields[0][1]!=='string')throw snote159EncarError('CONTEXT_CHANGED','현재 판매예정가 입력을 다시 확인해 주세요.');
 return fields[0][1];
}
async function snote159EncarChangePrice(base,expectedSellWon){
 if(!Number.isSafeInteger(expectedSellWon)||expectedSellWon<0||expectedSellWon>snote159EncarMax)throw snote159EncarError('INVALID_DATA','기존 판매예정가를 다시 확인해 주세요.');
 let selected=snote159EncarPriceStored(base);const context=base.entry==='detail'?snoteVehicleContext():null;
 if(!context||context.car!==selected.scope.car||!snoteVehicleCurrent(context)||context.car.status==='판매완료')throw snote159EncarError('FORBIDDEN','현재 판매 중인 차량의 판매예정가만 변경할 수 있습니다.');
 const previous=snoteVehicleUnconfirmedWrite;
 const ownPending=previous?.kind==='encar-price'&&snoteVehicleSameView(previous.context)&&previous.recordKey===selected.recordKey&&previous.expectedSellWon===expectedSellWon&&previous.priceWon===selected.record.priceWon;
 if(S.saving||S.conflict||snoteVehicleSaveTask||snoteVehicleCloseTask||previous&&!ownPending||S.queue.size&&(!ownPending||[...S.queue].some(key=>key!==selected.scope.datasetKey)))throw snote159EncarError('PENDING','진행 중인 차량 저장을 먼저 확인해 주세요.');
 const input=byId('detail-sell');if(!input||input.disabled||input.readOnly)throw snote159EncarError('FORBIDDEN','현재 판매예정가를 수정할 수 없습니다.');
 const priceWon=selected.record.priceWon,receipt=snote159EncarPriceCommits.get(base);
 if(receipt?.recordKey===selected.recordKey&&receipt.expectedSellWon===expectedSellWon&&receipt.priceWon===priceWon&&selected.price===priceWon&&!S.queue.size)return {saved:true,priceWon};
 if(!ownPending&&(selected.price!==expectedSellWon||input.value!==snote159EncarPriceBaseline(context)||snote159EncarPlanned(base)!==expectedSellWon))throw snote159EncarError('CONTEXT_CHANGED','판매예정가를 직접 수정 중입니다. 현재 입력을 먼저 저장한 뒤 다시 확인해 주세요.');
 if(!ownPending&&selected.price===priceWon)return {saved:true,priceWon};
 const job={context,promise:null};snoteVehicleSaveTask=job;snoteVehicleSaveBusy(true);let pending=ownPending?previous:null;
 const task=snote159EncarTail.catch(()=>{}).then(async()=>{
  snote159EncarScope(base,true);const prepared=await flush();snote159EncarScope(base,true);
  if(prepared?.ok!==true||S.conflict||S.queue.size)throw snote159EncarError('NETWORK','가격 변경의 서버 저장 상태를 확인하지 못했습니다.');
  if(pending){snoteVehicleAcknowledgePending(context);if(snoteVehicleUnconfirmedWrite===pending)throw snote159EncarError('NETWORK','가격 변경의 서버 저장을 아직 확인하지 못했습니다.');return {saved:true,priceWon};}
  const refreshed=snote159EncarPriceStored(base);
  if(refreshed.recordKey!==selected.recordKey||refreshed.price!==expectedSellWon||input.value!==snote159EncarPriceBaseline(context)||snote159EncarPlanned(base)!==expectedSellWon)throw snote159EncarError('CONTEXT_CHANGED','가격 확인 중 현재 입력이 변경되었습니다.');
  selected=refreshed;const {scope,stored}=selected,car=scope.car,hadSell=Object.hasOwn(car,'sell'),oldSell=car.sell,oldInput=input.value,staged=detailMoneyValue(priceWon);
  // Preserve every other original wire value, including sibling/legacy rows and
  // already-KRW mobile imports. Only this one sell field is encoded for storage.
  const wireSell=stored.row.moneyUnit==='KRW'?priceWon:SnoteMoney.storeCar({...SnoteMoney.car(stored.row),sell:priceWon}).sell;
  pending={kind:'encar-price',context,scopeKey:context.scopeKey,revision:stored.revision,recordKey:selected.recordKey,listingId:selected.record.id,expectedSellWon,priceWon,
   confirmed(){
    if(!snoteVehicleCurrent(context)||S.saving||S.conflict||S.queue.has(scope.datasetKey)||Number(S.revisions.get(scope.datasetKey))<=pending.revision||car.sell!==priceWon)return false;
    try{const row=snote159EncarRows(scope).row;return SnoteMoney.car(row).sell===priceWon&&snote159EncarSame(snote159EncarRecord(row),selected.record);}catch(_){return false;}
   },
   acknowledged(){snote159EncarPriceCommits.set(base,{recordKey:selected.recordKey,expectedSellWon,priceWon});},
   undo(){
    if(!snoteVehicleSameView(context)||car.sell!==priceWon)return false;
    try{const latest=snote159EncarRows(scope),rows=latest.rows.slice();rows[latest.index]={...latest.row,sell:stored.row.sell};if(!Object.hasOwn(stored.row,'sell'))delete rows[latest.index].sell;localStorage.setItem(scope.storage,JSON.stringify(rows));}catch(_){return false;}
    if(hadSell)car.sell=oldSell;else delete car.sell;if(input.value===staged)input.value=oldInput;updateDetailSummary();return true;
   }};
  const rows=stored.rows.slice();rows[stored.index]={...stored.row,sell:wireSell};car.sell=priceWon;input.value=staged;input.dispatchEvent(new Event('input',{bubbles:true}));
  try{localStorage.setItem(scope.storage,JSON.stringify(rows));}
  catch(_){if(hadSell)car.sell=oldSell;else delete car.sell;if(input.value===staged)input.value=oldInput;updateDetailSummary();throw snote159EncarError('NETWORK','가격 변경을 저장하지 못했습니다.');}
  snoteVehicleUnconfirmedWrite=pending;
  const saved=await flush();snote159EncarScope(base,true);
  if(saved?.ok!==true||S.conflict||S.queue.size)throw snote159EncarError('NETWORK','가격 변경의 서버 저장을 확인하지 못했습니다. 현재 입력은 유지됩니다.');
  snoteVehicleAcknowledgePending(context);if(snoteVehicleUnconfirmedWrite===pending)throw snote159EncarError('NETWORK','가격 변경의 저장 확인을 마치지 못했습니다.');
  buildStats();snote159EncarChanged(scope);return {saved:true,priceWon};
 });
 job.promise=task.then(()=>true,()=>false);snote159EncarTail=task.catch(()=>{});
 try{return await task;}finally{if(pending&&snoteVehicleUnconfirmedWrite===pending&&!snoteVehicleSameView(context))snoteVehicleUnconfirmedWrite=null;if(snoteVehicleSaveTask===job){snoteVehicleSaveTask=null;if(snoteVehicleCurrent(context))snoteVehicleSaveBusy(false);}}
}
// v2.362: best-effort duplicate guard over the vehicles this session can see.
function snote362EncarLinkedIds(car){
 const value=car?.encarLinks;if(!value||typeof value!=='object'||Array.isArray(value))return [];
 const ids=[];if(typeof value.id==='string')ids.push(value.id);
 if(Array.isArray(value.listings))for(const item of value.listings)if(item&&typeof item.id==='string')ids.push(item.id);
 return ids;
}
function snote362EncarLinkedElsewhere(base,id){
 if(!base||typeof id!=='string'||!snote159EncarId.test(id)||!Array.isArray(cars))return false;
 return cars.some(car=>car&&String(car.id)!==String(base.carId)&&snote362EncarLinkedIds(car).includes(id));
}
function snote362EncarLinkedError(){return snote159EncarError('LINKED_ELSEWHERE','이미 다른 차량에 연결된 광고번호입니다. 광고와 차량을 다시 확인해 주세요.');}
window.snoteEncarIdBridge=Object.freeze({...window.snoteEncarIdBridge,
 saved(base){try{const scope=snote159EncarScope(base);return snote159EncarSavedCar(scope.car);}catch(_){return null;}},
 rejectedIds:snote309EncarRejected,
 canWriteFeedback(base){try{snote159EncarScope(base,true);return true;}catch(_){return false;}},
 linkedElsewhere(base,id){try{return snote145EncarCurrent(base)&&snote362EncarLinkedElsewhere(base,id);}catch(_){return false;}},
 plannedPrice:snote159EncarPlanned,
 async saveLink(base,value){
  if(!value||Object.keys(value).some(key=>!['id','plate','provider','confirmed'].includes(key))||Object.hasOwn(value,'confirmed')&&value.confirmed!==true||typeof value.id!=='string'||!snote159EncarId.test(value.id)||value.plate!==base?.plate||!['overseas','encar','gloar','manual'].includes(value.provider)||value.provider==='manual'&&value.confirmed!==true)throw snote159EncarError('INVALID_DATA','조회된 엔카 광고와 차량번호를 다시 확인해 주세요.');
  const id=value.id,confirmed=value.confirmed===true,manual=value.provider==='manual';
  // v2.362: a pasted advertisement is only ever an explicit, user-confirmed choice. It cannot
  // revive an excluded advertisement or take an advertisement already linked to another vehicle.
  if(manual&&snote362EncarLinkedElsewhere(base,id))throw snote362EncarLinkedError();
  return snote159EncarSaveMetadata(base,(previous,feedback)=>{if(feedback?.excludedIds.includes(id)&&(!confirmed||manual))throw snote159EncarError('INVALID_DATA',manual?'제외한 광고는 직접 입력으로 저장할 수 없습니다.':'제외한 광고는 직접 확인한 뒤 저장해 주세요.');if(manual&&snote362EncarLinkedElsewhere(base,id))throw snote362EncarLinkedError();return previous?.id===id?previous:{version:2,plate:base.plate,id,url:snote159EncarUrl(id),verifiedAt:new Date().toISOString(),priceWon:null,priceCheckedAt:null,priceSource:null};},confirmed?previous=>{if(!previous)return null;return {...previous,excludedIds:previous.excludedIds.filter(value=>value!==id)};}:null);
 },
 async rejectLink(base,value){
  if(!value||Object.keys(value).length!==2||!['id','plate'].every(key=>Object.hasOwn(value,key))||typeof value.id!=='string'||!snote159EncarId.test(value.id)||value.plate!==base?.plate)throw snote159EncarError('INVALID_DATA','제외할 엔카 광고와 차량번호를 다시 확인해 주세요.');
  const id=value.id;
  const result=await snote159EncarSaveMetadata(base,previous=>previous?.id===id?null:previous,previous=>{
   const ids=previous?.excludedIds||[];if(ids.includes(id))return previous;
   if(ids.length>=100)throw snote159EncarError('LIMIT','제외한 광고가 100개에 도달했습니다. 차량 정보를 확인해 주세요.');
   return {version:1,plate:base.plate,excludedIds:[...ids,id]};
  });
  return {saved:result.saved,excludedIds:result.excludedIds};
 },
 async savePrice(base,value){
  if(!value||Object.keys(value).some(key=>!['id','plate','priceWon','checkedAt','source'].includes(key))||typeof value.id!=='string'||!snote159EncarId.test(value.id)||value.plate!==base?.plate||!Number.isSafeInteger(value.priceWon)||value.priceWon<=0||value.priceWon>snote159EncarMax||value.source!=='encar'||!snote159EncarDate(value.checkedAt)||Date.parse(value.checkedAt)<Date.now()-15*60*1000)throw snote159EncarError('INVALID_DATA','확인된 엔카 광고가격을 다시 조회해 주세요.');
  return snote159EncarSaveMetadata(base,previous=>{if(!previous||previous.id!==value.id)throw snote159EncarError('CONTEXT_CHANGED','저장된 광고 링크가 변경되었습니다.');return {...previous,priceWon:value.priceWon,priceCheckedAt:value.checkedAt,priceSource:'encar'};});
 },
 changePrice:snote159EncarChangePrice
});

// Private document sharing uses the authenticated vehicle owner scope.
function snoteDocumentContext(){
 if(!S.ready||S.loading||S.busy||!S.user||!S.company||!S.client||!currentUser||currentUser.username!==ownerAlias(S.user.id)||!byId('vehicle-overlay')?.classList.contains('open'))return null;
 const matches=cars.filter(c=>String(c.id)===String(activeCarId));if(matches.length!==1)return null;const car=matches[0];
 const actor=S.members.find(m=>m.user_id===S.user.id&&m.company_id===S.company.id&&m.active===true&&['dealer','admin'].includes(m.role));
 const owner=S.members.find(m=>m.company_id===S.company.id&&m.active===true&&['dealer','admin'].includes(m.role)&&ownerAlias(m.user_id)===car.ownerId);
 if(!actor||!owner||actor.role!==currentUser.role||(actor.role==='dealer'&&owner.user_id!==actor.user_id))return null;
 return {key:JSON.stringify([S.company.id,S.user.id,actor.role,owner.user_id,car.id,snote224VehicleOpen,snoteEncarLinksEpoch]),companyId:S.company.id,ownerId:owner.user_id,ownerAlias:car.ownerId,carId:String(car.id),actor:currentUser,car};
}
function snoteDocumentCurrent(base){const now=snoteDocumentContext();return !!base&&!!now&&now.key===base.key&&now.actor===base.actor&&now.car===base.car;}
window.snoteDocumentMmsBridge={context:snoteDocumentContext,current:snoteDocumentCurrent,
 async token(base){if(!snoteDocumentCurrent(base))return null;const {data,error}=await S.client.auth.getSession();return !error&&snoteDocumentCurrent(base)?data?.session?.access_token||null:null;},
 async flush(base){if(!snoteDocumentCurrent(base))throw Error('차량이나 계정이 변경되었습니다.');const result=await flush();if(!snoteDocumentCurrent(base)||result?.ok!==true||S.conflict)throw Error('기존 서버 저장을 먼저 확인해 주세요.');},
 files(base){if(!snoteDocumentCurrent(base))return [];return carFiles(base.carId).filter(row=>row.ownerId===base.ownerAlias&&row.blob&&['registration','inspection1','inspection2'].includes(row.group)).map(row=>({id:row.id,group:row.group,blob:row.blob}));},
 async refresh(base){
  if(!snoteDocumentCurrent(base))throw Error('차량이나 계정이 변경되었습니다.');
  await serverMediaRefresh({afterPending:true});
  if(!snoteDocumentCurrent(base))throw Error('차량이나 계정이 변경되었습니다.');
  const files=carFiles(base.carId).filter(row=>row.ownerId===base.ownerAlias&&SNOTE174_DOCUMENT_GROUPS.has(row.group));
  // One unavailable page must not block the other authorized documents.
  await Promise.allSettled(files.map(row=>snoteMediaEnsure(row)));
  if(!snoteDocumentCurrent(base))throw Error('차량이나 계정이 변경되었습니다.');
 }
};
// A view-scoped acknowledgement check prevents discarding an edit that a later
// successful autosave already confirmed. No payload or credentials are exposed.
window.snoteVehicleWriteState=carId=>{
 const context=snoteVehicleEditContext(String(carId));if(!context)return null;
 const key=cloudKey('cars',context.ownerId),revision=Number(S.revisions.get(key)||0);
 return Number.isSafeInteger(revision)?{key:context.key,revision,pending:S.queue.size>0,saving:S.saving}:null;
};
// End shared vehicle scope guards.

// Per-vehicle inventory finance start: update only the date and derived interest.
let snoteVehicleFinanceTail=Promise.resolve();
const snoteInventoryStartCommits=new WeakMap();
function snoteInventoryStartError(code,message){return Object.assign(new Error(message),{code,userMessage:message});}
function snoteInventoryStartStamp(car){return JSON.stringify([Object.hasOwn(car,'inventoryStartedAt'),car.inventoryStartedAt??null]);}
function snoteInventoryStartBasis(car){return JSON.stringify([car.purchaseAt??null,car.inventoryLoan??null,car.inventoryLender??null,car.status??null,car.soldAt??null]);}
function snoteInventoryStartContext(){
 const pending=snoteVehicleUnconfirmedWrite;if(pending?.kind==='inventory-start'&&snoteVehicleCurrent(pending.context)&&pending.confirmed?.()===true)snoteVehicleAcknowledgePending(pending.context);
 if(snoteVehicleUnconfirmedWrite===pending&&pending?.kind==='inventory-start'&&snoteVehicleCurrent(pending.context))return pending.base;
 const vehicle=snoteVehicleContext(),scope=vehicle?.cloud&&window.snoteVehicleEditBridge?.context(String(vehicle.id));
 if(!vehicle||!scope?.canWrite||vehicle.car.status==='판매완료'||vehicle.car.moneyUnit!=='KRW')return null;
 return {vehicle,scope,car:vehicle.car,key:scope.key,stamp:snoteInventoryStartStamp(vehicle.car),basis:snoteInventoryStartBasis(vehicle.car)};
}
function snoteInventoryStartAssert(base){
 if(!base||!snoteVehicleCurrent(base.vehicle))throw snoteInventoryStartError('CONTEXT_CHANGED','현재 차량과 로그인 상태를 다시 확인해 주세요.');
 const scope=snoteVehicleEditContext(base.scope?.carId);
 if(!scope||scope.key!==base.scope.key||scope.actor!==base.scope.actor||scope.client!==base.scope.client||scope.user!==base.scope.user||scope.company!==base.scope.company||scope.car!==base.scope.car)throw snoteInventoryStartError('CONTEXT_CHANGED','현재 차량과 로그인 상태를 다시 확인해 주세요.');
 if(!scope.canWrite||scope.key!==base.key||scope.car!==base.car||scope.car.status==='판매완료'||scope.car.moneyUnit!=='KRW')throw snoteInventoryStartError('FORBIDDEN','판매 중인 본인 차량의 재고 시작일만 변경할 수 있습니다.');
 return scope;
}
function snoteInventoryStartStored(base){
 const scope=snoteInventoryStartAssert(base),key=cloudKey('cars',scope.ownerId),storage=storageKey('cars',scope.ownerAlias),revision=Number(S.revisions.get(key));
 let payload;try{payload=JSON.parse(localStorage.getItem(storage)||'null');}catch(_){}
 const rows=Array.isArray(payload)?payload.filter(car=>String(car?.id)===scope.carId&&car.ownerId===scope.ownerAlias):[];
 if(!Number.isSafeInteger(revision)||revision<1||rows.length!==1||snoteInventoryStartStamp(rows[0])!==snoteInventoryStartStamp(scope.car)||snoteInventoryStartBasis(SnoteMoney.car(rows[0]))!==snoteInventoryStartBasis(scope.car))throw snoteInventoryStartError('CONTEXT_CHANGED','차량의 서버 저장 상태를 먼저 확인해 주세요.');
 return {scope,key,storage,revision,row:rows[0]};
}
function snoteInventoryStartDate(value){
 const model=globalThis.SnoteInventoryInterest;
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||model?.startDate({inventoryStartedAt:value})!==value||value>model.today())throw snoteInventoryStartError('INVALID_DATE','재고 시작일은 오늘 이전의 올바른 날짜로 입력해 주세요.');
 return value;
}
window.snoteInventoryStartBridge=Object.freeze({
 context:snoteInventoryStartContext,
 current(base){try{snoteInventoryStartAssert(base);return true;}catch(_){return false;}},
 read(base){const scope=snoteInventoryStartAssert(base),pending=snoteVehicleUnconfirmedWrite;return {startDate:globalThis.SnoteInventoryInterest.startDate(scope.car),explicit:Object.hasOwn(scope.car,'inventoryStartedAt'),today:globalThis.SnoteInventoryInterest.today(),pendingDate:pending?.kind==='inventory-start'&&pending.base===base?pending.startDate:null};},
 preview(base,value){snoteInventoryStartAssert(base);const date=typeof value==='string'?value:'';snote239InterestPreview={context:base.vehicle,date};updateDetailSummary();return snote239DetailInterest()?.result||{ready:false};},
 clearPreview(base){return snote239ClearInterestPreview(base?.vehicle);},
 async save(base,value){
  const completed=snoteVehicleUnconfirmedWrite;if(completed?.kind==='inventory-start'&&snoteVehicleCurrent(completed.context)&&completed.confirmed?.()===true)snoteVehicleAcknowledgePending(completed.context);
  const date=snoteInventoryStartDate(value);let stored=snoteInventoryStartStored(base);
  const previous=snoteVehicleUnconfirmedWrite,ownPending=previous?.kind==='inventory-start'&&snoteVehicleSameView(previous.context)&&previous.scopeKey===base.key&&previous.originalStamp===base.stamp&&previous.startDate===date;
  if(S.saving||S.conflict||snoteVehicleSaveTask||snoteVehicleCloseTask||previous&&!ownPending||S.queue.size&&(!ownPending||[...S.queue].some(key=>key!==stored.key)))throw snoteInventoryStartError('PENDING','진행 중인 차량 저장을 먼저 확인해 주세요.');
  const receipt=snoteInventoryStartCommits.get(base);
  if(!ownPending&&receipt===date&&base.car.inventoryStartedAt===date&&!S.queue.size)return {ok:true,saved:true,startDate:date};
  if(!ownPending&&(snoteInventoryStartStamp(base.car)!==base.stamp||snoteInventoryStartBasis(base.car)!==base.basis))throw snoteInventoryStartError('CONTEXT_CHANGED','재고 시작일이나 금융 정보가 변경되었습니다. 다시 열어 확인해 주세요.');
  if(!ownPending&&base.car.inventoryStartedAt===date)return {ok:true,saved:true,startDate:date};
  const context=base.vehicle,job={context,promise:null};snoteVehicleSaveTask=job;snoteVehicleSaveBusy(true);let pending=ownPending?previous:null;
  const task=snoteVehicleFinanceTail.catch(()=>{}).then(async()=>{
   snoteInventoryStartAssert(base);const prepared=await flush();snoteInventoryStartAssert(base);
   if(prepared?.ok!==true||S.conflict||S.queue.size)throw snoteInventoryStartError('NETWORK','기존 차량 자료의 서버 저장을 먼저 확인해 주세요.');
   if(pending){snoteVehicleAcknowledgePending(context);if(snoteVehicleUnconfirmedWrite===pending)throw snoteInventoryStartError('NETWORK','재고 시작일의 서버 저장을 아직 확인하지 못했습니다.');return {ok:true,saved:true,startDate:date};}
   stored=snoteInventoryStartStored(base);
   if(snoteInventoryStartStamp(base.car)!==base.stamp||snoteInventoryStartBasis(base.car)!==base.basis)throw snoteInventoryStartError('CONTEXT_CHANGED','재고 시작일이나 금융 정보가 변경되었습니다. 현재 입력은 유지됩니다.');
   const car=base.car,oldDate={had:Object.hasOwn(car,'inventoryStartedAt'),value:car.inventoryStartedAt},hadCosts=Object.hasOwn(car,'costs'),oldInterest={had:Object.hasOwn(car.costs||{},'inventoryInterest'),value:car.costs?.inventoryInterest},oldSnapshot={had:Object.hasOwn(car,'inventoryInterestSnapshot'),value:car.inventoryInterestSnapshot};
   const next={...car,inventoryStartedAt:date},interest=snote239Interest(next),snapshot=interest.ready?globalThis.SnoteInventoryInterest.snapshot(next,snoteInventoryLendersFor(next)):null;
   const restoreDate=()=>{if(oldDate.had)car.inventoryStartedAt=oldDate.value;else delete car.inventoryStartedAt;};
   const restoreInterest=()=>{const costs={...(car.costs||{})};if(oldInterest.had)costs.inventoryInterest=oldInterest.value;else delete costs.inventoryInterest;if(!hadCosts&&!Object.keys(costs).length)delete car.costs;else car.costs=costs;};
   const restoreSnapshot=()=>{if(oldSnapshot.had)car.inventoryInterestSnapshot=oldSnapshot.value;else delete car.inventoryInterestSnapshot;};
   car.inventoryStartedAt=date;if(interest.ready){car.costs={...(car.costs||{}),inventoryInterest:interest.amountWon};car.inventoryInterestSnapshot=snapshot;}
   const wire=SnoteMoney.storeCar(car),snapshotWire=wire.inventoryInterestSnapshot;
   pending={kind:'inventory-start',base,context,scopeKey:base.key,originalStamp:base.stamp,startDate:date,revision:stored.revision,
    confirmed(){
     const revision=Number(S.revisions.get(stored.key));
     if(!snoteVehicleCurrent(context)||S.saving||S.conflict||S.queue.size||!Number.isSafeInteger(revision)||revision<=pending.revision||car.inventoryStartedAt!==date)return false;
     let payload;try{payload=JSON.parse(localStorage.getItem(stored.storage)||'null');}catch(_){}
     const rows=Array.isArray(payload)?payload.filter(row=>String(row?.id)===base.scope.carId&&row.ownerId===base.scope.ownerAlias):[];
     return rows.length===1&&rows[0].inventoryStartedAt===date&&(!interest.ready||(SnoteMoney.car(rows[0]).costs?.inventoryInterest===interest.amountWon&&cloudSamePayload(rows[0].inventoryInterestSnapshot,snapshotWire)));
    },
    acknowledged(){snoteInventoryStartCommits.set(base,date);},
    undo(){
     if(!snoteVehicleSameView(context)||car.inventoryStartedAt!==date)return false;
     const current={date:car.inventoryStartedAt,costs:car.costs,snapshot:car.inventoryInterestSnapshot};restoreDate();
     if(interest.ready&&car.costs?.inventoryInterest===interest.amountWon)restoreInterest();
     if(interest.ready&&cloudSamePayload(car.inventoryInterestSnapshot,snapshot))restoreSnapshot();
     if(!persistCars(base.scope.ownerAlias)){car.inventoryStartedAt=current.date;car.costs=current.costs;car.inventoryInterestSnapshot=current.snapshot;return false;}updateDetailSummary();return true;
    }};
   if(!persistCars(base.scope.ownerAlias)){restoreDate();if(interest.ready){restoreInterest();restoreSnapshot();}throw snoteInventoryStartError('NETWORK','브라우저에 재고 시작일을 저장하지 못했습니다.');}
   snoteVehicleUnconfirmedWrite=pending;updateDetailSummary();
   const saved=await flush();snoteInventoryStartAssert(base);
   if(saved?.ok!==true||S.conflict||S.queue.size)throw snoteInventoryStartError('NETWORK','재고 시작일의 서버 저장을 확인하지 못했습니다. 다시 저장하거나 차량 저장 상태를 확인해 주세요.');
   snoteVehicleAcknowledgePending(context);if(snoteVehicleUnconfirmedWrite===pending)throw snoteInventoryStartError('NETWORK','재고 시작일의 저장 확인을 마치지 못했습니다.');
   buildStats();if(typeof renderCars==='function')renderCars();
   return {ok:true,saved:true,startDate:date};
  });
  job.promise=task.then(()=>true,()=>false);snoteVehicleFinanceTail=task.catch(()=>{});
  try{return await task;}finally{if(pending&&snoteVehicleUnconfirmedWrite===pending&&!snoteVehicleSameView(context))snoteVehicleUnconfirmedWrite=null;if(snoteVehicleSaveTask===job){snoteVehicleSaveTask=null;if(snoteVehicleCurrent(context))snoteVehicleSaveBusy(false);}}
 }
});

// A settlement can update only its financial document; the API returns the
// canonical owner snapshot so later vehicle edits retain that server write.
let snote221IncomeEpoch=0;
function snote221IncomeError(code,message){return Object.assign(new Error(message),{code});}
function snote221ResetIncome(){snoteEncarLinksReset();snote222ResetContractSession();snote221IncomeEpoch++;window.snoteResetWorkspaceUi?.();window.snoteResetDocumentMms?.();window.snoteResetIncomeSettlement?.();}
function snote221IncomeContext(carId){
 carId=String(carId);const matches=cars.filter(car=>String(car.id)===carId);if(matches.length!==1||!currentUser)return null;
 const car=matches[0];
 if(S.user||S.ready||S.busy){
  if(!S.ready||S.loading||!S.client||!S.user||!S.company||currentUser.username!==ownerAlias(S.user.id))return null;
  const actor=S.members.find(member=>member.user_id===S.user.id&&member.company_id===S.company.id&&member.active===true&&['admin','dealer','accountant'].includes(member.role));
  const owner=S.members.find(member=>ownerAlias(member.user_id)===car.ownerId&&member.company_id===S.company.id&&member.active===true);
  if(!actor||!owner||(actor.role==='dealer'&&owner.user_id!==S.user.id))return null;
  return {key:[S.company.id,S.user.id,owner.user_id,carId,snote221IncomeEpoch].join(':'),mode:'cloud',companyId:S.company.id,userId:S.user.id,ownerId:owner.user_id,carId,canEdit:true};
 }
 if(String(currentUser.username).startsWith('cld_')||!snoteWorkspaceVisible()||!canManageCar(car))return null;
 return {key:['demo',currentUser.company,currentUser.username,car.ownerId,carId,snote221IncomeEpoch].join(':'),mode:'demo',companyId:'demo:'+String(currentUser.company||''),userId:currentUser.username,ownerId:car.ownerId,carId,canEdit:true};
}
function snote221IncomeCurrent(base){return !!base&&snote221IncomeContext(base.carId)?.key===base.key;}
function snote221CheckIncome(base){if(!snote221IncomeCurrent(base))throw snote221IncomeError('CONTEXT_CHANGED','로그인 또는 정산 차량이 변경되었습니다.');}
function snote221IncomeCacheConflict(){S.conflict=true;showStatus('● 소득정산은 서버 저장됨 · 차량 자료 다시 불러오기 필요','error');}
function snote221IncomeSameJson(left,right){
 if(left===right)return true;
 if(left===null||right===null||typeof left!=='object'||typeof right!=='object'||Array.isArray(left)!==Array.isArray(right))return false;
 if(Array.isArray(left))return left.length===right.length&&left.every((value,index)=>snote221IncomeSameJson(value,right[index]));
 const keys=Object.keys(left);return keys.length===Object.keys(right).length&&keys.every(key=>Object.hasOwn(right,key)&&snote221IncomeSameJson(left[key],right[key]));
}
window.snoteIncomeSettlementBridge={
 context(carId){const context=snote221IncomeContext(carId);return context&&cars.find(car=>String(car.id)===String(carId))?.status==='판매완료'?context:null;},
 current:snote221IncomeCurrent,
 async prepare(base){
  snote221CheckIncome(base);
  const result=await flush();snote221CheckIncome(base);
  if(result?.ok!==true||S.conflict)throw snote221IncomeError('NETWORK','서버에 반영하지 못한 차량 자료가 있습니다. 기존 저장 상태를 먼저 확인해 주세요.');
  const key=cloudKey('cars',base.ownerId);
  return {raw:localStorage.getItem(storageKey('cars',ownerAlias(base.ownerId))),revision:Number(S.revisions.get(key)||0)};
 },
 async token(base){snote221CheckIncome(base);const {data,error}=await S.client.auth.getSession();snote221CheckIncome(base);if(error)throw snote221IncomeError('UNAUTHORIZED','온라인 로그인 상태를 확인해 주세요.');return data?.session?.access_token||null;},
 async apply(base,data,snapshot){
  snote221CheckIncome(base);
  const key=cloudKey('cars',base.ownerId),storage=storageKey('cars',ownerAlias(base.ownerId)),revision=Number(data.revision);
  const selected=Array.isArray(data.payload)?data.payload.filter(car=>String(car?.id)===base.carId):[];
  if(!snapshot||!Number.isSafeInteger(revision)||revision<snapshot.revision||selected.length!==1||selected[0].incomeSettlement?.document?.cells?.H50){snote221IncomeCacheConflict();return false;}
  // Never advance a revision when a local edit prevents applying its payload.
  // Keeping the old revision and blocking flush protects the saved settlement.
  if(S.conflict||S.queue.has(key)||localStorage.getItem(storage)!==snapshot.raw||Number(S.revisions.get(key)||0)!==snapshot.revision){snote221IncomeCacheConflict();return false;}
  try{const raw=JSON.stringify(data.payload);if(revision===snapshot.revision&&!snote221IncomeSameJson(JSON.parse(snapshot.raw),data.payload)){snote221IncomeCacheConflict();return false;}originalSet.call(localStorage,storage,raw);S.revisions.set(key,revision);loadCarsForUser();buildStats();renderCars();return true;}
  catch(_){snote221IncomeCacheConflict();return false;}
 },
 demoSource(base){snote221CheckIncome(base);const car=cars.find(value=>String(value.id)===base.carId);return {car,dealerName:dealerLabel(car),companyName:currentUser.company||'',lenders:snoteInventoryLendersFor(car)};}
};


let snote135OrderIdentity=null,snote135OrderEpoch=0,snote135OrderStore=null;
function snote135OrderContext(){
 const member=snoteCompanyActor();
 if(!S.ready||S.loading||!S.client||!S.user||!S.company||!member||!currentUser||currentUser.username!==ownerAlias(S.user.id)||currentUser.role!==member.role)return null;
 const old=snote135OrderIdentity;
 if(!old||old.user!==S.user||old.actor!==currentUser||old.client!==S.client||old.company!==S.company.id||old.role!==member.role){snote135OrderIdentity={user:S.user,actor:currentUser,client:S.client,company:S.company.id,role:member.role};snote135OrderEpoch++;}
 return {ready:true,key:JSON.stringify([S.company.id,S.user.id,member.role,snote135OrderEpoch]),actorId:S.user.id,companyId:S.company.id,role:member.role};
}
function snote135OrderCurrent(context){const now=snote135OrderContext();return !!context&&!!now&&['key','actorId','companyId','role'].every(key=>context[key]===now[key]);}
function snote135GetOrderStore(){
 if(!snote135OrderStore&&window.SnoteWorkspaceOrderStore)snote135OrderStore=window.SnoteWorkspaceOrderStore.create({
  context:snote135OrderContext,
  async pin(context){
   if(!snote135OrderCurrent(context))throw Error('로그인 또는 상사가 변경되었습니다.');
   const profile=snoteProfileContext(),bound=await snoteProfilePinned(profile);
   const current=()=>snote135OrderCurrent(context)&&snoteProfileCurrent(profile);
   if(!current()||bound.user.id!==context.actorId||profile.companyId!==context.companyId)throw Error('본인 계정 인증을 확인해 주세요.');
   return {accessToken:bound.token,url:bound.url,anonKey:bound.key,current,async readUser(){if(!current())throw Error('로그인 또는 상사가 변경되었습니다.');const result=await profile.client.auth.getUser(bound.token);if(!current())throw Error('로그인 또는 상사가 변경되었습니다.');if(result.error)throw result.error;return result.data?.user;}};
  },
  onConfirmedUser(user,context){if(snote135OrderCurrent(context)&&user?.id===context.actorId){const prefix='snote_order_v1_'+context.companyId+'_'+context.role+'_',order=Object.fromEntries(Object.entries(user.user_metadata||{}).filter(([key])=>key.startsWith(prefix)));S.user.user_metadata={...S.user.user_metadata,...order};}}
 });
 return snote135OrderStore;
}
window.snoteWorkspaceOrderBridge=Object.freeze({context:snote135OrderContext,current:snote135OrderCurrent,read(context,section){const store=snote135GetOrderStore();if(!store)throw Error('메뉴 순서 저장을 준비하고 있습니다.');return store.read(context,section);},save(context,section,ids){const store=snote135GetOrderStore();if(!store)throw Error('메뉴 순서 저장을 준비하고 있습니다.');return store.save(context,section,ids);}});

// Personal schedules use their own verified identity, independent of finance grants.
let snote205SchedulerEpoch=0,snote205SchedulerIdentity=null,snote205SchedulerAuthInvalid=false,snote206VehicleCalendarLoadedScope=null,snote279VehicleCalendarCache=null;
function snote205SchedulerError(code){
 const messages={CONTEXT_CHANGED:'로그인 또는 상사가 변경되었습니다.',FORBIDDEN:'개인 일정의 이용 권한을 확인해 주세요.',EVENT_UNAVAILABLE:'일정이 변경되었거나 삭제되었습니다. 다시 불러와 주세요.',CONFLICT:'다른 화면에서 일정이 변경되었습니다. 입력한 내용을 확인한 뒤 다시 저장해 주세요.',INVALID_DATA:'일정의 날짜와 입력 내용을 확인해 주세요.',INVALID_RESPONSE:'일정의 서버 응답을 확인하지 못했습니다.',RESPONSE_TOO_LARGE:'일정을 나누어 불러와야 합니다.',READ_TIMEOUT:'일정 조회 시간이 초과되었습니다.',SCHEDULE_SNAPSHOT_CHANGED:'조회 중 일정이 변경되었습니다. 다시 확인해 주세요.',SETUP_REQUIRED:'일정 저장 연결을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.',NETWORK:'일정 처리 결과를 확인하지 못했습니다. 입력한 내용은 유지됩니다.'};
 return Object.assign(new Error(messages[code]||messages.NETWORK),{code:code==='EVENT_UNAVAILABLE'?'SCHEDULE_EVENT_UNAVAILABLE':code});
}
function snote205SchedulerContext(){
 const member=S.members.find(row=>row.user_id===S.user?.id&&row.company_id===S.company?.id&&row.active===true);
 if(snote205SchedulerAuthInvalid||!S.ready||S.loading||!S.client||!S.user?.id||!S.company?.id||!member||!['admin','dealer','accountant'].includes(member.role)||!currentUser||currentUser.username!==ownerAlias(S.user.id)||currentUser.role!==member.role||gate.hidden!==true)return null;
 const session=snoteIdleVerifiedSessions.get(S.client)?.sessionId||null,old=snote205SchedulerIdentity;
 if(!old||old.actor!==currentUser||old.client!==S.client||old.userId!==S.user.id||old.companyId!==S.company.id||old.role!==member.role||old.session!==session||old.navigation!==snoteNavigationSession){
  snote205SchedulerIdentity={actor:currentUser,client:S.client,userId:S.user.id,companyId:S.company.id,role:member.role,session,navigation:snoteNavigationSession};snote205SchedulerEpoch++;
 }
 return {ready:true,key:JSON.stringify([S.company.id,S.user.id,member.role,snote205SchedulerEpoch]),actorId:S.user.id,companyId:S.company.id,role:member.role};
}
function snote205SchedulerCurrent(expected){const now=snote205SchedulerContext();return !!now&&!!expected&&['key','actorId','companyId','role','ready'].every(field=>now[field]===expected[field]);}
function snote205SchedulerAssert(expected){if(!snote205SchedulerCurrent(expected))throw snote205SchedulerError('CONTEXT_CHANGED');}
window.snoteResetDealerScheduler=()=>{
 snote205SchedulerEpoch++;snote205SchedulerIdentity=null;snote206VehicleCalendarLoadedScope=null;snote279VehicleCalendarCache=null;
 window.SnoteDealerSchedulerUI?.reset?.();
 window.SnoteGoogleCalendarSettings?.reset?.();
};
async function snote205SchedulerRpc(expected,name,args,{signal}={}){
 snote205SchedulerAssert(expected);if(signal?.aborted)throw snote205SchedulerError('NETWORK');
 const profile=snoteProfileContext();if(!profile||profile.userId!==expected.actorId||profile.companyId!==expected.companyId)throw snote205SchedulerError('CONTEXT_CHANGED');
 let authTimer,bound;
 try{bound=await Promise.race([snoteProfilePinned(profile),new Promise((_,reject)=>{authTimer=setTimeout(()=>reject(snote205SchedulerError('NETWORK')),12000);})]);}
 catch(error){snote205SchedulerAssert(expected);throw snote205SchedulerError(error?.code==='42501'?'FORBIDDEN':error?.code==='SNOTE_PROFILE_CONTEXT'?'CONTEXT_CHANGED':'NETWORK');}
 finally{clearTimeout(authTimer);}
 snote205SchedulerAssert(expected);snoteProfileAssert(profile);
 if(bound.user?.id!==expected.actorId)throw snote205SchedulerError('FORBIDDEN');
 if(snote205SchedulerIdentity?.session&&snoteIdleSessionId(bound.session)!==snote205SchedulerIdentity.session)throw snote205SchedulerError('CONTEXT_CHANGED');
 const origin=new URL(bound.url);if(origin.protocol!=='https:'||!origin.hostname.endsWith('.supabase.co')||origin.username||origin.password||origin.port)throw snote205SchedulerError('FORBIDDEN');
 let timedOut=false;const controller=new AbortController(),timer=setTimeout(()=>{timedOut=true;controller.abort();},15000),cancel=()=>controller.abort();if(signal?.aborted)controller.abort();else signal?.addEventListener('abort',cancel,{once:true});
 let reader;
 try{
  // Pin the checked token: a shared Auth client's later account cannot become the writer.
  if(signal?.aborted)throw snote205SchedulerError('NETWORK');
  const response=await fetch(origin.origin+'/rest/v1/rpc/'+name,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{apikey:bound.key,Authorization:'Bearer '+bound.token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(args),signal:controller.signal});
  snote205SchedulerAssert(expected);snoteProfileAssert(profile);
  if([401,403].includes(response.status))throw snote205SchedulerError('FORBIDDEN');
  reader=response.body?.getReader();if(!reader)throw snote205SchedulerError('INVALID_RESPONSE');
  const chunks=[];let size=0;
  // The bounded calendar and three agendas may include 650 full Unicode notes.
  for(;;){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>8388608)throw snote205SchedulerError('RESPONSE_TOO_LARGE');chunks.push(part.value);}
  snote205SchedulerAssert(expected);snoteProfileAssert(profile);
  const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.length;}
  let data;try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch(_){throw snote205SchedulerError('INVALID_RESPONSE');}
  if(!response.ok||data?.ok===false){
   const raw=data?.code,known={SCHEDULE_EVENT_UNAVAILABLE:'EVENT_UNAVAILABLE',SCHEDULE_CONTEXT_CHANGED:'FORBIDDEN',SCHEDULE_CONFLICT:'CONFLICT',SCHEDULE_INVALID_EVENT:'INVALID_DATA',SCHEDULE_INVALID_MONTH:'INVALID_DATA',SCHEDULE_INVALID_REVISION:'INVALID_DATA',SCHEDULE_CLIENT_UPDATE_REQUIRED:'INVALID_DATA',SCHEDULE_SNAPSHOT_CHANGED:'SCHEDULE_SNAPSHOT_CHANGED'};
   const error=snote205SchedulerError(data?.message==='SCHEDULE_CLIENT_UPDATE_REQUIRED'?'SCHEDULE_CLIENT_UPDATE_REQUIRED':Object.hasOwn(known,data?.message)?known[data.message]:raw==='40001'?'CONFLICT':raw==='42501'||[401,403].includes(response.status)?'FORBIDDEN':raw==='22023'?'INVALID_DATA':['PGRST202','42883','42P01'].includes(raw)?'SETUP_REQUIRED':'NETWORK');
   if(raw==='PGRST202'){error.rpcCode=raw;error.rpcName=name;}throw error;
  }
  if(timedOut||signal?.aborted)throw snote205SchedulerError('NETWORK');
  return data;
 }catch(error){snote205SchedulerAssert(expected);if(['CONTEXT_CHANGED','FORBIDDEN'].includes(error?.code))throw error;if(timedOut&&!signal?.aborted)throw snote205SchedulerError('READ_TIMEOUT');if(['CONTEXT_CHANGED','FORBIDDEN','SCHEDULE_EVENT_UNAVAILABLE','SCHEDULE_CLIENT_UPDATE_REQUIRED','CONFLICT','INVALID_DATA','INVALID_RESPONSE','RESPONSE_TOO_LARGE','READ_TIMEOUT','SCHEDULE_SNAPSHOT_CHANGED','SETUP_REQUIRED','NETWORK'].includes(error?.code))throw error;throw snote205SchedulerError('NETWORK');}
 finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);controller.abort();if(reader)try{void reader.cancel().catch(()=>{});}catch(_){} }
}
let snote355ScheduleLive=null;
function snote355ScheduleWatch(expected,onWake,onStatus){
  snote321CalendarAssert(expected);const client=S.client,session=snoteIdleVerifiedSessions.get(client)?.sessionId;
  let live=snote355ScheduleLive;
  if(live&&(live.client!==client||live.context.key!==expected.key||live.session!==session)){live.active=false;try{void live.client.removeChannel(live.channel);}catch{}snote355ScheduleLive=live=null;}
  const listener={onWake,onStatus};
  if(!live){
   live={client,context:expected,session,active:true,channel:null,listeners:new Set([listener])};snote355ScheduleLive=live;
   const current=()=>live.active&&snote355ScheduleLive===live&&S.client===client&&snote321CalendarCurrent(expected)&&snoteIdleVerifiedSessions.get(client)?.userId===expected.actorId&&snoteIdleVerifiedSessions.get(client)?.sessionId===session;
   const notify=(kind,value)=>{if(current())for(const item of [...live.listeners])try{item[kind]?.(value);}catch{/* A view callback cannot control another subscriber. */}};
  // The shared client's Auth callback supplies its current JWT. Installing a
  // captured token here could overwrite other channels after an account change.
   try{live.channel=client.channel('snote:schedule:'+expected.companyId+':'+expected.actorId,{config:{private:true,broadcast:{self:false,ack:false}}})
    .on('broadcast',{event:'changed'},message=>{const value=message?.payload;if(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===1&&typeof value.revision==='string'&&/^(?:0|[1-9]\d{0,18})$/.test(value.revision))notify('onWake',value.revision);})
    .on('broadcast',{event:'status'},message=>{const value=message?.payload;if(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===0)notify('onStatus','CHANGED');})
    .subscribe(status=>notify('onStatus',status));}catch(error){live.active=false;if(snote355ScheduleLive===live)snote355ScheduleLive=null;throw error;}
  }
  live.listeners.add(listener);let active=true;return()=>{if(!active)return;active=false;live.listeners.delete(listener);if(!live.listeners.size&&live.active){live.active=false;try{void live.client.removeChannel(live.channel);}catch{}if(snote355ScheduleLive===live)snote355ScheduleLive=null;}};
}
window.snoteDealerSchedulerBridge=Object.freeze({
 schemaVersion:3,pagedReads:true,context:snote205SchedulerContext,current:snote205SchedulerCurrent,watch:snote355ScheduleWatch,
 async revision(expected,settings){snote321CalendarAssert(expected);const value=await snote205SchedulerRpc(expected,'snote_schedule_live_status_v1',{p_expected_company_id:expected.companyId},settings);snote321CalendarAssert(expected);if(value?.ok!==true||value.companyId!==expected.companyId||value.ownerId!==expected.actorId||typeof value.revision!=='string'||!/^(?:0|[1-9]\d{0,18})$/.test(value.revision))throw snote205SchedulerError('INVALID_RESPONSE');return value;},
 async listMonth(expected,month,settings){
  const args={p_expected_company_id:expected.companyId,p_month:month},loadBase=async()=>{try{return await snote205SchedulerRpc(expected,'snote_schedule_list_v3',args,settings);}catch(error){if(error?.rpcCode!=='PGRST202'||error.rpcName!=='snote_schedule_list_v3')throw error;snote205SchedulerAssert(expected);return snote205SchedulerRpc(expected,'snote_schedule_list_v2',args,settings);}};
  const complete=window.SnoteCalendarComplete;
  if(typeof complete?.read!=='function'){const value=await loadBase();if([2,3].includes(value?.schemaVersion)&&Object.values(value.truncated||{}).some(flag=>flag===true))throw snote205SchedulerError('SETUP_REQUIRED');return value;}
  return complete.read({context:expected,month,loadBase,signal:settings?.signal,current:()=>snote205SchedulerCurrent(expected),model:window.SnoteDealerSchedulerData?.model,
   loadSection:(section,offset,revision)=>snote205SchedulerRpc(expected,'snote_schedule_section_v1',{...args,p_section:section,p_offset:offset,p_expected_live_revision:revision},settings),
   loadRevision:()=>snote205SchedulerRpc(expected,'snote_schedule_live_status_v1',{p_expected_company_id:expected.companyId},settings)});
 },
 async save(expected,event,revision){const args={p_expected_company_id:expected.companyId,p_event:event,p_expected_revision:revision};try{return await snote205SchedulerRpc(expected,'snote_schedule_save_v3',args);}catch(error){if(error?.rpcCode!=='PGRST202'||error.rpcName!=='snote_schedule_save_v3')throw error;snote205SchedulerAssert(expected);if(event?.extended)throw snote205SchedulerError('SCHEDULE_CLIENT_UPDATE_REQUIRED');return snote205SchedulerRpc(expected,'snote_schedule_save',args);}},
 exception(expected,id,occurrenceId,event,revision,cancelled=false){return snote205SchedulerRpc(expected,'snote_schedule_exception_v3',{p_expected_company_id:expected.companyId,p_event_id:id,p_occurrence_id:occurrenceId,p_event:event,p_expected_revision:revision,p_cancelled:cancelled});},
 async remove(expected,id,revision){const args={p_expected_company_id:expected.companyId,p_event_id:id,p_expected_revision:revision};try{return await snote205SchedulerRpc(expected,'snote_schedule_delete_v3',args);}catch(error){if(error?.rpcCode!=='PGRST202'||error.rpcName!=='snote_schedule_delete_v3')throw error;snote205SchedulerAssert(expected);return snote205SchedulerRpc(expected,'snote_schedule_delete',args);}}
});

// A separate Google account is attached only to this exact S-NOTE owner/session.
// Google credentials stay on the server; this gateway carries only the existing S-NOTE JWT.
function snote321CalendarContext(){
 const context=snote205SchedulerContext(),verified=snoteIdleVerifiedSessions.get(S.client);
 return context&&verified?.userId===context.actorId&&verified.sessionId?context:null;
}
function snote321CalendarCurrent(expected){const now=snote321CalendarContext();return !!expected&&!!now&&['key','actorId','companyId','role','ready'].every(key=>expected[key]===now[key]);}
function snote321CalendarError(code='GOOGLE_CALENDAR_UNAVAILABLE'){return Object.assign(Error('Google 캘린더 연결 상태를 확인해 주세요.'),{code});}
function snote321CalendarAssert(expected){if(!snote321CalendarCurrent(expected))throw snote321CalendarError('CONTEXT_CHANGED');}
async function snote321CalendarRequest(expected,action,payload={}){
 snote321CalendarAssert(expected);
 if(!payload||typeof payload!=='object'||Array.isArray(payload))throw snote321CalendarError('INVALID_REQUEST');
 const profile=snoteProfileContext(),verified=snoteIdleVerifiedSessions.get(S.client),sessionId=verified?.sessionId;
 if(!profile||profile.userId!==expected.actorId||profile.companyId!==expected.companyId||!sessionId)throw snote321CalendarError('CONTEXT_CHANGED');
 let bound,authTimer;
 try{bound=await Promise.race([snoteProfilePinned(profile),new Promise((_,reject)=>{authTimer=setTimeout(()=>reject(snote321CalendarError()),12000);})]);}
 catch(error){snote321CalendarAssert(expected);throw snote321CalendarError(error?.code==='42501'?'FORBIDDEN':error?.code==='SNOTE_PROFILE_CONTEXT'?'CONTEXT_CHANGED':'GOOGLE_CALENDAR_UNAVAILABLE');}
 finally{clearTimeout(authTimer);}
 const current=()=>{snote321CalendarAssert(expected);snoteProfileAssert(profile);if(bound.user?.id!==expected.actorId||snoteIdleSessionId(bound.session)!==sessionId||snoteIdleVerifiedSessions.get(profile.client)?.sessionId!==sessionId)throw snote321CalendarError('CONTEXT_CHANGED');};current();
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),22000);let reader;
 try{
  const endpoint=new URL('/api/google-calendar',window.location.href);if(endpoint.origin!==window.location.origin||endpoint.username||endpoint.password||!['https:','http:'].includes(endpoint.protocol))throw snote321CalendarError('FORBIDDEN');
  const response=await fetch(endpoint.href,{method:'POST',credentials:action==='connect'?'same-origin':'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{Authorization:'Bearer '+bound.token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({companyId:expected.companyId,action,payload}),signal:controller.signal});current();
  if(!/^application\/json(?:;|$)/i.test(response.headers.get('Content-Type')||''))throw snote321CalendarError('INVALID_RESPONSE');
  reader=response.body?.getReader();if(!reader)throw snote321CalendarError('INVALID_RESPONSE');const chunks=[];let size=0;
  for(;;){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>196608)throw snote321CalendarError('INVALID_RESPONSE');chunks.push(part.value);}current();
  const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.byteLength;}
  let result;try{result=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch(_){throw snote321CalendarError('INVALID_RESPONSE');}
  if(!response.ok||result?.ok===false){const code=typeof result?.code==='string'&&/^[A-Z][A-Z0-9_]{0,99}$/.test(result.code)?result.code:[401,403].includes(response.status)?'FORBIDDEN':'GOOGLE_CALENDAR_UNAVAILABLE';throw snote321CalendarError(code);}
  if(!result||typeof result!=='object'||Array.isArray(result))throw snote321CalendarError('INVALID_RESPONSE');
  if(action==='connect'){
   const url=new URL(result.authorizationUrl||'');if(url.protocol!=='https:'||url.hostname!=='accounts.google.com'||url.pathname!=='/o/oauth2/v2/auth'||url.username||url.password||url.hash||url.searchParams.get('redirect_uri')!=='https://s-note.kr/api/google-calendar-callback'||url.searchParams.get('response_type')!=='code'||!/^[A-Za-z0-9_-]{43,128}$/.test(url.searchParams.get('state')||''))throw snote321CalendarError('INVALID_RESPONSE');
   const idle=window.SnoteIdleSession?.inspect?.();
   if(window.location.origin!=='https://s-note.kr'||!idle?.armed||idle.expired||idle.sessionId!==sessionId)throw snote321CalendarError('CONTEXT_CHANGED');
   if(!snote352OAuthReturn(bound.url)?.issue(bound.session,url.href,{companyId:expected.companyId,idleDeadline:idle.deadline}))throw snote321CalendarError('GOOGLE_RETURN_STORAGE_REQUIRED');
  }
  else if(result.companyId!==expected.companyId||(result.userId??result.ownerId)!==expected.actorId)throw snote321CalendarError('INVALID_RESPONSE');
  return result;
 }catch(error){current();if(typeof error?.code==='string'&&/^[A-Z][A-Z0-9_]{0,99}$/.test(error.code))throw error;throw snote321CalendarError();}
 finally{clearTimeout(timer);controller.abort();if(reader)try{void reader.cancel().catch(()=>{});}catch(_){} }
}
window.snoteGoogleCalendarBridge=Object.freeze({
 context:snote321CalendarContext,current:snote321CalendarCurrent,takeReturnNotice:snote352TakeGoogleNotice,watch:snote355ScheduleWatch,
 status:expected=>snote321CalendarRequest(expected,'status'),
 configure:(expected,payload)=>snote321CalendarRequest(expected,'configure',payload),
 connect:(expected,payload)=>snote321CalendarRequest(expected,'connect',payload),
 sync:(expected,payload)=>snote321CalendarRequest(expected,'sync',payload),
 disconnect:(expected,payload)=>snote321CalendarRequest(expected,'disconnect',payload),
 conflicts:expected=>snote321CalendarRequest(expected,'conflicts'),
 resolveConflict:(expected,payload)=>snote321CalendarRequest(expected,'resolveConflict',payload),
 recoverCalendar:(expected,payload)=>snote321CalendarRequest(expected,'recoverCalendar',payload)
});

// Personal calendars never consume company-wide dealer vehicle schedules.
// Readonly vehicle dates require the current dealer/admin's verified owner UUID.
window.snote206VehicleCalendarLoaded=()=>{
 const member=S.members.find(row=>row.user_id===S.user?.id&&row.company_id===S.company?.id&&row.active===true&&['admin','dealer'].includes(row.role));
 snote206VehicleCalendarLoadedScope=member&&S.client&&currentUser?.username===ownerAlias(S.user.id)&&currentUser.role===member.role?
  {client:S.client,actor:currentUser,userId:S.user.id,companyId:S.company.id,role:member.role,epoch:snote220CatalogEpoch}:null;
};
function snote206VehicleCalendarContext(){
 if(route!=='dashboard')return null;
 const actor=snote205SchedulerContext();
 if(!actor||!['dealer','admin'].includes(actor.role)||actor.ready!==true||actor.actorId!==S.user?.id||actor.companyId!==S.company?.id||currentUser?.role!==actor.role||currentUser.username!==ownerAlias(actor.actorId))return null;
 const owners=snoteCompanyOwnerRows().filter(row=>row.company_id===actor.companyId&&typeof row.user_id==='string'&&ownerAlias(row.user_id)===currentUser.username);
 if(owners.length!==1||owners[0].user_id!==actor.actorId)return null;
 const scope=snotePurchaseContext(),loaded=snote206VehicleCalendarLoadedScope;
 if(!scope||typeof scope.key!=='string'||!scope.key||scope.role!==actor.role||scope.userId!==actor.actorId||scope.companyId!==actor.companyId||scope.ownerAlias!==currentUser.username||window.snoteCompanyPurchaseBridge?.current?.(scope)!==true||!loaded||
  loaded.client!==S.client||loaded.actor!==currentUser||loaded.userId!==actor.actorId||loaded.companyId!==actor.companyId||loaded.role!==actor.role||loaded.epoch!==snote220CatalogEpoch)return null;
 return {key:JSON.stringify([actor.key,scope.key]),loading:!snoteWorkspaceSalesReady||scope.ready!==true};
}
window.snoteDealerVehicleCalendarBridge=Object.freeze({
 snapshot(){
  const context=snote206VehicleCalendarContext();if(!context){snote279VehicleCalendarCache=null;return null;}
  if(context.loading){snote279VehicleCalendarCache=null;return {...context,rows:[]};}
  const dataset=cloudKey('cars',S.user.id),revision=S.revisions.get(dataset);
  if(!S.revisions.has(dataset)){snote279VehicleCalendarCache=null;return {...context,rows:[]};}
  const raw=localStorage.getItem(storageKey('cars',currentUser.username))||'[]',cached=snote279VehicleCalendarCache;
  if(cached?.key===context.key&&cached.loaded===snote206VehicleCalendarLoadedScope&&cached.revision===revision&&cached.raw===raw)return {...context,rows:cached.rows};
  const value=(input,max)=>typeof input==='string'?input.slice(0,max):'';
  // Initial login/reload builds global cars before S.ready, without owner scopes.
  // Read the verified own dataset after readiness instead of inferring its owner.
  const rows=snoteReadCompanyOwnerCars(currentUser.username).filter(car=>{
   if(!car||(car.companyId&&car.companyId!==S.company.id)||(car.company_id&&car.company_id!==S.company.id))return false;
   const source=S.carScopes.get(car);
   if(car.ownerId!==currentUser.username)return false;
   return !!source&&source.companyId===S.company.id&&source.ownerId===S.user.id&&source.carId===String(car.id)&&source.epoch===snote220CatalogEpoch;
  }).map(car=>({
    id:value(String(car.id??''),200),model:value(car.model,200),plate:value(car.plate,32),
    purchaseAt:value(car.purchaseAt,32),soldAt:value(car.soldAt,32),contractAt:value(car.contractAt,32),status:['판매완료','계약중'].includes(car.status)?car.status:''
   })).map(Object.freeze);
  Object.freeze(rows);snote279VehicleCalendarCache={key:context.key,loaded:snote206VehicleCalendarLoadedScope,revision,raw,rows};
  return {...context,rows};
 },
 current(key){const context=snote206VehicleCalendarContext();return !!context&&!context.loading&&context.key===key;}
});
window.snoteMountWorkspaceMenus=()=>window.SnoteWorkspaceReorder?.refresh();
window.addEventListener('snote:workspace-reorder-ready',()=>window.snoteMountWorkspaceMenus());

// The workbook receives scoped server data only after a verified parent INIT.
let snote216MonthlyContext=null,snote216MonthlyModules=null,snote216MonthlyModuleAttempt=0,snote216MonthlyRetryAt=0,snote216MonthlyLoad=null;
let snote344MonthlyDealerModule=null,snote344MonthlyRatesModule=null;
const snote216MonthlyKey=cloudKey('monthly',NIL);
function snote216MonthlyError(code,message){return Object.assign(new Error(message),{code});}
function snote216MonthlyPost(message){byId('monthly-ledger-frame')?.contentWindow?.postMessage(message,location.origin);}
function snote216MonthlyPermission(){
 if(S.ready&&!S.loading&&S.user&&S.company&&S.client&&currentUser){
  const member=S.members.find(value=>value.user_id===S.user.id&&value.company_id===S.company.id&&value.active===true&&['admin','accountant'].includes(value.role));
  if(!member||!isFinanceManager()||currentUser.username!==ownerAlias(S.user.id)||currentUser.role!==member.role)return null;
  return {mode:'cloud',companyId:S.company.id,userId:S.user.id,companyName:S.company.name||'',username:currentUser.username,role:member.role,client:S.client,actor:currentUser,cloudUser:S.user};
 }
 if(!S.user&&!S.ready&&!S.busy&&currentUser&&!String(currentUser.username).startsWith('cld_')&&isFinanceManager()&&snoteWorkspaceVisible()){
  const company=String(currentUser.company||'체험 상사'),user=String(currentUser.username);
  return {mode:'demo',companyId:'demo:'+company,userId:user,companyName:company,username:user,role:currentUser.role,client:null,actor:currentUser,cloudUser:null};
 }
 return null;
}
function snote216MonthlyCurrent(ctx){
 if(snote216MonthlyContext!==ctx)return false;
 const permission=snote216MonthlyPermission();
 return !!permission&&permission.mode===ctx.mode&&permission.companyId===ctx.companyId&&permission.userId===ctx.userId&&permission.username===ctx.username&&permission.role===ctx.role&&permission.client===ctx.client&&permission.actor===ctx.actor&&permission.cloudUser===ctx.cloudUser;
}
function snote216MonthlyCheck(ctx){if(!snote216MonthlyCurrent(ctx))throw snote216MonthlyError('CONTEXT_CHANGED','로그인 또는 상사 정보가 변경되었습니다.');}
function snote216MonthlySameActor(left,right){return !!left&&!!right&&left.mode===right.mode&&left.companyId===right.companyId&&left.userId===right.userId&&left.username===right.username&&left.role===right.role&&left.client===right.client&&left.actor===right.actor&&left.cloudUser===right.cloudUser;}
function snote216MonthlyStatus(state){
 const status=byId('monthly-frame-status'),frame=byId('monthly-ledger-frame');
 const transition=!state&&route==='monthly'&&frame?.style.display==='none'?window.SnoteRouteTransition?.begin({page:'monthly',root:document.querySelector('#snote-app main.content')}):null;
 if(status)status.hidden=!state;
 if(frame){frame.style.display=state?'none':'block';frame.setAttribute('aria-busy',state==='loading'?'true':'false');}
 const label=isAccountant()?'운영 정산':'월정산';
 if(byId('monthly-frame-message'))byId('monthly-frame-message').textContent=state==='failed'?label+'을 불러오지 못했습니다. 다시 시도해 주세요.':state==='loading'?label+'을 불러오고 있습니다.':'';
 if(byId('monthly-frame-retry'))byId('monthly-frame-retry').hidden=state!=='failed';
 window.SnoteRouteTransition?.settle(transition);
}
function snote216MonthlyDetach(){
 const load=snote216MonthlyLoad;snote216MonthlyLoad=null;
 if(load){clearTimeout(load.timer);load.resolve(false);}
 const frame=byId('monthly-ledger-frame');
 if(frame?.hasAttribute('src')){window.SnoteMessages?._clearOwner?.(frame.contentWindow);const blank=frame.cloneNode(false);blank.removeAttribute('src');blank.style.display='none';blank.removeAttribute('aria-busy');frame.replaceWith(blank);}
 const status=byId('monthly-frame-status');if(status)status.hidden=true;
}
function snote216ResetMonthly(message='',code='CONTEXT_CHANGED',notify=true,keepFrame=false){
 clearTimeout(snote216MonthlyContext?.dealerRefreshTimer);
 snote216MonthlyContext=null;snote216MonthlyRetryAt=0;
 if(notify)snote216MonthlyPost({type:'SNOTE_MONTHLY_WORKBOOK_RESET',message,code});
 // Replacing the browsing context also rejects late messages from the previous actor.
 if(!keepFrame)snote216MonthlyDetach();
}
function snote216MonthlyLoadCurrent(load){return snote216MonthlyLoad===load&&load.frame===byId('monthly-ledger-frame')&&snote216MonthlySameActor(load.permission,snote216MonthlyPermission());}
function snote216MonthlyLoadFailed(load){
 if(!snote216MonthlyLoadCurrent(load)){if(snote216MonthlyLoad===load)snote216ResetMonthly();return;}
 clearTimeout(load.timer);load.state='failed';load.resolve(false);snote216MonthlyStatus('failed');
}
function snote216MonthlyEnsureFrame(permission){
 let load=snote216MonthlyLoad;
 if(load&&!snote216MonthlySameActor(load.permission,permission)){snote216ResetMonthly();load=null;}
 if(load)return load.promise;
 const frame=byId('monthly-ledger-frame');if(!frame||route!=='monthly')return Promise.resolve(false);
 load={frame,permission,state:'loading'};load.promise=new Promise(resolve=>{load.resolve=resolve;});snote216MonthlyLoad=load;
 snote216MonthlyStatus('loading');
 // A successful document load must also complete the real workbook READY handshake.
 load.timer=setTimeout(()=>snote216MonthlyLoadFailed(load),10000);
 frame.addEventListener('error',()=>snote216MonthlyLoadFailed(load),{once:true});
 const onLoad=()=>{
  try{if(frame.contentWindow.location.href==='about:blank')return;}catch(_){}
  frame.removeEventListener('load',onLoad);
  if(!snote216MonthlyLoadCurrent(load)){if(snote216MonthlyLoad===load)snote216ResetMonthly();return;}
  if(load.state!=='loading')return;
  try{if(!frame.contentDocument?.getElementById('book-fields'))snote216MonthlyLoadFailed(load);}catch(_){snote216MonthlyLoadFailed(load);}
 };
 frame.addEventListener('load',onLoad);
 frame.src=frame.dataset.src;
 return load.promise;
}
async function snote216MonthlySettle(ctx){
 snote216MonthlyCheck(ctx);
 if(ctx.mode!=='cloud')return;
 if(S.conflict)throw snote216MonthlyError('NETWORK','다른 서버 자료의 수정 충돌을 먼저 해결한 뒤 다시 저장해 주세요.');
 if(S.queue.has(snote216MonthlyKey)||S.saving||cloudFlushTask){
  const result=await flush();snote216MonthlyCheck(ctx);
  if(result?.ok!==true||S.conflict)throw snote216MonthlyError('NETWORK','서버에 반영되지 않은 자료가 있습니다. 기존 저장 상태를 확인한 뒤 다시 시도해 주세요.');
 }
}
function snote216MonthlyDemoRead(ctx){
 snote216MonthlyCheck(ctx);
 let saved;try{saved=JSON.parse(localStorage.getItem(ctx.demoKey)||'null');}catch(_){throw snote216MonthlyError('INVALID_DATA','체험용 월정산 자료를 읽지 못했습니다.');}
 if(saved===null)return {payload:[],revision:0};
 if(!Array.isArray(saved.payload)||!Number.isSafeInteger(saved.revision)||saved.revision<0)throw snote216MonthlyError('INVALID_DATA','체험용 월정산 자료 형식을 확인해 주세요.');
 return saved;
}
function snote216MonthlyAdapter(ctx){
 return {
  currentKey:()=>snote216MonthlyCurrent(ctx)?ctx.key:null,
  async read(){
   await snote216MonthlySettle(ctx);snote216MonthlyCheck(ctx);
   if(ctx.mode==='demo')return snote216MonthlyDemoRead(ctx);
   const result=await ctx.client.from('zc_datasets').select('payload,revision').eq('company_id',ctx.companyId).eq('dataset','monthly').eq('owner_id',NIL).maybeSingle();
   snote216MonthlyCheck(ctx);
   if(result.error)throw snote216MonthlyError('NETWORK','월정산 서버 자료를 불러오지 못했습니다. 연결 상태를 확인해 주세요.');
   if(!result.data)return {payload:[],revision:0};
   const revision=Number(result.data.revision);
   if(!Array.isArray(result.data.payload)||!Number.isSafeInteger(revision)||revision<0)throw snote216MonthlyError('INVALID_DATA','서버 월정산 자료 형식을 확인해 주세요. 기존 자료는 변경하지 않았습니다.');
   return {payload:result.data.payload,revision};
  },
  async write(payload,expectedRevision){
   await snote216MonthlySettle(ctx);snote216MonthlyCheck(ctx);
   if(!Array.isArray(payload))throw snote216MonthlyError('INVALID_DATA','월정산 저장 자료 형식을 확인해 주세요.');
   if(ctx.mode==='demo'){
    const latest=snote216MonthlyDemoRead(ctx);
    if(latest.revision!==expectedRevision)throw snote216MonthlyError('RPC_CONFLICT','CONFLICT');
    const revision=latest.revision+1;
    try{localStorage.setItem(ctx.demoKey,JSON.stringify({payload,revision}));}catch(_){throw snote216MonthlyError('NETWORK','이 브라우저에 체험 자료를 저장하지 못했습니다.');}
    snote216MonthlyCheck(ctx);return revision;
   }
   const result=await ctx.client.rpc('zc_write_dataset',{p_company:ctx.companyId,p_dataset:'monthly',p_owner:NIL,p_expected:expectedRevision,p_payload:payload});
   snote216MonthlyCheck(ctx);
   if(result.error)throw snote216MonthlyError(/CONFLICT/i.test(errMsg(result.error))?'RPC_CONFLICT':'NETWORK',/CONFLICT/i.test(errMsg(result.error))?'CONFLICT':'월정산 서버 저장 결과를 확인하지 못했습니다. 입력한 자료를 유지한 채 다시 시도해 주세요.');
   const revision=Number(result.data);if(!Number.isSafeInteger(revision)||revision<0)throw snote216MonthlyError('NETWORK','월정산 서버 저장 응답을 확인하지 못했습니다.');
   return revision;
  },
  onCommitted(payload,revision){
   snote216MonthlyCheck(ctx);if(ctx.mode!=='cloud')return;
   S.revisions.set(snote216MonthlyKey,revision);
   const loading=S.loading;S.loading=true;
   try{originalSet.call(localStorage,LEGACY.monthly,JSON.stringify(payload));}
   catch(_){showStatus('● 월정산 서버 저장 완료 · 브라우저 캐시 확인 필요','bad');}
   finally{S.loading=loading;}
  }
 };
}
async function snote216MonthlyModule(){
 if(!snote216MonthlyModules){const source='./assets/monthly-workbook-cloud.js?v=2.379'+(snote216MonthlyModuleAttempt?'&retry='+snote216MonthlyModuleAttempt:'');snote216MonthlyModules=import(source).catch(error=>{snote216MonthlyModules=null;snote216MonthlyModuleAttempt++;throw error;});}
 return snote216MonthlyModules;
}
async function snote216InitMonthly(){
 const permission=snote216MonthlyPermission();
 if(!permission){if(snote216MonthlyContext||snote216MonthlyLoad)snote216ResetMonthly();return false;}
 // Startup/restore hooks may refresh in the background, but never start a hidden workbook.
 if(route!=='monthly')return false;
 if(!await snote216MonthlyEnsureFrame(permission))return false;
 if(!snote216MonthlySameActor(permission,snote216MonthlyPermission())||route!=='monthly')return false;
 if(Date.now()<snote216MonthlyRetryAt)return false;
 if(snote216MonthlyContext&&snote216MonthlyCurrent(snote216MonthlyContext)){
  if(snote216MonthlyContext.initialized)return true;
  if(snote216MonthlyContext.start)return snote216MonthlyContext.start;
 }
 if(snote216MonthlyContext)snote216ResetMonthly('',undefined,true,true);
 snote216MonthlyStatus('loading');
 const nonce=crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(16)),number=>number.toString(16).padStart(2,'0')).join('');
 const ctx={...permission,key:permission.companyId+':'+permission.userId+':'+nonce,initialized:false,store:null};
 ctx.demoKey='snote-monthly-workbook-demo:v1:'+encodeURIComponent(ctx.companyId)+':'+encodeURIComponent(ctx.userId);
 snote216MonthlyContext=ctx;
 ctx.start=(async()=>{
  const module=await snote216MonthlyModule();snote216MonthlyCheck(ctx);
  if(route!=='monthly'){snote216ResetMonthly('',undefined,true,true);return false;}
  ctx.store=module.createMonthlyStore(snote216MonthlyAdapter(ctx));
  const loaded=await ctx.store.load();snote216MonthlyCheck(ctx);
  if(route!=='monthly'){snote216ResetMonthly('',undefined,true,true);return false;}
  ctx.initialized=true;
  snote216MonthlyPost({type:'SNOTE_MONTHLY_WORKBOOK_INIT',context:{key:ctx.key,companyId:ctx.companyId,userId:ctx.userId,companyName:ctx.companyName,canEdit:true,mode:ctx.mode},payload:loaded.payload,versions:loaded.versions,inventoryFinance:snote135MonthlyFinance(ctx)});
  snote216MonthlyStatus('');snote135SendMonthlyFinance();return true;
 })().catch(error=>{
  if(snote216MonthlyContext===ctx&&!snote216MonthlyCurrent(ctx)){snote216ResetMonthly();return false;}
  if(snote216MonthlyContext===ctx){snote216ResetMonthly('월정산 자료를 불러오지 못했습니다. 서버 연결을 확인하고 다시 시도해 주세요.',error.code||'NETWORK',true,true);snote216MonthlyRetryAt=Infinity;snote216MonthlyStatus('failed');showStatus('● 월정산 자료 불러오기 실패 · 다시 연결해 주세요.','bad');}
  return false;
 });
 return ctx.start;
}
function snote216MonthlyResult(ctx,data,fields){
 if(!snote216MonthlyCurrent(ctx)){if(snote216MonthlyContext===ctx)snote216ResetMonthly();return;}
 snote216MonthlyPost({type:'SNOTE_MONTHLY_WORKBOOK_RESULT',contextKey:ctx.key,requestId:data.requestId,month:data.month,clientSeq:data.clientSeq,...fields});
}
// A complete company RPC supplies native source datasets. Received shares and
// the UI's current dealer filter are never sources for these accounting counts.
async function snote344MonthlyDealerSource(ctx){
 snote216MonthlyCheck(ctx);
 if(ctx.mode!=='cloud')throw snote216MonthlyError('UNAVAILABLE','온라인 상사의 딜러 자료를 확인한 뒤 대수를 불러옵니다.');
 if(ctx.dealerRead)return ctx.dealerRead;
 const task=(async()=>{
  const [directory,inventory]=await Promise.all([
   snote315BoundedRead(ctx.client.from('zc_members').select('user_id,company_id,role,display_name,active',{count:'exact'}).eq('company_id',ctx.companyId).eq('active',true).in('role',['admin','dealer']).limit(51)),
   snote315BoundedRead(ctx.client.rpc('snote_company_purchase_rows',{p_company:ctx.companyId}))
  ]);
  snote216MonthlyCheck(ctx);
  if(directory.error||inventory.error)throw snote216MonthlyError('UNAVAILABLE','딜러 이름과 차량 대수를 불러오지 못했습니다. 기존 입력은 유지됩니다.');
  if(!Array.isArray(directory.data)||!Number.isSafeInteger(directory.count)||directory.count!==directory.data.length||directory.data.length>50
      ||inventory.data?.companyId!==ctx.companyId||!Array.isArray(inventory.data.datasets)||!Array.isArray(inventory.data.owners))throw snote216MonthlyError('INCOMPLETE','딜러 자료의 전체 범위를 확인하지 못했습니다. 기존 입력은 유지됩니다.');
  return {members:directory.data,datasets:inventory.data.datasets,owners:inventory.data.owners};
 })();
 ctx.dealerRead=task;
 try{return await task;}finally{if(ctx.dealerRead===task)ctx.dealerRead=null;}
}
async function snote344SendMonthlyDealers(ctx,data){
 if(!snote216MonthlyCurrent(ctx)||route!=='monthly')return;
 const run=(ctx.dealerRun||0)+1;ctx.dealerRun=run;ctx.dealerRequest={requestId:data.requestId,month:data.month};
 const key=ctx.key+':dealers:'+run;
 const current=()=>snote216MonthlyCurrent(ctx)&&route==='monthly'&&ctx.dealerRun===run;
 try{
  if(!snote344MonthlyDealerModule)snote344MonthlyDealerModule=import('./assets/monthly-workbook-dealers.js?v=2.398').catch(error=>{snote344MonthlyDealerModule=null;throw error;});
  const [module,source]=await Promise.all([snote344MonthlyDealerModule,snote344MonthlyDealerSource(ctx)]);
  if(!current())return;
  const dealerActivity=module.buildDealerActivity({companyId:ctx.companyId,month:data.month,key,...source});
  if(current())snote216MonthlyPost({type:'SNOTE_MONTHLY_WORKBOOK_DEALERS',contextKey:ctx.key,requestId:data.requestId,dealerActivity});
 }catch(error){
  if(current())snote216MonthlyPost({type:'SNOTE_MONTHLY_WORKBOOK_DEALERS',contextKey:ctx.key,requestId:data.requestId,dealerActivity:{key,companyId:ctx.companyId,month:data.month,ready:false,state:'unavailable',message:error?.code==='INCOMPLETE'?error.message:'딜러 이름과 차량 대수를 확인하지 못했습니다. 기존 입력은 유지됩니다.'}});
 }
}
function snote344RefreshMonthlyDealers(){
 const ctx=snote216MonthlyContext;
 if(!ctx?.initialized||!snote216MonthlyCurrent(ctx)||route!=='monthly'||!ctx.dealerRequest)return;
 clearTimeout(ctx.dealerRefreshTimer);
 ctx.dealerRefreshTimer=setTimeout(()=>{if(snote216MonthlyCurrent(ctx)&&route==='monthly'&&ctx.dealerRequest)void snote344SendMonthlyDealers(ctx,ctx.dealerRequest);},180);
}
async function snote344MonthlyRates(ctx,data){
 const current=()=>snote216MonthlyCurrent(ctx)&&route==='monthly';
 if(!current())return;
 let module;
 try{
  if(ctx.mode!=='cloud')throw snote216MonthlyError('FORBIDDEN','온라인 상사의 단가 설정만 저장할 수 있습니다.');
  if((Object.hasOwn(data,'companyId')&&data.companyId!==ctx.companyId)||(Object.hasOwn(data,'userId')&&data.userId!==ctx.userId))throw snote216MonthlyError('INVALID_DATA','단가 설정의 상사와 계정을 확인해 주세요.');
  if(data.type==='SNOTE_MONTHLY_RATE_SAVE'&&(!Number.isSafeInteger(data.expectedVersion)||data.expectedVersion<0||data.expectedVersion>2147483647))throw snote216MonthlyError('INVALID_DATA','단가 설정 버전을 확인해 주세요.');
  if(!snote344MonthlyRatesModule)snote344MonthlyRatesModule=import('./assets/monthly-dealer-rates-cloud.js?v=2.344').catch(error=>{snote344MonthlyRatesModule=null;throw error;});
  module=await snote344MonthlyRatesModule;
  if(!current())return;
  if(!ctx.rateStore)ctx.rateStore=module.createDealerRateStore(ctx.client,{companyId:ctx.companyId,userId:ctx.userId},current);
  // Only this company's explicit selected month and the provider's exact rate
  // schema reach the RPC; no child-supplied owner/company/snapshot is forwarded.
  const result=data.type==='SNOTE_MONTHLY_RATE_SAVE'?await ctx.rateStore.save(data.month,module.normalizeDealerRates(data.rates),data.expectedVersion):await ctx.rateStore.load(data.month);
  if(!current())return;
  const snapshot=module.normalizeDealerRateSnapshot(result,{companyId:ctx.companyId,userId:ctx.userId,month:data.month});
  if(current())snote216MonthlyPost({type:'SNOTE_MONTHLY_RATE_RESULT',contextKey:ctx.key,requestId:data.requestId,month:data.month,state:data.type==='SNOTE_MONTHLY_RATE_SAVE'?'saved':'loaded',snapshot});
 }catch(error){
  if(!current())return;
  const code=['CONFLICT','INVALID_DATA','FORBIDDEN','NETWORK','CONTEXT_CHANGED'].includes(error?.code)?error.code:'NETWORK';
  let snapshot;
  if(code==='CONFLICT'&&module&&error.snapshot)try{snapshot=module.normalizeDealerRateSnapshot(error.snapshot,{companyId:ctx.companyId,userId:ctx.userId,month:data.month});}catch{}
  const message=code==='CONFLICT'?'다른 화면에서 이 월의 단가가 변경되었습니다. 최신 단가를 확인해 주세요.':code==='INVALID_DATA'?'단가 입력과 설정 월을 확인해 주세요.':code==='FORBIDDEN'?'현재 상사의 단가 설정 권한을 확인해 주세요.':'단가 설정을 확인하지 못했습니다. 입력 내용은 유지됩니다.';
  snote216MonthlyPost({type:'SNOTE_MONTHLY_RATE_RESULT',contextKey:ctx.key,requestId:data.requestId,month:data.month,state:code==='CONFLICT'?'conflict':'error',code,message,...(snapshot?{snapshot}:{})});
 }
}
window.addEventListener('message',async event=>{
 if(event.origin!==location.origin||event.source!==byId('monthly-ledger-frame')?.contentWindow||!event.data||typeof event.data!=='object'||Array.isArray(event.data))return;
 const data=event.data;
 if(data.type==='SNOTE_MONTHLY_WORKBOOK_READY'){
  const load=snote216MonthlyLoad;
  if(!load)return;
  if(!snote216MonthlyLoadCurrent(load)){snote216ResetMonthly();return;}
  if(load.state==='failed')return;
  clearTimeout(load.timer);load.state='ready';load.resolve(true);
  await snote216InitMonthly();return;
 }
 if(!['SNOTE_MONTHLY_WORKBOOK_SAVE','SNOTE_MONTHLY_WORKBOOK_LOAD','SNOTE_MONTHLY_WORKBOOK_DEALERS_REQUEST','SNOTE_MONTHLY_RATE_LOAD','SNOTE_MONTHLY_RATE_SAVE'].includes(data.type))return;
 const ctx=snote216MonthlyContext;
 if(!ctx||data.contextKey!==ctx.key)return;
 if(!snote216MonthlyCurrent(ctx)){snote216ResetMonthly();return;}
 if(!ctx.initialized||!ctx.store)return;
 if(typeof data.requestId!=='string'||!data.requestId||data.requestId.length>100)return;
 if(data.type==='SNOTE_MONTHLY_WORKBOOK_DEALERS_REQUEST'){
  if(typeof data.month==='string'&&/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(data.month))await snote344SendMonthlyDealers(ctx,data);
  return;
 }
 if(['SNOTE_MONTHLY_RATE_LOAD','SNOTE_MONTHLY_RATE_SAVE'].includes(data.type)){
  if(typeof data.month==='string'&&/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(data.month))await snote344MonthlyRates(ctx,data);
  return;
 }
 if(data.type==='SNOTE_MONTHLY_WORKBOOK_LOAD'){
  try{const loaded=await ctx.store.load();snote216MonthlyCheck(ctx);snote216MonthlyPost({type:'SNOTE_MONTHLY_WORKBOOK_SYNC',contextKey:ctx.key,requestId:data.requestId,state:'saved',payload:loaded.payload,versions:loaded.versions,inventoryFinance:snote135MonthlyFinance(ctx)});}
  catch(error){if(snote216MonthlyCurrent(ctx))snote216MonthlyPost({type:'SNOTE_MONTHLY_WORKBOOK_SYNC',contextKey:ctx.key,requestId:data.requestId,state:'error',code:error.code||'NETWORK',message:error.message||'서버 자료를 다시 불러오지 못했습니다.'});else if(snote216MonthlyContext===ctx)snote216ResetMonthly();}
  return;
 }
 if(!Number.isSafeInteger(data.clientSeq)||data.clientSeq<0||typeof data.month!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(data.month)||(data.baseVersion!==null&&(typeof data.baseVersion!=='string'||! /^[a-f0-9]{64}$/.test(data.baseVersion)))){
  snote216MonthlyResult(ctx,data,{state:'error',code:'INVALID_DATA',message:'월정산 저장 요청 형식을 확인해 주세요.'});return;
 }
 try{
  const saved=await ctx.store.save({month:data.month,book:data.book,baseVersion:data.baseVersion,requestId:data.requestId});snote216MonthlyCheck(ctx);
  snote216MonthlyResult(ctx,data,{state:'saved',book:saved.book,baseVersion:saved.baseVersion,message:ctx.mode==='demo'?'이 브라우저에만 저장했습니다. 서버 자료가 아닙니다.':undefined});
 }catch(error){
  snote216MonthlyResult(ctx,data,{state:error.code==='CONFLICT'?'conflict':'error',code:error.code||'NETWORK',message:error.message||'월정산 서버 저장을 확인하지 못했습니다.',...(error.code==='CONFLICT'?{remoteBook:error.remoteBook,baseVersion:error.baseVersion}:{})});
 }
});

function snote135MonthlyFinance(ctx){
 snote216MonthlyCheck(ctx);
 if(ctx.mode==='cloud'&&route==='monthly')window.snoteEnsureInventoryFinanceAggregate?.();
 const value=ctx.mode==='cloud'?window.snoteInventoryFinanceAggregate?.():null;
 if(value&&value.companyId===ctx.companyId&&typeof value.key==='string'&&value.ready===true&&Number.isSafeInteger(value.limit)&&value.limit>=0&&Number.isSafeInteger(value.used)&&value.used>=0&&Number.isSafeInteger(value.remaining)&&value.remaining===value.limit-value.used)return {key:value.key,ready:true,companyId:ctx.companyId,limit:value.limit,used:value.used,remaining:value.remaining};
 return {key:value?.companyId===ctx.companyId?value.key:ctx.key+':finance',ready:false,companyId:ctx.companyId};
}
function snote135SendMonthlyFinance(){
 const ctx=snote216MonthlyContext;if(!ctx?.initialized||!snote216MonthlyCurrent(ctx)||route!=='monthly')return;
 const summary=snote135MonthlyFinance(ctx),signature=JSON.stringify(summary);if(ctx.financeSignature===signature)return;ctx.financeSignature=signature;
 snote216MonthlyPost({type:'SNOTE_MONTHLY_WORKBOOK_FINANCE',contextKey:ctx.key,inventoryFinance:summary});
}
window.addEventListener('snote:inventory-finance-ready',snote135SendMonthlyFinance);
window.addEventListener('snote:sales-data-changed',snote135SendMonthlyFinance);
window.addEventListener('snote:route-changed',snote135SendMonthlyFinance);
window.addEventListener('storage',snote135SendMonthlyFinance);
setInterval(snote135SendMonthlyFinance,5000);
window.addEventListener('snote:company-cars-ready',snote344RefreshMonthlyDealers);
window.addEventListener('snote:sales-data-changed',snote344RefreshMonthlyDealers);
window.addEventListener('storage',snote344RefreshMonthlyDealers);

window.snoteMonthlyWorkbookRefresh=()=>{
 if(route!=='monthly')return Promise.resolve(false);
 snote216MonthlyRetryAt=0;
 if(snote216MonthlyLoad?.state==='failed')snote216ResetMonthly();
 snote344RefreshMonthlyDealers();
 return snote216InitMonthly();
};
window.snoteMonthlyWorkbookReset=snote216ResetMonthly;
byId('monthly-frame-retry')?.addEventListener('click',()=>window.snoteMonthlyWorkbookRefresh());
window.addEventListener('snote:route-changed',()=>{if(route==='monthly')window.snoteMonthlyWorkbookRefresh();});

async function reload(){if(!S.ready)return;
 const readyClient=S.client,readyUser=S.user,readyCompany=S.company?.id,ready=snote253MessageCurrent(()=>S.ready&&S.client===readyClient&&S.user===readyUser&&S.company?.id===readyCompany);
 if(!await window.snoteConfirm('서버에 저장된 데이터로 다시 불러올까요? 현재 브라우저에서 서버에 반영되지 않은 변경사항은 사라집니다.',{isCurrent:ready})||!ready())return;
 const before={client:S.client,user:S.user,company:S.company?.id,epoch:cloudWriteEpoch,queue:[...S.queue],conflict:S.conflict};
 const current=()=>S.client===before.client&&S.user===before.user&&S.company?.id===before.company;
 snote216ResetMonthly();snoteEncarLinksReset();S.ready=false;snoteRefreshSalesOverview();clearTimeout(S.timer);S.queue.clear();
 try{if(cloudFlushTask)await cloudFlushTask;S.queue.clear();S.conflict=false;await Promise.all([restoreDatasets({discardIdleRecovery:true}),snoteLoadDealerRates({force:true})]);loadCarsForUser();loadCovers();await refreshMedia();await Promise.all([window.SnoteFinanceLock?.load(currentUser),window.SnoteDashboardDisplay?.load(currentUser)]);buildStats();navigate(route);S.ready=true;window.SnoteModelImages?.scan(byId('list-screen'));if(route==='prestock'&&byId('prestock-card')){snote136PrestockScope=snote136PrestockContext()?.key||'';refreshPrestockDisplay();}snoteRefreshSalesOverview();snoteStartAccessTracking();snote315StartLiveSync();showStatus('● 서버 자료 다시 불러옴');snote216InitMonthly();}
 catch(e){if(current()){
  // A failed read did not replace the local data. Keep both queued edits and
  // uncertain requests recoverable instead of reporting an empty save queue.
  if(cloudWriteEpoch===before.epoch){
   for(const key of before.queue)S.queue.add(key);
   for(const[key,pending]of cloudPendingWrites)if(pending.client===before.client&&pending.user===before.user&&pending.company===before.company&&pending.epoch===before.epoch)S.queue.add(key);
   S.conflict=before.conflict;
  }
  S.ready=true;window.SnoteModelImages?.scan(byId('list-screen'));if(route==='prestock'&&byId('prestock-card')){snote136PrestockScope=snote136PrestockContext()?.key||'';refreshPrestockDisplay();}snoteRefreshSalesOverview();snoteStartAccessTracking();fail(e,'새로고침');snote216InitMonthly();
 }}
}
status.addEventListener('click',reload);
window.addEventListener('beforeunload',e=>{if(!S.ready)return;if(S.queue.size||S.saving||S.conflict){e.preventDefault();e.returnValue='서버에 반영되지 않은 변경사항이 있습니다.';}});
window.addEventListener('online',()=>{if(S.ready&&!S.conflict)flush()});
window.addEventListener('offline',()=>{if(S.ready)showStatus('● 인터넷 연결 끊김 · 저장 불가','bad')});

async function signOut(){const client=S.client,user=S.user,company=S.company?.id,current=snote253MessageCurrent(()=>S.client===client&&S.user===user&&S.company?.id===company);if(!await window.snoteConfirm('온라인 계정에서 로그아웃할까요?',{isCurrent:current})||!current())return;
 await flush();if(!current())return;if(S.queue.size||S.saving||S.conflict){void window.snoteAlert('서버에 아직 저장하지 못한 변경사항이 있어 로그아웃을 중단했습니다. 연결 상태를 확인하세요.',{isCurrent:current});return;}const confirmSignOut=await window.SnoteAccessTracker?.prepareSignOut?.({client,url:S.rpcConfig?.url||config?.url,anonKey:S.rpcConfig?.key||config?.key,userId:user?.id,current});if(!current())return;window.SnoteDocumentImage?.cancel?.();window.SnotePurchaseConfirmationEntry?.reset?.();window.snoteResetDealerScheduler?.();window.SnoteMessages?.clear();window.SnoteIdleSession?.reset();window.SnoteAccessTracker?.stop();snote221ResetIncome();snote216ResetMonthly();snote220InvalidateCatalog();window.snoteResetCalculator?.();window.snoteCloseFinanceDetail?.();S.ready=false;snoteResetLoginMedia();snoteRefreshSalesOverview();snoteFinanceLockEpoch++;closeDashboardGate();zcDashboardGateGranted=false;zcDashboardUnlocked=false;window.SnoteFinanceLock?.reset();window.SnoteDashboardDisplay?.reset();window.SnoteVehicleCostSettings?.reset?.();snoteResetDealerRates();window.snoteProfileEditor?.close({force:true});snoteProfileResetAssets();S.authPassword=null;snote352ClearOAuthReturn();const logoutResult=await client.auth.signOut({scope:'local'});if(!logoutResult?.error&&confirmSignOut)void confirmSignOut();localStorage.removeItem(snote95RememberKey);byId('snote95-remember').checked=false;S.user=null;S.company=null;S.members=[];
 if(currentUser){zc80SensitiveLock();currentUser=null;cars=[];covers={};}
 sessionStorage.removeItem('s-note-office-v12-session');snoteResetWorkspaceNavigation();
 byId('zc86-topbar').hidden=true;status.hidden=true;snoteShowAuth('login',true,true);msg('로그아웃되었습니다.');
}
byId('zc86-signout').addEventListener('click',signOut);
byId('zc86-reload').addEventListener('click',reload);
byId('zc86-admin-open').textContent='관리자 설정';
byId('zc86-admin-open').addEventListener('click',()=>{if(isSnoteAdmin())navigate('settings')});
async function refreshStaffList(){
 const host=byId('zc86-member-list'),client=S.client,user=S.user,company=S.company?.id,current=snote253MessageCurrent(()=>S.ready&&S.client===client&&S.user===user&&S.company?.id===company&&isSnoteAdmin()&&host.isConnected);if(!current())return;host.replaceChildren();
 const {data,error}=await client.from('zc_members').select('user_id,display_name,role,active').eq('company_id',company);
 if(!current())return;if(error)throw error;
 for(const m of data||[]){
  const div=document.createElement('div');div.style.cssText='border-top:1px solid #e0e9f0;padding:9px 0;display:grid;gap:5px';
  const name=document.createElement('strong');name.textContent=m.display_name+' · '+(m.user_id===S.user.id?'(본인)':'직원');div.appendChild(name);
  const sel=document.createElement('select');for(const [v,label] of [['dealer','딜러'],['accountant','경리']]){
   const option=document.createElement('option');option.value=v;option.textContent=label;sel.appendChild(option)}
  sel.value=m.role==='admin'?'dealer':m.role;
  const check=document.createElement('label');const box=document.createElement('input');box.type='checkbox';box.checked=!!m.active;
  check.append(box,document.createTextNode('사용 허용'));
  const save=document.createElement('button');save.type='button';save.textContent='권한 저장';
  if(m.user_id===S.user.id||m.role==='admin'){sel.disabled=true;box.disabled=true;save.disabled=true}
  save.addEventListener('click',async()=>{if(!current()||!save.isConnected)return;try{
   const {error}=await client.rpc('zc_manage_member',{p_target:m.user_id,p_role:sel.value,p_active:box.checked});if(!current())return;if(error)throw error;
   window.snoteNotify('직원 설정이 저장되었습니다. 해당 직원은 재로그인해야 변경사항이 반영됩니다.',{tone:'success',isCurrent:current});await refreshStaffList();
  }catch(e){if(current())window.snoteAlert('직원 변경 실패: '+errMsg(e),{isCurrent:current})}});
  div.append(sel,check,save);host.appendChild(div);
 }
}

// v1.90 Administrator-only settings page. DOM is created from trusted role data;
// display-name/company changes MUST pass the server's company-scoped admin RPC.
function snoteCompanyProfileStatus(text,kind='info'){
 const output=byId('snote90-company-message');if(output){output.textContent=text;output.dataset.kind=kind;output.hidden=false;if(text&&['error','success','setup'].includes(kind))snote253Feedback(output,text,kind==='success'?'success':'error');}
 const retry=byId('snote90-company-retry'),form=byId('snote90-company-form');
 if(retry)retry.hidden=!(form?.dataset.phoneSupported==='false'||(['setup','error'].includes(kind)&&form?.dataset.serverReady!=='true'));
}
function snoteCompanyProfileNeedsSetup(error){
 return ['42703','PGRST202','PGRST204'].includes(error?.code);
}
async function snoteReadCompanyProfile(companyId,client=S.client){
 const fields='id,name,business_number,corporate_number,representative_name,business_postcode,business_address,business_address_detail';
 let result=await client.from('zc_companies').select(fields+',business_phone').eq('id',companyId).single();
 if(!result.error)return {...result,phoneSupported:true};
 if(!['42703','PGRST204'].includes(result.error.code))return {...result,phoneSupported:false};
 result=await client.from('zc_companies').select(fields).eq('id',companyId).single();
 return {...result,phoneSupported:false};
}
function snoteCompanyPhoneAvailability(form,supported){
 form.dataset.phoneSupported=String(supported);
 const field=byId('snote90-company-phone'),note=byId('snote90-company-phone-note');
 field.disabled=!supported;
 note.hidden=supported;
 note.textContent=supported?'':'사업자 전화번호 저장을 사용하려면 DB에 전화번호 항목을 적용한 뒤 연결을 다시 확인해 주세요.';
 const retry=byId('snote90-company-retry');if(!supported&&retry)retry.hidden=false;
}
function snoteFillCompanyProfile(company,admin){
 const registration=S.user?.user_metadata?.snote_registration||{};
 const address=String(company.business_address||registration.business_address||'');
 const postalPrefix=/^\[(\d{5})\]\s*/.exec(address);
 const fields={
  'name':company.name||'',
  'business':company.business_number||registration.business_number||'',
  'corporate':company.corporate_number||'',
  'representative':company.representative_name||registration.representative_name||'',
  'postcode':company.business_postcode||postalPrefix?.[1]||'',
  'address':address.replace(/^\[\d{5}\]\s*/,''),
  'address-detail':company.business_address_detail||'',
  'phone':snoteFormatBusinessPhone(company.business_phone),
  'admin-name':admin?.display_name||registration.display_name||'',
  'admin-phone':admin?.phone||registration.phone||'',
  'admin-email':S.user?.email||''
 };
 for(const [key,value] of Object.entries(fields)){const field=byId('snote90-company-'+key);if(field)field.value=value;}
}
async function snoteLoadCompanyProfile(){
 const form=byId('snote90-company-form'),companyId=S.company?.id,userId=S.user?.id;
 if(!form||!S.ready||!companyId||!userId||form.dataset.loading==='true'||form.dataset.saving==='true')return;
 form.dataset.loading='true';byId('snote90-company-save').disabled=true;
 const retry=byId('snote90-company-retry');if(retry)retry.disabled=true;
 form.dataset.serverReady='false';
 snoteCompanyProfileStatus('상사정보 저장 연결을 확인하는 중…');
 try{
  const [company,admin]=await Promise.all([
   snoteReadCompanyProfile(companyId),
   S.client.from('zc_members').select('display_name,phone').eq('company_id',companyId).eq('user_id',userId).maybeSingle()
  ]);
  if(byId('snote90-company-form')!==form||S.company?.id!==companyId||S.user?.id!==userId)return;
  if(company.error)throw company.error;if(admin.error)throw admin.error;
  if(!company.data||!admin.data)throw Error('상사 또는 관리자 정보를 확인하지 못했습니다.');
  S.company={...S.company,...company.data};snote2184ProfileState=null;
  if(form.dataset.dirty!=='true')snoteFillCompanyProfile(company.data,admin.data);
  form.dataset.serverReady='true';byId('snote90-company-save').disabled=false;
  snoteCompanyProfileStatus(form.dataset.dirty==='true'?'서버 연결을 확인했습니다. 입력한 내용을 저장할 수 있습니다.':'상사정보를 불러왔습니다.');
  snoteCompanyPhoneAvailability(form,company.phoneSupported);
 }catch(error){
  if(byId('snote90-company-form')!==form||S.company?.id!==companyId||S.user?.id!==userId)return;
  snoteCompanyProfileStatus(snoteCompanyProfileNeedsSetup(error)?'상사정보 저장에 필요한 DB 항목이 아직 적용되지 않았습니다. 서버 설정 후 연결을 다시 확인해 주세요. 입력 내용은 아직 저장되지 않았습니다.':'상사정보를 불러오지 못했습니다. 연결과 사용 권한을 확인한 뒤 연결을 다시 확인해 주세요.',snoteCompanyProfileNeedsSetup(error)?'setup':'error');
 }finally{
  form.dataset.loading='false';if(retry)retry.disabled=false;
 }
}
async function snoteSaveCompanyProfile(event){
 event.preventDefault();
 const form=event.currentTarget,button=byId('snote90-company-save');
 if(form.dataset.saving==='true')return;
 if(!S.ready||!S.members.some(m=>m.user_id===S.user?.id&&m.active&&m.role==='admin')){snoteCompanyProfileStatus('상사 관리자만 정보를 저장할 수 있습니다.','error');return;}
 if(form.dataset.serverReady!=='true'){snoteCompanyProfileStatus('상사정보를 먼저 불러와야 저장할 수 있습니다.','error');return;}
 if(!form.reportValidity())return;
 const get=key=>byId('snote90-company-'+key).value.trim();
 const profile={name:get('name'),business_number:get('business').replace(/\D/g,''),corporate_number:get('corporate').replace(/\D/g,''),representative_name:get('representative'),business_postcode:get('postcode'),business_address:get('address'),business_address_detail:get('address-detail'),admin_name:get('admin-name'),admin_phone:get('admin-phone').replace(/\D/g,'')};
 if(form.dataset.phoneSupported==='true'){
  const enteredPhone=get('phone'),phone=enteredPhone.replace(/\D/g,'');
  if(enteredPhone&&(!/^[0-9 -]+$/.test(enteredPhone)||!/^\d{8,12}$/.test(phone))){snoteCompanyProfileStatus('사업자 전화번호를 숫자 8~12자리로 입력해 주세요.','error');return;}
  profile.business_phone=phone;
 }
 if(profile.corporate_number&&!/^\d{13}$/.test(profile.corporate_number)){snoteCompanyProfileStatus('법인등록번호를 숫자 13자리로 입력해 주세요.','error');return;}
 if(profile.name.length<2||!profile.representative_name||!profile.business_address||!profile.admin_name||!/^\d{10}$/.test(profile.business_number)||!/^01[016789]\d{7,8}$/.test(profile.admin_phone)){
  snoteCompanyProfileStatus('상사명·사업자등록번호·대표자·주소와 관리자 연락처를 확인해 주세요.','error');return;
 }
 const companyId=S.company.id,userId=S.user.id;
 const controls=[...form.querySelectorAll('input,button')].map(element=>[element,element.disabled]);
 for(const [element] of controls)element.disabled=true;
 form.dataset.saving='true';button.disabled=true;button.textContent='저장 중…';snoteCompanyProfileStatus('상사정보를 저장하는 중입니다.');
 try{
  const {data,error}=await S.client.rpc('snote_save_company_profile',{p_company:companyId,p_profile:profile});if(error)throw error;
  if(byId('snote90-company-form')!==form||S.company?.id!==companyId||S.user?.id!==userId)return;
  if(!data?.company||data.company.id!==companyId||!data.admin)throw Error('저장 결과를 확인하지 못했습니다.');
  if(Object.hasOwn(profile,'business_phone')&&data.company.business_phone!==profile.business_phone)throw Object.assign(Error('사업자 전화번호 저장을 확인하지 못했습니다. DB 전화번호 저장 함수를 적용한 뒤 다시 저장해 주세요.'),{code:'SNOTE_PHONE_SAVE_MISMATCH'});
  if(data.company.corporate_number!==profile.corporate_number)throw Error('법인등록번호 저장 결과를 확인하지 못했습니다.');
  S.company={...S.company,...data.company};snote2184ProfileState=null;
  const member=S.members.find(m=>m.user_id===userId);if(member)Object.assign(member,data.admin);
  if(currentUser){currentUser.company=S.company.name;currentUser.name=data.admin.display_name;currentUser.phone=data.admin.phone;}
  for(const account of dealerAccounts){account.company=S.company.name;if(account.username===ownerAlias(userId)){account.name=data.admin.display_name;account.phone=data.admin.phone;}}
  byId('zc86-company-name').textContent=S.company.name;byId('zc86-account').textContent=data.admin.display_name;
  snotePaintProfileIdentity(data.admin.display_name,'admin');byId('profile-avatar').textContent=data.admin.display_name.slice(0,1);
  snoteFillCompanyProfile(data.company,data.admin);form.dataset.dirty='false';
  if(typeof snote95UpdateDocumentCompany==='function')snote95UpdateDocumentCompany();
  snoteCompanyProfileStatus('상사정보를 저장했습니다.','success');
 }catch(error){
  if(byId('snote90-company-form')!==form||S.company?.id!==companyId)return;
  if(snoteCompanyProfileNeedsSetup(error))form.dataset.serverReady='false';
  snoteCompanyProfileStatus(error?.code==='SNOTE_PHONE_SAVE_MISMATCH'?error.message:snoteCompanyProfileNeedsSetup(error)?'상사정보 저장에 필요한 DB 항목이 아직 적용되지 않았습니다. 서버 설정 후 연결을 다시 확인해 주세요. 입력 내용은 저장되지 않았습니다.':'상사정보를 저장하지 못했습니다. 입력 내용은 유지됩니다. 다시 시도해 주세요.',snoteCompanyProfileNeedsSetup(error)?'setup':'error');
 }finally{
  for(const [element,disabled] of controls)element.disabled=disabled;
  form.dataset.saving='false';button.textContent='상사정보 저장';button.disabled=form.dataset.serverReady!=='true';
 }
}
function snoteRenderAdminSettings(){
 if(!isSnoteAdmin()||!S.ready)return;
 const host=byId('alt-content');const invitePane=byId('zc86-invite-area');const inviteHome=byId('zc86-admin-tools');if(invitePane&&inviteHome&&invitePane.parentElement!==inviteHome)inviteHome.appendChild(invitePane);byId('alt-title').style.display='none';byId('alt-copy').style.display='none';
 host.innerHTML=`<div class="snote90-settings">${snoteProfileSettingsMarkup()}${snotePaymentSettingsMarkup()}${window.SnoteFinanceLock?.markup()||''}${window.SnoteDashboardDisplay?.markup()||''}${window.SnoteIdleSession?.markup()||''}${window.SnoteDealerFinanceRates?.markup()||''}<section id="snote-google-calendar-settings" class="snote-gcal-panel" aria-label="Google 캘린더 연동"></section><section class="snote90-panel">
 <h3>상사 정보</h3><p>상사 정보와 관리자 연락처를 입력한 뒤 저장하세요. 도장·로고 이미지는 등록 시 별도로 저장됩니다.</p>
 <form id="snote90-company-form">
 <div class="snote-company-fields">
 <label>상사명<input id="snote90-company-name" required minlength="2" maxlength="100" autocomplete="organization"></label>
 <label>사업자등록번호<input id="snote90-company-business" required maxlength="12" inputmode="numeric" pattern="(?:[0-9]{10}|[0-9]{3}-[0-9]{2}-[0-9]{5})" placeholder="123-45-67890"></label>
 <label>법인등록번호<input id="snote90-company-corporate" maxlength="14" inputmode="numeric" pattern="(?:[0-9]{13}|[0-9]{6}-[0-9]{7})" placeholder="123456-1234567"></label>
 <label>대표자명<input id="snote90-company-representative" required maxlength="40"></label>
 <label>우편번호<input id="snote90-company-postcode" maxlength="5" inputmode="numeric" readonly placeholder="주소검색 시 자동 입력"></label>
 <div class="snote-company-wide snote-company-address-field"><label for="snote90-company-address">사업장 주소</label><div class="snote-company-address-row"><input id="snote90-company-address" required maxlength="200" autocomplete="street-address" placeholder="카카오 주소검색으로 주소를 선택해 주세요"><button type="button" class="btn-ghost" id="snote90-company-address-search" onclick="zc73OpenPostcode('snote90-company-address')">주소 검색</button></div></div>
 <label>상세주소<input id="snote90-company-address-detail" maxlength="200" autocomplete="address-line2" placeholder="동·호수 등 상세주소"></label>
 <label>사업자 전화번호<input id="snote90-company-phone" type="tel" inputmode="tel" maxlength="20" autocomplete="section-company work tel" placeholder="02-1234-5678" aria-describedby="snote90-company-phone-note" disabled><small id="snote90-company-phone-note" hidden></small></label>
 <label>관리자 성명<input id="snote90-company-admin-name" required maxlength="40" autocomplete="name"></label>
 <label>관리자 휴대전화<input id="snote90-company-admin-phone" required type="tel" maxlength="13" pattern="(?:01[016789][0-9]{7,8}|01[016789]-[0-9]{3,4}-[0-9]{4})" autocomplete="tel" placeholder="010-1234-5678"></label>
 <label class="snote-company-wide">관리자 이메일<input id="snote90-company-admin-email" type="email" readonly></label>
 </div>
 <div class="snote-company-actions"><button type="submit" class="btn-primary" id="snote90-company-save" disabled>상사정보 저장</button><button type="button" id="snote90-company-retry" hidden>연결 다시 확인</button></div>
 <p id="snote90-company-message" class="snote-company-message" role="status" aria-live="polite" aria-atomic="true">상사정보를 불러오는 중…</p>
 </form>
 <div class="snote203-assets"><div class="snote203-asset"><strong>법인인감 이미지</strong><small>계약서에 사용할 PNG·JPG·WEBP</small><div id="snote203-stamp-preview" class="snote203-asset-preview">등록된 이미지 없음</div><input type="file" id="snote203-stamp-file" accept="image/png,image/jpeg,image/webp" hidden><div class="snote203-asset-actions"><button type="button" onclick="document.getElementById('snote203-stamp-file').click()">이미지 등록 / 변경</button><button type="button" class="snote203-muted" id="snote203-stamp-delete">삭제</button></div></div><div class="snote203-asset"><strong>상사명판 이미지</strong><small>PNG·JPG·WEBP 이미지 파일</small><div id="snote2346-nameplate-preview" class="snote203-asset-preview">등록된 이미지 없음</div><input type="file" id="snote2346-nameplate-file" accept="image/png,image/jpeg,image/webp" hidden><div class="snote203-asset-actions"><button type="button" onclick="document.getElementById('snote2346-nameplate-file').click()">이미지 등록 / 변경</button><button type="button" class="snote203-muted" id="snote2346-nameplate-delete">삭제</button></div></div><div class="snote203-asset"><strong>법인직인 이미지</strong><small>매매업자 옆에 날인할 PNG·JPG·WEBP</small><div id="snote203-office-stamp-preview" class="snote203-asset-preview">등록된 이미지 없음</div><input type="file" id="snote203-office-stamp-file" accept="image/png,image/jpeg,image/webp" hidden><div class="snote203-asset-actions"><button type="button" onclick="document.getElementById('snote203-office-stamp-file').click()">이미지 등록 / 변경</button><button type="button" class="snote203-muted" id="snote203-office-stamp-delete">삭제</button></div></div><div class="snote203-asset"><strong>상사 로고 이미지</strong><small>PNG·JPG·WEBP 이미지 파일</small><div id="snote203-logo-preview" class="snote203-asset-preview">등록된 이미지 없음</div><input type="file" id="snote203-logo-file" accept="image/png,image/jpeg,image/webp" hidden><div class="snote203-asset-actions"><button type="button" onclick="document.getElementById('snote203-logo-file').click()">이미지 등록 / 변경</button><button type="button" class="snote203-muted" id="snote203-logo-delete">삭제</button></div></div></div>
 </section><section class="snote90-panel"><h3>직원 관리</h3><p>직원의 표시 이름과 역할을 관리합니다. 화면에는 내부 식별자를 표시하지 않습니다.</p>
 <div id="snote90-members">직원 목록 불러오는 중...</div></section>
 <section class="snote90-panel"><h3>직원 초대</h3><p>딜러·경리 권한을 선택해 초대 링크를 만드세요. 생성된 링크를 직원에게 전달하면 초대받은 이메일로 가입할 수 있습니다.</p><div id="snote90-invite-mount"></div></section>
 <section class="snote90-panel"><h3>재고금융사 및 한도 관리</h3><p>상사 공통 금융사·한도와 기본 연이율을 관리합니다. 개인 이율은 내 재고금융 이율에서 설정합니다.</p>
 <div id="snote90-lenders"></div><div class="snote90-inline"><label>신규 금융사<input id="snote90-lender-name" maxlength="45" placeholder="금융사 이름"></label><label>한도 (원)<input id="snote90-lender-limit" class="detail-money-input" inputmode="numeric" placeholder="예: 1000000000"></label><button type="button" class="btn-primary" id="snote90-lender-add">금융사 추가</button></div></section>
 <section class="snote90-panel snote203-bank-card"><h3>선재고 설정</h3><p>선재고 통장 총액 및 연결 계좌 정보를 관리합니다. 실제 은행 계좌와 자동 연동되지 않습니다.</p>
 <div class="snote203-bank-fields"><label>선재고 총액 (원)<input id="snote203-bank-total" type="text" inputmode="numeric" placeholder="0" oninput="this.value=this.value.replace(/[^0-9]/g,'').replace(/\\B(?=(\\d{3})+(?!\\d))/g,',')"></label><label>은행명<input id="snote203-bank-name" maxlength="35" placeholder="은행명"></label><label>계좌번호<input id="snote203-bank-account" maxlength="45" placeholder="계좌번호"></label><label>계좌명 / 예금주<input id="snote203-bank-holder" maxlength="45" placeholder="예금주 또는 계좌명"></label></div><div class="snote203-bank-actions"><button class="btn-primary" type="button" onclick="snote203SavePrestockSettings()">선재고 설정 저장</button></div>
 </section></div>`;
 snoteFillCompanyProfile(S.company,{display_name:S.members.find(m=>m.user_id===S.user.id)?.display_name,phone:''});
 byId('snote90-company-form').addEventListener('submit',snoteSaveCompanyProfile);
 byId('snote90-company-retry').addEventListener('click',snoteLoadCompanyProfile);
 for(const [kind,{prefix}] of Object.entries(snote203AssetKinds)){
  byId(prefix+'-file').addEventListener('change',event=>snote203UploadAsset(kind,event.currentTarget));
  byId(prefix+'-delete').addEventListener('click',()=>snote203DeleteAsset(kind));
 }
 byId('snote90-company-form').addEventListener('input',e=>{e.currentTarget.dataset.dirty='true';});
 byId('snote90-company-phone').addEventListener('input',event=>{if(!event.isComposing)snoteFormatBusinessPhoneInput(event.currentTarget,event.inputType);});
 byId('snote90-company-address').addEventListener('input',e=>{if(e.isTrusted)byId('snote90-company-postcode').value='';});
 snoteLoadCompanyProfile();
 const oldMount=byId('zc86-invite-area');byId('snote90-invite-mount').appendChild(oldMount);oldMount.hidden=false;
 snote90LenderDraft=ACC44_LENDER_LIMITS.map(row=>[...row]);
 byId('snote90-lender-add').addEventListener('click',()=>{
  snote90CaptureLenders();
  const name=byId('snote90-lender-name').value.trim();const limit=zc157ParseLimit(byId('snote90-lender-limit').value);
  if(!name||name.length>45||!Number.isSafeInteger(limit)||limit<0||limit>1000000000000)return window.snoteAlert('금융사 이름과 한도 금액을 확인해주세요.');
  if(snote90LenderDraft.some(row=>row[0]===name))return window.snoteAlert('이미 등록된 금융사입니다.');
  if(snote90LenderDraft.length>=30)return window.snoteAlert('금융사는 최대 30곳까지 가능합니다.');
  snote90LenderDraft.push([name,limit,0]);snote90RenderLenders();byId('snote90-lender-name').value='';byId('snote90-lender-limit').value='';
 });
 snote90RenderLenders();snote203FillBank();snote203LoadAssets().catch(e=>console.warn('상사 이미지 미리보기',e));snote90RefreshMembers().catch(e=>snote253Feedback(byId('snote90-members'),'직원 조회 실패: '+errMsg(e)));
 window.snoteMountGoogleCalendarSettings?.();
}
let snote90LenderDraft=[];
function snote90CaptureLenders(){for(const row of byId('snote90-lenders')?.querySelectorAll('.snote203-lender')||[]){const entry=snote90LenderDraft.find(x=>x[0]===row.dataset.name);if(entry){entry[1]=row.querySelector('[data-limit]').value;entry[2]=row.querySelector('[data-rate]').value;}}}
function snote90RenderLenders(){
 const host=byId('snote90-lenders');if(!host)return;host.replaceChildren();
 for(const [name,limit,rate=null] of snote90LenderDraft){
  const row=document.createElement('div');row.className='snote90-lender snote203-lender';row.dataset.name=name;
  const strong=document.createElement('strong');strong.textContent=name;
  const limitLabel=document.createElement('label');limitLabel.textContent='한도';const input=document.createElement('input');input.type='text';input.inputMode='numeric';input.dataset.limit='';input.value=typeof limit==='number'?limit.toLocaleString('ko-KR'):limit;input.setAttribute('aria-label',name+' 재고한도 (원)');input.oninput=()=>{input.value=input.value.replace(/[^0-9]/g,'').replace(/\B(?=(\d{3})+(?!\d))/g,',');};limitLabel.append(input);
  const rateLabel=document.createElement('label');rateLabel.textContent='기본 연이율 (%)';const interest=document.createElement('input');interest.type='number';interest.step='0.01';interest.min='0';interest.max='100';interest.dataset.rate='';interest.value=rate==null?'':String(rate);interest.setAttribute('aria-label',name+' 재고 연이율 (%)');rateLabel.append(interest);
  const del=document.createElement('button');del.type='button';del.textContent='−';del.className='snote90-danger';del.setAttribute('aria-label',name+' 금융사 삭제');del.dataset.settingsSymbol='minus';del.onclick=async()=>{snote90CaptureLenders();if(cars.some(c=>c.inventoryLender===name)||snote90LenderDraft.length<=1)return window.snoteAlert('사용 중이거나 마지막 금융사는 삭제할 수 없습니다.');const current=snote253MessageCurrent(()=>S.ready&&isSnoteAdmin()&&del.isConnected&&snote90LenderDraft.length>1&&!cars.some(c=>c.inventoryLender===name));if(await window.snoteConfirm(name+' 금융사를 목록에서 삭제할까요? 아래 저장 버튼을 눌러 적용합니다.',{isCurrent:current})&&current()){snote90LenderDraft=snote90LenderDraft.filter(x=>x[0]!==name);snote90RenderLenders();}};
  row.append(strong,limitLabel,rateLabel,del);host.append(row);
 }
 let save=byId('snote90-lenders-save');if(!save){const footer=document.createElement('div');footer.className='snote-settings-footer';save=document.createElement('button');save.id='snote90-lenders-save';save.type='button';save.textContent='금융사 설정 저장';footer.append(save);host.parentElement.append(footer);}
 save.onclick=async()=>{snote90CaptureLenders();const next=snote90LenderDraft.map(([name,limit,rate])=>[name,zc157ParseLimit(limit),String(rate??'').trim()?Number(rate):null]);if(next.some(x=>!Number.isSafeInteger(x[1])||x[1]<0||x[1]>1000000000000||x[2]===null||!Number.isFinite(x[2])||x[2]<0||x[2]>100))return window.snoteAlert('모든 금융사의 한도와 연이율(0~100%)을 확인해주세요.');const actor=S.user?.id,company=S.company?.id;save.disabled=true;try{if(!persistFinanceCompanies(next))throw Error('설정 저장 실패');const result=await flush();if(S.user?.id!==actor||S.company?.id!==company)return;if(result?.ok!==true)throw Error('서버 저장 실패');snote90LenderDraft=next;try{if(!await snoteLoadDealerRates({force:true}))throw Error('RATE_REFRESH_UNCONFIRMED');}catch(_){if(S.user?.id===actor&&S.company?.id===company)toast('금융사는 저장되었습니다. 개인 이율 설정에서 다시 불러와 주세요.');return;}if(S.user?.id===actor&&S.company?.id===company){window.SnoteDealerFinanceRates?.mount();toast('금융사 설정을 모두 저장했습니다.');}}catch(e){toast('서버 저장을 확인하지 못했습니다. 입력을 유지하며 다시 저장할 수 있습니다.');}finally{save.disabled=false;}};
}
function snote203FillBank(){
 const cfg=snote203PrestockConfig();
 const total=$('snote203-bank-total');if(!total)return;
 total.value=cfg.total===null?'':cfg.total.toLocaleString('ko-KR');$('snote203-bank-name').value=cfg.bank;
 $('snote203-bank-account').value=cfg.account;$('snote203-bank-holder').value=cfg.holder;
}
let snote203AssetLoad=0,snote128CompanyAssets=null;
const snote203AssetBusy=new Set();
const snote203AssetKinds=Object.freeze({companyStamp:{prefix:'snote203-stamp',label:'법인인감'},companyLogo:{prefix:'snote203-logo',label:'상사 로고'},companyOfficeStamp:{prefix:'snote203-office-stamp',label:'법인직인'},companyNameplate:{prefix:'snote2346-nameplate',label:'상사명판'}});
window.snoteCompanyAssetScope=()=>{
 const member=S.members.find(row=>row.user_id===S.user?.id&&row.company_id===S.company?.id&&row.active===true&&['admin','dealer','accountant'].includes(row.role));
 if(!S.ready||!S.client||!S.company?.id||!S.user?.id||!currentUser||!member)return null;
 return {companyId:S.company.id,userId:S.user.id,client:S.client,actor:currentUser};
};
function snote128ClearCompanyConsumers(kind,oldURL){
 if(kind==='companyStamp'&&(!oldURL||snote128StampState.url===oldURL))snote128StampState={status:'idle',url:null};
 if(kind==='companyStamp'){const preview=document.getElementById('contract-office-dialog');if(preview?.__coStampArtwork&&(!oldURL||preview.__coStampArtwork.source===oldURL))preview.__coStampArtwork=null;}
 if(kind==='companyOfficeStamp'){const preview=document.getElementById('contract-office-dialog');if(preview?.__coOfficeStampArtwork&&(!oldURL||preview.__coOfficeStampArtwork.source===oldURL))preview.__coOfficeStampArtwork=null;}
 for(const image of document.querySelectorAll('img')){
  if(oldURL?image.getAttribute('src')!==oldURL&&image.dataset.snoteCompanySource!==oldURL:image.dataset.snoteCompanyAsset!==kind)continue;
  if(kind==='companyLogo'&&image.classList.contains('zc-footer-emblem')){image.closest('.snote-document-logo')?.classList.remove('is-company-logo');snote128BindCompanyImage(image,null,kind,'상사 로고','');}
  else{image.onerror=null;image.removeAttribute('src');delete image.dataset.snoteCompanySource;image.hidden=true;image.style.display='none';}
 }
}
function snote128AssetStore(){
 if(snote128CompanyAssets)return snote128CompanyAssets;
 if(!window.SnoteCompanyAssets)throw Error('COMPANY_ASSET_LOADER_UNAVAILABLE');
 snote128CompanyAssets=window.SnoteCompanyAssets.create({
  context:window.snoteCompanyAssetScope,
  records:(kind,context)=>snote203AssetRecords(kind,context),
  download:async(record,context)=>{const result=await context.client.storage.from('zc-vehicle-private').download(record.file_path);if(result.error)throw result.error;return result.data;},
  createURL:blob=>URL.createObjectURL(blob),revokeURL:url=>URL.revokeObjectURL(url),
  decode:async url=>{const image=new Image();image.src=url;await image.decode();if(!image.naturalWidth||!image.naturalHeight)throw Error('IMAGE_EMPTY');},
  onClear:snote128ClearCompanyConsumers
 });return snote128CompanyAssets;
}
async function snote128LoadCompanyAsset(kind){const context=window.snoteCompanyAssetScope();if(!context)return null;if(!window.SnoteCompanyAssets)await window.SnoteFeatures.load('companyAssets');const now=window.snoteCompanyAssetScope();if(!now||['companyId','userId','client','actor'].some(key=>now[key]!==context[key]))throw Error('CONTEXT_CHANGED');return snote128AssetStore().load(kind);}
window.snoteLoadDocumentLogo=()=>snote128LoadCompanyAsset('companyLogo');
window.snoteLoadDocumentStamp=()=>snote128LoadCompanyAsset('companyStamp');
window.snoteLoadDocumentOfficeStamp=()=>snote128LoadCompanyAsset('companyOfficeStamp');
window.snoteCompanyAssetState=kind=>snote128CompanyAssets?snote128CompanyAssets.snapshot(kind):{status:'idle',url:null,path:null,companyId:window.snoteCompanyAssetScope()?.companyId||null,userId:window.snoteCompanyAssetScope()?.userId||null};
async function snote203AssetRecords(kind,context=window.snoteCompanyAssetScope()){
 if(!context)return [];
 const result=await context.client.from('zc_media').select('*').eq('company_id',context.companyId).eq('group_name',kind).order('created_at',{ascending:false}).limit(40);
 if(result.error)throw result.error;
 return (result.data||[]).sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||'')));
}
async function snote203LoadAssets(){
 const request=++snote203AssetLoad,scope=snote128DocumentScope();
 await Promise.all(Object.entries(snote203AssetKinds).map(async([kind,{prefix,label}])=>{
  const box=byId(prefix+'-preview');if(!box)return;
  const current=()=>box.isConnected&&request===snote203AssetLoad&&snote128DocumentCurrent(scope);
  try{const url=await snote128LoadCompanyAsset(kind);if(!current())return;
   if(!url){box.textContent='등록된 이미지 없음';return;}
   const image=document.createElement('img');snote128BindCompanyImage(image,url,kind,'등록한 '+label);
   image.addEventListener('error',()=>{if(current()&&image.parentElement===box)box.textContent='이미지를 불러오지 못했습니다.';},{once:true});box.replaceChildren(image);
  }catch(_){if(current())box.textContent='이미지를 불러오지 못했습니다.';}
 }));
}
function snote203InvalidateDocumentLogo(kind){
 if(!Object.hasOwn(snote203AssetKinds,kind))return;
 snote128CompanyAssets?.invalidate(kind);
 if(kind==='companyLogo')snote95UpdateDocumentCompany();
 if(kind==='companyStamp'&&$('contract-overlay').classList.contains('open'))snote128RefreshContractStamp();
 window.dispatchEvent(new CustomEvent('snote:company-assets-changed',{detail:{kind}}));
}
window.snoteInvalidateCompanyAssets=snote203InvalidateDocumentLogo;
function snote128ResetCompanyAssets(){
 ++snote203AssetLoad;++snote95DocumentLogoRequest;snote95DocumentLogoReady=Promise.resolve();
 snote128CompanyAssets?.reset();snote128ResetContractStamp();
 for(const {prefix} of Object.values(snote203AssetKinds)){const box=byId(prefix+'-preview');if(box)box.textContent='등록된 이미지 없음';}
 window.dispatchEvent(new CustomEvent('snote:company-assets-changed',{detail:{kind:'companyLogo',reset:true}}));
}
function snote203AssetContext(kind){
 if(!Object.hasOwn(snote203AssetKinds,kind)||!isSnoteAdmin()||!S.ready||!S.client||!S.company||!S.user)return null;
 if(!S.members.some(member=>member.user_id===S.user.id&&member.company_id===S.company.id&&member.active&&member.role==='admin'))return null;
 return {client:S.client,companyId:S.company.id,userId:S.user.id,actor:currentUser};
}
function snote203LockAsset(kind){
 const prefix=snote203AssetKinds[kind]?.prefix;
 const card=byId(prefix+'-file')?.closest('.snote203-asset');
 const controls=[...(card?.querySelectorAll('button,input')||[])].map(element=>[element,element.disabled]);
 for(const [element] of controls)element.disabled=true;
 return ()=>{for(const [element,disabled] of controls)element.disabled=disabled;};
}
function snote203AssetFailure(stage,error){
 const code=String(error?.code||error?.statusCode||error?.status||'');
 if(code==='23514')return stage+' 실패: 이미지 등록용 DB 설정을 확인해 주세요.';
 if(['42501','401','403'].includes(code))return stage+' 실패: 상사 관리자 권한과 저장소 접근 권한을 확인해 주세요.';
 return stage+'에 실패했습니다. 연결 상태를 확인하고 다시 시도해 주세요.';
}
async function snote203UploadAsset(kind,input){
 const file=input.files?.[0];input.value='';const context=snote203AssetContext(kind);if(!file||!context)return;
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||!file.size||file.size>3*1024*1024){toast('PNG/JPG/WEBP 형식, 3MB 이하 이미지를 선택해주세요.');return}
 const {client,companyId,userId,actor}=context,key=companyId+':'+kind;
 if(snote203AssetBusy.has(key))return;
 snote203AssetBusy.add(key);const unlock=snote203LockAsset(kind);
 const isCurrent=()=>S.ready&&S.client===client&&S.company?.id===companyId&&S.user?.id===userId&&currentUser===actor&&!!snote203AssetContext(kind);
 let stage='기존 이미지 조회',uploadedPath=null,metadataSaved=false;
 try{
  const previous=await snote203AssetRecords(kind);
  if(!isCurrent())return;
  const id='snote203-'+kind.toLowerCase()+'-'+Date.now()+'-'+Math.random().toString(36).slice(2,8);
  const ext=file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg';
  const path=[companyId,userId,'branding',id+'.'+ext].join('/');
  stage='이미지 파일 업로드';
  const upload=await client.storage.from('zc-vehicle-private').upload(path,file,{contentType:file.type,upsert:false});
  if(upload.error)throw upload.error;
  uploadedPath=path;if(!isCurrent())return;
  const record={company_id:companyId,owner_id:userId,id,car_id:'company-brand',file_path:path,original_name:Array.from(file.name||'image.'+ext).slice(0,180).join(''),mime_type:file.type,file_size:file.size,group_name:kind,meta:{}};
  stage='이미지 등록 정보 저장';
  const save=await client.from('zc_media').insert(record);
  if(save.error)throw save.error;metadataSaved=true;
  if(!isCurrent())return;
  let cleanupFailed=false;
  for(const old of previous){
   try{
    const rm=await client.from('zc_media').delete().eq('company_id',companyId).eq('owner_id',old.owner_id).eq('id',old.id);
    if(rm.error){cleanupFailed=true;continue;}
    const removed=await client.storage.from('zc-vehicle-private').remove([old.file_path]);if(removed.error)cleanupFailed=true;
   }catch(_){cleanupFailed=true;}
  }
  if(!isCurrent())return;
  snote203InvalidateDocumentLogo(kind);await snote203LoadAssets();
  if(isCurrent())toast(cleanupFailed?'새 이미지는 저장됐지만 이전 파일 정리가 일부 완료되지 않았습니다.':snote203AssetKinds[kind].label+' 이미지를 저장했습니다.');
 }catch(error){if(isCurrent())toast(snote203AssetFailure(stage,error));}
 finally{
  if(uploadedPath&&!metadataSaved)try{await client.storage.from('zc-vehicle-private').remove([uploadedPath]);}catch(_){}
  unlock();snote203AssetBusy.delete(key);
 }
}
async function snote203DeleteAsset(kind){
 const context=snote203AssetContext(kind);if(!context)return;
 const {client,companyId,userId}=context,key=companyId+':'+kind;if(snote203AssetBusy.has(key))return;
 const isCurrent=snote253MessageCurrent(()=>S.ready&&S.client===client&&S.company?.id===companyId&&S.user?.id===userId&&!!snote203AssetContext(kind));
 if(!await window.snoteConfirm(snote203AssetKinds[kind].label+' 이미지를 삭제할까요?',{isCurrent})||!isCurrent()||snote203AssetBusy.has(key))return;
 snote203AssetBusy.add(key);const unlock=snote203LockAsset(kind);
 let stage='기존 이미지 조회';
 try{const previous=await snote203AssetRecords(kind);
  if(!isCurrent())return;
  let cleanupFailed=false;
  for(const row of previous){
   stage='이미지 등록 정보 삭제';
   const deleted=await client.from('zc_media').delete().eq('company_id',companyId).eq('owner_id',row.owner_id).eq('id',row.id);if(deleted.error)throw deleted.error;
   try{const removed=await client.storage.from('zc-vehicle-private').remove([row.file_path]);if(removed.error)cleanupFailed=true;}catch(_){cleanupFailed=true;}
  }
  if(!isCurrent())return;
  snote203InvalidateDocumentLogo(kind);await snote203LoadAssets();
  if(isCurrent())toast(cleanupFailed?'이미지 등록은 해제됐지만 파일 정리가 일부 완료되지 않았습니다.':'상사 이미지를 삭제했습니다.');
 }catch(error){if(isCurrent())toast(snote203AssetFailure(stage,error));}
 finally{unlock();snote203AssetBusy.delete(key);}
}
let snote130StaffRequest=0;
async function snote90RefreshMembers(){
 const host=byId('snote90-members');if(!host||!isSnoteAdmin()||!S.ready||snoteCompanyActor()?.role!=='admin')return;
 const request=++snote130StaffRequest,client=S.client,companyId=S.company.id,userId=S.user.id,actor=currentUser;
 const current=()=>host.isConnected&&request===snote130StaffRequest&&S.ready&&S.client===client&&S.company?.id===companyId&&S.user?.id===userId&&currentUser===actor&&snoteCompanyActor()?.role==='admin';
 const results=await Promise.allSettled([client.from('zc_members').select('user_id,display_name,role,active').eq('company_id',companyId).order('joined_at',{ascending:true}),Promise.resolve().then(()=>client.rpc('snote_company_staff_logins',{p_expected_company_id:companyId}))]);
 if(!current())return;
 if(results[0].status!=='fulfilled')throw results[0].reason;const r=results[0].value;if(r.error)throw r.error;
 const logins=results[1].status==='fulfilled'&&!results[1].value.error&&Array.isArray(results[1].value.data)?results[1].value.data:null;
 const allowedIds=new Set((r.data||[]).map(member=>member.user_id)),loginIds=new Map();
 for(const row of logins||[])if(row&&allowedIds.has(row.userId)&&(row.loginId===null||typeof row.loginId==='string'&&row.loginId.length<=320&&!/[\s\u0000-\u001f\u007f]/.test(row.loginId)))loginIds.set(row.userId,row.loginId);
 host.replaceChildren();
 for(const m of (r.data||[]).filter(member=>member.active!==false)){
  const row=document.createElement('div');row.className='snote90-member';
  const label=document.createElement('label');label.textContent='직원 이름';
  const input=document.createElement('input');input.value=m.display_name||'';input.maxLength=40;
  const identity=document.createElement('div');identity.className='snote-staff-login-line';const login=document.createElement('small');login.className='snote-staff-login-id';login.dataset.staffLoginId=m.user_id;const loginId=loginIds.get(m.user_id);login.textContent=loginId||(!logins?'ID 조회 확인 필요':'ID 확인 필요');login.title=loginId||'';login.setAttribute('aria-label','직원 로그인 ID: '+login.textContent);identity.append(input,login);label.appendChild(identity);
  const role=document.createElement('span');role.dataset.role=m.role;role.textContent=m.role==='admin'?'관리자':m.role==='accountant'?'경리':'딜러';
  const save=document.createElement('button');save.type='button';save.textContent='이름 저장';
  save.addEventListener('click',async()=>{
   if(!current()||!save.isConnected)return;const name=input.value.trim();if(name.length<1||name.length>40)return window.snoteAlert('직원 이름은 1~40자입니다.',{isCurrent:current});
   try{const {error}=await client.rpc('snote90_admin_update_name',{p_target:m.user_id,p_display_name:name,p_company_name:null});if(!current())return;if(error)throw error;
    const mm=S.members.find(x=>x.user_id===m.user_id);if(mm)mm.display_name=name;
    const alias=ownerAlias(m.user_id),account=dealerAccounts.find(a=>a.username===alias);if(account)account.name=name;
    if(m.user_id===S.user.id){currentUser.name=name;byId('zc86-account').textContent=name;snotePaintProfileIdentity(name,'admin')}
    renderCars();renderAccountantBar();window.snoteNotify('직원 이름 저장 완료',{tone:'success',isCurrent:current});
   }catch(e){if(current())window.snoteAlert('이름 변경 실패: '+errMsg(e),{isCurrent:current})}
  });const remove=document.createElement('button');remove.type='button';remove.className='snote90-danger';remove.dataset.settingsSymbol='minus';remove.setAttribute('aria-label','직원 삭제');remove.textContent='−';remove.disabled=m.user_id===S.user.id||m.role==='admin'||!m.active;remove.onclick=async()=>{const client=S.client,user=S.user,company=S.company?.id,current=snote253MessageCurrent(()=>S.ready&&S.client===client&&S.user===user&&S.company?.id===company&&isSnoteAdmin()&&remove.isConnected&&m.user_id!==user?.id&&m.role!=='admin'&&m.active);if(!await window.snoteConfirm((m.display_name||'직원')+'님의 접근을 비활성화할까요? 기존 차량과 기록은 보존합니다.',{isCurrent:current})||!current())return;remove.disabled=true;try{const result=await S.client.rpc('zc_manage_member',{p_target:m.user_id,p_role:m.role,p_active:false});if(result.error)throw result.error;if(!current())return;const member=S.members.find(x=>x.user_id===m.user_id);if(member)member.active=false;await snote90RefreshMembers();}catch(e){if(current()){window.snoteAlert('직원 삭제 실패: '+errMsg(e),{isCurrent:current});remove.disabled=false;}}};row.append(label,role,save,remove);host.appendChild(row);
 }
}

byId('zc86-members-refresh').addEventListener('click',()=>refreshStaffList().catch(e=>window.snoteAlert(errMsg(e))));
let snoteInviting=false;
byId('zc86-invite-create').addEventListener('click',async()=>{
 if(snoteInviting)return;
 const result=byId('zc86-invite-result'),input=byId('zc86-invite-email'),button=byId('zc86-invite-create');
 if(!S.ready||!S.user||!S.members.some(m=>m.user_id===S.user.id&&m.active&&m.role==='admin')){snote253Feedback(result,'상사 관리자만 직원을 초대할 수 있습니다.');return;}
 if(!input.reportValidity())return;
 const email=input.value.trim(),role=byId('zc86-invite-role').value;
 if(!['dealer','accountant'].includes(role)){snote253Feedback(result,'딜러 또는 경리 권한을 선택해 주세요.');return;}
 const client=S.client,user=S.user,company=S.company?.id,current=snote253MessageCurrent(()=>S.ready&&S.client===client&&S.user===user&&S.company?.id===company&&isSnoteAdmin()&&result.isConnected);
 snoteInviting=true;button.disabled=true;result.hidden=false;result.textContent='초대 링크 생성 중…';
 try{
  const {data,error}=await client.rpc('zc_issue_invite',{p_email:email,p_role:role});if(!current())return;if(error)throw error;
  const code=typeof data==='string'?data:data?.code||data?.token;
  if(!code||!/^[A-Za-z0-9_-]{16,200}$/.test(code))throw Error('발급된 초대코드를 확인하지 못했습니다.');
  const url=new URL(SNOTE_SIGNUP_URL);url.hash=new URLSearchParams({invite:code}).toString();
  result.replaceChildren();
  const text=document.createElement('span');text.textContent=email+' · '+(role==='dealer'?'딜러':'경리')+' 초대 (48시간 유효)';
  const link=document.createElement('input');link.type='text';link.readOnly=true;link.value=url.toString();link.setAttribute('aria-label','직원 가입 초대 링크');
  const copy=document.createElement('button');copy.type='button';copy.textContent='초대 링크 복사';
  copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(link.value);copy.textContent='복사됨';}catch(_){link.focus();link.select();copy.textContent='선택된 링크를 복사해 주세요';}});
  const hint=document.createElement('small');hint.textContent='이메일이 자동 발송되지는 않습니다. 이 링크를 초대받은 직원에게 전달해 주세요.';
  result.append(text,link,copy,hint);
 }catch(e){if(current())snote253Feedback(result,'초대 링크 생성 실패: '+errMsg(e));}
 finally{snoteInviting=false;button.disabled=false;}
});
byId('zc86-create-company').addEventListener('click',async()=>{try{await afterOnboard('new')}catch(e){msg(errMsg(e),'error')}});
byId('zc86-join-company').addEventListener('click',async()=>{try{await afterOnboard('join')}catch(e){msg(errMsg(e),'error')}});
function snoteSetPasswordVisibility(visible){
 byId('zc-cloud-password').type=visible?'text':'password';
 const toggle=byId('snote-login-password-toggle');
 toggle.setAttribute('aria-pressed',String(visible));
 toggle.setAttribute('aria-label',visible?'비밀번호 숨기기':'비밀번호 표시');
}
byId('snote-login-password-toggle').addEventListener('click',()=>snoteSetPasswordVisibility(byId('zc-cloud-password').type==='password'));
function snoteSetAuthNavigationBusy(busy){
 for(const id of ['snote-auth-back','zc86-register','snote-dealer-register','snote-invite-open','snote-signup-login'])byId(id).disabled=busy;
}
function snoteAuthModeFromLocation(){
 const fragment=location.hash.slice(1),entry=history.state?.snoteNavigation;
 const code=new URLSearchParams(fragment).get('invite');
 if(code&&/^[A-Za-z0-9_-]{16,200}$/.test(code))byId('snote-staff-code').value=code;
 if((!fragment||entry?.urlVersion===2)&&entry?.view==='auth'&&['login','admin','dealer','staff','complete'].includes(entry.mode))return entry.mode;
 if(fragment==='login'&&entry?.view==='auth'&&entry.mode==='complete')return 'complete';
 if(fragment==='signup')return 'admin';
 if(fragment==='invite')return 'staff';
 if(code&&/^[A-Za-z0-9_-]{16,200}$/.test(code))return 'staff';
 return 'login';
}
function snoteShowAuth(mode,writeURL=true,replaceURL=false){
 window.SnoteAccountRecovery?.close?.({restoreFocus:false});
 if(S.ready)return;
 window.snoteResetDealerScheduler?.();
 const current=['admin','dealer','staff','complete'].includes(mode)?mode:'login';
 gate.hidden=false;gate.dataset.authMode=current;snoteSetPasswordVisibility(false);
 login.hidden=current!=='login'||!config;
 setup.hidden=!!config||current!=='login';
 byId('snote-registration-form').hidden=!['admin','dealer'].includes(current);
 window.SnoteRegistration?.show(current==='admin'?'representative':current==='dealer'?'dealer':null);
 byId('snote-staff-signup').hidden=current!=='staff';
 byId('snote-signup-complete').hidden=current!=='complete';
 byId('zc86-onboard').hidden=true;byId('snote-auth-back').hidden=current==='login';
 const labels={login:['로그인',''],admin:['상사대표 가입','상사 정보와 관리자 정보를 입력해 주세요.'],dealer:['일반딜러 가입','대표 계정 없이 내 업무공간을 등록합니다.'],staff:['초대받은 직원 가입','초대받은 이메일과 코드로 소속 상사에 가입하세요.'],complete:['이메일을 확인해 주세요','이메일 인증을 마친 뒤 계정으로 로그인하세요.']};
 byId('zc-cloud-title').textContent=labels[current][0];byId('snote-login-description').textContent=labels[current][1];byId('snote-login-description').hidden=!labels[current][1];
 for(const id of ['zc-cloud-password','snote-registration-password','snote-registration-password-confirm','snote-staff-password','snote-staff-password-confirm']){byId(id).value='';byId(id).setCustomValidity('');}
 msg('');gate.scrollTop=0;
 if(writeURL)snoteWriteAuthHistory(current,replaceURL?'replace':'push');
 else if(current==='complete')snoteWriteAuthHistory(current,'replace');
 const focusId=['admin','dealer'].includes(current)?'snote-registration-company':current==='staff'?'snote-staff-code':current==='complete'?'snote-signup-login':config?'zc-cloud-email':'zc-cloud-url';
 byId(focusId).focus({preventScroll:true});
 if(current==='login')void snote312LoginAutofill?.restore();
}
byId('zc86-register').addEventListener('click',()=>snoteShowAuth('admin'));
byId('snote-dealer-register').addEventListener('click',()=>snoteShowAuth('dealer'));
byId('snote-invite-open').addEventListener('click',()=>snoteShowAuth('staff'));
byId('snote-auth-back').addEventListener('click',()=>snoteShowAuth('login'));
byId('snote-signup-login').addEventListener('click',()=>{if(S.busy)return;if(location.origin===new URL(SNOTE_SIGNUP_URL).origin)snoteShowAuth('login');else location.assign(SNOTE_SIGNUP_URL);});
for(const kind of ['staff']){
 byId('snote-'+kind+'-signup').addEventListener('submit',e=>{e.preventDefault();registerAccount('invite');});
 const confirmation=byId('snote-'+kind+'-password-confirm');
 const password=byId('snote-'+kind+'-password');
 const match=()=>confirmation.setCustomValidity(confirmation.value&&confirmation.value!==password.value?'비밀번호가 일치하지 않습니다.':'');
 confirmation.addEventListener('input',match);password.addEventListener('input',match);
}
function snoteRestoreAuthNavigation(event){if(window.SnoteMobilePopupHistory?.handleNavigationEvent(event))return;if(snoteRegistrationOperation){snoteRegistrationAuthEpoch++;window.SnoteRegistration?.authChanged?.();}if(!S.ready&&!S.busy&&!snoteWorkspaceVisible())snoteShowAuth(snoteAuthModeFromLocation(),false);}
addEventListener('popstate',snoteRestoreAuthNavigation);
addEventListener('hashchange',snoteRestoreAuthNavigation);
login.addEventListener('submit',doSignIn);
byId('zc-cloud-connect').addEventListener('click',async()=>{
 const conf=validConfig({url:byId('zc-cloud-url').value.trim(),key:byId('zc-cloud-key').value.trim()});
 if(!conf)return msg('프로젝트 URL·Publishable 키를 확인해 주세요.');
 try{await ensureConnection(conf);originalSet.call(localStorage,keyConfig,JSON.stringify(conf));setup.hidden=true;login.hidden=false;msg('연결 정보 저장됨. 온라인 계정으로 로그인하면 서버 인증을 확인합니다.');}
 catch(e){msg('서버 연결 오류: '+errMsg(e))}
});
byId('zc-cloud-config-change').addEventListener('click',()=>{snote352ClearOAuthReturn();S.client=null;setup.hidden=false;login.hidden=true;byId('zc86-onboard').hidden=true;msg('')});
async function snote95AutoRestore(){
 if(window.SnoteRecoveryRedirecting||!config||S.ready||S.busy)return;
 const oauth=snote352OAuthReturn(config.url),returned=oauth?.consume(window.location.href),returnNotice=returned?oauth.notice(window.location.href):null;
 const restore=returned?oauth:snote95Remember()?snote95RememberRestore(config.url):null,captured=returned||restore?.capture();
 if(!captured){if(snote95Remember())msg('자동 로그인 유지 기간이 끝났거나 확인되지 않아 다시 로그인이 필요합니다.');return;}
 S.busy=true;
 try{
  msg('저장된 계정 확인 중…');
  const client=await requireAuthClient();
  const saved=await client.auth.getSession();
  if(saved.error||!restore.matches(captured,saved.data?.session)){msg('자동 로그인 유지 기간이 끝났거나 로그인 계정이 변경되었습니다. 다시 로그인하세요.');return;}
  const {data,error}=await client.auth.getUser(saved.data.session.access_token);
  const latest=await client.auth.getSession();
  if(error||data?.user?.id!==captured.userId||latest.error||!restore.matches(captured,latest.data?.session)){msg('로그인이 만료되었거나 계정이 변경되었습니다. 다시 로그인하세요.');return;}
  const verifiedUser=data.user;S.user=verifiedUser;
  const still=()=>S.client===client&&S.user===verifiedUser&&restore.matches(captured,latest.data.session)&&(!returned||!S.company||S.company.id===captured.companyId);
  await hydrateWorkspace('',returned?still:null); // Existing server membership/session checks and sensitive lock stay in force.
  if(returned&&still()&&S.ready){snote352RememberGoogleNotice(captured,returnNotice);void window.snoteOpenGoogleCalendarSettings?.();}
  msg('');
 }catch(e){console.warn('자동 로그인 확인 실패:',e?.message||e);msg('자동 로그인 확인에 실패했습니다. 계정으로 다시 로그인하세요.');}
 finally{if(returned)oauth.clear();S.busy=false;}
}
const config=publicDefault||validConfig(parsePayload(localStorage.getItem(keyConfig))||{});
if(config){setup.hidden=true;login.hidden=false;byId('zc-cloud-url').value=config.url;byId('zc-cloud-key').value=config.key;}
snoteShowAuth(snoteAuthModeFromLocation(),false);
byId('snote95-remember').checked=snote95Remember();
try{snote312LoginAutofill=window.SnoteLoginAutofillForm?.mount({form:login,email:byId('zc-cloud-email'),password:byId('zc-cloud-password'),checkbox:byId('snote95-remember'),note:byId('zc-login-remember-note'),context:()=>({project:S.rpcConfig?.url||config?.url,canFill:!!config&&!gate.hidden&&gate.dataset.authMode==='login'&&!login.hidden&&!S.ready&&!S.busy&&!currentUser&&!window.SnoteRecoveryRedirecting&&!byId('snote-account-recovery')?.open})})||null;}catch(_){}
window.snoteForgetLoginAutofill=email=>snote312LoginAutofill?.forget(email);
byId('snote95-remember').addEventListener('change',()=>{if(!byId('snote95-remember').checked)try{localStorage.setItem(snote95RememberKey,'0');const marker=snote95RememberRestore(S.rpcConfig?.url||config?.url);if(marker)localStorage.removeItem(marker.key);}catch(_){}});
if(publicDefault){byId('zc-cloud-config-change').hidden=true;}
const legacyOffline=byId('zc-cloud-offline');if(legacyOffline)legacyOffline.remove();
// Never bypass online auth on file:// or at any unknown origin.
if(location.protocol!=='https:'&&location.hostname!=='localhost'){
 msg('이 버전은 HTTPS로 배포한 주소에서만 사용할 수 있습니다. HTML 파일을 더블클릭해 실행하지 마세요.');
 byId('zc-cloud-connect').disabled=true;byId('zc-cloud-submit').disabled=true;
 byId('snote-registration-submit').disabled=true;byId('snote-staff-submit').disabled=true;
}
async function snote90RemoveCarMedia(carId){
 const base=snoteRecycleContext();if(!base||base.role!=='admin')throw snoteRecycleError('RECYCLE_FORBIDDEN','관리자만 차량의 전체 첨부파일을 휴지통으로 이동할 수 있습니다.');
 await serverMediaRefresh({afterPending:true});snoteRecycleCheck(base);
 const ids=(mediaByCar[String(carId)]||[]).map(row=>String(row.id));if(!ids.length)return;
 return snoteRecycleWriteMedia([],ids);
}
// Profile actions use one verified identity and a captured JWT throughout each request.
let snoteProfileSession=null,snoteProfileEpoch=0,snoteProfileAvatarMeta=null,snoteProfileAvatarImageCache=null;
const snoteProfileAvatarDownloads=new Map();
function snoteProfileResetAssets(options={}){
 window.SnotePaymentAccounts?.reset();
 if(!options.keepCompanyAssets){snote128ResetCompanyAssets();window.SnoteContractOffice?.reset();}
 if(snoteProfileAvatarImageCache?.url)URL.revokeObjectURL(snoteProfileAvatarImageCache.url);
 snoteProfileAvatarImageCache=null;snoteProfileAvatarMeta=null;snoteProfileSession=null;snoteProfileEpoch++;snoteProfileAvatarDownloads.clear();
 const host=byId('profile-avatar');if(host)host.textContent=(currentUser?.name||'S').slice(0,1);
}
window.snoteResetProfileAssets=snoteProfileResetAssets;
function snoteProfileContext(){
 const member=S.members.find(m=>m.user_id===S.user?.id&&m.active===true);
 if(!S.ready||!S.client||!S.company?.id||!S.user?.id||!member||member.company_id!==S.company.id||!['admin','dealer','accountant'].includes(member.role)){
  if(snoteProfileSession)snoteProfileResetAssets();return null;
 }
 if(!snoteProfileSession||snoteProfileSession.user!==S.user||snoteProfileSession.actor!==currentUser||snoteProfileSession.client!==S.client||snoteProfileSession.companyId!==S.company.id){
  snoteProfileResetAssets({keepCompanyAssets:true});snoteProfileSession={user:S.user,actor:currentUser,client:S.client,companyId:S.company.id};
 }
 return {key:S.company.id+':'+S.user.id+':'+snoteProfileEpoch,userId:S.user.id,companyId:S.company.id,client:S.client};
}
function snoteProfileCurrent(context){const now=snoteProfileContext();return !!context&&now?.key===context.key&&now.client===context.client;}
function snotePaymentAccountsContext(){
 const context=snoteProfileContext(),member=S.members.find(item=>item.user_id===S.user?.id&&item.company_id===S.company?.id&&item.active===true);
 return context&&['admin','dealer'].includes(member?.role)?{...context,role:member.role}:null;
}
function snotePaymentAccountsCurrent(context){const now=snotePaymentAccountsContext();return !!context&&now?.key===context.key&&now.client===context.client&&now.role===context.role;}
function snotePaymentAccountsAssert(context){if(!snotePaymentAccountsCurrent(context))throw snoteProfileError('SNOTE_PROFILE_CONTEXT','로그인 또는 상사가 변경되었습니다.');}
function snotePaymentAccountsCheck(context,data){
 snotePaymentAccountsAssert(context);
 if(data?.user_id!==context.userId||data?.company_id!==context.companyId||!Number.isSafeInteger(data?.revision)||data.revision<0||!data.accounts||typeof data.accounts!=='object'||Array.isArray(data.accounts))throw snoteProfileError('INVALID_RESPONSE','입금계좌 정보를 확인하지 못했습니다.');
 return data;
}
window.snotePaymentAccountsBridge=Object.freeze({
 context:snotePaymentAccountsContext,current:snotePaymentAccountsCurrent,
 async read(context){snotePaymentAccountsAssert(context);const bound=await snoteProfilePinned(context);snotePaymentAccountsAssert(context);return snotePaymentAccountsCheck(context,await snoteProfileRpc(context,bound,'snote_payment_accounts_read',{p_company:context.companyId}));},
 async save(context,revision,accounts){snotePaymentAccountsAssert(context);if(!Number.isSafeInteger(revision)||revision<0)throw snoteProfileError('INVALID_INPUT','저장할 계좌 정보를 다시 확인해 주세요.');const bound=await snoteProfilePinned(context);snotePaymentAccountsAssert(context);return snotePaymentAccountsCheck(context,await snoteProfileRpc(context,bound,'snote_payment_accounts_save',{p_company:context.companyId,p_expected_revision:revision,p_accounts:accounts}));}
});
function snoteProfileError(code,message){return Object.assign(Error(message),{code});}
function snoteProfileAssert(context){if(!snoteProfileCurrent(context))throw snoteProfileError('SNOTE_PROFILE_CONTEXT','로그인 정보가 변경되었습니다.');}
async function snoteProfilePinned(context){
 snoteProfileAssert(context);const result=await context.client.auth.getSession();snoteProfileAssert(context);
 if(result.error)throw result.error;const session=result.data?.session;
 if(session?.user?.id!==context.userId||typeof session.access_token!=='string'||!session.access_token||session.access_token.length>32768)throw snoteProfileError('42501','본인 계정 인증을 확인해 주세요.');
 const verified=await context.client.auth.getUser(session.access_token);snoteProfileAssert(context);
 if(verified.error)throw verified.error;if(verified.data?.user?.id!==context.userId)throw snoteProfileError('42501','본인 계정 인증을 확인해 주세요.');
 let config=S.rpcConfig?.client===context.client?S.rpcConfig:null;
 if(!config&&typeof context.client.supabaseUrl==='string'&&typeof context.client.supabaseKey==='string'){
  const url=new URL(context.client.supabaseUrl);if(url.protocol==='https:'&&url.hostname.endsWith('.supabase.co'))config={url:url.origin,key:context.client.supabaseKey};
 }
 config=config||publicDefault||validConfig(parsePayload(localStorage.getItem(keyConfig))||{});
 if(!config)throw snoteProfileError('SNOTE_PROFILE_INPUT','인증 연결을 확인해 주세요.');
 return {url:new URL(config.url).origin,key:config.key,token:session.access_token,session,user:verified.data.user};
}
async function snoteProfileResponse(response){
 let data;try{data=await response.json();}catch(_){data=null;}
 if(!response.ok||data?.ok===false){
  const code=data?.code==='PROFILE_CONFLICT'?'40001':typeof data?.code==='string'?data.code:[401,403].includes(response.status)?'42501':'NETWORK';
  const message=typeof data?.error==='string'?data.error:typeof data?.message==='string'?data.message:'서버 응답을 확인하지 못했습니다.';
  const error=snoteProfileError(code,message);error.status=response.status;if(Number.isFinite(data?.retryAfter))error.retryAfter=data.retryAfter;throw error;
 }
 return data;
}
async function snoteProfileRpc(context,bound,name,args={}){
 snoteProfileAssert(context);
 const response=await fetch(bound.url+'/rest/v1/rpc/'+encodeURIComponent(name),{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{apikey:bound.key,Authorization:'Bearer '+bound.token,'Content-Type':'application/json'},body:JSON.stringify(args)});
 const data=await snoteProfileResponse(response);snoteProfileAssert(context);return data;
}
async function snoteProfileBoundAuth(context){
 const bound=await snoteProfilePinned(context);if(!bound.session.refresh_token)throw snoteProfileError('42501','다시 로그인해 주세요.');
 const lib=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0/+esm');snoteProfileAssert(context);
 const client=lib.createClient(bound.url,bound.key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'snote-profile-action'}});
 const initialized=await client.auth.setSession({access_token:bound.token,refresh_token:bound.session.refresh_token});snoteProfileAssert(context);if(initialized.error)throw initialized.error;
 if(initialized.data?.user?.id!==context.userId)throw snoteProfileError('42501','본인 계정 인증을 확인해 주세요.');
 const authenticated=await client.auth.getUser();snoteProfileAssert(context);if(authenticated.error)throw authenticated.error;
 if(authenticated.data?.user?.id!==context.userId)throw snoteProfileError('42501','본인 계정 인증을 확인해 주세요.');
 return {client,user:authenticated.data.user,config:{url:bound.url,key:bound.key},createClient:lib.createClient};
}
function snoteProfileCheck(context,profile){
 if(profile?.user_id!==context.userId||profile?.company_id!==context.companyId||!['admin','dealer','accountant'].includes(profile?.role)||!Number.isSafeInteger(profile.revision)||profile.revision<0)throw Error('프로필 저장 결과를 확인하지 못했습니다.');
 return profile;
}
function snoteProfilePaintAvatar(context){
 snoteProfileAssert(context);const host=byId('profile-avatar');if(!host)return;
 if(snoteProfileAvatarImageCache?.key===context.key&&snoteProfileAvatarImageCache.url){
  if(host.querySelector('img')?.src===snoteProfileAvatarImageCache.url)return;
  const image=document.createElement('img');image.src=snoteProfileAvatarImageCache.url;image.alt='내 프로필 사진';image.style.cssText='display:block;width:100%;height:100%;object-fit:cover;border-radius:inherit';host.replaceChildren(image);
 }else host.textContent=(currentUser?.name||'S').slice(0,1);
}
function snoteProfileApply(context,profile){
 snoteProfileAssert(context);snoteProfileCheck(context,profile);
 const member=S.members.find(m=>m.user_id===context.userId);if(member){member.display_name=profile.display_name;if(typeof profile.phone==='string')member.phone=profile.phone;}
 S.company.name=profile.company_name;snote2184ProfileState=null;
 if(currentUser){currentUser.name=profile.display_name;currentUser.company=profile.company_name;if(typeof profile.phone==='string')currentUser.phone=profile.phone;}
 const companyAccounts=new Set(S.members.filter(member=>member.company_id===context.companyId).map(member=>ownerAlias(member.user_id)));
 for(const account of dealerAccounts){if(companyAccounts.has(account.username))account.company=profile.company_name;if(account.username===ownerAlias(context.userId)){account.name=profile.display_name;if(typeof profile.phone==='string')account.phone=profile.phone;}}
 snotePaintProfileIdentity(profile.display_name,profile.role);snoteProfilePaintAvatar(context);
 byId('zc86-company-name').textContent=profile.company_name;byId('zc86-account').textContent=profile.display_name;
 if(typeof snote95UpdateDocumentCompany==='function')snote95UpdateDocumentCompany();
}
function snoteProfileAvatarPath(context,path){
 if(typeof path!=='string')return false;const parts=path.split('/');
 return parts.length===3&&parts[0]===context.companyId&&parts[1]===context.userId&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/.test(parts[2]);
}
function snoteProfileAvatarCheck(context,metadata){
 if(metadata?.user_id!==context.userId||metadata?.company_id!==context.companyId||!Number.isSafeInteger(metadata.avatar_revision)||metadata.avatar_revision<0||(metadata.avatar_path!==null&&!snoteProfileAvatarPath(context,metadata.avatar_path)))throw Error('프로필 사진 정보를 확인하지 못했습니다.');
 if(snoteProfileAvatarMeta?.key===context.key){
  const previous=snoteProfileAvatarMeta.value;if(previous.avatar_revision>metadata.avatar_revision)return previous;
  if(previous.avatar_revision===metadata.avatar_revision&&previous.avatar_path!==metadata.avatar_path)throw Error('프로필 사진 정보가 변경되었습니다. 다시 불러와 주세요.');
 }
 snoteProfileAvatarMeta={key:context.key,value:metadata};return metadata;
}
function snoteProfileAvatarFallback(context,metadata,message){
 snoteProfileAssert(context);const avatar=snoteProfileAvatarCheck(context,metadata);
 const avatarURL=snoteProfileAvatarImageCache?.key===context.key&&snoteProfileAvatarImageCache.path===avatar.avatar_path?snoteProfileAvatarImageCache.url:null;
 return {avatar,avatarURL,avatarError:avatarURL?undefined:message};
}
function snoteProfileImageMime(bytes){
 if(bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
 if(bytes.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))return 'image/png';
 if(bytes.length>=12&&[82,73,70,70].every((v,i)=>bytes[i]===v)&&[87,69,66,80].every((v,i)=>bytes[i+8]===v))return 'image/webp';
 return null;
}
async function snoteProfileAvatarResult(context,bound,metadata){
 snoteProfileAssert(context);const avatar=snoteProfileAvatarCheck(context,metadata);
 if(!avatar.avatar_path){
  if(snoteProfileAvatarImageCache?.url)URL.revokeObjectURL(snoteProfileAvatarImageCache.url);snoteProfileAvatarImageCache=null;snoteProfilePaintAvatar(context);return {avatar,avatarURL:null};
 }
 if(snoteProfileAvatarImageCache?.key===context.key&&snoteProfileAvatarImageCache.path===avatar.avatar_path)return {avatar,avatarURL:snoteProfileAvatarImageCache.url};
 // Each caller already pinned its own verified identity. Share only the same
 // in-flight private image, never metadata reads or another session's bytes.
 const key=JSON.stringify([context.key,avatar.avatar_path,avatar.avatar_revision]);
 let pending=snoteProfileAvatarDownloads.get(key);
 if(!pending||pending.client!==context.client){
  pending={client:context.client,task:null};snoteProfileAvatarDownloads.set(key,pending);
  pending.task=(async()=>{
   const encoded=avatar.avatar_path.split('/').map(encodeURIComponent).join('/');
   const response=await fetch(bound.url+'/storage/v1/object/authenticated/snote-profile-photos/'+encoded,{credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{apikey:bound.key,Authorization:'Bearer '+bound.token}});
   if(!response.ok)throw snoteProfileError('SNOTE_PROFILE_IMAGE','사진을 불러오지 못했습니다. 다시 시도해 주세요.');
   const blob=await response.blob();snoteProfileAssert(context);
   const mime=snoteProfileImageMime(new Uint8Array(await blob.slice(0,16).arrayBuffer()));snoteProfileAssert(context);
   if(!blob.size||blob.size>5242880||!mime)throw snoteProfileError('SNOTE_PROFILE_IMAGE','사진 형식을 확인해 주세요.');
   const latest=snoteProfileAvatarMeta?.value;
   if(latest&&latest.avatar_revision>avatar.avatar_revision)return snoteProfileAvatarResult(context,bound,latest);
   if(snoteProfileAvatarImageCache?.key===context.key&&snoteProfileAvatarImageCache.path===avatar.avatar_path)return {avatar,avatarURL:snoteProfileAvatarImageCache.url};
   const url=URL.createObjectURL(blob),old=snoteProfileAvatarImageCache;
   snoteProfileAvatarImageCache={key:context.key,path:avatar.avatar_path,url};snoteProfilePaintAvatar(context);if(old?.url)URL.revokeObjectURL(old.url);
   return {avatar,avatarURL:url};
  })().finally(()=>{if(snoteProfileAvatarDownloads.get(key)===pending)snoteProfileAvatarDownloads.delete(key);});
 }
 const result=await pending.task;snoteProfileAssert(context);
 const latest=snoteProfileAvatarMeta?.value;
 if(latest&&latest.avatar_revision>result.avatar.avatar_revision)return snoteProfileAvatarResult(context,bound,latest);
 return result;
}
async function snoteProfileAvatarRead(context,bound){
 const metadata=snoteProfileAvatarCheck(context,await snoteProfileRpc(context,bound,'snote_profile_avatar_read',{p_company:context.companyId}));
 try{return await snoteProfileAvatarResult(context,bound,metadata);}
 catch(error){return snoteProfileAvatarFallback(context,metadata,'프로필 사진을 불러오지 못했습니다. 다른 사진을 등록하거나 다시 불러와 주세요.');}
}
async function snoteProfileRefreshAvatar(){
 const context=snoteProfileContext();if(!context)return;
 try{const bound=await snoteProfilePinned(context);await snoteProfileAvatarRead(context,bound);}catch(_){/* An image error never prevents workspace login. */}
}
async function snoteProfilePhoneRequest(context,body){
 const bound=await snoteProfilePinned(context);snoteProfileAssert(context);
 const response=await fetch('/api/profile-phone',{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{Authorization:'Bearer '+bound.token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({...body,companyId:context.companyId})});
 const data=await snoteProfileResponse(response);snoteProfileAssert(context);return {data,user:bound.user};
}
async function snoteProfileAvatarDelete(context,bound,path){
 if(!snoteProfileCurrent(context)||!snoteProfileAvatarPath(context,path))return;
 try{await fetch(bound.url+'/storage/v1/object/snote-profile-photos',{method:'DELETE',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{apikey:bound.key,Authorization:'Bearer '+bound.token,'Content-Type':'application/json'},body:JSON.stringify({prefixes:[path]})});}catch(_){/* Referenced objects are protected by Storage policy. */}
}
window.snoteProfileBridge=Object.freeze({
 context:snoteProfileContext,current:snoteProfileCurrent,
 async read(context){
  const bound=await snoteProfilePinned(context);
  const profile=snoteProfileCheck(context,await snoteProfileRpc(context,bound,'snote_profile_read'));
  const [picture,logo]=await Promise.allSettled([snoteProfileAvatarRead(context,bound),window.snoteLoadDocumentLogo?.()]);
  snoteProfileAssert(context);snoteProfileApply(context,profile);
  const avatar=picture.status==='fulfilled'?picture.value.avatar:null,avatarURL=picture.status==='fulfilled'?picture.value.avatarURL:null;
  return {profile,user:bound.user,avatar,avatarURL,avatarError:picture.status==='fulfilled'?picture.value.avatarError:'사진 정보를 불러오지 못했습니다. 다시 불러와 주세요.',companyLogoURL:logo.status==='fulfilled'?logo.value:null};
 },
 async save(context,expected,profile){
  const bound=await snoteProfilePinned(context),data=await snoteProfileRpc(context,bound,'snote_profile_save',{p_expected:expected,p_profile:profile});
  snoteProfileApply(context,data);return {profile:data,user:bound.user};
 },
 async phoneSend(context,{phone,expected,requestId}){
  const result=await snoteProfilePhoneRequest(context,{action:'send-code',phone,expected,requestId:requestId||crypto.randomUUID()});
  return {...result.data,retryAfterSeconds:result.data.retryAfter};
 },
 async phoneConfirm(context,{phone,challengeId,code}){
  const result=await snoteProfilePhoneRequest(context,{action:'verify',phone,challengeId,code});snoteProfileCheck(context,result.data.profile);
  if(result.data.profile.phone!==phone)throw Error('연락처 변경 결과를 확인하지 못했습니다.');
  snoteProfileApply(context,result.data.profile);return {profile:result.data.profile,user:result.user};
 },
 async avatarSave(context,file,expectedAvatar){
  snoteProfileAssert(context);snoteProfileAvatarCheck(context,expectedAvatar);
  if(!(file instanceof Blob)||!file.size||file.size>5242880)throw snoteProfileError('SNOTE_PROFILE_INPUT','사진은 최대 5MB까지 등록할 수 있습니다.');
  const mime=snoteProfileImageMime(new Uint8Array(await file.slice(0,16).arrayBuffer()));snoteProfileAssert(context);
  if(!mime||(file.type&&file.type!==mime))throw snoteProfileError('SNOTE_PROFILE_INPUT','JPG·PNG·WebP 사진을 선택해 주세요.');
  let image;try{image=await createImageBitmap(file);snoteProfileAssert(context);if(!image.width||!image.height||image.width*image.height>40000000)throw Error();}
  catch(error){if(error?.code==='SNOTE_PROFILE_CONTEXT')throw error;throw snoteProfileError('SNOTE_PROFILE_INPUT','사진 파일을 읽지 못했습니다. 다른 사진을 선택해 주세요.');}finally{image?.close();}
  const bound=await snoteProfilePinned(context),extension=mime==='image/jpeg'?'jpg':mime==='image/png'?'png':'webp';
  const path=context.companyId+'/'+context.userId+'/'+crypto.randomUUID()+'.'+extension,encoded=path.split('/').map(encodeURIComponent).join('/');
  snoteProfileAssert(context);
  let uploaded;
  try{uploaded=await fetch(bound.url+'/storage/v1/object/snote-profile-photos/'+encoded,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{apikey:bound.key,Authorization:'Bearer '+bound.token,'Content-Type':mime,'x-upsert':'false'},body:file});}
  catch(error){await snoteProfileAvatarDelete(context,bound,path);throw error;}
  if(!uploaded.ok){await snoteProfileAvatarDelete(context,bound,path);throw snoteProfileError('SNOTE_PROFILE_IMAGE','사진을 업로드하지 못했습니다. 다시 시도해 주세요.');}
  snoteProfileAssert(context);
  const args={p_company:context.companyId,p_expected_revision:expectedAvatar.avatar_revision,p_file_path:path};let metadata,lastError;
  for(let attempt=0;attempt<2;attempt++){
   try{metadata=await snoteProfileRpc(context,bound,'snote_profile_avatar_save',args);break;}
   catch(error){lastError=error;if(!snoteProfileCurrent(context))throw error;if(error?.code&&error.code!=='NETWORK'&&!String(error.code).startsWith('08')&&!(error.status>=500)){await snoteProfileAvatarDelete(context,bound,path);throw error;}}
  }
  if(!metadata)throw snoteProfileError('SNOTE_PROFILE_RELOAD','사진 저장 결과를 확인하지 못했습니다. 다시 불러와 확인해 주세요.');
  if(metadata.avatar_path!==path||metadata.avatar_revision!==expectedAvatar.avatar_revision+1)throw Error('사진 저장 결과를 확인하지 못했습니다.');
  let result;
  try{result=await snoteProfileAvatarResult(context,bound,metadata);}
  catch(error){return snoteProfileAvatarFallback(context,metadata,'사진은 저장했지만 미리보기를 불러오지 못했습니다. 다시 불러와 주세요.');}
  if(metadata.previous_path&&metadata.previous_path!==path)await snoteProfileAvatarDelete(context,bound,metadata.previous_path);
  return result;
 },
 async changePassword(context,currentPassword,newPassword){
  const bound=await snoteProfileBoundAuth(context),user=bound.user;snoteProfileAssert(context);
  const transient=bound.createClient(bound.config.url,bound.config.key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'snote-profile-reauth'}});
  try{
   const verified=await transient.auth.signInWithPassword({email:user.email,password:currentPassword});snoteProfileAssert(context);if(verified.error)throw verified.error;
   if(verified.data?.user?.id!==context.userId)throw snoteProfileError('42501','본인 계정 인증을 확인해 주세요.');
   const {data,error}=await bound.client.auth.updateUser({password:newPassword,current_password:currentPassword});snoteProfileAssert(context);if(error)throw error;
   if(data?.user?.id!==context.userId)throw Error('비밀번호 변경 결과를 확인하지 못했습니다.');
   Object.assign(S.user,data.user);
   await snote312LoginAutofill?.passwordChanged(user.email,newPassword);
  }finally{try{await transient.auth.signOut({scope:'local'});}catch(_){}currentPassword=null;newPassword=null;}
 }
});

window.snoteRenderAdminSettings=snoteRenderAdminSettings;
// Recycle-bin operations use server acknowledgements and never enqueue an old snapshot.
const snoteRecycleRequests=new Map();
let snoteRecycleSession=null,snoteRecycleSessionEpoch=0;
function snoteRecycleError(code,message){const error=new Error(message);error.code=code;error.userMessage=message;return error;}
function snoteRecycleContext(allowAccountant=false){
 const catalog=snote220CatalogContext();if(!catalog||!S.user||!S.company||!currentUser)return null;
 const member=S.members.find(row=>row.user_id===S.user.id&&row.company_id===S.company.id&&row.active===true);
 if(!member||member.role!==currentUser.role||!['admin','dealer',...(allowAccountant?['accountant']:[])].includes(member.role))return null;
 if(!snoteRecycleSession||snoteRecycleSession.user!==S.user||snoteRecycleSession.actor!==currentUser||snoteRecycleSession.client!==S.client||snoteRecycleSession.companyId!==S.company.id){snoteRecycleSession={user:S.user,actor:currentUser,client:S.client,companyId:S.company.id};snoteRecycleSessionEpoch++;snoteRecycleRequests.clear();}
 return {key:catalog.key+':'+member.role+':'+snoteRecycleSessionEpoch,companyId:S.company.id,userId:S.user.id,role:member.role,kinds:['vehicle','customer','media']};
}
function snoteRecycleCurrent(base,allowAccountant=false){const now=snoteRecycleContext(allowAccountant);return !!base&&!!now&&now.key===base.key&&now.companyId===base.companyId&&now.userId===base.userId&&now.role===base.role;}
function snoteRecycleCheck(base,allowAccountant=false){if(!snoteRecycleCurrent(base,allowAccountant))throw snoteRecycleError('RECYCLE_CONTEXT_CHANGED','로그인 또는 상사가 변경되었습니다. 현재 화면을 다시 열어 주세요.');}
function snoteRecycleMapError(error){
 if(error?.code?.startsWith('RECYCLE_')&&typeof error.userMessage==='string')return error;
 const code=String(error?.code||''),message=String(error?.message||'');
 if(code==='42501'||/FORBIDDEN|UNAUTHORIZED/.test(message))return snoteRecycleError('RECYCLE_FORBIDDEN','이 항목을 휴지통에서 관리할 권한이 없습니다.');
 if(/CUSTOMER_IN_TRASH/.test(message))return snoteRecycleError('RECYCLE_CUSTOMER_IN_TRASH','휴지통에 보관된 고객정보를 먼저 복원한 뒤 다시 저장해 주세요.');
 if(/MEDIA_FILE_MISSING/.test(message))return snoteRecycleError('RECYCLE_FILE_MISSING','원본 사진·서류 파일이 없어 복원할 수 없습니다.');
 if(/RESTORE_PARENT_FIRST|CAR_TRASHED|CAR_IN_TRASH|CAR_NOT_FOUND|PARENT_NOT_FOUND/.test(message))return snoteRecycleError('RECYCLE_PARENT_FIRST','연결된 차량을 먼저 복원한 뒤 다시 시도해 주세요.');
 if(/RESTORE_CONFLICT|RESTORE_SLOT_CONFLICT|SLOT_OCCUPIED|PHOTO_LIMIT|MAX_PHOTOS|ALREADY_EXISTS|DOCUMENT_EXISTS/.test(message)||code==='23505')return snoteRecycleError('RECYCLE_RESTORE_CONFLICT','복원할 위치에 이미 정보가 있거나 사진 수가 한도에 도달했습니다. 현재 자료를 확인해 주세요.');
 if(code==='40001'||/CONFLICT|STALE_REQUEST|AMBIGUOUS_CAR/.test(message))return snoteRecycleError('RECYCLE_CONFLICT','다른 화면에서 정보가 변경되었습니다. 최신 자료를 불러온 뒤 다시 시도해 주세요.');
 if(/NOT_FOUND/.test(message))return snoteRecycleError('RECYCLE_NOT_FOUND','항목이 이미 변경되었거나 휴지통에서 복원되었습니다. 목록을 다시 확인해 주세요.');
 if(['PGRST202','PGRST205','42P01','42883'].includes(code))return snoteRecycleError('RECYCLE_SETUP_REQUIRED','휴지통 데이터베이스 연결을 확인한 뒤 다시 시도해 주세요.');
 if(code==='22023'||/INVALID_/.test(message))return snoteRecycleError('RECYCLE_INVALID','항목의 저장 정보를 확인한 뒤 다시 시도해 주세요.');
 return snoteRecycleError('RECYCLE_NETWORK','서버 응답을 확인하지 못했습니다. 연결 상태를 확인한 뒤 다시 시도해 주세요.');
}
function snoteRecycleUncertain(error){const code=String(error?.code||'');return !code||code.startsWith('08')||!(/^[A-Z0-9]{5}$/.test(code)||/^PGRST\d+$/.test(code));}
async function snoteRecyclePinnedSession(base,allowAccountant=false){
 snoteRecycleCheck(base,allowAccountant);const client=S.client;let result;
 try{result=await client.auth.getSession();}catch(error){snoteRecycleCheck(base,allowAccountant);throw snoteRecycleMapError(error);}
 snoteRecycleCheck(base,allowAccountant);
 const session=result?.data?.session;if(result?.error||typeof session?.access_token!=='string'||!session.access_token||session.access_token.length>32768||session.user?.id!==base.userId)throw snoteRecycleError('RECYCLE_FORBIDDEN','온라인 로그인 정보를 다시 확인해 주세요.');
 const parts=session.access_token.split('.');if(parts.length===3){try{const value=parts[1].replace(/-/g,'+').replace(/_/g,'/'),claims=JSON.parse(atob(value.padEnd(Math.ceil(value.length/4)*4,'=')));if(claims.sub!==base.userId)throw Error('ACTOR_MISMATCH');}catch(_){throw snoteRecycleError('RECYCLE_FORBIDDEN','온라인 로그인 정보를 다시 확인해 주세요.');}}
 let config=S.rpcConfig?.client===client?S.rpcConfig:null;
 if(!config&&typeof client.supabaseUrl==='string'&&typeof client.supabaseKey==='string'){
  try{const url=new URL(client.supabaseUrl);if(url.protocol==='https:'&&url.hostname.endsWith('.supabase.co')&&client.supabaseKey)config={url:url.origin,key:client.supabaseKey};}catch(_){}
 }
 config=config||publicDefault;if(!config)throw snoteRecycleError('RECYCLE_SETUP_REQUIRED','휴지통 서버 연결 설정을 확인해 주세요.');
 return {url:new URL(config.url).origin,key:config.key,token:session.access_token};
}
async function snoteRecyclePinnedPost(bound,name,args){
 try{
  const response=await fetch(bound.url+'/rest/v1/rpc/'+encodeURIComponent(name),{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{apikey:bound.key,Authorization:'Bearer '+bound.token,'Content-Type':'application/json'},body:JSON.stringify(args)});
  let body;try{body=await response.json();}catch(_){body=null;}
  if(!response.ok)return {data:null,error:{code:[401,403].includes(response.status)?'42501':typeof body?.code==='string'?body.code:'',message:typeof body?.message==='string'?body.message:'서버 응답을 확인하지 못했습니다.'}};
  return {data:body,error:null};
 }catch(error){return {data:null,error};}
}
async function snoteRecycleRpc(base,name,args,allowAccountant=false,mutating=false,assertCurrent=()=>{}){
 const beforeRequest=()=>{try{assertCurrent();}catch(error){error.requestNotSent=true;throw error;}};
 snoteRecycleCheck(base,allowAccountant);beforeRequest();
 const bound=await snoteRecyclePinnedSession(base,allowAccountant);beforeRequest();
 const requestKey=base.key+':'+name+':'+JSON.stringify(args);
 const params={...args};if(mutating===true){if(!snoteRecycleRequests.has(requestKey))snoteRecycleRequests.set(requestKey,crypto.randomUUID());params.p_request_id=snoteRecycleRequests.get(requestKey);}
 let error;
 for(let attempt=0;attempt<(mutating?2:1);attempt++){
  snoteRecycleCheck(base,allowAccountant);const result=await snoteRecyclePinnedPost(bound,name,params);
  snoteRecycleCheck(base,allowAccountant);
  if(!result.error){snoteRecycleRequests.delete(requestKey);return result.data;}
  error=result.error;if(!mutating||!snoteRecycleUncertain(error)||navigator.onLine===false)break;
 }
 if(mutating&&snoteRecycleUncertain(error)){
  S.conflict=true;showStatus('● 휴지통 처리 결과 확인 필요 · 서버 자료를 다시 불러와 주세요','bad');
  const failure=snoteRecycleError('RECYCLE_UNCERTAIN_REQUEST','서버 처리 결과를 확인하지 못했습니다. 최신 정보를 불러온 뒤 다시 확인해 주세요.');failure.uncertain=true;throw failure;
 }
 snoteRecycleRequests.delete(requestKey);throw snoteRecycleMapError(error);
}
function snoteRecycleOwnerRows(){return typeof snoteCompanyOwnerRows==='function'?snoteCompanyOwnerRows():S.members;}
async function snoteRecyclePrepare(base,allowAccountant=false){
 snoteRecycleCheck(base,allowAccountant);
 if(navigator.onLine===false)throw snoteRecycleError('RECYCLE_ONLINE_REQUIRED','휴지통은 인터넷에 연결된 온라인 계정에서 이용해 주세요.');
 await zc75WriteQueue.catch(()=>{});snoteRecycleCheck(base,allowAccountant);
 await Promise.all([...snote214CustomerQueues.values()]);snoteRecycleCheck(base,allowAccountant);
 const saved=await flush();snoteRecycleCheck(base,allowAccountant);
 if(saved?.ok!==true||S.conflict||S.saving||S.queue.size)throw snoteRecycleError('RECYCLE_CONFLICT','기존 변경사항의 서버 저장을 먼저 확인해 주세요.');
 const snapshots=new Map();for(const owner of new Set([base.userId,...snoteRecycleOwnerRows().filter(row=>row.company_id===base.companyId).map(row=>row.user_id)])){
  const alias=ownerAlias(owner);snapshots.set(owner,{carsRaw:localStorage.getItem(storageKey('cars',alias)),coversRaw:localStorage.getItem(storageKey('covers',alias)),carsRevision:Number(S.revisions.get(cloudKey('cars',owner))||0),coversRevision:Number(S.revisions.get(cloudKey('covers',owner))||0)});
 }
 return snapshots;
}
function snoteRecycleCanonicalConflict(){S.conflict=true;showStatus('● 서버 휴지통 처리 완료 · 최신 자료 다시 불러오기 필요','bad');return snoteRecycleError('RECYCLE_RELOAD_REQUIRED','서버에서 처리했습니다. 최신 정보를 불러온 뒤 다시 확인해 주세요.');}
async function snoteRecycleApply(base,data,snapshots,allowAccountant=false,customerAction=null){
 snoteRecycleCheck(base,allowAccountant);
 const owner=data?.ownerId,carId=data?.carId,carsState=data?.cars,coversState=data?.covers;
 if(data?.companyId!=null&&data.companyId!==base.companyId)throw snoteRecycleCanonicalConflict();
 if(data?.ok===true&&data.kind==='customer'){
  if((owner!==base.userId&&base.role!=='admin')||typeof owner!=='string'||!/^[a-f0-9-]{36}$/i.test(owner)||typeof carId!=='string'||carsState!==null||coversState!==null)throw snoteRecycleCanonicalConflict();
  if(customerAction?.type==='trash'){
   // A late deletion response must not remove a restored record from a newer list.
   if(customerAction.view===snote214CustomerView){if(window.SnoteCustomerList?.current(customerAction.selection))window.SnoteCustomerList.remove(ownerAlias(owner),carId,customerAction.selection);else ++snote214CustomerView;}
  }else ++snote214CustomerView;
  window.snote222ContractSignature?.invalidate?.();return data;
 }
 if(data?.ok!==true||typeof owner!=='string'||!/^[a-f0-9-]{36}$/i.test(owner)||typeof carId!=='string'||!Array.isArray(carsState?.payload)||!Number.isSafeInteger(carsState?.revision)||!coversState?.payload||Array.isArray(coversState.payload)||typeof coversState.payload!=='object'||!Number.isSafeInteger(coversState?.revision))throw snoteRecycleCanonicalConflict();
 const alias=ownerAlias(owner),carsKey=cloudKey('cars',owner),coversKey=cloudKey('covers',owner),carsStorage=storageKey('cars',alias),coversStorage=storageKey('covers',alias);
 let previous=snapshots.get(owner);
 if(!previous&&base.role==='admin'&&localStorage.getItem(carsStorage)===null&&localStorage.getItem(coversStorage)===null&&!S.revisions.has(carsKey)&&!S.revisions.has(coversKey))previous={carsRaw:null,coversRaw:null,carsRevision:0,coversRevision:0};
 if(!previous||S.queue.has(carsKey)||S.queue.has(coversKey)||Number(S.revisions.get(carsKey)||0)!==previous.carsRevision||Number(S.revisions.get(coversKey)||0)!==previous.coversRevision||localStorage.getItem(carsStorage)!==previous.carsRaw||localStorage.getItem(coversStorage)!==previous.coversRaw||carsState.revision<previous.carsRevision||coversState.revision<previous.coversRevision)throw snoteRecycleCanonicalConflict();
 if(base.role!=='admin'&&owner!==base.userId&&!(allowAccountant&&base.role==='accountant'))throw snoteRecycleCanonicalConflict();
 try{
  originalSet.call(localStorage,carsStorage,JSON.stringify(carsState.payload));originalSet.call(localStorage,coversStorage,JSON.stringify(coversState.payload));cloudTabWrites.delete(carsKey);cloudTabWrites.delete(coversKey);
  S.revisions.set(carsKey,carsState.revision);S.revisions.set(coversKey,coversState.revision);
  if(base.role==='admin'&&S.companyOwners instanceof Map&&!S.companyOwners.has(owner)&&!S.members.some(row=>row.user_id===owner&&row.company_id===base.companyId))S.companyOwners.set(owner,{user_id:owner,company_id:base.companyId,display_name:'',active:false,former:true});
 }catch(_){throw snoteRecycleCanonicalConflict();}
 // A media receipt usually leaves every vehicle value unchanged. Retain those
 // exact objects (and their existing draft baseline), as live refresh does.
 const mediaView=data.kind==='media'?snoteVehicleViewContext():null,mediaDirty=!!mediaView&&snoteVehicleHasChanges(),mediaCars=data.kind==='media'?new Map(cars.map(car=>[String(car.ownerId)+'\u0000'+String(car.id),car])):null;
 loadCarsForUser();loadCovers();if(mediaCars)cars=cars.map(car=>{const prior=mediaCars.get(String(car.ownerId)+'\u0000'+String(car.id));if(prior&&cloudSamePayload(prior,car)){const scope=S.carScopes.get(car);if(scope)S.carScopes.set(prior,scope);return prior;}return car;});if(isSnoteAdmin())for(const row of cars){const value=parsePayload(localStorage.getItem(storageKey('covers',row.ownerId)));if(value&&typeof value==='object'&&!Array.isArray(value)&&Object.hasOwn(value,row.id))covers[row.id]=value[row.id];}
 const mediaNow=mediaView?snoteVehicleViewContext():null,mediaDraftConflict=mediaDirty&&mediaNow&&mediaNow.actor===mediaView.actor&&mediaNow.id===mediaView.id&&mediaNow.opening===mediaView.opening&&mediaNow.car.ownerId===mediaView.car.ownerId&&mediaNow.car!==mediaView.car;
 if(mediaDraftConflict){snote334MediaDraftConflict={...mediaNow,companyId:base.companyId};S.conflict=true;showStatus('● 서류는 저장됨 · 차량 정보가 변경되어 입력 초안을 유지했습니다. 서버 자료를 다시 확인해 주세요.','bad');}
 buildStats();renderCars();if(activeCarId&&cars.some(car=>car.id===activeCarId)&&!mediaDraftConflict)renderVehicle();
 if(data.customerChanged){++snote214CustomerView;window.snote222ContractSignature?.invalidate?.();}
 if(data.mediaChanged)try{await serverMediaRefresh({afterPending:true});}catch(_){if(snoteRecycleCurrent(base,allowAccountant))showStatus('● 휴지통 처리 완료 · 첨부파일 새로고침 필요','bad');}
 snoteRecycleCheck(base,allowAccountant);return data;
}
function snoteRecycleCar(base,id){
 const selected=cars.filter(car=>String(car.id)===String(id));if(selected.length!==1)throw snoteRecycleError('RECYCLE_CONFLICT','차량 정보를 다시 확인한 뒤 시도해 주세요.');
 const car=selected[0],owner=getOwnUuid(car.ownerId);if(!owner||(base.role==='dealer'&&owner!==base.userId))throw snoteRecycleError('RECYCLE_FORBIDDEN','본인 차량만 휴지통으로 이동할 수 있습니다.');return {car,owner};
}
async function snoteRecycleTrashVehicle(car){
 const base=snoteRecycleContext();if(!base)throw snoteRecycleError('RECYCLE_ONLINE_REQUIRED','차량 삭제는 온라인 로그인 후 휴지통에서 복원할 수 있도록 처리합니다.');
 const target=snoteRecycleCar(base,car.id),snapshots=await snoteRecyclePrepare(base),before=snapshots.get(target.owner);if(!before)throw snoteRecycleError('RECYCLE_CONFLICT','차량 담당자의 서버 자료를 다시 불러와 주세요.');
 const data=await snoteRecycleRpc(base,'snote_recycle_trash_vehicle',{p_company:base.companyId,p_owner:target.owner,p_car_id:String(car.id),p_expected:before.carsRevision,p_expected_covers:before.coversRevision},false,true);
 return snoteRecycleApply(base,data,snapshots);
}
async function snoteRecycleTrashCustomer(owner,car,options={}){
 const base=snoteRecycleContext();if(!base)throw snoteRecycleError('RECYCLE_ONLINE_REQUIRED','고객 삭제는 온라인 로그인 후 이용해 주세요.');
 const customerAction={type:'trash',view:snote214CustomerView,selection:options.customerListSelection||window.SnoteCustomerList?.capture(owner,car)},ctx=snote214CustomerContext(owner);
 // Customer trash changes no vehicle/finance datasets. Keep its own save
 // barrier and exact-row CAS without flushing or waiting on unrelated work.
 snoteRecycleCheck(base);if(navigator.onLine===false)throw snoteRecycleError('RECYCLE_ONLINE_REQUIRED','휴지통은 인터넷에 연결된 온라인 계정에서 이용해 주세요.');
 await zc75WriteQueue.catch(()=>{});snoteRecycleCheck(base);
 return snote214QueueCustomer(ctx,car,async()=>{
  const latest=await snote214ReadCustomerRow(ctx,car);snoteRecycleCheck(base);if(!latest)throw snoteRecycleError('RECYCLE_NOT_FOUND','고객정보가 이미 변경되었거나 휴지통으로 이동했습니다.');
  const generation=Object.hasOwn(options,'expectedRestoreGeneration')?options.expectedRestoreGeneration:latest.restore_generation||SNOTE_RECYCLE_ZERO;
  const expectedAt=Object.hasOwn(options,'expectedUpdatedAt')?options.expectedUpdatedAt:latest.updated_at;
  const data=await snoteRecycleRpc(base,'snote_recycle_trash_customer',{p_company:base.companyId,p_owner:ctx.uid,p_car_id:String(car),p_expected_updated_at:expectedAt,p_expected_generation:generation},false,true);
  if(data?.kind!=='customer'||data.ownerId!==ctx.uid||data.carId!==String(car))throw snoteRecycleCanonicalConflict();
  await snoteRecycleApply(base,data,null,false,customerAction);window.dispatchEvent(new Event('snote-recycle-updated'));return {ok:true};
 });
}
async function snoteRecycleWriteMedia(records,removeIds,assertCurrent=()=>{}){
 assertCurrent();
 const base=snoteRecycleContext(true);if(!base)throw snoteRecycleError('RECYCLE_ONLINE_REQUIRED','차량 사진·서류는 온라인 로그인 후 이용해 주세요.');
 const ids=[...new Set(removeIds.map(String))],oldRows=[];
 for(const id of ids){const matches=Object.values(mediaByCar).flat().filter(row=>String(row.id)===id);if(matches.length!==1)throw snoteRecycleError('RECYCLE_CONFLICT','첨부파일 정보가 변경되었습니다. 새로고침한 뒤 다시 시도해 주세요.');oldRows.push(matches[0]);}
 const carIds=[...new Set([...records.map(row=>String(row.carId)),...oldRows.map(row=>String(row.carId))])];
 if(carIds.length!==1)throw snoteRecycleError('RECYCLE_INVALID','한 차량의 첨부파일만 함께 변경할 수 있습니다.');
 const target=snoteRecycleCar(base,carIds[0]);
 if(base.role==='accountant'&&(!records.length||records.some(row=>row.group!=='registration')||oldRows.some(row=>row.group!=='registration')))throw snoteRecycleError('RECYCLE_FORBIDDEN','경리 계정은 자동차등록증 교체만 할 수 있습니다.');
 const remove=oldRows.map(row=>{if(typeof row.filePath!=='string'||typeof row.cloudOwnerId!=='string')throw snoteRecycleError('RECYCLE_CONFLICT','첨부파일의 서버 정보를 다시 불러온 뒤 시도해 주세요.');return {id:String(row.id),ownerId:row.cloudOwnerId,filePath:row.filePath};});
 for(const row of records)if(!row.blob||!['image/jpeg','image/png','image/webp'].includes(row.blob.type)||row.blob.size>10485760||!['photos','registration','inspection1','inspection2'].includes(row.group))throw snoteRecycleError('RECYCLE_INVALID','사진은 JPG·PNG·WEBP 파일로 한 장 최대 10MB까지 등록할 수 있습니다.');
 const snapshots=await snoteRecyclePrepare(base,true),before=snapshots.get(target.owner);if(!before)throw snoteRecycleError('RECYCLE_CONFLICT','차량 담당자의 서버 자료를 다시 불러와 주세요.');
 assertCurrent(before);
 const uploaded=[],metadata=[];let committed=false,uncertain=false;
 try{
  for(const row of records){
   snoteRecycleCheck(base,true);assertCurrent();
   const id=String(row.id),ext=row.blob.type==='image/png'?'png':row.blob.type==='image/webp'?'webp':'jpg',path=[base.companyId,base.userId,encodeURIComponent(carIds[0]),encodeURIComponent(id)+'.'+ext].join('/');
   const result=await S.client.storage.from(BUCKET).upload(path,row.blob,{contentType:row.blob.type,upsert:false});snoteRecycleCheck(base,true);if(result.error)throw snoteRecycleMapError(result.error);
   uploaded.push(path);metadata.push({company_id:base.companyId,owner_id:base.userId,id,car_id:carIds[0],file_path:path,original_name:String(row.filename||'이미지').slice(0,180),mime_type:row.blob.type,file_size:row.blob.size,group_name:row.group,meta:{}});
   assertCurrent();
  }
  assertCurrent();
  let data;try{data=await snoteRecycleRpc(base,'snote_recycle_media',{p_company:base.companyId,p_owner:target.owner,p_car_id:carIds[0],p_remove:remove,p_records:metadata,p_expected:before.carsRevision,p_expected_covers:before.coversRevision},true,true,assertCurrent);}catch(error){uncertain=error?.uncertain===true||error?.code==='RECYCLE_CONTEXT_CHANGED'&&error?.requestNotSent!==true;throw error;}
  committed=true;
  // Only confirmed rows may acquire a thumbnail. A failed derivative does
  // not roll back (or delete) the user's original photo.
  for(const path of uploaded)snoteNewPhotoPaths.add(path);
  try{
   await Promise.all([snoteRecycleApply(base,data,snapshots,true),snoteSaveVehicleThumbnails(base,records,metadata)]);
  }finally{for(const path of uploaded)snoteNewPhotoPaths.delete(path);}
 }catch(error){
  // Never remove an upload after an acknowledged/uncertain transaction: it may be active.
  if(uploaded.length&&!committed&&!uncertain&&snoteRecycleCurrent(base,true))try{const cleanup=await S.client.storage.from(BUCKET).remove(uploaded);if(cleanup.error)showStatus('● 첨부파일 저장 실패 · 연결 복구 후 다시 확인해 주세요','bad');}catch(_){showStatus('● 첨부파일 저장 실패 · 연결 복구 후 다시 확인해 주세요','bad');}
  throw snoteRecycleMapError(error);
 }
}
// OCR duplicate registration uses the same private media transaction and CAS receipts.
function snoteRegistrationDuplicatePlate(value){
 const plate=String(value||'').normalize('NFKC').replace(/[\s.\-·\u200b-\u200d\ufeff]/g,'');
 return zc77Valid('plate',plate)?plate:'';
}
function snoteRegistrationDuplicateSnapshot(){
 if(!currentUser||isAccountant()||zc77Busy||!zcAutoRegFile||$('zc-auto-reg-overlay')?.hidden!==false||window.snoteDrawerMotion?.pending($('zc-auto-reg-overlay')))return null;
 const plate=snoteRegistrationDuplicatePlate($('zc-auto-reg-plate')?.value);if(!plate)return null;
 const matches=cars.filter(car=>car.ownerId===currentUser.username&&car.status!=='판매완료'&&snoteRegistrationDuplicatePlate(car.plate)===plate);
 const scope=snoteRecycleContext();
 const fields=Object.fromEntries(zc77Fields.map(key=>[key,String($('zc-auto-reg-'+key)?.value||'').trim()]));
 return {actor:currentUser,file:zcAutoRegFile,serial:zc77OcrSerial,plate,fields,fieldsKey:JSON.stringify(fields),scopeKey:scope?.key||null,scope,
  carId:matches.length===1?String(matches[0].id):null,count:matches.length,
  signature:JSON.stringify(matches.map(car=>[String(car.id),car.ownerId,snoteRegistrationDuplicatePlate(car.plate),car.status]).sort((a,b)=>a[0].localeCompare(b[0])))};
}
function snoteRegistrationDuplicateCurrent(snapshot){
 const now=snoteRegistrationDuplicateSnapshot();return !!snapshot&&snapshot.invalidated!==true&&!!now&&now.actor===snapshot.actor&&now.file===snapshot.file&&now.serial===snapshot.serial&&now.plate===snapshot.plate&&now.fieldsKey===snapshot.fieldsKey&&now.scopeKey===snapshot.scopeKey&&now.signature===snapshot.signature;
}
window.snoteRegistrationDuplicateBridge={snapshot:snoteRegistrationDuplicateSnapshot,current:snoteRegistrationDuplicateCurrent,
 async attach(snapshot){
  const conflict=()=>snoteRecycleError('RECYCLE_CONFLICT','차량의 서버 정보가 변경되었습니다. 최신 매입재고를 확인한 뒤 등록증을 다시 첨부해 주세요.');
  const matches=rows=>{if(!Array.isArray(rows))return false;const found=rows.filter(row=>String(row?.id)===snapshot.carId);return found.length===1&&found[0].status!=='판매완료'&&snoteRegistrationDuplicatePlate(found[0].plate)===snapshot.plate&&(!found[0].ownerId||found[0].ownerId===snapshot.actor.username||found[0].ownerId===snapshot.scope?.userId);};
  const check=before=>{
   if(!snoteRegistrationDuplicateCurrent(snapshot)||snapshot.count!==1)throw snoteRecycleError('RECYCLE_CONTEXT_CHANGED','등록증 또는 차량 정보가 변경되었습니다. 현재 이미지와 차량번호를 다시 확인해 주세요.');
   if(before){let rows;try{rows=JSON.parse(before.carsRaw);}catch{}if(!matches(rows))throw conflict();}
  };
  check();if(!snapshot.scope||!snoteRecycleCurrent(snapshot.scope))throw snoteRecycleError('RECYCLE_ONLINE_REQUIRED','등록증 저장은 온라인 로그인 후 이용해 주세요.');
  const settled=await flush();check();if(settled?.ok!==true||S.conflict||S.saving||S.queue.size)throw conflict();
  let image=snapshot.file;
  if(image.size>10485760){image=await snote201OcrImage(image,()=>snoteRegistrationDuplicateCurrent(snapshot));check();if(!image)throw snoteRecycleError('RECYCLE_INVALID','등록증 이미지를 저장 가능한 크기로 준비하지 못했습니다.');}
  await serverMediaRefresh({afterPending:true});check();
  const remote=await S.client.from('zc_datasets').select('payload,revision').eq('company_id',snapshot.scope.companyId).eq('owner_id',snapshot.scope.userId).eq('dataset','cars').maybeSingle();check();
  if(remote.error||!matches(remote.data?.payload)||!Number.isSafeInteger(remote.data?.revision)||remote.data.revision!==Number(S.revisions.get(cloudKey('cars',snapshot.scope.userId))||0))throw conflict();
  const previous=carFiles(snapshot.carId).filter(row=>row.group==='registration').map(row=>row.id);
  const row={id:'image-auto-'+crypto.randomUUID(),carId:snapshot.carId,ownerId:snapshot.actor.username,group:'registration',filename:image.name,createdAt:Date.now(),blob:image};
  await snoteRecycleWriteMedia([row],previous,check);
  snapshot.attachedRecordId=row.id;
  // The transaction may already have committed while this view was closed.
  // Its canonical result remains authoritative, but a stale view gets no success UI.
  return {current:snoteRegistrationDuplicateCurrent(snapshot)};
 },
 complete(snapshot){if(!snoteRegistrationDuplicateCurrent(snapshot))return false;const analysis={actor:snapshot.actor,carId:snapshot.carId,recordId:snapshot.attachedRecordId,fields:snapshot.fields,file:snapshot.file};closeAutoRegistration();toast('자동차 등록증을 저장했습니다.');if(analysis.recordId)void snote334ReceiveRegistrationAnalysis(analysis).catch(()=>{});return true;},
 notify(message){if($('zc-auto-reg-overlay')?.hidden===false)$('zc-auto-reg-status').textContent=message;}
};
window.snoteRecycleBinBridge={
 context:()=>snoteRecycleContext(),current:base=>snoteRecycleCurrent(base),
 async list(base,query={}){
  const data=await snoteRecycleRpc(base,'snote_recycle_list',{p_company:base.companyId,p_kind:query.kind||'all',p_query:String(query.query||'').slice(0,120),p_page:Math.max(1,Number(query.page)||1),p_page_size:20,p_sort:query.sort||'deletedAt',p_direction:query.direction==='asc'?'asc':'desc'});
  if(!Array.isArray(data?.items)||!Number.isSafeInteger(data?.total)||data.total<0)throw snoteRecycleError('RECYCLE_NETWORK','휴지통 목록의 서버 응답을 확인하지 못했습니다.');
  return {items:data.items.map(row=>Object.fromEntries(['id','kind','label','description','model','plate','group','filename','ownerName','deletedAt'].filter(key=>Object.hasOwn(row,key)).map(key=>[key,row[key]]))),total:data.total};
 },
 async restore(base,{id}){if(typeof id!=='string'||!/^[a-f0-9-]{36}$/i.test(id))throw snoteRecycleError('RECYCLE_INVALID','복원할 항목을 다시 선택해 주세요.');const snapshots=await snoteRecyclePrepare(base);const data=await snoteRecycleRpc(base,'snote_recycle_restore',{p_company:base.companyId,p_entry:id},false,'entry');await snoteRecycleApply(base,data,snapshots);return {ok:true};},
 trashVehicle:snoteRecycleTrashVehicle
};
window.snoteVehicleShareBridge={
 badgeContext(){const c=snote220CatalogContext();return c?{key:c.key,companyId:c.company_id,userId:c.user_id}:null;},
 badgeCurrent(c){return !!c&&this.badgeContext()?.key===c.key;},
 async badges(c){if(!this.badgeCurrent(c))throw Error('CONTEXT_CHANGED');const r=await S.client.rpc('snote_vehicle_share_badges');if(!this.badgeCurrent(c))throw Error('CONTEXT_CHANGED');if(r.error)throw r.error;return r.data;},
 context(){const c=snote220CatalogContext();return c?.canWrite?{key:c.key,companyId:c.company_id,userId:c.user_id}:null;},
 current(c){return !!c&&this.context()?.key===c.key;},
 owner(car){return S.members.find(m=>ownerAlias(m.user_id)===car?.ownerId)?.user_id||null;},
 async rpc(c,args){if(!this.current(c))throw Error('로그인 정보가 변경되었습니다.');const result=await S.client.rpc('snote_vehicle_share_v2',args);if(!this.current(c))throw Error('로그인 정보가 변경되었습니다.');if(result.error)throw result.error;return result.data;},
 async flush(c){if(!this.current(c))throw Error('로그인 정보가 변경되었습니다.');const r=await flush();if(!this.current(c)||r?.ok!==true||S.conflict)throw Error('차량의 서버 저장 상태를 먼저 확인해 주세요.');},
 async notification(c,args){if(!this.current(c))throw Error('CONTEXT_CHANGED');const r=await S.client.rpc('snote_vehicle_notifications',args);if(!this.current(c))throw Error('CONTEXT_CHANGED');if(r.error)throw r.error;return r.data;},
 async reply(c,args){if(!this.current(c))throw Error('CONTEXT_CHANGED');const r=await S.client.rpc('snote_vehicle_share_reply',args);if(!this.current(c))throw Error('CONTEXT_CHANGED');if(r.error)throw r.error;return r.data;},
 async leave(c,args){if(!this.current(c))throw Error('CONTEXT_CHANGED');const r=await S.client.rpc('snote_vehicle_share_leave',args);if(!this.current(c))throw Error('CONTEXT_CHANGED');if(r.error)throw r.error;return r.data;},
 async thumbnail(c,item,photo){
  if(!this.current(c)||item?.state!=='accepted'||photo?.group!=='photos'||typeof photo.id!=='string'||!photo.id||typeof photo.path!=='string')return null;
  // An administrator may upload on behalf of the seller. Storage owner and
  // company are taken from the accepted media tuple, never from the recipient.
  const [companyId,cloudOwnerId,car,file,...extra]=photo.path.split('/');
  if(extra.length||companyId!==item.companyId||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(cloudOwnerId)||car!==encodeURIComponent(item.carId)||!['jpg','png','webp'].some(ext=>file===encodeURIComponent(photo.id)+'.'+ext))return null;
  const client=S.client;
  const blob=await snoteReadVehicleThumbnail({cloudOwnerId,id:photo.id,filePath:photo.path},{client,companyId}).catch(()=>null);
  return this.current(c)&&S.client===client?blob:null;
 },
 async file(c,path){if(!this.current(c))throw Error('로그인 정보가 변경되었습니다.');const r=await S.client.storage.from('zc-vehicle-private').download(path);if(!this.current(c))throw Error('로그인 정보가 변경되었습니다.');if(r.error)throw r.error;return r.data;}
};
window.snoteSharedContractBridge={
 context:()=>snoteRecycleContext(),current:context=>snoteRecycleCurrent(context),
 async request(context,name,args){snoteRecycleCheck(context);const bound=await snoteRecyclePinnedSession(context);snoteRecycleCheck(context);const result=await snoteRecyclePinnedPost(bound,name,args);snoteRecycleCheck(context);if(result.error)throw result.error;if(result.data?.ok!==true||result.data.companyId!==context.companyId||result.data.ownerId!==context.userId)throw Error('SHARED_CONTRACT_INVALID_RESPONSE');return result.data;},
 bind(context,args){return this.request(context,'snote_shared_contract_bind',args);},
 access(context,id){return this.request(context,'snote_shared_contract_access',{p_car_id:String(id)});}
};
window.zc86Cloud={getAccessToken:async()=>{const client=S.client,user=S.user,company=S.company,actor=currentUser;if(!S.ready||!client||!user||!actor||actor.username!==ownerAlias(user.id))return null;const {data,error}=await client.auth.getSession();if(error||!S.ready||S.client!==client||S.user!==user||S.company!==company||currentUser!==actor||data?.session?.user?.id!==user.id)return null;const token=data.session.access_token;if(typeof token!=='string'||!token)return null;try{const value=token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'),claims=JSON.parse(atob(value.padEnd(Math.ceil(value.length/4)*4,'=')));if(claims.sub!==user.id)return null;}catch{return null;}return token;},verifyPassword:async pass=>{if(!S.client||!S.user?.email)return false;return window.snoteFinanceLockBridge.verifyPassword(pass);},get conflict(){return S.conflict},removeCarMedia:snote90RemoveCarMedia,membersAliases(){return snoteCompanyOwnerRows().map(m=>ownerAlias(m.user_id));},ownerLabel:snoteCompanyOwnerLabel,readOwnerCars:snoteReadCompanyOwnerCars,get isAdmin(){return S.members.some(m=>m.user_id===S.user?.id&&m.active&&m.role==='admin')},get ready(){return S.ready},get hasUser(){return !!S.user},get busy(){return S.busy},get loginEmail(){return S.ready&&S.user?.id&&currentUser?.username===ownerAlias(S.user.id)?String(S.user.email||'').trim():''},get rrnEnabled(){return !!S.company?.rrn_enabled},get company(){return S.company?.name||''},get companyProfile(){if(!S.ready||!S.company)return null;return Object.fromEntries(['name','business_number','corporate_number','business_phone','representative_name','business_postcode','business_address','business_address_detail'].map(key=>[key,S.company[key]||'']));},flush,reload,signOut};
 window.addEventListener('snote:idb-context-changed',event=>{
  const kind=event.detail?.kind;
  if(kind==='files')fileDB=null;
  if(kind==='customers')zc72DbPromise=null;
  if(kind==='accounts'){accountDB=null;snote201AccountCacheTask=null;snote201LocalAuthTask=null;zc80SensitiveLock();}
  if(currentUser)toast('다른 창에서 저장소 연결이 변경되었습니다. 새로고침한 뒤 다시 이용해 주세요.');
 });
 setTimeout(async()=>{await snote95AutoRestore();await snote201RestoreLocalSession();void snote312LoginAutofill?.restore();},0);
})();

