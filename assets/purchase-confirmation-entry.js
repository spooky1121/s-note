/* Lightweight entry points. Customer details load only when their tool is used. */
(()=>{'use strict';
 if(window.SnotePurchaseConfirmationEntry)return;
 const mounts=new WeakMap();let trigger=null,loadingJob=null,epoch=0;
 const user=()=>typeof currentUser==='undefined'?null:currentUser;
 const page=()=>typeof route==='string'?route:'';
 const staff=()=>['dealer','admin'].includes(user()?.role);
 function capture(){
  const actor=user(),cloud=window.zc86Cloud,bridge=window.snoteRecycleBinBridge;
  let scope=null;try{scope=bridge?.context?.();}catch{}
  return{actor,role:actor?.role,cloud,bridge,scope,page:page(),epoch};
 }
 function current(s){
  try{return !!s&&s.epoch===epoch&&s.actor===user()&&s.role===user()?.role&&staff()&&s.cloud===window.zc86Cloud&&s.cloud?.ready===true&&s.bridge===window.snoteRecycleBinBridge&&!!s.scope&&s.bridge.current(s.scope)===true&&s.page===page();}catch{return false;}
 }
 async function load(){
  if(!window.SnotePurchaseConfirmation){await window.SnoteFeatures.load('purchaseConfirmation');}
  if(!window.SnotePurchaseConfirmation)throw Error('PURCHASE_CONFIRMATION_UNAVAILABLE');
  return window.SnotePurchaseConfirmation;
 }
 function refresh(){
  const toolbar=document.getElementById('snote-vehicle-view-toolbar');if(!toolbar)return;
  if(!trigger){
   trigger=document.createElement('button');trigger.id='snote-purchase-confirmation-open';trigger.type='button';trigger.className='snote-list-action snote-purchase-confirmation-trigger';
   trigger.setAttribute('aria-label','고객에게 매입 확인 문자 보내기');trigger.dataset.tooltip='매입 확인 문자';
   trigger.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.1-8.7A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.8 2.1Z"/></svg>';
   trigger.addEventListener('click',async event=>{
    event.preventDefault();event.stopPropagation();const s=capture();if(loadingJob||s.page!=='buy'||!current(s))return;
    const job={};loadingJob=job;refresh();
    try{const feature=await load();if(current(s)&&s.page==='buy')await feature.open();}
    catch{if(current(s))window.toast?.('고객 문자 화면을 불러오지 못했습니다. 다시 시도해 주세요.');}
    finally{if(loadingJob===job){loadingJob=null;refresh();}}
   });
  }
  if(trigger.parentElement!==toolbar)toolbar.append(trigger);
  const hidden=page()!=='buy'||!staff(),ready=!hidden&&current(capture());
  if(trigger.hidden!==hidden)trigger.hidden=hidden;
  const disabled=!!loadingJob||!ready;if(trigger.disabled!==disabled)trigger.disabled=disabled;
  for(const [key,value]of [['aria-disabled',String(disabled)],['aria-busy',String(!!loadingJob)]])if(trigger.getAttribute(key)!==value)trigger.setAttribute(key,value);
 }
 function customerHost(host){if(!host?.isConnected)return null;const container=host.id==='alt-content'?host:host.closest('#alt-content');return container?.querySelector('#snote-purchase-customers-host')||host;}
 async function mountCustomers(options){
  const {host:requestedHost,isCurrent}=options||{},host=customerHost(requestedHost);if(!host?.isConnected||typeof isCurrent!=='function'||!isCurrent())return false;
  const s=capture();if(s.page!=='users'||!current(s))return false;
  const previous=mounts.get(host);if(previous?.active?.()&&(previous.inflight||previous.mounted&&host.querySelector('#snote-purchase-confirmation-customers')))return previous.promise;
  const marker={inflight:true,mounted:false,promise:null};mounts.set(host,marker);const active=()=>mounts.get(host)===marker&&host.isConnected&&customerHost(requestedHost)===host&&isCurrent()&&current(s);marker.active=active;
  marker.promise=(async()=>{try{
   const feature=await load();if(!active())return false;
   host.querySelector('[data-purchase-list-loading]')?.remove();
   host.querySelector('#snote-purchase-customers-load-error')?.remove();
   const mounted=feature.mountCustomers({...options,host,isCurrent:active});marker.mounted=mounted===true;return mounted;
  }catch{
   if(!active())return false;
   host.querySelector('[data-purchase-list-loading]')?.remove();
   host.querySelector('#snote-purchase-customers-load-error')?.remove();
   const box=document.createElement('div'),copy=document.createElement('p'),retry=document.createElement('button');box.id='snote-purchase-customers-load-error';box.className='empty';
   copy.textContent='매입 확인 고객을 불러오지 못했습니다.';copy.setAttribute('role','status');retry.type='button';retry.className='btn-ghost';retry.textContent='다시 시도';retry.onclick=()=>{if(active())void mountCustomers(options);};box.append(copy,retry);host.append(box);return false;
  }finally{marker.inflight=false;}})();return marker.promise;
 }
 function reset(){epoch++;loadingJob=null;window.SnotePurchaseConfirmation?.reset?.();refresh();}
 window.SnotePurchaseConfirmationEntry=Object.freeze({refresh,mountCustomers,reset});
 window.addEventListener('snote:route-changed',reset);
 window.addEventListener('snote:social-context-changed',reset);
 window.addEventListener('snote:company-cars-ready',refresh);
 for(const type of ['snote:auth-reset','pagehide'])window.addEventListener(type,reset);
 refresh();
 const container=document.getElementById('alt-content'),host=container?.querySelector('#snote-purchase-customers-host')||container,legacyRoot=container?.querySelector('#snote-customer-view');
 if(page()==='users'&&host&&(host!==container||legacyRoot)){const s=capture();void mountCustomers({host,isCurrent:()=>current(s)&&host.isConnected,legacyRoot});}
})();
