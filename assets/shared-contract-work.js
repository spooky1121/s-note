/* A recipient's private contract workspace references a shared car, never its inventory/customer rows. */
(()=>{'use strict';if(window.SnoteContractWork)return;
 const SC=/^sc:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i,UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
 let binding=null,pending=null,serial=0;
 const bridge=()=>window.snoteSharedContractBridge,actor=()=>typeof currentUser==='undefined'?null:currentUser;
 const ticket=value=>!!value&&UUID.test(value.invitationId||'')&&Number.isSafeInteger(value.version)&&value.version>0;
 const sameAccess=(a,b)=>a===null&&b===null||ticket(a)&&ticket(b)&&a.invitationId===b.invitationId&&a.version===b.version;
 function valid(b){try{return !!b&&binding===b&&actor()===b.actor&&actor()?.role===b.role&&[b.context.carId,b.context.viewId].includes(String(activeCarId))&&route===b.route&&bridge()?.current(b.authority)===true&&(!b.drawer||window.SnoteSharedVehicleDetail?.contractCurrent(b.drawer)===true);}catch{return false;}}
 function reset(){const b=binding;binding=null;pending=null;++serial;if(b)window.snoteContractWorkExpired?.(b.context.carId,b.context.viewId);}
 function context(id){const b=binding;if(!valid(b))return null;return id==null||[b.context.carId,b.context.viewId].includes(String(id))?b.context:null;}
 function car(id){return context(id)?.car||null;}
 function current(c){return !!c&&context(c.carId)===c;}
 function activeId(){const c=context(typeof activeCarId==='undefined'?null:activeCarId);return c?.carId??null;}
 function result(value,authority,who,viewId,drawer=null){
  if(value?.ok!==true||!SC.test(value.carId||'')||value.companyId!==authority.companyId||value.ownerId!==authority.userId||!UUID.test(value.source?.companyId||'')||!UUID.test(value.source?.ownerId||'')||typeof value.source?.carId!=='string'||!value.source.carId||value.car?.id!==value.carId||value.car?.status==='판매완료'||typeof value.car?.model!=='string'||!value.car.model.trim()||value.sourceCompany?.id!==value.source.companyId)throw Error('SHARED_CONTRACT_INVALID_RESPONSE');
  const native=value.nativeAccess===true;
  if(native?value.access!==null||value.source.companyId!==value.companyId:(value.nativeAccess!==undefined&&value.nativeAccess!==false)||!ticket(value.access))throw Error('SHARED_CONTRACT_INVALID_RESPONSE');
  if(drawer&&(['companyId','ownerId','carId'].some(k=>value.source[k]!==drawer.item[k])||native!==drawer.nativeAccess||!sameAccess(value.access,drawer.access)))throw Error('SHARE_ACCESS_CHANGED');
  const normalized=window.SnoteMoney.car(value.car),workCar=Object.freeze({...normalized,id:value.carId,ownerId:who.username,km:normalized.km??normalized.mileage??''});
  return Object.freeze({key:authority.key+':'+value.carId+':'+(native?'native':'invitation:'+value.access.invitationId+':'+value.access.version),carId:value.carId,viewId,actor:who,ownerId:who.username,companyId:value.companyId,userId:value.ownerId,source:Object.freeze({...value.source}),nativeAccess:native,access:native?null:Object.freeze({...value.access}),sourceCompany:Object.freeze({...value.sourceCompany}),crossCompany:value.source.companyId!==value.companyId,car:workCar});
 }
 async function ensure(id=activeCarId){
  const existing=context(id);if(existing)return existing.car;
  if(SC.test(String(id)))return reopen(String(id));
  const who=actor(),role=who?.role,page=route,source=window.SnoteSharedVehicleDetail?.contractSource();if(!source||source.viewId!==String(id))return null;
  if(pending)return pending;
  const operation=++serial;
  const task=(async()=>{const drawer=await window.SnoteSharedVehicleDetail.prepareContract();if(!drawer||actor()!==who||who?.role!==role||route!==page||operation!==serial)return null;
   const authority=bridge()?.context();if(!authority)throw Error('AUTH_REQUIRED');
   const response=await bridge().bind(authority,{p_company:drawer.item.companyId,p_owner:drawer.item.ownerId,p_car:drawer.item.carId,p_access:drawer.access});
   if(actor()!==who||who?.role!==role||route!==page||operation!==serial||window.SnoteSharedVehicleDetail.contractCurrent(drawer)!==true||!bridge().current(authority))return null;
   const resolved=result(response,authority,who,drawer.viewId,drawer);if(window.SnoteSharedVehicleDetail.attachContract(drawer,resolved.carId)!==true)return null;binding={actor:who,role:who.role,route:page,authority,drawer,context:resolved};return resolved.car;
  })();pending=task;try{return await task;}finally{if(pending===task)pending=null;}
 }
 async function reopen(id){
  const existing=context(id);if(existing)return existing.car;
  if(!SC.test(id))return null;
  reset();const operation=serial,who=actor(),role=who?.role,page=route,view=activeCarId,authority=bridge()?.context();if(!who||!authority)return null;
  const response=await bridge().access(authority,id);
  if(operation!==serial||actor()!==who||who?.role!==role||route!==page||activeCarId!==view||!bridge().current(authority))return null;
  const resolved=result(response,authority,who,id);if(resolved.carId!==id)throw Error('SHARED_CONTRACT_INVALID_RESPONSE');activeCarId=id;binding={actor:who,role:who.role,route:page,authority,drawer:null,context:resolved};return resolved.car;
 }
 async function verify(){const b=binding;if(!valid(b)){if(b)reset();return false;}try{const response=await bridge().access(b.authority,b.context.carId);if(!valid(b))return false;const next=result(response,b.authority,b.actor,b.context.viewId,b.drawer);if(next.carId!==b.context.carId||next.nativeAccess!==b.context.nativeAccess||!sameAccess(next.access,b.context.access)||['companyId','ownerId','carId'].some(key=>next.source[key]!==b.context.source[key]))throw Error('SHARE_ACCESS_CHANGED');return true;}catch{if(binding===b)reset();return false;}}
 // Always re-read owner bank details through the same live shared grant. A
 // recipient's saved payment profile is never a substitute for source details.
 async function readDocumentAccounts(expected=context(),isCurrent=()=>true){
  const b=binding;if(!expected||!valid(b)||b.context!==expected||!isCurrent())throw Error('SHARED_CONTRACT_CONTEXT');
  const response=await bridge().access(b.authority,expected.carId);
  if(!valid(b)||b.context!==expected||!isCurrent())throw Error('SHARED_CONTRACT_CONTEXT');
  const next=result(response,b.authority,b.actor,expected.viewId,b.drawer);
  if(next.carId!==expected.carId||next.nativeAccess!==expected.nativeAccess||!sameAccess(next.access,expected.access)||['companyId','ownerId','carId'].some(key=>next.source[key]!==expected.source[key]))throw Error('SHARE_ACCESS_CHANGED');
  if(!response.sourcePaymentAccounts||typeof response.sourcePaymentAccounts!=='object'||Array.isArray(response.sourcePaymentAccounts))throw Error('SHARED_PAYMENT_UNAVAILABLE');
  return response.sourcePaymentAccounts;
 }
 let quoteRequest=0;
 async function openQuote(){
  if(!window.SnoteSharedVehicleDetail?.active())return false;
  const who=actor(),page=route,request=++quoteRequest;
  let workCar;try{workCar=await ensure(activeCarId);}catch{if(actor()===who&&route===page)toast('공유 차량의 견적서 권한을 확인하지 못했습니다. 차량을 다시 열어 주세요.');return false;}
  const work=context(workCar?.id),live=()=>request===quoteRequest&&actor()===who&&route===page&&!!work&&current(work)&&window.SnoteSharedVehicleDetail?.active()===true;
  if(!workCar||!live())return false;
  const state=await window.SnotePaymentAccounts?.ensureQuoteAccounts(live);
  if(!live())return false;
  if(state!=='registered'){toast(state==='missing'?'차량 등록 딜러의 입금계좌가 등록되어 있지 않습니다.':'차량 등록 딜러의 입금계좌를 확인하지 못했습니다. 다시 시도해 주세요.');return false;}
  if(!String(work.sourceCompany.name||'').trim()){toast('차량 등록 딜러의 상사 정보를 확인하지 못했습니다.');return false;}
  const evData=await snoteQuoteEvData();if(!live())return false;
  const c=workCar;snoteQuoteEvSetContext(c,c,evData);quoteCarId=c.id;delete document.getElementById('quote-overlay').dataset.snoteHistoryDirty;
  const set=(id,value)=>{const e=document.getElementById(id);if(e)e.value=String(value??'');};
  set('quote-car-name',c.model||'');set('quote-plate',c.plate||'');set('quote-grade',c.grade||'');set('quote-year',c.year||'');set('quote-km',formatKm(c.km||0)+'㎞');set('quote-extra',c.extra||'');set('quote-color',c.color||'');
  quoteVehiclePrice=Math.round(c.status==='판매완료'?salePrice(c):Number(c.sell)||0);
  set('quote-customer','VIP');set('quote-date',todayLocal());
  document.getElementById('quote-dealer').textContent='담당자: '+String(who.name||'');
  const mobile=String(who.phone||'').replace(/\D/g,'');document.getElementById('quote-dealer-phone').textContent=/^01[016789]\d{7,8}$/.test(mobile)?mobile.replace(/^(01\d)(\d{3,4})(\d{4})$/,'$1-$2-$3'):'';
  let insurance=0;try{insurance=readDetailMoney(document.getElementById('detail-performanceInspection')?.value||'0');}catch{}
  for(const[id,value]of [['quote-stamp',''],['quote-insurance',quoteComma(Number.isFinite(insurance)&&insurance>=0?insurance:0)],['quote-platefee',''],['quote-sellingfee','440,000'],['quote-fee','']])set(id,value);
  window.SnoteQuoteCostEditor?.reset?.();updateQuoteTotals();snote95UpdateDocumentCompany();
  if(!await window.SnotePaymentAccounts?.loadDocument(live)||!live()){snoteResetQuoteSession();if(live())toast('차량 등록 딜러의 입금계좌를 확인하지 못했습니다. 다시 시도해 주세요.');return false;}
  document.getElementById('vehicle-overlay').classList.remove('open');document.getElementById('vehicle-overlay').setAttribute('aria-hidden','true');
  document.getElementById('quote-overlay').classList.add('open');document.getElementById('quote-overlay').setAttribute('aria-hidden','false');requestAnimationFrame(resizeQuotePreview);return true;
 }
 function afterClose(){const b=binding;if(b&&!b.drawer&&!document.querySelector('#contract-overlay.open')&&document.getElementById('zc72-sale-modal')?.hidden!==false&&document.getElementById('zc76-receipt-overlay')?.hidden!==false)reset();}
 function clearView(id){if(binding?.context.viewId===id)reset();}
 async function openDetail(id){const c=await reopen(id);if(!c)return false;const source=context(id)?.source,who=actor();if(!source)return false;reset();await navigate('buy');if(actor()!==who||route!=='buy')return false;await window.SnoteReceivedVehicleList?.refresh();const projection='snote-shared:'+source.companyId+':'+source.ownerId+':'+encodeURIComponent(source.carId).replaceAll("'",'%27');return window.SnoteReceivedVehicleList?.open(projection)===true;}
 setInterval(()=>{if(binding&&!valid(binding))reset();},250);
 setInterval(()=>{if(binding)void verify();},15000);
 window.addEventListener('snote-vehicle-sharing-updated',()=>{if(binding)void verify();});
 window.addEventListener('snote:route-changed',()=>{++serial;pending=null;if(binding&&!valid(binding))reset();});window.addEventListener('pagehide',reset);
 window.SnoteContractWork=Object.freeze({context,current,car,activeId,ensure,reopen,verify,reset,clearView,afterClose,openDetail,readDocumentAccounts,openQuote,isShared:id=>SC.test(String(id||''))});
})();
