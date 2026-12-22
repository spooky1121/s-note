/* Optional workspace tools. Authentication, policies and signature/account gates stay eager. */
(()=>{'use strict';
 if(window.SnoteFeatures)return;
 const base=new URL('.',document.currentScript.src),pending=new Map(),loaded=new Set(),files=new Map(),attempts=new Map(),styleFiles=new Map(),styleAttempts=new Map(),modules=new Map();
 const groups=Object.freeze({
  catalog:['vehicle-catalog.js?v=2.339'],
  inspection:['vehicle-inspection-learning-data.js?v=2.236','vehicle-inspection.js?v=2.236'],
  taxonomyUI:['vehicle-taxonomy-ui.js?v=2.339'],
  taxonomyStore:['vehicle-taxonomy-store.js?v=2.20'],
  calculator:['quick-calculator.js?v=2.313'],
  calculatorModel:['quick-calculator-model.js?v=2.17'],
  tutorial:['snote-tutorial.js?v=2.255'],
  companyAssets:['company-assets.js?v=2.346'],
  information:['accountant-information-store.js?v=2.246','accountant-information.js?v=2.246'],
  accountantBusiness:['office-document-client.js?v=2.306','accountant-business-pages.js?v=2.306'],
  salesOverview:['sales-overview.js?v=2.255'],
  purchaseOverview:['purchase-overview.js?v=2.255'],
  customerList:['customer-list.js?v=2.346'],
  purchaseConfirmation:['purchase-confirmation-dealer.js?v=2.382'],
  purchaseDocuments:['purchase-confirmation-documents.js?v=2.382'],
  documentImage:['document-image.js?v=2.334'],
  registrationReview:['registration-field-review.js?v=2.346'],
  dealerLookup:['dealer-lookup.js?v=2.316'],
  companyListings:['company-listings.js?v=2.387'],
  friendsMessages:['friends-messages.js?v=2.345'],
  googleCalendar:['google-calendar-settings.js?v=2.355'],
  dealerForms:['image-print.js?v=2.319','dealer-forms-client.js?v=2.278','dealer-forms-image.js?v=2.278','forms-spreadsheet-preview.js?v=2.278','dealer-forms.js?v=2.315'],
  recycle:['recycle-bin.js?v=2.383'],
  taxMaterials:['tax-materials-model.js?v=2.389','tax-materials.js?v=2.389'],
  companyPurchase:['company-purchase.js?v=2.172'],
  dashboardNews:['dashboard-news.js?v=2.241'],
  listWorkflow:['vehicle-list-workflow.js?v=2.262'],
  scanReview:['scanner-review.js?v=2.375'],
  scanZip:['scan-pdf/fflate.js?v=0.8.4'],
  scanner:['scanner-review.js?v=2.375','scanner-image.js?v=2.260','scanner-client.js?v=2.280','scanner-session.js?v=2.256','scanner-analysis.js?v=2.302','scanner-draft-client.js?v=2.302','scanner.js?v=2.381'],
  mobileDocument:['mobile-document-editor.js?v=2.334'],
  office:['transfer-document-layout.js?v=2.194','transfer-name-seal.js?v=2.192','transfer-company-seal.js?v=2.194','company-assets.js?v=2.346','contract-registration-store.js?v=2.244','contract-office.js?v=2.346']
 });
 const styles=Object.freeze({
  calculator:['quick-calculator.css?v=2.318'],
  tutorial:['snote-tutorial.css?v=2.233'],
  information:['accountant-information.css?v=2.246'],
  accountantBusiness:['accountant-business-pages.css?v=2.246'],
  customerList:['customer-list-view.css?v=2.346'],
  purchaseConfirmation:['purchase-confirmation-dealer.css?v=2.382'],
  purchaseDocuments:['purchase-confirmation-documents.css?v=2.382'],
  registrationReview:['registration-field-review.css?v=2.334'],
  dealerLookup:['dealer-lookup.css?v=2.315'],
  companyListings:['company-listings.css?v=2.387'],
  friendsMessages:['friends-messages.css?v=2.345'],
  googleCalendar:['google-calendar-settings.css?v=2.351'],
  dealerForms:['dealer-forms.css?v=2.327'],
  recycle:['recycle-bin.css?v=2.383'],
  taxMaterials:['tax-materials.css?v=2.389'],
  scanReview:['scanner-review.css?v=2.375'],
  scanner:['scanner.css?v=2.280','scanner-review.css?v=2.375'],
  office:['contract-office.css?v=2.346']
 });
 function loadStyle(file){
  const url=new URL(file,base),key=url.href;if(styleFiles.has(key))return styleFiles.get(key);
  const doc=window.document,existing=[...doc.querySelectorAll('link[rel="stylesheet"]')].find(link=>link.href===key||link.dataset.snoteFeatureStyle===key);
  if(existing?.sheet){const task=Promise.resolve(true);styleFiles.set(key,task);return task;}
  const link=existing||doc.createElement('link'),attempt=styleAttempts.get(key)||0;
  if(!existing){if(attempt)url.searchParams.set('snote_retry',String(attempt));link.rel='stylesheet';link.href=url.href;link.dataset.snoteFeatureStyle=key;}
  let timer;
  const task=new Promise((resolve,reject)=>{
   const clear=()=>{clearTimeout(timer);link.removeEventListener('load',done);link.removeEventListener('error',failed);};
   const done=()=>{clear();resolve(true);};
   const failed=()=>{clear();link.remove();styleAttempts.set(key,attempt+1);reject(Error('OPTIONAL_STYLE_UNAVAILABLE'));};
   link.addEventListener('load',done,{once:true});link.addEventListener('error',failed,{once:true});timer=setTimeout(failed,12000);
   if(!existing){
    // Keep the original cascade position when a page supplies a deferred-style
    // marker. Other entry pages can use the same optional loader without one.
    const marker=doc.querySelector('meta[data-snote-feature-style="'+file.split('?')[0]+'"]');
    if(marker?.parentNode)marker.parentNode.insertBefore(link,marker);else doc.head.append(link);
   }
  }).catch(error=>{if(styleFiles.get(key)===task)styleFiles.delete(key);throw error;});
  styleFiles.set(key,task);return task;
 }
 function loadStyles(name){return Promise.all((styles[name]||[]).map(loadStyle));}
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
  const task=loadStyles(name).then(()=>Promise.all(groups[name].map(loadFile))).then(()=>{loaded.add(name);return true;}).catch(error=>{if(pending.get(name)===task)pending.delete(name);throw error;});
  pending.set(name,task);return task;
 }
 function module(name){
  if(!Object.hasOwn(groups,name)||groups[name].length!==1)return Promise.reject(Error('UNKNOWN_OPTIONAL_MODULE'));
  if(!styles[name])return loadFile(groups[name][0]);
  if(modules.has(name))return modules.get(name);
  const task=loadStyles(name).then(()=>loadFile(groups[name][0])).catch(error=>{if(modules.get(name)===task)modules.delete(name);throw error;});
  modules.set(name,task);return task;
 }
 window.SnoteFeatures=Object.freeze({load,module,loaded:name=>loaded.has(name)});
 // Only view tools are deferred. The caller owns authorization, financial
 // locks, dirty-form confirmation and the first owned/shared data snapshot.
 const routeGroups=Object.freeze({buy:['listWorkflow','purchaseOverview'],sell:['listWorkflow'],users:['customerList'],dealerLookup:['dealerLookup'],companyListings:['companyListings'],dealerForms:['dealerForms'],recycle:['recycle'],companyBuy:['companyPurchase','listWorkflow']});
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
