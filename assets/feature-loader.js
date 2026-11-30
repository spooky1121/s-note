/* Optional workspace tools. Authentication, policies and signature/account gates stay eager. */
(()=>{'use strict';
 if(window.SnoteFeatures)return;
 const base=new URL('.',document.currentScript.src),pending=new Map(),loaded=new Set(),files=new Map(),attempts=new Map();
 const groups=Object.freeze({
  catalog:['vehicle-catalog.js?v=2.185'],
  inspection:['vehicle-inspection-learning-data.js?v=2.236','vehicle-inspection.js?v=2.236'],
  taxonomyUI:['vehicle-taxonomy-ui.js?v=2.185'],
  taxonomyStore:['vehicle-taxonomy-store.js?v=2.20'],
  calculator:['quick-calculator.js?v=2.255'],
  calculatorModel:['quick-calculator-model.js?v=2.17'],
  tutorial:['snote-tutorial.js?v=2.255'],
  taxonomyProbe:['vehicle-taxonomy-probe.js?v=2.269'],
  companyAssets:['company-assets.js?v=2.192'],
  information:['accountant-information-store.js?v=2.246','accountant-information.js?v=2.246'],
  accountantBusiness:['office-document-client.js?v=2.246','accountant-business-pages.js?v=2.246'],
  salesOverview:['sales-overview.js?v=2.255'],
  purchaseOverview:['purchase-overview.js?v=2.255'],
  customerList:['customer-list.js?v=2.249'],
  dealerForms:['image-print.js?v=2.274','dealer-forms-client.js?v=2.278','dealer-forms-image.js?v=2.278','forms-spreadsheet-preview.js?v=2.278','dealer-forms.js?v=2.278'],
  recycle:['recycle-bin.js?v=2.172'],
  companyPurchase:['company-purchase.js?v=2.172'],
  dashboardNews:['dashboard-news.js?v=2.241'],
  listWorkflow:['vehicle-list-workflow.js?v=2.262'],
  scanner:['scanner-image.js?v=2.260','scanner-client.js?v=2.280','scanner-session.js?v=2.256','scanner-analysis.js?v=2.282','scanner-draft-client.js?v=2.282','scanner.js?v=2.282'],
  scannerVehicleImport:['scanner-import-client.js?v=2.281','scanner-vehicle-import.js?v=2.281'],
  mobileDocument:['mobile-document-editor.js?v=2.184'],
  office:['transfer-document-layout.js?v=2.194','transfer-name-seal.js?v=2.192','transfer-company-seal.js?v=2.194','company-assets.js?v=2.192','contract-registration-store.js?v=2.244','contract-office.js?v=2.246']
 });
 function loadFile(file){
  const url=new URL(file,base),key=url.href;
  if(files.has(key))return files.get(key);
  const attempt=attempts.get(key)||0;
  // Chromium remembers a failed module URL. Retry only that failed file;
  // successful siblings/shared dependencies keep their original namespace.
  if(attempt)url.searchParams.set('snote_retry',String(attempt));
  const task=import(url.href).catch(error=>{if(files.get(key)===task)files.delete(key);attempts.set(key,attempt+1);throw error;});
  files.set(key,task);return task;
 }
 function load(name){
  if(!Object.hasOwn(groups,name))return Promise.reject(Error('UNKNOWN_OPTIONAL_FEATURE'));
  if(pending.has(name))return pending.get(name);
  const task=Promise.all(groups[name].map(loadFile)).then(()=>{loaded.add(name);return true;}).catch(error=>{if(pending.get(name)===task)pending.delete(name);throw error;});
  pending.set(name,task);return task;
 }
 function module(name){
  if(!Object.hasOwn(groups,name)||groups[name].length!==1)return Promise.reject(Error('UNKNOWN_OPTIONAL_MODULE'));
  return loadFile(groups[name][0]);
 }
 window.SnoteFeatures=Object.freeze({load,module,loaded:name=>loaded.has(name)});
 // Only view tools are deferred. The caller owns authorization, financial
 // locks, dirty-form confirmation and the first owned/shared data snapshot.
 const routeGroups=Object.freeze({buy:['listWorkflow','purchaseOverview'],sell:['listWorkflow'],users:['customerList'],dealerForms:['dealerForms'],recycle:['recycle'],companyBuy:['companyPurchase','listWorkflow']});
 const routeRoles=new Set(['dealer','admin','accountant']);
 function required(page,context={}){
  if(typeof page!=='string'||!/^[A-Za-z][A-Za-z0-9]{0,63}$/.test(page)||!routeRoles.has(context?.role))throw Object.assign(Error('메뉴 준비 정보를 확인해 주세요.'),{code:'INVALID_ROUTE_FEATURE_CONTEXT'});
  const names=context.role==='accountant'?['companyPurchase']:[];
  names.push(...(routeGroups[page]||[]));
  if(page==='dashboard'&&context.auxiliary===true&&context.role!=='accountant')names.push('dashboardNews');
  return [...new Set(names)];
 }
 function current(context){try{return context.isCurrent()===true;}catch{return false;}}
 function notify(context,page,status,code=null){if(!current(context)||typeof context.onState!=='function')return;try{context.onState(Object.freeze({page,status,code}));}catch{/* Optional progress rendering cannot break workspace access. */}}
 function documentReady(){const doc=window.document;return !doc||doc.readyState!=='loading'?Promise.resolve():new Promise(resolve=>doc.addEventListener('DOMContentLoaded',resolve,{once:true}));}
 function ready(page,context){try{return required(page,context).every(name=>loaded.has(name))&&(page!=='buy'||!!window.SnoteSalesOverviewModel);}catch{return false;}}
 async function prepare(page,context){
  if(!context||typeof context.isCurrent!=='function')throw Object.assign(Error('메뉴 준비 정보를 확인해 주세요.'),{code:'INVALID_ROUTE_FEATURE_CONTEXT'});
  if(!current(context))return false;
  const names=required(page,context);
  if(ready(page,context)){notify(context,page,'ready');return current(context);}
  notify(context,page,'loading');
  try{
   for(const name of names){
    if(!current(context))return false;
    // The shared sales model still loads eagerly for the dashboard. Wait for
    // deferred scripts before deciding that its static request actually failed.
    // A missing model is then retried once before the dependent purchase view.
    if(name==='purchaseOverview'){
     await documentReady();if(!current(context))return false;
     if(!window.SnoteSalesOverviewModel)await load('salesOverview');
     if(!current(context))return false;
     if(!window.SnoteSalesOverviewModel)throw Error('SALES_OVERVIEW_MODEL_UNAVAILABLE');
    }
    await load(name);
   }
   if(!current(context))return false;notify(context,page,'ready');return current(context);
  }catch(error){
   if(!current(context))return false;
   const code='ROUTE_FEATURE_LOAD_FAILED';notify(context,page,'error',code);if(!current(context))return false;
   throw Object.assign(Error('메뉴 화면을 불러오지 못했습니다. 다시 시도해 주세요.'),{code});
  }
 }
 window.SnoteRouteFeatures=Object.freeze({prepare,ready,required:(page,context)=>Object.freeze(required(page,context))});
})();
