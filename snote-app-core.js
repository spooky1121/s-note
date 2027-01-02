
const paths={home:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',cars:'<path d="m5 17-1 3v1h2l1-3m12-1 1 3v1h-2l-1-3M5 17H3v-5l3-7h12l3 7v5h-2M5 17h14M3 12h18M7 14h.01M17 14h.01"/>',buy:'<path d="M12 3v18m-4-4 4 4 4-4M4 7V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2"/>',sell:'<path d="M12 21V3m-4 4 4-4 4 4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',finance:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 16v-5m5 5V7m5 9v-3"/>',users:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m14-14a4 4 0 0 1 0 8m6 6v-2a4 4 0 0 0-3-3.87"/><circle cx="9" cy="7" r="4"/>',settings:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06-1.91 1.91-.06-.06A1.65 1.65 0 0 0 16 18.4a1.65 1.65 0 0 0-1 1.52V20H9v-.08A1.65 1.65 0 0 0 8 18.4a1.65 1.65 0 0 0-1.82.33l-.06.06-1.91-1.91.06-.06A1.65 1.65 0 0 0 4.6 15 1.65 1.65 0 0 0 3.08 14H3v-4h.08A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82L4.21 7.1l1.91-1.91.06.06A1.65 1.65 0 0 0 8 5.6 1.65 1.65 0 0 0 9 4.08V4h6v.08A1.65 1.65 0 0 0 16 5.6a1.65 1.65 0 0 0 1.82-.33l.06-.06 1.91 1.91-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.52 1H21v4h-.08A1.65 1.65 0 0 0 19.4 15z"/>',plus:'<path d="M12 5v14M5 12h14"/>',bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',arrow:'<path d="M5 12h14m-6-6 6 6-6 6"/>',chevron:'<path d="m9 18 6-6-6-6"/>',check:'<path d="m5 12 4 4L19 6"/>',clipboard:'<rect x="5" y="5" width="14" height="16" rx="2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 12h6M9 16h6"/>',
 registration:'<path d="M7 2h8l4 4v15H5V2z"/><path d="M15 2v5h4"/><path d="M8 15l1.2-3h5.6l1.2 3M8 15h8M9 17h.01M15 17h.01"/>',
 carAdd:'<path d="M3 16l1.6-5a3 3 0 0 1 2.8-2h7.2a3 3 0 0 1 2.8 2l1.6 5M3 16h16M6 16v2M16 16v2M6 12h9"/><path d="M19 3v7M15.5 6.5h7"/>',
 purchase:'<path d="M3 8h18v13H3zM3 8l4-5h10l4 5"/><path d="M12 11v7m-3-3 3 3 3-3"/>',
 sold:'<path d="M3 12l2-5h14l2 5v7H3zM3 12h18M7 16h.01M17 16h.01"/><path d="m8 4 2 2 5-4"/>',
 profit:'<path d="M3 19h18M6 15l4-4 3 3 6-7M15 7h4v4"/>',
 loan:'<rect x="2.5" y="5" width="19" height="15" rx="2"/><path d="M3 9h18M15 15h3"/>',
 wallet:'<path d="M3 7h18v14H3zM3 7V5a2 2 0 0 1 2-2h13"/><path d="M16 12h5v5h-5a2.5 2.5 0 0 1 0-5z"/>',
 accounting:'<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M9 7h6M9 11h2M14 11h1M9 15h2M14 15h1M9 19h6"/>',
 customers:'<circle cx="9" cy="7" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M17 12h4M19 10v4"/>',
 recycle:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>',
 checkList:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="m7 10 2 2 3-4M13 10h4M8 16h9"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6M17 2v6M3 10h18M7 14h4M7 18h4"/>',
 lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
 unlock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 7.5-2"/>'};
paths.document=paths.document||'<path d="M6 3h8l5 5v13H6zM14 3v5h5M9 12h7M9 16h7"/>';
/* Shared 24-unit action drawings keep every entry point visually consistent. */
function snote161ActionIcon(kind){
 const shapes={"sale":"<path d=\"M3 11V8l2-5h14l2 5v3M3 8h18M6 11h.01M18 11h.01M9 11h6\"/><path d=\"m2 16 3-3 3 2-3 5-3-1m20-3-3-3-3 2 3 5 3-1M8 15l3-2 3 1 2 1M7 18l3 3 2-1 2 1 3-3m-3-4-3 3-2-1\"/>","contract":"<path d=\"M13 3H4v18h15v-6M7 7h5M7 10h3m-3 6 2 2 3-3\"/><path d=\"m18 5 3 3-7 7-3 1 1-3Z\"/>","receipt":"<path d=\"M8 8H5l-2 4v7h6M3 12h5M5 19v2M5.5 15h.01M14 4h-3v17h10V4h-3\"/><rect x=\"14\" y=\"2\" width=\"4\" height=\"4\" rx=\".7\"/><path d=\"m13 10 1 1 2-2m1 1h2m-6 5 1 1 2-2m1 1h2\"/>","encar":"<path d=\"M18 5H6v14h12M6 12h10\"/>","delete":"<path d=\"M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7\"/>","quote":"<path d=\"M14 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4M14 3v4h4V5a2 2 0 0 0-2-2ZM6 15h3M6 18h3\"/><circle cx=\"7\" cy=\"8\" r=\"2.5\"/><path d=\"M7 6.5v3M8 7H6.7a.7.7 0 0 0 0 1.4h.6a.7.7 0 0 1 0 1.4H6\"/><rect x=\"11\" y=\"10\" width=\"10\" height=\"12\" rx=\"1.3\"/><path d=\"M13.5 13h5M14 16h.01M18 16h.01M14 19h.01M18 19h.01\"/>","encar-linked":"<circle cx=\"12\" cy=\"12\" r=\"9\" fill=\"currentColor\" stroke=\"none\"/><path d=\"m7.5 12 3 3 6-6\" fill=\"none\" stroke=\"#fff\" stroke-width=\"2.4\"/>"};
 if(!Object.hasOwn(shapes,kind))return '';
 return '<svg class="snote-action-glyph'+(kind==='encar'?' snote-encar-glyph':kind==='encar-linked'?' snote-encar-linked-glyph':'')+'" data-snote-action-icon="'+kind+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(kind==='encar'?'2.2':'1.7')+'" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+shapes[kind]+'</svg>';
}
paths.bank='<path d="m3 8 9-5 9 5M4 9h16M6 10v8M12 10v8M18 10v8M5 20h14M3 22h18"/>';
paths.dollar='<path d="M12 3v18M17 7.5c0-2-2-3-5-3S7 5.5 7 8s2 3 5 4 5 1 5 4-2 3.5-5 3.5S7 18 7 16"/>';
paths.inspection='<path d="M9 4H6a2 2 0 0 0-2 2v14h10M9 4V2h6v4H9V4M15 4h3a2 2 0 0 1 2 2v5M8 10h6M8 14h3"/><circle cx="17" cy="16" r="3"/><path d="m19.2 18.2 2.8 2.8"/>';
function ico(n){return `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[n]||paths.home}</svg>`}
/* Menu-only Lucide drawings; see assets/licenses/lucide-menu-icons.txt. */
const snote247MenuDrawings=Object.freeze({
 dashboard:"<rect width=\"7\" height=\"7\" x=\"3\" y=\"3\" rx=\"1\" /> <rect width=\"7\" height=\"7\" x=\"14\" y=\"3\" rx=\"1\" /> <rect width=\"7\" height=\"7\" x=\"14\" y=\"14\" rx=\"1\" /> <rect width=\"7\" height=\"7\" x=\"3\" y=\"14\" rx=\"1\" />",
 buy:"<rect width=\"8\" height=\"4\" x=\"8\" y=\"2\" rx=\"1\" ry=\"1\" /> <path d=\"M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2\" /> <path d=\"M12 11h4\" /> <path d=\"M12 16h4\" /> <path d=\"M8 11h.01\" /> <path d=\"M8 16h.01\" />",
 sell:"<circle cx=\"12\" cy=\"12\" r=\"10\" /> <path d=\"m16 9-5.5 5.5L8 12\" />",
 finance:"<path d=\"M3 3v16a2 2 0 0 0 2 2h16\" /> <path d=\"m19 9-5 5-4-4-3 3\" />",
 users:"<path d=\"M18 21a8 8 0 0 0-16 0\" /> <circle cx=\"10\" cy=\"8\" r=\"5\" /> <path d=\"M22 20c0-3.37-2-6.5-4-8a5 5 0 0 0-.45-8.3\" />",
 inventoryFinance:"<path d=\"M10 18v-7\" /> <path d=\"M11.119 2.205a2 2 0 0 1 1.762 0l7.84 3.846A.5.5 0 0 1 20.5 7h-17a.5.5 0 0 1-.22-.949z\" /> <path d=\"M14 18v-7\" /> <path d=\"M18 18v-7\" /> <path d=\"M3 22h18\" /> <path d=\"M6 18v-7\" />",
 monthly:"<path d=\"M8 2v3\" /> <path d=\"M16 2v3\" /> <rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\" /> <path d=\"M3 9h18\" /> <path d=\"M8 13h.01\" /> <path d=\"M12 13h.01\" /> <path d=\"M16 13h.01\" /> <path d=\"M8 17h.01\" /> <path d=\"M12 17h.01\" /> <path d=\"M16 17h.01\" />",
 companyBuy:"<path d=\"M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z\" /> <path d=\"M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2\" /> <path d=\"M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2\" /> <path d=\"M10 6h4\" /> <path d=\"M10 10h4\" /> <path d=\"M10 14h4\" /> <path d=\"M10 18h4\" />",
 prestock:"<path d=\"M11 15h2a2 2 0 1 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 17\" /> <path d=\"m7 21 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a2 2 0 0 0-2.75-2.91l-4.2 3.9\" /> <path d=\"m2 16 6 6\" /> <circle cx=\"16\" cy=\"9\" r=\"2.9\" /> <circle cx=\"6\" cy=\"5\" r=\"3\" />",
 dealerForms:"<path d=\"M15 2h-4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8\" /> <path d=\"M16.706 2.706A2.4 2.4 0 0 0 15 2v5a1 1 0 0 0 1 1h5a2.4 2.4 0 0 0-.706-1.706z\" /> <path d=\"M5 7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 1.732-1\" />",
 settings:"<path d=\"M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915\" /> <circle cx=\"12\" cy=\"12\" r=\"3\" />"
});
function snoteMenuIcon(page,fallback='home'){
 const drawing=Object.hasOwn(snote247MenuDrawings,page)?snote247MenuDrawings[page]:Object.hasOwn(paths,fallback)?paths[fallback]:paths.home;
 return `<svg class="snote-menu-icon" data-snote-menu-icon="${esc(page)}" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${drawing}</svg>`;
}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
let cars=[
 {model:'현대 더 뉴 그랜저 2.5',plate:'123가4567',year:2022,km:'43,200',buy:2190,sell:2490,inventoryLoan:1400,status:'판매중',emoji:'🚘'},
 {model:'테슬라 모델 Y RWD',plate:'234나5678',year:2023,km:'36,665',buy:3550,sell:3990,inventoryLoan:2600,status:'판매중',emoji:'🚙'},
 {model:'기아 쏘렌토 2.2 디젤',plate:'345다6789',year:2021,km:'71,300',buy:2450,sell:2780,soldPrice:2750,soldAt:'2026-10-05',status:'판매완료',emoji:'🚗'},
 {model:'BMW 520i M 스포츠',plate:'456라7890',year:2022,km:'29,150',buy:3890,sell:4250,inventoryLoan:2900,status:'판매중',emoji:'🚘'},
 {model:'현대 아반떼 CN7 1.6',plate:'567마8901',year:2020,km:'62,400',buy:1350,sell:1580,status:'판매중',emoji:'🚙'}
];
// 차량 기본 정보는 브라우저 로컬 저장소에 유지합니다. 실사진/서류는 별도의 IndexedDB Blob으로 저장합니다.
const seedCars=cars.map((c,i)=>({...c,id:'sample-demo-'+(i+1),ownerId:'demo',inventoryLender:c.inventoryLoan?({0:'KB캐피탈',1:'JB우리금융',3:'메리츠'}[i]||''):''}));
let currentUser=null;
cars=[];
// New writes use the current namespace; only explicit local reads inspect aliases.
let snote201LocalStorage=null,snote201SessionStorage=null;
try{
 snote201LocalStorage=window.SnoteStorageCompat.createAdapter(localStorage);
 snote201SessionStorage=window.SnoteStorageCompat.createAdapter(sessionStorage);
 window.SnoteStorageCompat.installRemovalGuard({StorageClass:Storage,localStorage,sessionStorage});
}catch(_){/* The existing storage error paths remain responsible for unavailable storage. */}
function snote201CanUseLocal(){const cloud=window.zc86Cloud;return !cloud?.ready&&!cloud?.hasUser&&!cloud?.busy;}
function snote201ReadLocal(key,owner,validate){
 if(!snote201LocalStorage||!snote201CanUseLocal())return localStorage.getItem(key);
 return snote201LocalStorage.readLocal(key,{mode:'local',owner,validate});
}
const ZC_CARS_PREFIX='s-note-office-v12-cars-';
const ZC_COVER_PREFIX='s-note-office-v12-covers-';
let dealerAccounts=[];
function isAccountant(){return currentUser?.role==='accountant'}
function isSnoteAdmin(){return currentUser?.role==='admin'}
function isFinanceManager(){return isAccountant()||isSnoteAdmin()}
function isPurchaseListRoute(page=route){return page==='buy'||page==='companyBuy';}
function snotePurchaseContext(){try{return window.snoteCompanyPurchaseBridge?.context?.()||null;}catch{return null;}}
function snoteCanCompanyPurchase(){return snotePurchaseContext()?.canCompany===true;}
function snotePurchaseCarVisible(car){const context=snotePurchaseContext();if(!context?.ready)return false;return isAccountant()?context.canRead&&window.snoteCompanyPurchaseBridge?.carAllowed?.(car)===true:route==='companyBuy'?context.canCompany&&window.snoteCompanyPurchaseBridge?.carAllowed?.(car)===true:car.ownerId===context.ownerAlias;}
let snotePurchaseNavigationScope=null;
window.snoteResetPurchaseScope=()=>{snotePurchaseNavigationScope=null;window.snoteResetCompanyPurchase?.();if(isPurchaseListRoute()){for(const id of ['list-table','list-mobile','list-pagination'])$(id)?.replaceChildren();}};
function canManageCar(c){return !!currentUser&&!!c&&(isSnoteAdmin()?true:isAccountant()?window.snoteCompanyPurchaseBridge?.carAllowed?.(c)===true:c.ownerId===currentUser.username)}
function carsStoreKey(username=currentUser?.username||'unauthenticated'){return ZC_CARS_PREFIX+username}
function normalizedCars(records,owner){return records.map(c=>SnoteMoney.car(c)).map(c=>({...c,ownerId:c.ownerId||owner,status:(c.status==='매입진행'||c.status==='수리중')?'판매중':c.status,repairItems:normalizeRepairItems(c),...(Object.hasOwn(c,'inventoryLoan')?{inventoryLoan:Number.isFinite(Number(c.inventoryLoan))&&Number(c.inventoryLoan)>=0?Number(c.inventoryLoan):0}:{}),inventoryLender:typeof c.inventoryLender==='string'&&c.inventoryLender.length<=45?c.inventoryLender:''}))}
function dealerCars(username){try{if(window.zc86Cloud?.ready&&window.zc86Cloud?.readOwnerCars)return window.zc86Cloud.readOwnerCars(username);const raw=snote201ReadLocal(carsStoreKey(username),username,value=>Array.isArray(JSON.parse(value)));const parsed=raw===null?null:JSON.parse(raw);return normalizedCars((Array.isArray(parsed)?parsed:(username==='demo'?seedCars.map(x=>({...x})):[])).map(c=>c&&typeof c==='object'?{...c,ownerId:username}:c),username)}catch(_){return username==='demo'?normalizedCars(seedCars.map(x=>({...x})),'demo'):[]}}
function loadCarsForUser(){
 if(!currentUser){cars=[];return}
 if(!isFinanceManager()){cars=dealerCars(currentUser.username);zc182OverlayFinance();window.snote206VehicleCalendarLoaded?.();return}
 // The hosted app must never mix sample/demo keys with live dealership data.
 const cloudMembers=(typeof window.zc86Cloud!=='undefined' && window.zc86Cloud?.membersAliases?.())||null;
 const owners=new Set(cloudMembers||dealerAccounts.filter(a=>a.role!=='accountant').map(a=>a.username));
 if(!cloudMembers&&snote201CanUseLocal()){for(let i=0;i<localStorage.length;i++){const item=window.SnoteStorageCompat.describe(localStorage.key(i));if(item?.kind==='personal'&&item.dataset==='cars')owners.add(item.owner);}owners.add('demo');}
 if(isSnoteAdmin())owners.add(currentUser.username);
 cars=[...owners].flatMap(owner=>dealerCars(owner));zc182OverlayFinance();window.snote206VehicleCalendarLoaded?.();
}
// Only an existing unacknowledged detail write can restore its exact original sale facts.
const snote184SaleRestores=new WeakMap();
function snote184SaleFacts(car){return JSON.stringify([String(car.id),car.status,car.purchaseAt,car.soldAt,car.soldPrice]);}
// A save replaces the owner's whole list. Guard even untouched rows against
// stale caches, while distinguishing a missing key, null, blank and zero.
function snotePurchaseTaxFacts(car){
 return JSON.stringify([Object.hasOwn(car.costs||{},'acquisitionTax'),car.costs?.acquisitionTax,car.inventoryAcquisitionTax]);
}
function persistCars(ownerId=null,restore=null,taxCorrection=null){
 if(!currentUser||isAccountant())return false;
 try{
  // An admin may edit another dealer's vehicle. Persist ONLY the selected owner's record,
  // rather than replacing every dealer's snapshot (which would erase other dealers' work).
  const owner=isSnoteAdmin()?(ownerId||currentUser.username):currentUser.username;
  const rows=isSnoteAdmin()?cars.filter(c=>c.ownerId===owner):cars;
  const previous=JSON.parse(snote201ReadLocal(carsStoreKey(owner),owner,value=>Array.isArray(JSON.parse(value)))||'[]');
  let baseline=Array.isArray(previous)?previous.map(SnoteMoney.car):[];
  const rollback=restore&&snote184SaleRestores.get(restore);
  const previousRows=new Map(baseline.map(row=>[String(row.id),row]));
  for(const row of rows){
   const prior=previousRows.get(String(row.id));
   if(!prior)continue;
   const before=snotePurchaseTaxFacts(prior),after=snotePurchaseTaxFacts(row);
   if(before===after)continue;
   if(row===taxCorrection?.car&&taxCorrection.before===before&&taxCorrection.after===after)continue;
   if(rollback&&restore===snoteVehicleUnconfirmedWrite&&snoteVehicleSameView(restore.context)&&row===restore.context.car&&rollback.submittedTax===before&&snotePurchaseTaxFacts(rollback.original)===after)continue;
   return false;
  }
  if(rollback&&restore===snoteVehicleUnconfirmedWrite&&snoteVehicleSameView(restore.context)&&rows.includes(restore.context.car)&&snote184SaleFacts(restore.context.car)===rollback.facts){
   baseline=baseline.map(row=>String(row.id)===String(rollback.original.id)?rollback.original:row);
  }
  SnoteSaleValidation.changes(baseline,rows);
  if(globalThis.SnoteSaleRegistrationModel){const prior=rollback?new Map(baseline.map(row=>[String(row.id),row])):previousRows;for(const row of rows){const prepared=SnoteSaleRegistrationModel.prepare(prior.get(String(row.id)),row);if(Object.hasOwn(prepared,'saleRegistrationIncome'))row.saleRegistrationIncome=prepared.saleRegistrationIncome;else delete row.saleRegistrationIncome;}}
  localStorage.setItem(carsStoreKey(owner),JSON.stringify(rows.map(SnoteMoney.storeCar)));
  return true;
 }catch(_){return false}
}
function dealerLabel(c){
 const verified=window.zc86Cloud?.ownerLabel?.(c.ownerId);if(verified)return verified;
 const account=dealerAccounts.find(a=>a.username===c.ownerId);
 return account?.name||((c.ownerId&&typeof window.zc86Cloud!=='undefined'&&window.zc86Cloud)?'담당 딜러':'담당자 미지정');
}
function accountantFilter(){return isFinanceManager()?($('accountant-dealer-filter')?.value||'all'):'all'}
function handleAccountantDealerFilter(){renderCars();if(['finance','inventoryFinance'].includes(route))buildAlt();}
function renderAccountantBar(){const bar=$('accountant-bar');if(!bar)return;bar.hidden=!isFinanceManager()||(['settings','recycle','dashboard','contractOffice','contractArchive','dealerForms','companyListings','monthly'].includes(route)||snote239AccountantPage(route))||route==='buy'&&!isAccountant()||route==='finance'&&!isAccountant();if(!isFinanceManager())return;
 const select=$('accountant-dealer-filter'),prior=select.value||'all';
 const scopedCars=route==='companyBuy'?cars.filter(snotePurchaseCarVisible):cars,owners=[...new Set(scopedCars.map(c=>c.ownerId))].filter(Boolean).sort();
 const ownerOptions='<option value="all">전체 딜러</option>'+owners.map(id=>`<option value="${esc(id)}">${esc(dealerLabel({ownerId:id}))}</option>`).join('');
 if(select.innerHTML!==ownerOptions)select.innerHTML=ownerOptions;
 select.value=owners.includes(prior)?prior:'all';
 const inv=scopedCars.filter(c=>c.status!=='판매완료').length,sold=scopedCars.length-inv;
 const overview=`<div class="acct-mini">전체 차량<strong>${scopedCars.length}대</strong></div><div class="acct-mini">매입보유차량<strong>${inv}대</strong></div><div class="acct-mini">판매완료<strong>${sold}대</strong></div>`;if($('accountant-overview').innerHTML!==overview)$('accountant-overview').innerHTML=overview;
}
async function refreshAccountantWorkspace(){if(!isAccountant())return;if(window.zc86Cloud?.ready){window.snoteRefreshCompanyPurchase?.();return;}dealerAccounts=await getAllAccounts();loadCarsForUser();loadCovers();if(fileDB)await refreshMedia();renderAccountantBar();buildStats();navigate(route);toast('모든 딜러 차량 정보를 다시 불러왔습니다.')}

// 색상 이름과 길쭉한 컬러바를 함께 표시합니다. 기존 v1.5 색상 값도 유지합니다.
const COLOR_OPTIONS=[
 ['','색상 선택','#f0f3f7','선택'],
 ['검정색','블랙 · 기본 검정','#141619','무채색'],
 ['펄 블랙','펄 블랙 · 은은한 광택','linear-gradient(135deg,#05070c,#343d4b,#0c111b)','무채색'],
 ['매트 블랙','매트 블랙 · 무광','#262729','무채색'],
 ['흰색','화이트 · 순백색','#ffffff','무채색'],
 ['진주색','펄 화이트 · 진주광택','linear-gradient(120deg,#e8e6df,#ffffff,#dcdfe5)','무채색'],
 ['크림 화이트','크림 화이트 · 따뜻한 흰색','#f5f0df','무채색'],
 ['아이보리','아이보리 · 연한 노란빛','#e7ddc4','무채색'],
 ['은색','실버 · 일반 은색','linear-gradient(120deg,#919aa6,#dfe3e7,#9ba5b0)','그레이 · 실버'],
 ['밝은 은색','라이트 실버 · 밝은 은색','linear-gradient(120deg,#c1c9d0,#f1f3f5,#bcc4cb)','그레이 · 실버'],
 ['다크 실버','다크 실버 · 진한 은색','linear-gradient(120deg,#68727d,#aab3bb,#626d78)','그레이 · 실버'],
 ['회색','그레이 · 중간 회색','#9196a0','그레이 · 실버'],
 ['라이트 그레이','라이트 그레이 · 밝은 회색','#c7ccd3','그레이 · 실버'],
 ['쥐색','다크 그레이 · 쥐색','#4c535c','그레이 · 실버'],
 ['차콜 그레이','차콜 그레이 · 진회색','#303944','그레이 · 실버'],
 ['매트 그레이','매트 그레이 · 무광 회색','#73777a','그레이 · 실버'],
 ['파란색','블루 · 선명한 파랑','#347dcc','블루 계열'],
 ['하늘색','스카이 블루 · 연한 파랑','#9ac9e6','블루 계열'],
 ['남색','네이비 · 진한 남색','#1a3154','블루 계열'],
 ['딥 블루','딥 블루 · 진한 청색','#144678','블루 계열'],
 ['청록색','틸 블루 · 청록','#2c828d','블루 계열'],
 ['빨간색','레드 · 기본 빨강','#db4145','레드 · 핑크'],
 ['와인색','버건디 · 와인색','#702c43','레드 · 핑크'],
 ['다크 레드','다크 레드 · 진한 빨강','#9b2934','레드 · 핑크'],
 ['핑크색','핑크 · 연한 분홍','#de91b0','레드 · 핑크'],
 ['갈색','브라운 · 기본 갈색','#795440','브라운 · 베이지'],
 ['다크 브라운','다크 브라운 · 진갈색','#4b3227','브라운 · 베이지'],
 ['베이지색','베이지 · 밝은 모래색','#d3bf9c','브라운 · 베이지'],
 ['샴페인 골드','샴페인 골드 · 연한 금색','#d4bf8d','브라운 · 베이지'],
 ['금색','골드 · 금색','#b9974d','브라운 · 베이지'],
 ['노란색','옐로우 · 선명한 노랑','#f3c927','기타 유채색'],
 ['주황색','오렌지 · 주황','#e88438','기타 유채색'],
 ['초록색','그린 · 녹색','#35865b','기타 유채색'],
 ['카키색','카키 · 짙은 올리브','#747a4a','기타 유채색'],
 ['민트색','민트 · 연녹색','#9bd8c7','기타 유채색'],
 ['보라색','퍼플 · 보라','#8256a8','기타 유채색'],
 ['기타','기타 색상','#cbd2de','기타 유채색']
];
function colorItem(value){return COLOR_OPTIONS.find(x=>x[0]===value)||[value,value+' · 기존 저장된 색상','#cbd2de','기타'];}
const DETAIL_COLOR_OPTIONS=[
 ['','미지정','#eef1f5'],['흰색','흰색','#fff'],['검정색','검정','#141619'],['회색','회색','#9196a0'],
 ['은색','은색','linear-gradient(120deg,#919aa6,#e6eaee,#9ba5b0)'],['빨간색','빨강','#db4145'],['파란색','파랑','#347dcc'],
 ['남색','남색','#1a3154'],['초록색','초록','#35865b'],['갈색','갈색','#795440'],['베이지색','베이지','#d3bf9c'],
 ['노란색','노랑','#f3c927'],['주황색','주황','#e88438']
];
function detailColorOptions(selected=$('detail-color')?.value||''){
 return DETAIL_COLOR_OPTIONS.some(item=>item[0]===selected)?DETAIL_COLOR_OPTIONS:
  [...DETAIL_COLOR_OPTIONS,[selected,selected,colorItem(selected)[2],true]];
}
function buildColorMenu(prefix){
 const menu=$(prefix+'-color-menu');if(!menu)return;
 if(prefix==='detail'){
  menu.innerHTML=detailColorOptions().map(([value,label,color,current])=>`<button type="button" role="option" class="color-choice detail-color-choice${current?' detail-color-current':''}" data-value="${esc(value)}" aria-label="${esc(label)}${current?' · 현재 저장된 색상':''}" aria-selected="false" tabindex="-1" onclick="chooseColor('detail',this.dataset.value)"><span class="color-bar" style="background:${color}" aria-hidden="true">${value?'':'–'}</span><span class="detail-color-label">${esc(label)}</span>${current?'<small>현재 색상</small>':''}</button>`).join('');
  return;
 }
 let previous='';menu.innerHTML=COLOR_OPTIONS.map(([val,label,color,group])=>{
  const heading=group!==previous?`<div class="color-menu-heading">${esc(group)}</div>`:'';previous=group;
  return heading+`<button type="button" role="option" class="color-choice" data-value="${esc(val)}" aria-selected="false" onclick="chooseColor('${prefix}',this.dataset.value)"><span class="color-bar" style="background:${color}"></span><span>${esc(label)}</span><span class="color-check">✓</span></button>`;
 }).join('');
}
function setupColorSelect(prefix,selected=''){
 const el=$(prefix+'-color');if(!el)return;
 const options=prefix==='detail'?detailColorOptions(selected):COLOR_OPTIONS;
 el.innerHTML=options.map(([val,label])=>`<option value="${esc(val)}">${esc(label)}</option>`).join('');
 if(selected&&!options.some(v=>v[0]===selected))el.insertAdjacentHTML('beforeend',`<option value="${esc(selected)}">${esc(selected)} (기존 입력)</option>`);
 el.value=selected||'';buildColorMenu(prefix);updateColorSwatch(prefix);
}
function updateColorSwatch(prefix){
 const select=$(prefix+'-color'),bar=$(prefix+'-color-swatch'),caption=$(prefix+'-color-caption');if(!select||!bar)return;
 const item=prefix==='detail'?detailColorOptions().find(value=>value[0]===select.value):colorItem(select.value);bar.style.background=item[2];caption.textContent=item[1];
 if(prefix==='detail'){bar.textContent=select.value?'':'–';const trigger=$('detail-color-trigger');trigger.setAttribute('aria-label','현재 색상: '+item[1]+'. 색상 선택');trigger.title=item[1];}
 const menu=$(prefix+'-color-menu');if(menu)menu.querySelectorAll('.color-choice').forEach(btn=>{const selected=btn.dataset.value===select.value;btn.setAttribute('aria-selected',selected?'true':'false');if(prefix==='detail')btn.tabIndex=selected?0:-1;});
}
function closeColorPickers(){for(const prefix of ['new','detail']){const picker=$(prefix+'-color-picker'),trigger=$(prefix+'-color-trigger');if(picker)picker.classList.remove('expanded');if(trigger)trigger.setAttribute('aria-expanded','false')}}
function positionDetailColorPalette(){
 const menu=$('detail-color-menu'),trigger=$('detail-color-trigger');if(!menu||!trigger)return;
 menu.style.left='0';menu.style.top='calc(100% + 8px)';menu.style.bottom='auto';menu.style.maxHeight='';
 const modal=trigger.closest('.vehicle-modal'),clip=modal?.getBoundingClientRect(),width=window.innerWidth,height=window.innerHeight;
 const left=Math.max(16,clip?clip.left+modal.clientLeft+8:16),right=Math.min(width-16,clip?clip.left+modal.clientLeft+modal.clientWidth-8:width-16);
 const top=Math.max(16,clip?clip.top+modal.clientTop+8:16),bottom=Math.min(height-16,clip?clip.top+modal.clientTop+modal.clientHeight-8:height-16);
 menu.style.width=Math.max(0,Math.min(292,right-left))+'px';menu.style.maxWidth=menu.style.width;
 const box=menu.getBoundingClientRect(),button=trigger.getBoundingClientRect(),below=bottom-button.bottom-8,above=button.top-top-8,flip=box.height>below&&above>below;
 menu.style.left=Math.max(left-box.left,Math.min(0,right-box.right))+'px';
 menu.style.maxHeight=Math.max(0,Math.min(332,flip?above:below))+'px';
 if(flip){menu.style.top='auto';menu.style.bottom='calc(100% + 8px)';}
}
function toggleColorPicker(prefix){const picker=$(prefix+'-color-picker'),wasOpen=picker?.classList.contains('expanded');closeColorPickers();if(picker&&!wasOpen){picker.classList.add('expanded');$(prefix+'-color-trigger').setAttribute('aria-expanded','true');if(prefix==='detail'){positionDetailColorPalette();($('detail-color-menu').querySelector('[aria-selected="true"]')||$('detail-color-menu').querySelector('[role="option"]'))?.focus();}}}
function chooseColor(prefix,value){const select=$(prefix+'-color');if(!select)return;if(prefix==='detail'&&!detailColorOptions().some(item=>item[0]===value))return;const changed=select.value!==value;select.value=value;if(prefix==='detail')setupColorSelect(prefix,value);else updateColorSwatch(prefix);closeColorPickers();$(prefix+'-color-trigger').focus();if(prefix==='detail'&&changed){select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}));}}
document.addEventListener('click',event=>{if(!event.target.closest('.color-picker'))closeColorPickers()});
document.addEventListener('keydown',event=>{if(window.SnoteMessages?.active())return;
 const picker=$('detail-color-picker'),trigger=$('detail-color-trigger'),menu=$('detail-color-menu');if(!picker||!trigger||!menu)return;
 const open=picker.classList.contains('expanded'),target=event.target;
 if(open&&event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();closeColorPickers();trigger.focus();return;}
 if(target===trigger&&['ArrowDown','ArrowUp','Home','End'].includes(event.key)){
  event.preventDefault();if(!open)toggleColorPicker('detail');
  const options=[...menu.querySelectorAll('[role="option"]')];
  (event.key==='Home'?options[0]:event.key==='End'?options.at(-1):menu.querySelector('[aria-selected="true"]')||options[0])?.focus();return;
 }
 if(!open||!menu.contains(target)||!['ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
 event.preventDefault();const options=[...menu.querySelectorAll('[role="option"]')],at=options.indexOf(target);
 const next=event.key==='Home'?0:event.key==='End'?options.length-1:(at+(['ArrowUp','ArrowLeft'].includes(event.key)?-1:1)+options.length)%options.length;
 options[next]?.focus();
},true);
document.addEventListener('focusin',event=>{const picker=$('detail-color-picker');if(picker?.classList.contains('expanded')&&!picker.contains(event.target))closeColorPickers();});
window.addEventListener('resize',()=>{if($('detail-color-picker')?.classList.contains('expanded'))closeColorPickers();});
function stripMileage(value){return String(value??'').replace(/[^0-9]/g,'').slice(0,7)}
function parseMileage(value){return Number(stripMileage(value)||0)}
function formatMileageInput(input){
 const old=input.value,point=input.selectionStart??old.length;
 const digitsBefore=old.slice(0,point).replace(/[^0-9]/g,'').length;
 const digits=stripMileage(old);input.value=digits?Number(digits).toLocaleString('en-US'):'';
 let pos=0,passed=0;while(pos<input.value.length&&passed<digitsBefore){if(/[0-9]/.test(input.value[pos]))passed++;pos++}
 try{input.setSelectionRange(pos,pos)}catch(_){}
}
function snotePurchaseDay(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date());}
function todayLocal(){let d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
function salePrice(c){return c.status==='판매완료'&&Number.isFinite(Number(c.soldPrice))&&c.soldPrice!==undefined&&c.soldPrice!==null&&c.soldPrice!==''?Number(c.soldPrice):Number(c.sell||0)}
function formatKm(value){return num(Number(String(value??0).replaceAll(',',''))||0)}
const pages={dashboard:{title:'대시보드',head:'대시보드',sub:'',eyebrow:'OVERVIEW',icon:'home'},contractOffice:{title:'업무',head:'업무',sub:'',eyebrow:'DOCUMENT OFFICE',icon:'document'},contractArchive:{title:'서류함',head:'서류함',sub:'',eyebrow:'DOCUMENT ARCHIVE',icon:'document'},buy:{title:'매입 관리',head:'차량 매입 관리',sub:'',eyebrow:'PURCHASE',icon:'purchase'},sell:{title:'판매 완료',head:'판매 완료 차량',sub:'',eyebrow:'SOLD VEHICLES',icon:'sold'},companyBuy:{title:'상사 매입',head:'상사 매입 관리',sub:'',eyebrow:'COMPANY PURCHASE',icon:'purchase'},prestock:{title:'선재고 관리',head:'선재고 관리',sub:'선재고 지급·상환 내역과 잔액을 관리합니다.',eyebrow:'PRESTOCK LEDGER',icon:'wallet'},inventoryFinance:{title:'재고금융 관리',head:'재고금융 관리',sub:'보유 차량의 재고대출금과 금융사를 통합 조회합니다.',eyebrow:'INVENTORY FINANCE',icon:'loan'},monthly:{title:'월정산',head:'월별 결산표',sub:'딜러별 수수료와 운영비, 통장 잔액·재고금융·미수금을 월별로 정리합니다.',eyebrow:'MONTHLY ACCOUNTING',icon:'calendar'},finance:{title:'수익 · 정산',head:'수익 및 정산',sub:'재고 및 판매 실적, 이번달 수익 리포트와 차량별 손익을 확인합니다.',eyebrow:'FINANCE',icon:'profit'},users:{title:'고객 관리',head:'고객 관리',sub:'매입·판매 고객 이력을 관리합니다.',eyebrow:'CUSTOMERS',icon:'customers'},dealerLookup:{title:'통합 조회',head:'통합 조회',sub:'',eyebrow:'VEHICLE LOOKUP',icon:'search'},dealerForms:{title:'양식지함',head:'양식지함',sub:'상사 공용 양식을 확인하고 다운로드·인쇄하세요.',eyebrow:'FORMS',icon:'document'},companyListings:{title:'상사 매물',head:'상사 매물',sub:'',eyebrow:'COMPANY LISTINGS',icon:'cars'},recycle:{title:'휴지통',head:'휴지통',sub:'',eyebrow:'RECYCLE BIN',icon:'recycle'},vehicleInspection:{title:'차량 검수 도우미',head:'차량 검수 도우미',sub:'',eyebrow:'VEHICLE INSPECTION',icon:'inspection'},settings:{title:'설정.휴지통',head:'설정',sub:'직원 계정, 차량 모델 데이터, 업무 접근 권한을 관리합니다.',eyebrow:'SETTINGS',icon:'settings'}};
pages.acctFinance={title:'매입금액 현황',head:'매입금액 현황',sub:'상사 전체 차량의 매입·대출 현황을 조회합니다.',eyebrow:'ACCOUNTING',icon:'loan'};
const snote239AccountantPages=Object.freeze({acctOperations:['운영 서류함','document'],acctScanner:['스캐너','document'],acctBank:['은행','wallet'],acctTax:['세무자료 관리','document'],acctLookup:['조회','search'],acctDealerIncome:['직원 사업소득','profit'],acctCustomers:['고객','customers'],acctInfo:['정보','customers'],acctAccounts:['계좌','wallet'],acctPhones:['전화번호','customers'],acctStaff:['직원','customers']});
for(const [id,[title,icon]] of Object.entries(snote239AccountantPages))pages[id]={title,head:title,sub:'',eyebrow:'ACCOUNTING',icon};
pages.acctInfo.sub='계좌 · 전화번호 · 직원';
const snote240InformationTabs=Object.freeze(['accounts','contacts','staff']);
const snote240LegacyInformationTabs=Object.freeze({acctAccounts:'accounts',acctPhones:'contacts',acctStaff:'staff'});
let snote240InformationTab='accounts',snote240InformationIntent=0,snote240InformationPreparedTab=null;
function snote239AccountantPage(page){return Object.hasOwn(snote239AccountantPages,page);}
function snote240InformationOptions(){
 const actor=currentUser;
 return {tab:snote240InformationTab,prepared:snote240InformationPreparedTab===snote240InformationTab,context:()=>window.snoteAccountantInformationBridge?.context?.()||null,current:context=>window.snoteAccountantInformationBridge?.current?.(context)===true,
  createStore:onChange=>window.snoteCreateAccountantInformationStore?.({onChange,version:2}),staff:()=>window.snoteAccountantDirectoryBridge?.snapshot?.()||{ready:false,members:[]},
  confirm:message=>window.snoteConfirm(message,{isCurrent:()=>currentUser===actor&&route==='acctInfo'}),
  onTab:tab=>{if(currentUser!==actor||route!=='acctInfo'||!snote240InformationTabs.includes(tab))return false;snote240InformationTab=tab;snoteWriteWorkspaceHistory('acctInfo','replace');return true;}};
}
function snote240MountInformation(){
 const host=$('alt-content');
 if(window.SnoteAccountantInformation){window.SnoteAccountantInformation.mount(host,snote240InformationOptions());snote240InformationPreparedTab=null;return;}
 const intent=++snote240InformationIntent,actor=currentUser;host.textContent='정보를 준비하고 있습니다.';
 void window.SnoteFeatures.load('information').then(()=>{if(intent===snote240InformationIntent&&currentUser===actor&&route==='acctInfo'&&host===$('alt-content'))snote239MountAccountantPage();}).catch(()=>{
  if(intent!==snote240InformationIntent||currentUser!==actor||route!=='acctInfo'||host!==$('alt-content'))return;
  const message=document.createElement('p'),retry=document.createElement('button');message.textContent='정보 화면을 불러오지 못했습니다.';retry.type='button';retry.className='btn-ghost';retry.textContent='다시 불러오기';retry.onclick=()=>{if(currentUser===actor&&route==='acctInfo')snote240MountInformation();};host.replaceChildren(message,retry);
 });
}
let snote244BusinessIntent=0;
let snote247ScannerIntent=0;
function snote247MountScanner(){
 const host=$('alt-content'),actor=currentUser,intent=++snote247ScannerIntent;
 if(window.SnoteScanner){window.SnoteScanner.mount(host,{bridge:window.snoteScannerBridge,confirm:(message,options)=>window.snoteConfirm(message,options)});return;}
 host.textContent='스캐너 화면을 준비하고 있습니다.';
 void window.SnoteFeatures.load('scanner').then(()=>{if(intent===snote247ScannerIntent&&currentUser===actor&&route==='acctScanner'&&host===$('alt-content'))snote247MountScanner();}).catch(()=>{
  if(intent!==snote247ScannerIntent||currentUser!==actor||route!=='acctScanner')return;
  const message=document.createElement('p'),retry=document.createElement('button');message.textContent='스캐너 화면을 불러오지 못했습니다.';retry.type='button';retry.className='btn-ghost';retry.textContent='다시 시도';retry.onclick=()=>{if(currentUser===actor&&route==='acctScanner')snote247MountScanner();};host.replaceChildren(message,retry);
 });
}
function snote244MountBusiness(){
 const host=$('alt-content'),actor=currentUser,page=route,intent=++snote244BusinessIntent;
 if(window.SnoteAccountantBusinessPages){window.SnoteAccountantBusinessPages.mount(host,{page,bridge:window.snoteAccountantBusinessBridge});return;}
 host.textContent='자료를 준비하고 있습니다.';
 void window.SnoteFeatures.load('accountantBusiness').then(()=>{if(intent===snote244BusinessIntent&&currentUser===actor&&route===page&&host===$('alt-content'))snote244MountBusiness();}).catch(()=>{
  if(intent!==snote244BusinessIntent||currentUser!==actor||route!==page)return;
  const message=document.createElement('p'),retry=document.createElement('button');message.textContent='자료를 불러오지 못했습니다.';retry.type='button';retry.textContent='다시 불러오기';retry.className='btn-ghost';retry.onclick=snote244MountBusiness;host.replaceChildren(message,retry);
 });
}
let snote389TaxIntent=0;
function snote389MountTax(){
 const host=$('alt-content'),actor=currentUser,intent=++snote389TaxIntent;
 const options={bridge:window.snoteAccountantBusinessBridge,confirm:(message,settings)=>window.snoteConfirm(message,settings)};
 if(window.SnoteTaxMaterials&&window.SnoteTaxMaterialsModel){window.SnoteTaxMaterials.mount(host,options);return;}
 host.textContent='세무자료 화면을 준비하고 있습니다.';
 void window.SnoteFeatures.load('taxMaterials').then(()=>{if(intent===snote389TaxIntent&&currentUser===actor&&route==='acctTax'&&host===$('alt-content'))snote389MountTax();}).catch(()=>{
  if(intent!==snote389TaxIntent||currentUser!==actor||route!=='acctTax')return;
  const message=document.createElement('p'),retry=document.createElement('button');message.textContent='세무자료 화면을 불러오지 못했습니다.';retry.type='button';retry.className='btn-ghost';retry.textContent='다시 시도';retry.onclick=()=>{if(currentUser===actor&&route==='acctTax')snote389MountTax();};host.replaceChildren(message,retry);
 });
}
function snote239PageLabel(page){return isAccountant()?({contractArchive:'차량서류',contractOffice:'양식지',buy:'매입·매도',sell:'매입·매도',acctCustomers:'매입·매도',inventoryFinance:'재고금융',prestock:'재고금융',monthly:'운영 정산'}[page]||pages[page]?.title):pages[page]?.title;}
function snote239RenderAccountantTabs(){
 const host=$('snote-accountant-section-tabs');if(!host)return;
 if(!isAccountant()||!window.SnoteAccountantNavigation){host.hidden=true;host.replaceChildren();return;}
 window.SnoteAccountantNavigation.renderTabs(host,{route,navigate:page=>navigate(page)});
}
function snote239MountAccountantPage(){
 if(!snote239AccountantPage(route))return false;
 if(!isAccountant()){$('alt-content').replaceChildren();return false;}
 $('alt-title').style.display='none';$('alt-copy').style.display='none';
 if(route==='acctInfo'){snote240MountInformation();return true;}
 if(route==='acctScanner'){snote247MountScanner();return true;}
 if(['acctCustomers','acctDealerIncome','acctOperations'].includes(route)){snote244MountBusiness();return true;}
 if(route==='acctTax'){snote389MountTax();return true;}
 const directory=window.snoteAccountantDirectoryBridge?.snapshot?.()||{ready:false,members:[]};
 if(window.SnoteAccountantNavigation)window.SnoteAccountantNavigation.mountPage($('alt-content'),route,{members:directory.members,ready:directory.ready,navigate:page=>navigate(page)});
 else $('alt-content').textContent='화면을 준비하고 있습니다.';
 return true;
}
function snote239ResetAccountantWorkspace(){
 snote247ScannerIntent++;
 if(window.SnoteScanner)window.SnoteScanner.reset({type:'snote:auth-reset'});
 else try{for(const key of Object.keys(sessionStorage))if(key.startsWith('snote:scanner-session:v1:'))sessionStorage.removeItem(key);}catch{}
 snote244BusinessIntent++;window.SnoteAccountantBusinessPages?.reset();
 snote389TaxIntent++;window.SnoteTaxMaterials?.reset();
 snote240InformationIntent++;snote240InformationTab='accounts';snote240InformationPreparedTab=null;window.snoteResetAccountantInformation?.();
 window.SnoteAccountantInformation?.reset();
 window.SnoteAccountantNavigation?.reset();
 const host=$('alt-content');if(host?.querySelector('[data-accountant-page]'))host.replaceChildren();
 const tabs=$('snote-accountant-section-tabs');if(tabs){tabs.hidden=true;tabs.replaceChildren();}
}
window.addEventListener('snote:accountant-navigation-ready',()=>{if(!isAccountant())return;buildMenus();snote239RenderAccountantTabs();snote239MountAccountantPage();});
for(const eventName of ['snote:company-cars-ready','snote:workspace-order-context','snote:scheduler-context-changed'])window.addEventListener(eventName,()=>{snote239MountAccountantPage();snote239RenderAccountantTabs();});
window.addEventListener('snote:auth-reset',snote239ResetAccountantWorkspace);
let route='buy';
let snoteWorkspaceSalesReady=false;
function snoteRefreshSalesOverview(){window.dispatchEvent(new Event('snote:sales-data-changed'));}

/* Purchase history uses the same verified owner scope as the inventory list. */
function snotePurchaseOverviewContext(){
 if(!currentUser||route!=='buy')return null;
 const scope=snotePurchaseContext();
 if(!scope||typeof scope.key!=='string'||!scope.key||scope.ownerAlias!==currentUser.username)return null;
 return {key:JSON.stringify([scope.key,currentUser.username,snoteNavigationSession]),month:snote226CurrentSalesMonth(),loading:!snoteWorkspaceSalesReady||scope.ready!==true||isAccountant()&&window.snoteCompanyPurchaseIsReady?.()!==true};
}
window.snotePurchaseOverviewBridge={
 snapshot(){const context=snotePurchaseOverviewContext();if(!context)return null;return {...context,cars:context.loading?[]:cars.filter(car=>isAccountant()?window.snoteCompanyPurchaseBridge?.carAllowed?.(car)===true:car?.ownerId===currentUser.username).map(car=>({purchaseAt:car.purchaseAt}))};},
 current(key){const context=snotePurchaseOverviewContext();return !!context&&!context.loading&&context.key===key;}
};

/* Only verified own records enter the dashboard; the existing finance gate protects its values. */
let snoteHomeDashboardGrantKey=null;
function snoteHomeDashboardContext(){
 if(!currentUser||route!=='dashboard')return null;
 const scope=snotePurchaseContext();if(!scope||typeof scope.key!=='string'||!scope.key||scope.ownerAlias!==currentUser.username)return null;
 const dayParts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()),day=['year','month','day'].map(type=>dayParts.find(part=>part.type===type).value).join('-');
 if(isAccountant()){
  if(scope.role!=='accountant'||!scope.canRead||window.snoteCompanyPurchaseBridge?.current?.(scope)!==true)return null;
  return {key:JSON.stringify([scope.key,currentUser.username,snoteNavigationSession,day,'accountant']),mode:'accountant',month:day.slice(0,7),loading:!snoteWorkspaceSalesReady||scope.ready!==true||window.snoteCompanyPurchaseIsReady?.()!==true,locked:false};
 }
 const locked=snoteFinanceLockEnabled()&&(!zcDashboardUnlocked||snoteHomeDashboardGrantKey!==scope.key);
 return {key:JSON.stringify([scope.key,currentUser.username,snoteNavigationSession,day,locked]),month:day.slice(0,7),loading:!snoteWorkspaceSalesReady||scope.ready!==true,locked};
}
function snoteHomeDashboardPhoto(car){
 const photo=coverPhoto(car),raw=photo?.thumbnailUrl||photo?.url||fallbackImage(car)?.src||'';if(typeof raw!=='string'||raw.length>2097152)return '';
 try{const url=new URL(raw,location.href);return ['https:','blob:'].includes(url.protocol)||/^data:image\/(?:png|jpe?g|webp|gif|svg\+xml)[;,]/i.test(raw)?url.href:'';}catch{return '';}
}
window.snoteHomeDashboardBridge={
 snapshot(){
  const context=snoteHomeDashboardContext();if(!context)return null;
  if(context.mode==='accountant'){
   const rows=context.loading?null:cars.filter(car=>window.snoteCompanyPurchaseBridge?.carAllowed?.(car)===true);
   const inventory=rows?.filter(car=>car.status!=='판매완료'),sum=values=>{let total=0;for(const value of values){if(!Number.isSafeInteger(value)||value<0||!Number.isSafeInteger(total+value))return null;total+=value;}return total;};
   const months=[-2,-1,0].map(delta=>window.SnoteSalesOverviewModel?.shiftMonth(context.month,delta));
   const workSummary=rows?{totalCount:rows.length,inventoryCount:inventory.length,contractCount:rows.filter(car=>car.status==='계약중').length,
    inventoryBuyAmount:sum(inventory.map(car=>typeof car.buy==='number'?car.buy:typeof car.buy==='string'&&car.buy.trim()?Number(car.buy):null)),monthPurchaseCount:rows.filter(car=>snotePurchaseDateSortKey(car.purchaseAt).slice(0,7)===context.month).length,
    monthSaleCount:rows.filter(car=>car.status==='판매완료'&&snotePurchaseDateSortKey(car.soldAt).slice(0,7)===context.month).length,
    series:months.every(Boolean)?months.map(month=>({month,purchases:rows.filter(car=>snotePurchaseDateSortKey(car.purchaseAt).slice(0,7)===month).length,sales:rows.filter(car=>car.status==='판매완료'&&snotePurchaseDateSortKey(car.soldAt).slice(0,7)===month).length})):null}:null;
   if(rows)window.snoteEnsureInventoryFinanceAggregate?.();
   const finance=rows?window.snoteInventoryFinanceAggregate?.():null,scope=snotePurchaseContext();
   const financeSummary=finance?.ready===true&&finance.companyId===scope?.companyId?{limit:finance.limit,used:finance.used,lenders:finance.lenders??null}:{limit:null,used:null,lenders:null};
   return {...context,rows:[],hideMargin:true,workSummary,financeSummary,workflow:window.snoteHomePrioritySources?.(context)};
  }
  const rows=context.loading||context.locked?[]:cars.filter(car=>car?.ownerId===currentUser.username).map(car=>({id:String(car.id),model:String(car.model||''),plate:String(car.plate||''),photo:snoteHomeDashboardPhoto(car),purchaseAt:car.purchaseAt,soldAt:car.soldAt,status:car.status,inventoryCost:inventoryInvestmentOf(car),inventoryLoan:inventoryLoanOf(car),margin:totals(car.buy,salePrice(car),normalizeCosts(car)).margin,soldPrice:salePrice(car)}));
  return {...context,rows,hideMargin:window.SnoteDashboardDisplay?.hidden()!==false,workflow:window.snoteHomePrioritySources?.(context)};
 },
 openTask(kind,key,target){const context=snoteHomeDashboardContext();if(!context||context.loading||context.key!==key)return false;return window.snoteOpenHomePriorityTask?.(kind,key,target)??false;},
 current(key){const context=snoteHomeDashboardContext();return !!context&&!context.loading&&context.key===key;},
 navigate(page,key){const context=snoteHomeDashboardContext();if(!context||context.loading||context.locked||context.key!==key||!(context.mode==='accountant'?['buy','contractArchive']:['buy','sell','finance']).includes(page))return false;return navigate(page);},
 openVehicle(id,key){const context=snoteHomeDashboardContext();if(!context||context.mode==='accountant'||context.loading||context.locked||context.key!==key)return false;const car=cars.find(row=>String(row.id)===String(id)&&row.ownerId===currentUser.username);if(!car)return false;openVehicle(car.id);return true;},
 unlock(key){const context=snoteHomeDashboardContext();if(!context||context.mode==='accountant'||context.loading||context.key!==key)return false;openDashboardGate(false,'dashboard');return true;}
};

/* Unified search projects authorized data only; no amount/identity decryption. */
const snote228SearchContexts=new WeakMap();
let snote228SearchPending=null;
function snote228SearchContext(){
 const scope=snotePurchaseContext();
 if(!currentUser||!snoteWorkspaceVisible()||!scope?.ready||scope.ownerAlias!==currentUser.username||scope.role!==currentUser.role||window.snoteCompanyPurchaseBridge?.current?.(scope)!==true)return null;
 const context=Object.freeze({key:JSON.stringify([scope.key,currentUser.username,currentUser.role,snoteNavigationSession])});
 snote228SearchContexts.set(context,{actor:currentUser,scope,session:snoteNavigationSession});return context;
}
function snote228SearchCurrent(context){
 const saved=context&&snote228SearchContexts.get(context),scope=snotePurchaseContext();
 return !!saved&&currentUser===saved.actor&&snoteWorkspaceVisible()&&scope?.ready===true&&scope.key===saved.scope.key&&scope.ownerAlias===currentUser.username&&scope.role===currentUser.role&&saved.session===snoteNavigationSession&&window.snoteCompanyPurchaseBridge?.current?.(saved.scope)===true;
}
function snote228SearchCars(context){
 if(!snote228SearchCurrent(context))return [];
 return cars.filter(car=>!!car&&(car.ownerId===currentUser.username&&!isAccountant()||['admin','accountant'].includes(currentUser.role)&&window.snoteCompanyPurchaseBridge?.carAllowed?.(car)===true));
}
function snote228SearchVehicle(car){
 const text=value=>String(value??'').slice(0,500);
 return {id:String(car.id),ownerId:text(car.ownerId),model:text(car.model),plate:text(car.plate),vin:text(car.vin),brand:text(car.brand||car.manufacturer),make:text(car.make),year:text(car.year),yearMonth:/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(String(car.yearMonth||''))?String(car.yearMonth):'',color:text(car.color),memo:text(car.vehicleMemo||car.memo),status:text(car.status),ownerLabel:text(dealerLabel(car)),shared:false};
}
async function snote228SearchSources(context){
 if(!snote228SearchCurrent(context))throw Error('SEARCH_CONTEXT_CHANGED');
 if(snote228SearchPending?.key===context.key)return snote228SearchPending.task;
 const actor=currentUser,job={key:context.key,task:null};snote228SearchPending=job;
 job.task=(async()=>{
  let timer;
  const read=Promise.allSettled([
   isAccountant()?Promise.resolve([]):zc72ReadOwner(actor.username),
   isAccountant()?Promise.resolve([]):window.SnoteReceivedVehicleList?.searchRows?.()||Promise.resolve([])
  ]);
  const settled=await Promise.race([read,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('SEARCH_TIMEOUT')),18000);})]).finally(()=>clearTimeout(timer));
  if(!snote228SearchCurrent(context))throw Error('SEARCH_CONTEXT_CHANGED');
  const own=snote228SearchCars(context),customers=settled[0].status==='fulfilled'&&Array.isArray(settled[0].value)?settled[0].value:[];
  const clean=value=>String(value??'').slice(0,500);
  return {
   vehicles:[...own.map(snote228SearchVehicle),...(settled[1].status==='fulfilled'&&Array.isArray(settled[1].value)?settled[1].value:[])],
   customers:customers.filter(record=>record&&record.ownerId===actor.username&&record.carId!=null).map(record=>{
    const car=own.find(car=>String(car.id)===String(record.carId)&&car.ownerId===actor.username);
    return {id:String(record.carId),ownerId:actor.username,name:clean(record.name),phone:clean(record.phone),address:clean([record.address,record.addressBase,record.addressDetail].filter(Boolean).join(' ')),carModel:clean(car?.model||record.carModel),plate:clean(car?.plate||record.plate)};
   }),
   menus:Object.entries(pages).filter(([page])=>snotePageAllowed(page)&&(!isAccountant()||!['finance','acctFinance','sell','prestock','acctAccounts','acctPhones','acctStaff'].includes(page))).map(([id,page])=>({id,title:snote239PageLabel(id),description:page.sub})),
   partial:settled.some(result=>result.status==='rejected')
  };
 })().finally(()=>{if(snote228SearchPending===job)snote228SearchPending=null;});return job.task;
}
async function snote228SearchOpen(row,context){
 if(!snote228SearchCurrent(context)||!row||typeof row.id!=='string')return false;
 if(row.kind==='menu')return snotePageAllowed(row.id)?navigate(row.id):false;
 if(row.kind==='vehicle'){
  if(row.shared)return !isAccountant()&&window.SnoteReceivedVehicleList?.searchOpen?window.SnoteReceivedVehicleList.searchOpen(row.id):false;
  let car=snote228SearchCars(context).find(car=>String(car.id)===row.id&&car.ownerId===row.ownerId);if(!car)return false;
  const page=car.status==='판매완료'?'sell':car.ownerId!==currentUser.username&&isSnoteAdmin()?'companyBuy':'buy';
  if(await navigate(page)!==true||!snote228SearchCurrent(context))return false;
  car=snote228SearchCars(context).find(car=>String(car.id)===row.id&&car.ownerId===row.ownerId);if(!car)return false;
  openVehicle(car.id);return true;
 }
 if(row.kind!=='customer'||isAccountant()||row.ownerId!==currentUser.username||await navigate('users')!==true||!snote228SearchCurrent(context))return false;
 return new Promise(resolve=>{
  let observer,timer;
  function finish(value){observer?.disconnect();clearTimeout(timer);removeEventListener('snote:auth-reset',cancel);resolve(value);}
  function cancel(){finish(false);}
  function apply(){
   if(!snote228SearchCurrent(context)||route!=='users'){finish(false);return true;}
   const field=$('snote-customer-search');if(!field)return false;
   field.value=String(row.query||'').slice(0,120);field.dispatchEvent(new Event('input',{bubbles:true}));finish(true);return true;
  }
  observer=new MutationObserver(apply);observer.observe($('alt-content'),{childList:true,subtree:true});
  timer=setTimeout(()=>finish(false),5000);addEventListener('snote:auth-reset',cancel);apply();
 });
}
window.snoteUnifiedSearchBridge=Object.freeze({context:snote228SearchContext,current:snote228SearchCurrent,sources:snote228SearchSources,open:snote228SearchOpen});
// Dealer lookup reuses verified vehicle projections, without querying customers.
function snote315LookupContext(){return currentUser?.role==='dealer'&&route==='dealerLookup'?snote228SearchContext():null;}
function snote315LookupCurrent(context){return currentUser?.role==='dealer'&&route==='dealerLookup'&&snote228SearchCurrent(context);}
window.snoteDealerLookupBridge=Object.freeze({
 context:snote315LookupContext,current:snote315LookupCurrent,
 async sources(context){
  if(!snote315LookupCurrent(context))throw Error('LOOKUP_CONTEXT_CHANGED');
  let shared=[],partial=false;
  try{shared=await(window.SnoteReceivedVehicleList?.searchRows?.()||Promise.resolve([]));if(!Array.isArray(shared)){shared=[];partial=true;}}catch{partial=true;}
  if(!snote315LookupCurrent(context))throw Error('LOOKUP_CONTEXT_CHANGED');
  const fields=['id','ownerId','model','plate','make','brand','year','yearMonth','vin','status','shared'],project=row=>Object.fromEntries(fields.filter(key=>Object.hasOwn(row,key)).map(key=>[key,row[key]]));
  return {vehicles:[...snote228SearchCars(context).map(snote228SearchVehicle),...shared].filter(row=>row&&typeof row==='object').map(project),partial};
 },
 open(row,context){return row?.kind==='vehicle'&&snote315LookupCurrent(context)?snote228SearchOpen(row,context):false;}
});

// Public news uses the existing verified workspace identity, independent of financial unlocks.
const snote241NewsContexts=new WeakMap();
window.snoteDashboardNewsBridge=Object.freeze({
 context(){if(route!=='dashboard'||isAccountant())return null;const scope=snote228SearchContext();if(!scope)return null;const context=Object.freeze({ready:true,key:scope.key});snote241NewsContexts.set(context,scope);return context;},
 current(context){const scope=context&&snote241NewsContexts.get(context);return route==='dashboard'&&!!scope&&snote228SearchCurrent(scope);}
});
window.addEventListener('snote:auth-reset',()=>{snote228SearchPending=null;});


/* App-screen history is separate from authentication and never grants page access. */
const SNOTE_NAV_SESSION_KEY='snote-navigation-session';
let snoteWorkspaceActive=false,snoteNavigationSession=null;
let snoteHistoryPosition=Number.isInteger(history.state?.snoteNavigation?.position)?history.state.snoteNavigation.position:0;
let snoteRestoringHistory=false;
if(!Number.isInteger(history.state?.snoteNavigation?.position)){
 const initial=history.state&&typeof history.state==='object'?history.state:{};
 history.replaceState({...initial,snoteNavigation:{view:'auth',mode:'login',position:0}},'',location.href);
}
let snotePendingFinanceHistory=false;
function snotePageFromLocation(){
 const page=new URLSearchParams(location.hash.slice(1)).get('page');
 return page&&Object.prototype.hasOwnProperty.call(pages,page)?page:null;
}
let snotePendingPage=null;
const snoteScannerMobile=window.matchMedia('(max-width:760px), (pointer:coarse) and (max-height:540px) and (max-width:1024px)');
snoteScannerMobile.addEventListener?.('change',()=>{
 if(!isAccountant()||!snoteWorkspaceVisible())return;
 buildMenus();
 // Preserve a running desktop capture when the window is temporarily narrowed.
});
function snotePageAllowed(page){
 return !!currentUser&&Object.prototype.hasOwnProperty.call(pages,page)&&
  (!['inventoryFinance','prestock','monthly','acctFinance'].includes(page)||isFinanceManager())&&
  (page!=='acctScanner'||!snoteScannerMobile.matches)&&
  (!snote239AccountantPage(page)||isAccountant())&&
  (page!=='dealerLookup'||currentUser.role==='dealer')&&(!['dealerForms','companyListings'].includes(page)||['dealer','admin','accountant'].includes(currentUser.role))&&(page!=='settings'||!isAccountant())&&(page!=='users'||!isAccountant())&&(page!=='recycle'||!isAccountant())&&(page!=='vehicleInspection'||currentUser.role==='dealer')&&(page!=='companyBuy'||snoteCanCompanyPurchase())&&(!['contractOffice','contractArchive'].includes(page)||isAccountant());
}
function snoteDefaultPage(){return snotePageAllowed('dashboard')?'dashboard':'buy';}
function snoteWorkspaceVisible(){return !!currentUser&&snoteWorkspaceActive&&document.getElementById('zc-cloud-gate')?.hidden;}
function snoteFinanceLockEnabled(){return window.SnoteFinanceLock?window.SnoteFinanceLock.enabled():!isFinanceManager();}
function snoteFinanceLocked(page){return !!currentUser&&['finance','dashboard'].includes(page)&&!isAccountant()&&snoteFinanceLockEnabled()&&!zcDashboardGateGranted;}
function snoteNavigationState(view,value){
 const state=history.state&&typeof history.state==='object'?history.state:{};
 const next={...state,snoteNavigation:view==='workspace'?{view,page:value,...(value==='acctInfo'?{informationTab:snote240InformationTab}:{}),session:snoteNavigationSession,position:snoteHistoryPosition}:{view,mode:value,urlVersion:2,position:snoteHistoryPosition}};
 return window.SnoteMobilePopupHistory?.navigationState(next)||next;
}
function snoteNavigationURL(workspace=false){
 const url=new URL(location.href);
 if(workspace){url.search='';url.hash='';}
 else if(/^(?:login|signup|invite|page=[^&]*)$/.test(url.hash.slice(1)))url.hash='';
 return url.pathname.replace(/\/index\.html$/i,'/')+url.search+url.hash;
}
function snoteWriteWorkspaceHistory(page,mode='push'){
 const current=history.state?.snoteNavigation;
 const url=snoteNavigationURL(true);
 const replace=mode==='replace'||current?.view==='workspace'&&current.page===page&&current.session===snoteNavigationSession;
 if(!replace)snoteHistoryPosition++;
 history[replace?'replaceState':'pushState'](snoteNavigationState('workspace',page),'',url);
}
function snoteWriteAuthHistory(mode,method='push'){
 const url=snoteNavigationURL(),current=history.state?.snoteNavigation;
 const replace=method==='replace'||current?.view==='auth'&&current.mode===mode;
 if(!replace)snoteHistoryPosition++;
 history[replace?'replaceState':'pushState'](snoteNavigationState('auth',mode),'',url);
}
function snoteResetWorkspaceNavigation(){
 ++snote253NavigationRequest;snoteClearRouteLoadFeedback();
 snote239ResetAccountantWorkspace();
 window.SnoteDealerForms?.reset?.();
 window.SnoteRouteTransition?.cancel();
 window.SnoteInspectionRoute?.reset();
 window.snoteResetDealerScheduler?.();
 window.SnoteMobilePopupHistory?.reset();
 window.SnoteMobileOfficeTasks?.reset();
 snoteHomeDashboardGrantKey=null;
 snoteWorkspaceSalesReady=false;snoteRefreshSalesOverview();
 snoteWorkspaceActive=false;snoteNavigationSession=null;snotePendingPage=null;snotePendingFinanceHistory=false;
 try{sessionStorage.removeItem(SNOTE_NAV_SESSION_KEY);}catch(_){}
}
function snoteEnterWorkspaceRoute(){
 let saved=null;try{saved=JSON.parse(sessionStorage.getItem(SNOTE_NAV_SESSION_KEY)||'null');}catch(_){}
 snoteNavigationSession=saved?.username===currentUser.username&&typeof saved.id==='string'?saved.id:
  (crypto.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));
 try{sessionStorage.setItem(SNOTE_NAV_SESSION_KEY,JSON.stringify({username:currentUser.username,id:snoteNavigationSession}));}catch(_){}
 snotePendingPage=null;snoteWorkspaceActive=true;
 window.SnoteRouteTransition?.cancel?.();
 navigate(snoteDefaultPage(),{history:'replace',landing:true,initialWorkspace:true});
}
function snoteCancelHistoryTraversal(entry,previousPosition){
 if(Number.isInteger(entry?.position)&&previousPosition!==entry.position){
  snoteRestoringHistory=true;history.go(previousPosition-entry.position);
 }else snoteWriteWorkspaceHistory(route,'replace');
}
let snote253HistoryRequest=0,snote253HistoryPending=null;
async function snoteRestoreNavigation(event){
 if(window.SnoteMobilePopupHistory?.handleNavigationEvent(event))return;
 const traversalKey=location.href+'|'+String(history.state?.snoteNavigation?.position??'');
 if(snote253HistoryPending===traversalKey)return;
 ++snote253NavigationRequest;
 const traversal=++snote253HistoryRequest,actor=currentUser,current=()=>traversal===snote253HistoryRequest&&currentUser===actor;
 async function move(page,options){const result=navigate(page,options);if(result&&typeof result.then==='function')snote253HistoryPending=traversalKey;try{return await result;}finally{if(snote253HistoryPending===traversalKey)snote253HistoryPending=null;}}
 const entry=history.state?.snoteNavigation;
 const requested=snotePageFromLocation()||(entry?.view==='workspace'&&entry.session===snoteNavigationSession&&Object.prototype.hasOwnProperty.call(pages,entry.page)?entry.page:null);
 const previousPosition=snoteHistoryPosition;
 if(Number.isInteger(entry?.position))snoteHistoryPosition=entry.position;
 if(snoteRestoringHistory){snoteRestoringHistory=false;return;}

 if(!snoteWorkspaceVisible()){
  if(entry?.view==='workspace'){
   snotePendingPage=null;snoteWriteAuthHistory('login','replace');
  }
  return;
 }
 if(!requested){snoteWriteWorkspaceHistory(route,'replace');return;}
 if(!snotePageAllowed(requested)){
  const moved=await move(snoteDefaultPage(),{history:'replace',landing:true});if(!current())return;
  if(!moved)snoteCancelHistoryTraversal(entry,previousPosition);
  return;
 }
 if(snoteFinanceLocked(requested)&&requested!=='dashboard'){
  snoteWriteWorkspaceHistory(route,'replace');openDashboardGate(true,requested);return;
 }
 if(requested!==route||requested==='acctInfo'&&snote240InformationTabs.includes(entry?.informationTab)&&entry.informationTab!==snote240InformationTab){const moved=await move(requested,{history:'none',landing:requested==='dashboard',...(requested==='acctInfo'&&snote240InformationTabs.includes(entry?.informationTab)?{informationTab:entry.informationTab}:{})});if(!current())return;if(!moved){snoteCancelHistoryTraversal(entry,previousPosition);return;}}
 snoteWriteWorkspaceHistory(route,'replace');

}
const SNOTE_DRAFT_HOSTS='#overlay,#vehicle-overlay,#zc182-finance-overlay,#zc72-sale-modal,#zc-auto-reg-overlay,#quote-overlay,#contract-overlay,#zc76-receipt-overlay,#ps-entry-form';
function snoteMarkNavigationDraft(event){
 const target=event.target;
 if(!(target instanceof Element)||target.matches('[readonly],[disabled]'))return;
 if(target.closest('.snote-encar-tools'))return;
 const host=target.closest(SNOTE_DRAFT_HOSTS);
 if(host)host.dataset.snoteHistoryDirty='1';
}
addEventListener('input',snoteMarkNavigationDraft,true);
addEventListener('change',snoteMarkNavigationDraft,true);
addEventListener('reset',event=>{const host=event.target.closest?.(SNOTE_DRAFT_HOSTS);if(host)delete host.dataset.snoteHistoryDirty;},true);
function snote253Feedback(output,text,tone='error',returnFocus=null){
 if(output){output.textContent=text||'';output.dataset.tone=tone;output.hidden=!!window.snoteNotify;}
 if(text)window.snoteNotify?.(text,{tone,key:output?.id||'page-feedback',isCurrent:snote253MessageCurrent(),returnFocus});
}
function snote253MessageCurrent(check=()=>true){
 const actor=currentUser,page=route,car=activeCarId;
 return ()=>currentUser===actor&&route===page&&activeCarId===car&&check();
}
function snotePrepareRouteChange(isCurrent=()=>true){
 const actor=currentUser,page=route,current=()=>currentUser===actor&&route===page&&isCurrent();
 const guards=[()=>window.SnoteDealerForms?.beforeLeave?.()??true,()=>window.SnoteScanner?.beforeLeave?.()??true,()=>window.SnoteAccountantInformation?.beforeLeave?.()??true,()=>window.SnoteAccountantBusinessPages?.beforeLeave?.()??true,()=>window.SnoteTaxMaterials?.beforeLeave?.()??true,()=>window.SnoteDealerSchedulerUI?.beforeLeave?.()??true,()=>window.SnoteGoogleCalendarSettings?.beforeLeave?.()??true,()=>window.SnoteMobilePopupHistory?.prepareRouteChange()??true,()=>typeof window.SnoteContractOffice?.beforeLeave==='function'?window.SnoteContractOffice.beforeLeave():true,()=>typeof window.SnotePaymentAccounts?.prepareRouteChange==='function'?window.SnotePaymentAccounts.prepareRouteChange():true,()=>typeof window.snoteProfileEditor?.prepareRouteChange==='function'?window.snoteProfileEditor.prepareRouteChange():true,()=>typeof window.snoteIncomePrepareRouteChange==='function'?window.snoteIncomePrepareRouteChange():true];
 function prepare(index=0){
  if(!current())return false;
  for(let i=index;i<guards.length;i++){
   const result=guards[i]();
   if(result&&typeof result.then==='function')return result.then(ok=>ok===true?prepare(i+1):false);
   if(result!==true)return false;
  }
 const drafts=[...document.querySelectorAll(SNOTE_DRAFT_HOSTS)].filter(el=>el.dataset.snoteHistoryDirty==='1'&&el.getClientRects().length);
  if(drafts.length||snoteVehicleHasChanges())return window.snoteConfirm('작성 중인 내용이 있습니다. 저장하지 않고 화면을 이동할까요?',{isCurrent:current}).then(ok=>ok===true&&current()?finish():false);
  return finish();
 }
 function finish(){
 if(!current())return false;
 window.SnoteCustomerList?.clear();
 snote235SaleReturn=null;
 for(const el of document.querySelectorAll(SNOTE_DRAFT_HOSTS))delete el.dataset.snoteHistoryDirty;
 closeDashboardGate();
 if($('contract-overlay').classList.contains('open'))closeContractPreview({discard:true});else ++snote214ContractView;
 if(!$('zc76-receipt-overlay').hidden)zc76CloseReceipt({discard:true});else ++snote214ReceiptView;
 if($('quote-overlay').classList.contains('open'))closeQuotePreview();
 if(!$('zc72-sale-modal').hidden)closeSaleProgress();
 if(!$('zc182-finance-overlay').hidden)zc182CloseFinance();
 if(!$('zc-auto-reg-overlay').hidden)closeAutoRegistration();
 if($('vehicle-overlay').classList.contains('open'))closeVehicle({discard:true});
 if($('overlay').classList.contains('open'))closeAdd();
 closePrestockConfirmation();
 return window.SnoteMobilePopupHistory?.prepareRouteChange()??true;
 }
 return prepare();
}
addEventListener('popstate',snoteRestoreNavigation);
addEventListener('hashchange',snoteRestoreNavigation);

/* v1.81: visual indicator for the current dealer dashboard authorization. */
let zcDashboardUnlocked=false;
const $=id=>document.getElementById(id);
function snotePaintProfileIdentity(name,role){
 const label=role==='admin'?'관리자':role==='accountant'?'경리':'딜러';
 const nameElement=$('profile-name'),roleElement=$('profile-role');
 if(nameElement){nameElement.textContent=name||'내 프로필';nameElement.title=name||'내 프로필';}
 if(roleElement)roleElement.textContent=label;
}
function snoteCloseProfileMenu(restoreFocus=false){
 const trigger=$('snote-profile-trigger'),menu=$('snote-profile-menu');
 if(!trigger||!menu)return;
 const wasOpen=!menu.hidden;menu.hidden=true;trigger.setAttribute('aria-expanded','false');
 if(wasOpen&&restoreFocus)trigger.focus();
}
function snoteToggleProfileMenu(){
 window.snoteCloseCalculator?.();
 const trigger=$('snote-profile-trigger'),menu=$('snote-profile-menu');
 if(!menu.hidden){snoteCloseProfileMenu();return;}
 menu.hidden=false;trigger.setAttribute('aria-expanded','true');
 menu.querySelector('[role="menuitem"]').focus();
}
function snoteOpenProfileSettings(){
 snoteCloseProfileMenu(true);if(!currentUser)return;
 window.snoteProfileEditor?.open();
}
let snote316SocialOpenIntent=0;
async function snoteOpenFriendsMessages(mode='friends',friendId=null){
 if(!['friends','messages'].includes(mode)||!currentUser||friendId!==null&&(typeof friendId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(friendId)))return false;
 const bridge=window.snoteFriendsBridge,context=bridge?.context?.(),page=route,intent=++snote316SocialOpenIntent;
 snoteCloseProfileMenu(true);if(document.body.classList.contains('mobile-drawer-visible'))closeMobileDrawer();
 const current=()=>intent===snote316SocialOpenIntent&&route===page&&bridge?.current?.(context)===true;
 if(!context){window.snoteNotify?.('친구와 메세지는 서버 로그인 후 이용해 주세요.',{tone:'error'});return false;}
 const returnFocus=()=>{const profile=$('snote-profile-trigger');return profile?.getClientRects().length&&!profile.closest('[inert]')?profile:$('mobile-menu-trigger');};
 try{
  await window.SnoteMobilePopupHistory?.prepareRouteChange?.();if(!current())return false;
  await window.SnoteFeatures.load('friendsMessages');if(!current())return false;
  return await window.SnoteFriendsMessages.open(mode,{bridge,returnFocus,friendId});
 }catch{if(current())window.snoteNotify?.('친구와 메세지를 불러오지 못했습니다. 다시 눌러 주세요.',{tone:'error',isCurrent:current});return false;}
}
for(const event of ['snote:auth-reset','pagehide'])window.addEventListener(event,()=>{++snote316SocialOpenIntent;});
let snote321GoogleOpenIntent=0,snote321GoogleBadgeTimer=null;
async function snoteOpenGoogleCalendarSettings(options={}){
 const bridge=window.snoteGoogleCalendarBridge,context=bridge?.context?.(),actor=currentUser,page=route,intent=++snote321GoogleOpenIntent;
 const current=()=>intent===snote321GoogleOpenIntent&&currentUser===actor&&route===page&&bridge?.current?.(context)===true;
 snoteCloseProfileMenu(true);if(document.body.classList.contains('mobile-drawer-visible'))closeMobileDrawer();
 if(!context){window.snoteNotify?.('Google 캘린더는 서버 로그인 후 연결할 수 있습니다.',{tone:'error'});return false;}
 try{await window.SnoteMobilePopupHistory?.prepareRouteChange?.();if(!current())return false;await window.SnoteFeatures.load('googleCalendar');if(!current())return false;return await window.SnoteGoogleCalendarSettings.open({returnFocus:options.returnFocus||$('snote-profile-trigger')});}
 catch{if(current())window.snoteNotify?.('Google 캘린더 설정을 불러오지 못했습니다. 다시 눌러 주세요.',{tone:'error',isCurrent:current});return false;}
}
window.snoteOpenGoogleCalendarSettings=snoteOpenGoogleCalendarSettings;
function snoteGoogleCalendarSettingsMarkup(){return '<section id="snote-google-calendar-settings" class="snote-gcal-panel" aria-label="Google 캘린더 연동"><p class="note">Google 캘린더 연동을 준비하고 있습니다.</p></section>';}
function snoteMountGoogleCalendarSettings(){
 const host=$('snote-google-calendar-settings'),bridge=window.snoteGoogleCalendarBridge,context=bridge?.context?.(),actor=currentUser;
 if(!host||!context)return;
 const current=()=>currentUser===actor&&route==='settings'&&host.isConnected&&$('snote-google-calendar-settings')===host&&bridge?.current?.(context)===true;
 void window.SnoteFeatures.load('googleCalendar').then(()=>{if(current())window.SnoteGoogleCalendarSettings.mount(host);}).catch(()=>{if(!current())return;host.replaceChildren();const note=document.createElement('p'),retry=document.createElement('button');note.className='note';note.textContent='Google 캘린더 설정을 불러오지 못했습니다.';retry.type='button';retry.className='btn-ghost';retry.textContent='다시 불러오기';retry.onclick=snoteMountGoogleCalendarSettings;host.append(note,retry);});
}
window.snoteMountGoogleCalendarSettings=snoteMountGoogleCalendarSettings;
window.snoteRefreshGoogleCalendarBadge=target=>{
 if(window.SnoteGoogleCalendarSettings){window.SnoteGoogleCalendarSettings.decorateCalendar(target);return;}
 if(snote321GoogleBadgeTimer)return;const bridge=window.snoteGoogleCalendarBridge,context=bridge?.context?.(),actor=currentUser;
 if(!context)return;
 snote321GoogleBadgeTimer=setTimeout(()=>{snote321GoogleBadgeTimer=null;const current=()=>currentUser===actor&&bridge?.current?.(context)===true&&!!document.querySelector('[data-google-calendar-status]');if(!current())return;void window.SnoteFeatures.load('googleCalendar').then(()=>{if(current())for(const button of document.querySelectorAll('[data-google-calendar-status]'))window.SnoteGoogleCalendarSettings.decorateCalendar(button);}).catch(()=>{});},900);
};
for(const event of ['snote:auth-reset','pagehide'])window.addEventListener(event,()=>{++snote321GoogleOpenIntent;clearTimeout(snote321GoogleBadgeTimer);snote321GoogleBadgeTimer=null;window.SnoteGoogleCalendarSettings?.reset?.();});
function snoteGoogleCalendarProfileEntry(){const menu=$('snote-profile-menu');if(!menu||$('snote-profile-google-calendar'))return;const item=document.createElement('button');item.type='button';item.id='snote-profile-google-calendar';item.setAttribute('role','menuitem');item.tabIndex=-1;item.setAttribute('aria-haspopup','dialog');item.setAttribute('aria-controls','snote-google-calendar-dialog');item.textContent='Google 캘린더 연동';item.onclick=()=>void snoteOpenGoogleCalendarSettings();const logout=menu.querySelector('.snote-profile-logout');menu.insertBefore(item,logout);}
document.addEventListener('click',event=>{if(!event.target.closest('#snote-profile-dropdown'))snoteCloseProfileMenu();});
document.addEventListener('focusin',event=>{if(!event.target.closest('#snote-profile-dropdown'))snoteCloseProfileMenu();});
document.addEventListener('keydown',event=>{if(window.SnoteMessages?.active())return;
 const trigger=$('snote-profile-trigger'),menu=$('snote-profile-menu');
 if(event.key==='Escape'&&!menu.hidden){event.preventDefault();snoteCloseProfileMenu(true);return;}
 if(!event.target.closest('#snote-profile-dropdown'))return;
 if(event.target===trigger){
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){
   event.preventDefault();if(menu.hidden)snoteToggleProfileMenu();
   const items=menu.querySelectorAll('[role="menuitem"]');items[event.key==='ArrowUp'?items.length-1:0].focus();
  }
  return;
 }
 if(menu.hidden)return;
 const items=[...menu.querySelectorAll('[role="menuitem"]')],index=items.indexOf(document.activeElement);
 if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){
  event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?items.length-1:(index+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;items[next].focus();
 }else if(event.key==='Tab'){
  event.preventDefault();snoteCloseProfileMenu(true);
 }
});
function num(n){return Number(n).toLocaleString('ko-KR',{maximumFractionDigits:0})}

/* Bravi Encar API catalog. Stored vehicle identity stays independent of choices. */
const COST_FIELDS=[["bodywork", "차량판금비용"], ["polish", "차량광택비용"], ["performanceInspection", "성능보증보험료"], ["advertising", "광고비용"], ["purchaseFee", "매입수수료"], ["purchaseOther", "매입비"], ["acquisitionTax", "취득세"], ["incomeTax", "소득세"]];
const DIRECT_COST_KEYS=['bodywork','polish','performanceInspection','repair','advertising','purchaseFee','purchaseOther','acquisitionTax','incomeTax','inventoryInterest'];
let taxonomyDB=null, vehicleTaxonomy=[],snote2339TaxonomyCleanupTask=null,snote2339TaxonomyCleanupDone=false;
function taxonomyOpen(){return new Promise((resolve,reject)=>{try{const req=indexedDB.open('snote-bravi-20261210-custom-taxonomy',1);req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains('entries'))db.createObjectStore('entries',{keyPath:'key'})};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)}catch(e){reject(e)}})}
async function snote2339ClearLegacyTaxonomy(){
 if(typeof window.SnoteIdbCompat?.clearTaxonomyCache!=='function')return false;
 if(snote2339TaxonomyCleanupDone)return true;if(snote2339TaxonomyCleanupTask)return snote2339TaxonomyCleanupTask;
 const catalog=window.SnoteVehicleCatalog;
 if(catalog?.version()!=='bravi-20261210-v1'||!catalog.rows().length||!/^[a-f0-9]{64}$/.test(catalog.manifestSha256()||''))return false;
 const task=(async()=>{
  let localCleared=true;
  try{
   const pending=/^snote-company-taxonomy-pending:research-20261107-v1:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
   const keys=Array.from({length:localStorage.length},(_,index)=>localStorage.key(index));
   for(const key of keys)if(pending.test(key||''))localStorage.removeItem(key);
  }catch(e){localCleared=false;}
  const cleared=await window.SnoteIdbCompat.clearTaxonomyCache();
  snote2339TaxonomyCleanupDone=localCleared&&cleared;return snote2339TaxonomyCleanupDone;
 })();
 snote2339TaxonomyCleanupTask=task;
 try{return await task;}finally{if(snote2339TaxonomyCleanupTask===task)snote2339TaxonomyCleanupTask=null;}
}

function taxonomyKey(row){const key=[row.make,row.group,row.model,row.grade].map(x=>String(x||'').trim()).join('||');return row.subgrade?key+'||SUB:'+String(row.subgrade).trim():key}
async function initTaxonomy(){
 const actor=currentUser;
 try{await window.SnoteVehicleCatalog.ready;if(currentUser!==actor)return;await snote2339ClearLegacyTaxonomy();if(currentUser!==actor)return;refreshTaxonomyWidget();
  if($('overlay').classList.contains('open')&&SNOTE98_FIELDS.every(f=>!snote98RawChoice(f)&&!$('snote98-'+f+'-input').value.trim()))fillVehicleSelect('make');
  if($('vehicle-overlay').classList.contains('open')&&snote282DetailInitial===snote282DetailState()&&!snoteVehicleHasChanges()){const car=cars.find(c=>c.id===activeCarId);if(car){initDetailCatalog(car);snoteVehicleRememberDraft();}}
  if(currentUser)buildStats();
 }catch(e){throw e;}
}
const snote340CatalogEnglish=new Intl.Collator('en',{numeric:true,sensitivity:'base'}),snote340CatalogKorean=new Intl.Collator('ko',{numeric:true,sensitivity:'base'});
// User-confirmed HeyDealer dealer order (2026-12-10); ranking never changes stored catalog labels or IDs.
const snote341ManufacturerOrder=[
 ["현대"],["기아"],["제네시스"],["쉐보레(GM대우)"],["르노코리아(삼성)"],["KG모빌리티(쌍용)"],
 ["BMW"],["벤츠"],["아우디"],["폭스바겐"],["미니"],["인피니티"],
 ["렉서스"],["랜드로버"],["도요타","토요타"],["볼보"],["지프"],["지커"],
 ["테슬라"],["폴스타"],["GMC"],["닛산"],["다이하쯔"],["닷지"],
 ["동풍소콘"],["람보르기니"],["MG로버","로버"],["로터스"],["롤스로이스"],["르노"],
 ["링컨"],["마세라티"],["마이바흐"],["마쯔다"],["맥라렌"],["머큐리"],
 ["미쯔비시"],["미쯔오까"],["부가티"],["북기은상","북가은상"],["뷰익"],["사브"],
 ["사이언"],["새턴"],["쉐보레"],["스마트"],["스바루"],["스즈키"],
 ["시트로엥/DS","시트로엥DS"],["알파 로메오"],["애스턴마틴"],["어큐라"],["오펠"],["올즈모빌"],
 ["이스즈"],["재규어"],["코닉세그"],["크라이슬러"],["파가니"],["페라리"],
 ["포드"],["포톤"],["폰티악"],["푸조"],["피아트"],["험머"],
 ["대창모터스"],["디피코"],["마스타"],["마이브"],["비바모빌리티"],["스마트솔루션즈"],
 ["쎄보모빌리티"]
];
const snote341ManufacturerKey=value=>String(value).normalize('NFKC').toLowerCase().replace(/[\s·()]/g,'').replaceAll('/','');
const snote341ManufacturerRanks=new Map(snote341ManufacturerOrder.flatMap((aliases,rank)=>aliases.map(name=>[snote341ManufacturerKey(name),rank])));
function snote341ManufacturerRank(value){return snote341ManufacturerRanks.get(snote341ManufacturerKey(value))??snote341ManufacturerOrder.length;}
function snote341CatalogOther(value){return /^(?:기타|기타제조사|기타수입차)$/.test(String(value??'').normalize('NFKC').replace(/\s+/g,''));}
function snote340CompareCatalogLabels(a,b,manufacturers=false){
 const left=String(a).normalize('NFKC').trim(),right=String(b).normalize('NFKC').trim();
 const rank=value=>/^[\p{Script=Latin}\p{Number}]/u.test(value)?0:/^[\p{Script=Hangul}]/u.test(value)?1:2;
 return Number(snote341CatalogOther(left))-Number(snote341CatalogOther(right))||(manufacturers?snote341ManufacturerRank(left)-snote341ManufacturerRank(right):0)||rank(left)-rank(right)||(rank(left)===1?snote340CatalogKorean:snote340CatalogEnglish).compare(left,right);
}
function uniqueSorted(v,manufacturers=false){return [...new Set(v)].filter(Boolean).sort((a,b)=>snote340CompareCatalogLabels(a,b,manufacturers))}
function selectOptions(element,values,placeholder,old){element.innerHTML='<option value="">'+esc(placeholder)+'</option>'+values.map(s=>`<option value="${esc(s)}">${esc(s)}</option>`).join('')+'<option value="__manual__">＋ 목록에 없는 차량 직접 입력</option>';if(values.includes(old))element.value=old;globalThis.SnoteManufacturerIcons?.refreshSelect?.(element)}
let newYearTouched=false;
// v1.23: legacy 5-level catalog subgrades remain in DB but appear together as the 4th "트림" choice.
function catalogTrim(row){return [row.grade,row.subgrade].filter(Boolean).join(' · ')}
function snote341CatalogGradeLabel(row){return window.SnoteVehicleCatalog?.choiceLabel(row)||catalogTrim(row)||'트림명 미기재';}
function snote341CompareCatalogGrades(a,b){
 const other=row=>snote341CatalogOther(row.grade)||snote341CatalogOther(row.subgrade);
 return Number(other(a))-Number(other(b))||snote340CompareCatalogLabels(snote341CatalogGradeLabel(a),snote341CatalogGradeLabel(b));
}
function snote282GradeRecord(prefix){
 const id=$(prefix+'-grade')?.value;
 if(!id||id==='__manual__'||id==='__existing__')return null;
 const row=window.SnoteVehicleCatalog?.get(id)||domesticTaxonomy().find(r=>r.id===id||r.key===id);
 return row&&row.make===$(prefix+'-make')?.value&&row.group===$(prefix+'-group')?.value&&row.model===$(prefix+'-generation')?.value?row:null;
}
function fillVerifiedGrades(el,make,group,model,previous=''){
 const rows=domesticTaxonomy().filter(r=>r.make===make&&r.group===group&&r.model===model);
 const label=snote341CatalogGradeLabel;
 rows.sort(snote341CompareCatalogGrades);
 el.innerHTML='<option value="">트림 선택 안 함</option>'+rows.map(r=>`<option value="${esc(r.id||r.key)}">${esc(label(r))}</option>`).join('')+'<option value="__manual__">＋ 트림 직접 입력</option>';
 if(previous&&rows.some(r=>(r.id||r.key)===previous))el.value=previous;
 if(!rows.length&&model&&model!=='__manual__')el.value='__manual__';
}
let snote220TaxonomyUI=null,snote220RegistrationSession=0,snote2184CatalogTask=null,snote2184CatalogReady=false,snote2184AddIntent=0;
function snote2184EnsureCatalog(){
 if(!snote2184CatalogTask){
  const loaded=window.SnoteFeatures.loaded('catalog');
  snote2184CatalogTask=window.SnoteFeatures.load('catalog').then(()=>{if(loaded)window.SnoteVehicleCatalog.load();return initTaxonomy();}).then(()=>{snote2184CatalogReady=true;}).catch(error=>{snote2184CatalogTask=null;throw error;});
 }
 return snote2184CatalogTask;
}
function domesticTaxonomy(){
 // The replacement catalog is the only selectable source. Private custom data
 // and saved vehicle labels stay available in their original stores.
 return window.SnoteVehicleCatalog?.rows()||[];
}
function snote220EnsureTaxonomyUI(){if(!snote220TaxonomyUI)snote220TaxonomyUI=window.SnoteFeatures.load('taxonomyUI').catch(error=>{snote220TaxonomyUI=null;throw error;});return snote220TaxonomyUI;}
async function snote220RefreshTaxonomy(){
 const bridge=window.snoteVehicleTaxonomyBridge,context=bridge?.context(),actor=currentUser,page=route,registration=snote220RegistrationSession;
 const current=()=>currentUser===actor&&route===page&&snote220RegistrationSession===registration&&(!context||bridge?.context()?.key===context.key);
 await snote2184EnsureCatalog();if(!current())return;await window.SnoteVehicleCatalog.ready;if(!current())return;await snote2339ClearLegacyTaxonomy();if(!current())return;
 if(context){const result=await Promise.allSettled([window.SnoteVehicleCatalog.refreshFromServer(()=>bridge.manifest(context),context.key)]);
  if(!current())return;const failure=result.find(r=>r.status==='rejected');if(failure)console.warn('차량정보 서버 확인:',failure.reason?.code||'NETWORK');return result;
 }
}
async function snote98SaveTaxonomy(row){
 if(window.snoteVehicleTaxonomyBridge?.hasSession()){const context=window.snoteVehicleTaxonomyBridge.context();await snote220EnsureTaxonomyUI();if(!context||window.snoteVehicleTaxonomyBridge.context()?.key!==context.key)throw Object.assign(Error('로그인 또는 상사가 변경되었습니다.'),{code:'CONTEXT_CHANGED'});return window.snoteSaveVehicleTaxonomyForCar(row);}
 if(!row||!row.make||!row.group||!row.generation)throw Error('저장할 차량 분류를 확인해 주세요.');
 const item={make:row.make,group:row.group,model:row.generation,grade:row.grade||'',subgrade:row.subgrade||'',model_year:String(row.year||''),verification:'user_import',source:'vehicle_registration_manual',source_url:'',review_note:'차량 직접입력 · 공식 목록 확인 필요',market:'KR'};
 item.key=taxonomyKey(item);item.id='custom:'+item.key;
 if(!vehicleTaxonomy.some(x=>taxonomyKey(x)===item.key))vehicleTaxonomy.push(item);
 if(!taxonomyDB){try{taxonomyDB=await taxonomyOpen();}catch(e){console.warn('직접 입력 차종 저장소를 열지 못했습니다.');}}
 if(taxonomyDB){
  const existing=await new Promise((resolve,reject)=>{const tx=taxonomyDB.transaction('entries','readonly');const req=tx.objectStore('entries').get(item.key);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
  if(!existing||!['official','official_price_page'].includes(existing.verification)){
   await new Promise((resolve,reject)=>{const tx=taxonomyDB.transaction('entries','readwrite');tx.objectStore('entries').put(existing&&existing.verification==='user_import'?existing:item);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});
  }
 }
 refreshTaxonomyWidget();
 return {state:'local',vehicleSaved:false};
}
/* S-NOTE v1.98: vehicle registration taxonomy inline manual editors */
const SNOTE98_FIELDS=['make','group','generation','grade'];
const snote98RawChoice=f=>$('new-'+f)?.value||'';
function snote98Choice(field){
 const selected=snote98RawChoice(field);
 if(selected==='__manual__')return ($('snote98-'+field+'-input')?.value||'').trim().replace(/\s+/g,' ');
 return field==='grade'?(snote282GradeRecord('new')?.grade||''):selected;
}
function snote98UsingOcrTitle(){return $('new-model')?.dataset?.snote98OcrFallback==='yes';}
function snote98SyncInline(){
 const ocr=snote98UsingOcrTitle();
 SNOTE98_FIELDS.forEach(field=>{
  const el=$('new-'+field),ed=$('snote98-'+field+'-editor');
  const manual=el.value==='__manual__';
  const input=$('snote98-'+field+'-input');
  // Hidden native selects must not remain required, or Chrome blocks form submit.
  el.hidden=manual;
  const required=field==='make'||field==='group'&&!ocr;
  el.required=!manual&&required;
  ed.hidden=!manual;
  input.required=manual&&required;
 });
 $('manual-model-wrapper').style.display=ocr?'flex':'none';
 $('new-model').required=ocr;
 $('new-grade-custom-wrapper').style.display='none';
}
function snote98ManualChanged(field){
 // Preserve downstream typed values during editing; recalc options only when the user chooses another dropdown.
 updateNewCarPreview();
}
function snote98RestoreSelect(field){
 const index=SNOTE98_FIELDS.indexOf(field);
 const select=$('new-'+field);select.hidden=false;select.value='';
 $('snote98-'+field+'-input').value='';
 fillVehicleSelect(index===0?'group':index===1?'model':index===2?'grade':'trim');
 snote98SyncInline();select.focus();updateNewCarPreview();
}
function snote98SetEmptyManual(field,force){
 if(force&&snote98RawChoice(field)===''&&$('new-'+field).querySelector('[value="__manual__"]'))$('new-'+field).value='__manual__';
}
function fillVehicleSelect(level){
 let make=snote98Choice('make'),group=snote98Choice('group'),generation=snote98Choice('generation');
 if(level==='make'){
  selectOptions($('new-make'),uniqueSorted(domesticTaxonomy().map(r=>r.make),true),'제조사 선택',snote98RawChoice('make'));
  make=snote98Choice('make');level='group';
 }
 if(level==='group'){
  const choices=uniqueSorted(domesticTaxonomy().filter(r=>r.make===make).map(r=>r.group));
  selectOptions($('new-group'),choices,'차명 선택');
  snote98SetEmptyManual('group',snote98RawChoice('make')==='__manual__');
  group=snote98Choice('group');level='model';
 }
 if(level==='model'){
  const choices=uniqueSorted(domesticTaxonomy().filter(r=>r.make===make&&r.group===group).map(r=>r.model));
  selectOptions($('new-generation'),choices,'등급(세부모델) 선택');
  snote98SetEmptyManual('generation',snote98RawChoice('make')==='__manual__'||snote98RawChoice('group')==='__manual__');
  generation=snote98Choice('generation');level='grade';
 }
 if(level==='grade'){
  fillVerifiedGrades($('new-grade'),make,group,generation);
  level='trim';
 }
 syncVehicleCatalog();
}
function syncVehicleCatalog(){
 snote98SyncInline();globalThis.SnoteManufacturerIcons?.refreshSelect?.($('new-make'));updateNewCarPreview();
}
function refreshTaxonomyWidget(){const el=$('catalog-counter');if(!el)return;const catalog=domesticTaxonomy(),models=new Set(catalog.map(x=>JSON.stringify([x.make,x.group]))),generations=new Set(catalog.map(x=>JSON.stringify([x.make,x.group,x.model])));el.textContent='Bravi 차량분류 '+num(catalog.length)+'건 · 제조사 '+num(uniqueSorted(catalog.map(x=>x.make)).length)+'곳 · 모델 '+num(models.size)+'종 · 세부모델 '+num(generations.size)+'종 · 세부등급 '+num(catalog.filter(x=>x.subgrade).length)+'건';}
function exportVehicleCatalog(){const blob=new Blob([JSON.stringify({schemaVersion:1,catalogVersion:window.SnoteVehicleCatalog.version(),records:domesticTaxonomy()},null,2)],{type:'application/json;charset=utf-8'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='s-note_vehicle_catalog.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function normalizeRepairItems(c){
  if(Array.isArray(c?.repairItems))return c.repairItems.filter(x=>x&&typeof x==='object').map(x=>({memo:String(x.memo||'').slice(0,120),amount:Number(x.amount)||0}));
  const legacy=Number(c?.costs?.repair||0);
  return legacy>0?[{memo:'기존 수리비',amount:legacy}]:[];
}
function snote238VehicleIcon(kind){
 const paths={remove:'<path d="M5 12h14"/>',delete:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>',add:'<path d="M12 5v14M5 12h14"/>',replace:'<path d="M4 8a8.5 8.5 0 0 1 14-3l2 2M20 3v4h-4M20 16a8.5 8.5 0 0 1-14 3l-2-2M4 21v-4h4"/>'};
 return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+paths[kind]+'</svg>';
}
function snote238SetVehicleButton(button,kind,label){
 if(!button)return;button.innerHTML=snote238VehicleIcon(kind);button.classList.add('snote-detail-icon');
 for(const type of ['delete','replace','add'])button.classList.toggle('is-'+type,type===kind);
 button.setAttribute('aria-label',label);button.setAttribute('title',label);button.removeAttribute('data-tooltip');
}
function repairRowHTML(prefix,item={memo:'',amount:0}){
 const memo=esc(String(item.memo||''));
 const amount=Number(item.amount)||0;
 return `<div class="repair-row"><input class="repair-memo" type="text" maxlength="120" aria-label="수리 항목 메모" placeholder="예: 앞범퍼 도색, 타이어 교환" value="${memo}" oninput="${prefix==='new'?'updateAddSummary()':'updateDetailSummary()'}" /><input class="repair-amount detail-money-input" type="text" min="0" max="1000000000000" step="1" inputmode="decimal" aria-label="수리비 금액 (원)" placeholder="${prefix==='detail'?'-':'금액(원)'}" value="${prefix==='detail'?detailMoneyValue(amount):amount||''}" oninput="${prefix==='new'?'updateAddSummary()':'updateDetailSummary()'}" /><button class="repair-remove snote-detail-icon is-delete" type="button" onclick="removeRepairRow('${prefix}',this)" aria-label="수리 항목 삭제" title="수리 항목 삭제">${snote238VehicleIcon('remove')}</button></div>`;
}
function renderRepairRows(prefix,items=[]){$(prefix+'-repair-items').innerHTML=(items.length?items:[{memo:'',amount:0}]).map(x=>repairRowHTML(prefix,x)).join('');updateRepairTotal(prefix)}
function addRepairRow(prefix){const parent=$(prefix+'-repair-items');if(parent.children.length>=40){toast('수리 항목은 최대 40개입니다.');return;}parent.insertAdjacentHTML('beforeend',repairRowHTML(prefix));parent.lastElementChild.querySelector('.repair-memo').focus();updateRepairTotal(prefix)}
function removeRepairRow(prefix,button){button.closest('.repair-row').remove();if(!$(prefix+'-repair-items').children.length)renderRepairRows(prefix,[]);prefix==='new'?updateAddSummary():updateDetailSummary()}
function getRepairItems(prefix){return [...$(prefix+'-repair-items').querySelectorAll('.repair-row')].map(row=>{
 const memo=row.querySelector('.repair-memo').value.trim(),v=row.querySelector('.repair-amount').value,amount=v===''?0:readDetailMoney(v);
 if(!Number.isSafeInteger(amount)||amount<0||amount>1000000000000)throw Error('수리비 금액은 0 이상으로 입력해주세요.');
 if(amount>0&&!memo)throw Error('금액을 입력한 수리 항목에는 메모를 작성해주세요.');
 return {memo,amount:Math.round(amount)};
}).filter(x=>x.memo||x.amount>0)}
function updateRepairTotal(prefix){const target=$(prefix+'-repair-total');try{const total=getRepairItems(prefix).reduce((s,x)=>s+x.amount,0);target.textContent=num(total)+'원'}catch(_){target.textContent='입력 확인 필요'}}
function costInputs(prefix){const result={};for(const [key] of COST_FIELDS){const input=$(prefix+'-'+key);if(key==='acquisitionTax'&&!input?.value.trim())continue;const value=readDetailMoney(input?.value||0);if(!Number.isSafeInteger(value)||value<0||value>1000000000000)throw Error('부대비용은 0 이상 숫자로 입력해주세요.');result[key]=Math.round(value)}const interestInput=$(prefix+'-inventory-interest');const interestRaw=interestInput?.value||'';const interest=interestRaw===''?0:readDetailMoney(interestRaw);if(!Number.isSafeInteger(interest)||interest<0||interest>1000000000000)throw Error('재고 이자는 0 이상 금액으로 입력해주세요.');result.inventoryInterest=Math.round(interest);result.repair=Math.round(getRepairItems(prefix).reduce((s,x)=>s+x.amount,0));updateRepairTotal(prefix);if(prefix==='detail')result.customCosts={...globalThis.SnoteCustomCosts.normalize(cars.find(c=>c.id===activeCarId)?.customCosts),...(window.SnoteVehicleCostSettings?.readValues()||{})};else if(prefix==='new')result.customCosts=window.SnoteVehicleCostSettings?.readRegistrationValues()||{};return result}
function snoteInventoryLendersFor(car){const lenders=typeof ACC44_LENDER_LIMITS==='undefined'?[]:ACC44_LENDER_LIMITS;return globalThis.SnoteDealerFinanceRates?.lendersFor(car,lenders,{companyId:globalThis.snoteDealerRatesBridge?.companyFor?.(car)})||lenders;}
function snote239Interest(car){return globalThis.SnoteInventoryInterest?.calculate(car,snoteInventoryLendersFor(car))||{ready:false};}
let snote239InterestPreview=null;
function snote239ClearInterestPreview(context){
 const preview=snote239InterestPreview;if(!preview||context&&preview.context!==context)return false;
 snote239InterestPreview=null;if(snoteVehicleSameView(preview.context))updateDetailSummary();return true;
}
function snote239DetailInterest(){
 const car=cars.find(c=>c.id===activeCarId),field=$('detail-inventory-interest');if(!car||!field)return null;
 const draft={...car,inventoryLoan:readDetailMoney($('detail-inventory-loan').value),inventoryLender:$('detail-inventory-lender').value,purchaseAt:$('detail-purchase-date').value,soldAt:$('detail-sold-date').value};
 if(snote239InterestPreview){if(snoteVehicleCurrent(snote239InterestPreview.context))draft.inventoryStartedAt=snote239InterestPreview.date;else snote239InterestPreview=null;}
 const result=snote239Interest(draft);field.readOnly=!!result.ready;
 if(result.ready){field.value=result.amountWon.toLocaleString('ko-KR');field.dataset.lastValidMoney=field.value;field.dataset.snoteInterestAutomatic='true';}
 else if(field.dataset.snoteInterestAutomatic==='true'){field.value='';field.dataset.lastValidMoney='';field.dataset.snoteInterestAutomatic='false';}
 field.placeholder=result.ready?'—':result.reason||'—';field.title=result.ready?'':result.reason||'';
 const help=$('detail-interest-help');if(help&&help.textContent!==field.title)help.textContent=field.title;
 const note=$('detail-interest-basis');if(note){const lender=snoteInventoryLendersFor(draft).find(row=>row[0]===draft.inventoryLender),raw=result.ready&&draft.inventoryLoan>0?result.annualRate:lender?.[2],rate=raw==null||raw===''?null:Number(raw);note.textContent=rate!==null&&Number.isFinite(rate)&&rate>=0&&rate<=100?`연 ${rate}%`:'연 —%';}
 for(const [id,label] of [['detail-inventory-start-trigger','재고이자'],['detail-inventory-loan-start-trigger','재고대출금']]){const trigger=$(id);if(trigger){const start=globalThis.SnoteInventoryInterest?.startDate(draft)||'';if(id==='detail-inventory-start-trigger')trigger.dataset.tooltip='재고 시작일: '+(start||'미설정');trigger.setAttribute('aria-label',label+' · 재고 시작일 '+(start||'미설정')+' 설정');trigger.disabled=car.status==='판매완료'||isAccountant();}}
 return {draft,result};
}
function normalizeCosts(c){const interest=snote239Interest(c);return {...Object.fromEntries(COST_FIELDS.map(([key])=>[key,Number(c?.costs?.[key]||0)])),inventoryInterest:interest.ready?interest.amountWon:Number(c?.costs?.inventoryInterest||0),repair:normalizeRepairItems(c).reduce((s,x)=>s+Number(x.amount||0),0),customCosts:globalThis.SnoteCustomCosts.normalize(c?.customCosts),additionalIncomeWon:vehicleIncomeWon(c)}}
function vehicleIncomeWon(car,items=car?.vehicleIncomeItems){
 const registered=globalThis.SnoteSaleRegistrationModel?.incomeWon(car)||0;
 if(!Array.isArray(items))return registered;
 return items.reduce((sum,item)=>Number.isSafeInteger(item?.amountWon)&&item.amountWon>0&&item.amountWon<=1000000000000?sum+item.amountWon:sum,registered);
}
function totals(buy,sell,costs){const direct=DIRECT_COST_KEYS.reduce((s,k)=>s+Number(costs[k]||0),0)+globalThis.SnoteCustomCosts.sum(costs.customCosts);const landed=Number(buy||0)+direct;return {direct,landed,margin:Number(sell||0)-landed+Number(costs.additionalIncomeWon||0)}}
function inventoryLoanOf(c){const amount=Number(c?.inventoryLoan||0);return Number.isFinite(amount)&&amount>=0?amount:0}
function inventoryInvestmentOf(c){const costs=normalizeCosts(c);const t=totals(c.buy,c.sell,costs);return t.landed-Number(costs.incomeTax||0)}
function inventoryFinanceTotals(){const unsold=cars.filter(c=>c.status!=='판매완료');const inventoryTotal=unsold.reduce((sum,c)=>sum+inventoryInvestmentOf(c),0);const loans=unsold.reduce((sum,c)=>sum+inventoryLoanOf(c),0);return {inventoryTotal,loans,cashInvestment:inventoryTotal-loans}}
function cleanLoanInput(id){const el=$(id),value=el?.value||'';const n=readDetailMoney(value);if(value!==''&&(!Number.isSafeInteger(n)||n<0||n>1000000000000))throw Error('재고대출금은 0 이상 금액으로 입력해주세요.');return Math.round(n||0)}
function summaryHTML(buy,sell,costs){let x=totals(buy,sell,costs);return `<div class="sum-cell"><small>부대비용 합계</small><strong>${num(x.direct)}원</strong></div><div class="sum-cell"><small>총 투입원가</small><strong>${num(x.landed)}원</strong></div><div class="sum-cell ${x.margin>=0?'net':'loss'}"><small>예상 수익</small><strong>${num(x.margin)}원</strong></div>`}
function snoteNewCarFinancialDraft(){
 if(window.SnotePurchaseRegistration?.mode?.()==='sale'){
  const sale=window.SnotePurchaseRegistration.saleDraft();if(!sale)throw Error('판매등록 내용을 확인해 주세요.');
  const costs={...Object.fromEntries(COST_FIELDS.map(([key])=>[key,0])),repair:sale.expenseTotal,inventoryInterest:0};
  return {draft:{moneyUnit:'KRW',buy:sale.buy,sell:sale.soldPrice,soldPrice:sale.soldPrice,soldAt:sale.soldAt,purchaseAt:$('new-purchase-date').value,status:'판매완료',costs,customCosts:{},customCostLabels:{},repairItems:sale.repairItems,inventoryLoan:0,inventoryLender:'',isPrestock:false},saleIncomeItems:sale.incomeItems,interest:{ready:true,amountWon:0}};
 }
 const costs=costInputs('new'),repairItems=getRepairItems('new');
 const customCosts=globalThis.SnoteCustomCosts.normalize(costs.customCosts,{strict:true}),customCostLabels=globalThis.SnoteCustomCosts.labels(window.SnoteVehicleCostSettings?.readRegistrationLabels()||{});delete costs.customCosts;
 const inventoryLoan=$('new-inventory-loan')?cleanLoanInput('new-inventory-loan'):0;
 const inventoryLender=($('new-inventory-lender')?.value||'').trim();
 if(!snote169LenderAllowed(inventoryLender))throw Error('재고금융사를 확인해주세요.');
 const draft={moneyUnit:'KRW',buy:readDetailMoney($('new-buy').value),sell:readDetailMoney($('new-sell').value),costs,customCosts,customCostLabels,repairItems,inventoryLoan,inventoryLender,purchaseAt:$('new-purchase-date').value,status:'판매중',isPrestock:!!$('new-prestock')?.checked};
 const start=($('new-inventory-started-at')?.value||'').trim();
 if(start){if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||globalThis.SnoteInventoryInterest&&!SnoteInventoryInterest.startDate({inventoryStartedAt:start}))throw Error('재고 시작일을 확인해주세요.');draft.inventoryStartedAt=start;}
 const interest=snote239Interest(draft);draft.costs.inventoryInterest=interest.ready?interest.amountWon:0;
 const field=$('new-inventory-interest');if(field){field.value=interest.ready?detailMoneyValue(interest.amountWon):'';field.dataset.lastValidMoney=field.value;}
 const note=$('new-interest-basis');if(note)note.textContent=inventoryLoan>0?(interest.ready?`연 ${interest.annualRate}% · ${interest.days}일`:interest.reason||'재고 이율을 확인해 주세요.'):'재고 대출금 없음';
 return {draft,interest};
}
function updateAddSummary(){
 if(window.SnotePurchaseRegistration?.mode?.()==='sale'){updateRepairTotal('new');window.SnotePurchaseRegistration.refreshSummary();return;}
 try{window.SnotePurchaseTax?.sync();const {draft}=snoteNewCarFinancialDraft();$('add-cost-summary').innerHTML=summaryHTML(draft.buy,draft.sell,normalizeCosts(draft));}
 catch(e){$('add-cost-summary').textContent=e.message;}
 window.SnotePurchaseRegistration?.refreshSummary();
}
function fillDetailCatalog(level){let make=$('detail-make').value,group=$('detail-group').value,model=$('detail-generation').value;
 if(level==='make'){selectOptions($('detail-make'),uniqueSorted(domesticTaxonomy().map(x=>x.make),true),'제조사 선택',make);make=$('detail-make').value;level='group'}
 if(level==='group'){selectOptions($('detail-group'),uniqueSorted(domesticTaxonomy().filter(x=>x.make===make).map(x=>x.group)),'모델명 선택');group='';level='model'}
 if(level==='model'){selectOptions($('detail-generation'),uniqueSorted(domesticTaxonomy().filter(x=>x.make===make&&x.group===group).map(x=>x.model)),'세대 / 세부모델 선택');model='';level='grade'}
 if(level==='grade'){fillVerifiedGrades($('detail-grade'),make,group,model)}
 syncDetailCatalog();}
function syncDetailCatalog(){const mainManual=['detail-make','detail-group','detail-generation'].some(id=>$(id).value==='__manual__');const gradeManual=$('detail-grade').value==='__manual__'&&!mainManual;
 const ocrRaw=!!$('detail-model').dataset.snote334OcrIdentity;$('detail-model-wrapper').style.display=mainManual||ocrRaw?'flex':'none';$('detail-model').required=mainManual||ocrRaw;
 $('detail-grade-custom-wrapper').style.display=gradeManual?'flex':'none';$('detail-grade-custom').required=false;
 globalThis.SnoteManufacturerIcons?.refreshSelect?.($('detail-make'));
}
let snote282DetailOriginal=null,snote282DetailInitial='';
function snote282DetailState(){return JSON.stringify(['detail-make','detail-group','detail-generation','detail-grade','detail-model','detail-grade-custom'].map(id=>$(id).value));}
function initDetailCatalog(c){
 delete $('detail-model').dataset.snote334OcrIdentity;
 $('detail-model').value=c.model||'';
 $('detail-grade-custom').value='';
 snote282DetailOriginal=c;fillDetailCatalog('make');
 // Registration permits make and group alone. Restore only the saved levels,
 // even if the catalog currently offers a single generation or trim.
 const rows=domesticTaxonomy(),knownSelection=rows.some(x=>x.make===c.make&&x.group===c.group&&(!c.generation||x.model===c.generation));
 if(knownSelection){
  $('detail-make').value=c.make;fillDetailCatalog('group');
  $('detail-group').value=c.group;fillDetailCatalog('model');
  if(c.generation){$('detail-generation').value=c.generation;fillDetailCatalog('grade');}
  const savedId=c.taxonomyCatalogRef?.researchId,record=c.generation&&savedId&&rows.find(x=>x.id===savedId&&x.make===c.make&&x.group===c.group&&x.model===c.generation&&x.grade===(c.grade||'')&&x.subgrade===(c.subgrade||''));
  if(record)$('detail-grade').value=record.id;
  else if(c.grade||c.subgrade){const option=document.createElement('option');option.value='__existing__';option.textContent=catalogTrim(c);const existing={grade:c.grade,subgrade:c.subgrade},select=$('detail-grade'),before=[...select.options].find(item=>item.value==='__manual__'||item.value!==''&&snote341CompareCatalogGrades(existing,window.SnoteVehicleCatalog?.get(item.value)||{grade:item.textContent})<0);select.insertBefore(option,before||null);select.value=option.value;}
 }else{
  $('detail-make').value='__manual__';fillDetailCatalog('group');
 }
 syncDetailCatalog();snote282DetailInitial=snote282DetailState();
}
function getDetailModel(){
 const original=snote282DetailOriginal;
 const ocrIdentity=$('detail-model').dataset.snote334OcrIdentity;if(ocrIdentity&&original?.id===activeCarId){let identity;try{identity=JSON.parse(ocrIdentity);}catch{}const model=$('detail-model').value.trim();if(!identity||!model||model.length>200||/[\u0000-\u001f\u007f]/.test(model))throw Error('등록증에서 확인한 차명을 확인해 주세요.');return{...Object.fromEntries(['make','group','generation','grade','subgrade'].map(key=>[key,typeof identity[key]==='string'?identity[key]:''])),model,taxonomyCatalogRef:null};}
 if(original&&original.id===activeCarId&&snote282DetailInitial===snote282DetailState()){
  const identity=Object.fromEntries(['model','make','group','generation','grade','subgrade'].map(k=>[k,original[k]||'']));
  if(Object.hasOwn(original,'taxonomyCatalogRef'))identity.taxonomyCatalogRef=original.taxonomyCatalogRef;return identity;
 }
 const ids=['detail-make','detail-group','detail-generation'];
 if(ids.some(id=>$(id).value==='__manual__')){const model=$('detail-model').value.trim();if(!model)throw Error('수정할 차량명을 직접 입력해주세요.');return {model,make:'',group:'',generation:'',grade:'',subgrade:'',taxonomyCatalogRef:null};}
 const [make,group,generation]=ids.map(id=>$(id).value),record=snote282GradeRecord('detail');
 const existing=$('detail-grade').value==='__existing__',grade=existing?(original?.grade||''):$('detail-grade').value==='__manual__'?$('detail-grade-custom').value.trim():(record?.grade||''),subgrade=existing?(original?.subgrade||''):(record?.subgrade||'');
 if(!make||!group)throw Error('제조사와 모델명을 선택해주세요.');
 return {model:[make,generation||group,catalogTrim({grade,subgrade})].filter(Boolean).join(' '),make,group,generation,grade,subgrade,taxonomyCatalogRef:record?.researchId?window.SnoteVehicleCatalog.reference(record):existing?(original?.taxonomyCatalogRef||null):null};
}

/* v1.37 — 차량 상세: 0원은 대시로, 입력 중에는 숫자만 허용 */
function snote334RegistrationFormat(value){if(typeof value!=='string'||/[\u0000-\u001f\u007f]/.test(value))throw Error('형식은 제어문자 없이 200자 이내로 입력해 주세요.');const text=value.normalize('NFC').trim();if(text.length>200)throw Error('형식은 200자 이내로 입력해 주세요.');if(/^\d{6}[- ]?\d{7}$/.test(text))throw Error('형식이 개인식별번호 형식과 같아 저장할 수 없습니다. 등록증의 형식 및 제작연월을 확인해 주세요.');return text;}
function snote346ManufactureYearMonth(value){if(typeof value!=='string')throw Error('제작연월을 확인해 주세요.');const text=value.trim();if(text&&!/^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])$/.test(text))throw Error('제작연월은 연도와 월로 입력해 주세요.');return text;}
function snote346RegistrationCellParts(value){
 const original=String(value||''),normalized=original.replace(/[０-９]/g,digit=>String(digit.charCodeAt(0)-0xff10)).replace(/[．／－　]/g,mark=>({'．':'.','／':'/','－':'-','　':' '})[mark]);
 const date=/(^|[\s/|,;([（])((?:19|20)\d{2})\s*(?:년\s*|[./-]\s*)(\d{1,2})(?=$|[\s월일./|,;)\]）-])/.exec(normalized),modelYear=/(^|[\s/|,;([（])(?:19|20)\d{2}\s*년\s*형/.exec(normalized),first=[date,modelYear].filter(Boolean).sort((a,b)=>a.index-b.index)[0],month=date?Number(date[3]):0;
 return{registrationFormat:first?original.slice(0,first.index).replace(/[\s/|,;([（-]+$/,'').trim():original,manufactureYearMonth:date&&month>=1&&month<=12?date[2]+'-'+String(month).padStart(2,'0'):''};
}
function snote346RegistrationResult(fields){const cell=snote346RegistrationCellParts(fields.registrationFormat);return{...fields,registrationFormat:cell.registrationFormat,manufactureYearMonth:fields.manufactureYearMonth||cell.manufactureYearMonth};}
function snote334PlateKey(value){return String(value||'').normalize('NFKC').replace(/[\s.·-]/g,'');}
function snote334RebindPlateContext(context){const next=snoteVehicleContext();if(!next||next.actor!==context.actor||next.car!==context.car||next.id!==context.id||next.opening!==context.opening||next.cloud!==context.cloud)return false;if(next.scopeKey===context.scopeKey)return true;let prior,fresh;try{prior=JSON.parse(context.scopeKey);fresh=JSON.parse(next.scopeKey);}catch{return false;}if(!Array.isArray(prior)||!Array.isArray(fresh)||prior.length!==7||fresh.length!==7||!prior.every((value,index)=>index===4||value===fresh[index]))return false;context.scopeKey=next.scopeKey;return true;}
function readDetailMoney(value){return Number(String(value??'').replaceAll(',',''));}
function detailMoneyValue(value){
 const n=readDetailMoney(value);
 return Number.isFinite(n)&&n!==0?n.toLocaleString('ko-KR'):'';
}
function detailMoneyField(el){return el instanceof HTMLInputElement&&el.classList.contains('detail-money-input')}
function moneyInputWarning(){toast('숫자만 입력해주세요.');}
// 원화 원 단위의 정수만 지원합니다.
function validDetailMoney(text){const digits=String(text).replaceAll(',','');return /^[\d,]*$/.test(text)&&/^\d{0,13}$/.test(digits)&&(digits===''||Number(digits)<=1000000000000)}
function formatDetailMoneyInput(el){
 const raw=el.value;if(!raw)return;
 const start=el.selectionStart??raw.length,end=el.selectionEnd??start;
 const digitsBefore=position=>raw.slice(0,position).replace(/[^0-9]/g,'').length;
 const left=digitsBefore(start),right=digitsBefore(end),digits=raw.replaceAll(',','');
 const formatted=digits?Number(digits).toLocaleString('ko-KR'):'';if(formatted===raw)return;
 const position=count=>{if(!count)return 0;let seen=0;for(let i=0;i<formatted.length;i++)if(/[0-9]/.test(formatted[i])&&++seen===count)return i+1;return formatted.length;};
 el.value=formatted;el.setSelectionRange(position(left),position(right));
}
document.addEventListener('beforeinput',event=>{
 const el=event.target;
 if(!detailMoneyField(el)||event.isComposing||event.inputType==='historyUndo')return;
 if(event.inputType?.startsWith('delete')){
  const start=el.selectionStart,end=el.selectionEnd;
  if(start===end&&event.inputType==='deleteContentBackward'&&el.value[start-1]===','){event.preventDefault();el.setRangeText('',Math.max(0,start-2),start,'end');el.dispatchEvent(new Event('input',{bubbles:true}));}
  if(start===end&&event.inputType==='deleteContentForward'&&el.value[start]===','){event.preventDefault();el.setRangeText('',start,start+2,'end');el.dispatchEvent(new Event('input',{bubbles:true}));}
  return;
 }
 const typed=event.data;
 if(typed===null||typed===undefined)return;
 const start=el.selectionStart??el.value.length,end=el.selectionEnd??start;
 const value=el.value.slice(0,start)+typed+el.value.slice(end);
 if(!validDetailMoney(value)){event.preventDefault();moneyInputWarning()}
},true);
document.addEventListener('paste',event=>{
 const el=event.target;
 if(!detailMoneyField(el))return;
 const typed=event.clipboardData?.getData('text')||'';
 const start=el.selectionStart??el.value.length,end=el.selectionEnd??start;
 if(!validDetailMoney(el.value.slice(0,start)+typed+el.value.slice(end))){event.preventDefault();moneyInputWarning()}
},true);
document.addEventListener('input',event=>{
 const el=event.target;
 if(!detailMoneyField(el))return;
 if(!validDetailMoney(el.value)){
  const prior=el.dataset.lastValidMoney??'';
  el.value=prior;
  moneyInputWarning();
 }
 formatDetailMoneyInput(el);
 el.dataset.lastValidMoney=el.value;
},true);
document.addEventListener('focusin',event=>{
 if(detailMoneyField(event.target)){event.target.dataset.lastValidMoney=event.target.value;}
},true);
document.addEventListener('focusout',event=>{
 const el=event.target;if(!detailMoneyField(el))return;
 if(el.value===''||(el.closest('#vehicle-overlay')&&el.id!=='detail-acquisitionTax'&&readDetailMoney(el.value)===0))el.value='';
 else formatDetailMoneyInput(el);
 el.dataset.lastValidMoney=el.value;
},true);

for(const id of ['detail-buy','detail-sell']){const field=$(id);if(field)field.placeholder='0';}
function detailYearValue(car){
 if(typeof globalThis.SnoteVehicleYear?.value==='function')return globalThis.SnoteVehicleYear.value(car);const month=String(car?.yearMonth??'');return /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(month)&&Number(month.slice(0,4))===Number(car?.year)?month:String(car?.year??'');
}
function vehicleYearLabel(car,{empty='-',yearSuffix='년식'}={}){
 if(typeof globalThis.SnoteVehicleYear?.label==='function')return globalThis.SnoteVehicleYear.label(car,{empty,yearSuffix});
 const raw=detailYearValue(car).trim();if(!raw||raw==='0')return String(empty);
 const match=/^([0-9]{4})(?:[-/.](0?[1-9]|1[0-2]))?$/.exec(raw);if(!match)return raw+String(yearSuffix);
 const year=match[1].startsWith('20')?match[1].slice(2):match[1];return match[2]?year+'년'+Number(match[2])+'월':year+String(yearSuffix);
}
function detailYearLabel(car){return vehicleYearLabel(car,{empty:'연식 미입력'});}
function readDetailYearPatch(car){
 const field=$('detail-year');if(!field||field.value===detailYearValue(car))return {};
 const value=field.value.trim();if(!value)return {year:null,...(Object.hasOwn(car||{},'yearMonth')?{yearMonth:null}:{})};
 const match=/^([0-9]{4})(?:[-/.]?([0-9]{2}))?$/.exec(value),year=Number(match?.[1]);
 if(!match||!Number.isInteger(year)||year<1970||year>2035)throw Error('연식은 1970년부터 2035년 사이의 연도 또는 연·월(예: 2024-05)로 입력해 주세요.');
 const month=match[2];if(month&&(Number(month)<1||Number(month)>12))throw Error('연식의 월은 01월부터 12월 사이로 입력해 주세요.');
 return {year,...(month?{yearMonth:match[1]+'-'+month}:Object.hasOwn(car||{},'yearMonth')?{yearMonth:null}:{})};
}
function renderDetailIdentity(c){for(const[id,key]of[['detail-plate','plate'],['detail-registration-format','registrationFormat'],['detail-manufacture-year-month','manufactureYearMonth']]){const field=$(id);if(field){field.value=typeof c[key]==='string'?c[key]:'';field.readOnly=false;field.disabled=false;}}const parking=$('detail-parking-location');if(parking){parking.value=typeof c.parkingLocation==='string'?c.parkingLocation:'';parking.readOnly=false;parking.disabled=false;}initDetailCatalog(c);const year=$('detail-year');if(year){year.value=detailYearValue(c);year.readOnly=false;year.disabled=false;}$('detail-vin').value=c.vin||'';$('detail-km').value=c.km==null||String(c.km).trim()===''?'':formatKm(c.km);$('detail-purchase-date').value=c.purchaseAt||'';$('detail-extra').value=c.extra||'';$('detail-memo').value=typeof c.vehicleMemo==='string'?c.vehicleMemo:'';$('detail-memo').readOnly=false;setupColorSelect('detail',c.color||'');const sold=c.status==='판매완료';$('sold-info-section').style.display=sold?'block':'none';$('detail-sold-date').value=c.soldAt||'';$('detail-sold-price').value=sold&&c.soldPrice!=null&&c.soldPrice!==''?detailMoneyValue(c.soldPrice):'';}
// Per-vehicle entries are integer won, independent of the sale registration
// record (which is bound to a completed sale and may be removed on cancellation).
function vehicleIncomeRow({label='',amount=''}={}){
 return '<div class="income-row"><input class="income-label" type="text" maxlength="120" aria-label="수익 항목명" placeholder="수익 항목명" value="'+esc(label)+'"><input class="income-amount detail-money-input" type="text" inputmode="numeric" autocomplete="off" aria-label="수익 금액 (원)" placeholder="금액(원)" value="'+esc(amount)+'"><button class="repair-remove snote-detail-icon is-delete" type="button" onclick="removeVehicleIncomeRow(this)" aria-label="수익 항목 삭제" title="수익 항목 삭제">'+snote238VehicleIcon('remove')+'</button></div>';
}
function vehicleIncomeDraft(){
 return [...$('vehicle-income-items').children].map(row=>({label:row.querySelector('.income-label').value,amount:row.querySelector('.income-amount').value}));
}
function readVehicleIncome({draft=false}={}){
 return vehicleIncomeDraft().map(({label,amount})=>{
  label=label.trim();
  if(!amount&&(draft||!label))return null;
  if((!draft&&!label)||label.length>120||/[\u0000-\u001f\u007f]/.test(label))throw Error('수익 항목명을 입력해 주세요.');
  if(!draft&&/^\d{6}[- ]?\d{7}$/.test(label))throw Error('수익 항목명에 주민등록번호 형식의 숫자를 입력할 수 없습니다.');
  const amountWon=readDetailMoney(amount);
  if(draft&&amountWon===0)return null;
  if(!validDetailMoney(amount)||!Number.isSafeInteger(amountWon)||amountWon<=0)throw Error('수익 금액은 1원 이상으로 입력해 주세요.');
  return {label,amountWon};
 }).filter(Boolean);
}
function renderVehicleIncome(car){
 const host=$('vehicle-income-items'),panel=host.closest('.detail-income'),prior=$('vehicle-sale-income');
 panel.hidden=!car;host.replaceChildren();prior.hidden=true;prior.textContent='';$('vehicle-income-total').textContent='0원';
 if(!car)return;
 const rows=Array.isArray(car.vehicleIncomeItems)?car.vehicleIncomeItems:[];
 host.innerHTML=rows.length?rows.map(item=>vehicleIncomeRow({label:String(item?.label??''),amount:detailMoneyValue(item?.amountWon)})).join(''):vehicleIncomeRow();
 const registered=globalThis.SnoteSaleRegistrationModel?.incomeWon(car)||0;
 if(registered){prior.hidden=false;prior.textContent='판매 등록 시 입력한 수익 '+num(registered)+'원 포함';}
}
function addVehicleIncomeRow(){
 const host=$('vehicle-income-items');
 if(host.children.length>=40){toast('수익 항목은 최대 40개입니다.');return;}
 host.insertAdjacentHTML('beforeend',vehicleIncomeRow());
 host.lastElementChild.querySelector('.income-label').focus();updateDetailSummary();
}
function removeVehicleIncomeRow(button){
 const host=$('vehicle-income-items'),row=button.closest('.income-row'),next=row.nextElementSibling||row.previousElementSibling;
 row.remove();if(!host.children.length)host.innerHTML=vehicleIncomeRow();
 (next||host.firstElementChild).querySelector('.income-label').focus();updateDetailSummary();
}
function renderDetailCosts(c){renderVehicleIncome(c);syncLenderPicker(c.inventoryLender);for(const key of ['buy','sell']){const field=$('detail-'+key);field.value=detailMoneyValue(c[key]);field.placeholder='0';field.readOnly=false;field.disabled=false;} $('detail-inventory-loan').value=detailMoneyValue(inventoryLoanOf(c));const costs=normalizeCosts(c);$('detail-inventory-interest').value=detailMoneyValue(costs.inventoryInterest);delete $('detail-inventory-interest').dataset.snoteInterestAutomatic;$('detail-cost-fields').innerHTML=COST_FIELDS.map(([key,label])=>`<label>${label}<input class="detail-money-input" type="text" id="detail-${key}" value="${detailMoneyValue(costs[key])}" placeholder="-" autocomplete="off" spellcheck="false" inputmode="decimal" oninput="updateDetailSummary()" /></label>`).join('');if(c.costs?.acquisitionTax===0||c.costs?.acquisitionTax==='0')$('detail-acquisitionTax').value='0';renderRepairRows('detail',normalizeRepairItems(c));window.SnoteVehicleCostSettings?.renderCustomCostFields(c,{preserveDraft:false});void window.SnoteVehicleCostSettings?.refresh();updateDetailSummary()}
for(const id of ['detail-inventory-loan','detail-inventory-lender','detail-purchase-date','detail-sold-date'])for(const type of ['input','change'])document.getElementById(id)?.addEventListener(type,()=>{if(activeCarId)updateDetailSummary();});
function updateDetailSummary(){if(window.SnoteSharedVehicleDetail?.active())return window.SnoteSharedVehicleDetail.summary();try{
 const incomeTotal=$('vehicle-income-total');
 let income;
 try{income=vehicleIncomeWon(cars.find(car=>car.id===activeCarId),readVehicleIncome({draft:true}));incomeTotal.textContent=num(income)+'원';}
 catch(error){incomeTotal.textContent='입력 확인';throw error;}
 snote239DetailInterest();const costs=costInputs('detail');costs.additionalIncomeWon=income;const buy=readDetailMoney($('detail-buy').value);$('detail-cost-summary').innerHTML=summaryHTML(buy,readDetailMoney($('sold-info-section').style.display==='block'&&$('detail-sold-price').value?$('detail-sold-price').value:$('detail-sell').value),costs);const invested=buy+totals(buy,0,costs).direct-Number(costs.incomeTax||0),loan=cleanLoanInput('detail-inventory-loan'),cash=invested-loan;const metric=$('vehicle-cash-investment');if(metric){metric.textContent=num(cash)+'원';metric.classList.toggle('equity-negative',cash<0);}}catch(e){$('detail-cost-summary').textContent=e.message;const metric=$('vehicle-cash-investment');if(metric)metric.textContent='입력 확인';}finally{snoteRefreshVehiclePresentation();}}
let vehicleSaveSuccessTimer=null;
function hideVehicleSaveSuccess(){
 if(vehicleSaveSuccessTimer!==null){clearTimeout(vehicleSaveSuccessTimer);vehicleSaveSuccessTimer=null;}
 const success=document.getElementById('vehicle-save-success');
 if(success){success.classList.remove('visible');success.setAttribute('aria-hidden','true');}
}
function showVehicleSaveSuccess({closeAfterSave=true}={}){
 hideVehicleSaveSuccess();
 // Hide an earlier validation message so only the save confirmation is visible.
 if(typeof toastTimer!=='undefined')clearTimeout(toastTimer);
 if(document.getElementById('toast'))document.getElementById('toast').style.display='none';
 const success=document.getElementById('vehicle-save-success');
 const overlay=document.getElementById('vehicle-overlay');
 if(overlay)delete overlay.dataset.snoteHistoryDirty;
 if(!success||!overlay.classList.contains('open'))return;
 success.classList.add('visible');success.setAttribute('aria-hidden','false');
 const context=snoteVehicleContext();
 if(!closeAfterSave)return;
 vehicleSaveSuccessTimer=setTimeout(()=>{
   vehicleSaveSuccessTimer=null;
   if(snoteVehicleCurrent(context)&&!snoteVehicleHasChanges())closeVehicle({discard:true});
   else hideVehicleSaveSuccess();
 },1100);
}
// Only a user edit in this opening can post a correction. A render, input
// formatter, price edit or server refresh must not turn a blank into zero.
document.addEventListener('input',event=>{
 if(event.target?.id!=='detail-acquisitionTax'||!event.isTrusted)return;
 const base=snoteVehicleDraftBase;
 if(base&&snoteVehicleSameView(base.context))base.taxEdited=true;
},true);
function snotePrepareTaxCorrection(context,costs){
 const base=snoteVehicleDraftBase,car=context.car;
 if(!base||!snoteVehicleSameView(base.context)||base.taxFacts!==snotePurchaseTaxFacts(car))
  throw Error('차량 정보가 변경되었습니다. 최신 정보를 다시 열어 주세요.');
 const input=$('detail-acquisitionTax');
 if(!base.taxEdited||!input||input.disabled||input.readOnly||input.closest('[data-cost-setting][hidden]')){
  if(Object.hasOwn(car.costs||{},'acquisitionTax'))costs.acquisitionTax=car.costs.acquisitionTax;
  else delete costs.acquisitionTax;
  return null;
 }
 if(!Object.hasOwn(costs,'acquisitionTax'))throw Error('매입취득세를 입력해 주세요. 납부액이 없으면 0을 입력하세요.');
 if(!['admin','dealer'].includes(currentUser.role)||!canManageCar(car)||
   (context.cloud&&!window.snoteVehicleEditBridge?.context(String(car.id))?.canWrite))
  throw Error('매입취득세 수정 권한을 확인해 주세요.');
 if(costs.acquisitionTax===car.costs?.acquisitionTax)return null;
 return {car,before:base.taxFacts};
}
// The source review certifies only the original registration and classification.
// Stage a fresh evidence object so a failed save or discard can restore the old one.
function snoteRevokeChangedRegistrationReview(car,patch){
 const evidence=car.registrationEvidence;
 if(evidence?.reviewed!==true)return;
 const next={...car,...patch};
 if(!next.registrationEvidence)return;
 const text=v=>String(v??'').normalize('NFKC').trim();
 const differs=(a,b,keys)=>keys.some(key=>text(a?.[key])!==text(b?.[key]));
 const vin=v=>text(v).replace(/[\s-]/g,'').toUpperCase();
 const changed=snote334PlateKey(car.plate)!==snote334PlateKey(next.plate)||vin(car.vin)!==vin(next.vin)||
   differs(car,next,['model','make','group','generation','grade','subgrade','trim','year','yearMonth','registrationFormat','manufactureYearMonth'])||
   differs(car.taxonomyCatalogRef,next.taxonomyCatalogRef,['datasetVersion','researchId'])||
   differs(car.registrationDates,next.registrationDates,['modelYear','manufactureYear','firstRegistrationDate'])||
   differs(evidence,next.registrationEvidence,['name','format','make','category','origin','fuel','use','manufactureYearMonth','manufactureYear',
    'modelYear','firstRegistrationDate','engineType','specManagementNumber','seatingCapacity','maxPayloadKg','displacementCc','grossWeightKg','assisted']);
 if(changed)patch.registrationEvidence={...next.registrationEvidence,reviewed:false};
}
function saveVehicleCosts({closeAfterSave=true}={}){
 if(window.SnoteSharedVehicleDetail?.active())return window.SnoteSharedVehicleDetail.save({closeAfterSave});
 if(isAccountant())return saveAccountantVehicle({closeAfterSave});
 if(snote334MediaConflictCurrent()){toast('서류는 저장했습니다. 차량 정보가 변경되어 초안을 저장할 수 없습니다. 창을 닫고 최신 차량 정보를 다시 열어 주세요.');return Promise.resolve(false);}
 const context=snoteVehicleContext();if(!context){toast('로그인 및 차량 연결 상태를 확인해 주세요.');return Promise.resolve(false);}
 if(snoteVehicleSaveTask&&snoteVehicleCurrent(snoteVehicleSaveTask.context))return snoteVehicleSaveTask.promise;
 if(snote334RegistrationJob){
  snote334RegistrationStatus(snote334RegistrationJob,'저장을 시작해 진행 중인 분석을 중지했습니다.','info');
  snote334FinishRegistrationAnalysis();
 }
 const job={context,promise:null};snoteVehicleSaveTask=job;snoteVehicleSaveBusy(true);
 job.promise=(async()=>{const c=context.car;try{
 if(context.cloud){const ready=await window.zc86Cloud.flush();if(!snoteVehicleCurrent(context))return false;if(ready?.ok!==true||window.zc86Cloud.conflict)throw Error('기존 서버 저장 상태를 먼저 확인해 주세요.');snoteVehicleAcknowledgePending(context);}
 const vehicleMemo=$('detail-memo').value.replace(/\r\n?/g,'\n');if(vehicleMemo.length>2000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(vehicleMemo))throw Error('메모는 2,000자 이내로 입력해 주세요.');
 const parkingValue=$('detail-parking-location')?.value??(typeof c.parkingLocation==='string'?c.parkingLocation:'');if(parkingValue.length>60||/[\u0000-\u001f\u007f]/.test(parkingValue))throw Error('주차위치는 제어문자 없이 60자 이내로 입력해 주세요.');const parkingLocation=parkingValue.trim();
 const registrationFormat=snote334RegistrationFormat($('detail-registration-format')?.value??c.registrationFormat??'');
 const manufactureYearMonth=snote346ManufactureYearMonth($('detail-manufacture-year-month')?.value??c.manufactureYearMonth??'');
 const plate=String($('detail-plate')?.value??c.plate??'').normalize('NFKC').trim();if(plate!==String(c.plate||'')&&plate&&!zc77Valid('plate',plate))throw Error('차량번호를 확인해 주세요.');if(plate!==String(c.plate||'')&&plate&&cars.some(other=>other!==c&&other.ownerId===c.ownerId&&snote334PlateKey(other.plate)===snote334PlateKey(plate)))throw Error('같은 차량번호가 이미 등록되어 있습니다.');
 const identity=getDetailModel(),yearPatch=readDetailYearPatch(c),kmRaw=$('detail-km').value,km=parseMileage(kmRaw),color=$('detail-color').value,purchaseDateInput=$('detail-purchase-date').value;
 const purchaseAt=purchaseDateInput===''&&c.purchaseAt&&!SnoteSaleValidation.date(c.purchaseAt)?c.purchaseAt:purchaseDateInput;
 const keepMileageBlank=kmRaw===''&&(c.km==null||String(c.km).trim()==='');
 if(!keepMileageBlank&&(kmRaw===''||!Number.isInteger(km)||km<0||km>9999999))throw Error('주행거리는 0 이상의 정수로 입력해주세요.');if(purchaseAt&&purchaseAt!==c.purchaseAt&&!SnoteSaleValidation.date(purchaseAt))throw Error('매입 날짜를 확인해주세요.');
 snote239DetailInterest();
 const buy=readDetailMoney($('detail-buy').value),sell=readDetailMoney($('detail-sell').value),costs=costInputs('detail'),repairItems=getRepairItems('detail'),vehicleIncomeItems=readVehicleIncome(),inventoryLoan=cleanLoanInput('detail-inventory-loan');
 if(!Number.isSafeInteger(buy)||!Number.isSafeInteger(sell)||buy<0||sell<0||buy>1000000000000||sell>1000000000000)throw Error('매입가와 판매예정가를 확인하세요.');
 let soldAt=c.soldAt||'',soldPrice=c.soldPrice;
 if(c.status==='판매완료'){
  const saleDateInput=$('detail-sold-date').value,priceInput=$('detail-sold-price').value;
  soldAt=saleDateInput===(SnoteSaleValidation.date(c.soldAt)?c.soldAt:'')?c.soldAt:saleDateInput;
  soldPrice=priceInput===(c.soldPrice!=null&&c.soldPrice!==''?detailMoneyValue(c.soldPrice):'')?c.soldPrice:readDetailMoney(priceInput);
  const saleDraft={...c,purchaseAt,soldAt,soldPrice};
  if(SnoteSaleValidation.changed(c,saleDraft)){
   SnoteSaleValidation.validate(saleDraft);
   if(soldPrice!==c.soldPrice){const stamp=snoteVehicleDraftSignature();if(!await window.snoteConfirm('실제 판매가 '+num(soldPrice)+'원으로 저장하시겠습니까?',{isCurrent:()=>snoteVehicleCurrent(context)&&snoteVehicleDraftSignature()===stamp})||!snoteVehicleCurrent(context)||snoteVehicleDraftSignature()!==stamp)return false;}
  }
 }
 const customCosts=globalThis.SnoteCustomCosts.normalize(costs.customCosts,{strict:true});delete costs.customCosts;const customCostLabels={...globalThis.SnoteCustomCosts.labels(c.customCostLabels),...Object.fromEntries((window.SnoteVehicleCostSettings?.getConfig()?.customFields||[]).map(f=>[f.id,f.label]))};const inventoryLender=$('detail-inventory-lender').value;if(!snote169LenderAllowed(inventoryLender,c.inventoryLender))throw Error('재고금융사를 확인해주세요.');const submitted=snoteVehicleDraftSignature(),backup={...c},patch={...identity,...yearPatch,plate,registrationFormat,manufactureYearMonth,km:keepMileageBlank?'':formatKm(km),color,purchaseAt,vehicleMemo,parkingLocation,extra:$('detail-extra').value.trim(),vin:$('detail-vin').value.trim().toUpperCase(),buy,sell,costs,customCosts,customCostLabels,repairItems,...(vehicleIncomeItems.length||Object.hasOwn(c,'vehicleIncomeItems')?{vehicleIncomeItems}:{}),inventoryLoan,inventoryLender,soldAt,soldPrice};
 const registration=window.SnoteRegistrationDetail?.patch(c);
 if(registration)Object.assign(patch,registration);
 snoteRevokeChangedRegistrationReview(c,patch);
 const taxCorrection=snotePrepareTaxCorrection(context,costs);
 if(taxCorrection){
  const prior=c.inventoryAcquisitionTax||{};
  const edit={beforeWon:c.costs?.acquisitionTax??null,afterWon:costs.acquisitionTax,at:new Date().toISOString(),actor:currentUser.username};
  patch.inventoryAcquisitionTax={...prior,mode:'manual',corrections:[...(Array.isArray(prior.corrections)?prior.corrections:[]),edit]};
 }
 const interestSnapshot=globalThis.SnoteInventoryInterest?.snapshot({...c,...patch},snoteInventoryLendersFor({...c,...patch}));if(interestSnapshot)patch.inventoryInterestSnapshot=interestSnapshot;Object.assign(c,patch);
 if(!snote334RebindPlateContext(context)){for(const key of Object.keys(patch))if(!Object.hasOwn(backup,key))delete c[key];Object.assign(c,backup);throw Error('차량 연결 상태가 변경되었습니다. 다시 확인해 주세요.');}
 if(taxCorrection)taxCorrection.after=snotePurchaseTaxFacts(c);
 if(!persistCars(c.ownerId,null,taxCorrection)){for(const key of Object.keys(patch))if(!Object.hasOwn(backup,key))delete c[key];Object.assign(c,backup);snote334RebindPlateContext(context);throw Error('브라우저 저장에 실패했습니다.')}
 zc182SyncFinanceFromCar(c);
 const pending={context,submitted,revision:window.snoteVehicleWriteState?.(context.id)?.revision,undo(){const before={...c};for(const key of Object.keys(patch)){if(JSON.stringify(c[key])!==JSON.stringify(patch[key]))continue;if(Object.hasOwn(backup,key))c[key]=backup[key];else delete c[key];}if(!snote334RebindPlateContext(context)||!persistCars(c.ownerId,pending)){Object.assign(c,before);snote334RebindPlateContext(context);return false;}zc182SyncFinanceFromCar(c);return true;}};snote184SaleRestores.set(pending,{original:structuredClone(backup),facts:snote184SaleFacts(backup),submittedTax:snotePurchaseTaxFacts(c)});snoteVehicleUnconfirmedWrite=pending;
 if(context.cloud){const result=await window.zc86Cloud.flush();if(!snoteVehicleCurrent(context))return false;if(result?.ok!==true||window.zc86Cloud.conflict)throw Error('서버 저장을 확인하지 못했습니다. 입력 내용을 유지하고 다시 시도해 주세요.');}
 if(snoteVehicleUnconfirmedWrite===pending)snoteVehicleUnconfirmedWrite=null;
 if(!snoteVehicleCurrent(context))return false;
 if(context.cloud&&c.ownerId===currentUser.username&&c.registrationFormat&&snote334IndependentFamily(c)&&
    ['make','group','registrationFormat','vin','plate','generation','grade','subgrade','taxonomyCatalogRef'].some(k=>backup[k]!==c[k])){
  void window.SnoteRegistrationCatalog?.confirmFormat?.(c,window.snoteVehicleTaxonomyBridge?.context());
 }
 buildStats();renderCars();buildMenus();if(['finance','inventoryFinance'].includes(route))buildAlt();
 return snoteVehicleSaveFinished(context,submitted,{closeAfterSave});
 }catch(e){if(snoteVehicleCurrent(context))toast(e.message||'저장하지 못했습니다. 입력 내용을 확인해 주세요.');return false;}
 finally{if(snoteVehicleSaveTask===job){snoteVehicleSaveTask=null;if(snoteVehicleCurrent(context))snoteVehicleSaveBusy(false);}}
 })();return job.promise;
}

/* v1.63 · 모바일 메뉴 열기 / 닫기 */
let mobileDrawerLastFocus=null;
function openMobileDrawer(){
 if(window.innerWidth>760||!currentUser||document.body.classList.contains('mobile-drawer-visible'))return;
 const drawer=$('mobile-drawer'),trigger=$('mobile-menu-trigger');
 if(!drawer||!trigger)return;
 mobileDrawerLastFocus=document.activeElement;
 document.body.classList.add('mobile-drawer-visible');
 drawer.removeAttribute('inert');drawer.setAttribute('aria-hidden','false');
 trigger.setAttribute('aria-expanded','true');trigger.setAttribute('aria-label','메뉴 닫기');
 const active=drawer.querySelector('nav button.active');
 (active||drawer.querySelector('.mobile-drawer-close'))?.focus({preventScroll:true});
}
function closeMobileDrawer(){
 const drawer=$('mobile-drawer'),trigger=$('mobile-menu-trigger');
 if(!drawer)return;
 document.body.classList.remove('mobile-drawer-visible');
 drawer.setAttribute('aria-hidden','true');drawer.setAttribute('inert','');
 if(trigger){trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-label','메뉴 열기')}
 if(mobileDrawerLastFocus?.isConnected)mobileDrawerLastFocus.focus({preventScroll:true});
 mobileDrawerLastFocus=null;
}
function toggleMobileDrawer(){document.body.classList.contains('mobile-drawer-visible')?closeMobileDrawer():openMobileDrawer()}
document.addEventListener('keydown',event=>{if(window.SnoteMessages?.active())return;
 if(!document.body.classList.contains('mobile-drawer-visible'))return;
 if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();closeMobileDrawer();return;}
 if(event.key!=='Tab')return;
 const focusable=[...$('mobile-drawer').querySelectorAll('button:not([disabled]),summary,a[href],input:not([disabled])')].filter(el=>el.getClientRects().length);
 if(!focusable.length)return;
 const first=focusable[0],last=focusable[focusable.length-1];
 if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}
 else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}
},true);
window.addEventListener('resize',()=>{if(window.innerWidth>760&&document.body.classList.contains('mobile-drawer-visible'))closeMobileDrawer()});
/* 왼쪽 스와이프로 메뉴 닫기 */
let mobileDrawerSwipeX=null;
document.addEventListener('touchstart',event=>{if(document.body.classList.contains('mobile-drawer-visible')&&$('mobile-drawer').contains(event.target))mobileDrawerSwipeX=event.touches[0].clientX;else mobileDrawerSwipeX=null},{passive:true});
document.addEventListener('touchend',event=>{if(mobileDrawerSwipeX===null)return;const delta=event.changedTouches[0].clientX-mobileDrawerSwipeX;if(delta< -70)closeMobileDrawer();mobileDrawerSwipeX=null},{passive:true});

function zc81DashboardLockMark(id){
 if(!['finance','dashboard'].includes(id)||!currentUser||isAccountant()||!snoteFinanceLockEnabled())return '';
 const unlocked=zcDashboardUnlocked&&route===id&&(id!=='dashboard'||snoteHomeDashboardGrantKey===snotePurchaseContext()?.key);
 const status=unlocked?'잠금 해제':'잠김 · 비밀번호 확인 필요';
 return `<span class="zc81-dash-lock ${unlocked?'is-unlocked':'is-locked'}" role="img" aria-label="${status}" title="${status}">${ico(unlocked?'unlock':'lock')}</span>`;
}
function snoteRenderSettingsSections(){
 const nav=$('snote-settings-sections');if(!nav)return;
 const visible=!!currentUser&&!isAccountant()&&['settings','recycle'].includes(route);
 nav.hidden=!visible;if(!visible){nav.replaceChildren();return;}
 const general=isSnoteAdmin()?'기본 설정':'설정';
 nav.innerHTML=[['settings',general],['recycle','휴지통']].map(([page,label])=>`<button type="button" data-settings-page="${page}"${route===page?' aria-current="page"':''} onclick="navigate('${page}')">${label}</button>`).join('');
}
function snoteProfileSettingsMarkup(){return '<section id="snote-settings-profile" class="snote-settings-profile"><details id="snote-settings-profile-details"><summary><strong>프로필 설정</strong><span data-profile-settings-action>펼치기</span></summary><div id="snote-settings-profile-body"></div></details></section>';}
function snotePaymentSettingsMarkup(){return '<section id="snote-settings-payment" class="snote-payment-settings" aria-label="입금계좌 설정"><div id="snote-settings-payment-body"></div></section>';}
function snoteRenderDealerSettings(){
 if(!currentUser||isAccountant()||isSnoteAdmin())return;
 $('alt-title').style.display='none';$('alt-copy').style.display='none';
 $('alt-content').innerHTML=`<section class="snote-settings-home" aria-label="내 설정">${snoteProfileSettingsMarkup()}${snotePaymentSettingsMarkup()}${snoteGoogleCalendarSettingsMarkup()}${window.SnoteFinanceLock?.markup()||''}${window.SnoteDashboardDisplay?.markup()||''}${window.SnoteIdleSession?.markup()||''}${window.SnoteDealerFinanceRates?.markup()||''}<button type="button" class="snote-settings-recycle-link" aria-label="휴지통 열기" onclick="navigate('recycle')"><span class="snote-settings-recycle-symbol" aria-hidden="true">${ico('recycle')}</span><span><strong>휴지통</strong><small>삭제한 차량·고객정보·사진·서류를 확인하고 복원합니다.</small></span><span class="snote-settings-link-arrow" aria-hidden="true">›</span></button></section>`;
 snoteMountGoogleCalendarSettings();
}
window.addEventListener('snote:contract-office-ready',()=>{if(['contractOffice','contractArchive'].includes(route)&&isAccountant())buildAlt();});
window.addEventListener('snote:company-cars-ready',()=>{if(['contractOffice','contractArchive'].includes(route)&&isAccountant()&&!$('snote-contract-office'))buildAlt();});
function buildMenus(){
 snoteGoogleCalendarProfileEntry();
 const adm=isSnoteAdmin(),acct=isAccountant();
 const allowed=adm?['dashboard','buy','sell','finance','users','dealerForms','companyListings','companyBuy','prestock','inventoryFinance','monthly','settings']:
 acct?['dashboard','contractOffice','contractArchive','dealerForms','companyListings','buy','sell','prestock','inventoryFinance','monthly']:
 ['dashboard','buy','sell','finance','users','dealerForms','companyListings','dealerLookup','vehicleInspection','settings'];
 const nav=$('desktop-nav');
 if(acct){
  nav.dataset.accountantNavigation='true';
  if(window.SnoteAccountantNavigation)window.SnoteAccountantNavigation.renderMenu(nav,{route,hideScanner:snoteScannerMobile.matches,navigate:page=>navigate(page)});else nav.replaceChildren();
 }else{
 delete nav.dataset.accountantNavigation;
 const entries=Object.entries(pages).filter(([id])=>allowed.includes(id)&&(id!=='companyBuy'||snoteCanCompanyPurchase()));
 const button=([id,p])=>{
  const active=route===id||id==='settings'&&route==='recycle',label=id==='buy'?'매입관리':id==='sell'?'판매완료':p.title,lock=zc81DashboardLockMark(id),state=lock?(lock.includes('is-unlocked')?' · 잠금 해제':' · 잠김'):'';
  return `<button type="button" data-snote-icon-sizing="static" class="${active?'active':''}" data-page="${id}" data-nav-label="${label}" aria-label="${label+state}" title="${label}"${active?' aria-current="page"':''} onclick="navigate('${id}')">${snoteMenuIcon(id,p.icon)}<span class="snote-nav-label">${label}</span>${lock}</button>`;
 };
 let vehicles=false;
 nav.innerHTML=entries.map(entry=>{
  if(!['buy','sell'].includes(entry[0]))return button(entry);
  if(vehicles)return '';vehicles=true;
  const active=['buy','sell'].includes(route);
  return `<details class="snote-vehicle-menu${active?' contains-current':''}" data-nav-group="vehicles"${active?' open':''}><summary data-nav-label="차량 관리" aria-label="차량 관리" title="차량 관리">${snoteMenuIcon('vehicleManagement','cars')}<span class="snote-nav-label">차량 관리</span><svg class="snote-vehicle-menu-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary><div class="snote-vehicle-menu-items">${entries.filter(([id])=>['buy','sell'].includes(id)).map(button).join('')}</div></details>`;
 }).join('');
 }
 const items=acct?[['dashboard','홈','home'],['contractArchive','서류','document'],['buy','매입·매도','buy'],['inventoryFinance','재고금융','loan'],['monthly','운영 정산','calendar']]:
 [['dashboard','홈','home'],['buy','매입','buy'],['sell','판매','sold'],['finance','정산','profit'],['add','등록','plus']];
 $('bottom-nav').innerHTML=items.map(([id,label,icon])=>`<button data-snote-icon-sizing="static" aria-label="${label}" class="${id==='add'?'plus-tab ':''}${id===route||acct&&(id==='buy'&&['sell','acctCustomers'].includes(route)||id==='inventoryFinance'&&route==='prestock'||id==='contractArchive'&&['contractOffice','acctOperations'].includes(route))?'active':''}" onclick="${id==='add'?'openAdd()':`navigate('${id}')`}">${id==='add'?`<span class="mobile-plus">${snoteMenuIcon(id,icon)}</span>`:snoteMenuIcon(id,icon)}<span>${label}</span>${id==='finance'?zc81DashboardLockMark(id):''}</button>`).join('');
 const drawer=$('mobile-drawer-nav');if(drawer){
  if(acct){drawer.dataset.accountantNavigation='true';if(window.SnoteAccountantNavigation)window.SnoteAccountantNavigation.renderMenu(drawer,{route,hideScanner:true,navigate:page=>navigate(page)});else drawer.replaceChildren();}
  else{delete drawer.dataset.accountantNavigation;drawer.innerHTML=nav.innerHTML+`<button class="mobile-new-car" data-snote-icon-sizing="static" onclick="closeMobileDrawer();openAdd()">${snoteMenuIcon('add','plus')}<span>차량 신규 등록</span></button>`;}
  $('mobile-drawer-name').textContent=currentUser?.name||'사용자';
  $('mobile-drawer-role').textContent=adm?'관리자 · 모든 업무 권한':acct?'경리 · 상사 업무 관리':'딜러 · 내 차량 관리';
  $('mobile-drawer-avatar').textContent=(currentUser?.name||'S').slice(0,1);
 }
 snote239RenderAccountantTabs();
 window.snoteMountWorkspaceMenus?.();
}

function padMonth(d){return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`}
function monthMarginStats(key,rows=cars){const sold=rows.filter(c=>c.status==='판매완료' && typeof c.soldAt==='string' && c.soldAt.slice(0,7)===key);return {key,count:sold.length,margin:sold.reduce((sum,c)=>sum+totals(c.buy,salePrice(c),normalizeCosts(c)).margin,0)}}
function marginComparison(current,previous,kind){const diff=Math.round(current.margin-previous.margin);
 if(previous.count===0)return {tone:'same',label:'비교 기준 실적 없음',description:`${kind} 판매완료 0대`};
 const diffText=`${diff>0?'+':''}${num(diff)}원`;
 const percentage=previous.margin===0?'기준 수익 0원':`${Math.round(Math.abs(diff)/Math.abs(previous.margin)*100)}%`;
 return {tone:diff>0?'up':diff<0?'down':'same',label:`${diffText} ${diff>0?'↑':diff<0?'↓':'—'}`,description:`${kind} 대비 · ${percentage}`};
}
function snoteProfitHoldingDays(car){
 const day=value=>{if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;const [year,month,date]=value.split('-').map(Number);if(year<1||month<1||month>12||date<1||date>31)return null;const instant=new Date(0);instant.setUTCFullYear(year,month-1,date);return instant.getUTCFullYear()===year&&instant.getUTCMonth()===month-1&&instant.getUTCDate()===date?instant.getTime():null;};
 const start=day(car?.purchaseAt),end=day(car?.soldAt);return start===null||end===null||end<start?null:(end-start)/86400000;
}
function monthlyDashboardData(){const today=new Date(),year=today.getFullYear(),month=today.getMonth(),scopedRows=snoteFinanceScopeCars();
 const monthly=[];for(let i=5;i>=0;i--){const d=new Date(year,month-i,1);const m=monthMarginStats(padMonth(d),scopedRows);monthly.push({...m,label:`${d.getMonth()+1}월`})}
 const nowKey=padMonth(today), previousDate=new Date(year,month-1,1),yearDate=new Date(year-1,month,1);
 const current=monthMarginStats(nowKey,scopedRows),previous=monthMarginStats(padMonth(previousDate),scopedRows),lastYear=monthMarginStats(padMonth(yearDate),scopedRows);
 const sold=scopedRows.filter(c=>c.status==='판매완료'&&String(c.soldAt||'').slice(0,7)===nowKey),durations=sold.map(snoteProfitHoldingDays).filter(days=>days!==null);
 const purchased=scopedRows.filter(c=>String(c.purchaseAt||'').slice(0,7)===nowKey);
 return {series:monthly,current,previous,lastYear,purchasedCount:purchased.length,soldCount:sold.length,averageSaleDays:durations.length?durations.reduce((sum,days)=>sum+days,0)/durations.length:null,averageSaleCount:durations.length,previousLabel:`${previousDate.getFullYear()}.${String(previousDate.getMonth()+1).padStart(2,'0')}`,yearLabel:`${yearDate.getFullYear()}.${String(yearDate.getMonth()+1).padStart(2,'0')}`,currentLabel:`${year}.${String(month+1).padStart(2,'0')}`,deltaMonth:marginComparison(current,previous,'전달'),deltaYear:marginComparison(current,lastYear,'작년 동월')};
}
function marginTrendSVG(series){const width=690,height=276,left=86,right=46,top=32,bottom=43,chartW=width-left-right,chartH=height-top-bottom;
 if(!series.length)return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="최근 6개월 수익 및 판매대수 그래프"><text x="345" y="138" text-anchor="middle" fill="#91a0b1">판매 실적 없음</text></svg>`;
 const margins=series.map(m=>m.margin),minVal=Math.min(0,...margins),maxVal=Math.max(0,...margins);
 const scale=Math.max(50,maxVal-minVal),lower=minVal<0?minVal-scale*.12:0,upper=maxVal>0?maxVal+scale*.16:scale;
 const countUpper=Math.max(3,Math.ceil(Math.max(0,...series.map(m=>m.count))/3)*3),countY=v=>top+(1-v/countUpper)*chartH;
 const y=v=>top+(upper-v)/(upper-lower)*chartH,x=i=>left+chartW*(i/Math.max(1,series.length-1));
 const pts=series.map((m,i)=>[x(i),y(m.margin)]),curve=pts.map(([px,py],i)=>`${i?'L':'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' '),baseline=y(0),last=pts.at(-1);
 const area=curve+` L${last[0].toFixed(1)} ${baseline.toFixed(1)} L${pts[0][0].toFixed(1)} ${baseline.toFixed(1)} Z`;
 const grid=Array.from({length:4},(_,i)=>{const value=upper-i*(upper-lower)/3,yy=y(value),label=Math.abs(value)<1?'0':num(Math.round(value));return `<line x1="${left}" y1="${yy.toFixed(1)}" x2="${width-right}" y2="${yy.toFixed(1)}" stroke="#e9eef5" stroke-dasharray="4 5"/><text x="${left-10}" y="${(yy+4).toFixed(1)}" font-size="10" fill="#748699" text-anchor="end">${label}</text>`}).join('');
 const countAxis=Array.from({length:4},(_,i)=>{const count=countUpper-i*countUpper/3;return `<text x="${width-right+10}" y="${(countY(count)+4).toFixed(1)}" font-size="10" fill="#5378d4">${count}</text>`}).join('');
 const dots=series.map((m,i)=>`<circle cx="${x(i).toFixed(1)}" cy="${y(m.margin).toFixed(1)}" r="${i===series.length-1?5:3.7}" fill="${m.margin<0?'#d85b68':'#22ad83'}" stroke="#fff" stroke-width="2"/>`).join('');
 const countCurve=series.map((m,i)=>`${i?'L':'M'}${x(i).toFixed(1)} ${countY(m.count).toFixed(1)}`).join(' '),countDots=series.map((m,i)=>`<rect x="${(x(i)-3.5).toFixed(1)}" y="${(countY(m.count)-3.5).toFixed(1)}" width="7" height="7" rx="1.3" fill="#5077ee" stroke="#fff" stroke-width="1.5"/><text x="${x(i).toFixed(1)}" y="${(countY(m.count)+16).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="650" fill="#416cdb">${m.count}대</text>`).join('');
 const labels=series.map((m,i)=>`<text x="${x(i).toFixed(1)}" y="${height-12}" fill="${i===series.length-1?'#315efb':'#91a0b0'}" font-size="12" font-weight="${i===series.length-1?'800':'600'}" text-anchor="middle">${m.label}</text>`).join('');
 const targets=series.map((m,i)=>{const half=chartW/Math.max(2,(series.length-1)*2),start=Math.max(left,x(i)-half),end=Math.min(width-right,x(i)+half),label=`${m.label} · 수익 ${num(m.margin)}원 · 판매 ${m.count}대`;return `<g role="img" tabindex="0" data-month="${esc(m.key)}" data-count="${m.count}" data-tooltip="${esc(label)}" aria-label="${esc(label)}"><title>${esc(label)}</title><rect x="${start}" y="${top}" width="${end-start}" height="${chartH}" fill="transparent"/></g>`}).join('');
 return `<svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="최근 6개월 월별 수익 및 판매대수 그래프. 왼쪽 축 원, 오른쪽 축 대"><defs><linearGradient id="margin-gradient-115" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#4cc99a" stop-opacity=".16"/><stop offset="100%" stop-color="#4cc99a" stop-opacity=".015"/></linearGradient></defs><g data-profit-axis="margin"><text x="${left-10}" y="16" font-size="10" fill="#658675" text-anchor="end">수익 (원)</text>${grid}</g><g data-profit-axis="sales"><text x="${width-8}" y="16" font-size="10" fill="#5378d4" text-anchor="end">판매 (대)</text>${countAxis}</g><line x1="${left}" y1="${baseline.toFixed(1)}" x2="${width-right}" y2="${baseline.toFixed(1)}" stroke="#bbc9d9" stroke-width="1.2"/><g data-profit-series="margin"><path d="${area}" fill="url(#margin-gradient-115)"/><path d="${curve}" fill="none" stroke="#20aa83" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round"/>${dots}</g><g data-profit-series="sales"><path d="${countCurve}" fill="none" stroke="#5077ee" stroke-width="2.5" stroke-dasharray="6 4" stroke-linejoin="round"/>${countDots}</g>${labels}${targets}</svg>`;
}
function renderDashboardAnalytics(monthStats){const wrap=$('dashboard-analytics');if(!wrap)return;if(isAccountant()){wrap.innerHTML='';return}const s=monthStats||monthlyDashboardData();
 const compare=(title,date,period,delta)=>`<section class="profit-compare"><div class="profit-compare-label">${title}<span>${date}</span></div><strong class="profit-compare-value">${num(period.margin)}<small>원</small></strong><span class="profit-compare-delta ${delta.tone}">${delta.label}</span><p class="profit-compare-desc">${delta.description}</p></section>`;
 wrap.innerHTML=`<section class="panel"><div class="panel-head"><div><h2>이번달 수익 리포트</h2></div></div>
 <div class="analytics-shell"><div class="profit-overview"><div class="profit-hero"><div class="profit-hero-label"><span>이번달 수익</span><span class="profit-month-tag">${s.currentLabel}</span></div><div class="profit-main-number">${num(s.current.margin)}<small>원</small></div><div class="profit-subtext">판매완료 ${s.current.count}대 · 매입가와 입력된 부대비용을 차감한 추정치</div><div class="profit-average-days" data-valid-sales="${s.averageSaleCount}"><span>평균 판매기간</span><strong class="profit-average-value">${s.averageSaleDays===null?'—':s.averageSaleDays.toLocaleString('ko-KR',{maximumFractionDigits:1})+'일'}</strong><small>이번달 매도일 − 매입일 · 유효 ${s.averageSaleCount}대</small></div></div>
 <div class="profit-compare-grid">${compare('전달 대비',s.previousLabel,s.previous,s.deltaMonth)}${compare('작년 동월 대비',s.yearLabel,s.lastYear,s.deltaYear)}</div><p class="profit-note">※ 실적은 판매 완료일 기준이며, 수익에는 입력된 비용(소득세 항목 포함)을 반영합니다. 실제 회계상 순이익과 다를 수 있습니다.</p></div>
 <div class="profit-chart-card"><div class="profit-chart-head"><div><h3>최근 6개월 수익 · 판매대수</h3><p>판매완료 차량 기준 · 월별 실적</p></div><span class="profit-chart-tag">6개월 비교</span></div><div class="profit-chart-legend"><span class="profit-legend-margin">수익 · 왼쪽 축 (원)</span><span class="profit-legend-sales">판매대수 · 오른쪽 축 (대)</span></div><div class="profit-svg-wrap">${marginTrendSVG(s.series)}</div><div class="profit-chart-foot"><span>이번달 판매 <b>${s.soldCount}대</b></span><span>이번달 매입 <b>${s.purchasedCount}대</b></span><span>재고 <b>${snoteFinanceScopeCars().filter(c=>c.status!=='판매완료').length}대</b></span></div></div></div></section>`;
}

/* v1.44 · 경리 통합 현황: 모든 딜러 차량 합산 / 보유 재고만 금융 사용액에 포함 */
let ACC44_LENDER_LIMITS=[['KB캐피탈',1500000000],['JB우리금융',800000000],['메리츠',500000000],['현대캐피탈',1000000000]]; // unit: 원
function buildStats(){if(isAccountant()){if($('stats'))$('stats').innerHTML='';snoteCloseFinanceDetail();return;}const m=snoteDealerFinanceModel();const monthStats=monthlyDashboardData();
 const qBuy=$('quick-buy-count'),qSell=$('quick-sell-count'),qMargin=$('quick-margin');
 if(qBuy)qBuy.textContent=m.inventoryCount+'대';if(qSell)qSell.textContent=snoteFinanceScopeCars().filter(c=>c.status==='판매완료').length+'대';if(qMargin)qMargin.textContent=num(monthStats.current.margin)+'원';
 const dat=[['재고 차량',`${m.inventoryCount} <span class="unit">대</span>`,'현재 판매중인 내 재고','cars','',''],['재고차량 총 예상수익',`${num(m.projected)} <span class="unit">원</span>`,'재고 판매예정가 - 매입원가·부대비용','profit','green',''],['이번달 판매',`${m.sales.count} <span class="unit">대</span>`,'이번달 판매 완료 기준','sold','orange','sales'],['이번달 수익',`${num(m.profit.total)} <span class="unit">원</span>`,'이번달 판매완료 차량 기준','profit','purple','profit'],['재고대출금 총액',`${num(m.loans.total)} <span class="unit">원</span>`,'보유 재고의 대출 잔액 합계','bank','orange','loans'],['현금 투자금',`${num(m.cash.total)} <span class="unit">원</span>`,'매입가 + 비용(재고 이자 포함·소득세 제외) - 대출금','dollar','green','cash']];
 const card=x=>{const inner=`<div class="stat-top"><span class="label">${x[0]}</span><span class="stat-icon ${x[4]}">${ico(x[3])}</span></div><div class="value">${x[1]}</div><div class="stat-note">${x[2]}</div>`;return x[5]?`<button type="button" class="stat stat-detail" data-finance-detail="${x[5]}" aria-haspopup="dialog" aria-label="${x[0]} ${esc(x[1].replace(/<[^>]+>/g,'').replace(/\s+/g,' ').trim())} · 내역 보기">${inner}<span class="stat-detail-hint" aria-hidden="true">내역 보기 ›</span></button>`:`<div class="stat">${inner}</div>`};
 const stats=$('stats');if(stats){stats.innerHTML=dat.map(card).join('');for(const button of stats.querySelectorAll('[data-finance-detail]'))button.addEventListener('click',()=>snoteOpenFinanceDetail(button.dataset.financeDetail,button));}renderDashboardAnalytics(monthStats);snoteSyncFinanceDetail();
}
/* v2.373 · 수익·정산 카드: 로그인한 딜러·관리자 본인 차량만 계산한다(이름·전체 필터와 무관). */
function snoteFinanceOwner(){return currentUser&&!isAccountant()&&typeof currentUser.username==='string'&&currentUser.username?currentUser.username:null}
function snoteFinanceScopeCars(owner=snoteFinanceOwner()){return owner?cars.filter(c=>c&&c.ownerId===owner):[]}
function snoteFinanceCarName(c){return String(c?.model||c?.name||'차량').trim()||'차량'}
function snoteFinanceCostLabel(key){if(key==='repair')return '수리비';if(key==='inventoryInterest')return '재고이자';return (COST_FIELDS.find(([field])=>field===key)||[key,key])[1]}
// One car's cost items, in won. The same numbers normalizeCosts/totals use.
function snoteFinanceCostItems(c,{withIncomeTax=true}={}){
 const costs=normalizeCosts(c),items=[];
 for(const key of DIRECT_COST_KEYS){if(key==='incomeTax'&&!withIncomeTax)continue;items.push({key,label:snoteFinanceCostLabel(key),amount:Number(costs[key]||0)});}
 const names=globalThis.SnoteCustomCosts.labels(c?.customCostLabels);
 for(const [key,amount] of Object.entries(costs.customCosts||{}))items.push({key:'custom:'+(names[key]||'기타 추가비용'),label:names[key]||'기타 추가비용',amount:Number(amount||0)});
 return items;
}
function snoteFinanceSumItems(rows,options){const map=new Map();for(const c of rows)for(const item of snoteFinanceCostItems(c,options)){const row=map.get(item.key)||{label:item.label,amount:0};row.amount+=item.amount;map.set(item.key,row);}return [...map.values()]}
function snoteDealerFinanceModel(rows=snoteFinanceScopeCars(),now=new Date()){
 const unsold=rows.filter(c=>c.status!=='판매완료'),monthKey=padMonth(now);
 const sold=rows.filter(c=>c.status==='판매완료'&&typeof c.soldAt==='string'&&c.soldAt.slice(0,7)===monthKey).sort((a,b)=>String(a.soldAt).localeCompare(String(b.soldAt))||snoteFinanceCarName(a).localeCompare(snoteFinanceCarName(b),'ko'));
 const projected=unsold.reduce((sum,c)=>sum+totals(c.buy,c.sell,normalizeCosts(c)).margin,0);
 // 현금 투자금 = 매입가 + 비용(재고이자 포함·소득세 제외) − 재고대출금
 const cashBuy=unsold.reduce((sum,c)=>sum+Number(c.buy||0),0),cashCosts=snoteFinanceSumItems(unsold,{withIncomeTax:false});
 const inventoryTotal=unsold.reduce((sum,c)=>sum+inventoryInvestmentOf(c),0),loans=unsold.reduce((sum,c)=>sum+inventoryLoanOf(c),0);
 const lenders=new Map();for(const c of unsold){const amount=inventoryLoanOf(c);if(amount<=0)continue;const name=String(c.inventoryLender||'').trim(),key=name||'';const row=lenders.get(key)||{name:name||'금융사 미지정',unassigned:!name,count:0,amount:0};row.count++;row.amount+=amount;lenders.set(key,row);}
 const lenderRows=[...lenders.values()].sort((a,b)=>a.unassigned-b.unassigned||b.amount-a.amount||a.name.localeCompare(b.name,'ko'));
 // 이번달 수익 = 실제 매출 + 추가 수입 − 매입가 − 비용(소득세 포함)
 const saleRows=sold.map(c=>{const costs=normalizeCosts(c),t=totals(c.buy,salePrice(c),costs);return {id:String(c.id),soldAt:c.soldAt,name:snoteFinanceCarName(c),make:c.make||c.brand||c.manufacturer||c.taxonomyCatalogRef?.make,plate:String(c.plate||''),price:salePrice(c),income:Number(costs.additionalIncomeWon||0),buy:Number(c.buy||0),costs:t.direct,margin:t.margin};});
 const revenue=saleRows.reduce((s,r)=>s+r.price,0),income=saleRows.reduce((s,r)=>s+r.income,0),soldBuy=saleRows.reduce((s,r)=>s+r.buy,0),soldCosts=snoteFinanceSumItems(sold),margin=saleRows.reduce((s,r)=>s+r.margin,0);
 return {owner:rows[0]?.ownerId??null,monthKey,monthLabel:`${now.getFullYear()}.${String(now.getMonth()+1).padStart(2,'0')}`,inventoryCount:unsold.length,projected,
  cash:{count:unsold.length,buy:cashBuy,costs:cashCosts,inventoryTotal,loans,total:inventoryTotal-loans},
  loans:{total:loans,count:lenderRows.reduce((s,r)=>s+r.count,0),rows:lenderRows},
  profit:{count:saleRows.length,revenue,income,buy:soldBuy,costs:soldCosts,total:margin,rows:saleRows},
  sales:{count:saleRows.length,total:revenue,rows:saleRows}};
}
const SNOTE_FINANCE_DETAILS={sales:'이번달 판매 차량',profit:'이번달 수익 내역',loans:'재고대출금 내역',cash:'현금 투자금 내역'};
let snoteFinanceDetailState=null;
function snoteFinanceWon(n){return num(n)+'원'}
function snoteFinanceLine(label,amount,{minus=false,total=false,note=''}={}){return `<div class="snote-fd-line${minus?' is-minus':''}${total?' is-total':''}"><span>${esc(label)}${note?`<small>${esc(note)}</small>`:''}</span><strong>${minus&&amount!==0?'− ':''}${snoteFinanceWon(amount)}</strong></div>`}
function snoteFinanceCostLines(items,{minus=false}={}){const used=items.filter(item=>item.amount!==0);return used.length?used.map(item=>snoteFinanceLine(item.label,item.amount,{minus})).join(''):snoteFinanceLine('입력된 비용',0,{minus})}
function snoteFinanceTable(head,rows,foot,kind=''){return `<div class="snote-fd-table-wrap"><table class="snote-fd-table${kind?' snote-fd-cards snote-fd-'+kind:''}"><thead><tr>${head.map(([label,cls])=>`<th${cls?` class="${cls}"`:''} scope="col">${esc(label)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody>${foot?`<tfoot>${foot}</tfoot>`:''}</table></div>`}
function snoteFinanceEmpty(text){return `<p class="snote-fd-empty" role="status">${esc(text)}</p>`}
function snoteFinanceDetailHTML(kind,m){
 if(kind==='cash'){const c=m.cash;return `<p class="snote-fd-lead">보유 재고 ${c.count}대 · 매입가와 비용(재고이자 포함·소득세 제외)에서 재고대출금을 뺀 금액입니다.</p>${c.count?`<div class="snote-fd-lines">${snoteFinanceLine('매입가 합계',c.buy,{note:`${c.count}대`})}${snoteFinanceCostLines(c.costs)}${snoteFinanceLine('투입 금액 소계',c.inventoryTotal,{total:true})}${snoteFinanceLine('재고대출금 차감',c.loans,{minus:true})}${snoteFinanceLine('현금 투자금',c.total,{total:true})}</div>`:snoteFinanceEmpty('보유 중인 재고 차량이 없습니다.')}`;}
 if(kind==='loans'){const l=m.loans;return `<p class="snote-fd-lead">보유 재고 중 재고대출금이 있는 차량 ${l.count}대의 잔액입니다.</p>${l.rows.length?snoteFinanceTable([['금융사'],['대수','num'],['잔액','num']],l.rows.map(r=>`<tr${r.unassigned?' class="is-unassigned"':''}><td class="snote-fd-lender">${esc(r.name)}</td><td class="num">${r.count}대</td><td class="num">${snoteFinanceWon(r.amount)}</td></tr>`).join(''),`<tr><th scope="row">합계</th><td class="num">${l.count}대</td><td class="num">${snoteFinanceWon(l.total)}</td></tr>`):snoteFinanceEmpty('재고대출금이 있는 보유 차량이 없습니다.')}`;}
 if(kind==='profit'){const p=m.profit;return `<p class="snote-fd-lead">${esc(m.monthLabel)} 판매완료 ${p.count}대 기준입니다. 비용에는 소득세 항목도 포함됩니다.</p>${p.count?`<div class="snote-fd-lines">${snoteFinanceLine('실제 매출(판매가 합계)',p.revenue,{note:`${p.count}대`})}${p.income?snoteFinanceLine('추가 수입',p.income):''}${snoteFinanceLine('매입가 합계',p.buy,{minus:true})}${snoteFinanceCostLines(p.costs,{minus:true})}${snoteFinanceLine('이번달 수익',p.total,{total:true})}</div><h3 class="snote-fd-sub">차량별 손익</h3>${snoteFinanceTable([['판매일'],['차량'],['매출','num'],['매입가','num'],['비용','num'],['손익','num']],p.rows.map(r=>`<tr><td class="snote-fd-date" data-label="판매일">${esc(r.soldAt)}</td><td class="snote-fd-car" data-label="차량">${esc(globalThis.SnoteVehicleListName?.format(r.name,r.make)??r.name)}${r.plate?`<small>${esc(r.plate)}</small>`:''}</td><td class="num" data-label="매출">${snoteFinanceWon(r.price+r.income)}</td><td class="num" data-label="매입가">${snoteFinanceWon(r.buy)}</td><td class="num" data-label="비용">${snoteFinanceWon(r.costs)}</td><td class="num snote-fd-key ${r.margin<0?'is-loss':'is-gain'}" data-label="손익">${snoteFinanceWon(r.margin)}</td></tr>`).join(''),`<tr><th scope="row" colspan="5">합계</th><td class="num" data-label="손익 합계">${snoteFinanceWon(p.total)}</td></tr>`,'profit')}`:snoteFinanceEmpty('이번달 판매완료 차량이 없습니다.')}`;}
 const s=m.sales;return `<p class="snote-fd-lead">${esc(m.monthLabel)} 판매완료 ${s.count}대입니다.</p>${s.count?snoteFinanceTable([['판매일'],['차명'],['차량번호'],['실판매가','num']],s.rows.map(r=>`<tr><td class="snote-fd-date" data-label="판매일">${esc(r.soldAt)}</td><td class="snote-fd-car" data-label="차명">${esc(globalThis.SnoteVehicleListName?.format(r.name,r.make)??r.name)}</td><td class="snote-fd-plate" data-label="차량번호">${esc(r.plate||'—')}</td><td class="num snote-fd-key" data-label="실판매가">${snoteFinanceWon(r.price)}</td></tr>`).join(''),`<tr><th scope="row" colspan="3">합계 ${s.count}대</th><td class="num" data-label="실판매가 합계">${snoteFinanceWon(s.total)}</td></tr>`,'sales'):snoteFinanceEmpty('이번달 판매완료 차량이 없습니다.')}`;
}
function snoteFinanceDetailDialog(){let dialog=$('snote-finance-detail');if(dialog)return dialog;dialog=document.createElement('dialog');dialog.id='snote-finance-detail';dialog.className='snote-fd';dialog.setAttribute('aria-labelledby','snote-fd-title');dialog.innerHTML='<div class="snote-fd-panel"><header class="snote-fd-head"><div><h2 id="snote-fd-title"></h2><p id="snote-fd-month"></p></div><button type="button" class="snote-fd-close" aria-label="닫기">×</button></header><div class="snote-fd-body" id="snote-fd-body"></div></div>';
 dialog.querySelector('.snote-fd-close').addEventListener('click',()=>snoteCloseFinanceDetail());
 dialog.addEventListener('click',event=>{if(event.target===dialog)snoteCloseFinanceDetail();});
 dialog.addEventListener('close',()=>{if(dialog.open)return;const state=snoteFinanceDetailState;snoteFinanceDetailState=null;$('snote-fd-body')?.replaceChildren();if(!state||route!=='finance'||snoteFinanceOwner()!==state.owner)return;const target=state.opener?.isConnected?state.opener:document.querySelector(`#stats [data-finance-detail="${state.kind}"]`);target?.focus();});
 document.body.append(dialog);return dialog;}
function snoteRenderFinanceDetail(){const state=snoteFinanceDetailState,dialog=$('snote-finance-detail');if(!state||!dialog)return;dialog.dataset.kind=state.kind;const m=snoteDealerFinanceModel(snoteFinanceScopeCars(state.owner));$('snote-fd-title').textContent=SNOTE_FINANCE_DETAILS[state.kind];$('snote-fd-month').textContent=state.kind==='sales'||state.kind==='profit'?m.monthLabel+' · 판매완료일 기준':'보유 재고 기준';$('snote-fd-body').innerHTML=snoteFinanceDetailHTML(state.kind,m);}
function snoteOpenFinanceDetail(kind,opener){const owner=snoteFinanceOwner();if(!owner||!Object.hasOwn(SNOTE_FINANCE_DETAILS,kind)||route!=='finance')return false;const dialog=snoteFinanceDetailDialog();snoteFinanceDetailState={kind,owner,opener:opener||null};snoteRenderFinanceDetail();if(!dialog.open){if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');}dialog.querySelector('.snote-fd-close').focus();return true;}
function snoteCloseFinanceDetail(){const dialog=$('snote-finance-detail');if(!dialog)return;if(dialog.open&&typeof dialog.close==='function')dialog.close();else{dialog.removeAttribute('open');snoteFinanceDetailState=null;$('snote-fd-body')?.replaceChildren();}}
// 저장·판매·계정 전환 뒤: 같은 사람이 정산 화면에 있으면 새 숫자로 다시 그리고, 아니면 닫는다.
function snoteSyncFinanceDetail(){const state=snoteFinanceDetailState;if(!state)return;if(route!=='finance'||snoteFinanceOwner()!==state.owner){snoteCloseFinanceDetail();return;}snoteRenderFinanceDetail();}
window.snoteCloseFinanceDetail=snoteCloseFinanceDetail;
/* The sales period is a view filter. Vehicle records and dashboard totals stay independent. */
let snote226SalesMonth='current';
function snote226CurrentSalesMonth(){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit'}).formatToParts(new Date());
 return parts.find(part=>part.type==='year').value+'-'+parts.find(part=>part.type==='month').value;
}
function snote226IsSalesMonth(value){return typeof value==='string'&&/^(?!0000)\d{4}-(?:0[1-9]|1[0-2])$/.test(value);}
function snote226ActiveSalesMonth(){return snote226SalesMonth==='current'?snote226CurrentSalesMonth():snote226SalesMonth;}
function snote226ResetSalesMonth(){snote226SalesMonth='current';}
function snote226SoldMonth(car){const month=snotePurchaseDateSortKey(car?.soldAt).slice(0,7);return snote226IsSalesMonth(month)?month:'';}
function snote226SalesMonthMatches(car,selected=snote226ActiveSalesMonth()){
 return selected==='all'||(selected==='undated'?!snote226SoldMonth(car):snote226SoldMonth(car)===selected);
}
function snote226SetSalesMonth(value){
 snote226SalesMonth=['current','all','undated'].includes(value)||snote226IsSalesMonth(value)?value:'current';renderCars();
}
function snote226ShiftSalesMonth(value,offset){
 if(!snote226IsSalesMonth(value))return null;
 const [year,month]=value.split('-').map(Number),absolute=year*12+month-1+offset,nextYear=Math.floor(absolute/12),nextMonth=absolute%12+1;
 return nextYear>=1&&nextYear<=9999?String(nextYear).padStart(4,'0')+'-'+String(nextMonth).padStart(2,'0'):null;
}
function snote226MoveSalesMonth(offset){const next=snote226ShiftSalesMonth(snote226ActiveSalesMonth(),offset);if(next)snote226SetSalesMonth(next);}
function snote226SalesMonthLabel(value){return value==='all'?'전체 기간':value==='undated'?'판매일 확인 필요':Number(value.slice(0,4))+'년 '+Number(value.slice(5))+'월';}
function snote226RenderSalesMonth(count){
 const host=$('snote-sales-month-filter');host.hidden=route!=='sell';if(host.hidden)return;
 const selected=snote226ActiveSalesMonth(),current=snote226CurrentSalesMonth(),months=new Set([current]);
 if(snote226IsSalesMonth(selected))months.add(selected);
 for(const car of cars){if(car.status!=='판매완료')continue;const month=snote226SoldMonth(car);if(snote226IsSalesMonth(month))months.add(month);}
 const select=$('snote-sales-month'),options=[];
 for(const month of [...months].sort().reverse()){const option=document.createElement('option');option.value=month;option.textContent=snote226SalesMonthLabel(month);options.push(option);}
 for(const [value,label]of [['all','전체 기간'],['undated','판매일 확인 필요']]){const option=document.createElement('option');option.value=value;option.textContent=label;options.push(option);}
 const optionKey=JSON.stringify(options.map(option=>[option.value,option.textContent]));if(select.dataset.snoteMonths!==optionKey){select.replaceChildren(...options);select.dataset.snoteMonths=optionKey;}select.value=selected;
 $('snote-sales-month-prev').disabled=!snote226ShiftSalesMonth(selected,-1);$('snote-sales-month-next').disabled=!snote226ShiftSalesMonth(selected,1);
 $('snote-sales-current-month').setAttribute('aria-pressed',String(selected===current));$('snote-sales-month-count').textContent=count+'대';
}
function snoteListCanSearchFormat(){
 return (route==='buy'||route==='sell')&&['admin','dealer'].includes(currentUser?.role)&&!!currentUser.username;
}
function snoteListRegistrationFormat(car){
 if(!snoteListCanSearchFormat()||car.ownerId!==currentUser.username||window.SnoteReceivedVehicleList?.has?.(car)||typeof car.registrationFormat!=='string')return '';
 try{return snote334RegistrationFormat(car.registrationFormat);}catch{return '';}
}
function snoteListFormatKey(value){return value.normalize('NFKC').toLowerCase().replace(/[\s-]+/g,'');}
function getFiltered(prefix){
 const input=$(prefix+'-query'),searchFormat=prefix==='list'&&snoteListCanSearchFormat();
 if(prefix==='list'&&input){
  const placeholder=searchFormat?'차명·차량번호·형식 검색':'차량명 또는 차량번호 검색';
  if(input.placeholder!==placeholder)input.placeholder=placeholder;
 }
 if(isAccountant()&&window.snoteCompanyPurchaseIsReady?.()!==true)return [];
 const query=(input?.value||'').trim().toLowerCase(),formatQuery=searchFormat?snoteListFormatKey(query):'';
 const filter=$(prefix+'-filter')?.value||'all',salesMonth=prefix==='list'&&route==='sell'?snote226ActiveSalesMonth():null;
const candidates=prefix==='list'&&route==='buy'&&!isAccountant()?[...cars,...(window.SnoteReceivedVehicleList?.rows?.()||[])]:cars;
return candidates.filter(c=>{
 const scoped=route!=='sell'?c.status!=='판매완료':c.status==='판매완료';
 const ownerScoped=isAccountant()?window.snoteCompanyPurchaseBridge?.carAllowed?.(c)===true:route==='buy'&&window.SnoteReceivedVehicleList?.has?.(c)===true||!isPurchaseListRoute()||snotePurchaseCarVisible(c),dealer=route==='buy'&&!isAccountant()?'all':accountantFilter();
 return ownerScoped&&scoped&&(prefix!=='list'||window.snoteWorkPriorityFilter?.matches?.(c,route)!==false)&&(salesMonth===null||snote226SalesMonthMatches(c,salesMonth))&&(dealer==='all'||c.ownerId===dealer)&&((c.model+' '+c.plate+' '+(window.SnoteReceivedVehicleList?.ownerLabel?.(c)||dealerLabel(c))).toLowerCase().includes(query)||
   (formatQuery&&snoteListFormatKey(snoteListRegistrationFormat(c)).includes(formatQuery)))&&(filter==='all'||c.status===filter);
})
}
/* v1.39 reference image hierarchy: real car photo > user-provided licensed model photo > illustrative placeholder.
   Model photos and CSV are local per-account and NOT scraped from HeyDealer. */
let modelPhotos=[],modelPhotoUrls=[];
function modelImageKey(c,withTrim=true){
 const parts=[c.make||'',c.group||'',c.generation||c.model||''];
 if(withTrim&&c.grade)parts.push(c.grade);
 return parts.map(x=>String(x).trim().toLocaleLowerCase('ko')).join('|');
}
function matchingModelPhoto(c){
 const exact=modelImageKey(c,true);
 let r=modelPhotos.find(x=>x.keySuffix===exact);
 if(!r)r=modelPhotos.find(x=>x.keySuffix===modelImageKey(c,false));
 if(!r&&c.make&&c.group){const prefix=[c.make,c.group].map(x=>String(x).trim().toLocaleLowerCase('ko')).join('|')+'|';r=modelPhotos.find(x=>x.keySuffix===prefix+'*')}
 return r||null;
}
/* v1.40: one identical placeholder for every car without real photos.
   Previously imported model photos remain in local storage but are no longer displayed. */
const SNOTE_DEFAULT_IMAGE='assets/vehicle-placeholder.webp?v=2.187';
function fallbackImage(c){return {src:SNOTE_DEFAULT_IMAGE,licensed:false,label:'기본 이미지'};}
async function refreshModelPhotos(){
 modelPhotoUrls.forEach(url=>URL.revokeObjectURL(url));modelPhotoUrls=[];modelPhotos=[];
 if(!fileDB||!currentUser||!fileDB.objectStoreNames.contains('modelPhotos'))return;
 const records=await new Promise((resolve,reject)=>{const req=fileDB.transaction('modelPhotos','readonly').objectStore('modelPhotos').getAll();req.onsuccess=()=>resolve(req.result||[]);req.onerror=()=>reject(req.error)});
 for(const r of records.filter(x=>x.ownerId===currentUser?.username)){r.url=URL.createObjectURL(r.blob);modelPhotoUrls.push(r.url);modelPhotos.push(r)}
}
async function saveReferencePhoto(event){const file=event.target.files?.[0];event.target.value='';if(!file||!activeCarId||!currentUser||!fileDB)return;
 if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>10*1024*1024){toast('JPG/PNG/WEBP 이미지 10MB 이하만 등록할 수 있습니다.');return}
 const c=cars.find(x=>x.id===activeCarId&&canManageCar(x));if(!c)return;
 const keySuffix=modelImageKey(c),key=c.ownerId+'|'+keySuffix;
 const current=snote253MessageCurrent(()=>cars.includes(c)&&canManageCar(c)&&modelImageKey(c)===keySuffix);
 if(!await window.snoteConfirm('이 사진을 같은 세부모델/트림의 기본 참고 이미지로 저장할까요? 사용 권한이 있는 사진만 등록해 주세요.',{isCurrent:current})||!current())return;
 try{await new Promise((resolve,reject)=>{const tx=fileDB.transaction('modelPhotos','readwrite');tx.objectStore('modelPhotos').put({key,keySuffix,ownerId:c.ownerId,filename:file.name,blob:file,createdAt:Date.now()});tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});await refreshModelPhotos();renderCars();renderVehicle();toast('이 모델의 기본 참고 사진을 저장했습니다. 실제 차량 사진을 올리면 자동으로 대체됩니다.')}catch(e){toast('모델 기본 사진을 저장하지 못했습니다.')}}
/* Authorized image bundle import. Filename: 제조사__모델명__세부모델[__트림].jpg */
async function importModelPhotoBundle(event){
 const files=[...(event.target.files||[])];event.target.value='';if(!files.length)return;
 if(!fileDB||!currentUser){toast('이미지 저장소 연결 후 이용할 수 있습니다.');return}
 if(files.length>100){toast('한 번에 100장까지만 가져올 수 있습니다.');return}
 const valid=[];let skipped=0;
 for(const f of files){
  const stem=f.name.replace(/\.(jpg|jpeg|png|webp)$/i,'');const parts=stem.split('__').map(x=>x.trim());
  if(!/^image\/(jpeg|png|webp)$/.test(f.type)||f.size>10*1024*1024||!(parts.length===3||parts.length===4)||parts.slice(0,3).some(x=>!x)){skipped++;continue}
  const suffix=parts.map(x=>x.toLocaleLowerCase('ko')).join('|');
  valid.push({key:currentUser.username+'|'+suffix,keySuffix:suffix,ownerId:currentUser.username,filename:f.name,blob:f,createdAt:Date.now()});
 }
 if(!valid.length){toast('파일명이 맞지 않습니다. 제조사__모델명__세부모델__트림.jpg 형식을 확인하세요.');return}
 const current=snote253MessageCurrent(()=>!!fileDB&&valid.every(row=>row.ownerId===currentUser?.username));
 if(!await window.snoteConfirm(valid.length+'장의 모델 사진을 현재 계정에 저장할까요? 사용 권한이 있는 사진만 사용해 주세요.',{isCurrent:current})||!current())return;
 try{
  await new Promise((resolve,reject)=>{const tx=fileDB.transaction('modelPhotos','readwrite'),store=tx.objectStore('modelPhotos');for(const r of valid)store.put(r);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});
  await refreshModelPhotos();renderCars();if(activeCarId)renderVehicle();toast('모델 기본 사진 '+valid.length+'장 저장 · 제외 '+skipped+'장');
 }catch(e){toast('이미지 일괄 저장 실패: 저장 용량 또는 권한을 확인하세요.');}
}
async function removeReferencePhoto(){const c=cars.find(x=>x.id===activeCarId),ref=c&&matchingModelPhoto(c);if(!ref||!fileDB)return;
 const current=snote253MessageCurrent(()=>cars.includes(c)&&canManageCar(c)&&matchingModelPhoto(c)===ref);
 if(!await window.snoteConfirm('이 모델의 기본 참고 사진을 삭제할까요? 차량의 실차 사진은 그대로 유지됩니다.',{isCurrent:current})||!current())return;
 try{await new Promise((resolve,reject)=>{const tx=fileDB.transaction('modelPhotos','readwrite');tx.objectStore('modelPhotos').delete(ref.key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});await refreshModelPhotos();renderCars();renderVehicle();toast('기본 참고 사진을 삭제했습니다.')}catch(e){toast('삭제하지 못했습니다.')}}
function updateNewCarPreview(){const target=$('new-visual-preview');if(!target)return;
 const c={make:snote98Choice('make'),group:snote98Choice('group'),generation:snote98Choice('generation'),model:snote98UsingOcrTitle()?$('new-model').value:'',grade:snote98Choice('grade'),subgrade:snote282GradeRecord('new')?.subgrade||'',color:$('new-color')?.value||''};
 const preview=fallbackImage(c);target.innerHTML=`<img src="${esc(preview.src)}" alt="${esc(preview.label)}"/><div><strong>${esc(preview.label)}</strong><span>모든 차량에 공통 표시됩니다. 실차 사진 업로드 시 자동 교체</span></div>`;
}
function coverPhoto(c){const photos=carPhotos(c.id).filter(photo=>photo.ownerId===c.ownerId);return photos.find(p=>p.id===covers[c.id])||photos[0]||null}
function snoteMediaImageAttributes(item){return item?.filePath?` data-snote-media-lazy="${esc(String(item.id))}" data-snote-media-owner="${esc(item.ownerId)}"`:'';}
function snoteMediaImageSource(item){return item?.url||SNOTE_DEFAULT_IMAGE;}
async function snoteEnsureVehicleMedia(item){return item?.filePath&&window.snoteMediaDemand?window.snoteMediaDemand.ensure(item):item;}
function snote163ContractStamp(c){return isPurchaseListRoute()&&c?.status==='계약중'?'<span class="snote-contract-stamp" role="img" aria-label="계약중">계약중</span>':'';}
function thumbHtml(c){const received=window.SnoteReceivedVehicleList?.thumbnail?.(c);if(received!=null)return received+snote163ContractStamp(c);const stamp=snote163ContractStamp(c),photo=coverPhoto(c);if(photo)return `<img data-snote-list-thumbnail src="${esc(photo.thumbnailUrl||snoteMediaImageSource(photo))}"${snoteMediaImageAttributes(photo)} alt="${esc(c.model)} 실차 사진" />${stamp}`;const visual=fallbackImage(c),key=window.SnoteModelImages?.key(c);
 return `<img src="${esc(visual.src)}" alt="${esc(c.model)} ${esc(visual.label)}"${key?' data-model-key="'+esc(key)+'"':''}/>${stamp}`}
function snoteListPhotoThumb(c){return `<div class="car-thumb">${thumbHtml(c)}<button type="button" class="snote-list-photo" data-snote-list-photo="${esc(c.id)}" aria-label="${esc(c.model)} 메인 사진 확대 보기" onclick="snoteOpenListPhoto(event,this)" onkeydown="event.stopPropagation()"></button></div>`;}
async function snoteOpenListPhoto(event,button){
 event?.preventDefault();event?.stopPropagation();
 const id=button?.dataset.snoteListPhoto,actor=currentUser,page=route,scope=snotePurchaseContext()?.key,role=actor?.role;
 if(!actor||!['buy','sell','companyBuy'].includes(page)||!button.closest('#list-screen'))return false;
 const matches=getFiltered('list').filter(car=>String(car.id)===id);if(matches.length!==1)return false;
 const car=matches[0],received=window.SnoteReceivedVehicleList?.has?.(car),photo=received?null:coverPhoto(car);
 let shared=null;
 if(received){
  try{shared=await window.SnoteReceivedVehicleList.original(car);}catch(_){toast('사진을 불러오지 못했습니다. 다시 눌러 주세요.');return false;}
  if(!shared?.current()||currentUser!==actor||route!==page||snotePurchaseContext()?.key!==scope||!getFiltered('list').includes(car))return false;
 }
 if(photo?.filePath){try{if(!await snoteEnsureVehicleMedia(photo))return false;}catch(_){toast('사진을 불러오지 못했습니다. 다시 눌러 주세요.');return false;}if(currentUser!==actor||route!==page||snotePurchaseContext()?.key!==scope||!getFiltered('list').includes(car)||!button.isConnected)return false;}
 const image=button.closest('.car-thumb').querySelector('img'),src=shared?.src||photo?.url||image?.getAttribute('src'),viewer=window.SnoteVehicleImageViewer;
 const isModel=!shared?.src&&image?.hasAttribute('data-model-image')===true;
 if(!src||!viewer)return false;
 const origin=()=>[...document.querySelectorAll('#list-table [data-snote-list-photo],#list-mobile [data-snote-list-photo]')].find(node=>node.dataset.snoteListPhoto===id&&node.getClientRects().length&&node.getBoundingClientRect().width>0)||null;
 const current=()=>currentUser===actor&&actor.role===role&&route===page&&snoteWorkspaceVisible()&&snotePurchaseContext()?.key===scope&&getFiltered('list').includes(car)&&(!shared||shared.current())&&(shared?.src||(received||isModel&&!coverPhoto(car)?origin()?.closest('.car-thumb').querySelector('img')?.getAttribute('src'):coverPhoto(car)?.url||fallbackImage(car).src))===src;
 return viewer.open({src,origin:button,resolveOrigin:origin,isCurrent:current,alt:isModel?image.alt:car.model+' 메인 사진',download:isModel?null:()=>{if(!current())return;const link=document.createElement('a');link.href=src;link.download=coverPhoto(car)?.filename||car.plate+' 메인 사진';document.body.append(link);link.click();link.remove();}});
}
// Three document slots: registration and the two inspection pages. Photos never count.
const SNOTE174_DOCUMENT_GROUPS=new Set(['registration','inspection1','inspection2']);
const SNOTE175_DOCUMENT_LABELS=Object.freeze({registration:'자동차등록증',inspection1:'성능·상태점검기록부1',inspection2:'성능·상태점검기록부2'});
let snote174VehicleDocumentSnapshot=null;
function snote175DocumentGroups(c){
 if(window.SnoteReceivedVehicleList?.has?.(c))return window.SnoteReceivedVehicleList.documentGroups?.(c)??null;
 const snapshot=snote174VehicleDocumentSnapshot;
 if(snapshot&&!snapshot.current()){snapshot.groups.clear();snapshot.current=()=>false;return null;}
 if(!c||!snotePurchaseCarVisible(c))return null;
 const key=String(c.ownerId)+'\u0000'+String(c.id);
 if(snapshot)return snapshot.groups.get(key)?.slice()||[];
 const present=new Set(carFiles(c.id).filter(file=>file.ownerId===c.ownerId&&String(file.carId)===String(c.id)&&SNOTE174_DOCUMENT_GROUPS.has(file.group)).map(file=>file.group));
 return [...SNOTE174_DOCUMENT_GROUPS].filter(group=>present.has(group));
}
function snote174DocumentCount(c){return snote175DocumentGroups(c)?.length??null;}
function snote174DocumentCountHtml(c){
 const groups=snote175DocumentGroups(c);
 if(groups===null)return '<span class="snote-document-count is-pending" tabindex="0" data-snote-icon-help="서류를 확인하고 있습니다." aria-label="서류 확인 중">확인 중</span>';
 const help=groups.length?'등록된 서류: '+groups.map(group=>SNOTE175_DOCUMENT_LABELS[group]).join(', '):'등록된 서류가 없습니다.';
 return '<span class="snote-document-count" tabindex="0" data-snote-icon-help="'+esc(help)+'" aria-label="'+esc('서류 3개 중 '+groups.length+'개 · '+help)+'"><strong>'+groups.length+'</strong><span aria-hidden="true">/3</span></span>';
}
function statusClass(s){return s==='판매완료'?'done':s==='계약중'?'contract':s==='수리중'?'pending':'onsale'}
function statusSelect(c){
 if(window.SnoteReceivedVehicleList?.has?.(c))return window.SnoteSharedVehicleDetail?.statusSelect?.(c)||`<span class="snote-received-status"><span class="status ${statusClass(c.status)}">${esc(c.status)}</span><small class="snote-received-permission">공유 · ${esc(window.SnoteReceivedVehicleList.permission(c))}</small></span>`;
 if(isAccountant())return `<span class="status ${statusClass(c.status)}" title="경리 계정은 판매·삭제 권한이 없습니다">${esc(c.status)}</span>`;
 // 매입관리와 판매완료 목록에서만 취소 메뉴를 보여줍니다.
 const active=['판매중','계약중','판매완료'];
 const values=isPurchaseListRoute()&&c.status!=='판매완료'?[...active,'매입취소']:
  route==='sell'&&c.status==='판매완료'?['판매중','판매완료','판매취소']:c.status==='판매완료'?['판매중','판매완료']:active;
 return `<select class="status-select ${statusClass(c.status)}" aria-label="${esc(c.plate)} 차량 상태 변경" onclick="event.stopPropagation()" onkeydown="event.stopPropagation()" onchange="changeVehicleStatus(event,'${c.id}')">${values.map(s=>`<option value="${s}" ${c.status===s?'selected':''}>${s==='매입취소'?'매입 취소':s==='판매취소'?'판매 취소':s}</option>`).join('')}</select>`;
}
let pendingStatusChange=null;
function snote237DeleteVehicle(){
 if(window.SnoteSharedVehicleDetail?.active())return window.SnoteSharedVehicleDetail.remove();
 const c=cars.find(item=>item.id===activeCarId&&canManageCar(item));
 if(!c||isAccountant()||!$('vehicle-overlay').classList.contains('open'))return;
 if($('vehicle-overlay').getAttribute('aria-busy')==='true'){toast('저장 완료 후 다시 삭제해 주세요.');return;}
 changeVehicleStatus({stopPropagation(){},target:{value:'매입취소'}},c.id,{fromDetail:true});
}
function changeVehicleStatus(event,id,options={}){event?.stopPropagation();if(!currentUser)return;if(isAccountant()){toast('경리 계정은 차량 판매·판매취소·삭제를 할 수 없습니다.');return;}
 if(window.SnoteSharedVehicleDetail?.handlesStatus?.(id))return window.SnoteSharedVehicleDetail.beginStatusChange(event,id,options);
 const c=cars.find(x=>x.id===id&&canManageCar(x));if(!c)return;
 const next=event.target.value,old=c.status;event.target.value=old;
 if(!['판매중','계약중','판매완료','매입취소','판매취소'].includes(next)||next===old)return;
 if(next==='계약중'&&old==='판매완료')return;
 // 화면별 허용 작업을 재검증해, 임의 이벤트로 다른 메뉴에서 삭제하지 못하도록 합니다.
 if(next==='매입취소'&&!(options.fromDetail&&activeCarId===id&&$('vehicle-overlay').classList.contains('open'))&&(!isPurchaseListRoute()||old==='판매완료'))return;
 if(next==='판매취소'&&(route!=='sell'||old!=='판매완료'))return;
 return snote343OpenStatusDialog(c,{id,old,next,ownerId:c.ownerId,actor:currentUser,fromDetail:options.fromDetail===true});
}
function snote343OpenStatusDialog(c,request){
 pendingStatusChange=request;const {old,next}=request;
 const cancel=next==='매입취소'||next==='판매취소';
 $('status-overlay').querySelector('.status-confirm-card').classList.toggle('cancel-mode',cancel);
 $('status-dialog-title').textContent=next==='매입취소'?'매입 취소 하시겠습니까?':next==='판매취소'?'판매 취소 하시겠습니까?':'차량 상태를 변경할까요?';
 $('status-confirm-car').textContent=c.model+' · '+c.plate;
 $('status-current').innerHTML=`<span class="status ${statusClass(old)}">${esc(old)}</span>`;
 $('status-target').innerHTML=cancel?`<span class="status cancel-pill">${next==='매입취소'?'차량 삭제':'매입 관리 복귀'}</span>`:`<span class="status ${statusClass(next)}">${esc(next)}</span>`;
 const sale=next==='판매완료';$('confirm-sale-fields').style.display=sale?'grid':'none';
 const statusClose=$('status-overlay').querySelector('button.close');if(statusClose)statusClose.hidden=!sale;
 $('confirm-sold-date').value=todayLocal();$('confirm-sold-price').value='';
 $('confirm-sold-date').min=SnoteSaleValidation.date(c.purchaseAt)?c.purchaseAt:'';
 const suggested=Number(c.sell)>0?c.sell:c.soldPrice;$('confirm-sold-price').placeholder=Number(suggested)>0?'참고 '+num(suggested)+'원':'실제 판매금액';
 $('status-confirm-copy').textContent=next==='매입취소'?'선택한 차량을 휴지통으로 이동합니다. 계속하시겠습니까?':next==='판매취소'?'판매완료 처리를 취소하고 이 차량을 매입 관리로 되돌리시겠습니까?':sale?'판매를 완료하려면 판매 날짜와 실제 판매 금액을 입력한 뒤 확인해주세요.':next==='계약중'?'계약중으로 표시하고 매입관리 목록에 그대로 유지합니다.':'차량 상태를 변경하시겠습니까?';
 $('status-confirm-warning').textContent=next==='매입취소'?'차량 정보, 비용, 사진·서류와 연결된 고객정보를 휴지통에 보관합니다. 휴지통에서 복원할 수 있습니다.':next==='판매취소'?'차량과 첨부 사진·서류는 유지됩니다. 판매완료 날짜와 실제 판매가 기록은 삭제되고, 재고 및 매입관리 목록으로 이동합니다.':sale?'확인하면 차량이 판매 완료 페이지로 이동하고, 재고 및 매입관리 목록에서는 제외됩니다.':old==='판매완료'?'확인하면 차량이 재고 관리와 매입관리 목록으로 돌아갑니다. 기존 판매 날짜·금액은 기록으로 남지만 활성 재고의 수익 계산에는 사용되지 않습니다.':'상태 변경 후에도 차량정보와 등록한 사진·비용 내역은 유지됩니다.';
 if(request.shared===true)$('status-confirm-warning').textContent=sale?'차량 등록 딜러의 판매완료 목록에 반영되고, 공유받은 매입관리 목록에서는 제외됩니다.':'변경한 상태는 차량 등록 딜러와 공유받은 계정에 함께 반영됩니다.';
 if(isAccountant()){
   if(next==='매입취소')$('status-confirm-warning').textContent='차량과 연결된 자료를 휴지통에 보관하며, 휴지통에서 복원할 수 있습니다.';
   else if(next==='판매취소')$('status-confirm-warning').textContent='차량 기본정보는 유지되고 판매완료 날짜와 금액 기록만 초기화됩니다.';
   else $('status-confirm-warning').textContent='상태 변경 후에도 차량의 기존 정보가 보존됩니다.';
 }
 $('status-confirm-no').textContent=cancel?'아니오':'취소';
 $('status-confirm-submit').textContent=cancel?'예':sale?'판매 완료 확정':'상태 변경 확인';
 $('status-confirm-submit').disabled=false;$('confirm-sold-date').disabled=false;$('confirm-sold-price').disabled=false;
 $('status-overlay').classList.add('open');$('status-overlay').setAttribute('aria-hidden','false');
 if(sale)$('confirm-sold-date').focus();else $('status-confirm-no').focus();
}
function closeStatusModal(){
 if($('status-confirm-submit').disabled)return;
 pendingStatusChange=null;
 $('status-overlay').classList.remove('open');$('status-overlay').setAttribute('aria-hidden','true');
 $('status-overlay').querySelector('.status-confirm-card').classList.remove('cancel-mode');
}
// Only a real transition into contracting records a date; legacy rows stay undated.
function snote256VehicleStatusPatch(car,next,now=new Date()){
 const patch={status:next};if(car&&next==='계약중'&&car.status!=='계약중'){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(part=>[part.type,part.value]));
  patch.contractAt=parts.year.padStart(4,'0')+'-'+parts.month+'-'+parts.day;
 }return patch;
}
async function confirmStatusChange(){
 if(isAccountant()){toast('경리 계정에는 차량 상태 변경 권한이 없습니다.');return;}
 const req=pendingStatusChange;if(!req||!currentUser||$('status-confirm-submit').disabled)return;
 if(req.actor&&req.actor!==currentUser){closeStatusModal();return;}
 if(req.shared===true)return window.SnoteSharedVehicleDetail?.confirmStatusChange?.(req);
 const c=cars.find(x=>x.id===req.id&&canManageCar(x)&&x.ownerId===req.ownerId&&(x.status===req.old||(req.attempt&&x.status===(req.next==='판매취소'?'판매중':req.next))));
 if(!c){closeStatusModal();toast('차량 상태가 변경되었습니다. 다시 확인해주세요.');return}
 if(req.next==='매입취소'){
  $('status-confirm-submit').disabled=true;
  const destination=['buy','companyBuy'].includes(route)?route:'buy';
  try{
   if(!window.snoteRecycleBinBridge)throw Error('휴지통 연결을 확인해 주세요.');
   await window.snoteRecycleBinBridge.trashVehicle(c);
   if(currentUser!==req.actor||pendingStatusChange!==req)return;
   $('status-confirm-submit').disabled=false;closeStatusModal();
   if(zc72SaleCarId===c.id)closeSaleProgress();
   if(activeCarId===c.id)await closeVehicle({discard:true});
   buildStats();buildMenus();navigate(destination);toast('차량과 연결된 자료를 휴지통으로 이동했습니다.');
  }catch(err){
   if(currentUser===req.actor&&pendingStatusChange===req)toast(err?.userMessage||'차량을 휴지통으로 이동하지 못했습니다. 연결 상태를 확인해 주세요.');
  }finally{
   if(currentUser===req.actor&&pendingStatusChange===req)$('status-confirm-submit').disabled=false;
  }
  return;
 }
 if(req.next==='판매취소'){
  const button=$('status-confirm-submit'),actor=currentUser,initialRoute=route,opening=snote224VehicleOpen,initialCar=activeCarId;
  const frame=$('vehicle-overlay')?.querySelector('.vehicle-detail-frame'),wasInert=frame?.inert;
  const current=()=>pendingStatusChange===req&&currentUser===actor&&route===initialRoute&&activeCarId===initialCar&&snote224VehicleOpen===opening&&cars.includes(c)&&canManageCar(c);
  button.disabled=true;button.setAttribute('aria-busy','true');if(frame)frame.inert=true;
  try{
   if(!window.zc86Cloud?.ready)throw Error('온라인 로그인과 서버 연결을 확인해 주세요.');
   const backup={...c};c.status='판매중';delete c.soldAt;delete c.soldPrice;
   if(!persistCars(c.ownerId)){Object.assign(c,backup);throw Error('판매 취소를 저장하지 못했습니다.');}
   req.attempt=true;
   const saved=await window.zc86Cloud.flush();
   if(saved?.ok!==true||window.zc86Cloud.conflict)throw Error('판매 취소의 서버 저장을 확인하지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.');
   if(!current())return;
   button.disabled=false;button.removeAttribute('aria-busy');closeStatusModal();if(activeCarId===c.id)closeVehicle();
   buildStats();buildMenus();navigate('buy');toast('판매 취소 완료 · 매입 관리로 복귀했습니다.');
  }catch(error){if(current())toast(error.message||'판매 취소를 저장하지 못했습니다.');}
  finally{if(frame)frame.inert=wasInert;if(pendingStatusChange===req){button.disabled=false;button.removeAttribute('aria-busy');if(!current())closeStatusModal();}}
  return;
 }
 let soldAt=c.soldAt,soldPrice=c.soldPrice;
 if(req.next==='판매완료'){
  soldAt=$('confirm-sold-date').value;soldPrice=readDetailMoney($('confirm-sold-price').value);
  try{SnoteSaleValidation.validate({...c,soldAt,soldPrice});}catch(error){toast(error.message);return;}
 }
 if(req.next==='판매완료'){
  const button=$('status-confirm-submit'),actor=currentUser,initialRoute=route,opening=snote224VehicleOpen,initialCar=activeCarId;
  const locked=[$('vehicle-overlay')?.querySelector('.vehicle-detail-frame'),!$('zc72-sale-modal')?.hidden?$('zc72-sale-form'):null].filter(Boolean).map(node=>({node,inert:node.inert}));locked.forEach(({node})=>node.inert=true);
  const current=()=>pendingStatusChange===req&&currentUser===actor&&route===initialRoute&&activeCarId===initialCar&&snote224VehicleOpen===opening&&cars.includes(c)&&canManageCar(c);
  button.disabled=true;button.setAttribute('aria-busy','true');$('confirm-sold-date').disabled=true;$('confirm-sold-price').disabled=true;
  try{
   if(!window.zc86Cloud?.ready)throw Error('온라인 로그인과 서버 연결을 확인해 주세요.');
   if(activeCarId===c.id&&$('vehicle-overlay').classList.contains('open')&&snoteVehicleHasChanges()){
    if(!await saveVehicleCosts({closeAfterSave:false}))throw Error('변경사항을 먼저 저장해 주세요.');
    hideVehicleSaveSuccess();
   }
   if(!current())return;
   if(typeof zc72SaleCarId!=='undefined'&&zc72SaleCarId===c.id&&!$('zc72-sale-modal')?.hidden){
    if(!await saleProgressContract({preventDefault(){}},'save'))throw Error('고객정보 저장을 확인해 주세요.');
   }
   if(!current())return;
   // Recheck the current purchase date after pending detail/customer saves.
   SnoteSaleValidation.validate({...c,soldAt,soldPrice});
   const backup={...c};c.status=req.next;c.soldAt=soldAt;c.soldPrice=soldPrice;
   const interest=snote239Interest(c);if(interest.ready){c.costs={...c.costs,inventoryInterest:interest.amountWon};c.inventoryInterestSnapshot=globalThis.SnoteInventoryInterest.snapshot(c,snoteInventoryLendersFor(c));}
   if(!persistCars(c.ownerId)){Object.assign(c,backup);throw Error('상태를 저장하지 못했습니다.');}
   req.attempt=true;
   const saved=await window.zc86Cloud.flush();if(saved?.ok!==true||window.zc86Cloud.conflict)throw Error('서버 저장을 확인하지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.');
   if(!current())return;
   if(!await window.snoteSaleComplete(current))return;
   if(!current())return;
   button.disabled=false;button.removeAttribute('aria-busy');$('confirm-sold-date').disabled=false;$('confirm-sold-price').disabled=false;closeStatusModal();
   if(activeCarId===c.id)closeVehicle({discard:true});
   if(typeof zc72SaleCarId!=='undefined'&&zc72SaleCarId===c.id)closeSaleProgress();
   buildStats();buildMenus();if(await navigate('sell')===true)snote226SetSalesMonth(snote226SoldMonth(c)||'undated');
  }catch(error){if(current())toast(error.message||'판매 완료를 저장하지 못했습니다.');}
  finally{locked.forEach(({node,inert})=>node.inert=inert);if(pendingStatusChange===req){button.disabled=false;button.removeAttribute('aria-busy');$('confirm-sold-date').disabled=false;$('confirm-sold-price').disabled=false;if(!current())closeStatusModal();}}
  return;
 }
 const backup={...c};Object.assign(c,snote256VehicleStatusPatch(c,req.next));
 if(req.next==='판매완료'){c.soldAt=soldAt;c.soldPrice=soldPrice;const interest=snote239Interest(c);if(interest.ready){c.costs={...c.costs,inventoryInterest:interest.amountWon};c.inventoryInterestSnapshot=globalThis.SnoteInventoryInterest.snapshot(c,snoteInventoryLendersFor(c));}}
 if(!persistCars(c.ownerId)){for(const key of Object.keys(c))if(!Object.hasOwn(backup,key))delete c[key];Object.assign(c,backup);toast('상태를 저장하지 못했습니다.');return}
 if(req.next==='계약중'&&isPurchaseListRoute()&&!['all','계약중'].includes($('list-filter').value))$('list-filter').value='all';
 closeStatusModal();const wasSold=req.old==='판매완료';if(activeCarId===req.id)closeVehicle();
 buildStats();buildMenus();
 if(req.next==='판매완료'){if(await navigate('sell')===true)snote226SetSalesMonth(snote226SoldMonth(c)||'undated');toast('판매일과 실제 판매가를 저장했습니다.');return}
 if(wasSold){navigate('cars');toast('재고 차량 목록으로 복귀했습니다.');return}
 renderCars();if(route==='finance')buildAlt();toast(req.next+' 상태로 저장했습니다.');
}
/* v2.02: 매입관리 금융상태 색상. 사용자 입력은 반드시 esc()로 HTML 이스케이프합니다. */
function snote245InventoryLenderText(c){
 const lender=typeof c?.inventoryLender==='string'?c.inventoryLender.trim():'';
 return lender||(inventoryLoanOf(c)>0?'금융사 미지정':'현금');
}
function snote202FinanceState(c){
 const lender=typeof c?.inventoryLender==='string'?c.inventoryLender.trim():'';
 return lender?'<span class="zc-finance-label" data-lender="'+esc(lender)+'">'+esc(lender)+'</span>':'<span class="snote95-finance-indicator">'+esc(snote245InventoryLenderText(c))+'</span>';
}
/* 매입일부터 경과한 날짜: 한국 현지 달력 날짜의 차이(매입일 당일 0일) */
function snote239EncarIcon(car){
 if(!isPurchaseListRoute()||!car||car.status==='판매완료')return '';
 const record=window.snoteEncarSavedAdvertisement?.(car);if(!record)return '';
 return `<a class="snote-list-encar" data-encar-id-car="${esc(String(car.id))}" href="${esc(record.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(car.model||car.plate||'차량')} 엔카 광고 열기" data-tooltip="엔카 광고 열기" onclick="return snote145OpenEncarId(event,this.dataset.encarIdCar)" onauxclick="return snote145OpenEncarId(event,this.dataset.encarIdCar)" oncontextmenu="return snote145OpenEncarId(event,this.dataset.encarIdCar)" onkeydown="event.stopPropagation();if(event.key===' '){event.preventDefault();if(!event.repeat)this.click();}">${snote161ActionIcon('encar-linked')}</a>`;
}
function snote145OpenEncarId(event,carId){
 event?.stopPropagation();const link=event?.currentTarget;
 try{
  const bridge=window.snoteEncarIdBridge,context=bridge?.context(String(carId??''),'list'),record=context&&bridge?.saved?.(context);
  if(link?.matches('a.snote-list-encar')&&context&&bridge?.current(context)===true&&record&&record.url===link.getAttribute('href'))return true;
 }catch(_){/* A failed guard must also cancel native link activation. */}
 event?.preventDefault();if(link?.matches('a.snote-list-encar')){link.removeAttribute('href');link.setAttribute('aria-disabled','true');link.tabIndex=-1;}
 if(event?.type!=='contextmenu')toast('현재 차량의 저장된 엔카 링크를 다시 확인해 주세요.');return false;
}
function snote202InventoryAge(value){
 const raw=String(value||'').trim().replaceAll('.','-').replaceAll('/','-');
 const m=/^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw);
 if(!m)return '-';
 const year=+m[1],month=+m[2],day=+m[3];
 const start=Date.UTC(year,month-1,day),date=new Date(start);
 if(date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day)return '-';
 const today=String(todayLocal()).split('-').map(Number);
 if(today.length!==3)return '-';
 return Math.max(0,Math.floor((Date.UTC(today[0],today[1]-1,today[2])-start)/86400000))+'일';
}
/* Vehicle income settlement is kept in an isolated, printable document. */
function snote135IncomeComplete(car){
 const record=car?.incomeSettlement,document=record?.document;
 return !!record&&record.type==='snote-income-settlement'&&record.version===1&&record.templateVersion==='snote-income-20261102-v1'&&typeof record.sourceVersion==='string'&&/^[a-f0-9]{64}$/i.test(record.sourceVersion)&&typeof record.writeId==='string'&&record.writeId.length>0&&typeof record.updatedAt==='string'&&Number.isFinite(Date.parse(record.updatedAt))&&document?.type===record.type&&document.version===1&&document.templateVersion===record.templateVersion&&!!document.cells&&typeof document.cells==='object'&&!Array.isArray(document.cells)&&!document.cells.H50;
}
function snote221IncomeButton(c){const done=snote135IncomeComplete(c);return '<button type="button" class="snote221-income-button'+(done?' is-settled':'')+'" data-income-car="'+esc(c.id)+'" onclick="snote221OpenIncomeSettlement(event,this.dataset.incomeCar)" onkeydown="event.stopPropagation()">'+(done?'정산완료':'소득정산')+'</button>';}
async function snote221OpenIncomeSettlement(event,carId){event?.stopPropagation();const context=window.snoteIncomeSettlementBridge?.context(carId);if(!context)return;try{await import('./assets/income-settlement-parent.js?v=2.175');if(route!=='sell'||!window.snoteIncomeSettlementBridge.current(context))return;await window.snoteIncomeOpenForCar(carId);}catch(error){toast(error?.message||'소득정산 화면을 열지 못했습니다.');}}
function snote161ContractingClass(car){return isPurchaseListRoute()&&car?.status==='계약중'?' snote-contracting-vehicle':'';}
function snote176PurchaseColumn(id,markup){return typeof markup==='string'?markup.replace(/^<([a-z][a-z0-9-]*)(?=[\s>])/i,'<$1 data-purchase-column="'+id+'"'):markup;}
/* List readouts use the detail totals; received projections keep the owner's stored interest. */
function snote177PurchaseMetricValues(car){
 const received=window.SnoteReceivedVehicleList?.has?.(car)===true||String(car?.id||'').startsWith('snote-shared:');
 const costs=received?{...Object.fromEntries(COST_FIELDS.map(([key])=>[key,Number(car?.costs?.[key]||0)])),inventoryInterest:Number(car?.costs?.inventoryInterest||0),repair:normalizeRepairItems(car).reduce((sum,item)=>sum+Number(item.amount||0),0),customCosts:globalThis.SnoteCustomCosts.normalize(car?.customCosts)}:normalizeCosts(car);
 const total=totals(car.buy,car.sell,costs);
 return {expectedProfit:total.margin,totalInvestment:total.landed,additionalCosts:total.direct,inventoryLoan:inventoryLoanOf(car),inventoryInterest:costs.inventoryInterest,vin:String(car.vin||'').trim()||'-'};
}
function snote177PurchaseSortValue(car,id){if(!['expectedProfit','totalInvestment','additionalCosts','inventoryLoan','inventoryInterest','vin'].includes(id))return undefined;return snote177PurchaseMetricValues(car)[id];}
function snote177PurchaseFields(accountant=false){return [['expectedProfit','예상수익'],['totalInvestment','총투입원가'],['additionalCosts','부대비용합계'],...(!accountant?[['inventoryLoan','재고대출금']]:[]),['inventoryInterest','재고이자'],['vin','차대번호']];}
function snote177PurchaseHeaders(accountant=false){return route==='buy'?snote177PurchaseFields(accountant).map(([id,label])=>'<th data-purchase-added data-purchase-column="'+id+'"'+(id==='vin'?'':' class="snote-money-column"')+'>'+label+'</th>').join(''):'';}
function snote177PurchaseReadouts(car,card=false,accountant=false){
 if(route!=='buy')return '';const values=snote177PurchaseMetricValues(car);
 return snote177PurchaseFields(accountant).map(([id,label])=>{const text=id==='vin'?esc(values[id]):num(values[id])+'원',attributes=' data-purchase-added data-purchase-column="'+id+'" class="'+(id==='vin'?'snote-purchase-vin':'snote-money-column')+'"';return card?'<div'+attributes+'><label>'+label+'</label><strong>'+text+'</strong></div>':'<td'+attributes+'>'+text+'</td>';}).join('');
}
function snote177CanListQuote(car){
 const context=snotePurchaseContext();return route==='buy'&&!!currentUser&&['dealer','admin'].includes(currentUser.role)&&!!car&&cars.find(item=>item.id===car.id)===car&&car.ownerId===currentUser.username&&window.SnoteReceivedVehicleList?.has?.(car)!==true&&context?.ready===true&&context.ownerAlias===currentUser.username&&context.role===currentUser.role&&window.snoteCompanyPurchaseBridge?.current?.(context)===true&&canManageCar(car);
}
function snote177ListQuoteButton(car){
 if(route!=='buy'||isAccountant())return '';if(!snote177CanListQuote(car))return '<span class="snote-purchase-quote-unavailable" aria-label="견적서 사용 불가">-</span>';
 return '<button type="button" class="snote-purchase-quote" data-purchase-quote-car="'+esc(car.id)+'" aria-label="'+esc(car.model||car.plate||'차량')+' 견적서 열기" data-tooltip="견적서 열기" onclick="snote177OpenListQuote(event,this.dataset.purchaseQuoteCar)" onkeydown="event.stopPropagation()">'+snote161ActionIcon('quote')+'</button>';
}
let snote177QuoteRequest=0;
async function snote177OpenListQuote(event,id){
 event?.stopPropagation();const car=cars.find(item=>item.id===id);if(!snote177CanListQuote(car))return false;
 const actor=currentUser,context=snotePurchaseContext(),request=++snote177QuoteRequest,current=()=>request===snote177QuoteRequest&&currentUser===actor&&snote177CanListQuote(car)&&window.snoteCompanyPurchaseBridge?.current?.(context)===true;
 if($('vehicle-overlay').classList.contains('open')&&activeCarId!==id){if(!await closeVehicle({animate:false})||!current())return false;}
 if(!current())return false;
 if(!$('vehicle-overlay').classList.contains('open'))await openVehicle(id);
 if(!current())return false;const view=snoteVehicleViewContext();if(!view||view.actor!==actor||view.car!==car||view.id!==id)return false;
 return openQuotePreview();
}
function accountantCarTable(rows){
 if(!rows.length)return '<div class="empty">표시할 차량이 없습니다.</div>';
 const sold=route==='sell',listManufacturer=['buy','sell','companyBuy'].includes(route);
 return `<table class="inventory-table acct-buy-table"><thead><tr><th data-purchase-column="model">차량 정보</th><th data-purchase-column="owner">담당 딜러</th><th data-purchase-column="color" class="snote222-color-column">색상</th><th data-purchase-column="plate">차량번호</th><th data-purchase-column="year">연식</th><th data-purchase-column="mileage">주행거리</th><th data-purchase-column="purchaseDate" data-column-priority="${sold?'soldDate':''}">${sold?'판매 완료일':'매입일자'}</th><th data-purchase-column="buyPrice" data-column-priority="${sold?'soldPrice':'buyPrice'}" class="snote-money-column">${sold?'판매가':'매입가격'}</th><th data-purchase-column="inventoryLoan" class="snote-money-column">재고대출금</th><th data-purchase-column="lender" class="snote-finance-column">재고금융사</th>${isPurchaseListRoute()?'<th data-purchase-column="documents" class="snote-document-column">서류</th><th data-purchase-column="advertising" class="snote-encar-column">엔카광고</th>':''}<th data-purchase-column="status">상태</th>${isPurchaseListRoute()?'<th data-purchase-column="age" data-column-priority="inventoryAge">경과일자</th>':''}${snote177PurchaseHeaders(true)}${route==='sell'?'<th>소득정산</th>':''}</tr></thead><tbody>${rows.map(c=>`<tr class="vehicle-clickable${snote161ContractingClass(c)}" data-registration-car-id="${esc(c.id)}" tabindex="0" role="button" onclick="openVehicle(this.dataset.registrationCarId)" onkeydown="if(event.key==='Enter'){openVehicle(this.dataset.registrationCarId)}" aria-label="${esc(globalThis.SnoteVehicleListName?.car(c)??c.model)} 차량 상세"><td data-purchase-column="model"><div class="acct-car-cell"><strong>${(globalThis.SnoteVehicleListName?.html(c,listManufacturer)??esc(c.model))}</strong><small${listManufacturer?' class="snote-list-manufacturer"':''}>${listManufacturer?(globalThis.SnoteManufacturerIcons?.manufacturerHtml?.(c.make||c.brand||c.manufacturer,c.model)||esc(c.make||c.brand||c.manufacturer||'제조사 미입력')):esc(c.make||'')}</small></div></td><td data-purchase-column="owner" class="snote-accountant-owner">${esc(dealerLabel(c))}</td><td data-purchase-column="color" class="snote222-color-column">${snote222VehicleColor(c)}</td><td data-purchase-column="plate">${esc(c.plate)}</td><td data-purchase-column="year">${esc(vehicleYearLabel(c))}</td><td data-purchase-column="mileage">${esc(c.km!==undefined&&c.km!==null?formatKm(c.km)+' km':'-')}</td><td data-purchase-column="purchaseDate" data-column-priority="${sold?'soldDate':''}">${esc((sold?c.soldAt:c.purchaseAt)||'-')}</td><td data-purchase-column="buyPrice" data-column-priority="${sold?'soldPrice':'buyPrice'}" class="acct-price acct-buy-price snote-money-column">${num(sold?salePrice(c):c.buy)}원</td><td data-purchase-column="inventoryLoan" class="acct-price acct-loan-price snote-money-column">${num(inventoryLoanOf(c))}원</td><td data-purchase-column="lender" class="snote-finance-column">${snote202FinanceState(c)}</td>${isPurchaseListRoute()?`<td data-purchase-column="documents" class="snote-document-column">${snote174DocumentCountHtml(c)}</td><td data-purchase-column="advertising" class="snote-encar-column">${snote239EncarIcon(c)}</td>`:''}<td data-purchase-column="status">${statusSelect(c)}</td>${isPurchaseListRoute()?`<td data-purchase-column="age" data-column-priority="inventoryAge" class="snote202-age">${snote202InventoryAge(c.purchaseAt)}</td>`:''}${snote177PurchaseReadouts(c,false,true)}${route==='sell'?`<td>${snote221IncomeButton(c)}</td>`:''}</tr>`).join('')}</tbody></table>`;
}
function accountantCarMobile(rows){
 if(!rows.length)return '<div class="empty">표시할 차량이 없습니다.</div>';
 const listManufacturer=['buy','sell','companyBuy'].includes(route);
 return rows.map(c=>`<div class="acct-mobile-card${snote161ContractingClass(c)}" data-registration-car-id="${esc(c.id)}" role="button" tabindex="0" onclick="openVehicle(this.dataset.registrationCarId)" onkeydown="if(event.key==='Enter')openVehicle(this.dataset.registrationCarId)">${snoteListPhotoThumb(c)}<div class="acct-mobile-heading"><div data-purchase-column="model" class="snote222-model-line"><strong>${(globalThis.SnoteVehicleListName?.html(c,listManufacturer)??esc(c.model))}${listManufacturer?`<small data-purchase-column="model" class="snote-list-manufacturer">${(globalThis.SnoteManufacturerIcons?.manufacturerHtml?.(c.make||c.brand||c.manufacturer,c.model)||esc(c.make||c.brand||c.manufacturer||'제조사 미입력'))}</small>`:''}</strong>${snote176PurchaseColumn('color',snote222VehicleColor(c))}</div><span class="snote-mobile-encar-actions">${snote176PurchaseColumn('advertising',snote239EncarIcon(c))}${snote176PurchaseColumn('status',statusSelect(c))}</span></div><p class="acct-mobile-sub"><span data-purchase-column="plate">${esc(c.plate)}</span><span data-purchase-column="owner"> · ${esc(dealerLabel(c))}</span></p><div class="acct-mobile-fields"><div data-purchase-column="year"><label>연식</label><strong>${esc(vehicleYearLabel(c))}</strong></div><div data-purchase-column="mileage"><label>주행거리</label><strong>${esc(c.km!==undefined&&c.km!==null?formatKm(c.km)+' km':'-')}</strong></div><div data-purchase-column="purchaseDate"><label>매입일자</label><strong>${esc(c.purchaseAt||'-')}</strong></div><div data-purchase-column="buyPrice" class="snote-money-column"><label>매입가격</label><strong>${num(c.buy)}원</strong></div><div data-purchase-column="inventoryLoan" class="snote-money-column"><label>재고대출금</label><strong>${num(inventoryLoanOf(c))}원</strong></div><div data-purchase-column="lender"><label>재고금융사</label><strong>${snote202FinanceState(c)}</strong></div>${isPurchaseListRoute()?`<div data-purchase-column="documents"><label>서류</label>${snote174DocumentCountHtml(c)}</div><div data-purchase-column="age"><label>경과일자</label><strong class="snote202-age">${snote202InventoryAge(c.purchaseAt)}</strong></div>`:''}${snote177PurchaseReadouts(c,true,true)}</div>${route==='sell'?snote221IncomeButton(c):''}</div>`).join('');
}
let snoteListWorkflowCaptured=null;
window.addEventListener('snote:route-changed',()=>{snoteListWorkflowCaptured=null;});
function snoteVehicleListPositionContext(){
 if(!currentUser||!['buy','sell','companyBuy'].includes(route))return null;
 const scope=snotePurchaseContext(),root=$('list-screen');if(!scope?.ready||!root||scope.ownerAlias!==currentUser.username||scope.role!==currentUser.role)return null;
 if(typeof window.snoteCompanyPurchaseBridge?.current==='function'&&window.snoteCompanyPurchaseBridge.current(scope)!==true)return null;
 return {key:JSON.stringify([scope.key,currentUser.username,currentUser.role,snoteNavigationSession,route]),fingerprint:JSON.stringify([$('list-query')?.value||'',$('list-filter')?.value||'',accountantFilter(),snote226ActiveSalesMonth(),window.SnoteListSort?.revision?.('vehicles')||0,$('list-pagination')?.querySelector('[aria-current=page]')?.textContent||'1',root.dataset.vehicleView||'',root.dataset.purchaseHiddenColumns||'',window.snoteWorkPriorityFilter?.fingerprint?.()||'']),root};
}
window.snoteCaptureVehicleListPosition=function(carId,trigger){const value=snoteVehicleListPositionContext();if(!value||$('vehicle-overlay')?.classList.contains('open')||typeof window.SnoteVehicleListWorkflow?.capture!=='function')return false;if(snoteListWorkflowCaptured?.key===value.key&&snoteListWorkflowCaptured.fingerprint===value.fingerprint&&snoteListWorkflowCaptured.carId===String(carId))return true;const accepted=window.SnoteVehicleListWorkflow.capture({...value,carId:String(carId),trigger:trigger?.closest?.('[data-registration-car-id]')||trigger||document.activeElement});if(accepted)snoteListWorkflowCaptured={key:value.key,fingerprint:value.fingerprint,carId:String(carId)};return accepted;};
window.snoteRestoreVehicleListPosition=function(){const value=snoteVehicleListPositionContext(),captured=snoteListWorkflowCaptured;snoteListWorkflowCaptured=null;if(!value||!captured||captured.key!==value.key||captured.fingerprint!==value.fingerprint){window.SnoteVehicleListWorkflow?.reset?.();return Promise.resolve(false);}return window.SnoteVehicleListWorkflow?.restore({...value,current:()=>{const now=snoteVehicleListPositionContext();return !!now&&now.key===value.key&&now.fingerprint===value.fingerprint&&!$('vehicle-overlay')?.classList.contains('open')&&!window.SnoteSharedVehicleDetail?.active?.();}})||Promise.resolve(false);};
function snote165OpenListVehicle(event,carId){window.snoteCaptureVehicleListPosition(carId,event?.currentTarget||event?.target);if(window.SnoteReceivedVehicleList?.open?.(carId,event))return;openVehicle(carId);}

function snoteListRegistrationFormatHtml(car){
 const format=esc(snoteListRegistrationFormat(car));
 return format?`<small data-purchase-column="model" class="snote-list-registration-format" title="형식 ${format}" style="display:block;contain:inline-size;contain-intrinsic-inline-size:10em;min-width:0;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#536a7c;font-size:11px;font-weight:400;line-height:1.4">형식 ${format}</small>`:'';
}
function carTable(rows, inventoryDetails=false){
 if(isAccountant())return accountantCarTable(rows);
 if(!rows.length)return '<div class="empty">표시할 차량이 없습니다.</div>';
 const sold=route==='sell',extra=inventoryDetails&&!sold,listManufacturer=['buy','sell','companyBuy'].includes(route);
 return `<table class="${extra?'inventory-table':''}"><thead><tr><th data-purchase-column="model">차량 정보</th>${route==='companyBuy'?'<th data-purchase-column="owner">담당 딜러</th>':''}<th data-purchase-column="color" class="snote222-color-column">색상</th><th data-purchase-column="plate">차량번호</th>${extra?'<th data-purchase-column="year">연식</th><th data-purchase-column="mileage">주행거리</th><th data-purchase-column="purchaseDate">매입일자</th>':''}<th data-purchase-column="buyPrice" data-column-priority="${sold?'':'buyPrice'}" class="snote-money-column">매입가</th><th data-purchase-column="expectedSellPrice" data-column-priority="${sold?'soldPrice':''}" class="snote-money-column">${sold?'판매가':'판매예정가'}</th>${extra?'<th data-purchase-column="lender" class="snote-finance-column">재고금융사</th>':''}${sold?'<th data-column-priority="soldDate">판매 완료일</th>':''}${isPurchaseListRoute()?'<th data-purchase-column="documents" class="snote-document-column">서류</th>':''}${isPurchaseListRoute()?'<th data-purchase-column="advertising" class="snote-encar-column">엔카광고</th>':''}<th data-purchase-column="status">상태 변경</th>${extra&&isPurchaseListRoute()?'<th data-purchase-column="age" data-column-priority="inventoryAge">경과일자</th>':''}${snote177PurchaseHeaders()}${route==='buy'?'<th data-purchase-added data-purchase-column="quote" data-sort-disabled="true">견적서</th>':''}${sold?'<th>소득정산</th>':''}</tr></thead><tbody>${rows.map(c=>`<tr class="vehicle-clickable${snote161ContractingClass(c)}" data-registration-car-id="${esc(c.id)}" tabindex="0" role="button" aria-label="${esc(globalThis.SnoteVehicleListName?.car(c)??c.model)} 차량 상세 열기" onclick="snote165OpenListVehicle(event,'${c.id}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();snote165OpenListVehicle(event,'${c.id}')}"><td data-purchase-column="model"><div class="car-cell">${snoteListPhotoThumb(c)}<div><div class="car-name">${(globalThis.SnoteVehicleListName?.html(c,listManufacturer)??esc(c.model))}</div><div class="car-sub${listManufacturer?' snote-list-manufacturer':''}">${listManufacturer?(globalThis.SnoteManufacturerIcons?.manufacturerHtml?.(c.make||c.brand||c.manufacturer,c.model)||esc(c.make||c.brand||c.manufacturer||'제조사 미입력'))+(extra?'':` · ${esc(vehicleYearLabel(c))} · ${esc(c.km)}km`):(extra?esc(c.make||'차량 상세 보기'):`${esc(vehicleYearLabel(c))} · ${esc(c.km)}km`)}</div>${snoteListRegistrationFormatHtml(c)}</div></div></td>${route==='companyBuy'?`<td data-purchase-column="owner" class="snote-company-dealer">${esc(dealerLabel(c))}</td>`:''}<td data-purchase-column="color" class="snote222-color-column">${snote222VehicleColor(c)}</td><td data-purchase-column="plate">${esc(c.plate)}</td>${extra?`<td data-purchase-column="year" class="inventory-year">${esc(vehicleYearLabel(c))}</td><td data-purchase-column="mileage" class="inventory-km">${c.km!==undefined&&c.km!==null&&String(c.km).trim()!==''?esc(formatKm(c.km))+' km':'-'}</td><td data-purchase-column="purchaseDate" class="inventory-purchase-date">${esc(c.purchaseAt||'-')}</td>`:''}<td data-purchase-column="buyPrice" data-column-priority="${sold?'':'buyPrice'}" class="price snote-money-column">${num(c.buy)}원</td><td data-purchase-column="expectedSellPrice" data-column-priority="${sold?'soldPrice':''}" class="price snote-money-column">${num(sold?salePrice(c):c.sell)}원</td>${extra?`<td data-purchase-column="lender" class="snote-finance-column">${snote202FinanceState(c)}</td>`:''}${sold?`<td data-column-priority="soldDate">${esc(c.soldAt||'미입력')}</td>`:''}${isPurchaseListRoute()?`<td data-purchase-column="documents" class="snote-document-column">${snote174DocumentCountHtml(c)}</td>`:''}${isPurchaseListRoute()?`<td data-purchase-column="advertising" class="snote-encar-column">${snote239EncarIcon(c)}</td>`:''}<td data-purchase-column="status">${statusSelect(c)}</td>${extra&&isPurchaseListRoute()?`<td data-purchase-column="age" data-column-priority="inventoryAge" class="snote202-age">${snote202InventoryAge(c.purchaseAt)}</td>`:''}${snote177PurchaseReadouts(c)}${route==='buy'?`<td data-purchase-added data-purchase-column="quote">${snote177ListQuoteButton(c)}</td>`:''}${sold?`<td>${snote221IncomeButton(c)}</td>`:''}</tr>`).join('')}</tbody></table>`
}
function snoteMobileWorkflowCards(rows){
 const sold=route==='sell',accountant=isAccountant(),workflow=sold?'sell':'buy';
 if(!rows.length)return '<div class="empty">표시할 차량이 없습니다.</div>';
 return rows.map(c=>{const listName=esc(globalThis.SnoteVehicleListName?.car(c)??c.model),date=sold?c.soldAt:c.purchaseAt,dateText=String(date||'미입력').replaceAll('-','.'),actions=(accountant?'':snote176PurchaseColumn('advertising',snote239EncarIcon(c)))+(route==='buy'&&!accountant?snote177ListQuoteButton(c):'')+(sold?snote221IncomeButton(c):'');return `<div class="vehicle-card snote209-vehicle-card snote-workflow-card${accountant?' acct-mobile-card':''}${snote161ContractingClass(c)}" data-list-workflow-card="${workflow}" data-registration-car-id="${esc(c.id)}" role="button" tabindex="0" aria-label="${listName} 차량 상세 열기" onclick="snote165OpenListVehicle(event,this.dataset.registrationCarId)" onkeydown="if(event.target===this&&(event.key==='Enter'||event.key===' ')){event.preventDefault();snote165OpenListVehicle(event,this.dataset.registrationCarId)}">${snoteListPhotoThumb(c)}<div class="snote-workflow-card-content"><div class="snote-workflow-row-primary"><div class="snote-workflow-identity"><strong data-purchase-column="model" class="snote-workflow-model car-name" title="${listName}">${listName}</strong><small data-purchase-column="model" class="snote-list-manufacturer">${(globalThis.SnoteManufacturerIcons?.manufacturerHtml?.(c.make||c.brand||c.manufacturer,c.model)||esc(c.make||c.brand||c.manufacturer||'제조사 미입력'))}</small>${snoteListRegistrationFormatHtml(c)}</div><span data-purchase-column="status" class="snote-workflow-status">${statusSelect(c)}</span>${actions?`<details class="snote-workflow-actions" onclick="event.stopPropagation()" onkeydown="event.stopPropagation()"><summary aria-label="${listName} 차량 작업">···</summary><div class="snote-workflow-action-menu" role="group" aria-label="차량 작업">${actions}</div></details>`:''}</div><div class="snote-workflow-row-secondary"><span data-purchase-column="plate" class="snote-workflow-plate">${esc(c.plate||'번호 미입력')}</span><strong data-purchase-column="${sold?'expectedSellPrice':'buyPrice'}" data-column-priority="${sold?'soldPrice':'buyPrice'}" class="snote-workflow-amount" aria-label="${sold?'판매가':'매입가'} ${num(sold?salePrice(c):c.buy)}원">${num(sold?salePrice(c):c.buy)}원</strong><time${sold?'':' data-purchase-column="purchaseDate"'} class="snote-workflow-date" title="${sold?'판매일':'매입일'} ${esc(dateText)}">${esc(dateText)}</time></div></div></div>`;}).join('');
}
function carMobile(rows, inventoryDetails=false){
 if(['buy','sell'].includes(route)&&window.matchMedia?.('(max-width:760px)').matches)return snoteMobileWorkflowCards(rows);
 if(isAccountant())return accountantCarMobile(rows);
 if(!rows.length)return '<div class="empty">표시할 차량이 없습니다.</div>';
 const sold=route==='sell',extra=inventoryDetails&&!sold,listManufacturer=['buy','sell','companyBuy'].includes(route);
 return rows.map(c=>`<div class="vehicle-card snote209-vehicle-card${snote161ContractingClass(c)}" data-registration-car-id="${esc(c.id)}" role="button" tabindex="0" onclick="snote165OpenListVehicle(event,'${c.id}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();snote165OpenListVehicle(event,'${c.id}')}">${snoteListPhotoThumb(c)}<div class="vehicle-info"><div data-purchase-column="model" class="vehicle-title snote222-model-line"><span>${(globalThis.SnoteVehicleListName?.html(c,listManufacturer)??esc(c.model))}${listManufacturer?`<small data-purchase-column="model" class="snote-list-manufacturer">${(globalThis.SnoteManufacturerIcons?.manufacturerHtml?.(c.make||c.brand||c.manufacturer,c.model)||esc(c.make||c.brand||c.manufacturer||'제조사 미입력'))}</small>`:''}${snoteListRegistrationFormatHtml(c)}</span>${snote176PurchaseColumn('color',snote222VehicleColor(c))}</div><div class="snote220-card-summary"><div data-purchase-column="plate" class="vehicle-meta"><span class="snote220-card-plate">${esc(c.plate)}</span>${!extra?`<span class="snote220-card-specs"><span class="snote220-spec-separator" aria-hidden="true"> · </span>${esc(vehicleYearLabel(c))} · ${esc(c.km)}km</span>`:''}</div><div data-purchase-column="expectedSellPrice" class="vehicle-price"><span class="snote221-mobile-price-label">판매가</span><span class="snote209-price-label">${sold?'판매가':'판매예정가'}</span> <strong class="snote209-price-amount">${num(sold?salePrice(c):c.sell)}원</strong></div></div>${extra?`<div class="vehicle-inventory-meta"><span data-purchase-column="year"><b>연식</b>${esc(vehicleYearLabel(c))}</span><span data-purchase-column="mileage"><b>주행거리</b>${c.km!==undefined&&c.km!==null&&String(c.km).trim()!==''?esc(formatKm(c.km))+' km':'-'}</span><span data-purchase-column="purchaseDate"><b>매입일자</b>${esc(c.purchaseAt||'-')}</span></div>`:''}<div class="snote209-card-secondary">${route==='companyBuy'?`<div data-purchase-column="owner" class="car-sub snote-company-dealer">${esc(dealerLabel(c))}</div>`:''}<div data-purchase-column="buyPrice" class="snote-card-buy-price snote-money-column"><span>매입가</span><strong>${num(c.buy)}원</strong></div>${extra?`<span data-purchase-column="lender" class="prestock-mobile-line snote202-mobile-finance">재고금융사 · ${snote202FinanceState(c)}</span>`:''}${sold?`<div class="sale-date-chip">판매 완료일 ${esc(c.soldAt||'미입력')}</div>`:''}${isPurchaseListRoute()?`<span data-purchase-column="documents" class="snote-mobile-documents"><span>서류</span>${snote174DocumentCountHtml(c)}</span>`:''}</div>${route==='buy'?`<div class="snote-purchase-extra-fields">${snote177PurchaseReadouts(c,true)}</div>`:''}</div><div class="vehicle-right" role="group" aria-label="차량 작업">${snote176PurchaseColumn('advertising',snote239EncarIcon(c))}${route==='buy'?`<span data-purchase-added data-purchase-column="quote">${snote177ListQuoteButton(c)}</span>`:''}${snote176PurchaseColumn('status',statusSelect(c))}${extra&&isPurchaseListRoute()?`<small data-purchase-column="age" class="snote202-mobile-age">경과 ${snote202InventoryAge(c.purchaseAt)}</small>`:''}${sold?snote221IncomeButton(c):''}</div></div>`).join('')}
function snotePurchaseDateSortKey(value){
 const match=/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(String(value||'').trim());
 if(!match)return '';
 const key=match[1]+'-'+match[2].padStart(2,'0')+'-'+match[3].padStart(2,'0');
 const time=Date.parse(key+'T00:00:00Z');
 return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===key?key:'';
}
/* Reconcile list projections by identity; observers may decorate retained rows and headers. */
const snoteVehicleListViews=new WeakMap();
function snoteRenderVehicleList(host,html,scope){
 const previous=snoteVehicleListViews.get(host),same=previous?.actor===currentUser&&previous.role===currentUser?.role&&previous.scope===scope&&previous.root?.parentNode===host;
 if(same&&previous.html===html)return;
 const template=document.createElement('template');template.innerHTML=html;
 const root=template.content.firstElementChild,table=root?.tagName==='TABLE'?root:null;
 const frame=table?table.className+'|'+table.tHead?.outerHTML:'cards';
 const nextRows=table?[...table.tBodies[0].children]:[...template.content.children];
 const keyed=nextRows.length>0&&nextRows.every(row=>row.hasAttribute('data-registration-car-id'))&&new Set(nextRows.map(row=>row.dataset.registrationCarId)).size===nextRows.length;
 const records=new Map();
 if(same&&keyed&&previous.frame===frame&&previous.keyed){
  const body=table?previous.root.tBodies[0]:host;
  const wanted=new Set(nextRows.map(row=>row.dataset.registrationCarId));
  for(const row of [...body.children])if(!wanted.has(row.dataset.registrationCarId))row.remove();
  nextRows.forEach((row,index)=>{
   const id=row.dataset.registrationCarId,raw=row.outerHTML,old=previous.rows.get(id);
   const node=old?.html===raw&&old.node.parentNode===body?old.node:row;
   if(old&&node!==old.node&&old.node.parentNode===body)old.node.remove();
   if(body.children[index]!==node)body.insertBefore(node,body.children[index]||null);
   records.set(id,{html:raw,node});
  });
  snoteVehicleListViews.set(host,{actor:currentUser,role:currentUser?.role,scope,html,frame,keyed,root:host.firstElementChild,rows:records});return;
 }
 if(keyed)for(const row of nextRows)records.set(row.dataset.registrationCarId,{html:row.outerHTML,node:row});
 host.replaceChildren(template.content);
 snoteVehicleListViews.set(host,{actor:currentUser,role:currentUser?.role,scope,html,frame,keyed,root:host.firstElementChild,rows:records});
}
function snoteVehicleListIdentity(car){return String(car.ownerId||'')+'\u0000'+String(car.id||'');}
function snoteVehicleRegistrationTime(car){const match=/^vehicle-.+-([a-z0-9]+)-[a-z0-9]+$/.exec(String(car.id||''));return match?parseInt(match[1],36)||0:0;}
function snoteVehicleListTie(a,b){const recent=snoteVehicleRegistrationTime(b)-snoteVehicleRegistrationTime(a);if(recent)return recent;const left=snoteVehicleListIdentity(a),right=snoteVehicleListIdentity(b);return left<right?-1:left>right?1:0;}
function renderCars(){
 const workflowHost=$('list-screen');if(workflowHost){if(['buy','sell'].includes(route))workflowHost.dataset.listWorkflow=route;else delete workflowHost.dataset.listWorkflow;}
 window.SnoteReceivedVehicleList?.prepare?.();
 const count=$('snote-vehicle-count');if(count)count.hidden=route!=='buy'&&route!=='sell';
 snoteRefreshSalesOverview();
 const scope=snotePurchaseContext(),navigation=scope?.key||'';if(navigation!==snotePurchaseNavigationScope){snotePurchaseNavigationScope=navigation;buildMenus();}
 if((route==='companyBuy'||isAccountant())&&window.snoteEnsureCompanyPurchase?.()!==true){const status=window.snoteCompanyPurchaseMessage?.()||'상사 매물을 불러오는 중…',copy=`<div class="empty"><p>${esc(status)}</p><button class="snote-list-action" type="button" aria-label="상사 매입 새로고침" data-tooltip="새로고침" onclick="window.snoteRefreshCompanyPurchase?.()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 5v6h-6M4 19v-6h6M5.5 8a7 7 0 0 1 11.6-2L20 9M4 15l2.9 3A7 7 0 0 0 18.5 16"/></svg></button></div>`;snoteRenderVehicleList($('list-table'),copy,route+':'+navigation);snoteRenderVehicleList($('list-mobile'),copy,route+':'+navigation);if($('list-pagination').childNodes.length)$('list-pagination').replaceChildren();$('list-pagination').hidden=true;if(count)count.textContent='0대';snote226RenderSalesMonth(0);return;}
 if(isAccountant()&&!['buy','sell'].includes(route))return;
 if(route==='dashboard'){
  // The list is hidden on home. Discard the previous view without building two new lists.
  for(const id of ['list-table','list-mobile','list-pagination']){
   const host=$(id);if(host?.firstChild){host.replaceChildren();snoteVehicleListViews.delete(host);}
  }
  return;
 }
 if(route==='companyBuy'||isAccountant())renderAccountantBar();
 const all=getFiltered('list'),inventory=isPurchaseListRoute();
 if(route==='buy'||route==='sell'){$('list-title').textContent=route==='buy'?'매입 차량':'판매 차량';if(count)count.textContent=num(all.length)+'대';}
 if(inventory)all.sort((a,b)=>snotePurchaseDateSortKey(b.purchaseAt).localeCompare(snotePurchaseDateSortKey(a.purchaseAt))||snoteVehicleListTie(a,b));
 const l=snote236Paginate(all,'vehicles',JSON.stringify([currentUser?.username,route,isPurchaseListRoute()?scope?.key:'',$('list-query')?.value,$('list-filter')?.value,route==='buy'&&!isAccountant()?'all':accountantFilter(),snote226ActiveSalesMonth(),window.snoteWorkPriorityFilter?.fingerprint?.()||'']),'list-pagination',()=>renderCars());
 if(route==='sell'&&!l.length){
  const period=snote226ActiveSalesMonth(),label=snote226SalesMonthLabel(period),empty=`<div class="empty snote-sales-empty"><strong>${esc(label)}에 조건에 맞는 판매 완료 차량이 없습니다.</strong><p>${period==='all'?'검색어나 담당자 조건을 확인해 주세요.':'다른 월을 선택하거나 전체 기간에서 확인해 주세요.'}</p>${period!=='all'?'<button type="button" onclick="snote226SetSalesMonth(\'all\')">전체 기간 보기</button>':''}</div>`;
  snoteRenderVehicleList($('list-table'),empty,route+':'+navigation);snoteRenderVehicleList($('list-mobile'),empty,route+':'+navigation);
 }else{snoteRenderVehicleList($('list-table'),carTable(l,inventory),route+':'+navigation);snoteRenderVehicleList($('list-mobile'),carMobile(l,inventory),route+':'+navigation);}
 window.SnoteModelImages?.scan(workflowHost);
 snote226RenderSalesMonth(all.length);
 window.SnotePurchaseRegistrationSuccess?.rendered();
 window.snoteWorkPriorityFilter?.renderChip?.();
}
const snoteMobileListWorkflowQuery=window.matchMedia?.('(max-width:760px)');
snoteMobileListWorkflowQuery?.addEventListener('change',()=>{if(currentUser&&['buy','sell'].includes(route))renderCars();});
/* Sold vehicles release active inventory-finance capacity; their stored history stays intact. */
let INVENTORY_LENDERS=['KB캐피탈','JB우리금융','메리츠','현대캐피탈','상사재고'];
function financeCarRows({allDealers=false}={}){if(!snote135FinanceCompanyReady())return [];return cars.filter(c=>c.status!=='판매완료'&&window.snoteCompanyPurchaseBridge?.carAllowed?.(c)===true&&(allDealers||accountantFilter()==='all'||c.ownerId===accountantFilter()));}
/* One verified company aggregate; list filters never change these totals. */
let snote135FinanceCompanyState=null;
function snote135FinanceContext(){
 const purchase=snotePurchaseContext(),authority=window.snoteFinanceLockBridge?.context?.();
 if(!purchase?.canRead||!authority||!['admin','accountant'].includes(authority.role)||authority.companyId!==purchase.companyId||authority.userId!==purchase.userId||authority.role!==purchase.role||window.snoteFinanceLockBridge.current(authority)!==true)return null;
 return {...purchase,key:purchase.key+':'+authority.key,authority,purchase};
}
function snote135FinanceCompanyReady(){
 const context=snote135FinanceContext();if(!context?.ready)return false;
 if(context.role==='accountant')return window.snoteCompanyPurchaseIsReady?.()===true;
 return snote135FinanceCompanyState?.key===context.key&&snote135FinanceCompanyState.client===context.authority.client&&snote135FinanceCompanyState.ready===true;
}
let snote2320FinanceView=null;
function snote2320FinanceSignature(data){
 const rows=financeCarRows({allDealers:true}).filter(car=>inventoryLoanOf(car)>0).map(car=>[car.ownerId,car.id,car.model,car.make,car.brand,car.manufacturer,car.plate,vehicleYearLabel(car),detailYearLabel(car),car.km,car.buy,inventoryLoanOf(car),car.inventoryLender,car.purchaseAt,car.color,dealerLabel(car)]);
 const ledger=zc182ActiveStandalone({allDealers:true}).filter(entry=>entry.loan>0).map(entry=>[entry.id,entry.dealerId,entry.model,entry.make,entry.brand,entry.manufacturer,entry.plate,entry.loan,entry.lender,entry.purchaseAt,snote222LedgerColor(entry),dealerLabel({ownerId:entry.dealerId})]);
 return JSON.stringify([data,rows,ledger]);
}
function snote2320RefreshFinanceView(data){
 if(route!=='inventoryFinance'||typeof document==='undefined'||!document.getElementById('inventory-finance-tbody')||data?.ready!==true)return;
 const context=snote135FinanceContext();if(!context?.ready)return;const signature=snote2320FinanceSignature(data);
 if(snote2320FinanceView?.key===context.key&&snote2320FinanceView.client===context.authority.client&&snote2320FinanceView.signature===signature)return;
 if(document.getElementById('zc182-finance-overlay')?.hidden===false)return;
 const focused=document.activeElement,id=['inventory-finance-search','inventory-lender-filter'].includes(focused?.id)?focused.id:null,selection=id==='inventory-finance-search'?[focused.selectionStart,focused.selectionEnd,focused.selectionDirection]:null;
 const scrollers='#snote-app .main,#snote-app main.content,#alt-content .tablewrap',left=window.scrollX,top=window.scrollY,scrolls=[...document.querySelectorAll(scrollers)].map(element=>[element.scrollLeft,element.scrollTop]);
 buildInventoryFinance({preserveControls:true});
 const target=id&&document.getElementById(id);if(target&&document.activeElement!==target){target.focus({preventScroll:true});if(selection&&typeof selection[0]==='number')target.setSelectionRange(...selection);}
 [...document.querySelectorAll(scrollers)].forEach((element,index)=>{if(scrolls[index])[element.scrollLeft,element.scrollTop]=scrolls[index];});window.scrollTo({left,top,behavior:'instant'});
}
function snote135NotifyFinance(){const data=window.snoteInventoryFinanceAggregate?.();if(data){snote2320RefreshFinanceView(data);window.dispatchEvent(new CustomEvent('snote:inventory-finance-ready',{detail:{key:data.key,companyId:data.companyId,ready:data.ready}}));}}
function snote135EnsureFinanceCompany(){
 const context=snote135FinanceContext();if(!context?.ready){if(!context||snote135FinanceCompanyState?.key!==context.key)snote135FinanceCompanyState=null;return false;}
 if(context.role==='accountant')return window.snoteEnsureCompanyPurchase?.()===true;
 if(snote135FinanceCompanyState?.key!==context.key||snote135FinanceCompanyState.client!==context.authority.client)snote135FinanceCompanyState={key:context.key,client:context.authority.client,ready:false,loading:false,error:''};
 const state=snote135FinanceCompanyState;if(state.ready)return true;
 if(window.snoteCompanyPurchaseIsReady?.()===true){state.ready=true;return true;}
 if(!state.loading&&!state.error){state.loading=true;state.task=(async()=>{try{
  await window.snoteCompanyPurchaseBridge.load(context.purchase);const now=snote135FinanceContext();if(snote135FinanceCompanyState!==state||!now?.ready||now.key!==context.key||now.authority.client!==context.authority.client)return;state.ready=true;
 }catch(error){const now=snote135FinanceContext();if(snote135FinanceCompanyState===state&&now?.key===context.key){state.ready=false;state.error=error?.code||'NETWORK';}}
 finally{state.loading=false;if(snote135FinanceCompanyState===state&&snote135FinanceContext()?.key===context.key){if(route==='inventoryFinance')buildInventoryFinance();snote135NotifyFinance();}}})();}
 return false;
}
window.snoteEnsureInventoryFinanceAggregate=snote135EnsureFinanceCompany;
function snote246FinanceLenders(stat,limit,used){
 const grouped=new Map(),name=value=>typeof value==='string'&&value.trim()&&value.trim().length<=120&&!/[\u0000-\u001f\u007f]/.test(value)?value.trim():null;
 const rowFor=value=>{if(!grouped.has(value))grouped.set(value,{name:value,registered:false,limit:null,used:0});return grouped.get(value);};
 for(const record of ACC44_LENDER_LIMITS){
  const label=name(record[0]),amount=Number(record[1]||0);if(!label||!Number.isSafeInteger(amount)||amount<0)return null;
  const row=rowFor(label);row.registered=true;row.limit=(row.limit??0)+amount;if(!Number.isSafeInteger(row.limit))return null;
 }
 for(const record of [...stat.rows.map(car=>({name:car.inventoryLender,amount:inventoryLoanOf(car)})),...stat.unmatched.map(item=>({name:item.lender,amount:item.loan}))]){
  if(!Number.isSafeInteger(record.amount)||record.amount<0)return null;
  const row=rowFor(name(record.name));row.used+=record.amount;if(!Number.isSafeInteger(row.used))return null;
 }
 const rows=[...grouped.values()];if(rows.length>5000||rows.reduce((sum,row)=>sum+(row.limit??0),0)!==limit||rows.reduce((sum,row)=>sum+row.used,0)!==used)return null;
 return rows;
}
window.snoteInventoryFinanceAggregate=()=>{
 const context=snote135FinanceContext(),empty={key:context?.key||'',ready:false,companyId:context?.companyId||null,limit:0,used:0,remaining:0};
 if(!context?.ready||!snote135FinanceCompanyReady()||!Array.isArray(window.snoteInventoryFinanceLedgerBridge?.rows?.())||!Array.isArray(window.snotePrestockSettingsBridge?.rows?.()))return empty;
 const stat=zc182Usage({allDealers:true}),limit=ACC44_LENDER_LIMITS.reduce((sum,row)=>sum+Number(row[1]||0),0),used=stat.rows.reduce((sum,car)=>sum+inventoryLoanOf(car),0)+stat.unmatched.reduce((sum,row)=>sum+row.loan,0),remaining=limit-used;
 return Number.isSafeInteger(limit)&&limit>=0&&Number.isSafeInteger(used)&&used>=0&&Number.isSafeInteger(remaining)?{key:context.key,ready:true,companyId:context.companyId,limit,used,remaining,lenders:snote246FinanceLenders(stat,limit,used)}:empty;
};
window.addEventListener('snote:company-cars-ready',snote135NotifyFinance);
window.addEventListener('snote-vehicle-changed',snote135NotifyFinance);
window.addEventListener('snote:auth-reset',()=>{snote2320FinanceView=null;});
function snote135RetryFinance(){snote135FinanceCompanyState=null;window.snoteRefreshCompanyPurchase?.();buildInventoryFinance();}


const ZC157_FINANCE_KEY='s-note-office-v157-finance-companies';
/* v2.03: shared supplemental settings live in the existing finance_limits cloud dataset,
 * avoiding breaking schema migrations. The final record is metadata, not a lender. */
const SNOTE203_META='_snote203_meta';
function snote203Meta(){
 return window.snotePrestockSettingsBridge?.meta?.()||{};
}
function snote203PrestockConfig(){
 const cfg=snote203Meta().prestock||{};
 return {total:Number.isSafeInteger(cfg.total)&&cfg.total>=0?cfg.total:null,
 bank:String(cfg.bank||'').slice(0,35),
 account:String(cfg.account||'').slice(0,45),
 holder:String(cfg.holder||'').slice(0,45)};
}
function snote203WriteMeta(patch){
 if(!isSnoteAdmin()||window.snotePrestockSettingsBridge?.canWrite?.()!==true)return false;
 const rows=window.snotePrestockSettingsBridge.rows();
 const lenders=Array.isArray(rows)?rows.filter(Array.isArray):ACC44_LENDER_LIMITS.map(x=>[x[0],SnoteMoney.legacy(x[1]),x[2]]);
 const meta={...snote203Meta(),...patch};
 try{localStorage.setItem(ZC157_FINANCE_KEY,JSON.stringify([...lenders,{[SNOTE203_META]:meta}]));return true}
 catch(e){console.warn(e);toast('상사 설정을 저장하지 못했습니다.');return false}
}
function snote203SavePrestockSettings(){
 if(!isSnoteAdmin())return;
 const raw=($('snote203-bank-total')?.value||'').replaceAll(',','').trim();
 const bank=$('snote203-bank-name')?.value.trim()||'',account=$('snote203-bank-account')?.value.trim()||'',holder=$('snote203-bank-holder')?.value.trim()||'';
 const total=Number(raw);
 if(!/^\d{1,13}$/.test(raw)||!Number.isSafeInteger(total)||total<0||!bank||!account||!holder){toast('선재고 총액과 은행·계좌번호·계좌명을 확인하세요.');return}
 if(snote203WriteMeta({prestock:{total,bank,account,holder}}))toast('선재고 계좌 설정을 저장했습니다.');
}
function snote203SaveLender(name,amount,rate){
 if(!isSnoteAdmin())return false;
 if(!Number.isSafeInteger(amount)||amount<0||amount>1000000000000||!Number.isFinite(rate)||rate<0||rate>100){toast('금융 한도 또는 연이율을 확인하세요.');return false}
 const next=ACC44_LENDER_LIMITS.map(x=>x[0]===name?[x[0],amount,rate]:x);
 return persistFinanceCompanies(next);
}

function restoreFinanceCompanies(verifiedRows){
 try{
  const saved=Array.isArray(verifiedRows)?verifiedRows:window.snotePrestockSettingsBridge?.rows?.();
  if(!Array.isArray(saved))return;
  const clean=[];const used=new Set();
  for(const item of saved){if(!Array.isArray(item))continue;const name=String(item[0]||'').trim(),limit=Number(SnoteMoney.toWon(item[1]));if(name&&name.length<=45&&!used.has(name)&&Number.isFinite(limit)&&limit>=0&&limit<=1000000000000){clean.push([name,limit,item[2]!=null&&String(item[2]).trim()!==''&&Number.isFinite(Number(item[2]))&&Number(item[2])>=0&&Number(item[2])<=100?Number(item[2]):null]);used.add(name)}}
  ACC44_LENDER_LIMITS=clean;INVENTORY_LENDERS=snote169CompanyLenderNames();
 }catch(e){console.warn('금융사 설정 불러오기 실패',e)}
}
function persistFinanceCompanies(next){
 if(!Array.isArray(window.snotePrestockSettingsBridge?.rows?.())){toast('소속 상사의 금융사 설정을 먼저 확인해 주세요.');return false;}
 if(!isFinanceManager()||!Array.isArray(next)||next.some(x=>!Array.isArray(x)||!Number.isSafeInteger(x[1])||x[1]<0||x[1]>1000000000000))return false;
 try{const extra=snote203Meta();const prepared=next.map(x=>[x[0],x[1],x[2]!=null&&String(x[2]).trim()!==''&&Number.isFinite(Number(x[2]))?Number(x[2]):(ACC44_LENDER_LIMITS.find(y=>y[0]===x[0])?.[2]??null)]);localStorage.setItem(ZC157_FINANCE_KEY,JSON.stringify([...prepared.map(x=>[x[0],SnoteMoney.legacy(x[1]),x[2]]),{[SNOTE203_META]:extra}]));ACC44_LENDER_LIMITS=prepared;INVENTORY_LENDERS=snote169CompanyLenderNames();return true}
 catch(e){toast('금융사 설정 저장에 실패했습니다.');return false}
}
// Company settings supply picker names; the built-in choice has no invented limit/rate.
function snote169CompanyLenderNames(){
 const catalog=globalThis.snoteDealerRatesBridge?.companyLenderNames?.();
 const rows=Array.isArray(catalog)?catalog.map(name=>[name]):Array.isArray(ACC44_LENDER_LIMITS)?ACC44_LENDER_LIMITS:[];
 return [...new Set([...rows.filter(Array.isArray).map(row=>typeof row[0]==='string'?row[0].trim():'').filter(name=>name&&Array.from(name).length<=45&&!/[\u0000-\u001f\u007f]/.test(name)),'상사재고'])];
}
function snote169LenderOptions(selected='',placeholder='미지정',saved=''){
 const names=snote169CompanyLenderNames();for(const value of [saved,selected])if(typeof value==='string'&&value&&!names.includes(value))names.push(value);
 return `<option value="">${esc(placeholder)}</option>`+names.map(name=>`<option value="${esc(name)}"${name===selected?' selected':''}>${esc(name)}</option>`).join('');
}
function snote169LenderAllowed(value,saved=''){return !value||snote169CompanyLenderNames().includes(value)||typeof saved==='string'&&value===saved;}
function syncLenderPicker(selected){
 const picker=$('detail-inventory-lender');if(!picker)return;
 picker.innerHTML=snote169LenderOptions(selected);picker.value=typeof selected==='string'?selected:'';
}
function buildAccountantSettings(){
 if(!isAccountant())return;
 $('alt-title').style.display='';$('alt-copy').style.display='';
 $('alt-title').textContent='경리 · 설정';$('alt-copy').textContent='딜러 계정과 재고금융사를 관리합니다. 체험판 데이터는 이 브라우저에만 저장됩니다.';
 const dealers=dealerAccounts.filter(a=>a.role!=='accountant');
 $('alt-content').innerHTML=`<div class="zc157-settings">
 <section class="zc157-panel"><div class="zc157-title"><div><h3>딜러 계정 추가</h3><p>아이디 중복을 검사하고 비밀번호를 해시해 등록합니다.</p></div><span>경리 전용</span></div>
 <form id="zc157-dealer-form" onsubmit="zc157AddDealer(event)" autocomplete="off"><div class="zc157-fields">
 <label>딜러 이름 *<input id="zc157-name" maxlength="40" required autocomplete="off" placeholder="이름" /></label>
 <label>딜러 전화번호 *<input id="zc157-phone" type="tel" maxlength="20" required autocomplete="off" placeholder="010-0000-0000" /></label>
 <label>딜러 주민등록번호 (실서버 전용)<input id="zc157-rrn" type="password" maxlength="14" autocomplete="off" placeholder="체험판에서는 입력하지 마세요" /></label>
 <label>딜러 주소 *<input id="zc157-address" maxlength="160" required autocomplete="off" placeholder="주소" /></label>
 <label>아이디 *<input id="zc157-id" maxlength="20" required autocomplete="off" placeholder="영문 시작 · 4~20자" /></label>
 <label>비밀번호 *<input id="zc157-password" type="password" minlength="8" maxlength="100" required autocomplete="new-password" placeholder="8자 이상" /></label>
 </div><p class="zc157-privacy">주민등록번호는 수집 근거·보관 정책·암호화가 준비되지 않은 체험판에서 읽거나 저장하지 않습니다. 입력하더라도 계정에는 반영되지 않습니다. 테스트에는 실명·실제 주민등록번호를 사용하지 마세요.</p>
 <div class="zc157-submit"><span id="zc157-dealer-message" role="status"></span><button type="submit" class="btn-primary" id="zc157-dealer-submit">＋ 계정 추가</button></div></form>
 <div class="zc157-dealer-list"><h4>등록된 딜러 <span>${dealers.length}명</span></h4>${dealers.map(a=>`<div><strong>${esc(a.name||a.username)}</strong><span>${esc(a.username)}</span><small>${esc(a.company||'S-NOTE')}</small></div>`).join('')}</div></section>
 <section class="zc157-panel"><div class="zc157-title"><div><h3>재고금융사 및 한도 관리</h3><p>총 재고한도는 원 단위로 입력합니다. 변경 후 경리 현황에 즉시 반영됩니다.</p></div><span>${ACC44_LENDER_LIMITS.length}개 금융사</span></div>
 <div class="zc157-finance-list">${ACC44_LENDER_LIMITS.map(([name,limit])=>`<div class="zc157-finance-row"><div class="zc157-finance-name">${esc(name)}</div><label>총한도 (원)<input class="zc157-limit" type="text" inputmode="numeric" value="${num(limit)}" data-finance="${esc(name)}" oninput="zc157FormatLimit(this)" /></label><button type="button" class="btn-ghost" onclick="zc157SaveLimit(this)">수정</button><button type="button" class="btn-ghost zc157-remove" onclick="zc157RemoveLender(this)">삭제</button></div>`).join('')}</div>
 <form class="zc157-add-finance" onsubmit="zc157AddLender(event)"><label>신규 금융사<input id="zc157-new-lender" maxlength="45" required placeholder="금융사명" /></label><label>총한도 (원)<input id="zc157-new-limit" type="text" required inputmode="numeric" oninput="zc157FormatLimit(this)" placeholder="예: 1,000,000,000" /></label><button type="submit" class="btn-primary">＋ 금융사 추가</button></form>
 <p class="zc157-privacy">사용 중인 재고금융사는 데이터 보호를 위해 삭제할 수 없습니다. 해당 차량의 금융사를 변경한 뒤 삭제해 주세요. 금융사 설정은 이 브라우저에서만 공유됩니다.</p></section></div>`;
}
async function zc157AddDealer(event){
 event.preventDefault();if(!isAccountant())return;
 const id=$('zc157-id').value.trim().toLowerCase(),password=$('zc157-password').value,name=$('zc157-name').value.trim(),phone=$('zc157-phone').value.trim(),address=$('zc157-address').value.trim();
 const msg=$('zc157-dealer-message'),actor=currentUser,current=snote253MessageCurrent(()=>isAccountant()&&msg.isConnected);
 if(!/^[a-z][a-z0-9_]{3,19}$/.test(id)){snote253Feedback(msg,'아이디는 영문 시작, 영문·숫자·밑줄 4~20자로 입력하세요.');return}
 if(password.length<8||password.length>100){snote253Feedback(msg,'비밀번호는 8자 이상 입력하세요.');return}
 if(!name||!address||!/^0[0-9 -]{8,16}$/.test(phone)){snote253Feedback(msg,'이름, 전화번호, 주소를 확인해주세요.');return}
 const btn=$('zc157-dealer-submit');btn.disabled=true;
 try{
  const existing=await getAccount(id);if(!current())return;if(existing){snote253Feedback(msg,'이미 사용 중인 아이디입니다.');return}
  const salt=bytesHex(crypto.getRandomValues(new Uint8Array(16)));
  const passwordHash=await hashPassword(password,salt);if(!current())return;
  await createAccount({username:id,passwordHash,salt,name,phone,address,role:'dealer',company:actor.company||'S-NOTE',union:actor.union||'',employeeNo:'',createdAt:Date.now()});if(!current())return;
  // 주민등록번호 입력값은 참조하지 않고 저장 전 폼을 폐기합니다.
  const accounts=await getAllAccounts();if(!current())return;dealerAccounts=accounts;
  renderAccountantBar();buildMenus();buildAccountantSettings();toast('새 딜러 계정을 추가했습니다.');
 }catch(e){if(current())snote253Feedback(msg,'계정 추가에 실패했습니다. 아이디 중복 또는 저장 공간을 확인하세요.');console.warn(e)}
 finally{btn.disabled=false}
}
function zc157FormatLimit(input){const v=input.value.replace(/[^0-9]/g,'').slice(0,13);input.value=v?Number(v).toLocaleString('ko-KR'):''}
function zc157ParseLimit(input){const str=String(input||'').replaceAll(',','');return /^\d{1,13}$/.test(str)?Number(str):NaN}
async function zc157SaveLimit(button){
 if(!isFinanceManager())return;
 const row=button.closest('.zc157-finance-row'),input=row?.querySelector('input[data-finance]'),name=input?.dataset.finance,limit=zc157ParseLimit(input?.value);
 if(!name||!Number.isSafeInteger(limit)||limit<0||limit>1000000000000){toast('올바른 한도 금액(원)을 입력하세요.');return}
 const prev=ACC44_LENDER_LIMITS.find(x=>x[0]===name);if(!prev)return;
 const current=snote253MessageCurrent(()=>isFinanceManager()&&input?.isConnected&&zc157ParseLimit(input.value)===limit&&ACC44_LENDER_LIMITS.includes(prev));
 if(!await window.snoteConfirm(`${name} 재고한도를 ${num(limit)}원으로 수정하시겠습니까?`,{isCurrent:current})||!current())return;
 if(persistFinanceCompanies(ACC44_LENDER_LIMITS.map(x=>[x[0],x[0]===name?limit:x[1]]))){buildAccountantSettings();toast('금융사 한도를 수정했습니다.')}
}
function zc157AddLender(event){
 event.preventDefault();if(!isFinanceManager())return;
 const name=$('zc157-new-lender').value.trim(),limit=zc157ParseLimit($('zc157-new-limit').value);
 if(!name||name.length>45||!Number.isFinite(limit)){toast('금융사명과 한도금액을 확인해주세요.');return}
 if(ACC44_LENDER_LIMITS.some(row=>row[0]===name)){toast('이미 등록된 금융사입니다.');return}
 if(ACC44_LENDER_LIMITS.length>=30){toast('금융사는 최대 30곳까지 등록할 수 있습니다.');return}
 if(persistFinanceCompanies([...ACC44_LENDER_LIMITS,[name,limit,0]])){buildAccountantSettings();toast('금융사를 추가했습니다.')}
}
async function zc157RemoveLender(button){
 if(!isFinanceManager())return;
 const name=button.closest('.zc157-finance-row')?.querySelector('input[data-finance]')?.dataset.finance;
 if(!name)return;
 if(cars.some(c=>c.inventoryLender===name)){toast('연결된 차량이 있어 삭제할 수 없습니다. 먼저 차량 상세에서 금융사를 변경하세요.');return}
 if(ACC44_LENDER_LIMITS.length<=1){toast('금융사는 최소 한 곳 이상 등록해야 합니다.');return}
 const current=snote253MessageCurrent(()=>isFinanceManager()&&button.isConnected&&ACC44_LENDER_LIMITS.some(row=>row[0]===name)&&ACC44_LENDER_LIMITS.length>1&&!cars.some(c=>c.inventoryLender===name));
 if(!await window.snoteConfirm(`${name} 금융사를 삭제하시겠습니까?`,{isCurrent:current})||!current())return;
 if(persistFinanceCompanies(ACC44_LENDER_LIMITS.filter(x=>x[0]!==name))){buildAccountantSettings();toast('금융사를 삭제했습니다.')}
}

function lenderText(c){return inventoryLoanOf(c)<=0?'현금차량':typeof c.inventoryLender==='string'&&c.inventoryLender.trim()?c.inventoryLender:'미지정'}
function lenderBadge(c){const t=lenderText(c);return `<span class="${inventoryLoanOf(c)<=0?'zc-cash-badge':'zc-finance-label'}" data-lender="${esc(t)}">${esc(t)}</span>`}
function saveInventoryLender(event,id){event?.stopPropagation();toast('경리 계정은 차량의 재고금융사를 변경할 수 없습니다.');}

/* v1.93: 선재고 지급액/잔액은 입력·표시·검증 모두 원(₩) 단위.
   기존 PRESTOCK_V148_KEY의 amount 필드 자체가 원 단위 정수이므로 절대로 마이그레이션하거나 10000배 변환하지 않는다. */
function prestockFormatWon(won){return Math.round(Number(won||0)).toLocaleString('ko-KR')}
function prestockParseWon(s){
 const clean=String(s??'').replaceAll(',','').trim();
 if(!/^\d{1,13}$/.test(clean))return NaN;
 const amount=Number(clean);
 return Number.isSafeInteger(amount)&&amount>=0?amount:NaN;
}
function formatPrestockWon(el){
 const raw=String(el.value||''),clean=raw.replaceAll(',','');
 if(/[^0-9]/.test(clean))toast('원 단위 정수만 입력할 수 있습니다.');
 const digits=clean.replace(/\D/g,'').slice(0,13);
 el.value=digits?Number(digits).toLocaleString('ko-KR'):'';
}
/* v1.48 — 선재고 장부: v1.47 내역 자동 이전, 확인 후 상환·수정·삭제, 브라우저 저장 */
const PRESTOCK_STORAGE_KEY='s-note-office-v147-prestock-entries'; // 이전 버전 데이터 보존
const PRESTOCK_V148_KEY='s-note-office-v148-prestock-ledger';
let psEditingId=null,psMenuId=null,psPendingAction=null;
const PRESTOCK_PAGE_SIZE=15;
let psPage=1;

const snote136PrestockDrafts=new Map();let snote136PrestockView=0,snote136PrestockJob=null,snote136PrestockScope='';
function snote136PrestockContext(){const context=snote135FinanceContext();return context?.ready&&window.zc86Cloud?.ready&&window.snotePrestockLedgerBridge?.canWrite?.()===true&&['admin','accountant'].includes(context.role)?context:null;}
function snote136PrestockCurrent(job,view=true){const now=snote136PrestockContext();return !!job&&!!now&&now.key===job.context.key&&now.authority.client===job.context.authority.client&&currentUser===job.actor&&(!view||route==='prestock'&&snote136PrestockView===job.view);}
function snote136PrestockValues(row){return {date:String(row.date||'').replaceAll('-','.'),model:String(row.model||''),plate:String(row.plate||''),dealer:String(row.dealer||''),amount:prestockFormatWon(row.amount)};}
function snote136PrestockDraft(row){const context=snote136PrestockContext(),draft=snote136PrestockDrafts.get(row.id);return context&&draft?.key===context.key?draft:null;}
function snote136PrestockStart(input){
 const context=snote136PrestockContext(),id=input.dataset.psRow,row=prestockAllRows().find(item=>item.id===id);if(!context||route!=='prestock'||!row||row.type==='adjustment')return null;
 let draft=snote136PrestockDraft(row);if(!draft){draft={id,key:context.key,baseline:JSON.stringify(row),values:snote136PrestockValues(row),attempt:null};snote136PrestockDrafts.set(id,draft);}psEditingId=id;return draft;
}
function snote136PrestockMessage(text,tone='info'){const status=$('ps-inline-status');if(status){status.hidden=!text;status.textContent=text;status.dataset.tone=tone;if(text&&['error','success'].includes(tone))snote253Feedback(status,text,tone);}}
function snote136PrestockInput(input,event){
 const draft=snote136PrestockStart(input);if(!draft)return;
 if(input.dataset.psField==='amount'&&!event?.isComposing&&input.dataset.psComposing!=='1'){
  const raw=input.value.replaceAll(',','');if(/^\d{1,13}$/.test(raw)){const end=input.selectionStart===input.value.length;input.value=prestockFormatWon(Number(raw));if(end)input.setSelectionRange(input.value.length,input.value.length);}
 }
 draft.values[input.dataset.psField]=input.value;draft.error='';
 for(const field of document.querySelectorAll('[data-ps-row="'+draft.id+'"]')){field.removeAttribute('aria-invalid');if(field!==input&&field.dataset.psField===input.dataset.psField)field.value=input.value;}
 snote136PrestockMessage('');
}
function snote136PrestockCancel(id){if(snote136PrestockJob&&snote136PrestockCurrent(snote136PrestockJob))return;snote136PrestockDrafts.delete(id);psEditingId=null;refreshPrestockDisplay();snote136PrestockMessage('입력 변경을 취소했습니다.');}
function snote136PrestockKey(event,id){
 if(event.isComposing||event.keyCode===229||event.currentTarget.dataset.psComposing==='1')return;
 if(event.key==='Enter'){event.preventDefault();event.stopPropagation();snote136PrestockInput(event.currentTarget);void snote136SavePrestock(id);}
 else if(event.key==='Escape'){event.preventDefault();event.stopPropagation();snote136PrestockCancel(id);}
}
function snote136PrestockField(row,key,label,mode){
 const draft=snote136PrestockDraft(row),values=draft?.values||snote136PrestockValues(row),readonly=row.type==='adjustment'||!snote136PrestockContext(),busy=snote136PrestockJob&&snote136PrestockCurrent(snote136PrestockJob);
 const max={date:10,model:65,plate:22,dealer:35,amount:20}[key];
 return `<input class="ps-inline-input ps-inline-${key}" data-ps-row="${esc(row.id)}" data-ps-field="${key}" aria-label="${esc(label)}" aria-describedby="ps-inline-status" type="text" ${key==='amount'?'inputmode="numeric"':key==='date'?'inputmode="numeric"':''} maxlength="${max}" autocomplete="off" spellcheck="false" value="${esc(values[key])}" ${readonly?'readonly':''} ${busy?'disabled':''} ${row.type==='adjustment'?'title="차량 상세에서 관리하는 조정 내역입니다."':''} onfocus="snote136PrestockStart(this)" oninput="snote136PrestockInput(this,event)" onkeydown="snote136PrestockKey(event,'${esc(row.id)}')" oncompositionstart="this.dataset.psComposing='1'" oncompositionend="this.dataset.psComposing='0';snote136PrestockInput(this,event)" />`;
}
function snote136PrestockMenuButton(row){return `<button type="button" class="ps-amount-trigger ps-inline-menu" data-tooltip="선재고 상환 및 취소 메뉴" aria-label="${esc(row.model||'선재고')} 상환 및 취소 메뉴" aria-haspopup="menu" aria-expanded="${psMenuId===row.id?'true':'false'}" ${snote136PrestockJob&&snote136PrestockCurrent(snote136PrestockJob)?'disabled':''} onclick="openPrestockMenu(event,'${esc(row.id)}')"><span class="ps-chevron">▾</span></button>`;}
function snote136PrestockBusy(busy){for(const field of document.querySelectorAll('#prestock-card [data-ps-row],#prestock-card .ps-inline-menu,#prestock-card .ps-entry-submit'))field.disabled=busy;}
function snote136PrestockInvalid(id,key,message){for(const field of document.querySelectorAll('[data-ps-row="'+id+'"][data-ps-field="'+key+'"]'))field.setAttribute('aria-invalid','true');snote136PrestockMessage(message,'error');[...document.querySelectorAll('[data-ps-row="'+id+'"][data-ps-field="'+key+'"]')].find(field=>field.getClientRects().length)?.focus();return null;}
function snote136PrestockPatch(draft){
 const value=draft.values,dateRaw=String(value.date||'').trim(),date=/^\d{8}$/.test(dateRaw)?dateRaw.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'):dateRaw.replaceAll('.','-'),model=String(value.model||'').trim(),plate=String(value.plate||'').trim(),dealer=String(value.dealer||'').trim(),amount=prestockParseWon(value.amount);
 if(!isValidPrestockDate(date))return snote136PrestockInvalid(draft.id,'date','올바른 날짜를 입력해 주세요. 예: 2026.11.18');
 if(!model||model.length>65)return snote136PrestockInvalid(draft.id,'model','차명 또는 내용을 1~65자로 입력해 주세요.');
 if(plate.length>22)return snote136PrestockInvalid(draft.id,'plate','차량번호는 22자 이내로 입력해 주세요.');if(dealer.length>35)return snote136PrestockInvalid(draft.id,'dealer','담당자는 35자 이내로 입력해 주세요.');
 if(!Number.isSafeInteger(amount)||amount<0)return snote136PrestockInvalid(draft.id,'amount','지급액을 원 단위 정수로 입력해 주세요. 빈 금액은 저장하지 않습니다.');
 return {date,model,plate,dealer,amount};
}
async function snote136PrestockFlush(){let timer;try{return await Promise.race([window.zc86Cloud.flush(),new Promise(resolve=>{timer=setTimeout(()=>resolve({ok:false,error:'서버 저장 결과를 아직 확인하지 못했습니다. 입력은 유지됩니다. Enter를 눌러 다시 확인해 주세요.'}),15000);})]);}finally{clearTimeout(timer);}}
function snote136SavePrestock(id){
 const context=snote136PrestockContext(),draft=snote136PrestockDrafts.get(id);if(!context||route!=='prestock'||!draft||draft.key!==context.key)return Promise.resolve(false);
 if(snote136PrestockJob&&snote136PrestockCurrent(snote136PrestockJob,false)){snote136PrestockMessage('먼저 요청한 저장 결과를 확인하고 있습니다.');return snote136PrestockJob.promise||Promise.resolve(false);}
 const patch=snote136PrestockPatch(draft);if(!patch)return Promise.resolve(false);
 const job={context,actor:currentUser,view:snote136PrestockView,draft,submitted:JSON.stringify(draft.values)};snote136PrestockJob=job;snote136PrestockBusy(true);snote136PrestockMessage('변경사항을 저장하고 있습니다…');
 job.promise=(async()=>{try{
  const preflight=await snote136PrestockFlush();if(!snote136PrestockCurrent(job))return false;if(preflight?.ok!==true||window.zc86Cloud.conflict)throw Error(preflight?.error||'서버 저장 상태를 먼저 확인해 주세요.');
  const rows=prestockStoredRows();if(!Array.isArray(rows))throw Error('선재고 원장을 다시 불러온 뒤 수정해 주세요.');
  const matches=rows.map((row,index)=>({row,index})).filter(item=>item.row?.id===id);if(matches.length!==1||matches[0].row.type==='adjustment')throw Error('변경할 내역을 다시 확인해 주세요. 조정 내역은 차량 상세에서 수정합니다.');
  const {row,index}=matches[0],baseline=JSON.stringify(row);
  if(draft.attempt){if(baseline!==draft.attempt.rowAfter)throw Error('저장 확인 중 원본 내역이 변경되었습니다. 서버 자료를 다시 불러와 주세요.');draft.baseline=baseline;draft.attempt=null;}
  if(baseline!==draft.baseline)throw Error('다른 화면에서 내역이 변경되었습니다. 입력은 유지됩니다. 원본 자료를 다시 확인해 주세요.');
  if(JSON.stringify(draft.values)!==job.submitted||snote136PrestockDrafts.get(id)!==draft)return false;
  const changed=Object.entries(patch).some(([key,value])=>value!==(key==='plate'||key==='dealer'?String(row[key]||''):row[key]));
  if(changed){const next=[...rows];next[index]={...row,...patch};if(!savePrestockRows(next,job))throw Error('변경사항을 저장하지 못했습니다. 입력은 유지됩니다.');draft.attempt={rowAfter:JSON.stringify(next[index])};
   const saved=await snote136PrestockFlush();if(!snote136PrestockCurrent(job))return false;if(saved?.ok!==true||window.zc86Cloud.conflict)throw Error(saved?.error||'서버 저장을 확인하지 못했습니다. 입력은 유지됩니다.');
   const latest=prestockStoredRows(),target=Array.isArray(latest)?latest.filter(item=>item?.id===id):[];if(target.length!==1||JSON.stringify(target[0])!==draft.attempt.rowAfter)throw Error('저장 중 내역이 변경되었습니다. 서버 자료를 다시 확인해 주세요.');
  }
  if(!snote136PrestockCurrent(job)||JSON.stringify(draft.values)!==job.submitted)return false;
  snote136PrestockDrafts.delete(id);psEditingId=null;if(snote136PrestockJob===job){snote136PrestockJob=null;snote136PrestockBusy(false);}refreshPrestockDisplay();refreshLinkedPrestockViews();snote136PrestockMessage('변경사항을 저장했습니다.','success');return true;
 }catch(error){if(snote136PrestockCurrent(job)){draft.error=error?.message||'저장하지 못했습니다. 입력은 유지됩니다.';snote136PrestockMessage(draft.error,'error');}return false;}
 finally{if(snote136PrestockJob===job){snote136PrestockJob=null;if(snote136PrestockCurrent(job))snote136PrestockBusy(false);}}
 })();return job.promise;
}

function prestockStoredRows(){
 const bridge=typeof window==='object'?window.snotePrestockLedgerBridge:null;
 if(bridge)return bridge.rows();
 if(typeof currentUser!=='undefined'&&String(currentUser?.username||'').startsWith('cld_'))return null;
 try{const rows=JSON.parse(localStorage.getItem(PRESTOCK_V148_KEY)||'null');return Array.isArray(rows)?rows:null;}catch(_){return null;}
}
function prestockLedgerReady(){
 const bridge=typeof window==='object'?window.snotePrestockLedgerBridge:null;
 return bridge?bridge.ready()===true:!(typeof currentUser!=='undefined'&&String(currentUser?.username||'').startsWith('cld_'));
}
function prestockLegacyRows(){
 // Old browser rows have no authenticated company provenance. Keep their bytes,
 // but never import them into an online company's confirmed ledger.
 if(typeof window==='object'&&window.snotePrestockLedgerBridge||typeof currentUser!=='undefined'&&String(currentUser?.username||'').startsWith('cld_'))return [];
 try{
  const parsed=JSON.parse(localStorage.getItem(PRESTOCK_STORAGE_KEY)||'[]');
  return Array.isArray(parsed)?parsed.filter(r=>r&&typeof r==='object'&&typeof r.id==='string'&&/^ps-[a-z0-9-]+$/i.test(r.id)&&/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&Number.isSafeInteger(r.amount)&&r.amount>=0).slice(0,2000):[];
 }catch(_){return []}
}
function prestockDefaults(){
 return prestockLegacyRows().map(r=>({...r,repaid:false}));
}
function prestockAllRows(){
 const parsed=prestockStoredRows();
 if(Array.isArray(parsed))return parsed.filter(r=>r&&typeof r==='object'&&typeof r.id==='string'&&/^(sample-\d+|ps-[a-z0-9-]+)$/i.test(r.id)&&isValidPrestockDate(r.date)&&Number.isSafeInteger(r.amount)&&(r.amount>=0||(r.type==='adjustment'&&r.amount<0))&&typeof r.model==='string').slice(0,2200);
 return prestockDefaults();
}
function savePrestockRows(rows,transaction=null){
 if(window.snotePrestockLedgerBridge?.canWrite?.()!==true||!Array.isArray(rows)){toast('소속 상사의 선재고 자료를 먼저 확인해 주세요.');return false;}
 if(snote136PrestockJob&&snote136PrestockCurrent(snote136PrestockJob,false)&&snote136PrestockJob!==transaction){toast('선재고 저장 결과를 확인한 뒤 다시 시도해 주세요.');return false;}
 try{localStorage.setItem(PRESTOCK_V148_KEY,JSON.stringify(rows));return true}
 catch(_){toast('저장 공간 문제로 변경사항을 저장하지 못했습니다.');return false}
}
function prestockSums(){
 const rows=prestockAllRows(),ready=prestockLedgerReady(),settingsReady=typeof window!=='object'||!window.snotePrestockSettingsBridge||Array.isArray(window.snotePrestockSettingsBridge.rows?.()),byPlate=new Map();
 let noPlateTotal=0;
 for(const r of rows){
  if(r.repaid)continue;
  const amount=Number(r.amount)||0,plate=normalizePrestockPlate(r.plate);
  if(plate)byPlate.set(plate,(byPlate.get(plate)||0)+amount);
  else noPlateTotal+=amount;
 }
 // 금액 조정 후 원 지급 내역이 상환되어도 차량별 미상환금액이 음수가 되지 않도록 한다.
 const total=noPlateTotal+[...byPlate.values()].reduce((sum,v)=>sum+Math.max(0,v),0);
 const repaid=rows.filter(r=>r.repaid).length;
 return {rows,ready,settingsReady,total:ready?total:null,repaid,balance:!ready||!settingsReady||snote203PrestockConfig().total===null?null:snote203PrestockConfig().total-total};
}

/* v1.56: 경리 선재고 원장과 차량번호 자동 매칭. 전액 상환/삭제 시 표시 금액 0. 차량 자체의 원가나 수익 데이터는 수정하지 않음. */
function normalizePrestockPlate(value){
 const s=String(value||'').normalize('NFKC').toUpperCase().replace(/[\s\-·._]/g,'');
 return s.length>=6&&/\d{4}/.test(s)&&/[가-힣]/.test(s)?s:'';
}
function prestockOutstandingIndex(){
 const amounts=new Map();
 for(const row of prestockAllRows()){
  if(row.repaid)continue;
  const plate=normalizePrestockPlate(row.plate);
  if(!plate)continue;
  const amount=Number(row.amount)||0;
  // 금액 조정은 음수도 허용한다. 원본 지급/상환 기록은 그대로 보존.
  if(!Number.isSafeInteger(amount)||(amount<0&&row.type!=='adjustment'))continue;
  amounts.set(plate,(amounts.get(plate)||0)+amount);
 }
 for(const [plate,amount] of amounts)amounts.set(plate,Math.max(0,amount));
 return amounts;
}
function prestockForCar(c,amountIndex){
 const plate=normalizePrestockPlate(c?.plate);
 return plate?(amountIndex||prestockOutstandingIndex()).get(plate)||0:0;
}
function prestockValueMarkup(c,amountIndex){
 if(!prestockLedgerReady())return '<span class="prestock-cell is-empty" title="선재고 장부 확인 필요">'+(c?.isPrestock?'선재고':'-')+'</span>';
 const outstanding=prestockForCar(c,amountIndex);
 return outstanding?`<span class="prestock-cell">${prestockFormatWon(outstanding)}원</span>`:'<span class="prestock-cell is-empty">-</span>';
}
function prestockDetailMetric(c,amountIndex){
 const v=prestockForCar(c,amountIndex);
 return `<div class="vehicle-metric linked-prestock"><label>선재고 · 미상환</label><strong class="prestock-linked-value" data-plate="${esc(c.plate||'')}">${!prestockLedgerReady()?'미확인':v?prestockFormatWon(v)+'원':'-'}</strong></div>`;
}
/* v1.62 · 경리 차량 상세 상단 선재고 인라인 편집 */
function accountantPrestockEditMetric(car){
 const v=prestockForCar(car);
 const val=v?prestockFormatWon(v):'',ready=prestockLedgerReady();
 return `<div class="vehicle-metric linked-prestock acct-prestock-inline"><label for="acct-edit-prestock">선재고 · 미상환 (원) <span class="acct-pencil" aria-hidden="true">✎</span></label><input id="acct-edit-prestock" type="text" inputmode="numeric" autocomplete="off" spellcheck="false" value="${esc(val)}" placeholder="${ready?'-':'자료 확인 필요'}" ${ready?'':'disabled'} aria-label="선재고 미상환 금액 (원), 클릭하여 수정" title="클릭하여 수정 · 저장 버튼을 눌러 반영" /><small>클릭하여 수정 · 아래 저장 버튼 적용</small></div>`;
}
function refreshLinkedPrestockViews(){
 if(!currentUser)return;
 // 사용자가 차량 상세를 편집 중이어도 입력 값을 덮어쓰지 않는다.
 const amounts=prestockOutstandingIndex();
 document.querySelectorAll('.prestock-linked-value').forEach(el=>{
  const plate=normalizePrestockPlate(el.dataset.plate||'');
  const v=plate?amounts.get(plate)||0:0;
  el.textContent=!prestockLedgerReady()?'미확인':v?prestockFormatWon(v)+'원':'-';
 });
 renderCars();
 if(isAccountant()&&route==='finance')buildAlt();
}
window.addEventListener('storage',event=>{
 if(event.key===PRESTOCK_V148_KEY||event.key===PRESTOCK_STORAGE_KEY){
  refreshLinkedPrestockViews();
  if(isFinanceManager()&&route==='prestock'){
   const context=snote136PrestockContext(),preserve=context&&context.key===snote136PrestockScope&&$('prestock-card')&&[...snote136PrestockDrafts.values()].every(draft=>draft.key===context.key);
   if(!preserve)buildPrestockManagement();else{
    refreshPrestockDisplay();const rows=prestockAllRows();
    if([...snote136PrestockDrafts.values()].some(draft=>{const row=rows.find(item=>item.id===draft.id),raw=row?JSON.stringify(row):null;return raw!==draft.baseline&&raw!==draft.attempt?.rowAfter;}))snote136PrestockMessage('다른 화면에서 내역이 변경되었습니다. 입력은 유지됩니다. 원본 자료를 다시 확인해 주세요.','error');
   }
  }
 }
});

function prestockOrderedRows(rows){
 // 원장은 그대로 두고 선택한 정렬 안에서 미상환 내역을 먼저 보여 줍니다.
 // 일부 상환 내역도 기존 원장의 repaid 상태가 완료될 때까지 미상환에 포함됩니다.
 const order=rows.map((row,index)=>({row,index})).sort((a,b)=>String(a.row.date||'').localeCompare(String(b.row.date||'')) || a.index-b.index).map(x=>x.row);
 const sorted=window.SnoteListSort?.apply(order,'prestock')||order;
 return [...sorted.filter(row=>!row.repaid),...sorted.filter(row=>row.repaid)];
}
function prestockDisplayRows(rows){
 window.SnoteListSort?.bind('prestock',()=>{psPage=1;const draft=prestockVisibleEdit()?.value;refreshPrestockDisplay({resetScroll:true});if(draft!=null)for(const id of ['ps-edit-amount','ps-edit-amount-mobile'])if($(id))$(id).value=draft;});
 const ordered=prestockOrderedRows(rows);
 psPage=Math.max(1,Math.min(psPage,Math.ceil(ordered.length/PRESTOCK_PAGE_SIZE)||1));
 return ordered.slice((psPage-1)*PRESTOCK_PAGE_SIZE,psPage*PRESTOCK_PAGE_SIZE);
}
function prestockMoreMarkup(count){
 const pages=Math.max(1,Math.ceil(count/PRESTOCK_PAGE_SIZE)),start=count?(psPage-1)*PRESTOCK_PAGE_SIZE+1:0,end=Math.min(psPage*PRESTOCK_PAGE_SIZE,count);
 const pager=pages>1?`<nav class="ps-pagination" aria-label="선재고 거래내역 페이지"><button type="button" aria-label="선재고 이전 페이지" aria-controls="ps-scroll ps-mobile-list" onclick="changePrestockPage(-1)" ${psPage===1?'disabled':''}>이전</button><span aria-live="polite">${psPage} / ${pages}</span><button type="button" aria-label="선재고 다음 페이지" aria-controls="ps-scroll ps-mobile-list" onclick="changePrestockPage(1)" ${psPage===pages?'disabled':''}>다음</button></nav>`:'';
 return `<span class="ps-list-count">총 ${count}건 · ${start}–${end}건 표시<span class="ps-priority-note">미상환 우선</span></span>${pager}`;
}
function prestockUpdateViewport(){
 const tableScroller=$('ps-scroll'),cards=$('ps-mobile-list'),table=$('ps-tbody')?.closest('table');
 if(!tableScroller||!cards||!table)return;
 const limit=PRESTOCK_PAGE_SIZE;
 const headHeight=table.tHead?.getBoundingClientRect().height||0;
 const footHeight=table.tFoot?.getBoundingClientRect().height||0;
 const tableRows=[...table.tBodies[0].rows];
 const bodyHeight=tableRows.slice(0,limit).reduce((sum,tr)=>sum+tr.getBoundingClientRect().height,0);
 tableScroller.style.maxHeight=Math.ceil(headHeight+bodyHeight+footHeight+4)+'px';
 const cardRows=[...cards.querySelectorAll('.ps-mobile-row')];
 const cardHeight=cardRows.slice(0,limit).reduce((sum,el)=>sum+el.getBoundingClientRect().height,0);
 const style=getComputedStyle(cards);
 cards.style.maxHeight=Math.ceil(cardHeight+parseFloat(style.paddingTop||0)+parseFloat(style.paddingBottom||0)+2)+'px';
}
function prestockCaptureRects(){
 const snapshot={desktop:new Map(),mobile:new Map()};
 $('ps-tbody')?.querySelectorAll('[data-prestock-row]').forEach(el=>snapshot.desktop.set(el.getAttribute('data-prestock-row'),el.getBoundingClientRect()));
 $('ps-mobile-list')?.querySelectorAll('[data-prestock-row]').forEach(el=>snapshot.mobile.set(el.getAttribute('data-prestock-row'),el.getBoundingClientRect()));
 return snapshot;
}
function animatePrestockReveal(before){
 if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const groups=[{root:$('ps-tbody'),previous:before.desktop,viewport:$('ps-scroll')},{root:$('ps-mobile-list'),previous:before.mobile,viewport:$('ps-mobile-list')}];
 for(const {root,previous,viewport} of groups){
  if(!root||!viewport||getComputedStyle(viewport).display==='none')continue;
  let order=0;
  root.querySelectorAll('[data-prestock-row]').forEach(el=>{
   const id=el.getAttribute('data-prestock-row');
   const now=el.getBoundingClientRect();
   // 화면에 나타나는 새 거래만 페이드인. 기존 거래는 이전 위치에서 아래로 이동.
   const frame=viewport.getBoundingClientRect();
   const inViewport=now.bottom>frame.top+8&&now.top<frame.bottom-8;
   if(!inViewport)return;
   const previousRect=previous.get(id);
   if(previousRect){
    const delta=previousRect.top-now.top;
    if(Math.abs(delta)>1){
     el.animate([{transform:`translateY(${delta}px)`,opacity:1},{transform:'translateY(0)',opacity:1}],{
      duration:530,easing:'cubic-bezier(.2,.72,.2,1)'
     });
    }
   }else{
    el.animate([{opacity:0,transform:'translateY(-16px)'},{opacity:1,transform:'translateY(0)'}],{
     duration:480,delay:Math.min(order++,4)*65,easing:'cubic-bezier(.2,.72,.2,1)',fill:'backwards'
    });
   }
  });
 }
}
function changePrestockPage(delta){
 if(!isFinanceManager()||!$('prestock-card'))return;
 const pages=Math.max(1,Math.ceil(prestockAllRows().length/PRESTOCK_PAGE_SIZE));
 psPage=Math.max(1,Math.min(pages,psPage+(delta>0?1:-1)));
 refreshPrestockDisplay({resetScroll:true});
}
window.addEventListener('resize',()=>{if($('prestock-card'))requestAnimationFrame(prestockUpdateViewport)});
function snote222LedgerColor(row){
 if(typeof row?.color==='string'&&row.color.trim())return row.color;
 const owner=row?.ownerId||row?.dealerId,carId=row?.carId;
 let matches=[];
 if(carId!==undefined&&carId!==null&&String(carId))matches=cars.filter(car=>String(car.id)===String(carId)&&(!owner||car.ownerId===owner));
 else{const plate=normalizePrestockPlate(row?.plate);if(!plate)return '';matches=cars.filter(car=>normalizePrestockPlate(car.plate)===plate&&(!owner||car.ownerId===owner));}
 if(!owner&&row?.dealer)matches=matches.filter(car=>dealerLabel(car)===String(row.dealer).trim());
 return matches.length===1?matches[0].color||'':'';
}
function prestockTableRow(r){
 const badge=r.repaid?'<span class="ps-repaid-tag">✓ 상환완료</span>':'',adjusted=r.type==='adjustment';
 return `<tr class="${r.type==='tax'?'ps-tax':''} ${r.sample?'ps-example':'ps-user-entry'} ${r.repaid?'ps-repaid':''}" data-prestock-row="${esc(r.id)}"><td>${snote136PrestockField(r,'date','일자','desktop')}</td><td class="ps-primary">${snote136PrestockField(r,'model','차명 / 내용','desktop')}${badge}${adjusted?'<small class="ps-inline-derived">차량 조정</small>':''}</td><td>${snote136PrestockField(r,'plate','차량번호','desktop')}</td><td>${snote136PrestockField(r,'dealer','담당자','desktop')}</td><td class="ps-money ps-money-action"><div class="ps-inline-amount">${snote136PrestockField(r,'amount','지급액 (원)','desktop')}${adjusted?'':snote136PrestockMenuButton(r)}</div></td></tr>`;
}
function prestockMobileRow(r){
 const adjusted=r.type==='adjustment';
 return `<article class="ps-mobile-row ${r.repaid?'ps-repaid':''}" data-prestock-row="${esc(r.id)}"><div class="ps-mobile-title"><div>${snote136PrestockField(r,'model','차명 / 내용','mobile')}${r.repaid?'<span class="ps-repaid-tag">✓ 상환완료</span>':''}${adjusted?'<small class="ps-inline-derived">차량 조정</small>':''}</div>${snote136PrestockField(r,'date','일자','mobile')}</div><div class="ps-mobile-meta"><label>차량번호 ${snote136PrestockField(r,'plate','차량번호','mobile')}</label><label>담당자 ${snote136PrestockField(r,'dealer','담당자','mobile')}</label></div><div class="ps-mobile-amount"><span>지급액</span><div class="ps-inline-amount">${snote136PrestockField(r,'amount','지급액 (원)','mobile')}${adjusted?'':snote136PrestockMenuButton(r)}</div></div></article>`;
}
function prestockVisibleEdit(){return [...document.querySelectorAll('[data-ps-row="'+psEditingId+'"][data-ps-field="amount"]')].find(input=>input.getClientRects().length)||null;}
function prestockSection(){
 const {rows,ready,settingsReady,total,balance,repaid}=prestockSums();
 const now=todayLocal();
 const displayRows=prestockDisplayRows(rows);
 return `<section class="ps-card" id="prestock-card">
  <div class="ps-stats" aria-label="선재고 잔액 요약">
   <div class="ps-stat"><span>선재고 통장 총액</span><strong><button type="button" id="ps-bank-account" aria-label="선재고 통장 총액 및 연결 계좌" title="통장 총액 수정 · 연결 계좌 보기" onclick="window.snoteOpenPrestockAccount?.()">${!settingsReady?'미확인':snote203PrestockConfig().total===null?'미설정':prestockFormatWon(snote203PrestockConfig().total)+'<small>원</small>'}</button></strong><p>총액을 눌러 수정 · 은행 연동 없음</p></div>
   <div class="ps-stat"><span>미상환 선재고 합계</span><strong id="ps-total">${total===null?'미확인':prestockFormatWon(total)+'<small>원</small>'}</strong><p>상환완료 금액은 합산 제외</p></div>
   <div class="ps-stat ps-balance ${balance<0?'ps-negative':''}"><span>선재고 현재 잔액</span><strong id="ps-balance">${!ready||!settingsReady?'미확인':balance===null?'미설정':prestockFormatWon(balance)+'<small>원</small>'}</strong><p>통장 총액 − 미상환 합계</p></div>
  </div>
  <div class="ps-ledger-head"><div><h4>선재고 거래 내역</h4><p>항목을 수정한 뒤 Enter를 누르면 저장됩니다.</p></div><span class="ps-row-count" id="ps-row-count">${ready?'미상환 '+rows.filter(r=>!r.repaid).length+'건':'선재고 자료 확인 필요'}</span></div>
  <div class="ps-scroll" id="ps-scroll"><table class="ps-table"><thead><tr><th>일자</th><th>차명 / 내용</th><th>차량번호</th><th>담당자</th><th class="ps-money">지급액 (원) ▾</th></tr></thead><tbody id="ps-tbody">${displayRows.map(prestockTableRow).join('')}</tbody><tfoot><tr><td colspan="4">미상환 지급 합계</td><td id="ps-table-total" class="ps-money">${total===null?'미확인':prestockFormatWon(total)}</td></tr></tfoot></table></div><div class="ps-mobile-list" id="ps-mobile-list">${displayRows.map(prestockMobileRow).join('')}</div><div class="ps-list-controls" id="ps-list-controls">${prestockMoreMarkup(rows.length)}</div><p id="ps-inline-status" class="ps-inline-status" role="status" aria-live="polite" hidden></p>
  <div id="ps-action-menu" class="ps-action-pop" role="menu" aria-label="선재고 지급액 작업"><button type="button" role="menuitem" onclick="choosePrestockAction('repay')">선재고상환</button><button type="button" role="menuitem" onclick="choosePrestockAction('edit')">금액수정</button><button type="button" class="ps-danger" role="menuitem" onclick="choosePrestockAction('delete')">취소</button></div>
  <form class="ps-entry-form" id="ps-entry-form" autocomplete="off" onsubmit="addPrestockEntry(event)"><div class="ps-form-title"><div class="ps-form-heading"><strong>선재고 내역 추가</strong><button class="ps-entry-submit" type="submit" aria-label="선재고 내역 추가" data-tooltip="선재고 내역 추가"><img src="assets/prestock-add-arrow.webp?v=2.136" alt="" width="32" height="24" /></button></div><span>입력 후 추가 버튼을 누르면 목록과 잔액에 바로 반영됩니다.</span></div><div class="ps-fields">
   <label>일자 <input id="ps-date" type="date" value="${now}" onclick="openDateInputCalendar(this)" required aria-label="선재고 일자" /></label><label>차명 / 내용 <input id="ps-model" type="text" maxlength="65" placeholder="예: 코나 / 세금 납부" required aria-label="차명 또는 내용" /></label><label>차량번호 <input id="ps-plate" type="text" maxlength="22" placeholder="선택 입력" aria-label="선재고 차량번호" /></label><label>담당자 <input id="ps-dealer" type="text" maxlength="35" placeholder="선택 입력" aria-label="선재고 담당자" /></label><label>지급액 (원) <input id="ps-amount" type="text" inputmode="numeric" placeholder="예: 15,000,000" maxlength="20" oninput="formatPrestockWon(this)" aria-label="선재고 지급액 (원)" /></label>
  </div></form>

 </section>`;
}
function isValidPrestockDate(s){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
 const d=new Date(s+'T12:00:00');return !isNaN(d.getTime())&&[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')===s;
}
function closePrestockMenu(){
 psMenuId=null;const pop=$('ps-action-menu');if(pop){pop.classList.remove('open');pop.style.display='none'}
 document.querySelectorAll('.ps-amount-trigger[aria-expanded="true"]').forEach(b=>b.setAttribute('aria-expanded','false'));
}
function openPrestockMenu(event,id){
 event.stopPropagation();if(!isFinanceManager()||snote136PrestockJob&&snote136PrestockCurrent(snote136PrestockJob,false))return;
 const pop=$('ps-action-menu');if(!pop)return;
 if(psMenuId===id){closePrestockMenu();return}
 closePrestockMenu();psMenuId=id;
 const rect=event.currentTarget.getBoundingClientRect(),w=152,h=126;
 const top=(rect.bottom+h+9>window.innerHeight&&rect.top>=h+9)?rect.top-h-5:rect.bottom+5;
 const left=Math.max(6,Math.min(window.innerWidth-w-6,rect.right-w));
 pop.style.top=Math.max(6,top)+'px';pop.style.left=left+'px';pop.style.display='block';pop.classList.add('open');
 event.currentTarget.setAttribute('aria-expanded','true');
}
function choosePrestockAction(type){
 const id=psMenuId;closePrestockMenu();if(!id||!isFinanceManager())return;
 const row=prestockAllRows().find(r=>r.id===id);if(!row)return;
 if(row.type==='adjustment'){toast('금액 조정 내역은 차량 상세에서 변경해주세요.');return;}
 if(type==='edit'){psEditingId=id;prestockVisibleEdit()?.focus();prestockVisibleEdit()?.select();return}
 if(type==='repay'&&row.repaid){toast('이미 상환 완료된 내역입니다.');return}
 if(type==='repay'&&!(row.amount>0)){toast('상환하려면 지급액이 먼저 등록되어 있어야 합니다.');return}
 if(type==='repay'||type==='delete')openPrestockConfirmation(type,id);
}
function cancelPrestockEdit(){if(psEditingId)snote136PrestockCancel(psEditingId);}
function prestockEditKey(event,id){snote136PrestockKey(event,id);}
function confirmPrestockEdit(id){return snote136SavePrestock(id);}
function openPrestockConfirmation(type,id,amount){
 if(!isFinanceManager())return;
 const row=prestockAllRows().find(r=>r.id===id);if(!row)return;
 const context=snote136PrestockContext();if(!context)return;
 psPendingAction={type,id,amount,context,actor:currentUser,view:snote136PrestockView,baseline:JSON.stringify(row)};
 const titles={repay:'선재고 상환 하시겠습니까?',edit:'수정 하시겠습니까?',delete:'삭제 하시겠습니까?'};
 $('ps-confirm-title').textContent=titles[type];
 const content=`${row.model||'-'} · ${row.plate||'차량번호 없음'} · ${prestockFormatWon(row.amount)}원`;
 $('ps-confirm-details').textContent=type==='repay'?`${content} — 상환 완료 시 내역이 연하게 표시되고 미상환 합계에서 제외됩니다.`:type==='edit'?`${content} → ${prestockFormatWon(amount)}원으로 수정하며, 잔액이 즉시 재계산됩니다.`:`${content} — 삭제한 내역은 복구할 수 없으며 잔액이 즉시 재계산됩니다.`;
 $('ps-confirm-overlay').querySelector('.ps-confirm-card').classList.toggle('ps-delete',type==='delete');
 $('ps-confirm-overlay').classList.add('open');$('ps-confirm-overlay').setAttribute('aria-hidden','false');
 $('ps-confirm-yes').focus();
}
function closePrestockConfirmation(){psPendingAction=null;$('ps-confirm-overlay')?.classList.remove('open');$('ps-confirm-overlay')?.setAttribute('aria-hidden','true')}
function applyPrestockAction(){
 if(!psPendingAction||!isFinanceManager())return;
 if(!snote136PrestockCurrent(psPendingAction)){closePrestockConfirmation();return;}
 const {type,id,amount,baseline}=psPendingAction;
 const rows=prestockStoredRows();if(!Array.isArray(rows)){closePrestockConfirmation();return;}
 const index=rows.findIndex(r=>r?.id===id);
 if(index>=0&&JSON.stringify(rows[index])!==baseline){closePrestockConfirmation();toast('원본 내역이 변경되었습니다. 다시 확인해 주세요.');return;}if(index<0){closePrestockConfirmation();toast('내역을 찾지 못했습니다.');return}
 if(type==='repay'){if(rows[index].repaid){closePrestockConfirmation();return}rows[index]={...rows[index],repaid:true,repaidAt:todayLocal()}}
 else if(type==='edit'){if(!Number.isSafeInteger(amount)||amount<0){toast('수정 금액이 올바르지 않습니다.');return}rows[index]={...rows[index],amount};}
 else if(type==='delete'){rows.splice(index,1)}else return;
 if(!savePrestockRows(rows))return;
 closePrestockConfirmation();psEditingId=null;refreshPrestockDisplay();refreshLinkedPrestockViews();
 toast(type==='repay'?'선재고 상환 완료 처리했습니다.':type==='edit'?'금액을 수정했습니다.':'내역을 삭제했습니다.');
}
function refreshPrestockDisplay(options={}){
 closePrestockMenu();const {rows,ready,settingsReady,total,balance,repaid}=prestockSums();
 const body=$('ps-tbody');if(!body)return;
 const scroll=$('ps-scroll'),mobile=$('ps-mobile-list');
 const tableTop=options.resetScroll?0:scroll?.scrollTop||0;
 const mobileTop=options.resetScroll?0:mobile?.scrollTop||0;
 const displayRows=prestockDisplayRows(rows);
 body.innerHTML=displayRows.map(prestockTableRow).join('');
 if(mobile)mobile.innerHTML=displayRows.map(prestockMobileRow).join('');
 const configuredTotal=snote203PrestockConfig().total;if($('ps-bank-account'))$('ps-bank-account').innerHTML=!settingsReady?'미확인':configuredTotal===null?'미설정':prestockFormatWon(configuredTotal)+'<small>원</small>';
 $('ps-total').innerHTML=total===null?'미확인':prestockFormatWon(total)+'<small>원</small>';
 $('ps-balance').innerHTML=!ready||!settingsReady?'미확인':balance===null?'미설정':prestockFormatWon(balance)+'<small>원</small>';
 $('ps-balance').closest('.ps-stat').classList.toggle('ps-negative',balance<0);
 $('ps-table-total').textContent=total===null?'미확인':prestockFormatWon(total);
 $('ps-row-count').textContent=ready?'미상환 '+rows.filter(r=>!r.repaid).length+'건':'선재고 자료 확인 필요';
 if($('ps-list-controls'))$('ps-list-controls').innerHTML=prestockMoreMarkup(rows.length);
 prestockUpdateViewport();
 if(scroll)scroll.scrollTop=tableTop;
 if(mobile)mobile.scrollTop=mobileTop;
}
function addPrestockEntry(event){
 event.preventDefault();if(!isFinanceManager()){toast('선재고 등록 권한이 없습니다.');return;}
 const date=$('ps-date')?.value||'',model=$('ps-model')?.value.trim()||'',plate=$('ps-plate')?.value.trim()||'',dealer=$('ps-dealer')?.value.trim()||'',raw=$('ps-amount')?.value.replaceAll(',','').trim()||'';
 if(!isValidPrestockDate(date)){toast('올바른 일자를 입력해주세요.');$('ps-date')?.focus();return}
 if(!model){toast('차명 또는 내용을 입력해주세요.');$('ps-model')?.focus();return}
 const amount=raw?prestockParseWon(raw):0;if(!Number.isFinite(amount)){toast('원 단위 정수로 금액을 입력해주세요.');$('ps-amount')?.focus();return}
 if(!Number.isSafeInteger(amount)||amount<0){toast('지급액을 확인해주세요.');return}
 const current=prestockStoredRows();if(!Array.isArray(current)){toast('소속 상사의 선재고 자료를 먼저 확인해 주세요.');return;}if(current.length>=2200){toast('저장 한도에 도달했습니다.');return}
 const entry={id:'ps-'+Date.now()+'-'+Math.random().toString(36).slice(2,10),date,model,plate,dealer,amount,repaid:false};
 if(!savePrestockRows([...current,entry]))return;
 refreshPrestockDisplay();
 // 과거 날짜의 내역도 입력 직후 해당 페이지에서 확인할 수 있도록 합니다.
 if(!$('ps-tbody')?.querySelector('[data-prestock-row="'+entry.id+'"]')){psPage=Math.floor(prestockOrderedRows(prestockAllRows()).findIndex(row=>row.id===entry.id)/PRESTOCK_PAGE_SIZE)+1;refreshPrestockDisplay({resetScroll:true});}
 refreshLinkedPrestockViews();$('ps-model').value='';$('ps-plate').value='';$('ps-dealer').value='';$('ps-amount').value='';$('ps-date').value=todayLocal();
 const inserted=window.matchMedia('(max-width:760px)').matches?$('ps-mobile-list')?.querySelector('[data-prestock-row="'+entry.id+'"]'):$('ps-tbody')?.querySelector('[data-prestock-row="'+entry.id+'"]');
 if(inserted){inserted.classList.add('snote197-added-row');inserted.scrollIntoView({behavior:'smooth',block:'nearest'});}
 toast('선재고 내역을 추가했습니다.');$('ps-model').focus();
}
// 외부 클릭 / 스크롤 시 열린 지급액 메뉴만 닫기
window.addEventListener('pointerdown',e=>{if(psMenuId&&!e.target.closest('#ps-action-menu')&&!e.target.closest('.ps-amount-trigger'))closePrestockMenu()},{capture:true});
window.addEventListener('keydown',e=>{if(window.SnoteMessages?.active())return;if(e.key==='Escape'&&$('ps-confirm-overlay')?.classList.contains('open')){e.stopImmediatePropagation();closePrestockConfirmation()}else if(e.key==='Escape'&&psMenuId){e.stopImmediatePropagation();closePrestockMenu()}},{capture:true});

function buildPrestockManagement(){
 snote136PrestockView++;snote136PrestockScope=snote136PrestockContext()?.key||'';snote136PrestockDrafts.clear();psEditingId=null;psPage=1;
 $('alt-title').style.display='none';$('alt-copy').style.display='none';
 $('alt-title').textContent='';$('alt-copy').textContent='';
 $('alt-content').innerHTML=prestockSection();
 const card=$('prestock-card'),form=$('ps-entry-form'),head=card?.querySelector('.ps-ledger-head');
 if(card&&form&&head){
  const layout=document.createElement('div');layout.className='snote-prestock-workspace';
  const entry=document.createElement('section');entry.className='snote-prestock-entry';entry.setAttribute('aria-label','선재고 거래 입력');
  const ledger=document.createElement('section');ledger.className='snote-prestock-ledger';ledger.setAttribute('aria-label','선재고 거래 목록');head.before(layout);entry.append(form);
  for(const element of[head,$('ps-scroll'),$('ps-mobile-list'),$('ps-list-controls'),$('ps-inline-status')])if(element)ledger.append(element);layout.append(entry,ledger);
 }
 prestockUpdateViewport();
}

/* v1.82 — 독립 재고금융 원장. 선재고(PRESTOCK_V148_KEY)와 저장소 분리 */
const ZC182_FINANCE_KEY='s-note-office-v182-inventory-finance-ledger';
function zc182Plate(value){return String(value||'').normalize('NFKC').replace(/[\s\-·._]/g,'').trim();}
function zc182FinEntries(){
 try{const a=window.snoteInventoryFinanceLedgerBridge?.rows?.();return Array.isArray(a)?a.filter(r=>r&&typeof r==='object'&&typeof r.plate==='string'&&typeof r.dealerId==='string'&&Number.isFinite(r.loan)&&r.loan>=0).slice(0,5000).map(SnoteMoney.finance):[]}
 catch(_){return []}
}
function zc182WriteFinance(a){
 if(window.snoteInventoryFinanceLedgerBridge?.canWrite?.()!==true){toast('소속 상사의 재고금융 자료를 먼저 확인해 주세요.');return false;}
 try{localStorage.setItem(ZC182_FINANCE_KEY,JSON.stringify(a.map(SnoteMoney.storeFinance)));return true}catch(_){toast('재고금융 장부 저장에 실패했습니다. 저장 공간을 확인하세요.');return false}
}
function snote184FinanceEntryAllowed(entry,context=snotePurchaseContext()){
 if(!context||!entry||entry.companyId&&entry.companyId!==context.companyId)return false;
 // Legacy rows inherit their verified company owner, never an arbitrary cached alias.
 return entry.companyId===context.companyId||window.snoteCompanyPurchaseBridge?.financeLedgerCompany?.()===context.companyId||entry.dealerId===context.ownerAlias||window.snoteCompanyPurchaseBridge?.ownerAllowed?.(entry.dealerId)===true;
}
function snote184FinanceMatch(entry,rows){
 const owned=rows.filter(car=>car.ownerId===entry.dealerId);
 if(entry.carId)return owned.find(car=>String(car.id)===String(entry.carId))||null;
 const samePlate=owned.filter(car=>zc182Plate(car.plate)===zc182Plate(entry.plate));
 return samePlate.length===1?samePlate[0]:null;
}
function zc182MatchVehicle(plate,dealerId){return cars.filter(c=>window.snoteCompanyPurchaseBridge?.carAllowed?.(c)===true&&zc182Plate(c.plate)===zc182Plate(plate)&&(!dealerId||c.ownerId===dealerId));}
function zc182ActiveStandalone({allDealers=false}={}){
 const context=snote135FinanceContext();if(!context?.ready||!snote135FinanceCompanyReady())return [];
 const scoped=cars.filter(car=>window.snoteCompanyPurchaseBridge?.carAllowed?.(car)===true);
 return zc182FinEntries().filter(r=>snote184FinanceEntryAllowed(r,context)&&!snote184FinanceMatch(r,scoped)&&(allDealers||accountantFilter()==='all'||r.dealerId===accountantFilter()));
}
function zc182Usage(options={}){
 const rows=financeCarRows(options).filter(c=>inventoryLoanOf(c)>0);
 const unmatched=zc182ActiveStandalone(options).filter(r=>r.loan>0);
 return {rows,unmatched,used:(name)=>rows.filter(c=>c.inventoryLender===name).reduce((a,c)=>a+inventoryLoanOf(c),0)+unmatched.filter(r=>r.lender===name).reduce((a,r)=>a+r.loan,0),count:(name)=>rows.filter(c=>c.inventoryLender===name).length+unmatched.filter(r=>r.lender===name).length};
}
/* 원 단위 입력·계산·표시. 구버전 장부와의 변환은 SnoteMoney 저장 경계에서만 수행합니다. */
function snote202Won(value){const n=Number(value);return Number.isFinite(n)?Math.round(n).toLocaleString('ko-KR'):'-'}
function zc182FormatLoan(el){
 const digits=String(el.value||'').replace(/[^0-9]/g,'').slice(0,13);
 el.value=digits?Number(digits).toLocaleString('ko-KR'):'';
 zc182CheckMatch();
}
function zc182OpenFinance(){
 if(!isFinanceManager()){toast('재고금융 접근 권한이 없습니다.');return}
 const overlay=$('zc182-finance-overlay');$('zc182-finance-form').reset();$('zc182-plate').oninput=zc182CheckMatch;$('zc182-dealer').onchange=zc182CheckMatch;
 $('zc182-lender').innerHTML='<option value="">금융사 선택</option>'+INVENTORY_LENDERS.map(l=>`<option value="${esc(l)}">${esc(l)}</option>`).join('');
 const aliases=window.zc86Cloud?.membersAliases?.()||null;
 const dealers=dealerAccounts.filter(a=>a.role!=='accountant'&&(!aliases||aliases.includes(a.username)));
 $('zc182-dealer').innerHTML='<option value="">담당 딜러 선택</option>'+dealers.map(a=>`<option value="${esc(a.username)}">${esc(a.name||'직원')}</option>`).join('');
 window.snoteDrawerMotion?.cancel(overlay);overlay.dataset.financeView=String(Number(overlay.dataset.financeView||0)+1);overlay.hidden=false;document.body.classList.add('zc182-finance-open');zc182CheckMatch();$('zc182-model').focus();
}
document.addEventListener('keydown',function(event){if(window.SnoteMessages?.active())return;if(event.key==='Escape'&&!$('zc182-finance-overlay')?.hidden){event.preventDefault();event.stopImmediatePropagation();zc182CloseFinance()}} ,true);
function zc182CloseFinance(){const el=$('zc182-finance-overlay');if(!el||el.hidden)return;const view=el.dataset.financeView;const finish=()=>{el.hidden=true;document.body.classList.remove('zc182-finance-open');snote2320RefreshFinanceView(window.snoteInventoryFinanceAggregate?.());};return window.snoteDrawerMotion?.close(el,finish,()=>!el.hidden&&el.dataset.financeView===view)||finish();}
function zc182CheckMatch(){
 const message=$('zc182-match');if(!message||$('zc182-finance-overlay')?.hidden)return;
 const plate=zc182Plate($('zc182-plate')?.value),dealerId=$('zc182-dealer')?.value;
 message.className='zc182-match';
 if(!plate||!dealerId){message.textContent='차량번호와 담당딜러를 입력하면 기존 매입 차량과 대조합니다.';return}
 const found=zc182MatchVehicle(plate,dealerId);
 if(found.length>1){message.textContent='같은 담당딜러의 차량번호가 중복되어 등록할 수 없습니다. 차량 원장을 먼저 확인하세요.';message.classList.add('error')}
 else if(found.length){message.classList.add('found');message.textContent=`기존 매입차량 발견: ${found[0].model} · ${found[0].plate} / 이 차량의 대출금과 금융사를 갱신합니다.`;if(!$('zc182-model').value.trim())$('zc182-model').value=found[0].model;}
 else message.textContent='일치하는 매입차량이 없습니다. 신규 차량을 생성하지 않고 독립 재고금융 장부에만 등록합니다.';
}
async function zc182SubmitFinance(e){
 e.preventDefault();if(!isFinanceManager())return;
 const context=snote135FinanceContext();if(!context?.ready||!snote135FinanceCompanyReady()){toast('소속 상사의 재고금융 자료를 먼저 확인해 주세요.');return;}
 const financeCurrent=()=>{const now=snote135FinanceContext();return !!now?.ready&&now.key===context.key&&now.authority.client===context.authority.client&&snote135FinanceCompanyReady()&&window.snoteInventoryFinanceLedgerBridge?.canWrite?.()===true;};
 const model=$('zc182-model').value.trim(),plate=$('zc182-plate').value.trim(),norm=zc182Plate(plate),lender=$('zc182-lender').value,dealerId=$('zc182-dealer').value;
 const raw=$('zc182-loan').value.replace(/,/g,'').trim(),won=Number(raw),loan=won;
 if(!model||model.length>100||!norm||norm.length<6||norm.length>22||!dealerId||!INVENTORY_LENDERS.includes(lender)||!/^(?:\d{1,13})$/.test(raw)||!Number.isSafeInteger(won)||won<0||loan>1000000000000){toast('차명, 차량번호, 대출금액(원), 금융사, 담당딜러를 확인하세요.');return}
 const matches=zc182MatchVehicle(norm,dealerId);
 if(matches.length>1){toast('동일 딜러의 차량번호가 중복됩니다. 매입원장을 확인해 주세요.');return}
 if(matches.length===0&&cars.some(c=>zc182Plate(c.plate)===norm&&c.ownerId!==dealerId)){
  const current=snote253MessageCurrent(()=>financeCurrent()&&isFinanceManager()&&!$('zc182-finance-overlay').hidden&&$('zc182-plate').value.trim()===plate&&$('zc182-model').value.trim()===model&&$('zc182-lender').value===lender&&$('zc182-dealer').value===dealerId&&$('zc182-loan').value.replace(/,/g,'').trim()===raw&&zc182MatchVehicle(norm,dealerId).length===0);
  if(!await window.snoteConfirm('다른 딜러의 매입 차량에 같은 차량번호가 있습니다. 현재 선택한 딜러의 독립 금융 내역으로만 저장할까요?',{isCurrent:current})||!current())return;
 }
 const c=matches[0]||null;
 const all=zc182FinEntries();const old=all.find(r=>snote184FinanceEntryAllowed(r,context)&&zc182Plate(r.plate)===norm&&r.dealerId===dealerId);
 const entry={moneyUnit:'KRW',companyId:context.companyId,id:old?.id||'fin-'+Date.now()+'-'+Math.random().toString(36).slice(2,8),plate,model: c?.model||model,loan,lender,dealerId,carId:c?.id||'',updatedAt:Date.now()};
 const next=all.filter(r=>!(snote184FinanceEntryAllowed(r,context)&&zc182Plate(r.plate)===norm&&r.dealerId===dealerId));next.push(entry);
 if(next.length>5000){toast('재고금융 장부가 가득 찼습니다.');return}
 const previousRows=window.snoteInventoryFinanceLedgerBridge?.rows?.();if(!financeCurrent()||!Array.isArray(previousRows))return;
 // Preserve the verified original wire payload; a shared raw key may now belong to another tab.
 const oldLedger=JSON.stringify(previousRows),oldCarData=c?localStorage.getItem(carsStoreKey(c.ownerId)):null;
 if(!zc182WriteFinance(next))return;
 try{
  if(c){if(!persistAccountantFinancing(c,loan,lender))throw Error('매입 차량 원장 수정에 실패했습니다.');c.inventoryLoan=loan;c.inventoryLender=lender;}
 }catch(err){
  if(financeCurrent()){
   try{localStorage.setItem(ZC182_FINANCE_KEY,oldLedger)}catch(_){}
   if(c)try{oldCarData===null?localStorage.removeItem(carsStoreKey(c.ownerId)):localStorage.setItem(carsStoreKey(c.ownerId),oldCarData)}catch(_){}
   toast(err.message||'저장 실패');
  }
  return;
 }
 zc182CloseFinance();buildStats();renderCars();buildAlt();toast(c?'기존 차량의 금융정보를 수정하고 독립 장부에도 저장했습니다.':'일치하는 매입차량이 없어 재고금융 전용 장부에만 저장했습니다.');
}
function zc182SyncFinanceFromCar(c){
 if(!c||!c.ownerId||!zc182Plate(c.plate))return;
 const context=snotePurchaseContext(),all=zc182FinEntries();const idx=all.findIndex(r=>snote184FinanceEntryAllowed(r,context)&&snote184FinanceMatch(r,cars)===c);
 if(idx<0)return;all[idx]={...all[idx],companyId:context.companyId,model:c.model,plate:c.plate,loan:inventoryLoanOf(c),lender:c.inventoryLender||'',carId:c.id,updatedAt:Date.now()};zc182WriteFinance(all);
}
function zc182OverlayFinance(){
 // A linked vehicle snapshot is authoritative, including an explicit zero after repayment.
 // Only a legacy/newly connected vehicle with no principal field may inherit its own ledger.
 const context=snotePurchaseContext();if(!context)return;
 const scoped=cars.filter(car=>(!car.companyId||car.companyId===context.companyId)&&(car.ownerId===context.ownerAlias||window.snoteCompanyPurchaseBridge?.ownerAllowed?.(car.ownerId)===true));
 const ledger=zc182FinEntries().filter(entry=>snote184FinanceEntryAllowed(entry,context));
 for(const c of scoped){if(Object.hasOwn(c,'inventoryLoan'))continue;
  const entry=ledger.find(row=>snote184FinanceMatch(row,scoped)===c);
  if(entry){c.inventoryLoan=entry.loan;c.inventoryLender=entry.lender||'';}
 }
}
function buildInventoryFinance({preserveControls=false}={}){
 if(!snote135EnsureFinanceCompany()||!snote135FinanceCompanyReady()){
  $('alt-title').style.display='none';$('alt-copy').style.display='none';$('alt-content').replaceChildren();const box=document.createElement('div');box.className='empty';
  const message=document.createElement('p');message.textContent=!snote135FinanceContext()?'소속 상사의 재고금융 조회 권한을 확인해 주세요.':snote135FinanceCompanyState?.error?'재고금융 자료를 불러오지 못했습니다. 다시 확인해 주세요.':window.snoteCompanyPurchaseMessage?.()||'상사 차량을 불러오는 중…';
  const retry=document.createElement('button');retry.type='button';retry.className='snote-list-action';retry.textContent='다시 불러오기';retry.onclick=snote135RetryFinance;box.append(message,retry);$('alt-content').append(box);return;
 }
 const stat=zc182Usage({allDealers:true}),aggregate=window.snoteInventoryFinanceAggregate();if(!aggregate.ready)return;
 const limits=ACC44_LENDER_LIMITS,limitTotal=aggregate.limit,loanTotal=aggregate.used,remainTotal=aggregate.remaining;
 const lenderFilter=$('inventory-lender-filter')?.value||'all',keyword=$('inventory-finance-search')?.value||'';
 const companyCards=limits.map(([l,max])=>{
  const used=stat.used(l),remain=max-used,percent=max>0?used/max*100:used>0?100:0,reserveRatio=max>0?remain/max:0,reserveTone=(max>0&&reserveRatio<=.15)?'snote203-reserve-critical':(max>0&&reserveRatio<=.40)?'snote203-reserve-warning':'snote203-reserve-normal';
  return `<article class="zc182-lender ${remain<0?'over':''}" data-lender="${esc(l)}"><div class="zc182-lender-h"><strong>${esc(l)}</strong><small>${stat.count(l)}대 · ${max>0?percent.toFixed(1)+'%':used>0?'한도 미설정':'0.0%'}</small></div>
  <div class="zc182-lender-numbers"><div><span>총한도</span><b>${snote202Won(max)}<small>원</small></b></div><div class="used"><span>사용금액</span><b>${snote202Won(used)}<small>원</small></b></div><div class="remain ${reserveTone}"><span>잔여한도</span><b>${snote202Won(remain)}<small>원</small></b></div></div>
  <div class="zc182-meter" role="img" aria-label="${esc(l)} 한도 중 사용 ${percent.toFixed(1)}%"><span style="width:${Math.max(0,Math.min(100,percent))}%"></span></div>
  <div class="zc182-lender-foot"><span>사용률 <strong>${max>0?percent.toFixed(1):used>0?'한도 미설정':'0.0'}${max>0||used===0?'%':''}</strong></span></div></article>`;
 }).join('');
 const view=`<div class="fin-top"><div class="zc182-fin-head"><h3>재고금융 관리</h3>
 <div class="fin-total"><div class="fin-kpi"><span class="label">전체 한도</span><strong>${snote202Won(limitTotal)}<small>원</small></strong></div><div class="fin-kpi"><span class="label">현재 사용</span><strong>${snote202Won(loanTotal)}<small>원</small></strong></div><div class="fin-kpi"><span class="label">잔여한도</span><strong class="snote203-total-reserve" style="color:${limitTotal>0&&remainTotal/limitTotal<=.15?'#cf334c':limitTotal>0&&remainTotal/limitTotal<=.4?'#db7a21':'#171717'}">${snote202Won(remainTotal)}<small>원</small></strong></div></div><button type="button" class="snote-finance-add" onclick="zc182OpenFinance()" aria-label="신규 재고 등록" data-tooltip="신규 재고 등록"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M12 5v14M5 12h14"/></svg></button></div></div>
 <div class="fin-lender-grid">${companyCards}</div>
 <div class="fin-filters"><label class="search snote-finance-search"><span class="search-icon">${ico('search')}</span><input id="inventory-finance-search" aria-label="재고금융 차량 검색" type="search" placeholder="차량명 또는 차량번호 검색" value="${esc(keyword)}" oninput="renderInventoryFinanceRows()"/></label><select class="filter" id="inventory-lender-filter" aria-label="재고금융사 필터" onchange="renderInventoryFinanceRows()"><option value="all">전체 금융사</option>${'<option value="none"'+(lenderFilter==='none'?' selected':'')+'>미지정·기타 금융사</option>'}${INVENTORY_LENDERS.map(l=>`<option value="${esc(l)}" ${lenderFilter===l?'selected':''}>${esc(l)}</option>`).join('')}</select></div>
 <div class="tablewrap fin-table"><table><thead><tr><th>매입일자</th><th>차명</th><th class="snote222-color-column">색상</th><th>차량번호</th><th>차량연식</th><th>주행거리</th><th class="snote-money-column">매입가격</th><th class="snote-money-column">재고대출금액</th><th class="snote-finance-column">재고금융사</th><th>담당 딜러</th><th>관리</th></tr></thead><tbody id="inventory-finance-tbody"></tbody></table></div><div id="inventory-finance-mobile" class="fin-mobile-list"></div><nav id="finance-pagination" class="snote-pagination" aria-label="재고금융 차량 목록 페이지"></nav>
 `;
 $('alt-title').style.display='none';$('alt-copy').style.display='none';
 const host=$('alt-content');
 if(preserveControls&&host.querySelector('#inventory-finance-tbody')){
  const template=document.createElement('template');template.innerHTML=view;
  for(const selector of ['.fin-top .fin-total','.fin-lender-grid']){const previous=host.querySelector(selector),next=template.content.querySelector(selector);if(previous&&next)previous.replaceWith(next);}
  const filter=$('inventory-lender-filter'),nextFilter=template.content.querySelector('#inventory-lender-filter');
  if(filter&&nextFilter&&([...filter.options].length!==nextFilter.options.length||[...filter.options].some((option,index)=>option.value!==nextFilter.options[index]?.value||option.textContent!==nextFilter.options[index]?.textContent))){filter.replaceChildren(...nextFilter.options);filter.value=[...filter.options].some(option=>option.value===lenderFilter)?lenderFilter:'all';}
 }else host.innerHTML=view;
 renderInventoryFinanceRows();
 const context=snote135FinanceContext();snote2320FinanceView={key:context.key,client:context.authority.client,signature:snote2320FinanceSignature(aggregate)};
}
function snote135FinanceDate(value){const date=String(value||'').trim();return isValidPrestockDate(date)?date:'';}
function snote135FinanceSortValue(row,label){
 const car=row.car,entry=row.entry,item=car||entry||{},number=value=>Number(String(value??'').replace(/[^\d.-]/g,''))||0;
 if(/매입일자/.test(label))return snote135FinanceDate(car?.purchaseAt||entry?.purchaseAt)||null;
 if(/차명/.test(label))return item.model||'';if(/색상/.test(label))return car?.color||snote222LedgerColor(entry)||'';if(/차량번호/.test(label))return item.plate||'';
 if(/연식/.test(label))return car?number(car.year):null;if(/주행거리/.test(label))return car?number(car.km):null;if(/매입가격/.test(label))return car?number(car.buy):null;
 if(/재고대출금/.test(label))return car?inventoryLoanOf(car):entry?.loan||0;if(/재고금융/.test(label))return car?.inventoryLender||entry?.lender||'미지정';if(/담당|딜러/.test(label))return dealerLabel(car||{ownerId:entry?.dealerId});return item.model||'';
}
function renderInventoryFinanceRows(){
 const body=$('inventory-finance-tbody'),mobile=$('inventory-finance-mobile');if(!body||!mobile)return;
 if(!snote135EnsureFinanceCompany()||!snote135FinanceCompanyReady()){buildInventoryFinance();return;}
 const context=snote135FinanceContext(),lender=$('inventory-lender-filter')?.value||'all',keyword=($('inventory-finance-search')?.value||'').trim().toLowerCase();
 const matchesLender=name=>lender==='all'||(lender==='none'?!INVENTORY_LENDERS.includes(name):name===lender);
 let filtered=financeCarRows().filter(c=>inventoryLoanOf(c)>0&&matchesLender(c.inventoryLender)&&(!keyword||[c.model,c.plate,dealerLabel(c)].join(' ').toLowerCase().includes(keyword)));
 let ledger=zc182ActiveStandalone().filter(r=>r.loan>0&&matchesLender(r.lender)&&(!keyword||[r.model,r.plate,dealerLabel({ownerId:r.dealerId})].join(' ').toLowerCase().includes(keyword)));
 const combined=[...filtered.map(car=>({car})),...ledger.map(entry=>({entry}))].map((row,index)=>({...row,index,date:snote135FinanceDate(row.car?.purchaseAt||row.entry?.purchaseAt)}));
 combined.sort((a,b)=>a.date&&b.date?b.date.localeCompare(a.date)||a.index-b.index:a.date?-1:b.date?1:a.index-b.index);
 window.SnoteListSort?.values('finance',snote135FinanceSortValue);
 const page=snote236Paginate(combined,'finance',JSON.stringify([context.key,lender,keyword,accountantFilter()]),'finance-pagination',()=>renderInventoryFinanceRows(),30);
 filtered=page.filter(row=>row.car).map(row=>row.car);ledger=page.filter(row=>row.entry).map(row=>row.entry);
 if(!filtered.length&&!ledger.length){body.innerHTML='<tr><td colspan="11" class="fin-empty">조건에 맞는 재고금융 차량이 없습니다.</td></tr>';mobile.innerHTML='<div class="fin-empty">조건에 맞는 재고금융 차량이 없습니다.</div>';return}
 body.innerHTML=filtered.map(c=>`<tr><td>${esc(c.purchaseAt||'-')}</td><td class="fin-model">${(globalThis.SnoteVehicleListName?.html(c)??esc(c.model))}</td><td class="snote222-color-column">${snote222VehicleColor(c)}</td><td>${esc(c.plate)}</td><td>${esc(vehicleYearLabel(c))}</td><td>${esc(c.km?formatKm(c.km)+' km':'-')}</td><td class="fin-buy snote-money-column">${snote202Won(c.buy)}원</td><td class="fin-loan snote-money-column">${snote202Won(inventoryLoanOf(c))}원</td><td class="snote-finance-column">${lenderBadge(c)}</td><td class="fin-owner">${esc(dealerLabel(c))}</td><td><button type="button" class="btn-ghost fin-open" data-registration-car-id="${esc(c.id)}" onclick="openVehicle(this.dataset.registrationCarId)">상세</button></td></tr>`).join('')+
 ledger.map(r=>`<tr><td>-</td><td class="fin-model">${(globalThis.SnoteVehicleListName?.html(r)??esc(r.model))} <span class="zc182-standalone">별도등록</span></td><td class="snote222-color-column">${snote222VehicleColor(snote222LedgerColor(r))}</td><td>${esc(r.plate)}</td><td>-</td><td>-</td><td class="snote-money-column">-</td><td class="fin-loan snote-money-column">${snote202Won(r.loan)}원</td><td class="snote-finance-column"><span class="zc-finance-label" data-lender="${esc(r.lender||'')}">${esc(r.lender||'미지정')}</span></td><td>${esc(dealerLabel({ownerId:r.dealerId}))}</td><td><span class="zc182-standalone">매입 미매칭</span></td></tr>`).join('');
 mobile.innerHTML=filtered.map(c=>`<article class="fin-mobile-card"><div class="fin-mobile-head"><div class="snote222-model-line"><strong>${(globalThis.SnoteVehicleListName?.html(c)??esc(c.model))}</strong>${snote222VehicleColor(c)}</div><span>${snote202Won(inventoryLoanOf(c))}원</span></div><p>${esc(c.plate)} · ${esc(detailYearLabel(c))} · ${esc(c.km?formatKm(c.km)+' km':'주행거리 미입력')}</p><p>매입일자 ${esc(c.purchaseAt||'-')} · 담당 ${esc(dealerLabel(c))}</p><p>매입가격 <strong class="fin-buy-text">${snote202Won(c.buy)}원</strong> · 재고대출금 <strong class="fin-loan-text">${snote202Won(inventoryLoanOf(c))}원</strong></p><div class="fin-mobile-actions">${lenderBadge(c)}<button class="btn-ghost" type="button" data-registration-car-id="${esc(c.id)}" onclick="openVehicle(this.dataset.registrationCarId)">차량 상세</button></div></article>`).join('')+
 ledger.map(r=>`<article class="fin-mobile-card"><div class="fin-mobile-head"><div class="snote222-model-line"><strong>${(globalThis.SnoteVehicleListName?.html(r)??esc(r.model))}</strong>${snote222VehicleColor(snote222LedgerColor(r))}</div><span>${snote202Won(r.loan)}원</span></div><p>${esc(r.plate)} · 담당 ${esc(dealerLabel({ownerId:r.dealerId}))}</p><div class="fin-mobile-actions"><span class="zc182-standalone">매입 미매칭 · 별도 장부</span><span class="zc-finance-label" data-lender="${esc(r.lender||'')}">${esc(r.lender)}</span></div></article>`).join('');
 if(page.length){const indices=new Map([...filtered.map((c,i)=>[c,i]),...ledger.map((r,i)=>[r,filtered.length+i])]),rows=[...body.children],cards=[...mobile.children];body.replaceChildren(...page.map(x=>rows[indices.get(x.car||x.entry)]));mobile.replaceChildren(...page.map(x=>cards[indices.get(x.car||x.entry)]));}

}
function buildAccountantPurchaseSummary(){
 const rows=cars.filter(c=>accountantFilter()==='all'||c.ownerId===accountantFilter());
 const holding=rows.filter(c=>c.status!=='판매완료');
 const purchased=holding.reduce((sum,c)=>sum+Number(c.buy||0),0),loan=holding.reduce((sum,c)=>sum+inventoryLoanOf(c),0);
 $('alt-title').style.display='';$('alt-copy').style.display='';$('alt-title').textContent='전체 딜러 매입금액 현황';
 $('alt-copy').textContent='매입 보유 차량의 매입가격, 재고대출금, 재고금융사를 조회합니다.';
 $('alt-content').innerHTML=`<div class="acct-finance-summary"><div><span>매입보유차량</span><strong>${holding.length}대</strong></div><div><span>매입가격 합계</span><strong>${num(purchased)}원</strong></div><div><span>재고대출금 합계</span><strong>${num(loan)}원</strong></div></div><div class="panel" style="margin-top:8px;box-shadow:none"><div class="panel-head"><div><h2>딜러별 차량 매입 내역</h2><p>매입가격과 재고금융 정보만 표시합니다.</p></div></div><div class="tablewrap" id="acct-finance-table"></div><div class="mobile-list" id="acct-finance-mobile"></div><nav id="acct-finance-pagination" class="snote-pagination" aria-label="매입금액 차량 목록 페이지"></nav></div>`;
 const visible=snote236Paginate(holding,'accountant-summary',JSON.stringify([currentUser?.username,accountantFilter()]),'acct-finance-pagination',()=>buildAccountantPurchaseSummary());
 $('acct-finance-table').innerHTML=accountantCarTable(visible);$('acct-finance-mobile').innerHTML=accountantCarMobile(visible);
}
let snote2184OfficeIntent=0;
function buildAlt(){snoteRenderSettingsSections();if(snote239MountAccountantPage())return;if(route==='companyListings'){$('alt-title').style.display='none';$('alt-copy').style.display='none';const host=$('alt-content');if(window.SnoteCompanyListings?.mount(host,{bridge:window.snoteCompanyListingsBridge})!==true){host.replaceChildren();const note=document.createElement('p');note.className='note';note.textContent='상사 매물 연결을 확인하지 못했습니다. 로그인 상태를 확인한 뒤 다시 시도해 주세요.';host.append(note);}return;}if(route==='dealerLookup'){$('alt-title').style.display='none';$('alt-copy').style.display='none';const host=$('alt-content');if(window.SnoteDealerLookup?.mount(host,{bridge:window.snoteDealerLookupBridge})!==true)host.textContent='통합 조회를 준비하지 못했습니다. 메뉴를 다시 선택해 주세요.';return;}if(['contractOffice','contractArchive'].includes(route)){$('alt-title').style.display='none';$('alt-copy').style.display='none';if(window.SnoteContractOffice&&(window.snoteDocumentCompanyReady?.()!==false||$('alt-content').querySelector('#snote-contract-office')))window.SnoteContractOffice[route==='contractArchive'?'mountArchive':'mount']($('alt-content'));else {const actor=currentUser,page=route,host=$('alt-content'),intent=++snote2184OfficeIntent;host.textContent='서류 업무를 준비하고 있습니다.';void window.SnoteFeatures.load('office').then(()=>intent===snote2184OfficeIntent&&currentUser===actor&&route===page&&$('alt-content')===host?window.snoteEnsureDocumentCompany?.():false).then(()=>{if(intent===snote2184OfficeIntent&&currentUser===actor&&route===page&&$('alt-content')===host)buildAlt();}).catch(()=>{if(intent===snote2184OfficeIntent&&currentUser===actor&&route===page&&$('alt-content')===host)host.textContent='서류 업무를 불러오지 못했습니다. 메뉴를 다시 선택해 주세요.';});}return;}if(route==='recycle'){$('alt-title').style.display='none';$('alt-copy').style.display='none';if(window.snoteRenderRecycleBin)window.snoteRenderRecycleBin();else $('alt-content').textContent='휴지통을 준비하고 있습니다.';return;}if(route==='dealerForms'){$('alt-title').style.display='none';$('alt-copy').style.display='none';const host=$('alt-content');if(window.SnoteDealerForms?.mount(host,{bridge:window.snoteDealerFormsBridge})!==true){host.replaceChildren();const note=document.createElement('p'),retry=document.createElement('button');note.className='note';note.textContent='양식지함 연결을 확인하지 못했습니다. 로그인 상태를 확인한 뒤 다시 시도해 주세요.';retry.type='button';retry.className='btn-ghost';retry.textContent='다시 불러오기';retry.onclick=()=>{if(route==='dealerForms'&&snotePageAllowed(route))buildAlt();};host.append(note,retry);}return;}if(route==='users'&&!isAccountant()){buildCustomerManagement();return;}if(route==='settings'){if(isSnoteAdmin())snoteRenderAdminSettings();else snoteRenderDealerSettings();window.snoteProfileEditor?.mountSettings?.($('snote-settings-profile-body'));window.SnoteDealerFinanceRates?.mount();return;}if((isAccountant()&&route==='finance')||(isSnoteAdmin()&&route==='acctFinance')){buildAccountantPurchaseSummary();return;}let title='',copy='',content='';if(route==='prestock'&&isFinanceManager()){buildPrestockManagement();return}if(route==='inventoryFinance'&&isFinanceManager()){buildInventoryFinance();return}if(route==='finance'){if(!isAccountant())buildStats();title='';copy='';content=`<div class="panel" style="margin-top:21px;box-shadow:none"><div class="panel-head"><div><h2>차량별 예상 매출이익</h2><p>모든 비용 반영 · 수리비 내역 합산${isAccountant()?'':(()=>{const m=snoteDealerFinanceModel();return ` · <span class="snote-profit-summary">재고 ${m.inventoryCount}대 · 예상 수익 합계 ${num(m.projected)}원</span>`})()}</p></div></div><div class="tablewrap snote222-profit-scroll"><table class="snote-profit-table"><thead><tr><th>차량</th><th class="snote222-color-column">색상</th>${isAccountant()?'<th>담당 딜러</th>':''}<th>매입가</th><th>부대비용</th><th>총 투입원가</th><th>판매예정가 / 판매가</th><th>예상 수익</th></tr></thead><tbody>${(isAccountant()?cars.filter(c=>c.status!=='판매완료'&&(accountantFilter()==='all'||c.ownerId===accountantFilter())):snoteFinanceScopeCars().filter(c=>c.status!=='판매완료')).map(c=>{const t=totals(c.buy,salePrice(c),normalizeCosts(c));return `<tr class="vehicle-clickable" tabindex="0" role="button" onclick="openVehicle('${c.id}')" onkeydown="if(event.key==='Enter')openVehicle('${c.id}')"><td class="price">${(globalThis.SnoteVehicleListName?.html(c)??esc(c.model))}</td><td class="snote222-color-column">${snote222VehicleColor(c)}</td>${isAccountant()?`<td>${esc(dealerLabel(c))}</td>`:''}<td>${num(c.buy)}원</td><td>${num(t.direct)}원</td><td>${num(t.landed)}원</td><td>${num(salePrice(c))}원${c.status==='판매완료'?' (판매)':''}</td><td class="price" style="color:${t.margin<0?'#c34859':'#16936f'}">${num(t.margin)}원</td></tr>`}).join('')}</tbody></table></div></div>`}else if(route==='users'){title='고객관리 메뉴';copy='고객명, 연락처, 매입·판매 이력, 담당 직원 등은 권한에 따라 열람할 수 있도록 설계합니다.';content='<p class="note">고객 개인정보는 실제 개발 시 암호화, 접근 권한, 처리 목적에 맞춘 보관 정책을 적용합니다.</p>'}else{title='차량 모델 데이터 관리';copy='Bravi Encar API에서 받은 차량분류를 확인할 수 있습니다.';content=`<div class="catalog-manage"><strong>Bravi 차량분류</strong><p id="catalog-counter"></p><p>제조사, 모델, 세부모델과 연료·배기량, 등급, 세부등급은 원본 분류를 사용합니다.</p><div class="buttons"><button class="btn-ghost" type="button" onclick="exportVehicleCatalog()">차량분류 JSON 다운로드</button></div></div>`}
$('alt-title').style.display='';$('alt-copy').style.display='';$('alt-title').textContent=title;$('alt-copy').textContent=copy;$('alt-content').innerHTML=content;if(route==='finance'){const tbody=$('alt-content').querySelector('.snote-profit-table tbody');if(tbody){const pager=document.createElement('nav');pager.id='profit-pagination';pager.className='snote-pagination';pager.setAttribute('aria-label','수익 정산 차량 목록 페이지');tbody.closest('.panel').append(pager);const visible=snote236Paginate([...tbody.children],'profit',JSON.stringify([currentUser?.username,isAccountant()?accountantFilter():'own']),pager.id,()=>buildAlt());tbody.replaceChildren(...visible);}}refreshTaxonomyWidget()}

/* v1.71: A client-only additional gate. Full confidentiality still requires server-enforced authorization. */
let zcDashboardGateGranted=false;
let zcDashboardGateBusy=false;
let zcDashboardGateVersion=0;
let snoteHomeDashboardGatePage='finance';
function openDashboardGate(fromHistory=false,page='finance'){
 snoteHomeDashboardGatePage=['finance','dashboard'].includes(page)?page:'finance';
 snotePendingFinanceHistory=fromHistory;
 if(!currentUser||isAccountant())return;
 if(!snoteFinanceLockEnabled()){navigate(snoteHomeDashboardGatePage,{history:fromHistory?'replace':'push'});return;}
 zcDashboardGateVersion++;zcDashboardGateBusy=false;
 const modal=$('zc-dashboard-gate');
 $('zc-dashboard-gate-title').textContent=pages[snoteHomeDashboardGatePage].title+' 암호 확인';
 modal.querySelector('.zc71-description').textContent=snoteHomeDashboardGatePage==='dashboard'?'현 로그인 딜러의 비밀번호를 확인하면 금액 요약과 수익 내역을 볼 수 있습니다.':'현 로그인 딜러의 비밀번호를 확인하면 수익 및 정산 내역을 볼 수 있습니다.';
 const visibleId=value=>{const text=String(value||'').trim();return !text.includes('@')&&/^c[li]d(?:[_~:-]|$)/i.test(text)?'':text;};
 const accountId=visibleId(window.zc86Cloud?.loginEmail)||visibleId(currentUser.username);
 const dealerName=visibleId(currentUser.name)||'딜러';
 $('zc-dashboard-gate-user').textContent=[dealerName,accountId].filter(Boolean).join(' · ');
 $('zc-dashboard-gate-password').value='';
 $('zc-dashboard-gate-error').textContent='';
 $('zc-dashboard-gate-submit').disabled=false;
 $('zc-dashboard-gate-submit').textContent='잠금해제';
 modal.hidden=false;
 requestAnimationFrame(()=>$('zc-dashboard-gate-password').focus());
}
function closeDashboardGate(){
 zcDashboardGateVersion++;zcDashboardGateBusy=false;snoteHomeDashboardGatePage='finance';
 snotePendingFinanceHistory=false;
 const el=$('zc-dashboard-gate');
 if(el)el.hidden=true;
 const input=$('zc-dashboard-gate-password');if(input)input.value='';
 const error=$('zc-dashboard-gate-error');if(error)error.textContent='';
}
async function verifyDashboardPassword(event){
 event.preventDefault();
 if(!currentUser||isAccountant()||zcDashboardGateBusy)return;
 const gateVersion=zcDashboardGateVersion;
 const actor=currentUser,accountName=actor.username;
 const pass=$('zc-dashboard-gate-password').value;
 const error=$('zc-dashboard-gate-error');
 const button=$('zc-dashboard-gate-submit');
 if(!pass){snote253Feedback(error,'비밀번호를 입력해주세요.');return}
 zcDashboardGateBusy=true;button.disabled=true;button.textContent='확인 중…';error.textContent='';
 try{
   let verified=false,timer;
   try{verified=await Promise.race([(async()=>{
    if(window.zc86Cloud?.ready)return window.snoteFinanceLockBridge.verifyPassword(pass);
    if(accountName.startsWith('cld_'))throw Error('온라인 인증을 확인해 주세요.');
    const account=await getAccount(accountName);return !!account&&!!account.salt&&(await hashPassword(pass,account.salt))===account.passwordHash;
   })(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('인증 시간이 초과되었습니다.')),15000);})]);}finally{clearTimeout(timer);}
   if(gateVersion!==zcDashboardGateVersion||$('zc-dashboard-gate').hidden||currentUser!==actor)return;
   if(!verified){
     snote253Feedback(error,'비밀번호가 일치하지 않습니다. '+pages[snoteHomeDashboardGatePage].title+'에 진입할 수 없습니다.');
     $('zc-dashboard-gate-password').value='';$('zc-dashboard-gate-password').focus();return;
   }
   const replaceHistory=snotePendingFinanceHistory,target=snoteHomeDashboardGatePage;closeDashboardGate();
   zcDashboardGateGranted=true;
   try{await navigate(target,{history:replaceHistory?'replace':'push'})}finally{zcDashboardGateGranted=false}
 }catch(e){
   if(gateVersion===zcDashboardGateVersion&&!$('zc-dashboard-gate').hidden){
    snote253Feedback(error,'비밀번호 확인 중 오류가 발생했습니다. 다시 시도해 주세요.');
    console.warn('Dashboard password verification failed',e?.name||'UnknownError');
   }
 }finally{
   if(gateVersion===zcDashboardGateVersion){zcDashboardGateBusy=false;button.disabled=false;button.textContent='잠금해제';}
 }
}
/* Document registration workflow skeleton: preview, review fields, handoff. OCR not connected. */
let zcAutoRegFile=null,zcAutoRegObjectUrl=null,zcAutoRegPendingFile=null;
function openAutoRegistration(){window.snoteDrawerMotion?.cancel($('zc-auto-reg-overlay'));delete $('zc-auto-reg-overlay').dataset.snoteHistoryDirty;
 if(!currentUser||isAccountant())return toast('딜러 계정에서 이용할 수 있습니다.');
 closeAutoRegistration();
 for(const id of ['zc-auto-reg-plate','zc-auto-reg-model','zc-auto-reg-year','zc-auto-reg-vin','zc-auto-reg-registrationFormat','zc-auto-reg-manufactureYearMonth'])$(id).value='';
 $('zc-auto-reg-file').value='';
 $('zc-auto-reg-fileline').textContent='선택된 이미지가 없습니다.';
 $('snote201-file-tools').hidden=true;
 zc77ResetFieldState();zc77Progress(0,'분석 준비',false);
 $('zc-auto-reg-status').textContent='등록증 사진을 업로드해 주세요.';
 $('zc-reg-ocr-note').dataset.state='';$('zc-reg-ocr-chip').textContent='Google Vision 우선';$('zc-reg-ocr-help').textContent='등록증이 Google Vision으로 자동 전송되어 분석됩니다.';
 const check=$('snote200-ocr-check-result');if(check)check.textContent='';
 $('zc-auto-reg-next').disabled=true;
 $('zc-auto-reg-prompt').hidden=false;$('zc-auto-reg-preview').hidden=true;
 $('zc-auto-reg-overlay').hidden=false;window.SnoteRegistrationAudit?.refresh();
}
function closeAutoRegistration({animate=false}={}){
 const root=$('zc-auto-reg-overlay'),pending=window.snoteDrawerMotion?.pending(root);if(animate&&pending)return pending;const serial=++zc77OcrSerial,actor=currentUser;zc77GoogleAbort?.abort();zc77GoogleAbort=null;zc77Busy=false;
 const finish=()=>{if(root)root.hidden=true;
 window.SnoteRegistrationCrop?.cancel();window.SnoteRegistrationAudit?.reset();snote201CloseImageZoom();
 if(zcAutoRegObjectUrl){URL.revokeObjectURL(zcAutoRegObjectUrl);zcAutoRegObjectUrl=null}
 zcAutoRegFile=null;
 const image=$('zc-auto-reg-preview');if(image){image.removeAttribute('src');image.hidden=true}
 const input=$('zc-auto-reg-file');if(input)input.value='';
 return true;};
 if(animate&&root&&!root.hidden&&window.snoteDrawerMotion)return window.snoteDrawerMotion.close(root,finish,()=>currentUser===actor&&zc77OcrSerial===serial&&!root.hidden);
 window.snoteDrawerMotion?.cancel(root);return finish();
}
function handleAutoRegistrationFile(event){
 const file=event.target.files?.[0];event.target.value='';if(!file)return;
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)){toast('JPG, PNG, WEBP 이미지만 업로드할 수 있습니다.');return}
 if(file.size>15*1024*1024){toast('등록증 이미지는 15MB 이하만 업로드할 수 있습니다.');return}
 if(zcAutoRegObjectUrl)URL.revokeObjectURL(zcAutoRegObjectUrl);
 zcAutoRegFile=file;zcAutoRegObjectUrl=URL.createObjectURL(file);
 const preview=$('zc-auto-reg-preview');preview.src=zcAutoRegObjectUrl;preview.hidden=false;
 $('zc-auto-reg-prompt').hidden=true;
 $('snote201-file-tools').hidden=false;
 $('zc-auto-reg-fileline').textContent=file.name+' · '+(file.size/1024/1024).toFixed(2)+'MB · 이미지 선택 완료';
 $('zc-auto-reg-status').textContent='사진 업로드 완료 · 정보 확인 후 등록 양식으로 이동할 수 있습니다.';
 $('zc-auto-reg-next').disabled=true;
 zc77ResetFieldState();
 zc77RunAutoRegistrationOCR(file);
}

/* S-NOTE v2.02 · photo viewer, change/delete, safe OCR reuse */
function snote201UploadSurfaceClick(event){
 if(event.target?.id==='zc-auto-reg-file')return;
 if(zcAutoRegFile){snote201OpenImageZoom();return}
 $('zc-auto-reg-file').click();
}
function snote201UploadSurfaceKey(event){
 if(event.key==='Enter'||event.key===' '){event.preventDefault();snote201UploadSurfaceClick({target:null})}
}
let snote346RegistrationZoom=null;
function snote201OpenImageZoom(){
 if(!zcAutoRegFile||!zcAutoRegObjectUrl)return;
 const viewer=window.SnoteVehicleImageViewer;
 if(viewer){
  const ticket={file:zcAutoRegFile,src:zcAutoRegObjectUrl,user:currentUser,navigation:snoteNavigationSession};snote346RegistrationZoom=ticket;
  const isCurrent=()=>snote346RegistrationZoom===ticket&&zcAutoRegFile===ticket.file&&zcAutoRegObjectUrl===ticket.src&&currentUser===ticket.user&&snoteNavigationSession===ticket.navigation&&!$('zc-auto-reg-overlay').hidden;
  void viewer.open({src:ticket.src,origin:$('zc-auto-reg-drop'),isCurrent,printable:true,alt:'자동차등록증 원본 확대',download(){if(!isCurrent())return;const link=document.createElement('a');link.href=ticket.src;link.download=ticket.file.name||'자동차등록증';link.hidden=true;document.body.append(link);try{link.click();}finally{link.remove();}}});return;
 }
 $('snote201-zoom-image').src=zcAutoRegObjectUrl;
 $('snote201-image-zoom').hidden=false;
}
function snote201CloseImageZoom(){
 const ticket=snote346RegistrationZoom;snote346RegistrationZoom=null;
 if(ticket&&$('zoom-image')?.getAttribute('src')===ticket.src)void window.SnoteVehicleImageViewer?.close({restoreFocus:false});
 const zoom=$('snote201-image-zoom');if(!zoom)return;
 zoom.hidden=true;$('snote201-zoom-image').removeAttribute('src');
}
function snote201ChangeImage(){
 if(!$('zc-auto-reg-overlay').hidden)$('zc-auto-reg-file').click();
}
function snote201DeleteImage(){
 zc77OcrSerial++;zc77Busy=false;snote201CloseImageZoom();
 if(zcAutoRegObjectUrl)URL.revokeObjectURL(zcAutoRegObjectUrl);
 zcAutoRegObjectUrl=null;zcAutoRegFile=null;zcAutoRegPendingFile=null;
 const preview=$('zc-auto-reg-preview');preview.hidden=true;preview.removeAttribute('src');
 $('zc-auto-reg-file').value='';$('zc-auto-reg-prompt').hidden=false;
 $('snote201-file-tools').hidden=true;
 $('zc-auto-reg-fileline').textContent='선택된 이미지가 없습니다.';
 $('zc-auto-reg-status').textContent='이미지가 삭제되었습니다. 다시 업로드해 주세요.';
 zc77ResetFieldState();zc77Progress(0,'',false);zc77UpdateNext();
}
window.addEventListener('keydown',event=>{if(window.SnoteMessages?.active())return;
 if(event.key==='Escape'&&!$('snote201-image-zoom')?.hidden){event.preventDefault();event.stopImmediatePropagation();snote201CloseImageZoom();}
},true);
/* Resample only when needed. Large source photos are retained as uploaded media;
   OCR uses original resolution whenever under the server size cap. */
async function snote201OcrImage(file,active){
 const cap=6*1024*1024;
 if(typeof createImageBitmap!=='function'){
  if(file.size<=cap)return file;
  throw new Error('브라우저 이미지 변환 미지원');
 }
 const bitmap=await createImageBitmap(file);
 try{
  if(!active())return null;
  const width=bitmap.width,height=bitmap.height,longSide=Math.max(width,height);
  // Preserve already high-resolution originals without recompression.
  if(file.size<=cap&&longSide>=1800)return file;
  // Modest upscaling/contrast for low-resolution text cannot recreate absent details.
  // The registered original image remains untouched and separate from OCR copy.
  let size=file.size<=cap?Math.min(2,2500/Math.max(1,longSide)):Math.min(1,3600/Math.max(1,longSide));
  for(let attempt=0;attempt<5;attempt++){
   const canvas=document.createElement('canvas');
   canvas.width=Math.max(1,Math.round(width*size));canvas.height=Math.max(1,Math.round(height*size));
   const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw new Error('이미지 처리 불가');
   ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
   if(file.size<=cap)ctx.filter='contrast(1.10)';
   ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',Math.max(.76,.93-attempt*.04)));
   canvas.width=canvas.height=0;
   if(!active())return null;
   if(blob&&blob.size<=cap)return new File([blob],(file.name||'registration').replace(/\.[^.]+$/, '')+'-ocr.jpg',{type:'image/jpeg'});
   size*=.83;
  }
  if(file.size<=cap)return file;
  throw new Error('등록증 이미지를 6MB 이하로 변환하지 못했습니다.');
 }finally{bitmap.close?.();}
}

/* v1.77 — Korean car registration OCR. OCR is local to the browser; only the four selected
   fields are transferred to the vehicle form. Raw OCR text and image analysis are not persisted. */
let zc77OcrSerial=0,zc77Busy=false,zc77GoogleAbort=null;
const zc77Touched=new Set();
const zc77Fields=['plate','model','year','vin','registrationFormat','manufactureYearMonth'];
const zc77Labels={plate:/(?:자동차\s*등록\s*번호|차량\s*번호|자동차\s*번호|등록\s*번호)/i,
 model:/(?:차\s*명|자동차\s*명|자동차\s*명칭)/i,
 year:/(?:연\s*식|제작\s*연월(?:일)?|최초\s*등록\s*일(?:자)?)/i,
 vin:/(?:차\s*대\s*번\s*호|VIN|CHASSIS\s*(?:NUMBER|NO)?)/i,
 registrationFormat:/^(?:[①-⑳⑴-⒇⓪⓫-⓴⓵-⓾❶-❿]\s*|\(?\d{1,2}\)?[.)]?\s*)?형\s*식\s*(?:및|과)\s*제\s*작\s*연\s*월(?:일)?/i,
 manufactureYearMonth:/제\s*작\s*(?:연|년)\s*월(?:\s*일)?/i};
function zc77NormalizeText(s){return String(s||'').normalize('NFKC').replace(/[\u200b-\u200d\ufeff]/g,'').trim()}
function zc77Plate(s){const t=zc77NormalizeText(s).replace(/[\s.\-·]/g,'');
 const matches=[...t.matchAll(/(?:[가-힣]{2})?[0-9]{2,3}[가-힣][0-9]{4}/g)];
 return matches.find(m=>!/[0-9]/.test(t[m.index-1]||'')&&!/[0-9]/.test(t[m.index+m[0].length]||''))?.[0]||'';
}
function zc77Year(s){const t=zc77NormalizeText(s);const candidates=[...t.matchAll(/(?:19[7-9][0-9]|20[0-9]{2})/g)];
 return candidates.map(x=>x[0]).find(y=>Number(y)>=1970&&Number(y)<=new Date().getFullYear()+1)||'';
}
function zc77Model(s){
 // Registration field markers such as ⑤ must be handled before NFKC turns them into 5.
 let raw=String(s||'').replace(/[\u200b-\u200d\ufeff]/g,'').trim();
 const marker='[①-⑳⑴-⒇⓪⓫-⓴⓵-⓾❶-❿]';
 raw=raw.replace(new RegExp('^\\s*(?:'+marker+'\\s*)?(?:차\\s*명|자동차\\s*명(?:칭)?)[\\s:：|·.\\-]*','i'),'');
 const boundary=/(?:차\s*대\s*번\s*호|연\s*식|최초\s*등록|제\s*작\s*연\s*월|원\s*동\s*기|형\s*식|사\s*용\s*본\s*거\s*지|승\s*차\s*정\s*원|자동차\s*등록\s*번호|차량\s*번호|등록\s*번호|차\s*종|차\s*체|차량\s*중량|총중량|용\s*도|소\s*유\s*자|VIN)/i.exec(raw);
 let value=boundary?raw.slice(0,boundary.index):raw;
 value=value.replace(new RegExp('\\s*'+marker+'\\s*$'),'');
 // A plain final digit can be part of K5, X5 or 아이오닉 5. Never remove it by suffix alone.
 if(boundary)value=value.replace(/\s*(?:[（(]\s*[0-9０-９]{1,2}\s*[)）]|[［\[]\s*[0-9０-９]{1,2}\s*[\]］])\s*$/,'');
 let v=zc77NormalizeText(value);
 v=v.replace(/^[\s:：|·.\-]+|[\s:：|·.\-]+$/g,'').replace(/\s+/g,' ');
 if(v.length<2||v.length>85||/^(?:승용|승합|화물|특수|소형|중형|대형|경형|자동차|차명|차량|비사업용|자가용)$/.test(v)||!/[가-힣A-Za-z0-9]/.test(v))return '';
 if(/^(?:[0-9]{2,4}[-./][0-9]{1,2}|[0-9]{7,})$/.test(v))return '';
 return v;
}
function zc77Vin(s){const candidates=vinCandidates(zc77NormalizeText(s),true);return candidates[0]||null}
function zc77Sanitize(k,raw){if(k==='plate')return zc77Plate(raw);if(k==='model')return zc77Model(raw);if(k==='year')return zc77Year(raw);if(k==='manufactureYearMonth'){const text=String(raw||'');if(/(?:최초\s*등록|연\s*식|모\s*델\s*연\s*도|차\s*대\s*번\s*호|등록\s*번호|주\s*소|성\s*명|소\s*유\s*자|주\s*민|사\s*업\s*자)/.test(text))return '';return snote346RegistrationCellParts(text).manufactureYearMonth;}if(k==='registrationFormat'){try{return snote346RegistrationCellParts(snote334RegistrationFormat(String(raw||'').replace(/^[\s:：|]+/,''))).registrationFormat;}catch{return '';}}return zc77Vin(raw)?.vin||''}
function zc77Valid(k,value){const text=String(value||'').trim();
 if(k==='plate')return !!zc77Plate(text)&&zc77Plate(text)===text.replace(/\s/g,'');
 if(k==='model')return zc77Model(text)===text&&text.length>=2;
 if(k==='year')return /^\d{4}$/.test(text)&&Number(text)>=1970&&Number(text)<=new Date().getFullYear()+1;
 if(k==='manufactureYearMonth'){try{return !!text&&snote346ManufactureYearMonth(text)===text;}catch{return false;}}
 if(k==='registrationFormat'){try{return !!text&&snote334RegistrationFormat(text)===text;}catch{return false;}}
 return vinIsValid(text.toUpperCase());
}
function zc77ResetFieldState(){window.SnoteRegistrationTaxReview?.reset();zc77Touched.clear();for(const k of zc77Fields){const node=$('zc-auto-reg-'+k),hint=$('zc-reg-hint-'+k);if(node){node.value='';delete node.dataset.ocr;}if(hint){hint.textContent='분석 전';delete hint.dataset.state;}}}
function zc77SetField(k,value,source,state){if(zc77Touched.has(k))return;const node=$('zc-auto-reg-'+k),hint=$('zc-reg-hint-'+k);if(!node||!hint)return;
 node.value=value||'';
 if(value){node.dataset.ocr=state==='ok'?'ok':'review';hint.dataset.state=state==='ok'?'ok':'review';hint.textContent=(state==='ok'?'✓ ':'⚠ ')+source+' · 원본 확인 필요';}
 else {node.dataset.ocr='bad';hint.dataset.state='bad';hint.textContent='인식되지 않음 · 직접 입력해 주세요';}
}
function zc77Progress(p,label,active=true){const el=$('zc-reg-ocr-progress');if(!el)return;el.hidden=!active;
 $('zc-reg-ocr-progress-bar').style.width=Math.min(100,Math.max(0,p))+'%';$('zc-reg-ocr-progress-label').textContent=label;
 const help=$('zc-reg-ocr-help'),chip=$('zc-reg-ocr-chip'),note=$('zc-reg-ocr-note');
 note.dataset.state=active?'working':'';chip.textContent=active?'문자 분석 중':'자동 문자 인식';
 if(active)help.textContent='등록증의 항목 이름과 값을 대조하고 있습니다. 잠시 후 결과를 확인해 주세요.';
}
function zc77ManualInput(event){const k=event.target.dataset.zcOcrField;if(!k)return;zc77Touched.add(k);
 const field=event.target,hint=$('zc-reg-hint-'+k);
 if(k==='vin')field.value=field.value.replace(/\s/g,'').toUpperCase();
 const valid=zc77Valid(k,field.value);
 field.dataset.ocr=valid?'ok':'bad';hint.dataset.state=valid?'ok':'bad';
 hint.textContent=valid?'✓ 직접 입력 · 원본 확인 필요':(field.value.trim()?'입력 형식을 확인해 주세요':'값을 입력해 주세요');
 zc77UpdateNext();
}
function zc77UpdateNext(){const next=$('zc-auto-reg-next');if(next)next.disabled=zc77Busy||!zcAutoRegFile;}
for(const k of zc77Fields){$('zc-auto-reg-'+k).addEventListener('input',zc77ManualInput)}
function zc77ScoreAdd(storage,key,value,score,source){if(!zc77Valid(key,value))return;
 const byKey=storage[key]||(storage[key]=new Map()),prev=byKey.get(value)||{value,score:0,count:0,source};
 prev.score+=score;prev.count++;if(score>=prev.strongest||prev.strongest===undefined){prev.source=source;prev.strongest=score;}
 byKey.set(value,prev);
}
function zc77RowCandidates(rows){const results=Object.fromEntries(zc77Fields.map(key=>[key,[]]));
 for(let i=0;i<rows.length;i++){
  const line=rows[i],original=String(line.text||'').replace(/[\u200b-\u200d\ufeff]/g,'').trim();
  for(const k of zc77Fields){const txt=['model','registrationFormat'].includes(k)?original:zc77NormalizeText(original),rx=zc77Labels[k];const match=rx.exec(txt);if(!match)continue;
   const same=txt.slice(match.index+match[0].length).replace(/^\s*[:：|·.\-]+/,'').trim();
   if(same)results[k].push({text:same,score:96,source:'등록증 항목 옆'});
   // OCR often splits a table cell into separate lines. Read the closest text cell on the right,
   // but never take something several rows away.
   if(line.bbox){const height=Math.max(12,line.bbox.y1-line.bbox.y0);
    const near=rows.filter((r,j)=>j!==i&&r.bbox&&r.bbox.x0>=line.bbox.x0+Math.min(25,height*.5)&&Math.abs((r.bbox.y0+r.bbox.y1)/2-(line.bbox.y0+line.bbox.y1)/2)<height*.95&&r.bbox.x0>line.bbox.x1-12).sort((a,b)=>a.bbox.x0-b.bbox.x0).slice(0,2);
    for(const r of near)results[k].push({text:r.text,score:86,source:'항목 오른쪽 칸'});
    const below=rows.filter((r,j)=>j!==i&&r.bbox&&r.bbox.y0>=line.bbox.y1-2&&r.bbox.y0<=line.bbox.y1+height*1.2&&Math.abs(r.bbox.x0-line.bbox.x0)<height*2.5).sort((a,b)=>a.bbox.y0-b.bbox.y0).slice(0,1);
    for(const r of below)results[k].push({text:r.text,score:65,source:'항목 아래 칸'});
   }
  }
 }
 return results;
}
function zc77ReadGroup(store,data,level){const raw=String(data?.text||''),originalLines=raw.split(/\r?\n/).map(x=>String(x).replace(/[\u200b-\u200d\ufeff]/g,'').trim()).filter(Boolean),lines=originalLines.map(zc77NormalizeText);
 const structured=vinGetLines(data||{});
 const positional=zc77RowCandidates(structured);
 for(const k of zc77Fields){
  for(const row of positional[k]){const val=zc77Sanitize(k,row.text);if(!val)continue;
   let score=row.score;if(k==='year'&&/최초\s*등록/.test(row.text))score-=15;
   if(k==='vin'){const details=zc77Vin(row.text);if(details?.corrected)score-=26;}
   zc77ScoreAdd(store,k,val,score*level,row.source);
  }
  const fieldLines=['model','registrationFormat'].includes(k)?originalLines:lines;
  for(let i=0;i<fieldLines.length;i++){const x=fieldLines[i],m=zc77Labels[k].exec(x);if(!m)continue;
   const suffix=x.slice(m.index+m[0].length).trim(),candidates=[suffix,fieldLines[i+1]||''];
   for(let j=0;j<candidates.length;j++){
    const val=zc77Sanitize(k,candidates[j]);if(!val)continue;
    const labelKind=k==='year'?(m[0].replace(/\s/g,'').includes('연식')?'연식 표기':m[0].replace(/\s/g,'').includes('제작')?'제작연월 표기':'최초등록일 기반 추정'):'항목명 근처';
    const penalty=k==='year'&&!/연\s*식/.test(m[0])?27:0;
    zc77ScoreAdd(store,k,val,(j===0?78:48)*level-penalty,labelKind);
   }
  }
 }
 // fallback only for highly recognizable formats; never guess a model from a random unlabeled line.
 for(const x of lines){
  if(!zc77Labels.plate.test(x)){const p=zc77Plate(x);if(p)zc77ScoreAdd(store,'plate',p,22*level,'번호 형식 검출');}
  const vins=vinCandidates(x);for(const v of vins){zc77ScoreAdd(store,'vin',v.vin,(v.corrected?8:27)*level,v.corrected?'VIN 문자 보정 · 직접 확인':'17자리 VIN 검출');}
 }
 return structured;
}
function zc77ApplyCandidates(store){let found=0;
 for(const k of zc77Fields){const candidates=[...(store[k]?.values()||[])].sort((a,b)=>b.score-a.score);
  const winner=candidates[0];if(!winner){zc77SetField(k,'','','bad');continue;}
  const ambiguity=candidates[1]&&candidates[1].score>=winner.score*.8;
  const trustworthy=winner.score>=75&&!ambiguity&&!/최초등록일|문자 보정/.test(winner.source);
  zc77SetField(k,winner.value,winner.source,trustworthy?'ok':'review');found++;
 }
 zc77UpdateNext();return found;
}
/* v1.92 — VIN-specific high-resolution recapture.
 * Recognize the full page once for the label coordinates, then focus on the exact
 * value row of the ORIGINAL image (no downscaled OCR pixels). Includes a modest
 * layout fallback when OCR separates '차대번호' into its own TSV row.
 * Never auto-confirm a guessed VIN: VIN fields remain manually reviewable.
 */
function snote92VinAnchors(rows,width,height){
 const out=vinFindLabels(rows,width,height).map(x=>({...x,kind:'label'}));
 for(const line of rows){
  if(!line?.bbox)continue;
  const t=String(line.text||'').normalize('NFKC').replace(/[\s:：().\[\]·]/g,'');
  if(!/(?:차대번호|車臺番號|VIN|CHASSIS)/i.test(t))continue;
  const b=line.bbox;
  if(!out.some(v=>Math.abs(v.bbox.x0-b.x0)<24&&Math.abs(v.bbox.y0-b.y0)<24))
   out.push({bbox:b,confidence:75,kind:'line'});
 }
 return out.slice(0,4);
}
function snote92HighResRegions(anchors,lowW,lowH,highW,highH){
 const ratioX=highW/lowW,ratioY=highH/lowH;
 const base=vinLabelRois(anchors,lowW,lowH);
 const out=[];
 for(const r of base){
  const x=Math.max(0,Math.round(r.left*ratioX)),y=Math.max(0,Math.round(r.top*ratioY));
  out.push({left:x,top:y,width:Math.min(highW-x,Math.round(r.width*ratioX)),height:Math.min(highH-y,Math.round(r.height*ratioY)),kind:r.kind,confidence:r.confidence});
 }
 // A full horizontal strip just below/along the label is useful when OCR
 // does not preserve the table's left-to-right word grouping.
 for(const a of anchors.slice(0,2)){
  const b=a.bbox,h=Math.max(20,b.y1-b.y0);
  const left=Math.round(Math.max(0,b.x0-h*.3)*ratioX);
  const top=Math.round(Math.max(0,b.y0-h*.55)*ratioY);
  const width=Math.min(highW-left,Math.round((lowW-b.x0+h*.3)*ratioX));
  const height=Math.min(highH-top,Math.round(h*2.1*ratioY));
  if(width>=100&&height>=20)out.push({left,top,width,height,kind:'full-row',confidence:70});
 }
 for(const anchor of anchors.slice(0,3)){
    const b=anchor.bbox,h=Math.max(18,b.y1-b.y0);
    const left=Math.round(Math.max(0,b.x1+h*.12)*ratioX),top=Math.round(Math.max(0,b.y0-h*.55)*ratioY);
    const width=Math.min(highW-left,Math.round((lowW-b.x1-h*.12)*ratioX));
    const height=Math.min(highH-top,Math.round(h*2.4*ratioY));
    if(width>100&&height>20)out.unshift({left,top,width,height,kind:'right',confidence:anchor.confidence+12});
  }
  return out.filter(r=>r.width>70&&r.height>15).slice(0,10);
}
async function snote92ReadHighResVIN(worker,lib,file,overviewCanvas,rows,store,active){
 const anchors=snote92VinAnchors(rows,overviewCanvas.width,overviewCanvas.height);
 if(!anchors.length)return 0;
 // 3500px balances original-character fidelity against mobile canvas memory.
 let sharp=overviewCanvas;
 try{sharp=await vinImageCanvas(file,3500);}catch(_){sharp=overviewCanvas;}
 if(!active())return 0;
 const regions=snote92HighResRegions(anchors,overviewCanvas.width,overviewCanvas.height,sharp.width,sharp.height);
 if(!regions.length)return 0;
 await worker.reinitialize('eng');
 const psm=lib.PSM||{};
 let found=0,agreement=new Map();
 for(let i=0;i<Math.min(regions.length,6);i++){
  if(!active())return found;
  const roi=regions[i];
  for(const variant of ['normal','binary','contrast','adaptive']){
   if(!active())return found;
   // When a VIN spans multiple OCR lines use SPARSE_TEXT for the full-row crop.
   const mode=roi.kind==='full-row'?(psm.SPARSE_TEXT||'11'):(psm.SINGLE_LINE||'7');
   await worker.setParameters({tessedit_pageseg_mode:mode,tessedit_char_whitelist:'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 -'});
   const crop=variant==='adaptive'?snote196AdaptiveCrop(sharp,roi):vinCropCanvas(sharp,roi,variant);
   const output=await worker.recognize(crop);
   if(!active())return found;
   const candidates=vinCandidates(output?.data?.text||'',true);
   for(const v of candidates){
    const key=v.vin;
    agreement.set(key,(agreement.get(key)||0)+1);
    const score=v.corrected?34:115;
    zc77ScoreAdd(store,'vin',key,score+(agreement.get(key)>1?45:0),
     v.corrected?'VIN 확대 판독 · 문자 보정 (원본 대조 필수)':'차대번호 영역 고해상도 확대 인식');
    found++;
   }
   // Stop only after repeated independent localized reads confirm the same VIN.
   if([...agreement.entries()].some(([v,n])=>n>=2&&vinIsValid(v)))return found;
  }
 }
 return found;
}

/* S-NOTE v1.96: OCR full-page label search + local high-resolution enhancement.
   Never auto-save uncertain VIN; review the registration photo manually. */
async function snote196LocateVinRows(worker,lib,overview,originalRows,active){
  const combined=[...originalRows];
  const hasStrong=snote92VinAnchors(originalRows,overview.width,overview.height).some(x=>x.confidence>=90);
  if(hasStrong)return combined;
  for(const variant of ['contrast','binary']){
    if(!active())break;
    const adjusted=vinCropCanvas(overview,{left:0,top:0,width:overview.width,height:overview.height},variant);
    await worker.setParameters({tessedit_pageseg_mode:lib.PSM?.SPARSE_TEXT||'11',tessedit_char_whitelist:''});
    const response=await worker.recognize(adjusted,{}, {text:true,tsv:true,blocks:true});
    if(!active())break;
    const rx=overview.width/adjusted.width,ry=overview.height/adjusted.height;
    const scale=b=>({x0:b.x0*rx,y0:b.y0*ry,x1:b.x1*rx,y1:b.y1*ry});
    const rows=vinGetLines(response?.data||{}).map(r=>({...r,bbox:scale(r.bbox),words:(r.words||[]).map(w=>({...w,bbox:scale(w.bbox)}))}));
    combined.push(...rows);
    if(snote92VinAnchors(combined,overview.width,overview.height).some(a=>a.confidence>=90))break;
  }
  return combined;
}
function snote196AdaptiveCrop(source,roi){
  const canvas=vinCropCanvas(source,roi,'normal');
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const w=canvas.width,h=canvas.height;
  if(w*h>2300000)return vinCropCanvas(source,roi,'contrast');
  const image=ctx.getImageData(0,0,w,h),pixels=image.data;
  const grey=new Uint8Array(w*h),integral=new Float64Array((w+1)*(h+1));
  for(let y=0;y<h;y++){
    let rowSum=0;
    for(let x=0;x<w;x++){
      const p=(y*w+x)*4,g=Math.round(.299*pixels[p]+.587*pixels[p+1]+.114*pixels[p+2]);
      grey[y*w+x]=g;rowSum+=g;
      integral[(y+1)*(w+1)+(x+1)]=integral[y*(w+1)+(x+1)]+rowSum;
    }
  }
  const radius=Math.max(7,Math.min(22,Math.round(h/22))),stride=w+1;
  for(let y=0;y<h;y++){
    const y0=Math.max(0,y-radius),y1=Math.min(h,y+radius+1);
    for(let x=0;x<w;x++){
      const x0=Math.max(0,x-radius),x1=Math.min(w,x+radius+1);
      const area=(x1-x0)*(y1-y0);
      const mean=(integral[y1*stride+x1]-integral[y1*stride+x0]-integral[y0*stride+x1]+integral[y0*stride+x0])/area;
      const ink=grey[y*w+x]<mean-10,idx=(y*w+x)*4;
      pixels[idx]=pixels[idx+1]=pixels[idx+2]=ink?0:255;
    }
  }
  ctx.putImageData(image,0,0);return canvas;
}

async function zc77RunAutoRegistrationOCR(file){const job=++zc77OcrSerial,username=currentUser?.username,revision=snote201FormatRevision;
 const active=()=>job===zc77OcrSerial&&zcAutoRegFile===file&&$('zc-auto-reg-overlay')?.hidden===false&&username===currentUser?.username;
 zc77Busy=true;zc77Progress(2,'OCR 엔진 준비');$('zc-auto-reg-next').disabled=true;
 let worker=null;
 try{
  const tesseract=await loadVinOcrEngine();if(!active())return;
  const canvas=await vinImageCanvas(file,3000);if(!active())return;
  worker=await tesseract.createWorker(['kor','eng'],1,{logger(m){if(active()&&m?.status==='recognizing text')zc77Progress(10+Math.round((m.progress||0)*38),'한글·영문 인식 '+Math.round((m.progress||0)*100)+'%')}});
  if(!active())return;
  await worker.setParameters({tessedit_pageseg_mode:tesseract.PSM?.SPARSE_TEXT||'11',tessedit_char_whitelist:''});
  const results={};zc77Progress(15,'등록증 전체 분석');
  const result=await worker.recognize(canvas,{}, {text:true,tsv:true,blocks:true});if(!active())return;
  const rows=zc77ReadGroup(results,result.data,1);
  zc77ApplyCandidates(results);zc77Progress(52,'불분명한 부분 다시 확인');
  // Second OCR pass uses adjusted contrast to handle shadows and low-contrast photographs.
  if(Object.keys(results).length<zc77Fields.length||zc77Fields.some(k=>![...(results[k]?.values()||[])].some(v=>v.score>=80))){
   const adjusted=vinCropCanvas(canvas,{left:0,top:0,width:canvas.width,height:canvas.height},'contrast');
   await worker.setParameters({tessedit_pageseg_mode:tesseract.PSM?.SINGLE_BLOCK||'6'});
   const retry=await worker.recognize(adjusted,{}, {text:true,tsv:true,blocks:true});if(!active())return;
   zc77ReadGroup(results,retry.data,.85);zc77ApplyCandidates(results);
  }
  zc77Progress(72,'차대번호 칸 고해상도 확대 재인식');
  const vinRows=await snote196LocateVinRows(worker,tesseract,canvas,rows,active);
   if(!active())return;
   await snote92ReadHighResVIN(worker,tesseract,file,canvas,vinRows,results,active);
  if(!active())return;
  zc77Progress(94,'차량번호·차명·연식·차대번호 결과 확인');
  if(!active())return;
  const found=zc77ApplyCandidates(results);
  await snote201CheckWizardFormat(file,active,revision);
  if(!active())return;
  zc77Busy=false;zc77UpdateNext();
  $('zc-reg-ocr-note').dataset.state='done';$('zc-reg-ocr-chip').textContent='분석 완료';
  $('zc-reg-ocr-help').textContent=found===zc77Fields.length?'6개 항목을 찾았습니다. 차명과 형식은 등록증 표기대로 유지하고, VIN 17자리까지 원본과 대조하세요.':`${found}/${zc77Fields.length}개 항목을 찾았습니다. 누락된 항목은 등록증과 대조해 직접 입력해 주세요.`;
  $('zc-auto-reg-status').textContent=`분석 완료 · ${found}/${zc77Fields.length}개 항목 인식 · 검토 후 등록`;
  $('zc-reg-ocr-note').dataset.state='done';$('zc-reg-ocr-chip').textContent='분석 완료';
  // Keep the completed progress bar visible for the user.
 }catch(err){
  if(active()){zc77Busy=false;$('zc-reg-ocr-note').dataset.state='error';$('zc-reg-ocr-chip').textContent='분석 실패';
   zc77Progress(0,'재시도 필요',false);$('zc-reg-ocr-note').dataset.state='error';$('zc-reg-ocr-chip').textContent='분석 실패';
   $('zc-reg-ocr-help').textContent='이미지 자동 분석에 실패했습니다. 인터넷 연결·이미지 품질을 확인해 다시 업로드하거나 네 가지 정보를 직접 입력하세요.';
   $('zc-auto-reg-status').textContent='인식 실패 · 수동 입력 가능';zc77UpdateNext();}
  console.warn('자동차 등록증 OCR 처리 실패:',err?.name||'오류');
 }finally{if(active())zc77Busy=false;try{await worker?.terminate?.()}catch(_){}}
}

/* S-NOTE v2.00 · Google Vision first, with explicit connectivity and fallback diagnostics.
   The Google API key is NEVER present in this file. It stays in the Cloudflare Secret. */
const snote200BrowserOCR=zc77RunAutoRegistrationOCR;
// One comparison per completed scan. The duplicate-attachment flow may
// reopen the same file in vehicle detail without running OCR again.
const snote201FormatChecks=new WeakMap();
let snote201FormatRevision=0;
$('zc-auto-reg-overlay').addEventListener('input',event=>{
 snote201FormatRevision++;
 const changed=event.target.dataset.zcOcrField;
 if(!['vin','plate','model','registrationFormat'].includes(changed)&&event.target.id!=='zc-auto-reg-tax-make')return;
 const check=snote201FormatChecks.get(zcAutoRegFile);
 if(!check?.fill)return;
 for(const [key,value] of Object.entries(check.fill)){
  if(key!==changed&&$('zc-auto-reg-'+key)?.value===value)zc77SetField(key,'','','bad');
 }
 check.fill=null;
});
function snote201FormatKey(fields){
 return JSON.stringify(zc77Fields.map(k=>String(fields[k]||'').trim()));
}
function snote201WizardCheck(file,fields){
 const check=snote201FormatChecks.get(file);
 if(!check)return null;
 return check.actor===currentUser&&check.scope===window.snoteVehicleTaxonomyBridge?.context()?.key&&check.revision===snote201FormatRevision&&check.key===snote201FormatKey(fields)
   ?check.result:{blocked:true,note:'입력값이 변경되어 형식 대조 결과를 적용하지 않았습니다.'};
}
// Resolve only against records already visible to this signed-in operator.
// The raw VIN and partial readings stay in the current page.
function snoteRegistrationHistory(){
 if(!currentUser||!['admin','dealer'].includes(currentUser.role))return null;
 const bridge=window.snoteVehicleTaxonomyBridge,ctx=bridge?.context?.();
 if(bridge?.hasSession?.()&&!ctx?.canWrite)return null;
 const records=cars.filter(car=>{
  if(!canManageCar(car)||car.ownerId!==currentUser.username||/^sc:/i.test(car.id||''))return false;
  const company=window.snoteDealerRatesBridge?.companyFor?.(car);
  return [company,car.company_id,car.companyId].every(id=>!id||id===ctx?.company_id);
 }).map(car=>{
  const {id,plate,vin,registrationFormat,make,group,generation,grade,subgrade,trim,registrationEvidence:e}=car;
  return {id,plate,vin,registrationFormat,make,group,generation,grade,subgrade,trim,
    registrationEvidence:e&&{name:e.name,format:e.format,assisted:e.assisted,reviewed:e.reviewed,conflicts:e.conflicts,
      engineType:e.engineType,grossWeightKg:e.grossWeightKg,maxPayloadKg:e.maxPayloadKg,displacementCc:e.displacementCc,fuel:e.fuel,category:e.category,
      recheckSeat:e.recheckSeat,restoredVin:e.restoredVin,seatingCapacity:e.seatingCapacity,specManagementNumber:e.specManagementNumber}};
 });
 return {key:ctx?.key||currentUser.username,records};
}
function snoteRegistrationPattern(fields){
 if(!currentUser||!['admin','dealer'].includes(currentUser.role))return '';
 try{
  return window.SnoteRegistrationCatalog?.vinPattern?.(fields,snoteRegistrationHistory()?.records)?.note||'';
 }catch{return '';}
}
function snoteRegistrationCrossCheck(fields,fragments){
 const catalog=window.SnoteRegistrationCatalog,bridge=window.snoteVehicleTaxonomyBridge;
 if(!catalog?.crossCheck||!currentUser||!['admin','dealer'].includes(currentUser.role))return null;
 try{
  const ctx=bridge?.context?.();
  if(bridge?.hasSession?.()&&!ctx?.canWrite)return null;
  const visible=snoteRegistrationHistory()?.records;
  const result=catalog.crossCheck(fields,visible,fragments);
  if(result.blocked)return result;
  const labels={model:'차명',registrationFormat:'형식',vin:'차대번호'};
  const keys=Object.keys(result.fill);
  if(!keys.length||keys.some(k=>!zc77Valid(k,result.fill[k])))return null;
  return {...result,note:keys.map(k=>labels[k]).join('·')+' 보완 · '+result.note+' · 등록증 원본과 대조하세요.'};
 }catch{return null;}
}
async function snote201CompareFormat(fields,evidence,valid,official){
 const catalog=window.SnoteRegistrationCatalog;
 if(!catalog?.compareFormat||!fields.registrationFormat||!valid())return null;
 const {model,registrationFormat,vin,plate}=fields;
 const {manufacturer,fuelType,engineType,vehicleType,conflicts}=evidence||{};
 if(conflicts?.length)return {blocked:true,note:'등록증의 상충 항목을 확인하세요.'};
 try{
  return await catalog.compareFormat({model,registrationFormat,vin,plate,manufacturer,fuelType,engineType,vehicleType,conflicts},{valid,official});
 }catch{return null;} // A failed optional lookup must not trigger another OCR request.
}
async function snote201CheckWizardFormat(file,active,revision,info){
 if(!window.SnoteRegistrationCatalog?.compareFormat||!active())return;
 const actor=currentUser,read=()=>Object.fromEntries(zc77Fields.map(k=>[k,$('zc-auto-reg-'+k).value.trim()]));
 const fields=read(),key=snote201FormatKey(fields);
 const valid=()=>active()&&currentUser===actor&&revision===snote201FormatRevision&&!zc77Touched.size&&key===snote201FormatKey(read());
 const check={actor,revision,key,assisted:!!info?.cross,fill:info?.cross?.fill,scope:window.snoteVehicleTaxonomyBridge?.context()?.key,result:{blocked:true,note:'등록증의 차량 정보와 입력값을 확인하세요.'}};
 snote201FormatChecks.set(file,check);
 if(!valid())return;
 // Two identifiers must not refer to different saved vehicles.
 const keys=['vin','plate'].filter(k=>fields[k]);
 const matches=cars.filter(car=>keys.some(k=>car[k]&&snote334RegistrationComparable(k,car[k])===snote334RegistrationComparable(k,fields[k])));
 if(matches.length>1||keys.some(k=>matches[0]?.[k]&&snote334RegistrationComparable(k,matches[0][k])!==snote334RegistrationComparable(k,fields[k])))return;
 if(info?.cross?.blocked){check.result=info.cross;return;}
 // A suggestion must never increase the vote that selected it.
 const source=info?.cross?{...fields,vin:'',plate:''}:fields;
 const result=await snote201CompareFormat(source,info?.data,valid,info?.family);
 if(valid())check.result=result;
}
let snote200LastMode='';
function snote200MarkOCR(mode,message){
 snote200LastMode=mode;
 const badge=$('zc-reg-ocr-chip'),help=$('zc-reg-ocr-help'),status=$('zc-auto-reg-status');
 if(badge)badge.textContent=mode==='google'?'자동차 등록증 판독 완료':mode==='fallback'?'기존 OCR 사용 · 확인 필요':'Google OCR 연결 확인';
 if(help)help.textContent=message;
 if(status)status.textContent=mode==='google'?'Google Vision 결과 · 원본 확인 후 등록':'Google Vision 미사용 · '+message;
 const note=$('zc-reg-ocr-note');if(note)note.dataset.state=mode==='google'?'done':'error';
}
zc77RunAutoRegistrationOCR=async function(file){
 const isCurrent=()=>zcAutoRegFile===file&&$('zc-auto-reg-overlay')?.hidden===false;
 async function useLocal(why){
  // The original browser OCR increments its own serial; wait for completion before marking fallback.
  await snote200BrowserOCR(file);
  if(!isCurrent())return;
  const outcome=zc77Fields.filter(k=>zc77Valid(k,$('zc-auto-reg-'+k)?.value||'')).length;
  snote200MarkOCR('fallback',why+' · 기존 브라우저 OCR '+outcome+'/'+zc77Fields.length+'개 인식. 누락된 항목은 직접 입력해 주세요.');
  zc77UpdateNext();
 }
 if(!window.zc86Cloud?.ready){return useLocal('S-NOTE 서버 로그인이 준비되지 않았습니다');}
 if(location.protocol!=='https:'&&location.hostname!=='localhost')return useLocal('GitHub에 배포된 HTTPS 사이트에서 Google OCR을 사용할 수 있습니다');
 // Large source images are resized for OCR only; the stored registration photo stays original.
 if(!['image/jpeg','image/png','image/webp'].includes(file.type))return useLocal('Google OCR이 지원하지 않는 이미지 형식입니다');
 // The upload UI prominently discloses automatic Google processing before selecting the image.
 // Check the local selection before sending the vehicle fields to Vision.
 const job=++zc77OcrSerial,owner=currentUser?.username,revision=snote201FormatRevision;
 const active=()=>job===zc77OcrSerial&&isCurrent()&&owner===currentUser?.username;
 zc77Busy=true;zc77Progress(8,'Google Vision 인증 확인');$('zc-auto-reg-next').disabled=true;
 const ctrl=new AbortController();zc77GoogleAbort?.abort();zc77GoogleAbort=ctrl;let timeout;
 try{
  const scan=await SnoteRegistrationCrop.purchase(file,active);
  if(!active())return;
  // Only the legacy review screen offers an explicit manual selection.
  // A failed or revoked automatic mask is never a manual approval.
  const crop=scan?scan.blob:await SnoteRegistrationCrop.choose(file,{specsOnly:true});
  if(!active())return;
  if(!crop?.size||!(scan?SnoteRegistrationCrop.masked(crop):SnoteRegistrationCrop.approved(crop))){zc77Busy=false;zc77Progress(0,'',false);zc77UpdateNext();$('zc-auto-reg-status').textContent='선택 영역을 전송하지 않았습니다. 차량 정보를 직접 입력해 주세요.';return;}
  timeout=setTimeout(()=>ctrl.abort(),60000);
  const fields=await snote334RecognizeVisionFields(crop,active,ctrl.signal,(percent,copy)=>zc77Progress(percent,copy),true);if(!active()||!fields)return;let found=0;
  let fragments,restoredVin=false;
  if(scan?.identifiers&&(!fields.plate||!fields.vin)&&(fields.taxEvidence||fields.model||fields.registrationFormat||fields.manufactureYearMonth)){
   const local=await scan.identifiers(()=>active()&&!ctrl.signal.aborted,fields.registrationFormat,
     fields.taxEvidence?.conflicts?.length?null:{readVin:true,modelYear:fields.taxEvidence?.modelYear});
   fragments=local.vinFragments;
   restoredVin=!!(!fields.vin&&local.restoredVin&&local.vin);
   if(!active())return;
   for(const key of ['plate','vin'])if(!fields[key]&&local[key])fields[key]=local[key];
  }
  const info=await window.SnoteRegistrationCatalog?.enrich({...fields.taxEvidence,
    model:fields.taxEvidence?.model||fields.model,registrationFormat:fields.taxEvidence?.registrationFormat||fields.registrationFormat});
  if(!active())return;
  const evidence=info?.data||fields.taxEvidence;
  if(info&&evidence&&!restoredVin){
    const printed=window.SnoteRegistrationCatalog?.printedModelYear?.(evidence,fields.vin);
    if(printed){evidence.modelYear=printed;info.derived.modelYear='등록증 연도와 차대번호 10번째 문자 대조';}
  }
  if(fields.taxEvidence)fields.year=evidence?.modelYear||'';
  if(evidence?.registrationFormat)fields.registrationFormat=evidence.registrationFormat;
  if(evidence?.model)fields.model=evidence.model;
  if(evidence?.manufactureYearMonth)fields.manufactureYearMonth=evidence.manufactureYearMonth;
  else if(evidence?.conflicts?.some(k=>k==='manufactureYear'||k==='manufactureYearMonth'))fields.manufactureYearMonth='';
  if(evidence?.conflicts?.includes('registrationFormat'))fields.registrationFormat='';
  if(evidence?.conflicts?.includes('model'))fields.model='';
  const cross=info&&!zc77Touched.size&&revision===snote201FormatRevision&&
    snoteRegistrationCrossCheck({...fields,manufacturer:evidence?.manufacturer,conflicts:evidence?.conflicts},fragments);
  if(cross){
    info.cross=cross;
    if(!cross.blocked)Object.assign(fields,cross.fill);
  }
  if(restoredVin&&info&&!cross?.blocked)info.cross={...cross,fill:{...cross?.fill,vin:fields.vin}};
  zc77Progress(90,'Google OCR 결과 검증');
  for(const k of zc77Fields){
    const v=k==='model'?zc77Sanitize(k,fields[k]):String(fields[k]||'').trim();
    if(v&&zc77Valid(k,v)){zc77SetField(k,v,k==='vin'&&restoredVin?'글자 복원 후보 · 원본 대조 필수':cross?.fill?.[k]?'기존 차량 대조':'Google Vision · 원본 대조 필수','review');found++;}
    else zc77SetField(k,'','','bad');
  }
  window.SnoteRegistrationTaxReview?.populate(evidence,fields.payloadZeroCandidate,info?.derived);
  await snote201CheckWizardFormat(file,()=>active()&&!ctrl.signal.aborted,revision,info);
  if(!active())return;
  zc77Busy=false;zc77UpdateNext();
  zc77Progress(100,'자동차 등록증 판독 완료');
  snote200MarkOCR('google','Google Vision 기본 등록란 '+found+'/'+zc77Fields.length+'개 인식. 형식과 차량번호·차대번호를 등록증과 대조하세요.');
  if(cross)$('zc-auto-reg-status').textContent+=' '+cross.note;
  else if(restoredVin)$('zc-auto-reg-status').textContent+=' 차대번호 복원 후보 · 원본과 대조하세요.';
  else if(!evidence?.conflicts?.length&&fields.vin){
    const pattern=snoteRegistrationPattern(fields);
    if(pattern)$('zc-auto-reg-status').textContent+=' '+pattern;
  }
  // Keep completed progress visible on the fallback path.
 }catch(error){
  if(!active())return;
  zc77Busy=false;
  const why=error?.name==='AbortError'?'Google OCR 응답 제한시간 초과':String(error?.message||'OCR 서버 연결 실패').slice(0,220);
  return useLocal('Google Vision 연결 실패: '+why);
 }finally{clearTimeout(timeout);if(zc77GoogleAbort===ctrl)zc77GoogleAbort=null;if(active())zc77Busy=false;}
};

/* Match a recognized vehicle name against existing make/model taxonomy.
   Never fabricate a category; leave original drop-down choices visible if uncertain. */
function snote201Canon(value){return String(value||'').normalize('NFKC').toUpperCase().replace(/[^가-힣A-Z0-9]/g,'')}
function snote201BestCatalog(raw){
 const rows=domesticTaxonomy().filter(r=>r.make&&r.group&&r.model);
 const name=snote201Canon(raw);if(name.length<2||!rows.length)return null;
 const classified=window.SnoteRegistrationCatalog?.classify(raw);
 if(classified){
  if(!classified.group)return null;
  const {make,group}=classified;
  const generations=new Set(rows.filter(r=>r.make===make&&r.group===group&&snote201Canon(r.model).length>=3&&name.includes(snote201Canon(r.model))).map(r=>r.model));
  return {make,group,generation:generations.size===1?[...generations][0]:'',grade:''};
 }
 const aliases=[['메르세데스벤츠',['벤츠','MERCEDESBENZ','MERCEDES']],['BMW',['비엠더블유']],['KG모빌리티',['쌍용','쌍용자동차','KGM']],['한국GM',['쉐보레','CHEVROLET']]];
 const makeNames=[...new Set(rows.map(r=>r.make))].filter(Boolean);
 function brandMatch(make){
  const m=snote201Canon(make);
  const variants=[m,...(aliases.find(x=>snote201Canon(x[0])===m)?.[1]||[]).map(snote201Canon)];
  return variants.some(a=>a.length>=2&&name.startsWith(a));
 }
 const detectedMakes=makeNames.filter(brandMatch);
 let candidates=[];
 for(const r of rows){
  const group=snote201Canon(r.group),gen=snote201Canon(r.model),makeMatched=detectedMakes.includes(r.make);
  if(detectedMakes.length&&!makeMatched)continue;
  if(group.length<2||!name.includes(group))continue;
  if(group.length<=2&&!new RegExp('(^|[^A-Z0-9])'+r.group.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'($|[^A-Z0-9])','i').test(raw)&&!makeMatched)continue;
  const exactGen=gen.length>=3&&name.includes(gen);
  candidates.push({r,makeMatched,exactGen,score:(makeMatched?1000:0)+group.length*10+(exactGen?80+gen.length:0)});
 }
 candidates.sort((a,b)=>b.score-a.score);
 const first=candidates[0];if(!first)return null;
 if(candidates[1]&&candidates[1].score===first.score&&
    (candidates[1].r.make!==first.r.make||candidates[1].r.group!==first.r.group))return null;
 const groupRows=candidates.filter(c=>c.r.make===first.r.make&&c.r.group===first.r.group);
 const generations=[...new Set(groupRows.filter(c=>c.exactGen).map(c=>c.r.model))];
 return {make:first.r.make,group:first.r.group,generation:generations.length===1?generations[0]:'',grade:''};
}
function snote201ApplyCatalogMatch(raw,check){
 const match=check?.blocked?null:check?.family||snote201BestCatalog(raw),info=$('snote201-model-match-hint');
 if(info){info.style.display='block';info.textContent='등록증 인식 차명: '+(raw||'(인식되지 않음)')+' · '+(match?'제조사·차명 목록을 자동 대조했습니다. 등급/트림을 확인해 주세요.':'일치하는 차종을 확정하지 못했습니다. 기존 목록에서 제조사·차명·등급을 직접 선택해 주세요.');}
 if(info&&check?.note)info.textContent+=' '+check.note;
 if(!match||['make','group','generation','grade'].some(k=>$('new-'+k).value))return false;
 const make=$('new-make');if(![...make.options].some(o=>o.value===match.make))return false;
 make.value=match.make;fillVehicleSelect('group');
 const group=$('new-group');if(![...group.options].some(o=>o.value===match.group))return false;
 group.value=match.group;fillVehicleSelect('model');
 if(!check?.family&&match.generation){const gen=$('new-generation');if([...gen.options].some(o=>o.value===match.generation)){gen.value=match.generation;fillVehicleSelect('grade');}}
 syncVehicleCatalog();return true;
}
async function continueAutoRegistration(){
 if($('zc-auto-reg-overlay').hidden||window.snoteDrawerMotion?.pending($('zc-auto-reg-overlay')))return;
 if(!zcAutoRegFile){toast('자동차 등록증 사진을 먼저 업로드해주세요.');return}
 if(isAccountant())return;
 if(zc77Busy){toast('이미지 분석이 끝난 후 이동해 주세요.');return}
 const duplicateActor=currentUser,duplicateFile=zcAutoRegFile,duplicateSerial=zc77OcrSerial;
 if(window.snoteRegistrationDuplicateBridge?.snapshot()?.count&&!window.SnoteRegistrationDuplicate)return toast('중복 차량의 등록증 저장 화면을 불러오지 못했습니다. 새로고침한 뒤 다시 시도해 주세요.');
 if(await window.SnoteRegistrationDuplicate?.check({repeat:true}))return;
 if(currentUser!==duplicateActor||zcAutoRegFile!==duplicateFile||zc77OcrSerial!==duplicateSerial||$('zc-auto-reg-overlay').hidden||window.snoteDrawerMotion?.pending($('zc-auto-reg-overlay'))||zc77Busy||!zcAutoRegFile||isAccountant())return;
 if(snotePurchaseRegistrationAttempt?.staged&&!snotePurchaseRegistrationAttempt.completed&&snotePurchaseAttemptCurrent(snotePurchaseRegistrationAttempt)){toast('이전 차량의 저장 확인을 마친 뒤 새 차량을 등록해 주세요.');return;}
 const raw={};for(const k of zc77Fields)raw[k]=($('zc-auto-reg-'+k)?.value||'').trim();
 const plate=zc77Valid('plate',raw.plate)?raw.plate:'';
 const model=raw.model;
 const year=zc77Valid('year',raw.year)?raw.year:'';
 const vin=zc77Valid('vin',raw.vin)?raw.vin.toUpperCase():'';
 const registrationFormat=zc77Valid('registrationFormat',raw.registrationFormat)?snote334RegistrationFormat(raw.registrationFormat):'';
 const manufactureYearMonth=zc77Valid('manufactureYearMonth',raw.manufactureYearMonth)?snote346ManufactureYearMonth(raw.manufactureYearMonth):'';
 if(window.SnoteRegistrationTaxReview?.confirmed?.()===false)return toast('등록증의 상충 항목과 제작연도를 직접 확인해 주세요.');
 const taxEvidence=window.SnoteRegistrationTaxReview?.read();
 const actor=currentUser,targetRoute=route,registration=snote220RegistrationSession,file=zcAutoRegFile;
 const closing=closeAutoRegistration({animate:true}),serial=zc77OcrSerial;
 if(!await closing||currentUser!==actor||route!==targetRoute||snote220RegistrationSession!==registration||zc77OcrSerial!==serial||isAccountant())return;
 if(await openAdd()===false||currentUser!==actor||route!==targetRoute)return;
 window.SnotePurchaseDocument?.offer(file,!!snote201FormatChecks.get(file)?.assisted);
 if(plate)$('new-plate').value=plate;
 if(year){$('new-year').value=year;newYearTouched=true}
 if(vin)$('new-vin').value=vin;
 if(registrationFormat)$('new-registration-format').value=registrationFormat;
 if(manufactureYearMonth)$('new-manufacture-year-month').value=manufactureYearMonth;
 const matched=snote201ApplyCatalogMatch(model,snote201WizardCheck(file,raw));
 if(taxEvidence)window.SnotePurchaseTax?.prefill(taxEvidence);
 if(!plate)toast('등록증 번호가 미인식되었습니다. 차량번호를 직접 입력해 주세요.');
 else if(!matched)toast('차종이 일치하지 않아 선택창을 유지했습니다. 제조사·차명·등급을 직접 선택해 주세요.');
 else toast('차종 목록을 대조했습니다. 등급·트림과 입력 정보를 검토한 뒤 등록해 주세요.');
}

function zcAttachAutoRegistration(carId,ownerId){
 const file=zcAutoRegPendingFile;zcAutoRegPendingFile=null;
 if(!file)return;
 if(!fileDB){toast('차량은 등록했지만 등록증 이미지 저장은 사용할 수 없습니다. 차량 상세에서 다시 첨부해주세요.');return}
 const row={id:'image-auto-'+Date.now()+'-'+Math.random().toString(36).slice(2,8),carId,ownerId,group:'registration',filename:file.name,createdAt:Date.now(),blob:file};
 updateDB([row]).then(()=>refreshMedia()).catch(()=>toast('차량 등록은 완료되었으나 등록증 사진 저장이 실패했습니다. 상세 화면에서 다시 첨부해주세요.'));
}
document.addEventListener('keydown',event=>{if(window.SnoteMessages?.active())return;
 if(event.key!=='Escape')return;
 if(!$('zc-dashboard-gate').hidden){event.preventDefault();closeDashboardGate()}
 else if(!$('zc-auto-reg-overlay').hidden){event.preventDefault();closeAutoRegistration({animate:true})}
});

let snoteRouteLoadFeedback=null;
function snoteClearRouteLoadFeedback(){const element=$('snote-route-load-status');if(element){element.hidden=true;element.removeAttribute('data-state');const retry=element.querySelector('[data-route-load-retry]');if(retry){retry.onclick=null;retry.hidden=true;}}snoteRouteLoadFeedback=null;}
function snoteShowRouteLoadFeedback(state,current,retry){if(current()!==true)return;let element=$('snote-route-load-status');if(!element){element=document.createElement('aside');element.id='snote-route-load-status';element.hidden=true;element.setAttribute('role','status');element.setAttribute('aria-live','polite');const message=document.createElement('span'),button=document.createElement('button');message.dataset.routeLoadMessage='';button.type='button';button.dataset.routeLoadRetry='';button.textContent='다시 시도';element.append(message,button);document.body.append(element);}element.dataset.state=state;element.hidden=false;element.querySelector('[data-route-load-message]').textContent=state==='error'?'메뉴 화면을 불러오지 못했습니다. 다시 시도해 주세요.':'메뉴 화면을 준비하고 있습니다.';const button=element.querySelector('[data-route-load-retry]');button.hidden=state!=='error';button.onclick=state==='error'?()=>{if(current()===true)retry();}:null;snoteRouteLoadFeedback={current};}
function snotePrepareWorkspaceFeatures(next,options,prepared,navigation){const actor=currentUser,role=actor?.role,page=route,scopeKey=snotePurchaseContext()?.key||'',current=()=>navigation===snote253NavigationRequest&&currentUser===actor&&actor?.role===role&&route===page&&(snotePurchaseContext()?.key||'')===scopeKey,retry=()=>navigate(next,{...options},prepared);snoteShowRouteLoadFeedback('loading',current,retry);return Promise.resolve().then(()=>{if(!current())return false;if(typeof window.SnoteRouteFeatures?.prepare!=='function')throw Error('ROUTE_FEATURE_LOADER_UNAVAILABLE');return window.SnoteRouteFeatures.prepare(next,{role,isCurrent:current,onState:state=>{if(!current())return;if(state.status==='ready')snoteClearRouteLoadFeedback();else if(state.status==='error')snoteShowRouteLoadFeedback('error',current,retry);else if(state.status==='loading')snoteShowRouteLoadFeedback('loading',current,retry);}});}).then(ok=>{if(ok!==true||!current())return false;return navigate(next,options,prepared);}).catch(()=>{if(current())snoteShowRouteLoadFeedback('error',current,retry);return false;});}
window.snoteRouteFeedback=Object.freeze({clear:snoteClearRouteLoadFeedback});
let snote253NavigationRequest=0;
window.addEventListener('snote:auth-reset',()=>{++snote253NavigationRequest;snoteClearRouteLoadFeedback();snoteListWorkflowCaptured=null;window.SnoteVehicleListWorkflow?.reset?.();});
function navigate(next,options={},prepared=false){if(Object.hasOwn(snote240LegacyInformationTabs,next)){options={...options,informationTab:snote240LegacyInformationTabs[next]};next='acctInfo';}window.snoteCloseCalculator?.();if(next!=='finance')window.snoteCloseFinanceDetail?.();if(!snotePageAllowed(next)){if(currentUser)toast('해당 메뉴에 접근할 권한이 없습니다.');return false;}const navigation=++snote253NavigationRequest;snoteClearRouteLoadFeedback();const financeLocked=snoteFinanceLocked(next);if(financeLocked&&next!=='dashboard'){openDashboardGate(false,next);return;}if(!financeLocked&&window.SnoteRouteFeatures?.ready?.(next,{role:currentUser?.role})!==true)return snotePrepareWorkspaceFeatures(next,options,prepared,navigation);if((next!==route||next==='acctInfo'&&snote240InformationTabs.includes(options.informationTab)&&options.informationTab!==snote240InformationTab)&&!prepared){const actor=currentUser,page=route,current=()=>navigation===snote253NavigationRequest&&currentUser===actor&&route===page;const result=snotePrepareRouteChange(current);if(result&&typeof result.then==='function')return result.then(ok=>ok===true&&current()?navigate(next,options,true):false);if(result!==true)return false;}const invitePane=$('zc86-invite-area'),inviteHome=$('zc86-admin-tools');if(invitePane&&inviteHome&&invitePane.parentElement!==inviteHome){inviteHome.appendChild(invitePane);invitePane.hidden=true;}if(snoteFinanceLocked(next)&&next!=='dashboard'){openDashboardGate(false,next);return;}if(document.body.classList.contains('mobile-drawer-visible'))closeMobileDrawer();document.body.classList.toggle('accountant-mode',isAccountant());if((['inventoryFinance','prestock','monthly','acctFinance'].includes(next)&&!isFinanceManager())||(next==='settings'&&isAccountant())||(next==='users'&&isAccountant())){toast('해당 메뉴에 접근할 권한이 없습니다.');return}zcDashboardUnlocked=!isAccountant()&&['finance','dashboard'].includes(next)&&snoteFinanceLockEnabled()&&zcDashboardGateGranted;snoteHomeDashboardGrantKey=next==='dashboard'&&zcDashboardUnlocked?snotePurchaseContext()?.key||null:null;if(isAccountant()&&next!==route)$('accountant-dealer-filter').value='all';if(next==='companyBuy'&&route!=='companyBuy'){$('accountant-dealer-filter').value='all';window.snoteResetCompanyPurchase?.();}if(next==='sell'&&route!=='sell')snote226ResetSalesMonth();const routeTransition=next!==route&&!(next==='dashboard'&&options.initialWorkspace===true)?window.SnoteRouteTransition?.begin({page:next,root:document.querySelector('#snote-app main.content')}):null;window.snoteWorkPriorityFilter?.navigationCommitted?.(next);route=next;if(next==='acctInfo'&&snote240InformationTabs.includes(options.informationTab)){snote240InformationTab=options.informationTab;snote240InformationPreparedTab=prepared?snote240InformationTab:null;}snoteRenderSettingsSections();snote239RenderAccountantTabs();let p=pages[next];$('breadcrumb').textContent=next==='recycle'?'설정 > 휴지통':isAccountant()&&next==='finance'?'매입금액 현황':snote239PageLabel(next);$('eyebrow').textContent=p.eyebrow;$('screen-title').textContent=['settings','recycle'].includes(next)?'설정':isAccountant()?({contractOffice:'양식지',contractArchive:'차량서류',buy:'차량 매입 관리',sell:'전체 딜러 판매 완료',finance:'매입금액 현황',inventoryFinance:'재고금융 관리',prestock:'선재고 관리',settings:'설정',monthly:'운영 정산'}[next]||p.head):p.head;$('screen-sub').textContent=isSnoteAdmin()&&next==='settings'?'직원 이름·상사명과 재고금융 설정을 관리합니다.':isAccountant()?(next==='monthly'?'딜러별 입금과 운영 수익·지출을 정리합니다.':next==='prestock'?'선재고 지급·상환 거래 내역과 현재 잔액을 확인합니다.':next==='inventoryFinance'?'모든 딜러의 재고대출금과 금융사별 현황을 한곳에서 관리합니다.':'모든 딜러의 차량과 매입·판매 정보를 한곳에서 관리합니다.'):p.sub;if(['buy','companyBuy','recycle','contractOffice','contractArchive','vehicleInspection'].includes(next)||next==='settings'&&!isSnoteAdmin())$('screen-sub').textContent='';if(snote239AccountantPage(next))$('screen-sub').textContent='';if(['dealerForms','companyListings'].includes(next))$('screen-sub').textContent=p.sub;$('screen-sub').hidden=!$('screen-sub').textContent;$('vehicle-inspection-screen').hidden=next!=='vehicleInspection';window.SnoteInspectionRoute?.refresh();$('monthly-screen').style.display=next==='monthly'?'block':'none';$('monthly-screen').setAttribute('aria-label',isAccountant()?'운영 정산 결산표':'월정산 결산표');$('monthly-ledger-frame').title=isAccountant()?'S-NOTE 운영 정산 결산표':'S-NOTE 월정산 결산표';$('list-screen').style.display=['buy','companyBuy','sell'].includes(next)?'block':'none';$('alt-screen').style.display=(['finance','inventoryFinance','prestock','users','dealerForms','companyListings','dealerLookup','settings','acctFinance','recycle','contractOffice','contractArchive'].includes(next)||snote239AccountantPage(next))?'block':'none';$('dealer-finance-overview').style.display=next==='finance'&&!isAccountant()?'block':'none';$('stats').style.display=next==='finance'&&!isAccountant()?'grid':'none';$('dashboard-analytics').style.display=next==='finance'&&!isAccountant()?'block':'none';$('main-add').style.display='none';$('zc80-buy-scan').hidden=next!=='buy'||isAccountant();$('snote92-buy-manual').hidden=!['buy','sell'].includes(next)||isAccountant();snote211RegistrationButton(next);renderAccountantBar();if(['buy','companyBuy','sell'].includes(next)){$('list-title').textContent=next==='sell'?'판매 차량':next==='buy'?'매입 차량':next==='companyBuy'?'상사 매입 차량 목록':'재고 차량 목록';$('list-desc').textContent=next==='sell'?'':isPurchaseListRoute(next)?'':'판매중 차량만 표시합니다. 상태를 판매완료로 변경하면 판매 완료 페이지로 이동합니다.';$('list-desc').hidden=!$('list-desc').textContent;$('list-filter').value=next==='sell'?'판매완료':'all';$('list-filter').style.display=['sell','buy','companyBuy'].includes(next)?'none':'';$('list-query').value=''}if((['finance','inventoryFinance','prestock','users','dealerForms','companyListings','dealerLookup','settings','acctFinance','recycle','contractOffice','contractArchive'].includes(next)||snote239AccountantPage(next)))buildAlt();buildMenus();renderCars();const accBar=$('accountant-bar');if(accBar)accBar.hidden=!isFinanceManager()||(['inventoryFinance','prestock','recycle','dashboard','contractOffice','contractArchive','dealerForms','companyListings','vehicleInspection','monthly'].includes(next)||snote239AccountantPage(next))||next==='buy'&&!isAccountant()||next==='finance'&&!isAccountant();if(options.history!=='none')snoteWriteWorkspaceHistory(next,options.history||'push');window.snoteMonthlyWorkbookRefresh?.();window.scrollTo({top:0,behavior:'instant'});window.dispatchEvent(new CustomEvent('snote:route-changed',{detail:{page:next}}));window.SnoteRouteTransition?.settle(routeTransition);return true}
let snotePurchaseRegistrationAttempt=null,snotePurchaseCloseTask=null;
function snotePurchaseAttemptCurrent(attempt){
 return !!attempt&&currentUser===attempt.actor&&(!attempt.cloud||window.snoteVehicleTaxonomyBridge?.context()?.key===attempt.cloudContext?.key)&&
  (!attempt.staged||cars.filter(row=>row.id===attempt.row.id&&row.ownerId===attempt.actor.username).length===1);
}
function snote211RegistrationButton(page=route){
 const update=()=>{if(route!==page)return;const button=$('snote92-buy-manual');if(!button)return;const sale=page==='sell';button.dataset.registrationMode=sale?'sale':'purchase';const label=sale?'판매등록':matchMedia('(max-width:760px)').matches&&page==='buy'?'+ 차량 등록':'신규 등록';button.setAttribute('aria-label',label);button.title=label;button.dataset.tooltip=label;let text=button.querySelector('.snote-sale-registration-label');if(sale&&!text){text=document.createElement('span');text.className='snote-sale-registration-label';text.textContent='판매등록';button.append(text);}else if(!sale)text?.remove();};
 update();requestAnimationFrame(update);
}
function openAdd(options={}){
 const registrationMode=options?.mode==='sale'?'sale':options?.mode==='purchase'?'purchase':route==='sell'?'sale':'purchase';
 if(!snote2184CatalogReady){
  const valid=snote253MessageCurrent(),intent=++snote2184AddIntent,session=snote220RegistrationSession,scope=window.snoteVehicleTaxonomyBridge?.context()?.key;
  const openingPage=route,current=()=>route===openingPage&&intent===snote2184AddIntent&&session===snote220RegistrationSession&&valid()&&window.snoteVehicleTaxonomyBridge?.context()?.key===scope,actor=currentUser;if(!actor||isAccountant())return false;
  return snote2184EnsureCatalog().then(()=>current()?openAdd({mode:registrationMode}):false).catch(()=>{if(current())toast('차량정보 목록을 불러오지 못했습니다. 다시 시도해 주세요.');return false;});
 }
 const root=$('overlay');if(!currentUser||isAccountant()){toast(isAccountant()?'경리 화면에서는 각 딜러가 등록한 차량을 관리합니다.':'로그인 후 차량을 등록해 주세요.');return false;}
 window.snoteDrawerMotion?.cancel(root);window.SnotePurchaseRegistration?.cancelClose();snotePurchaseCloseTask=null;
 const session=++snote220RegistrationSession,attempt=snotePurchaseRegistrationAttempt;
 if(attempt?.staged&&!attempt.completed&&snotePurchaseAttemptCurrent(attempt)){
  attempt.session=session;zcAutoRegPendingFile=attempt.attachment||null;root.classList.add('open');
  window.SnotePurchaseRegistration?.start({pending:true,mode:attempt.mode||'purchase'});window.SnotePurchaseRegistration?.setSaving(!!attempt.inflight,{pending:true});updateAddSummary();return false;
 }
 snotePurchaseRegistrationAttempt=null;
 zcAutoRegPendingFile=null;
 const form=root.querySelector('form');form.reset();window.SnotePurchaseRegistration?.reset();
 const saveButton=form.querySelector('[type="submit"]');if(saveButton)saveButton.disabled=false;
 void snote220RefreshTaxonomy().catch(()=>{});delete root.dataset.snoteHistoryDirty;$('snote201-model-match-hint')?.remove();root.classList.add('open');
 newYearTouched=false;delete $('new-model').dataset.snote98OcrFallback;
 SNOTE98_FIELDS.forEach(field=>{$('snote98-'+field+'-input').value='';});fillVehicleSelect('make');setupColorSelect('new');
 const hint=document.createElement('div');hint.id='snote201-model-match-hint';$('new-visual-preview')?.before(hint);
 $('new-year').value='';$('new-registration-format').value='';$('new-manufacture-year-month').value='';$('new-purchase-date').value=registrationMode==='sale'?todayLocal():snotePurchaseDay();$('new-km').value='';renderRepairRows('new',[]);root.scrollLeft=0;
 window.SnotePurchaseRegistration?.start({mode:registrationMode});$('new-make').focus({preventScroll:true});updateNewCarPreview();updateAddSummary();return true;
}
function closeAdd({animate=false}={}){
 const root=$('overlay'),pending=snotePurchaseCloseTask||window.SnotePurchaseRegistration?.pendingClose?.()||window.snoteDrawerMotion?.pending(root);if(animate&&pending)return pending;
 window.SnotePurchaseDocument?.stop();
 zcAutoRegPendingFile=null;
 const actor=currentUser,session=++snote220RegistrationSession;
 const valid=()=>currentUser===actor&&session===snote220RegistrationSession&&root.classList.contains('open');
 const finish=()=>{root.classList.remove('open');zcAutoRegPendingFile=null;return true;};
 if(animate&&root.classList.contains('open')&&window.SnotePurchaseRegistration?.close){
  const task=Promise.resolve(window.SnotePurchaseRegistration.close(finish,valid));snotePurchaseCloseTask=task;
  const clear=()=>{if(snotePurchaseCloseTask===task)snotePurchaseCloseTask=null;};task.then(clear,clear);return task;
 }
 if(animate&&root.classList.contains('open')&&window.snoteDrawerMotion)return window.snoteDrawerMotion.close(root,finish,valid);
 window.SnotePurchaseRegistration?.cancelClose();window.snoteDrawerMotion?.cancel(root);return finish();
}
async function saveCar(e){
 e.preventDefault();if(!currentUser||isAccountant()){toast('딜러 계정에서 차량을 등록해주세요.');return;}
 const form=e.target,button=form.querySelector('[type="submit"]');if(button?.disabled)return;
 const registrationSession=snote220RegistrationSession,actor=currentUser;
 let attempt=snotePurchaseRegistrationAttempt;
 if(attempt&&!snotePurchaseAttemptCurrent(attempt))attempt=snotePurchaseRegistrationAttempt=null;
 if(attempt?.inflight)return;
 try{
  if(!attempt?.staged){
   if(window.SnotePurchaseRegistration?.validateAll&&!window.SnotePurchaseRegistration.validateAll())return;
   const ocr=snote98UsingOcrTitle(),make=snote98Choice('make'),group=snote98Choice('group'),generation=snote98Choice('generation'),grade=snote98Choice('grade');
   const selectedCatalog=snote282GradeRecord('new'),subgrade=selectedCatalog?.subgrade||'';
   const model=ocr?$('new-model').value.trim():[make,generation||group,catalogTrim({grade,subgrade})].filter(Boolean).join(' ').trim();
   if(!make||(!group&&!ocr)||!model)throw Error('제조사와 차명을 입력해주세요.');
   const buyRaw=$('new-buy').value.trim(),sellRaw=$('new-sell').value.trim(),buy=readDetailMoney(buyRaw),sell=readDetailMoney(sellRaw);
   if(!buyRaw)throw Error('매입가를 입력해주세요.');
   if(!Number.isSafeInteger(buy)||!Number.isSafeInteger(sell)||buy<0||sell<0||buy>1000000000000||sell>1000000000000)throw Error('금액은 원 단위 정수로 입력해주세요.');
   const plate=$('new-plate').value.trim(),yearRaw=$('new-year').value.trim(),year=yearRaw===''?null:Number(yearRaw);
   const registrationFormat=snote334RegistrationFormat($('new-registration-format')?.value||'');
   const manufactureYearMonth=snote346ManufactureYearMonth($('new-manufacture-year-month')?.value||'');
   if(year!==null&&(!Number.isInteger(year)||year<1970||year>2035))throw Error('연식을 확인해주세요.');
   if(plate&&cars.some(car=>car.plate===plate))throw Error('이미 등록된 차량번호입니다.');
   const kmRaw=$('new-km').value.trim(),km=parseMileage(kmRaw),color=$('new-color').value,purchaseAt=$('new-purchase-date').value;
   if(!Number.isInteger(km)||km<0||km>9999999)throw Error('주행거리를 올바르게 입력해주세요.');
   if(purchaseAt&&!SnoteSaleValidation.date(purchaseAt))throw Error('매입 날짜를 확인해주세요.');
   const mode=window.SnotePurchaseRegistration?.mode?.()==='sale'?'sale':'purchase';
   const {draft,saleIncomeItems}=snoteNewCarFinancialDraft(),cloud=!!window.snoteVehicleTaxonomyBridge?.hasSession(),cloudContext=window.snoteVehicleTaxonomyBridge?.context();
   if(mode==='purchase'){
    const snapshot=window.SnotePurchaseTax.read();
    if(snapshot)draft.inventoryAcquisitionTax=snapshot;
    const dates=window.SnotePurchaseTax.dates?.();
    if(dates)draft.registrationDates=dates;
    const facts=window.SnotePurchaseDocument?.facts({forSave:true});
    if(facts)draft.registrationEvidence=facts;
   }
   if(cloud&&!cloudContext)throw Error('서버 연결을 확인한 뒤 차량을 등록해 주세요.');
   const id='vehicle-'+actor.username+'-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
   const row={...draft,id,ownerId:actor.username,model,make,group,generation,grade,subgrade,taxonomyCatalogRef:!ocr&&selectedCatalog?.researchId?window.SnoteVehicleCatalog.reference(selectedCatalog):null,plate,registrationFormat,manufactureYearMonth,year,vin:($('new-vin')?.value||'').trim().toUpperCase(),buy,sell,km:kmRaw?formatKm(km):'',color,purchaseAt,emoji:'🚘'};
   if(mode==='sale'){SnoteSaleValidation.validate(row);if(!globalThis.SnoteSaleRegistrationModel)throw Error('판매 정산 기능을 불러오지 못했습니다. 다시 시도해 주세요.');row.saleRegistrationIncome=SnoteSaleRegistrationModel.create(row,saleIncomeItems);}
   const catalogEligible=!ocr&&!!generation&&SNOTE98_FIELDS.some(field=>snote98RawChoice(field)==='__manual__');
   const observe=cloud&&mode==='purchase'?window.SnotePurchaseDocument?.prepareObservation?.(row):null;
   attempt=snotePurchaseRegistrationAttempt={row,mode,actor,cloud,cloudContext,catalogEligible,observe,staged:false,inflight:false,completed:false,session:registrationSession,attachment:zcAutoRegPendingFile};
  }
  attempt.session=registrationSession;attempt.inflight=true;
  if(button)button.disabled=true;window.SnotePurchaseRegistration?.setSaving(true,{pending:attempt.staged});
  const current=()=>snotePurchaseAttemptCurrent(attempt)&&registrationSession===snote220RegistrationSession&&$('overlay').classList.contains('open');
  const assertCurrent=()=>{if(!current())throw Object.assign(Error('로그인 또는 등록 화면이 변경되었습니다.'),{code:'CONTEXT_CHANGED'});};
  if(!attempt.staged){
   if(attempt.cloud&&attempt.catalogEligible){
    try{await snote220EnsureTaxonomyUI();assertCurrent();window.snotePrepareVehicleTaxonomyCar(attempt.row);}
    catch(error){if(error.code==='CONTEXT_CHANGED')throw error;attempt.catalogPreparationFailed=true;}
   }
   assertCurrent();cars.unshift(attempt.row);
   if(!persistCars(actor.username)){cars=cars.filter(car=>car.id!==attempt.row.id);throw Error('차량 정보를 저장하지 못했습니다. 다시 시도해주세요.');}
   attempt.staged=true;
  }
  // A failed or lost ACK keeps this exact row locked for a duplicate-free retry.
  let catalogSaved=true,vehicleSaved=!attempt.cloud;
  if(attempt.catalogEligible&&!attempt.catalogPreparationFailed){
   try{const saved=await snote98SaveTaxonomy({...attempt.row});catalogSaved=saved?.state==='saved'||saved?.state==='local';vehicleSaved=attempt.cloud?saved?.vehicleSaved===true:true;}
   catch(error){catalogSaved=false;if(error.code==='CONTEXT_CHANGED')throw error;console.warn('차종 목록 추가 실패:',error?.code||'request failed');}
  }else if(attempt.cloud){
   await window.snoteVehicleTaxonomyBridge.confirmVehicle(attempt.cloudContext,attempt.row.id);vehicleSaved=true;
  }
  if(attempt.catalogPreparationFailed)catalogSaved=false;
  if(attempt.cloud&&!vehicleSaved){assertCurrent();await window.snoteVehicleTaxonomyBridge.confirmVehicle(attempt.cloudContext,attempt.row.id);vehicleSaved=true;}
  assertCurrent();
  if(!vehicleSaved)throw Error('차량의 서버 저장을 확인하지 못했습니다. 완료 버튼으로 다시 확인해 주세요.');
  attempt.vehicleSaved=true;
  if(attempt.observe){void attempt.observe();attempt.observe=null;}
  if(attempt.cloud&&attempt.mode==='purchase'&&attempt.row.registrationFormat&&attempt.row.registrationEvidence&&
      window.SnotePurchaseDocument?.independent?.(attempt.row)){
   // The confirmed server row can correct a scan without counting the
   // same vehicle twice. Catalog availability never gates a vehicle save.
   void window.SnoteRegistrationCatalog?.confirmFormat?.(attempt.row,attempt.cloudContext);
  }
  if(attempt.attachment&&!attempt.attachmentQueued){attempt.attachmentQueued=true;zcAutoRegPendingFile=attempt.attachment;zcAttachAutoRegistration(attempt.row.id,actor.username);}
  const closing=closeAdd({animate:true}),closingSession=snote220RegistrationSession;
  const finished=await closing;
  const valid=()=>currentUser===actor&&snote220RegistrationSession===closingSession&&!$('overlay').classList.contains('open')&&(!attempt.cloud||window.snoteVehicleTaxonomyBridge?.context()?.key===attempt.cloudContext?.key);
  if(!finished||!valid())return;
  attempt.completed=true;if(snotePurchaseRegistrationAttempt===attempt)snotePurchaseRegistrationAttempt=null;
  form.reset();window.SnotePurchaseRegistration?.reset();buildStats();
  if(window.SnotePurchaseRegistrationSuccess?.complete)await window.SnotePurchaseRegistrationSuccess.complete({id:attempt.row.id,actor,valid,target:attempt.mode==='sale'?'sell':'buy'});
  else if(valid()){const moved=await navigate(attempt.mode==='sale'?'sell':'buy');if(moved===true&&valid()){if(attempt.mode==='sale')snote226SetSalesMonth(snote226SoldMonth(attempt.row)||'undated');toast('저장 되었습니다.');}}
  if(!catalogSaved&&valid())toast('차량은 저장되었습니다. 차종 목록은 안내의 다시 확인 버튼으로 재시도해 주세요.');
 }catch(error){
  if(currentUser===actor&&registrationSession===snote220RegistrationSession&&$('overlay').classList.contains('open'))toast(error?.message||'차량 등록 실패');
 }finally{
  if(attempt)attempt.inflight=false;
  if(currentUser===actor&&$('overlay').classList.contains('open')&&(!attempt||snotePurchaseRegistrationAttempt===attempt&&attempt.session===snote220RegistrationSession)){
   window.SnotePurchaseRegistration?.setSaving(false,{pending:!!attempt?.staged&&!attempt.completed});if(button)button.disabled=false;
  }
 }
}

// 미디어 구조: { id, carId, group, filename, createdAt, blob }; document buckets are isolated.
let fileDB=null, mediaByCar={}, activeCarId=null, zoomRecordId=null, mediaObjectUrls=[];
let covers={};function loadCovers(){try{if(isAccountant()){covers={};const owners=new Set(cars.map(c=>c.ownerId));for(const owner of owners)Object.assign(covers,JSON.parse(snote201ReadLocal(ZC_COVER_PREFIX+owner,owner,value=>{const map=JSON.parse(value);return !!map&&typeof map==='object'&&!Array.isArray(map);})||'{}')||{});}else covers=JSON.parse(snote201ReadLocal(ZC_COVER_PREFIX+currentUser.username,currentUser.username,value=>{const map=JSON.parse(value);return !!map&&typeof map==='object'&&!Array.isArray(map);})||'{}')||{}}catch(_){covers={}}}
let dbReady,snoteMediaStartupDeferred=false;
function openFileDB(options={migrate:true}){return window.SnoteIdbCompat.open('files',options);}
function carFiles(id){return mediaByCar[id]||[]}
function carPhotos(id){return carFiles(id).filter(x=>x.group==='photos').sort((a,b)=>a.createdAt-b.createdAt)}
function saveCover(){if(isAccountant())return;try{if(isSnoteAdmin()){const c=cars.find(c=>c.id===activeCarId)||cars.find(c=>covers[c.id]);const owner=c?.ownerId||pendingStatusChange?.ownerId;if(!owner)return;const storage=JSON.parse(snote201ReadLocal(ZC_COVER_PREFIX+owner,owner,value=>{const map=JSON.parse(value);return !!map&&typeof map==='object'&&!Array.isArray(map);})||'{}')||{};for(const row of cars.filter(x=>x.ownerId===owner)){if(covers[row.id])storage[row.id]=covers[row.id];else delete storage[row.id]}localStorage.setItem(ZC_COVER_PREFIX+owner,JSON.stringify(storage));}else localStorage.setItem(ZC_COVER_PREFIX+currentUser.username,JSON.stringify(covers))}catch(_){}}
async function refreshMedia(){if(isAccountant()){mediaObjectUrls.forEach(u=>URL.revokeObjectURL(u));mediaObjectUrls=[];mediaByCar={};modelPhotoUrls.forEach(u=>URL.revokeObjectURL(u));modelPhotoUrls=[];modelPhotos=[];renderCars();return;}if(!fileDB)return;if(!currentUser){mediaByCar={};return}const records=await new Promise((resolve,reject)=>{const tx=fileDB.transaction('media','readonly');const r=tx.objectStore('media').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});mediaObjectUrls.forEach(url=>URL.revokeObjectURL(url));mediaObjectUrls=[];mediaByCar={};for(const record of records.filter(r=>currentUser&&(isAccountant()||r.ownerId===currentUser.username))){record.url=URL.createObjectURL(record.blob);mediaObjectUrls.push(record.url);(mediaByCar[record.carId]||(mediaByCar[record.carId]=[])).push(record)}renderCars();if(activeCarId)renderVehicle()}
function updateDB(records,removeIds=[]){return new Promise((resolve,reject)=>{if(!fileDB){reject(new Error('현재 브라우저에서 이미지 저장 기능을 사용할 수 없습니다.'));return}const tx=fileDB.transaction('media','readwrite'),store=tx.objectStore('media');for(const id of removeIds)store.delete(id);for(const record of records)store.put(record);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error('저장 중 오류'));tx.onabort=()=>reject(tx.error||new Error('저장이 취소되었습니다.'))})}

// A customer quotation is a new, isolated draft. No purchase-cost or saved
// quotation field is the target of this calculation.
let quoteCarId=null;
let quoteVehiclePrice=0;
function snoteStartQuoteTransfer(car,identity){
 const ui=globalThis.SnoteQuoteTransferUI;
 const id=quoteCarId,actor=currentUser;
 if(!ui){updateQuoteTotals();return;}
 void ui.start({car,identity,saleWon:quoteVehiclePrice,onChange(){
  if(actor!==currentUser||quoteCarId!==id)return;
  updateQuoteTotals();
  globalThis.SnoteDocumentViewport?.refresh?.();
 }}).catch(()=>{if(actor===currentUser&&quoteCarId===id)updateQuoteTotals();});
}
function snoteQuoteBasis(){
 const q=globalThis.SnoteQuoteTransferUI?.snapshot();
 if(!q)return null;
 const {taxWon,bondWon,faceWon,saleWon,manual,estimated,evStatus,versions,tax,bond,cost,eco,basis}=q;
 // The record is separate from the vehicle. Exclude names, contact details,
 // registration identifiers, bank account data and free-form notes.
 return {
  versions,
  sources:{price:q.priceRow,eco:eco.source??null,appliesFrom:eco.effectiveFrom??null,excludedFrom:eco.excludedFrom??null,bond:bond.source??null},
  valuation:q.valuation,
  calculated:{taxWon:estimated.taxWon,bondWon:estimated.bondWon,grossWon:tax.grossWon,discountWon:tax.discountWon,
   baseWon:tax.baseWon,ratePercent:tax.ratePercent,bondFormula:cost.reason,evStatus},
  comparison:{standardWon:q.comparison.assessment.standardWon,standardSource:q.comparison.assessment.standardSource,
   vatWon:q.comparison.assessment.vatWon,taxWon:q.comparison.assessment.taxWon,faceWon:estimated.faceWon,
   bondBaseWon:bond.baseWon,bondRatePercent:bond.ratePercent,bankCostWon:q.comparison.bankCost.costWon},
  final:{saleWon,taxWon,faceWon,bondWon,manual},
  basis:{acquiredOn:basis.acquiredOn,transferDate:basis.transferDate,region:basis.region,category:basis.category,
   use:basis.use,baseSource:tax.baseSource,bankDate:basis.bankDate,
   taxReason:tax.reason,ecoReason:eco.reason,bondReason:bond.reason,costReason:cost.reason}
 };
}
function snoteDownloadQuoteBasis(){
 if(!quoteCarId||!$('quote-overlay').classList.contains('open'))return;
 const record=snoteQuoteBasis();if(!record)return;
 const url=URL.createObjectURL(new Blob([JSON.stringify(record,(_key,value)=>value??null,2)],{type:'application/json'}));
 const a=document.createElement('a');a.href=url;a.download='견적_계산근거.json';
 try{a.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
}
function quoteComma(n){return (Math.round(Number(n)||0)||0).toLocaleString('ko-KR')}
function quoteReadInput(id){return Number(String($(id).value||'').replace(/[^0-9.-]/g,''))||0}
function quoteFormatFields(){for(const id of ['quote-stamp','quote-insurance','quote-platefee','quote-sellingfee','quote-fee']){
 const el=$(id);if(!el)continue;
 const typedNegative=/^[-−]/u.test(el.value.trimStart()),deduction=globalThis.SnoteQuoteCostEditor?.isDeduction?.(id)===true,digits=el.value.replace(/\D/g,'').slice(0,13);
 if(!digits){el.value=typedNegative?'-':'';continue;}
 const amount=Number(digits),negative=typedNegative||deduction&&amount!==0;el.value=(negative?'-':'')+amount.toLocaleString('ko-KR');
}}
function updateQuoteTotals(){
 quoteFormatFields();
 globalThis.SnoteQuoteTransferUI?.syncDeduction?.();
 const q=globalThis.SnoteQuoteTransferUI?.snapshot();
 const amount=q?q.saleWon:quoteVehiclePrice;
 const fees=['quote-stamp','quote-insurance','quote-platefee','quote-sellingfee','quote-fee'].reduce((total,id)=>total+quoteReadInput(id),0);
 // Add only the two quoted lines and fees. Reference amounts stay outside the total.
 const transfer=Number.isSafeInteger(q?.taxWon)&&Number.isSafeInteger(q?.bondWon)?q.taxWon+q.bondWon+fees:null;
 const known=Number.isSafeInteger,display=value=>known(value)?quoteComma(value):'—';
 $('quote-car-price').textContent=display(amount);
 $('quote-transfer-subtotal').textContent=display(transfer);
 $('quote-grand-total').textContent=display(known(amount)&&known(transfer)?amount+transfer:null);
 $('quote-bank-car').textContent=display(amount);
 $('quote-bank-transfer').textContent=display(transfer);
 const ref=$('quote-transfer-reference');
 if(ref)ref.textContent='';
 globalThis.SnoteQuoteCostEditor?.review?.();
}
let snote95DocumentLogoReady=Promise.resolve(false),snote95DocumentLogoRequest=0;
const snote248PrintLogoSelector='.snote-document-brand img,.snote-document-logo img,img.zc-footer-emblem';
function snote248OptionalDocumentLogo(image){return image.matches(snote248PrintLogoSelector);}
function snote248PrintLogoLoaded(image){
 const style=getComputedStyle(image);
 // Mobile editors hide the source A4 paper, while its decoded image is ready
 // for the visible print copy. Only the image's own loader state is relevant.
 return !!image.getAttribute('src')&&!image.hidden&&style.display!=='none'&&image.style.visibility!=='hidden'&&image.complete&&image.naturalWidth>0&&image.naturalHeight>0;
}
async function snote248PreparePrintLogos(task,current,paper,{decode=false}={}){
 const images=[...paper.querySelectorAll(snote248PrintLogoSelector)],decoded=new Map();
 for(const image of images)image.removeAttribute('data-snote-print-logo-unavailable');
 let timer;
 // Logos are optional artwork. Bound their wait independently of required
 // accounts, stamps and signatures; late loads may update the preview only.
 const ready=Promise.resolve(task).catch(()=>false).then(async result=>{
  await Promise.all(images.map(async image=>{
   const source=image.getAttribute('src');if(!source||image.hidden)return;
   try{await image.decode();decoded.set(image,source);}catch{}
  }));
  return !!result;
 });
 let result=false;
 try{result=await Promise.race([ready,new Promise(resolve=>{timer=setTimeout(()=>resolve(false),1200);})]);}
 finally{clearTimeout(timer);}
 if(!current())return false;
 for(const image of images){
  if(!snote248PrintLogoLoaded(image)||decode&&decoded.get(image)!==image.getAttribute('src'))image.setAttribute('data-snote-print-logo-unavailable','');
 }
 return result;
}
function snote248MaskUnavailablePrintLogos(paper){
 for(const image of paper.querySelectorAll(snote248PrintLogoSelector))if(!snote248PrintLogoLoaded(image))image.setAttribute('data-snote-print-logo-unavailable','');
}
window.addEventListener('afterprint',()=>{for(const image of document.querySelectorAll('img[data-snote-print-logo-unavailable]'))image.removeAttribute('data-snote-print-logo-unavailable');});
async function snote231PrepareDocumentBrand(image,current,retryKey){
 const canonical=new URL('assets/snote-brand.png?v=2.231',document.baseURI);
 let source=image.getAttribute('src')||'';
 const valid=()=>current()&&image.isConnected&&image.getAttribute('src')===source;
 if(!valid())return false;
 const candidate=new URL(source||canonical.href,document.baseURI);
 if(candidate.origin!==canonical.origin||candidate.pathname!==canonical.pathname||candidate.searchParams.get('v')!=='2.231'){
  image.style.visibility='hidden';source=canonical.href;image.src=source;
 }
 for(let attempt=0;attempt<2;attempt++){
  if(!valid())return false;
  let timer;
  try{
   await Promise.race([image.decode(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('DOCUMENT_BRAND_TIMEOUT')),6000);})]);
   if(!valid())return false;
   if(!image.complete||!image.naturalWidth||!image.naturalHeight)throw Error('DOCUMENT_BRAND_UNAVAILABLE');
   image.style.removeProperty('visibility');return true;
  }catch{
   if(!valid())return false;
   image.style.visibility='hidden';
   if(attempt===0){const retry=new URL(canonical);retry.searchParams.set('retry',String(retryKey));source=retry.href;image.src=source;}
  }finally{clearTimeout(timer);}
 }
 return false;
}
function snote128DocumentScope(){return {...(window.snoteCompanyAssetScope?.()||{actor:currentUser,companyId:null,userId:null,client:null}),workKey:typeof snoteWorkDocumentContext==='function'?snoteWorkDocumentContext()?.key||'':''};}
function snote128DocumentCurrent(scope){const now=snote128DocumentScope();return ['actor','companyId','userId','client','workKey'].every(key=>scope[key]===now[key]);}
function snote128BindCompanyImage(image,url,kind,alt,fallback=''){
 image.dataset.snoteCompanyAsset=kind;
 const source=url||fallback;
 image.onerror=()=>{if(image.getAttribute('src')!==source)return;image.onerror=null;image.closest('.snote-document-logo')?.classList.remove('is-company-logo');if(fallback&&source!==fallback){snote128BindCompanyImage(image,null,kind,'S-NOTE',fallback);}else{image.removeAttribute('src');image.hidden=true;image.style.display='none';}};
 if(!source){image.removeAttribute('src');image.hidden=true;image.style.display='none';return;}
 image.hidden=false;image.style.removeProperty('display');image.alt=alt;image.src=source;
}
function snote95UpdateDocumentCompany(){
 const name=snoteWorkCompanyName(),scope=snote128DocumentScope(),request=++snote95DocumentLogoRequest,allowBranding=snoteWorkDocumentContext()?.crossCompany!==true;
 const footers=[...document.querySelectorAll('.quote-paper .q8-bottom,.contract-paper .ct-footer,#zc76-receipt-paper .snote202-receipt-brand,.co-document-footer')];
 const current=()=>request===snote95DocumentLogoRequest&&snote128DocumentCurrent(scope);
 // Public service artwork is independent of private company assets. Reveal it
 // only after decoding; a later request alone may change the current image.
 const brandReady=Promise.all(footers.filter(footer=>!footer.closest('.contract-print-copy')).flatMap(footer=>[...footer.querySelectorAll('.snote-document-brand img')].map(image=>snote231PrepareDocumentBrand(image,current,request)))).then(results=>results.every(Boolean));
 const fallback=''; // The independent left brand remains when a company has no logo.
 const apply=url=>{for(const footer of footers){
  let label=footer.querySelector('.snote95-footer-company');if(!label){label=document.createElement('strong');label.className='snote95-footer-company';footer.append(label);}label.textContent=name;
  const logo=footer.querySelector('.zc-footer-emblem');if(!logo)continue;
  let frame=logo.closest('.snote-document-logo');if(!frame){frame=document.createElement('span');frame.className='snote-document-logo';logo.before(frame);frame.append(logo);}
  frame.classList.toggle('is-company-logo',!!url);snote128BindCompanyImage(logo,url,'companyLogo',name?name+' 로고':'상사 로고',fallback);
 }};
 const ready=async()=>{await Promise.all(footers.flatMap(footer=>[...footer.querySelectorAll('.zc-footer-emblem')].map(async image=>{
  // An error can switch the source to the fallback while decode is pending.
  // Wait for that replacement too, without changing a newer image's handler.
  for(let attempt=0;attempt<2;attempt++){
   const source=image.getAttribute('src');if(!source||image.hidden)return;
   try{await image.decode();}catch{if(request===snote95DocumentLogoRequest&&snote128DocumentCurrent(scope)&&image.getAttribute('src')===source)image.onerror?.();}
   if(image.getAttribute('src')===source)return;
  }
 })));return current()&&await brandReady;};
 apply(null);
 snote95DocumentLogoReady=Promise.resolve().then(()=>allowBranding?window.snoteLoadDocumentLogo?.():null).then(async url=>{
  if(!current())return false;
  apply(url);
  return ready();
 }).catch(async()=>{if(current()){apply(null);return ready();}return false;});
 return snote95DocumentLogoReady;
}
let snote128StampRequest=0,snote128StampState={status:'idle',url:null},snote128StampReady=Promise.resolve();
function snote128ResetContractStamp(){
 ++snote128StampRequest;snote128StampState={status:'idle',url:null};snote128StampReady=Promise.resolve();
 for(const image of document.querySelectorAll('.ct-stamp-image')){image.removeAttribute('src');image.hidden=true;image.style.display='none';}
 $('contract-print-pages')?.replaceChildren();
}
function snote128RefreshContractStamp(){
 const request=++snote128StampRequest,scope=snote128DocumentScope(),car=contractCarId,view=snote214ContractView;
 const current=()=>request===snote128StampRequest&&snote128DocumentCurrent(scope)&&car===contractCarId&&view===snote214ContractView&&$('contract-overlay').classList.contains('open');
 snote128StampState={status:'loading',url:null};syncContractStampSide();
 snote128StampReady=Promise.resolve().then(()=>snoteWorkDocumentContext()?.crossCompany?null:window.snoteLoadDocumentStamp?.()).then(url=>{
  if(!current())return false;
  snote128StampState={status:url?'ready':'missing',url:url||null,scope,car,view};syncContractStampSide();buildContractPrintPages();return true;
 }).catch(()=>{if(current()){snote128StampState={status:'error',url:null,scope,car,view};syncContractStampSide();buildContractPrintPages();}return false;});
 return snote128StampReady;
}
let snote158QuoteRequest=0;
async function openQuotePreview(){
 if(window.SnoteSharedVehicleDetail?.active())return window.SnoteContractWork?.openQuote?.()??false;
 const view=snoteVehicleViewContext();if(!view||!canManageCar(view.car))return false;
 const request=++snote158QuoteRequest,current=()=>request===snote158QuoteRequest&&snoteVehicleSameView(view)&&canManageCar(view.car);
 const state=await window.SnotePaymentAccounts?.ensureQuoteAccounts(current);
 if(!current())return false;
 if(state==='missing'){
  if(!await window.snoteAlert('입금 계좌 먼저 입력 하셔야합니다',{isCurrent:current})||!current())return false;
  if(!current())return false;
  if(await navigate('settings')!==false&&route==='settings'&&currentUser===view.actor)await window.SnotePaymentAccounts?.focusSettings();
  return false;
 }
 if(state!=='registered'){toast('입금계좌를 확인하지 못했습니다. 연결 상태를 확인한 뒤 다시 시도해 주세요.');return false;}
 try{await window.snoteEnsureDocumentCompany?.();}catch(_){if(current())toast('상사 정보를 불러오지 못했습니다. 다시 시도해 주세요.');return false;}if(!current())return false;
 delete $('quote-overlay').dataset.snoteHistoryDirty;
 snote95UpdateDocumentCompany();
 if(!currentUser||!activeCarId)return;
 const c=cars.find(x=>x.id===activeCarId&&canManageCar(x));if(!c)return;
 quoteCarId=c.id;
 // 상세 입력 폼을 우선 사용: 저장 버튼을 누르기 전에도 지금 보이는 값을 견적서에 반영.
 let carName=c.model||'',grade=c.grade||'',quoteIdentity=c;
 try{
  const identity=getDetailModel();quoteIdentity=identity;carName=[identity.make,identity.group,identity.generation].filter(Boolean).join(' ')||identity.model;grade=catalogTrim(identity);
 }catch(e){carName=c.model}
 quoteIdentity={...quoteIdentity,registrationFormat:$('detail-registration-format').value.trim(),
  manufactureYearMonth:$('detail-manufacture-year-month').value,year:$('detail-year').value.slice(0,4)};
 $('quote-car-name').value=carName;
 $('quote-plate').value=c.plate||'';
 $('quote-grade').value=grade;
 $('quote-year').value=String(c.year||'');
 $('quote-km').value=(formatKm($('detail-km').value||c.km||0))+'㎞';
 $('quote-extra').value=$('detail-extra').value||'';
 $('quote-color').value=$('detail-color').value||c.color||'';
 const selling=c.status==='판매완료'?readDetailMoney($('detail-sold-price').value):readDetailMoney($('detail-sell').value);
 quoteVehiclePrice=Math.round((Number.isFinite(selling)&&selling>=0?selling:(c.status==='판매완료'?salePrice(c):c.sell)));
 const insuranceField=$('detail-performanceInspection'),insurance=insuranceField?readDetailMoney(insuranceField.value):normalizeCosts(c).performanceInspection;
 $('quote-customer').value='VIP';
 const today=new Date();$('quote-date').value=[today.getFullYear(),String(today.getMonth()+1).padStart(2,'0'),String(today.getDate()).padStart(2,'0')].join('-');
 $('quote-dealer').textContent='담당자: '+dealerLabel(c);
 const quoteDealerAccount=dealerAccounts.find(account=>account.username===c.ownerId);
 const quoteDealerMobile=String((c.ownerId===currentUser.username?currentUser.phone:'')||quoteDealerAccount?.phone||'').replace(/\D/g,'');
 $('quote-dealer-phone').textContent=/^01[016789]\d{7,8}$/.test(quoteDealerMobile)?quoteDealerMobile.replace(/^(01\d)(\d{3,4})(\d{4})$/,'$1-$2-$3'):'';
 $('quote-stamp').value='';$('quote-insurance').value=quoteComma(Number.isFinite(insurance)&&insurance>=0?insurance:0);$('quote-platefee').value='';$('quote-sellingfee').value='440,000';$('quote-fee').value='';
 window.SnoteQuoteCostEditor?.reset?.();
 snoteStartQuoteTransfer(c,quoteIdentity);
 $('vehicle-overlay').classList.remove('open');$('vehicle-overlay').setAttribute('aria-hidden','true');
 $('quote-overlay').classList.add('open');$('quote-overlay').setAttribute('aria-hidden','false');
 const paymentActor=currentUser,paymentCar=quoteCarId;void window.SnotePaymentAccounts?.loadDocument(()=>currentUser===paymentActor&&quoteCarId===paymentCar&&$('quote-overlay').classList.contains('open'));
 window.requestAnimationFrame(resizeQuotePreview);
 return true;
}
function closeQuotePreview(){
 globalThis.SnoteQuoteTransferUI?.reset();
 window.SnotePaymentAccounts?.clearDocument();
 window.SnoteQuoteCostEditor?.reset?.();
 $('quote-overlay').classList.remove('open');$('quote-overlay').setAttribute('aria-hidden','true');
 quoteCarId=null;
 if(activeCarId){$('vehicle-overlay').classList.add('open');$('vehicle-overlay').setAttribute('aria-hidden','false')}
}
function snoteResetQuoteSession(){
 const host=$('quote-overlay'),paper=$('quote-paper');
 if(host){host.classList.remove('open');host.setAttribute('aria-hidden','true');delete host.dataset.snoteHistoryDirty;}
 quoteCarId=null;quoteVehiclePrice=0;globalThis.SnoteQuoteTransferUI?.reset();
 window.SnoteQuoteCostEditor?.reset?.();
 for(const input of paper?.querySelectorAll('input,textarea')||[]){if(!input.closest('.snote-quote-cost-field'))input.value='';}
 for(const id of ['quote-car-price','quote-transfer-subtotal','quote-grand-total','quote-bank-car','quote-bank-transfer']){const field=$(id);if(field)field.textContent='0';}
 for(const id of ['quote-dealer','quote-dealer-phone','quote-transfer-reference']){const field=$(id);if(field)field.textContent='';}
 window.SnotePaymentAccounts?.clearDocument();
}
function resizeQuotePreview(){const paper=$('quote-paper');if(!$('quote-overlay').classList.contains('open')||!paper)return;const width=paper.closest('.snote-popup-card')?.clientWidth||window.innerWidth-68;paper.style.setProperty('--quote-scale',Math.max(.1,Math.min(1,width/794)));}
window.addEventListener('resize',resizeQuotePreview);
function snote334DocumentInputKey(paper){return JSON.stringify([...paper.querySelectorAll('input,textarea,select')].map(e=>[e.id,e.name,e.type,e.value,!!e.checked,e.disabled,e.readOnly]));}
function snote334DocumentVisualKey(paper){return JSON.stringify([snote334DocumentInputKey(paper),paper.textContent,[...paper.querySelectorAll('img')].map(e=>[e.getAttribute('src'),e.hidden,e.style.display,e.style.visibility])]);}
async function snote334DownloadDocument(paper,filename,isCurrent){
 if(!paper||!isCurrent())return false;
 await window.SnoteFeatures.load('documentImage');if(!isCurrent())return false;
 if(!window.SnoteDocumentImage?.download)throw Error('DOCUMENT_IMAGE_UNAVAILABLE');
 return window.SnoteDocumentImage.download({paper,filename,isCurrent});
}
function snote334DocumentBusy(root){const buttons=[...root.querySelectorAll('[data-document-print],[data-document-download]')].map(button=>({button,disabled:button.disabled,busy:button.getAttribute('aria-busy')}));for(const item of buttons){item.button.disabled=true;item.button.setAttribute('aria-busy','true');}return()=>{for(const item of buttons){item.button.disabled=item.disabled;if(item.busy===null)item.button.removeAttribute('aria-busy');else item.button.setAttribute('aria-busy',item.busy);}};}
let snote334QuoteImageBusy=false;
async function printQuote(mode='print'){
 if(!$('quote-overlay').classList.contains('open'))return;
 const image=mode==='image';if(image&&snote334QuoteImageBusy)return false;
 const done=image?(snote334QuoteImageBusy=true,snote334DocumentBusy($('quote-overlay'))):null;
 try{
 window.SnoteQuoteCostEditor?.commitAll?.();
 const paper=$('quote-paper'),actor=currentUser,car=quoteCarId,scope=snote128DocumentScope(),page=route,active=activeCarId,inputKey=snote334DocumentInputKey(paper);
 const current=()=>currentUser===actor&&quoteCarId===car&&snote128DocumentCurrent(scope)&&$('quote-overlay').classList.contains('open')&&(!image||route===page&&activeCarId===active&&snote334DocumentInputKey(paper)===inputKey);
 const [,accountsReady]=await Promise.all([snote248PreparePrintLogos(snote95UpdateDocumentCompany(),current,$('quote-paper')),window.SnotePaymentAccounts?.loadDocument(current)??Promise.resolve(false)]);
 if(!current())return;
 if(!accountsReady){toast('입금계좌를 확인하지 못했습니다. 다시 불러온 뒤 인쇄해 주세요.');return;}
 await document.fonts?.ready;if(!current())return;
 snote248MaskUnavailablePrintLogos(paper);
 if(image){
  const key=snote334DocumentVisualKey(paper),payment=window.SnotePaymentAccounts?.documentState?.();
  const valid=()=>current()&&snote334DocumentVisualKey(paper)===key&&window.SnotePaymentAccounts?.documentState?.().version===payment?.version&&window.SnotePaymentAccounts?.documentState?.().ready===true;
  try{const ok=await snote334DownloadDocument(paper,'견적서_'+$('quote-plate').value+'.png',valid);if(!ok&&valid())toast('견적서 이미지를 준비하지 못했습니다. 다시 시도해 주세요.');return ok;}catch{if(current())toast('견적서 이미지를 준비하지 못했습니다. 다시 시도해 주세요.');return false;}
 }
 window.print();return true;
 }finally{if(image){snote334QuoteImageBusy=false;done?.();}}
}


/* v1.9 · Contract preview (client-only draft) */
let contractCarId=null,contractMode='sale',contractOwner={};
function snoteWorkCar(id){return window.SnoteContractWork?.car(id)||cars.find(car=>String(car.id)===String(id)&&canManageCar(car))||null;}
function snoteWorkActiveId(){return window.SnoteContractWork?.activeId()??activeCarId;}
function snoteWorkCurrent(id){return !!currentUser&&String(snoteWorkActiveId())===String(id)&&!!snoteWorkCar(id);}
async function snoteWorkEnsureActive(){const existing=snoteWorkCar(snoteWorkActiveId());if(existing)return existing;return window.SnoteContractWork?.ensure(activeCarId)||null;}
async function snoteWorkOpenRecord(id){if(window.SnoteContractWork?.isShared(id))return window.SnoteContractWork.reopen(id);return snoteWorkCar(id);}
function snoteWorkDocumentContext(){return window.SnoteContractWork?.context(typeof contractCarId!=='undefined'&&contractCarId||typeof zc80ReceiptCarId!=='undefined'&&zc80ReceiptCarId||typeof zc72SaleCarId!=='undefined'&&zc72SaleCarId||activeCarId)||null;}
function snoteWorkCompanyProfile(){const context=snoteWorkDocumentContext(),own=window.zc86Cloud?.companyProfile||{};return context?(context.crossCompany?context.sourceCompany:{...own,...context.sourceCompany}):own;}
function snoteWorkCompanyName(){const context=snoteWorkDocumentContext();return String(context?context.sourceCompany.name||'':window.zc86Cloud?.company||currentUser?.company||'').trim();}
function snoteContractWorkExpired(id,viewId){
 if(typeof quoteCarId!=='undefined'&&quoteCarId===id){snoteResetQuoteSession();$('quote-overlay').classList.remove('open');$('quote-overlay').setAttribute('aria-hidden','true');}
 const related=[typeof contractCarId!=='undefined'?contractCarId:null,typeof zc72SaleCarId!=='undefined'?zc72SaleCarId:null,typeof zc80ReceiptCarId!=='undefined'?zc80ReceiptCarId:null].includes(id);
 if(related){closeSaleProgress();++snote214ContractView;++snote214ReceiptView;snote170ResetContractPrint();snote222ResetContractSession();$('contract-overlay').classList.remove('open');$('contract-overlay').setAttribute('aria-hidden','true');contractCarId=null;$('zc76-receipt-overlay').hidden=true;zc76ReceiptOpen=false;zc80ReceiptCarId=null;for(const root of [$('contract-paper'),$('zc76-receipt-paper')])for(const input of root.querySelectorAll('input,textarea')){if(input.type==='checkbox'||input.type==='radio')input.checked=false;else input.value='';}snote215ReceiptSignature(null);}
 if([id,viewId].includes(activeCarId))activeCarId=null;
}
// A rejected archived-customer save may still produce an ephemeral document.
// Bind that draft to this actor, vehicle and opening; never restore or persist it.
const snote183PrintDrafts={contract:null,receipt:null};
function snote183IsPrintDraft(kind){const draft=snote183PrintDrafts[kind];return !!draft&&draft.actor===currentUser&&draft.car===snoteWorkActiveId()&&(kind==='contract'?draft.car===contractCarId&&draft.view===snote214ContractView&&$('contract-overlay').classList.contains('open'):draft.car===zc80ReceiptCarId&&draft.view===snote214ReceiptView&&!$('zc76-receipt-overlay').hidden);}
function snote183CapturePrintDraft(kind){
 if(!snote183IsPrintDraft(kind)||!snote235SaleReturn?.printDraft)return;
 const scope=snote183PrintDrafts[kind];if(snote235SaleReturn.kind!==kind||snote235SaleReturn.actor!==scope.actor||snote235SaleReturn.car!==scope.car||snote235SaleReturn.view!==scope.view)return;
 const draft=snote235SaleReturn.printDraft;
 if(kind==='contract'&&contractMode==='sale')Object.assign(draft,{name:$('ct-buyer-name').value,phone:$('ct-buyer-phone').value,address:$('ct-buyer-address').value,addressBase:$('ct-buyer-address').value,addressDetail:'',rrn:zc72Digits($('ct-buyer-id').value)});
 else if(kind==='receipt')Object.assign(draft,{name:$('zc76-name').value,phone:$('zc76-phone').value,address:$('zc76-address').value,addressBase:$('zc76-address').value,addressDetail:'',rrn:zc72Digits($('zc76-rrn').value)});
}
let snote251ContractCustomerTask=Promise.resolve(true);
let snote165ContractCustomerRetry=null;
// One prepared preview owns its print resources; repeated clicks share one job.
let snote170ContractPrintResources=null,snote170ContractPrintJob=null;
function snote170ResetContractPrint(){
 if(snote170ContractPrintJob)snote170ContractPrintJob.cancelled=true;
 snote170ContractPrintJob=null;snote170ContractPrintResources=null;
 for(const button of document.querySelectorAll('#contract-overlay [data-document-print],#contract-overlay [data-document-download]')){button.disabled=false;button.removeAttribute('aria-busy');button.title=button.hasAttribute('data-document-download')?'이미지 다운로드':'계약서 인쇄';}
}
function snote170ContractResourceCurrent(resource){return !!resource&&snote165ContractViewCurrent(resource.actor,resource.car,resource.view)&&snote128DocumentCurrent(resource.scope);}
function snote170ContractPaymentTask(){
 const actor=currentUser,car=contractCarId,view=snote214ContractView;
 return Promise.resolve().then(()=>contractMode==='sale'?(window.SnotePaymentAccounts?.loadDocument(()=>currentUser===actor&&contractCarId===car&&snote214ContractView===view&&contractMode==='sale'&&$('contract-overlay').classList.contains('open'))??false):true).catch(()=>false);
}
function snote170ContractPreparedResources(){
 let resource=snote170ContractPrintResources;
 if(!snote170ContractResourceCurrent(resource))resource=snote170ContractPrintResources={actor:currentUser,car:contractCarId,view:snote214ContractView,scope:snote128DocumentScope()};
 if(!resource.logo)resource.logo=snote95UpdateDocumentCompany();else resource.logo=snote95DocumentLogoReady;
 if(!resource.stamp||!['ready','missing','loading'].includes(snote128StampState.status))resource.stamp=snote128RefreshContractStamp();else resource.stamp=snote128StampReady;
 if(!resource.accounts)resource.accounts=snote170ContractPaymentTask();
 return resource;
}
function snote165ContractViewCurrent(actor,car,view){return currentUser===actor&&contractCarId===car&&snoteWorkActiveId()===car&&snote214ContractView===view&&$('contract-overlay').classList.contains('open')&&snoteWorkCurrent(car);}
function snote165ContractDraftKey(){return JSON.stringify([zc75ReadContractFields(),$('ct-buyer-id').value,$('ct-seller-id').value,contractMode]);}
function snote165ContractCustomerFailed(actor,car,view,baseline,preserveDraft=false){
 if(currentUser!==actor||contractCarId!==car||snote214ContractView!==view||!$('contract-overlay').classList.contains('open'))return;
 const previous=snote165ContractCustomerRetry;
 if(previous?.actor===actor&&previous.car===car&&previous.view===view){previous.preserveDraft=previous.preserveDraft||preserveDraft;return;}
 snote165ContractCustomerRetry={actor,car,view,baseline,preserveDraft,pending:null};
}
async function snote165ContractCustomerReady(actor,car,view){
 const current=()=>snote165ContractViewCurrent(actor,car,view);
 let ready;try{ready=await snote251ContractCustomerTask;}catch{ready=false;}
 if(!current())return false;
 const retry=snote165ContractCustomerRetry;
 if(!ready&&retry?.actor===actor&&retry.car===car&&retry.view===view){
  // A recovered lookup can refresh an untouched form; user edits and RRN drafts
  // always win over a failed earlier read. One view shares one pending retry.
  if(!retry.pending)retry.pending=snote251LoadContractCustomer({preserveDraft:retry.preserveDraft||retry.baseline!==snote165ContractDraftKey()});
  snote251ContractCustomerTask=retry.pending;
  try{ready=await retry.pending;}catch{ready=false;}
  if(current()&&snote165ContractCustomerRetry===retry)retry.pending=null;
 }
 if(!current())return false;
 if(!ready){toast('고객정보와 서명을 확인하지 못했습니다. 연결 상태를 확인하고 인쇄 버튼을 다시 눌러 주세요.');return false;}
 snote165ContractCustomerRetry=null;return true;
}
let snote235SaleReturn=null;
async function snote235ReturnToSale(kind,actor,car,view,options){
 const target=snote235SaleReturn;snote235SaleReturn=null;
 if(options.discard||!target||target.kind!==kind||target.actor!==actor||currentUser!==actor||target.car!==car||snoteWorkActiveId()!==car||target.view!==view||target.route!==route||!snoteWorkCurrent(car))return false;
 const work=window.SnoteContractWork?.context(car);if(!work||work.viewId!==work.carId){$('vehicle-overlay').classList.add('open');$('vehicle-overlay').setAttribute('aria-hidden','false');}
 await openSaleProgress();
 if(target.printDraft&&currentUser===actor&&snoteWorkActiveId()===car&&zc72SaleCarId===car&&route===target.route&&!$('zc72-sale-modal').hidden){zc74LoadCustomer(target.printDraft);$('zc72-rrn').value=zc72RrnDisplay(target.printDraft.rrn||'');zc74RenderValidity('zc72-rrn');}
 return true;
}
function snote222ContractSignatureContext(){
 const car=snoteWorkCar(contractCarId);
 return {actor:currentUser,ownerId:car?.ownerId||'',carId:contractCarId,view:snote214ContractView,mode:contractMode,open:$('contract-overlay').classList.contains('open'),customerName:$('ct-buyer-name').value};
}
function snote222ResetContractSession(){
 snoteResetQuoteSession();
 snote183PrintDrafts.contract=null;snote183PrintDrafts.receipt=null;
 snote165ContractCustomerRetry=null;
 window.SnotePaymentAccounts?.clearDocument();
 snote128ResetContractStamp();
 window.SnoteCustomerList?.clear();
 snote235SaleReturn=null;
 window.zc72EraseContractPersonal?.();
 if(typeof zc75ResetContractTracking==='function')zc75ResetContractTracking();
}
function ctFormatMoney(el){if(!el)return;const digits=el.value.replace(/\D/g,'').slice(0,13);el.value=digits?Number(digits).toLocaleString('ko-KR'):''}
function ctReadMoney(id){return Math.max(0,Number(String($(id).value||'').replace(/[^\d]/g,''))||0)}
function ctUpdateMoney(){['ct-total-price','ct-deposit','ct-interim'].forEach(id=>ctFormatMoney($(id)));const total=ctReadMoney('ct-total-price'),deposit=ctReadMoney('ct-deposit'),interim=ctReadMoney('ct-interim');$('ct-balance').value=(total-deposit-interim).toLocaleString('ko-KR');$('ct-balance').style.color=total-deposit-interim<0?'#bc3c41':'#203b56'}
function ctSetParty(side,data){for(const key of ['name','id','phone','address']){$('ct-'+side+'-'+key).value=data?.[key]||''}}
function snoteFormatBusinessPhone(value){
 const raw=String(value||'');
 if(!/^[0-9 -]*$/.test(raw))return raw;
 const digits=raw.replace(/\D/g,'');
 if(!digits)return raw.trim();
 if(digits.length===8&&digits.startsWith('1'))return digits.slice(0,4)+'-'+digits.slice(4);
 if(digits.length===12)return digits.slice(0,4)+'-'+digits.slice(4,8)+'-'+digits.slice(8);
 const prefix=digits.startsWith('02')?2:3,middle=digits.length>prefix+7?4:3;
 if(digits.length<=prefix)return digits;
 if(digits.length<=prefix+middle)return digits.slice(0,prefix)+'-'+digits.slice(prefix);
 return digits.slice(0,prefix)+'-'+digits.slice(prefix,prefix+middle)+'-'+digits.slice(prefix+middle);
}
function snoteFormatBusinessPhoneInput(field,inputType=''){
 const value=field.value,start=field.selectionStart,end=field.selectionEnd,direction=field.selectionDirection;
 const formatted=snoteFormatBusinessPhone(value);
 if(value===formatted)return;
 field.value=formatted;
 if(start===null||end===null)return;
 const position=offset=>{
  const count=value.slice(0,offset).replace(/\D/g,'').length;
  if(!count)return 0;
  let seen=0;
  for(let index=0;index<formatted.length;index++)if(/\d/.test(formatted[index])&&++seen===count)return index+1;
  return formatted.length;
 };
 const from=position(start),to=position(end),skip=inputType==='deleteContentForward'&&start===end&&formatted[from]==='-'?1:0;
 field.setSelectionRange(from+skip,to+skip,direction||'none');
}
for(const side of ['seller','buyer']){
 $('ct-'+side+'-phone').addEventListener('input',event=>{
  if(!event.isComposing&&side===(contractMode==='purchase'?'buyer':'seller'))snoteFormatBusinessPhoneInput(event.currentTarget,event.inputType);
 });
}
function ctCompanyParty(){
 const company=snoteWorkCompanyProfile();
 const number=String(company.business_number||'').trim();
 return {name:snoteWorkCompanyName(),id:/^\d{10}$/.test(number)?number.replace(/^(\d{3})(\d{2})(\d{5})$/,'$1-$2-$3'):number,phone:snoteFormatBusinessPhone(company.business_phone),address:[company.business_address,company.business_address_detail].map(value=>String(value||'').trim()).filter(Boolean).join(' ')};
}
function ctFillCompanyParty(onlyEmpty=false){
 const side=contractMode==='purchase'?'buyer':'seller',company=ctCompanyParty();
 for(const key of ['name','id','phone','address']){
  const field=$('ct-'+side+'-'+key);
  if(!onlyEmpty||!field.value.trim())field.value=company[key];
 }
 const phone=$('ct-'+side+'-phone');phone.value=snoteFormatBusinessPhone(phone.value);
 syncContractStampSide();
}
function snote129ContractAddressFits(field){
 // Measure the full-width printed address, independently of the scaled mobile editor.
 const probe=document.createElement('div');probe.setAttribute('aria-hidden','true');
 probe.style.cssText='position:fixed;left:-10000px;top:0;visibility:hidden;box-sizing:border-box;width:calc((182mm - 9px) / 2 - 24px);padding:0;border:0;white-space:pre-wrap;overflow-wrap:anywhere;word-break:normal;font-size:10px;line-height:1.35;';
 probe.style.fontFamily=getComputedStyle(field).fontFamily;probe.textContent=field.value;document.body.append(probe);
 try{return probe.scrollHeight<=54;}finally{probe.remove();}
}
function snote165ContractCompanyNameFits(field){
 // Screen previews may be scaled and reserve a larger action margin. Measure
 // the same 210mm paper and party row used by the printed copies instead.
 const probe=document.createElement('div');probe.className='contract-paper';probe.setAttribute('aria-hidden','true');probe.inert=true;
 probe.style.cssText='position:fixed;left:-10000px;top:0;visibility:hidden;box-sizing:border-box;width:210mm!important;min-width:210mm!important;max-width:none!important;height:auto!important;min-height:0!important;padding:10mm 14mm 18mm!important;zoom:1!important;transform:none!important;';
 const parties=document.createElement('div');parties.className='ct-parties';
 const party=document.createElement('div');party.className='ct-party';
 const row=field.closest('.ct-party-row').cloneNode(true);row.style.setProperty('grid-template-columns','106px minmax(0,1fr)','important');
 row.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));row.querySelectorAll('img').forEach(el=>el.remove());
 const input=row.querySelector('input');input.value=field.value;
 party.append(row);parties.append(party,document.createElement('div'));probe.append(parties);document.body.append(probe);
 try{return input.scrollWidth<=input.clientWidth+2;}finally{probe.remove();}
}
function ctCompanyFieldsFit(){
 syncContractStampSide();
 const side=contractMode==='purchase'?'buyer':'seller',name=$('ct-'+side+'-name');
 if(!snote165ContractCompanyNameFits(name)){toast('상사명이 계약서 인쇄 칸을 초과합니다. 해당 칸의 내용을 줄여 주세요.');name.focus();return false;}
 for(const addressSide of ['seller','buyer']){
  const field=$('ct-'+addressSide+'-address');
  if(!snote129ContractAddressFits(field)){toast((addressSide===side?'상사':'고객')+' 주소가 계약서 인쇄 칸을 초과합니다. 해당 칸의 내용을 줄여 주세요.');field.focus();return false;}
 }
 return true;
}
function syncContractStampSide(){
 const sellerStamp=$('ct-seller-stamp'),buyerStamp=$('ct-buyer-stamp');
 if(!sellerStamp||!buyerStamp)return;
 const dealerOnSeller=contractMode==='sale';
 const state=snote128StampState,ready=state.status==='ready'&&state.url&&state.car===contractCarId&&state.view===snote214ContractView&&snote128DocumentCurrent(state.scope);
 for(const [image,dealer] of [[sellerStamp,dealerOnSeller],[buyerStamp,!dealerOnSeller]]){
  snote128BindCompanyImage(image,ready&&dealer?state.url:null,'companyStamp','등록한 상사 인감');
  image.style.display=ready&&dealer?'block':'none';
 }
 // Place the company seal immediately after the company name, on top of (인).
 for(const side of ['seller','buyer']){
  const line=$('ct-'+side+'-name')?.closest('.ct-stamp-line');
  if(!line)continue;
  const isDealer=(side==='seller')===dealerOnSeller;
  line.classList.toggle('dealer-sealed',isDealer);
  const name=$('ct-'+side+'-name');
  name.style.flexBasis=isDealer?'min('+Math.min(178,Math.max(88,name.value.length*13+16))+'px, calc(100% - 31px))':'';
  name.style.flexGrow=isDealer?'0':'';
 }
}
function fitContractSpecial(el=$('ct-special')){
 if(!el)return true;
 // Preserve line breaks; shrink only when a longer special agreement needs it.
 el.style.fontSize='11px';
 let size=11;
 while(el.scrollHeight>el.clientHeight+1 && size>8){
  size=Math.max(8,size-.5);el.style.fontSize=size+'px';
 }
 const fits=el.scrollHeight<=el.clientHeight+1;
 el.classList.toggle('ct-special-overflow',!fits);
 el.title=fits?'':'내용이 길어 A4 인쇄 영역을 초과합니다. 특약사항을 줄여 주세요.';
 return fits;
}
function snote167ContractDealerDetails(){
 const car=snoteWorkCar(contractCarId);
 const work=window.SnoteContractWork?.context(contractCarId);if(work)return {company:String(work.sourceCompany.name||''),dealer:String(currentUser?.name||'')};
 if(!car||window.SnoteReceivedVehicleList?.has?.(car)===true)return {company:'',dealer:''};
 const cloud=window.zc86Cloud,own=car.ownerId===currentUser?.username;
 if(cloud?.ready){
  // A manager may open a colleague's car. Its current-company scope must be
  // verified before using the registered company, and its owner names the dealer.
  const sameCompany=own||window.snoteCompanyPurchaseBridge?.carAllowed?.(car)===true;
  if(!sameCompany)return {company:'',dealer:''};
  return {company:String(cloud.companyProfile?.name||cloud.company||'').trim(),dealer:dealerLabel(car)};
 }
 const owner=dealerAccounts.find(account=>account.username===car.ownerId);
 return {company:String(owner?.company||(own?currentUser?.company:'')||'').trim(),dealer:dealerLabel(car)};
}
function snote167SyncContractDealerDetails(){
 const details=snote167ContractDealerDetails();
 const company=$('ct-company-name'),dealer=$('ct-agent-name');
 if(company)company.textContent=details.company;if(dealer)dealer.textContent=details.dealer;
 const group=company?.closest('.ct-copy-dealer-details');if(group)group.hidden=!details.company&&!details.dealer;
}
function snote167FitContractAddresses(){
 for(const side of ['seller','buyer']){
  const field=$('ct-'+side+'-address');if(!field||!field.getBoundingClientRect().width)continue;
  const style=getComputedStyle(field),line=parseFloat(style.lineHeight)||15.18,padding=(parseFloat(style.paddingTop)||0)+(parseFloat(style.paddingBottom)||0),border=(parseFloat(style.borderTopWidth)||0)+(parseFloat(style.borderBottomWidth)||0);
  const minimum=Math.ceil(3*line+padding+border);
  field.style.height='auto';const height=Math.max(minimum,field.scrollHeight+border);
  field.style.height=Math.ceil(height)+'px';
 }
}
function buildContractPrintPages(){
 snote167SyncContractDealerDetails();snote167FitContractAddresses();
 window.snote222ContractSignature?.sync();
 const host=$('contract-print-pages'),source=$('contract-paper');
 if(!host||!source)return;
 host.innerHTML='';
 [['매매업자 보관용','dealer-copy'],['고객 보관용','customer-copy']].forEach(([label,cls])=>{
  const clone=source.cloneNode(true);
  clone.removeAttribute('id');
  clone.classList.add('contract-print-copy',cls);
  clone.querySelectorAll('input, textarea').forEach(el=>{
   if(el.tagName==='TEXTAREA' && el.id==='ct-special'){
    const text=document.createElement('div');text.className='ct-special-print-text';
    text.textContent=$('ct-special').value;
    text.style.fontSize=$('ct-special').style.fontSize||'11px';
    el.replaceWith(text);
   } else if(el.tagName==='TEXTAREA'&&el.closest('.ct-party-row.address-row')){
    const text=document.createElement('div');text.className='ct-address-print-text';text.textContent=el.value;el.replaceWith(text);
   } else if(el.tagName==='TEXTAREA') el.textContent=el.value;
   else el.setAttribute('value',el.value);
  });
  // 인쇄 복사본에는 중복 id를 두지 않습니다. 편집 입력란은 원본만 사용합니다.
  clone.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));
  let badge=clone.querySelector('.ct-copy-label');
  if(!badge){badge=document.createElement('div');badge.className='ct-copy-label';(clone.querySelector('.ct-copy-heading')||clone).prepend(badge);}
  badge.textContent=label;
  host.appendChild(clone);
 });
}
function setContractMode(mode){if(!['sale','purchase'].includes(mode))return;if(contractCarId&&contractMode!==mode){const oldSide=contractMode==='sale'?'buyer':'seller';contractOwner=Object.fromEntries(['name','id','phone','address'].map(k=>[k,$('ct-'+oldSide+'-'+k).value]));}contractMode=mode;
 $('contract-sale-mode').classList.toggle('active',mode==='sale');$('contract-purchase-mode').classList.toggle('active',mode==='purchase');
 $('ct-mode-label').textContent=mode==='sale'?'자동차 매도 계약':'자동차 매수 계약';
 $('ct-seller-tag').textContent=mode==='sale'?'매매업자':'양도인';$('ct-buyer-tag').textContent=mode==='sale'?'구매 고객':'매매업자';
 const dealer=ctCompanyParty();
 for(const side of ['seller','buyer']){
  const isCompany=(side==='seller')===(mode==='sale');
  $('ct-'+side+'-name').maxLength=isCompany?100:40;
  $('ct-'+side+'-address').maxLength=isCompany?401:120;
 }
 ctSetParty('seller',mode==='sale'?dealer:contractOwner);ctSetParty('buyer',mode==='purchase'?dealer:contractOwner);
 syncContractStampSide();
 if($('contract-overlay').classList.contains('open')){if(mode==='purchase')window.SnotePaymentAccounts?.clearDocument();const task=snote170ContractPaymentTask();if(snote170ContractResourceCurrent(snote170ContractPrintResources))snote170ContractPrintResources.accounts=task;}
 const c=snoteWorkCar(contractCarId);if(c){const edited=window.SnoteContractWork?.context(c.id)?NaN:mode==='sale'?(c.status==='판매완료'&&$('detail-sold-price')?.value!==''?readDetailMoney($('detail-sold-price').value):readDetailMoney($('detail-sell').value)):readDetailMoney($('detail-buy').value);const fallback=mode==='sale'?(c.status==='판매완료'?salePrice(c):c.sell):c.buy;const price=Number.isFinite(edited)&&edited>=0?edited:fallback;$('ct-total-price').value=Math.round(price).toLocaleString('ko-KR')} ctUpdateMoney();
 buildContractPrintPages();
}
let snote2184ContractIntent=0;
async function openContractPreview({loadCustomer=true}={}){
 const workActor=currentUser,workPage=route;let workCar;try{workCar=await snoteWorkEnsureActive();}catch{toast('공유 차량의 계약 권한을 확인하지 못했습니다. 차량을 다시 열어 주세요.');return false;}if(currentUser!==workActor||route!==workPage||!workCar)return false;
 if(window.snoteDocumentCompanyReady?.()===false){
  const actor=currentUser,car=snoteWorkActiveId(),page=route,version=snote214ContractView,intent=++snote2184ContractIntent,current=()=>currentUser===actor&&snoteWorkActiveId()===car&&route===page&&snote214ContractView===version&&intent===snote2184ContractIntent&&(snoteWorkCurrent(workCar.id)||$('vehicle-overlay').classList.contains('open'));
  return window.snoteEnsureDocumentCompany().then(()=>current()?openContractPreview({loadCustomer}):false).catch(()=>{if(current())toast('상사 정보를 불러오지 못했습니다. 다시 시도해 주세요.');return false;});
 }
snote170ResetContractPrint();snote251ContractCustomerTask=Promise.resolve(true);snote165ContractCustomerRetry=null;snote235SaleReturn=null;delete $('contract-overlay').dataset.snoteHistoryDirty;
 snote183PrintDrafts.contract=null;
 window.snote222ContractSignature?.clear();
 zc75ResetContractTracking();
 ++snote214ContractView;
 snote128ResetContractStamp();
 if(!activeCarId||!currentUser)return;const c=snoteWorkCar(snoteWorkActiveId());if(!c)return;
 contractCarId=c.id;contractOwner={name:'',id:'',phone:'',address:''};
 let model=c.model||'';if(!window.SnoteContractWork?.context(c.id))try{const m=getDetailModel();model=m.model||model}catch(_){model=$('detail-model')?.value.trim()||model}
 $('ct-model').value=model;$('ct-plate').value=c.plate||'';$('ct-category').value=c.vehicleType||'승용';$('ct-year').value=String(c.year||'');$('ct-km').value=(formatKm(window.SnoteContractWork?.context(c.id)?c.km||0:$('detail-km').value||c.km||0))+' km';$('ct-vin').value=window.SnoteContractWork?.context(c.id)?c.vin||'':$('detail-vin').value.trim()||c.vin||'';$('ct-color').value=window.SnoteContractWork?.context(c.id)?c.color||'':$('detail-color').value||c.color||'';
 $('ct-contract-date').value=todayLocal();$('ct-delivery').value='';$('ct-registration-cost').value='';$('ct-deposit').value='0';$('ct-interim').value='0';$('ct-deposit-date').value=todayLocal();$('ct-interim-date').value='';$('ct-balance-date').value='';$('ct-special').value=window.SnoteContractWork?.context(c.id)?'':$('detail-extra').value||'';
 fitContractSpecial();
 snote167SyncContractDealerDetails();
 setContractMode(c.status==='판매완료'?'sale':'sale');
 $('vehicle-overlay').classList.remove('open');$('vehicle-overlay').setAttribute('aria-hidden','true');
 $('contract-overlay').dataset.mobileDocumentReadyView=String(snote214ContractView);
 $('contract-overlay').classList.add('open');$('contract-overlay').setAttribute('aria-hidden','false');
 snote170ContractPreparedResources();
 snote214ContractIdentityBaseline=zc72Digits($('ct-buyer-id').value);
 requestAnimationFrame(resizeContractPreview);
 if(loadCustomer)snote251ContractCustomerTask=snote251LoadContractCustomer();
 window.SnoteMobileDocumentBoot?.ready('contract');
}
async function snote251LoadContractCustomer({preserveDraft=false}={}){
 const actor=currentUser,carId=contractCarId,view=snote214ContractView,ownerId=currentUser?.username;
 if(!snoteWorkCar(carId)||snoteWorkCar(carId).ownerId!==ownerId)return true;
 const current=()=>currentUser===actor&&contractCarId===carId&&snote214ContractView===view&&$('contract-overlay').classList.contains('open')&&snoteWorkCar(carId)?.ownerId===ownerId;
 // Observe the actual inputs, so a late lookup cannot replace the user's draft.
 const before=snote165ContractDraftKey();
 try{
  await zc75WriteQueue.catch(()=>{});if(!current())return false;
  const record=await zc72ReadCar(ownerId,carId);if(!current())return false;
  if(!record||contractMode!=='sale')return true;
  if(preserveDraft||before!==snote165ContractDraftKey()){await window.snote222ContractSignature?.setSaved(record,snote222ContractSignatureContext());buildContractPrintPages();return true;}
  zc75TrackContract(ownerId,carId,record);
  zc75RestoreContract(record.contractData);
  $('ct-buyer-name').value=record.name||'';$('ct-buyer-phone').value=record.phone||'';$('ct-buyer-address').value=record.address||'';
  contractOwner={name:record.name||'',id:'',phone:record.phone||'',address:record.address||''};
  await window.snote222ContractSignature?.setSaved(record,snote222ContractSignatureContext());
  buildContractPrintPages();return true;
 }catch(error){if(current()){snote165ContractCustomerFailed(actor,carId,view,before);toast('고객정보와 서명을 불러오지 못했습니다. 연결 상태를 확인한 뒤 인쇄 버튼을 다시 눌러 주세요.');}return false;}
}
async function closeContractPreview(options={}){
 if(snote214ContractClosing&&!options.discard)return false;
 const actor=currentUser,car=contractCarId,view=snote214ContractView,value=$('ct-buyer-id').value;
 if(zc80ContractRrnSave){clearTimeout(zc80ContractRrnSave);zc80ContractRrnSave=null;}
 if(!options.discard&&car&&actor){
  snote214ContractClosing=true;
  try{await zc80StoreContractRrn();if(currentUser!==actor||contractCarId!==car||view!==snote214ContractView)return false;if($('ct-buyer-id').value!==value){toast('저장 중 식별번호가 수정되었습니다. 현재 입력을 확인한 뒤 다시 닫아 주세요.');return false;}}
  catch(error){if(currentUser===actor&&view===snote214ContractView){toast(error.message||'식별번호 저장에 실패했습니다. 현재 입력은 유지됩니다.');$('ct-buyer-id').focus();}return false;}
  finally{snote214ContractClosing=false;}
 }
 snote183CapturePrintDraft('contract');snote183PrintDrafts.contract=null;
 ++snote214ContractView;snote165ContractCustomerRetry=null;snote170ResetContractPrint();
 snote128ResetContractStamp();
 const returningToCustomers=zc80ContractFromCustomer;
 zc80ContractFromCustomer=false;
 if(typeof zc75ScheduleContractSave==='function')zc75ScheduleContractSave(true);
 zc75ResetContractTracking();
 if(window.zc72EraseContractPersonal)window.zc72EraseContractPersonal();
 $('contract-overlay').classList.remove('open');$('contract-overlay').setAttribute('aria-hidden','true');contractCarId=null;
 snote214ContractIdentityBaseline='';
 if(await snote235ReturnToSale('contract',actor,car,view,options))return true;
 if(returningToCustomers){window.SnoteContractWork?.afterClose();closeVehicle();if(route==='users')buildCustomerManagement();}
 else if(activeCarId){$('vehicle-overlay').classList.add('open');$('vehicle-overlay').setAttribute('aria-hidden','false')}
 return true;
}
function resizeContractPreview(){snote167FitContractAddresses();const paper=$('contract-paper');if(!$('contract-overlay').classList.contains('open')||!paper)return;const width=paper.closest('.snote-popup-card')?.clientWidth||window.innerWidth-68;paper.style.setProperty('--contract-scale',Math.max(.1,Math.min(1,width/794)));}
window.addEventListener('resize',resizeContractPreview);
function printContract(mode='print'){
 const image=mode==='image';
 if(image&&window.SnoteMobileDocumentEditor?.commitAll?.('contract')===false)return Promise.resolve(false);
 const actor=currentUser,car=contractCarId,view=snote214ContractView,page=route;
 if(!snote165ContractViewCurrent(actor,car,view))return Promise.resolve(false);
 if(snote170ContractPrintJob&&!snote170ContractPrintJob.cancelled)return snote170ContractPrintJob.task;
 const job={actor,car,view,cancelled:false,task:null},buttons=[...document.querySelectorAll('#contract-overlay [data-document-print],#contract-overlay [data-document-download]')];
 snote170ContractPrintJob=job;
 const current=()=>!job.cancelled&&snote170ContractPrintJob===job&&snote165ContractViewCurrent(actor,car,view)&&(!image||route===page);
 for(const button of buttons){button.disabled=true;button.setAttribute('aria-busy','true');button.title=image?'이미지 준비 중':'인쇄 준비 중';}
 toast(image?'이미지를 준비하고 있습니다.':'인쇄를 준비하고 있습니다.');
 let timer;
 const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{job.cancelled=true;reject(Object.assign(Error('CONTRACT_PRINT_TIMEOUT'),{code:'CONTRACT_PRINT_TIMEOUT'}));},20000);});
 const wait=task=>Promise.race([Promise.resolve(task),deadline]);
 job.task=(async()=>{
  if(!await wait(snote165ContractCustomerReady(actor,car,view))||!current())return false;
  await wait(document.fonts?.ready);if(!current())return false;
  if(!ctCompanyFieldsFit())return false;
  if(ctReadMoney('ct-deposit')+ctReadMoney('ct-interim')>ctReadMoney('ct-total-price')){toast('계약금과 중도금의 합계가 매매금액을 초과합니다.');return false;}
  if(!$('ct-contract-date').value||!$('ct-plate').value.trim()||!$('ct-seller-name').value.trim()){toast('계약일·차량번호·매도인을 입력해주세요.');return false;}
  if(!fitContractSpecial()){toast('특약사항이 A4 출력 공간을 초과합니다. 내용을 조금 줄여주세요.');$('ct-special').focus();return false;}
  const printDraftKey=snote165ContractDraftKey(),resource=snote170ContractPreparedResources();
  // A successful preview already has these scoped resources. Only failed loads
  // are retried, so opening the print dialog does not depend on a second RPC.
  const [logoReady,stampReady,accountsReady]=await wait(Promise.all([snote248PreparePrintLogos(resource.logo,current,$('contract-paper')),resource.stamp,resource.accounts]));
  if(!current()||!snote170ContractResourceCurrent(resource))return false;
  if(!logoReady)resource.logo=null;
  const paymentState=contractMode==='sale'?window.SnotePaymentAccounts?.documentState?.():null;
  if(!accountsReady||contractMode==='sale'&&paymentState?.ready!==true){resource.accounts=null;toast('입금계좌를 확인하지 못했습니다. 인쇄 버튼을 다시 눌러 주세요.');return false;}
  if(!stampReady||!['ready','missing'].includes(snote128StampState.status)){resource.stamp=null;toast('상사 도장을 불러오지 못했습니다. 등록 이미지를 확인한 뒤 인쇄 버튼을 다시 눌러 주세요.');return false;}
  if(window.snote222ContractSignature&&!await wait(window.snote222ContractSignature.ready())){toast('고객 서명 표시를 확인한 뒤 다시 인쇄해 주세요.');return false;}
  if(!current()||!snote170ContractResourceCurrent(resource))return false;
  if(printDraftKey!==snote165ContractDraftKey()){toast('인쇄 준비 중 입력 내용이 변경되었습니다. 현재 내용을 확인한 뒤 다시 인쇄해 주세요.');return false;}
  buildContractPrintPages();
  // Exact cloned stamps/signatures remain required. A failed cloned logo is
  // hidden for this print without changing the footer or the live preview.
  const printPages=$('contract-print-pages');
  const requiredImages=[...printPages.querySelectorAll('img')].filter(image=>{if(snote248OptionalDocumentLogo(image)||!image.getAttribute('src'))return false;for(let element=image;element&&!element.classList.contains('contract-print-copy');element=element.parentElement){const style=getComputedStyle(element);if(element.hidden||style.display==='none'||style.visibility==='hidden')return false;}return true;});
  await wait(Promise.all([Promise.all(requiredImages.map(image=>image.decode())),snote248PreparePrintLogos(Promise.resolve(true),current,printPages,{decode:true})]));
  if(!current()||!snote170ContractResourceCurrent(resource))return false;
  if(printDraftKey!==snote165ContractDraftKey()){toast('인쇄 준비 중 입력 내용이 변경되었습니다. 현재 내용을 확인한 뒤 다시 인쇄해 주세요.');return false;}
  if(resource.stamp!==snote128StampReady||!['ready','missing'].includes(snote128StampState.status)){toast('상사 도장이 변경되었습니다. 인쇄 버튼을 다시 눌러 주세요.');return false;}
  const latestPayment=contractMode==='sale'?window.SnotePaymentAccounts?.documentState?.():null;
  if(contractMode==='sale'&&(latestPayment?.ready!==true||latestPayment.version!==paymentState.version)){resource.accounts=null;toast('입금계좌가 변경되었습니다. 인쇄 버튼을 다시 눌러 주세요.');return false;}
  if(typeof zc75ScheduleContractSave==='function')zc75ScheduleContractSave(true);
  $('toast').style.display='none';snote248MaskUnavailablePrintLogos(printPages);job.prepared=true;
  if(image){
   const paper=printPages.querySelector('.contract-print-copy.dealer-copy');if(!paper)return false;
   const key=snote334DocumentVisualKey(paper),valid=()=>current()&&snote170ContractResourceCurrent(resource)&&printDraftKey===snote165ContractDraftKey()&&paper.isConnected&&snote334DocumentVisualKey(paper)===key&&resource.stamp===snote128StampReady&&['ready','missing'].includes(snote128StampState.status)&&(contractMode!=='sale'||window.SnotePaymentAccounts?.documentState?.().ready===true&&window.SnotePaymentAccounts.documentState().version===paymentState.version);
   const ok=await wait(snote334DownloadDocument(paper,'계약서_'+$('ct-plate').value+'.png',valid));if(!ok&&valid())toast('계약서 이미지를 준비하지 못했습니다. 다시 시도해 주세요.');return ok;
  }
  window.print();return true;
 })().catch(error=>{
  if(snote170ContractPrintJob===job&&snote165ContractViewCurrent(actor,car,view)){snote170ContractPrintResources=null;toast(image?'계약서 이미지를 준비하지 못했습니다. 다시 시도해 주세요.':error?.code==='CONTRACT_PRINT_TIMEOUT'?'인쇄 준비가 지연되고 있습니다. 잠시 후 인쇄 버튼을 다시 눌러 주세요.':'인쇄 자료를 불러오지 못했습니다. 인쇄 버튼을 다시 눌러 주세요.');}
  return false;
 }).finally(()=>{
  clearTimeout(timer);
  if(snote170ContractPrintJob===job){snote170ContractPrintJob=null;for(const button of buttons){button.disabled=false;button.removeAttribute('aria-busy');button.title=button.hasAttribute('data-document-download')?'이미지 다운로드':'계약서 인쇄';}}
 });
 return job.task;
}


/* v1.27: label-oriented VIN OCR, runs entirely in the browser. No full OCR text is retained. */
const VIN_TESSERACT_SRC='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
let vinOcrLoader=null,vinOcrRunning=false,vinOcrRequest=0,vinAutofillTask=null;
let vinOcrState={level:'info',message:'등록증을 첨부하면 자동 인식합니다.',candidate:null};
let vinOcrCandidateContext=null;
const VIN_PATTERN=/^[A-HJ-NPR-Z0-9]{17}$/;
function vinIsValid(v){return VIN_PATTERN.test(v)&&/[A-Z]/.test(v)&&((v.match(/[0-9]/g)||[]).length>=3)}
function vinCandidates(raw,nearLabel=false){
 const found=new Map(),lines=String(raw||'').normalize('NFKC').toUpperCase().split(/\r?\n/);
 const add=(text,isNear)=>{
   const rawWord=String(text||'').replace(/[^A-Z0-9]/g,'');
   if(rawWord.length!==17)return;
   const corrections=(rawWord.match(/[IOQ]/g)||[]).length;
   const cleaned=rawWord.replace(/[IOQ]/g,c=>c==='I'?'1':'0');
   if(!vinIsValid(cleaned))return;
   const score=(isNear?12:0)+(corrections?0:6);
   const old=found.get(cleaned);
   if(!old||score>old.score)found.set(cleaned,{vin:cleaned,score,corrected:corrections>0,nearLabel:isNear});
 };
 for(const line of lines){
   const near=nearLabel||/VIN|차대\s*번호|CHASSIS\s*(?:NO|NUMBER)/i.test(line);
   for(const m of line.matchAll(/(?<![A-Z0-9])([A-Z0-9]{17})(?![A-Z0-9])/g))add(m[1],near);
   const compact=line.replace(/\s+|[-_.:\\/]/g,'');
   for(const m of compact.matchAll(/(?:VIN|CHASSISNO|차대번호)([A-Z0-9]{17})/g))add(m[1],true);
   for(const m of line.matchAll(/(?<![A-Z0-9])([A-Z0-9]{6,}(?:[\s.\-]+[A-Z0-9]{2,}){1,5})(?![A-Z0-9])/g))add(m[1],near);
 }
 return [...found.values()].sort((a,b)=>b.score-a.score);
}
function vinParseTSV(tsv){
 if(!tsv||typeof tsv!=='string')return [];
 const rows=tsv.split(/\r?\n/),header=rows.shift()?.split('\t')||[], ix=k=>header.indexOf(k);
 if(ix('text')<0||ix('left')<0||ix('top')<0)return [];
 const groups=new Map();
 for(const row of rows){
   const c=row.split('\t');if(c[ix('level')]!=='5')continue;
   const t=(c[ix('text')]||'').trim();if(!t)continue;
   const x=Number(c[ix('left')]),y=Number(c[ix('top')]),w=Number(c[ix('width')]),h=Number(c[ix('height')]);
   if(![x,y,w,h].every(Number.isFinite)||w<=0||h<=0)continue;
   const k=[ix('block_num'),ix('par_num'),ix('line_num')].map(i=>c[i]||'').join(':');
   const obj={text:t,bbox:{x0:x,y0:y,x1:x+w,y1:y+h},confidence:Number(c[ix('conf')])||0};
   if(!groups.has(k))groups.set(k,[]);groups.get(k).push(obj);
 }
 return [...groups.values()].map(words=>({words,text:words.map(x=>x.text).join(' '),bbox:vinUnionBoxes(words.map(x=>x.bbox))}));
}
function vinUnionBoxes(boxes){return {x0:Math.min(...boxes.map(x=>x.x0)),y0:Math.min(...boxes.map(x=>x.y0)),x1:Math.max(...boxes.map(x=>x.x1)),y1:Math.max(...boxes.map(x=>x.y1))}}
function vinGetLines(data){
 if(data?.tsv){const parsed=vinParseTSV(data.tsv);if(parsed.length)return parsed}
 const lines=[];
 for(const block of data?.blocks||[])for(const para of block.paragraphs||[])for(const line of para.lines||[]){
   const words=(line.words||[]).filter(w=>w.text&&w.bbox).map(w=>({text:w.text,bbox:w.bbox,confidence:w.confidence||0}));
   if(words.length)lines.push({words,text:line.text||words.map(w=>w.text).join(' '),bbox:line.bbox||vinUnionBoxes(words.map(w=>w.bbox))});
 }
 return lines;
}
function vinLabelLikelihood(text){
 const s=String(text||'').normalize('NFKC').replace(/[\s:：().\[\]·]/g,'').toUpperCase();
 if(s.includes('차대번호')||s.includes('車臺番號'))return 100;
 if(/(?:CHASSIS(?:NUMBER|NO)?|VEHICLEIDENTIFICATIONNUMBER)/.test(s))return 92;
 if(/(?:^|[^A-Z])VIN(?:$|[^A-Z])/.test(' '+text.toUpperCase()+' '))return 85;
 if(s.includes('차대')&&s.includes('번호'))return 80;
 if(s.includes('차대')||s.includes('대번호'))return 49;
 return 0;
}
function vinFindLabels(lines,imageW,imageH){
 const labels=[];
 for(const line of lines){
   const words=line.words||[];if(!words.length)continue;
   for(let i=0;i<words.length;i++){
     for(let n=1;n<=Math.min(3,words.length-i);n++){
       const candidate=words.slice(i,i+n),txt=candidate.map(x=>x.text).join('');
       const lk=vinLabelLikelihood(txt);
       if(lk<49)continue;
       const b=vinUnionBoxes(candidate.map(x=>x.bbox));
       if(b.x0>=imageW||b.y0>=imageH)continue;
       labels.push({bbox:b,confidence:lk,text:txt});
     }
   }
   if(!labels.some(x=>Math.abs(x.bbox.y0-line.bbox.y0)<5)){
     const lk=vinLabelLikelihood(line.text);if(lk>=80)labels.push({bbox:line.bbox,confidence:lk-20,text:line.text});
   }
 }
 labels.sort((a,b)=>b.confidence-a.confidence);
 return labels.filter((item,i)=>labels.findIndex(x=>Math.abs(x.bbox.x0-item.bbox.x0)<18&&Math.abs(x.bbox.y0-item.bbox.y0)<16)===i).slice(0,4);
}
function vinLabelRois(labels,w,h){
 const out=[];
 for(const label of labels){
   const b=label.bbox,rh=Math.max(17,b.y1-b.y0),baseX=b.x1;
   let left=Math.max(0,Math.round(baseX+Math.max(2,rh*.20)));
   let top=Math.max(0,Math.round(b.y0-rh*.85));
   let width=Math.min(w-left,Math.max(Math.round(w*.33),Math.round(w*.70-left)));
   let height=Math.min(h-top,Math.max(Math.round(rh*2.6),40));
   if(width>60&&height>12)out.push({left,top,width,height,confidence:label.confidence,kind:'right'});
   left=Math.max(0,Math.round(b.x0-rh*.3));
   width=Math.min(w-left,Math.max(Math.round(w*.60),Math.round(w*.83-left)));
   top=Math.max(0,Math.round(b.y0-rh*.75));height=Math.min(h-top,Math.max(Math.round(rh*2.3),35));
   if(width>60&&height>12)out.push({left,top,width,height,confidence:label.confidence-10,kind:'row'});
 }
 return out;
}
async function loadVinOcrEngine(){
 if(window.Tesseract?.createWorker)return window.Tesseract;
 if(!vinOcrLoader)vinOcrLoader=new Promise((resolve,reject)=>{
   const script=document.createElement('script');script.src=VIN_TESSERACT_SRC;script.async=true;script.crossOrigin='anonymous';
   script.onload=()=>window.Tesseract?.createWorker?resolve(window.Tesseract):reject(new Error('OCR 엔진을 초기화하지 못했습니다.'));
   script.onerror=()=>reject(new Error('문자 인식 엔진 다운로드에 실패했습니다. 인터넷 연결을 확인해주세요.'));
   document.head.appendChild(script);
 }).catch(e=>{vinOcrLoader=null;throw e});
 return vinOcrLoader;
}
function showVinOcrState(level,message,candidate=null){
 vinOcrState={level,message,candidate};
 vinOcrCandidateContext=candidate?{view:snoteVehicleViewContext(),request:vinOcrRequest,prior:$('detail-vin')?.value||''}:null;
 const zone=$('registration-ocr-zone'),copy=$('registration-ocr-message'),result=$('registration-ocr-result'),val=$('registration-ocr-candidate');
 if(!zone||!copy||!result)return;
 zone.dataset.level=level;copy.textContent=message;result.classList.toggle('visible',!!candidate);
 if(candidate)val.textContent=candidate;
 zone.classList.toggle('visible',activeDocTab==='registration');
}
function updateVinOcrTab(){const zone=$('registration-ocr-zone');if(zone)zone.classList.toggle('visible',activeDocTab==='registration')}
async function applyVinOCRCandidate(){
 const candidate=vinOcrState.candidate,context=vinOcrCandidateContext,input=$('detail-vin');
 const current=()=>!!context&&context===vinOcrCandidateContext&&context.request===vinOcrRequest&&snoteVehicleSameView(context.view)&&!isAccountant()&&!window.SnoteSharedVehicleDetail?.active()&&canManageCar(context.view.car);
 if(!candidate||!vinIsValid(candidate)||!current()||!input||input.readOnly||input.disabled)return;
 if(input.value!==context.prior&&input.value.trim().toUpperCase()!==candidate){const prior=input.value,valid=()=>current()&&input.value===prior;if(!await window.snoteConfirm('입력한 차대번호를 인식한 번호로 변경하시겠습니까?',{isCurrent:valid})||!valid())return;}
 if(!current())return;input.value=candidate;input.classList.add('vin-ocr-filled');input.dispatchEvent(new Event('input',{bubbles:true}));
 showVinOcrState('success',`차대번호 ${candidate}를 입력했습니다. 사진과 대조한 뒤 ‘변경사항 저장’을 눌러주세요.`);
}
function dismissVinOCRCandidate(){showVinOcrState('info','추출 결과를 적용하지 않았습니다. 기존 차대번호는 유지됩니다.')}
function snote325FinishVinAutofill(job=vinAutofillTask,cancel=true){
 if(!job||vinAutofillTask!==job)return;
 vinAutofillTask=null;if(cancel&&vinOcrRequest===job.request)vinOcrRequest++;
 clearTimeout(job.timeout);clearInterval(job.guard);job.controller.abort();job.resolveCancel?.(false);vinOcrRunning=false;updateVehicleVINAction();
}
function vinOcrReset(){window.SnoteRegistrationDetail?.reset();snote334FinishRegistrationAnalysis();snote325FinishVinAutofill();vinOcrRequest++;vinOcrRunning=false;vinOcrState={level:'info',message:'등록증을 첨부하면 자동 인식합니다.',candidate:null};const input=$('detail-vin');if(input)input.classList.remove('vin-ocr-filled');const registrationStatus=$('detail-registration-analysis');if(registrationStatus){registrationStatus.textContent='';registrationStatus.hidden=true;}showVinOcrState('info',vinOcrState.message);updateVehicleVINAction();}
function updateVehicleVINAction(){
 const button=$('detail-vin-autofill'),analysis=$('detail-vin-analysis');if(!button){if(analysis)analysis.hidden=true;return;}
 const view=snoteVehicleViewContext(),input=$('detail-vin'),allowed=!!view&&!isAccountant()&&!window.SnoteSharedVehicleDetail?.active()&&canManageCar(view.car),present=allowed&&carFiles(view.id).some(item=>item.group==='registration'&&item.ownerId===view.car.ownerId&&(item.blob||item.filePath)),missing=['detail-plate','detail-registration-format','detail-manufacture-year-month','detail-vin','detail-year'].some(id=>!$(id)?.value.trim()),busy=vinOcrRunning===true||!!snote334RegistrationJob;
 const needEvidence=window.SnoteRegistrationDetail?.update(allowed);
 button.hidden=!allowed;button.disabled=!allowed||(!missing&&!needEvidence)||busy||!!input?.readOnly||!!input?.disabled;button.setAttribute('aria-disabled',String(button.disabled||!present));button.setAttribute('aria-busy',String(busy));
 if(analysis)analysis.hidden=!allowed||!busy;
}
async function snote334RecognizeVisionFields(imageBlob,active,signal,onProgress=()=>{},taxReview=false,verifyMeasures=false){
 if(/(^|\.)preview\.chatgpt\.site$/i.test(location.hostname.replace(/\.$/,'')))throw Error('미리보기에서는 등록증을 전송할 수 없습니다.');
 const cloud=window.zc86Cloud;
 if(!cloud?.ready||typeof cloud.getAccessToken!=='function')throw Error('로그인을 확인한 뒤 다시 시도해 주세요.');
 if(location.protocol!=='https:'&&location.hostname!=='localhost')throw Error('보안 연결에서 등록증 분석을 사용해 주세요.');
 if(!['image/jpeg','image/png','image/webp'].includes(imageBlob?.type))throw Error('JPG, PNG 또는 WEBP 등록증 이미지를 사용해 주세요.');
 // Share the registration upload's token and OCR-only image conversion. The
 // saved original is unchanged, and this action never falls back to Tesseract.
 onProgress(8,'Google Vision 인증 확인');const token=await cloud.getAccessToken();if(!active()||signal.aborted)return null;
 if(!token)throw Error('로그인 세션이 만료되었습니다. 다시 로그인해 주세요.');
 onProgress(14,'등록증 이미지 준비');const ocrFile=await snote201OcrImage(imageBlob,active);if(!active()||signal.aborted||!ocrFile)return null;
 onProgress(22,'Google Vision 문서 분석 중');
 const response=await fetch('/api/ocr',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':ocrFile.type,Accept:'application/json',...(taxReview?{'X-Snote-Tax-Evidence':'1'}:{})},body:ocrFile,signal,cache:'no-store',redirect:'error'});
 if(!active()||signal.aborted)return null;
 if(!(response.headers.get('content-type')||'').includes('application/json'))throw Error('등록증 분석 응답을 확인하지 못했습니다. 다시 시도해 주세요.');
 const payload=await response.json();if(!active()||signal.aborted)return null;
 if(!response.ok)throw Error(response.status===401||response.status===403?'로그인과 차량 접근 권한을 확인한 뒤 다시 시도해 주세요.':'등록증 분석에 실패했습니다. 잠시 후 다시 시도해 주세요.');
 if(payload?.ok!==true||payload.engine!=='google-vision'||!payload.fields||typeof payload.fields!=='object'||Array.isArray(payload.fields))throw Error('Google Vision 분석 결과를 확인하지 못했습니다. 다시 시도해 주세요.');
 const result=snote346RegistrationResult(Object.fromEntries(zc77Fields.map(key=>[key,typeof payload.fields[key]==='string'?payload.fields[key].normalize('NFC').trim():''])));
 if(taxReview){
  result.taxEvidence=payload.taxEvidence||null;
  // The purchase flow consumes its one-use mask approval before upload.
  // Only re-read the exact image sent to Vision, in its original coordinates.
  if(verifyMeasures&&payload.measureCheck&&result.taxEvidence&&!result.taxEvidence.conflicts?.length){
   const candidates=await window.SnoteRegistrationZero?.checkMeasurements?.(ocrFile,payload.measureCheck,()=>active()&&!signal.aborted);
   if(!active()||signal.aborted)return null;
   if(candidates)result.measureCandidates=candidates;
  }
  // Read every accepted cell again on this device and look at the empty ones.
  // A reader that cannot load simply confirms nothing.
  if(verifyMeasures&&payload.cellCheck&&result.taxEvidence&&!result.taxEvidence.conflicts?.length){
   const reader=window.SnoteRegistrationSecondRead,live=()=>active()&&!signal.aborted;
   const again=await reader?.check?.(ocrFile,payload.cellCheck,result.taxEvidence,live,undefined,{first:verifyMeasures.uncertain?.()||[]});
   if(!live())return null;
   const filled=await reader?.fill?.(ocrFile,payload.cellCheck,live);
   if(!live())return null;
   result.secondRead={again:again||{},filled:filled||{}};
  }
  if(payload.zeroCheck&&result.taxEvidence?.maxPayloadKg===null){
   const verified=await window.SnoteRegistrationZero?.check(ocrFile,payload.zeroCheck);
   if(!active()||signal.aborted)return null;
   if(verified)result.payloadZeroCandidate=true;
  }
 }
 return result;
}
async function snote325RecognizeVisionVIN(imageBlob,active,signal){const fields=await snote334RecognizeVisionFields(imageBlob,active,signal);return fields?{...fields,vision:true,vin:fields.vin.toUpperCase()}:null;}
let snote334RegistrationJob=null;
function snote334RegistrationStatus(job,copy,tone=''){if(job&&!snoteVehicleSameView(job.view))return;const node=$('detail-registration-analysis');if(node){node.textContent=copy;node.dataset.tone=tone;node.hidden=!copy;}}
function snote334FinishRegistrationAnalysis(job=snote334RegistrationJob){if(!job||snote334RegistrationJob!==job)return;snote334RegistrationJob=null;clearInterval(job.guard);clearTimeout(job.timer);job.controller.abort();window.SnoteRegistrationFieldReview?.reset();updateVehicleVINAction();}
function snote334RegistrationCanonical(car){return JSON.stringify(['id','ownerId','plate','model','make','group','generation','grade','subgrade','year','yearMonth','vin','registrationFormat','manufactureYearMonth','registrationEvidence','registrationDates'].map(key=>[key,car[key]??null]));}
function snote334RegistrationDraftValues(){let model;try{model=getDetailModel().model;}catch{model=$('detail-model')?.value||'';}return{plate:$('detail-plate')?.value||'',model,year:$('detail-year')?.value||'',vin:$('detail-vin')?.value||'',registrationFormat:$('detail-registration-format')?.value||'',manufactureYearMonth:$('detail-manufacture-year-month')?.value||''};}
function snote334RegistrationComparable(key,value){const text=String(value||'').normalize('NFC').trim();if(key==='year')return /^\d{4}(?:-\d{2})?$/.test(text)?text.slice(0,4):text;if(key==='plate')return snote334PlateKey(text);if(key==='vin')return text.replace(/\s/g,'').toUpperCase();if(key==='model')return text.replace(/([가-힣])\s+(?=[가-힣0-9])/gu,'$1');return text;}
function snote334ApplyRegistrationDraft(job,rows){if(!job.current())return 0;const controls={plate:'detail-plate',year:'detail-year',vin:'detail-vin',registrationFormat:'detail-registration-format',manufactureYearMonth:'detail-manufacture-year-month'};let identity=null;if(rows.some(row=>row.key==='model')){try{identity=getDetailModel();}catch{return 0;}}let count=0;for(const row of rows){if(row.key==='model'){$('detail-model').dataset.snote334OcrIdentity=JSON.stringify(identity);$('detail-model').value=row.after;$('detail-model-wrapper').style.display='flex';$('detail-model').dispatchEvent(new Event('input',{bubbles:true}));count++;}else{const field=$(controls[row.key]);if(!field||field.disabled||field.readOnly)continue;field.value=row.after;if(row.key==='vin')field.classList.add('vin-ocr-filled');field.dispatchEvent(new Event('input',{bubbles:true}));count++;}}job.expected=snoteVehicleDraftSignature();snoteRefreshVehiclePresentation();return count;}
async function snote334AnalyzeSavedRegistration(){const view=snoteVehicleViewContext();if(!view||isAccountant()||window.SnoteSharedVehicleDetail?.active()||!canManageCar(view.car))return false;const record=carFiles(view.id).find(row=>row.group==='registration'&&row.ownerId===view.car.ownerId&&(row.blob||row.filePath));if(!record){toast('자동차 등록증을 먼저 등록하세요');return false;}return snote334RegistrationUploadOCR(null,view.id,{recordId:record.id});}
async function snote334ReceiveRegistrationAnalysis({actor,carId,recordId,fields,file}){if(currentUser!==actor||isAccountant()||!['buy','companyBuy'].includes(route))return false;const car=cars.find(row=>row.id===carId&&row.ownerId===actor.username);if(!car)return false;if(!await closeVehicle())return false;if(currentUser!==actor||isAccountant()||!['buy','companyBuy'].includes(route)||!cars.includes(car))return false;openVehicle(carId);if(!snoteVehicleViewContext()||activeCarId!==carId)return false;return snote334RegistrationUploadOCR(file,carId,{recordId,fields});}
// Write only confirmed registration fields. Never submit the whole edit form
// from an OCR response: it also owns finance, tax, sales and memo drafts.
async function snoteSaveRegistrationEvidence(job){
 const {context,view}=job,car=view.car;
 if(!job.current()||snoteVehicleSaveTask||snoteVehicleCloseTask||snoteVehicleUnconfirmedWrite||
    !snoteVehicleDraftBase||!snoteVehicleSameView(snoteVehicleDraftBase.context)||snote334MediaConflictCurrent())return false;
 const state=window.snoteVehicleWriteState?.(car.id);
 if(context.cloud&&(!state||state.key!==context.scopeKey||state.pending||state.saving||job.cloud.conflict||
   !window.snoteVehicleEditBridge?.context(String(car.id))?.canWrite))return false;
 const patch=window.SnoteRegistrationDetail.patch(car);
 if(!patch)return false;
 const evidence=patch.registrationEvidence,previous={...car};
 if(!car.registrationFormat&&evidence.format)patch.registrationFormat=snote334RegistrationFormat(evidence.format);
 if(!car.manufactureYearMonth&&evidence.manufactureYearMonth)patch.manufactureYearMonth=snote346ManufactureYearMonth(evidence.manufactureYearMonth);
 if(!car.year&&!car.yearMonth)Object.assign(patch,readDetailYearPatch(car));
 snoteRevokeChangedRegistrationReview(car,patch);
 const submitted=job.expected,save={context,promise:null};
 snoteVehicleSaveTask=save;snoteVehicleSaveBusy(true);
 save.promise=(async()=>{
  function revert(){
   for(const key of Object.keys(patch)){
    if(car[key]!==patch[key])continue;
    if(Object.hasOwn(previous,key))car[key]=previous[key];else delete car[key];
   }
  }
  try{
   if(!job.current())return false;
   Object.assign(car,patch);
   if(!persistCars(car.ownerId)){revert();return false;}
   job.canonical=snote334RegistrationCanonical(car);
   const pending={context,submitted,revision:state?.revision,undo(){
    if(!snoteVehicleCurrent(context))return false;
    revert();if(persistCars(car.ownerId))return true;
    Object.assign(car,patch);return false;
   }};
   snoteVehicleUnconfirmedWrite=pending;
   if(context.cloud){
    const ack=await job.cloud.flush();
    if(!snoteVehicleCurrent(context)||ack?.ok!==true||job.cloud.conflict)return false;
   }
   if(snoteVehicleUnconfirmedWrite===pending)snoteVehicleUnconfirmedWrite=null;
   if(!snoteVehicleCurrent(context))return false;
   snoteVehicleDraftBase=snoteVehicleDraftBaseline(context,submitted);
   if(!job.current())return false;
   window.SnoteRegistrationDetail.bind(car);snoteVehicleRememberDraft();
   return true;
  }catch{return false;}
  finally{
   if(snoteVehicleSaveTask===save){snoteVehicleSaveTask=null;if(snoteVehicleCurrent(context))snoteVehicleSaveBusy(false);}
  }
 })();
 return save.promise;
}
const snote334LearnedFamilies=new WeakMap();
function snote334IndependentFamily(car){
 if(car.registrationEvidence?.assisted||car.registrationEvidence?.reviewed===false)return false;
 const learned=snote334LearnedFamilies.get(car);
 return !learned||car.make!==learned.make||car.group!==learned.group;
}
// Unclassified legacy records open with a default manual option. Keep their
// original display name, and never replace a selection or invent a trim.
function snote334DraftFamily(job,family){
 const car=job.view.car,make=$('detail-make'),model=$('detail-model');
 if(!family||!job.current()||job.dirty||car.make&&car.make!==family.make||car.group||car.generation||car.grade||car.subgrade||car.taxonomyCatalogRef)return false;
 if(make.value&&make.value!=='__manual__'&&make.value!==family.make||
    ['group','generation','grade','grade-custom'].some(k=>$('detail-'+k).value))return false;
 if(![...make.options].some(o=>o.value===family.make)||!domesticTaxonomy().some(row=>
    row.make===family.make&&row.group===family.group&&row.manufacturer_code+'/'+row.model_group_code===family.familyCode))return false;
 make.value=family.make;fillDetailCatalog('group');
 $('detail-group').value=family.group;fillDetailCatalog('model');
 if(model.value.trim())model.dataset.snote334OcrIdentity=JSON.stringify({make:family.make,group:family.group});
 syncDetailCatalog();
 job.expected=snoteVehicleDraftSignature();snoteRefreshVehiclePresentation();
 return true;
}
async function snote334RegistrationUploadOCR(file,carId,options={}){
 if(snoteVehicleSaveTask&&snoteVehicleCurrent(snoteVehicleSaveTask.context))return false;
 snote334FinishRegistrationAnalysis();snote325FinishVinAutofill();const view=snoteVehicleViewContext(),context=snoteVehicleContext();if(!view||!context||view.id!==carId||isAccountant()||window.SnoteSharedVehicleDetail?.active()||!canManageCar(view.car))return false;
 let source=carFiles(carId).find(row=>row.id===options.recordId&&row.group==='registration'&&row.ownerId===view.car.ownerId);if(!source)return false;const controller=new AbortController(),job={view,context,recordId:source.id,path:source.filePath||'',cloud:window.zc86Cloud,canonical:snote334RegistrationCanonical(view.car),expected:snoteVehicleDraftSignature(),dirty:snoteVehicleHasChanges(),controller,guard:null,timer:null};
 const scopeCurrent=()=>snote334RegistrationJob===job&&snoteVehicleSameView(view)&&snoteVehicleCurrent(context)&&window.zc86Cloud===job.cloud&&!isAccountant()&&!window.SnoteSharedVehicleDetail?.active()&&canManageCar(view.car)&&carFiles(carId).some(row=>row.id===job.recordId&&row.group==='registration'&&row.ownerId===view.car.ownerId&&(row.filePath||'')===job.path);
 job.current=()=>scopeCurrent()&&!controller.signal.aborted&&snoteVehicleDraftSignature()===job.expected&&snote334RegistrationCanonical(view.car)===job.canonical;snote334RegistrationJob=job;updateVehicleVINAction();snote334RegistrationStatus(job,'등록증 정보를 분석하고 있습니다.','working');
 job.guard=setInterval(()=>{if(!job.current()){if(scopeCurrent())snote334RegistrationStatus(job,'입력 내용이 변경되어 분석값을 적용하지 않았습니다. 등록증 분석을 다시 눌러 확인해 주세요.','warning');snote334FinishRegistrationAnalysis(job);}},150);job.timer=setTimeout(()=>{if(scopeCurrent())snote334RegistrationStatus(job,'등록증 분석 시간이 초과되었습니다. 다시 분석해 주세요.','warning');snote334FinishRegistrationAnalysis(job);},60000);
 try{
  let fields=options.fields,identityCheck='unknown';
  const needsLocalIdentity=!fields,local={};
  if(needsLocalIdentity){
   if(/(^|\.)preview\.chatgpt\.site$/i.test(location.hostname.replace(/\.$/,'')))throw Error('미리보기에서는 등록증을 열 수 없습니다.');
   if(!file){if(source.filePath)source=await snoteEnsureVehicleMedia(source);if(!job.current())return false;file=source?.blob;}
   if(!(file instanceof Blob))throw Error('등록증 이미지를 불러오지 못했습니다.');
   const scan=await SnoteRegistrationCrop.purchase(file,job.current);
   if(!job.current())return false;
   if(!scan?.blob?.size||!SnoteRegistrationCrop.masked(scan.blob))throw Error(SnoteRegistrationCrop.advice?.(file)||'등록증을 구분하지 못해 전송하지 않았습니다. 등록증 한 장만 크게 촬영해 주세요.');
   fields=await snote334RecognizeVisionFields(scan.blob,job.current,controller.signal,undefined,true);
   if(!job.current())return false;
   if(fields&&scan.verify&&(fields.taxEvidence||!fields.plate||!fields.vin)){
    try{identityCheck=await scan.verify({plate:view.car.plate,vin:view.car.vin},job.current,local);}
    catch{identityCheck='unknown';}
    if(!job.current())return false;
    if(identityCheck==='mismatch')throw Error('등록증의 차량번호 또는 차대번호가 현재 차량과 달라 입력하지 않았습니다.');
    // A newly read identifier is a draft. It cannot establish a match
    // against a missing value or authorize an automatic write.
    for(const key of ['plate','vin']){
     if(!view.car[key]&&!fields[key]&&local[key])fields[key]=local[key];
    }
   }
  }
  if(!fields||!job.current())return false;
  const detail=window.SnoteRegistrationDetail, extra=await detail?.prepare(fields);
  if(!job.current())return false;
  const before=snote334RegistrationDraftValues(),rows=[];
  // Reuse the verified local identifiers for a *draft* only. An inferred
  // value must never authorize verification, an automatic save or a vote.
  const prior=!needsLocalIdentity&&snote201FormatChecks.get(file);
  let cross=null;
  if(needsLocalIdentity&&extra?.data&&identityCheck==='match'&&local.vin&&!job.dirty&&
     !extra.data.conflicts?.length&&detail.verified(view.car,fields,identityCheck)){
   cross=snoteRegistrationCrossCheck({...extra.data,vin:local.vin,plate:local.plate});
   if(cross&&!cross.blocked){
    const supplied=cross.fill;
    if(supplied.model&&!$('detail-evidence-model')?.value)extra.data.model=supplied.model;
    if(supplied.registrationFormat&&!before.registrationFormat)extra.data.registrationFormat=supplied.registrationFormat;
    if(!Object.keys(supplied).some(k=>extra.data[k]===supplied[k]))cross=null;
   }
  }
  const assisted=!!(prior?.assisted||cross);
  if(extra&&assisted)extra.assisted=true;
  for(const key of zc77Fields){
   if(key==='model'&&cross?.fill?.model&&before.model)continue;
   const sourceKey=key==='year'?'modelYear':key;
   if(fields.taxEvidence?.conflicts?.includes(sourceKey))continue;
   // Use the same validated cells as a new purchase. Do not revive a
   // rejected field or infer the model year from a registration date.
   const raw=fields.taxEvidence&&key!=='plate'&&key!=='vin'?extra?.data[sourceKey]:fields[key];
   const value=key==='model'?zc77Sanitize(key,raw):String(raw||'').normalize('NFC').trim();
   if(!value||!zc77Valid(key,value)||snote334RegistrationComparable(key,before[key])===snote334RegistrationComparable(key,value))continue;
   rows.push({key,before:String(before[key]||''),after:value});
  }
  const plateMismatch=rows.some(row=>row.key==='plate'&&row.before.trim()),empty=rows.filter(row=>!row.before.trim()),different=rows.filter(row=>!!row.before.trim());let applied=0;
  // Never populate an empty field from a different vehicle before review.
  const idConflict=plateMismatch||different.some(row=>row.key==='vin')||['plate','vin'].some(k=>fields[k]&&!zc77Valid(k,fields[k]));
  const evidence=extra?.data||fields,format=evidence.registrationFormat;
  let check=null;
  if(!assisted&&!idConflict&&format&&(!before.registrationFormat||before.registrationFormat===format)&&
     (!needsLocalIdentity||identityCheck==='match')&&detail?.verified(view.car,fields,identityCheck)){
   // Saved identifiers never become observations. The local reader must
   // confirm them on this image, or the existing wizard result is reused.
   check=needsLocalIdentity
    ?await snote201CompareFormat({model:evidence.model,registrationFormat:format,vin:local.vin,plate:local.plate},evidence,job.current,extra?.family)
    :snote201WizardCheck(file,fields);
   if(!job.current())return false;
  }
  if(!idConflict&&empty.length)applied+=snote334ApplyRegistrationDraft(job,empty);
  const review=idConflict?rows:different;if(review.length){await window.SnoteFeatures.load('registrationReview');if(!job.current())return false;const selected=await window.SnoteRegistrationFieldReview.choose({rows:review,isCurrent:job.current,plateMismatch,signal:controller.signal});if(!job.current())return false;if(selected)applied+=snote334ApplyRegistrationDraft(job,review.filter(row=>selected.includes(row.key)));}
  if(!job.current())return false;
  let saved=false;
  if(extra&&!idConflict){
   const result=detail.populate(extra,fields.payloadZeroCandidate);
   if(!result||result.conflict)check=null;
   if(result?.changed)applied++;
   job.expected=snoteVehicleDraftSignature();snoteRefreshVehiclePresentation();
   // Identifier cells are masked before transmission. A returned number
   // can never substitute for a local match on the source document.
   if(!assisted&&(!needsLocalIdentity||identityCheck==='match')&&result?.changed&&!result.conflict&&!job.dirty&&!different.length&&empty.every(row=>['registrationFormat','manufactureYearMonth','year'].includes(row.key))&&detail.verified(view.car,fields,identityCheck)){
    saved=await snoteSaveRegistrationEvidence(job);
    if(!job.current())return false;
   }
  }
  // Stage classification after the separate evidence-only save so it
  // remains a visible, unsaved draft until the user confirms the change.
  const classified=!check?.blocked&&check?.family&&$('detail-registration-format').value===format&&snote334DraftFamily(job,check.family);
  if(classified){
   if(check.learned)snote334LearnedFamilies.set(view.car,check.family);
   applied++;
  }
  let copy=saved?'등록증 추출 정보를 저장했습니다.':applied?'등록증 분석값을 입력했습니다. 아직 저장 전입니다. 변경사항 저장을 눌러 완료해 주세요.':rows.length?'기존 정보는 변경하지 않았습니다.':'등록증 정보가 기존 입력과 일치합니다. 인식되지 않은 항목은 직접 확인해 주세요.';
  if(cross?.note)copy+=' '+cross.note;
  if(check?.note)copy+=' '+check.note;
  if(classified)copy+=' 제조사와 차명을 확인한 뒤 변경사항을 저장하세요.';
  snote334RegistrationStatus(job,copy,check?.blocked?'warning':applied?'success':'info');if(applied){$('design-vehicle-primary')?.focus({preventScroll:true});toast(copy);}else if(!rows.length)toast(copy);return applied>0;
 }catch(error){if(scopeCurrent())snote334RegistrationStatus(job,error?.name==='AbortError'?'등록증 분석이 중단되었습니다. 다시 확인해 주세요.':error?.message||'등록증 정보를 분석하지 못했습니다.','warning');return false;}
 finally{if(scopeCurrent()&&(snoteVehicleDraftSignature()!==job.expected||snote334RegistrationCanonical(view.car)!==job.canonical))snote334RegistrationStatus(job,'입력 내용이 변경되어 분석값을 적용하지 않았습니다. 등록증 분석을 다시 눌러 확인해 주세요.','warning');snote334FinishRegistrationAnalysis(job);}
}
document.addEventListener('change',event=>{if(['detail-make','detail-group','detail-generation','detail-grade'].includes(event.target?.id))delete $('detail-model').dataset.snote334OcrIdentity;},true);
for(const type of['snote:auth-reset','pagehide'])window.addEventListener(type,()=>snote334FinishRegistrationAnalysis());
async function autofillVehicleVIN(){
 const view=snoteVehicleViewContext(),context=snoteVehicleContext(),input=$('detail-vin');
 if(!view||!context||isAccountant()||window.SnoteSharedVehicleDetail?.active()||!canManageCar(view.car)||!input||input.readOnly||input.disabled)return;
 if(input.value.trim()){updateVehicleVINAction();return;}
 if(vinOcrRunning||snote334RegistrationJob){toast('등록증을 분석하고 있습니다. 잠시 기다려주세요.');return;}
 let record=carFiles(view.id).find(item=>item.group==='registration'&&item.ownerId===view.car.ownerId&&(item.blob||item.filePath));
 if(!record){toast('자동차 등록증을 먼저 등록하세요');return;}
 const job={view,context,input,prior:input.value,recordId:record.id,filePath:record.filePath||'',ownerId:record.ownerId,cloud:window.zc86Cloud,request:++vinOcrRequest,controller:new AbortController(),resolveCancel:null,timeout:null,guard:null};
 const current=()=>vinAutofillTask===job&&job.request===vinOcrRequest&&snoteVehicleSameView(view)&&snoteVehicleCurrent(context)&&window.zc86Cloud===job.cloud&&!isAccountant()&&!window.SnoteSharedVehicleDetail?.active()&&canManageCar(view.car)&&$('detail-vin')===input&&!input.readOnly&&!input.disabled&&input.value===job.prior&&carFiles(view.id).some(item=>item.id===job.recordId&&item.group==='registration'&&item.ownerId===job.ownerId&&(item.filePath||'')===job.filePath);
 const cancelled=new Promise(resolve=>{job.resolveCancel=resolve;});vinAutofillTask=job;vinOcrRunning=true;updateVehicleVINAction();
 // Cover download, token renewal, conversion, request and body reading with one
 // budget. Cancellation also releases the UI when an SDK call cannot abort.
 job.timeout=setTimeout(()=>{if(current())toast('등록증 분석 시간이 초과되었습니다. 다시 시도해 주세요.');snote325FinishVinAutofill(job);},60000);
 job.guard=setInterval(()=>{if(!current())snote325FinishVinAutofill(job);},150);
 const work=async()=>{
  try{
   if(record.filePath)record=await snoteEnsureVehicleMedia(record);
   if(!current())return false;
   if(!(record?.blob instanceof Blob))throw Error('등록증 사진을 불러오지 못했습니다. 다시 시도해 주세요.');
   const result=await vinRecognizeMain(record.blob,job.request,()=>{},false,{vision:true,active:current,signal:job.controller.signal});
   if(!result||!current())return false;
   const plate=value=>String(value||'').normalize('NFKC').replace(/[\s.·-]/g,'');
   if(result.plate&&plate(result.plate)!==plate(view.car.plate)){toast('등록증 차량번호가 현재 차량과 다릅니다. 등록증을 확인해 주세요.');return false;}
   if(!vinIsValid(result.vin)){toast('차대번호를 정확히 인식하지 못했습니다. 등록증을 확인하고 직접 입력해 주세요.');return false;}
   job.applying=true;input.value=result.vin;input.classList.add('vin-ocr-filled');input.dispatchEvent(new Event('input',{bubbles:true}));
   toast('차대번호를 입력했습니다. 등록증과 대조한 뒤 변경사항을 저장해 주세요.');return true;
  }catch(error){if(current())toast(error?.name==='AbortError'?'등록증 분석이 중단되었습니다. 다시 시도해 주세요.':error?.message||'등록증 분석에 실패했습니다. 다시 시도해 주세요.');return false;}
 };
 try{return await Promise.race([work(),cancelled]);}finally{snote325FinishVinAutofill(job,false);}
}
for(const type of ['input','change'])document.addEventListener(type,event=>{if(!['detail-plate','detail-registration-format','detail-manufacture-year-month','detail-vin','detail-year'].includes(event.target?.id))return;if(event.target.id==='detail-vin'&&!vinAutofillTask?.applying)snote325FinishVinAutofill();updateVehicleVINAction();});
for(const type of ['snote:auth-reset','pagehide'])window.addEventListener(type,()=>snote325FinishVinAutofill());
async function vinImageCanvas(blob,limit=2600){
 let bitmap=null,img=null,url=null;
 try{
   if(blob instanceof HTMLCanvasElement)return blob;
   if(typeof createImageBitmap==='function')bitmap=await createImageBitmap(blob);
   else{url=URL.createObjectURL(blob);img=await new Promise((resolve,reject)=>{const a=new Image();a.onload=()=>resolve(a);a.onerror=reject;a.src=url;});}
   const w=bitmap?.width||img?.naturalWidth,h=bitmap?.height||img?.naturalHeight;
   if(!w||!h)throw Error('이미지를 열 수 없습니다.');
   const scale=Math.min(1,limit/Math.max(w,h)),canvas=document.createElement('canvas');canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
   canvas.getContext('2d').drawImage(bitmap||img,0,0,canvas.width,canvas.height);
   return canvas;
 }finally{bitmap?.close?.();if(url)URL.revokeObjectURL(url)}
}
function vinCropCanvas(original,r,variant='normal'){
 const x=Math.max(0,Math.min(original.width-1,Math.round(r.left))),y=Math.max(0,Math.min(original.height-1,Math.round(r.top)));
 const w=Math.min(original.width-x,Math.max(1,Math.round(r.width))),h=Math.min(original.height-y,Math.max(1,Math.round(r.height)));
 const scale=Math.min(3.6,Math.max(1,Math.min(2200/w,500/h))),canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
 const ctx=canvas.getContext('2d',{willReadFrequently:variant!=='normal'});ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(original,x,y,w,h,0,0,canvas.width,canvas.height);
 if(variant!=='normal'){
   const pixels=ctx.getImageData(0,0,canvas.width,canvas.height),d=pixels.data;
   let histogram=new Uint32Array(256),total=canvas.width*canvas.height,sum=0;
   for(let i=0;i<d.length;i+=4){const v=Math.round(.299*d[i]+.587*d[i+1]+.114*d[i+2]);histogram[v]++;sum+=v;}
   let threshold=125;
   let running=0,count=0,maxVariance=-1;const sumAll=histogram.reduce((v,n,i)=>v+i*n,0);
   for(let t=0;t<256;t++){count+=histogram[t];running+=t*histogram[t];if(!count||count===total)continue;const delta=running/count-(sumAll-running)/(total-count),variance=count*(total-count)*delta*delta;if(variance>maxVariance){maxVariance=variance;threshold=t}}
   for(let i=0;i<d.length;i+=4){let v=Math.round(.299*d[i]+.587*d[i+1]+.114*d[i+2]);v=variant==='binary'?(v>threshold?255:0):Math.max(0,Math.min(255,(v-128)*1.50+132));d[i]=d[i+1]=d[i+2]=v;}
   ctx.putImageData(pixels,0,0);
 }
 return canvas;
}
function vinStrongCandidate(results){
 // Multiple localized OCR passes agreeing on exactly the same VIN are stronger than a full-image regex match.
 const scores=new Map();
 for(const row of results){for(const candidate of row.candidates){
   const key=candidate.vin,found=scores.get(key)||{vin:key,score:0,passes:new Set(),corrected:false,localized:false};
   if(!found.passes.has(row.pass)){found.passes.add(row.pass);found.score+=row.bonus+candidate.score;}
   found.corrected ||= candidate.corrected;found.localized ||= !!row.localized;scores.set(key,found);
 }}
 return [...scores.values()].sort((a,b)=>b.score-a.score).map(x=>({...x,count:x.passes.size}));
}
async function vinReadFocused(worker,canvas,rois,lib,request){
 const reads=[],PSM=lib.PSM||{},pass=async(c,source,bonus,mode,localized)=>{
   if(request!==vinOcrRequest)return;
   await worker.setParameters({tessedit_pageseg_mode: mode==='line'?(PSM.SINGLE_LINE||'7'):(PSM.SPARSE_TEXT||'11'),tessedit_char_whitelist:'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 -'});
   const res=await worker.recognize(c);
   const candidates=vinCandidates(res?.data?.text||'',localized);
   if(candidates.length)reads.push({pass:source,bonus,candidates,localized});
 };
 for(let i=0;i<Math.min(rois.length,3);i++){
   const r=rois[i],normal=vinCropCanvas(canvas,r,'normal');
   await pass(normal,'r'+i+'-color',r.confidence/12, 'line',true);
   if(request!==vinOcrRequest)return reads;
   const bw=vinCropCanvas(canvas,r,'binary');
   await pass(bw,'r'+i+'-binary',r.confidence/12,'line',true);
   if(request!==vinOcrRequest)return reads;
   if(reads.some(x=>x.candidates.some(c=>!c.corrected))&&vinStrongCandidate(reads)[0]?.count>=2)break;
 }
 return reads;
}
async function vinRecognizeMain(imageBlob,request,progress,manual=false,opts={}){
 if(opts.vision===true)return snote325RecognizeVisionVIN(imageBlob,opts.active,opts.signal);
 const lib=await loadVinOcrEngine();
 if(request!==vinOcrRequest)return null;
 const canvas=await vinImageCanvas(imageBlob,manual?2600:2400);
 if(request!==vinOcrRequest)return null;
 let worker=null;
 try{
   if(manual){
     worker=await lib.createWorker('eng',1,{logger:progress});
     const roi={left:0,top:0,width:canvas.width,height:canvas.height,confidence:100};
     const reads=await vinReadFocused(worker,canvas,[roi],lib,request);
     return {reads,labels:[],manual:true};
   }
   showVinOcrState('working','1/3 · 등록증의 차대번호 항목 위치를 찾고 있습니다. (한글·영문)');
   try{worker=await lib.createWorker(['kor','eng'],1,{logger:progress});}
   catch(_){worker=await lib.createWorker('eng',1,{logger:progress});}
   if(request!==vinOcrRequest)return null;
   await worker.setParameters({tessedit_pageseg_mode:lib.PSM?.SPARSE_TEXT||'11',tessedit_char_whitelist:''});
   const overview=await worker.recognize(canvas,{}, {text:true,blocks:true,tsv:true});
   if(request!==vinOcrRequest)return null;
   let labels=vinFindLabels(vinGetLines(overview.data),canvas.width,canvas.height);
   const originalCandidates=vinCandidates(overview.data?.text||'');
   const reads=[];
   if(labels.length){
     showVinOcrState('working','2/3 · ‘차대번호’ 바로 오른쪽 칸을 확대하여 판독하고 있습니다.');
     await worker.reinitialize('eng');
     if(request!==vinOcrRequest)return null;
     reads.push(...await vinReadFocused(worker,canvas,vinLabelRois(labels,canvas.width,canvas.height),lib,request));
   }
   if(!reads.length){
     // Fallback to full-page possible VINs, never auto-accept a candidate that lacks a recognized label.
     showVinOcrState('working','3/3 · 글자 형태를 보정하고 다시 확인하고 있습니다.');
     if(originalCandidates.length)reads.push({pass:'full',bonus:-12,candidates:originalCandidates,localized:false});
     if(!originalCandidates.length){
       await worker.reinitialize('eng');
       await worker.setParameters({tessedit_pageseg_mode:lib.PSM?.SPARSE_TEXT||'11',tessedit_char_whitelist:'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 -'});
       const result=await worker.recognize(vinCropCanvas(canvas,{left:0,top:0,width:canvas.width,height:canvas.height},'contrast'));
       reads.push({pass:'fallback',bonus:-12,candidates:vinCandidates(result?.data?.text||''),localized:false});
     }
   }
   return {reads,labels,manual:false};
 }finally{try{await worker?.terminate?.()}catch(_){}}
}
async function runRegistrationVinOCR(imageBlob,carId,opts={}){
 if(vinOcrRunning){toast('차대번호를 인식하고 있습니다. 잠시 기다려주세요.');return}
 const view=opts.view||snoteVehicleViewContext();
 const current=()=>snoteVehicleSameView(view)&&view.id===carId&&!isAccountant()&&!window.SnoteSharedVehicleDetail?.active()&&canManageCar(view.car)&&(!opts.recordId||carFiles(carId).some(item=>item.id===opts.recordId&&item.group==='registration'));
 if(!view||!current())return;
 const request=++vinOcrRequest;
 vinOcrRunning=true;updateVehicleVINAction();showVinOcrState('working','등록증 분석을 준비 중입니다. 첫 사용 시 OCR 파일 다운로드가 필요합니다.');
 const progress=event=>{if(request!==vinOcrRequest)return;
   if(event?.status==='recognizing text'&&event.progress>=.80)showVinOcrState('working','차대번호 영역 문자를 분석하고 있습니다…');};
 try{
   const result=await vinRecognizeMain(imageBlob,request,progress,!!opts.manual);
   if(!result||request!==vinOcrRequest||!current())return;
   const ranked=vinStrongCandidate(result.reads),winner=ranked[0],input=$('detail-vin'),prior=input.value.trim().toUpperCase();
   if(!winner){showVinOcrState('warning','차대번호를 정확히 찾지 못했습니다. ‘차대번호 영역 직접 선택’을 눌러 등록증의 번호 부분만 지정해주세요.');return;}
   const unclear=ranked.length>1&&ranked[1].score>=winner.score*.75;
   const verified=winner.localized&&!winner.corrected&&!unclear&&(result.manual||winner.count>=2);
   if(!verified||prior&&prior!==winner.vin){
     const reason=winner.corrected?'0·1처럼 혼동될 수 있는 문자를 보정했습니다.':unclear?'서로 다른 차대번호 후보가 감지되었습니다.':!winner.localized?'등록증의 차대번호 위치를 확정하지 못했습니다.':'기존 번호와 비교가 필요합니다.';
     showVinOcrState('warning',`${reason} 사진과 대조하고 ‘차대번호 적용’을 눌러주세요.`,winner.vin);return;
   }
   input.value=winner.vin;input.classList.add('vin-ocr-filled');input.dispatchEvent(new Event('input',{bubbles:true}));
   showVinOcrState('success',`차대번호 ${winner.vin}를 자동 입력했습니다. 사진과 대조한 뒤 ‘변경사항 저장’을 눌러주세요.`);
 }catch(err){
   if(request===vinOcrRequest&&current()){
     console.warn('VIN OCR engine failed',err?.message||err);
     showVinOcrState('error','OCR 처리 중 문제가 발생했습니다. 차대번호 영역을 직접 선택해 재시도하거나 수동 입력해 주세요.');
   }
 }finally{if(request===vinOcrRequest){vinOcrRunning=false;updateVehicleVINAction();}}
}
let vinSelectCanvas=null,vinSelectSource=null,vinSelectStart=null,vinSelectRect=null,vinSelectRatio=1,vinSelectContext=null,vinSelectRecordId=null;
function vinDrawSelection(){
 const canvas=vinSelectCanvas,ctx=canvas?.getContext('2d');if(!ctx||!vinSelectSource)return;
 ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(vinSelectSource,0,0,canvas.width,canvas.height);
 if(vinSelectRect){const r=vinSelectRect;ctx.fillStyle='rgba(32,82,180,0.08)';ctx.fillRect(r.left,r.top,r.width,r.height);ctx.strokeStyle='#315efb';ctx.lineWidth=3;ctx.setLineDash([7,4]);ctx.strokeRect(r.left,r.top,r.width,r.height);ctx.setLineDash([]);}
}
function vinCanvasPoint(event){const rect=vinSelectCanvas.getBoundingClientRect();return {x:Math.min(vinSelectCanvas.width,Math.max(0,(event.clientX-rect.left)*vinSelectCanvas.width/rect.width)),y:Math.min(vinSelectCanvas.height,Math.max(0,(event.clientY-rect.top)*vinSelectCanvas.height/rect.height))}}
function vinSelectPointerDown(e){if(e.button!==undefined&&e.button!==0)return;vinSelectStart=vinCanvasPoint(e);vinSelectRect=null;vinSelectCanvas.setPointerCapture?.(e.pointerId);vinDrawSelection()}
function vinSelectPointerMove(e){if(!vinSelectStart)return;const p=vinCanvasPoint(e);vinSelectRect={left:Math.min(vinSelectStart.x,p.x),top:Math.min(vinSelectStart.y,p.y),width:Math.abs(p.x-vinSelectStart.x),height:Math.abs(p.y-vinSelectStart.y)};vinDrawSelection()}
function vinSelectPointerUp(e){vinSelectPointerMove(e);vinSelectStart=null;const btn=$('vin-select-confirm');if(btn)btn.disabled=!vinSelectRect||vinSelectRect.width<35||vinSelectRect.height<12}
async function openVinAreaPicker(){
 if(vinOcrRunning){toast('인식 작업이 끝난 뒤 선택해주세요.');return}
 const view=snoteVehicleViewContext();if(!view||isAccountant()||window.SnoteSharedVehicleDetail?.active()||!canManageCar(view.car))return;let rec=carFiles(view.id).find(x=>x.group==='registration');const recordId=rec?.id;if(rec?.filePath){try{rec=await snoteEnsureVehicleMedia(rec);}catch(_){toast('등록증 사진을 불러오지 못했습니다. 다시 시도해 주세요.');return;}if(!snoteVehicleSameView(view))return;}if(!rec?.blob){toast('자동차 등록증을 먼저 등록하세요');return}
 try{
   const source=await vinImageCanvas(rec.blob,2400);if(!snoteVehicleSameView(view)||!carFiles(view.id).some(item=>item.id===recordId))return;vinSelectSource=source;vinSelectContext=view;vinSelectRecordId=recordId;
   vinSelectCanvas=$('vin-select-canvas');const sc=Math.min(1,950/vinSelectSource.width,570/vinSelectSource.height);
   vinSelectCanvas.width=Math.round(vinSelectSource.width*sc);vinSelectCanvas.height=Math.round(vinSelectSource.height*sc);
   vinSelectRect=null;vinSelectStart=null;vinDrawSelection();
   $('vin-select-confirm').disabled=true;$('vin-select-overlay').classList.add('open');$('vin-select-overlay').setAttribute('aria-hidden','false');
 }catch(_){toast('등록증 사진을 불러오지 못했습니다.')}
}
function closeVinAreaPicker(){if($('vin-select-overlay')){$('vin-select-overlay').classList.remove('open');$('vin-select-overlay').setAttribute('aria-hidden','true')}vinSelectStart=null;vinSelectSource=null;vinSelectRect=null;vinSelectContext=null;vinSelectRecordId=null}
function confirmVinAreaSelection(){
 const view=vinSelectContext,recordId=vinSelectRecordId;if(!vinSelectRect||!vinSelectSource)return;if(!view||!snoteVehicleSameView(view)||!canManageCar(view.car)||!carFiles(view.id).some(item=>item.id===recordId)){closeVinAreaPicker();return;}
 const ratio=vinSelectSource.width/vinSelectCanvas.width;
 const area=vinCropCanvas(vinSelectSource,{left:vinSelectRect.left*ratio,top:vinSelectRect.top*ratio,width:vinSelectRect.width*ratio,height:vinSelectRect.height*ratio},'normal');
 const carId=view.id;closeVinAreaPicker();runRegistrationVinOCR(area,carId,{manual:true,view,recordId});
}
(function initVinSelection(){
 const canvas=$('vin-select-canvas');if(!canvas)return;
 canvas.addEventListener('pointerdown',vinSelectPointerDown);canvas.addEventListener('pointermove',vinSelectPointerMove);canvas.addEventListener('pointerup',vinSelectPointerUp);canvas.addEventListener('pointercancel',()=>vinSelectStart=null);
})();

let snote224VehicleOpen=0;
let snoteVehicleDraftBase=null,snoteVehicleSaveTask=null,snoteVehicleCloseTask=null,snoteVehicleUnconfirmedWrite=null,snote334MediaDraftConflict=null;
window.addEventListener('snote:auth-reset',()=>{snote334MediaDraftConflict=null;renderVehicleIncome(null);});
function snoteVehicleViewContext(){const car=cars.find(item=>item.id===activeCarId);return currentUser&&car&&$('vehicle-overlay').classList.contains('open')?{actor:currentUser,car,id:car.id,opening:snote224VehicleOpen}:null;}
function snoteVehicleSameView(context){const now=context&&snoteVehicleViewContext();return !!now&&now.actor===context.actor&&now.car===context.car&&now.id===context.id&&now.opening===context.opening;}
function snote334MediaConflictCurrent(){const now=snote334MediaDraftConflict&&snoteVehicleViewContext();return !!now&&now.actor===snote334MediaDraftConflict.actor&&now.id===snote334MediaDraftConflict.id&&now.opening===snote334MediaDraftConflict.opening&&now.car.ownerId===snote334MediaDraftConflict.car.ownerId&&snotePurchaseContext()?.companyId===snote334MediaDraftConflict.companyId;}
function snoteVehicleContext(){
 const overlay=$('vehicle-overlay'),car=cars.find(item=>item.id===activeCarId);
 if(!currentUser||!car||!overlay?.classList.contains('open')||!canManageCar(car))return null;
 const cloud=!!window.zc86Cloud?.ready;
 if(!cloud&&String(currentUser.username).startsWith('cld_'))return null;
 const scope=cloud?window.snoteVehicleEditBridge?.context(String(car.id)):null;
 if(cloud&&!scope)return null;
 return {actor:currentUser,car,id:car.id,opening:snote224VehicleOpen,cloud,scopeKey:scope?.key||''};
}
function snoteVehicleCurrent(context){
 const now=context&&snoteVehicleContext();
 return !!now&&now.actor===context.actor&&now.car===context.car&&now.id===context.id&&now.opening===context.opening&&now.cloud===context.cloud&&now.scopeKey===context.scopeKey;
}
function snoteVehicleDraftState(){
 const overlay=$('vehicle-overlay');
 const fields=[...overlay.querySelectorAll('input[id^="detail-"],select[id^="detail-"],textarea[id^="detail-"],input[id^="acct-edit-"],select[id^="acct-edit-"]')].filter(field=>field.type!=='file').map(field=>({id:field.id,value:field.value,checked:field.checked===true,
  options:field.tagName==='SELECT'?[...field.options].map(option=>({value:option.value,text:option.textContent,disabled:option.disabled})):null}));
 const repairs=[...overlay.querySelectorAll('#detail-repair-items .repair-row')].map(row=>({memo:row.querySelector('.repair-memo').value,amount:row.querySelector('.repair-amount').value}));
 const wrappers=['detail-model-wrapper','detail-grade-custom-wrapper'].map(id=>({id,display:$(id)?.style.display||''}));
 return {fields,repairs,income:vehicleIncomeDraft(),wrappers,registrationOcrIdentity:$('detail-model')?.dataset.snote334OcrIdentity||null};
}
function snoteVehicleDraftSignature(state=snoteVehicleDraftState()){return JSON.stringify([state.fields.map(field=>[field.id,field.value,field.checked]),state.repairs,state.registrationOcrIdentity||null,state.income]);}
function snoteVehicleDraftBaseline(context,signature){
 return {context,signature,taxFacts:snotePurchaseTaxFacts(context.car),taxEdited:false};
}
function snoteVehicleRememberDraft(){
 const context=snoteVehicleContext()||snoteVehicleViewContext();snoteVehicleDraftBase=context?snoteVehicleDraftBaseline(context,snoteVehicleDraftSignature()):null;
 delete $('vehicle-overlay').dataset.snoteHistoryDirty;
}
document.addEventListener('snote:vehicle-cost-fields-rendered',event=>{
 const base=snoteVehicleDraftBase,car=cars.find(c=>c.id===activeCarId);if(!base||!car||event.detail?.carId!==car.id||!snoteVehicleSameView(base.context))return;
 try{const signature=JSON.parse(base.signature),prior=new Map(signature[0].map(field=>[field[0],field]));const current=snoteVehicleDraftState();signature[0]=current.fields.map(field=>{const old=prior.get(field.id);if(old)return old;const key=field.id.startsWith('detail-custom-')?field.id.slice('detail-'.length):null;return [field.id,key?detailMoneyValue(car.customCosts?.[key]||0):field.value,field.checked];});base.signature=JSON.stringify(signature);}catch(_){}
});
function snoteVehicleAcknowledgePrice(pending){
 if(!pending||pending.kind!=='encar-price'||!snoteVehicleCurrent(pending.context)||pending.confirmed?.()!==true)return false;
 const baseline=snoteVehicleDraftBase;
 if(!baseline||!snoteVehicleSameView(baseline.context))return false;
 let signature;try{signature=JSON.parse(baseline.signature);}catch(_){return false;}
 const fields=Array.isArray(signature?.[0])?signature[0].filter(field=>Array.isArray(field)&&field[0]==='detail-sell'):[];
 if(fields.length!==1)return false;
 fields[0][1]=detailMoneyValue(pending.priceWon);baseline.signature=JSON.stringify(signature);
 pending.acknowledged?.();updateDetailSummary();
 const overlay=$('vehicle-overlay');if(snoteVehicleHasChanges())overlay.dataset.snoteHistoryDirty='1';else delete overlay.dataset.snoteHistoryDirty;
 return true;
}
function snoteVehicleAcknowledgeInventoryStart(pending){
 if(!pending||pending.kind!=='inventory-start'||!snoteVehicleCurrent(pending.context)||pending.confirmed?.()!==true)return false;
 const baseline=snoteVehicleDraftBase;if(!baseline||!snoteVehicleSameView(baseline.context))return false;
 let signature;try{signature=JSON.parse(baseline.signature);}catch(_){return false;}
 const fields=Array.isArray(signature?.[0])?signature[0].filter(field=>Array.isArray(field)&&field[0]==='detail-inventory-interest'):[];if(fields.length!==1)return false;
 fields[0][1]=detailMoneyValue(normalizeCosts(pending.context.car).inventoryInterest);baseline.signature=JSON.stringify(signature);
 pending.acknowledged?.();updateDetailSummary();
 const overlay=$('vehicle-overlay');if(snoteVehicleHasChanges())overlay.dataset.snoteHistoryDirty='1';else delete overlay.dataset.snoteHistoryDirty;
 return true;
}
function snoteVehicleAcknowledgePending(context){
 const pending=snoteVehicleUnconfirmedWrite;
 if(pending&&pending.context.actor===context.actor&&pending.context.car===context.car&&pending.context.opening===context.opening){
  if(pending.kind==='encar-price'){if(snoteVehicleAcknowledgePrice(pending))snoteVehicleUnconfirmedWrite=null;}
  else if(pending.kind==='inventory-start'){if(snoteVehicleAcknowledgeInventoryStart(pending))snoteVehicleUnconfirmedWrite=null;}
  else{snoteVehicleDraftBase=snoteVehicleDraftBaseline(context,pending.submitted);snoteVehicleUnconfirmedWrite=null;}
 }
}
function snoteVehicleDiscardPending(){
 const pending=snoteVehicleUnconfirmedWrite;if(!pending||!snoteVehicleSameView(pending.context))return true;
 const status=window.snoteVehicleWriteState?.(pending.context.id);
 if(pending.context.cloud&&status?.key===pending.context.scopeKey&&Number.isSafeInteger(pending.revision)&&status.revision>pending.revision&&!status.pending&&!status.saving){snoteVehicleAcknowledgePending(pending.context);return snoteVehicleUnconfirmedWrite!==pending;}
 if(!pending.undo()){toast('변경 취소를 반영하지 못했습니다. 저장 상태를 확인해 주세요.');return false;}
 snoteVehicleUnconfirmedWrite=null;return true;
}
function snoteVehicleHasChanges(){return snote334MediaConflictCurrent()||!!snoteVehicleDraftBase&&snoteVehicleSameView(snoteVehicleDraftBase.context)&&snoteVehicleDraftSignature()!==snoteVehicleDraftBase.signature;}
function snoteVehicleDraftForRender(){return snoteVehicleHasChanges()?{context:snoteVehicleContext()||snoteVehicleDraftBase.context,state:snoteVehicleDraftState()}:null;}
function snoteVehicleRestoreDraft(draft){
 if(!draft||!snoteVehicleSameView(draft.context))return;
 for(const field of draft.state.fields){const target=$(field.id);if(!target)continue;
  if(field.options){target.replaceChildren(...field.options.map(option=>{const item=new Option(option.text,option.value);item.disabled=option.disabled;return item;}));}
  target.value=field.value;if(target.type==='checkbox'||target.type==='radio')target.checked=field.checked;
 }
 for(const wrapper of draft.state.wrappers)if($(wrapper.id))$(wrapper.id).style.display=wrapper.display;
 if(draft.state.registrationOcrIdentity)$('detail-model').dataset.snote334OcrIdentity=draft.state.registrationOcrIdentity;else delete $('detail-model').dataset.snote334OcrIdentity;
 const parent=$('detail-repair-items');if(parent){parent.innerHTML=draft.state.repairs.map(row=>repairRowHTML('detail',{memo:row.memo,amount:0})).join('');[...parent.querySelectorAll('.repair-row')].forEach((row,index)=>{row.querySelector('.repair-amount').value=draft.state.repairs[index].amount;});}
 if(draft.state.income&&!isAccountant())$('vehicle-income-items').innerHTML=draft.state.income.map(vehicleIncomeRow).join('');
 const color=draft.state.fields.find(field=>field.id==='detail-color');if(color)setupColorSelect('detail',color.value);
 updateDetailSummary();$('vehicle-overlay').dataset.snoteHistoryDirty='1';
}
function snoteRefreshVehiclePresentation(){window.SnoteVehicleDetailPresentation?.refresh?.();}
window.snoteVehicleDetailPresentation=function(){
 if(window.SnoteSharedVehicleDetail?.active?.())return window.SnoteSharedVehicleDetail.presentation?.()||null;
 const view=snoteVehicleViewContext();if(!view||!canManageCar(view.car))return null;const car=view.car,accountant=isAccountant(),context=snoteVehicleContext(),presence=window.snoteVehicleDocumentPresence?.(car),groups=presence?null:snote175DocumentGroups(car),documents=Object.fromEntries(['registration','inspection1','inspection2'].map(kind=>[kind,presence?['present','missing','unknown'].includes(presence[kind])?presence[kind]:'unknown':groups===null?'unknown':groups.includes(kind)?'present':'missing'])),busy=$('vehicle-overlay').getAttribute('aria-busy')==='true'||!!snoteVehicleSaveTask&&snoteVehicleSameView(snoteVehicleSaveTask.context);
 let dirty=false;try{dirty=snoteVehicleHasChanges();}catch{}
 const save=accountant?$('acct-readonly-panel')?.querySelector('.acct-edit-actions button'):$('vehicle-header-save'),sale=$('vehicle-header-actions')?.querySelector('.contract-launch'),canSave=!!context&&!!save&&!save.hidden&&!save.disabled&&!busy,canSale=!accountant&&!!context&&!!sale&&!sale.hidden&&!sale.disabled&&!busy&&!!snoteWorkCar(car.id);
 return {key:JSON.stringify([view.actor.username,view.actor.role,context?.scopeKey||snotePurchaseContext()?.key||'',view.id,view.opening]),model:String(car.model||''),make:String(car.make||car.brand||car.manufacturer||'').slice(0,100),plate:String(car.plate||''),status:String(car.status||''),contractAt:typeof car.contractAt==='string'?car.contractAt.slice(0,32):'',amountLabel:car.status==='판매완료'?'판매가':'매입가',amountText:num(car.status==='판매완료'?salePrice(car):car.buy)+'원',dirty,busy,accountant,shared:false,canSave,canSale,documents};
};
function snoteVehicleSaveBusy(busy){
 const button=$('vehicle-header-save');if(button)button.disabled=busy;
 if($('vehicle-header-delete'))$('vehicle-header-delete').disabled=busy;
 $('vehicle-overlay').setAttribute('aria-busy',busy?'true':'false');
 snoteRefreshVehiclePresentation();
}
for(const name of ['input','change'])document.addEventListener(name,event=>{if(event.target?.closest?.('#vehicle-overlay'))snoteRefreshVehiclePresentation();});
function snoteVehicleSaveFinished(context,submitted,{closeAfterSave=true}={}){
 if(!snoteVehicleCurrent(context))return false;
 const unchanged=snoteVehicleDraftSignature()===submitted;
 snoteVehicleDraftBase=snoteVehicleDraftBaseline(context,submitted);
 if(!unchanged){$('vehicle-overlay').dataset.snoteHistoryDirty='1';toast('저장했습니다. 추가로 수정한 내용은 다시 저장해 주세요.');return false;}
 renderVehicle();snoteVehicleRememberDraft();showVehicleSaveSuccess({closeAfterSave});return true;
}
function openVehicle(id){
 const catalogActor=currentUser;void snote2184EnsureCatalog().then(()=>{if(currentUser===catalogActor&&activeCarId===id&&$('vehicle-overlay').classList.contains('open')&&snote282DetailInitial===snote282DetailState()&&!snoteVehicleHasChanges()){const car=cars.find(c=>c.id===id);if(car){initDetailCatalog(car);snoteVehicleRememberDraft();}}}).catch(()=>{if(currentUser===catalogActor&&activeCarId===id&&$('vehicle-overlay').classList.contains('open'))toast('차량정보 목록을 불러오지 못했습니다. 다시 시도해 주세요.');});
 if(window.SnoteSharedVehicleDetail?.active())return window.SnoteSharedVehicleDetail.openOwn(id);window.SnoteSharedVehicleDetail?.cancelPending();
 const overlay=$('vehicle-overlay');delete overlay.dataset.snoteHistoryDirty;hideVehicleSaveSuccess();snoteVehicleDraftBase=null;snote334MediaDraftConflict=null;
 if(!currentUser)return;const car=cars.find(x=>x.id===id);if(!car||(isAccountant()?!snotePurchaseCarVisible(car):isPurchaseListRoute()&&(route==='companyBuy'?!snotePurchaseCarVisible(car):car.ownerId!==snotePurchaseContext()?.ownerAlias)))return;window.snoteCaptureVehicleListPosition(id,document.activeElement);window.snoteDrawerMotion?.cancel(overlay);
 const actor=currentUser,opening=++snote224VehicleOpen;
 activeCarId=id;activeDocTab='registration';vinOcrReset();overlay.classList.add('open');overlay.setAttribute('aria-hidden','false');renderVehicle();snoteVehicleRememberDraft();snoteVehicleSaveBusy(false);
 const resetScroll=()=>{
  if(opening!==snote224VehicleOpen||currentUser!==actor||activeCarId!==id||!overlay.classList.contains('open'))return;
  overlay.scrollTop=0;const modal=overlay.querySelector('.vehicle-modal');if(modal)modal.scrollTop=0;
 };
 resetScroll();requestAnimationFrame(resetScroll);
}
function snoteVehicleCloseNow(){renderVehicleIncome(null);window.snoteDrawerMotion?.cancel($('vehicle-overlay'));window.snoteResetWorkspaceUi?.();window.snoteResetDocumentMms?.();hideVehicleSaveSuccess();clearAccountantRegistrationPreview();closeColorPickers();closeZoom();vinOcrReset();snoteVehicleDraftBase=null;snote334MediaDraftConflict=null;delete $('vehicle-overlay').dataset.snoteHistoryDirty;activeCarId=null;$('vehicle-overlay').classList.remove('open');window.SnoteVehicleCostSettings?.reset?.({view:'detail'});$('vehicle-overlay').setAttribute('aria-hidden','true');snoteVehicleSaveBusy(false);snoteRefreshVehiclePresentation();void window.snoteRestoreVehicleListPosition();return true;}
function snote248VehicleClose(animate){const context=snoteVehicleViewContext();if(!animate||!context||!window.snoteDrawerMotion)return snoteVehicleCloseNow();return window.snoteDrawerMotion.close($('vehicle-overlay'),()=>snoteVehicleCloseNow(),()=>snoteVehicleSameView(context));}
function closeVehicle({discard=false,animate=!discard}={}){
 if(window.SnoteSharedVehicleDetail?.active())return window.SnoteSharedVehicleDetail.close({discard,animate});
 const pending=window.snoteDrawerMotion?.pending($('vehicle-overlay'));if(pending&&!discard)return pending;
 const context=snoteVehicleContext()||snoteVehicleViewContext();
 const current=()=>snoteVehicleCurrent(context)||snote334MediaConflictCurrent()&&snoteVehicleSameView(context);
 if(discard||!context)return Promise.resolve(snoteVehicleDiscardPending()?snote248VehicleClose(animate):false);
 if(snoteVehicleCloseTask&&snoteVehicleCurrent(snoteVehicleCloseTask.context))return snoteVehicleCloseTask.promise;
 const saving=snoteVehicleSaveTask&&snoteVehicleCurrent(snoteVehicleSaveTask.context)?snoteVehicleSaveTask:null;
 if(!saving&&!snoteVehicleHasChanges())return Promise.resolve(snoteVehicleDiscardPending()?snote248VehicleClose(animate):false);
 const job={context,promise:null};snoteVehicleCloseTask=job;
 job.promise=(async()=>{try{if(!saving){const accepted=await window.snoteConfirm('변경사항을 저장하시겠습니까?\n확인: 저장 후 닫기 · 취소: 저장하지 않고 닫기',{isCurrent:current});if(typeof accepted!=='boolean'||!current())return false;if(accepted===false)return snoteVehicleDiscardPending()?snote248VehicleClose(animate):false;}const saved=await(saving?saving.promise:saveVehicleCosts({closeAfterSave:false}));if(saved&&snoteVehicleCurrent(context)&&!snoteVehicleHasChanges())return snote248VehicleClose(animate);return false;}finally{if(snoteVehicleCloseTask===job)snoteVehicleCloseTask=null;}})();
 return job.promise;
}
function triggerMediaInput(type){if(window.SnoteSharedVehicleDetail?.active())return;if(!fileDB){toast('이미지 저장 기능을 사용할 수 없는 브라우저입니다.');return}const id=type==='photos'?'photo-input':type+'-input',input=$(id);if(window.SnotePhotoPicker?.open)window.SnotePhotoPicker.open(input);else input?.click()}
let activeDocTab='registration';
function showDocTab(which){if(window.SnoteSharedVehicleDetail?.active())return window.SnoteSharedVehicleDetail.showDocTab(which);if(!['registration','inspection'].includes(which))return;activeDocTab=which;renderDocTab()}
function snoteVehicleMediaClick(action,id){return esc(action+'('+JSON.stringify(String(id))+(action==='openZoom'?',this':'')+')')}
function renderVehiclePhotos(car){
 const photos=carPhotos(car.id),featured=coverPhoto(car);
 $('photo-count').textContent=`${photos.length} / 5`;const add=$('photo-add');if(add)add.disabled=photos.length>=5;
 const tiles=photos.map((item,index)=>{
  const name=`실차 사진 ${index+1}`,cover=item.id===featured?.id;
  return `<div class="photo-tile snote-media-photo"><button type="button" class="photo-thumb" data-snote-media-id="${esc(item.id)}" aria-label="${name} 확대 보기" onclick="${snoteVehicleMediaClick('openZoom',item.id)}"><img src="${esc(snoteMediaImageSource(item))}"${snoteMediaImageAttributes(item)} alt="${name}" loading="lazy" /></button>${cover?'<span class="cover-badge">대표</span>':''}<div class="tile-controls"><button type="button" onclick="${snoteVehicleMediaClick('setCoverPhoto',item.id)}" ${cover?'disabled':''} aria-label="${name} 대표 사진으로 지정">${cover?'대표 ✓':'대표 지정'}</button><button type="button" class="delete snote-detail-icon is-delete" onclick="${snoteVehicleMediaClick('removeMedia',item.id)}" aria-label="${name} 삭제" title="${name} 삭제">${snote238VehicleIcon('delete')}</button></div></div>`;
 }).join('');
 $('photo-grid').innerHTML=tiles+(photos.length<5?`<button type="button" class="photo-tile add-tile snote-detail-icon is-add" onclick="triggerMediaInput('photos')" aria-label="실차 사진 ${photos.length?'추가':'등록'}">${snote238VehicleIcon('add')}</button>`:'');
 $('zc-reference-hint').textContent='';
}
function renderDocTab(){if(!activeCarId)return;
 const attachments=$('scanner-attached');
 if(attachments){
  attachments.hidden=!isAccountant()||!window.snoteScannerBridge?.review;
  attachments.onclick=async()=>{
   const id=activeCarId,client=window.snoteScannerBridge.review(null,()=>activeCarId===id&&!attachments.hidden);
   try{await window.SnoteFeatures.load('scanReview');if(client.current())window.SnoteScannerReview.attached(client,String(id));}
   catch{if(client.current())alert('스캔 서류 화면을 불러오지 못했습니다.');}
  };
 }
 const all=carFiles(activeCarId);for(const kind of ['registration','inspection']){const el=$('doc-tab-'+kind);el.classList.toggle('active',activeDocTab===kind);el.setAttribute('aria-selected',activeDocTab===kind?'true':'false')}
 const entries=activeDocTab==='registration'?[['registration','자동차등록증']]:[['inspection1','성능·상태점검기록부 · 1페이지'],['inspection2','성능·상태점검기록부 · 2페이지']];
 $('doc-grid').innerHTML=entries.map(([group,title])=>{const item=all.find(x=>x.group===group);return `<article class="doc-card${item?' snote-media-document':''}"><div class="doc-title">${title}</div><div class="doc-body">${item?`<button type="button" class="doc-thumb" data-snote-media-id="${esc(item.id)}" aria-label="${title} 확대 보기" onclick="${snoteVehicleMediaClick('openZoom',item.id)}"><img src="${esc(snoteMediaImageSource(item))}"${snoteMediaImageAttributes(item)} alt="${title}" loading="lazy" /></button>`:`<div class="doc-placeholder" aria-hidden="true">${ico('clipboard')}</div>`}</div><div class="doc-footer"><button type="button" class="small-action primary snote-detail-icon ${item?'is-replace':'is-add'}" onclick="triggerMediaInput('${group}')" aria-label="${title} ${item?'이미지 교체':'사진 등록'}" title="${title} ${item?'이미지 교체':'사진 등록'}">${snote238VehicleIcon(item?'replace':'add')}</button>${item?`<button type="button" class="small-action danger snote-detail-icon is-delete" onclick="${snoteVehicleMediaClick('removeMedia',item.id)}" aria-label="${title} 삭제" title="${title} 삭제">${snote238VehicleIcon('delete')}</button>`:''}</div></article>`}).join('');
 updateVinOcrTab();updateVehicleVINAction();
}
function openDateInputCalendar(input){
 if(!input||input.type!=='date')return;
 try{if(typeof input.showPicker==='function')input.showPicker();}catch(_){/* 일부 브라우저는 기본 날짜 선택 UI 사용 */}
}
function placeFinanceLenderAtTop(accountant){
 const lender=$('vehicle-overlay')?.querySelector('.detail-lender-row');
 const costs=$('car-cost-section');
 if(!lender||!costs)return;
 if(accountant){
  const overview=$('vehicle-overview');
  if(overview?.parentNode)overview.parentNode.insertBefore(lender,overview);
  lender.classList.add('accounting-lender-top');
  const note=lender.querySelector('p');if(note)note.textContent='재고금융사는 이곳에서 선택하고, 아래의 변경사항 저장을 눌러주세요.';
 }else{
  const base=costs.querySelector('.core-cost-fields');
  if(base)base.insertAdjacentElement('afterend',lender);
  lender.classList.remove('accounting-lender-top');
  const note=lender.querySelector('p');if(note)note.textContent='대출금 0원 차량은 현금차량으로 표시됩니다. 금융사는 딜러 계정에서 변경할 수 있습니다.';
 }
}
function renderAccountantVehicle(c){
 for(const[id,key]of[['detail-plate','plate'],['detail-registration-format','registrationFormat'],['detail-manufacture-year-month','manufactureYearMonth']]){const field=$(id);if(field){field.value=typeof c[key]==='string'?c[key]:'';field.readOnly=true;field.disabled=false;}}
 const parking=$('detail-parking-location');if(parking){parking.value=typeof c.parkingLocation==='string'?c.parkingLocation:'';parking.readOnly=true;parking.disabled=false;}
 const year=$('detail-year');if(year){year.value=detailYearValue(c);year.readOnly=true;year.disabled=false;}
 for(const key of ['buy','sell']){const field=$('detail-'+key);field.value=detailMoneyValue(c[key]);field.readOnly=true;}const vinAction=$('detail-vin-autofill');if(vinAction)vinAction.hidden=true;
 $('detail-memo').readOnly=true;$('detail-memo').value=typeof c.vehicleMemo==='string'?c.vehicleMemo:'';
 // 기존 차량정보·매입가격·상태는 조회 전용. 금융 관련 세 항목만 별도로 편집한다.
 placeFinanceLenderAtTop(false);
 $('vehicle-title').textContent=c.model;
 $('vehicle-meta').textContent=`담당 ${dealerLabel(c)} · ${c.plate} · ${detailYearLabel(c)} · ${formatKm(c.km||0)} km`;
 const loan=inventoryLoanOf(c);
 $('vehicle-overview').innerHTML=[['차량번호',esc(c.plate),''],['매입가격',`${num(c.buy)}원`,'acct-buy-value'],['재고대출금',`${num(loan)}원`,'acct-loan-value'],['매입일자',esc(c.purchaseAt||'-'),'']].map(([label,val,cls])=>`<div class="vehicle-metric ${cls}"><label>${label}</label><strong>${val}</strong></div>`).join('');
 const rows=[
  ['담당 딜러',dealerLabel(c),''],['차명',c.model||'-',''],['차량번호',c.plate||'-',''],
  ['제조사',c.make||'-',''],['연식',detailYearLabel(c),''],['주행거리',formatKm(c.km||0)+' km',''],
  ['형식',typeof c.registrationFormat==='string'&&c.registrationFormat?c.registrationFormat:'-',''],['제작연월',typeof c.manufactureYearMonth==='string'&&c.manufactureYearMonth?c.manufactureYearMonth:'-',''],['색상',c.color||'-',''],['매입일자',c.purchaseAt||'-',''],['차대번호',c.vin||'-',''],
  ['매입가격',num(c.buy)+'원','acct-money-buy'],['차량 상태',c.status||'-',''],
  ['주차위치',typeof c.parkingLocation==='string'&&c.parkingLocation?c.parkingLocation:'-','']
 ];
 const lenders=snote169LenderOptions(c.inventoryLender);
 const panel=$('acct-readonly-panel');
 panel.innerHTML=`<div class="acct-readonly-header"><h3>차량 기본정보 및 매입 내역</h3><span>기본정보 조회 전용</span></div>
 <div class="acct-edit-panel"><div class="acct-edit-head"><strong>재고금융 수정</strong><small>재고대출금액 · 재고금융사</small></div>
  <div class="acct-edit-fields"><label class="acct-edit-loan">재고대출금액 (원)<input id="acct-edit-loan" class="detail-money-input" type="text" inputmode="decimal" autocomplete="off" value="${loan?num(loan):''}" placeholder="-" aria-label="재고대출금액 (원)"/></label>
  <label class="acct-edit-lender">재고금융사<select id="acct-edit-lender" aria-label="재고금융사">${lenders}</select></label></div>
  <div class="acct-edit-actions"><span class="acct-edit-saved">기타 차량정보 조회 전용</span><button type="button" class="btn-primary" onclick="saveAccountantVehicle()">재고금융 변경사항 저장</button></div></div>
 <div class="acct-readonly-grid">${rows.map(([label,value,cls])=>`<div class="acct-readonly-item ${cls}"><label>${label}</label><strong>${(label==='제조사'||label==='차명')?(globalThis.SnoteManufacturerIcons?.html?.(c.make||c.brand||c.manufacturer,String(value))||esc(String(value))):esc(String(value))}</strong></div>`).join('')}</div>
 <div class="acct-vehicle-memo"><label for="acct-vehicle-memo">메모</label><textarea id="acct-vehicle-memo" readonly rows="4" placeholder="등록된 메모가 없습니다.">${esc(typeof c.vehicleMemo==='string'?c.vehicleMemo:'')}</textarea></div>
 <section class="acct-registration-section" aria-label="담당 딜러 차량의 자동차등록증">
  <div class="acct-registration-head"><div><h4>자동차등록증</h4><p>해당 차량의 등록증을 등록하거나 교체합니다. 담당 딜러의 차량 서류와 연동됩니다.</p></div><span>차량별 1장</span></div>
  <div id="acct-registration-preview" class="acct-registration-preview"><span>등록증을 확인하는 중…</span></div>
  <div class="acct-registration-actions"><button type="button" class="btn-ghost snote-detail-icon is-add" onclick="openAccountantRegistrationPicker()" id="acct-registration-button" aria-label="등록증 사진 업로드" title="등록증 사진 업로드">${snote238VehicleIcon('add')}</button><span>이미지 최대 15MB · 현재 브라우저 저장</span></div>
  <input id="acct-registration-input" type="file" accept="image/jpeg,image/png,image/webp,image/*" hidden onchange="handleAccountantRegistration(event)" />
 </section>`;
 loadAccountingRegistrationPreview(c);

 $('vehicle-overlay').querySelector('.vehicle-eyebrow').textContent='ACCOUNTING · 금융정보 수정 / 기본정보 조회';
}

/* v1.62 · 등록증 파일은 담당 딜러 차량 ID/ownerId에 저장한다. 경리는 다른 사진/서류에 접근하지 않는다. */
let acctRegistrationUrl=null, acctRegistrationLoadToken=0;
function clearAccountantRegistrationPreview(){
 if(typeof zoomRecordId==='string'&&zoomRecordId.startsWith('snote-accounting:'))closeZoom();
 acctRegistrationLoadToken++;
 if(acctRegistrationUrl){URL.revokeObjectURL(acctRegistrationUrl);acctRegistrationUrl=null;}
}
function accountantRegistrationRecord(carId){
 if(window.zc86Cloud?.ready&&window.snoteMediaDemand){const car=cars.find(c=>c.id===carId&&canManageCar(c));if(!car||!isAccountant())return Promise.resolve(null);return snoteEnsureVehicleMedia(carFiles(carId).find(row=>row.group==='registration'&&row.ownerId===car.ownerId));}
 return new Promise((resolve,reject)=>{
  if(!fileDB)return resolve(null);
  const car=cars.find(c=>c.id===carId&&canManageCar(c));
  if(!car||!isAccountant())return resolve(null);
  try{
   const store=fileDB.transaction('media','readonly').objectStore('media');
   const req=store.indexNames.contains('carId')?store.index('carId').getAll(carId):store.getAll();
   req.onsuccess=()=>resolve((req.result||[]).find(r=>r.carId===carId&&r.group==='registration'&&r.ownerId===car.ownerId)||null);
   req.onerror=()=>reject(req.error);
  }catch(err){reject(err)}
 });
}
async function loadAccountingRegistrationPreview(car){
 const host=$('acct-registration-preview');if(!host||!isAccountant())return;
 clearAccountantRegistrationPreview();
 const token=acctRegistrationLoadToken,carId=car.id;
 try{
  await dbReady;
  const record=await accountantRegistrationRecord(carId);
  if(token!==acctRegistrationLoadToken||activeCarId!==carId||!isAccountant())return;
  if(record?.blob){
   acctRegistrationUrl=URL.createObjectURL(record.blob);
   host.innerHTML=`<img src="${acctRegistrationUrl}" alt="등록된 자동차등록증" /><div><strong>등록된 자동차등록증</strong><small>${esc(record.filename||'등록증 사진')} · 담당 ${esc(dealerLabel(car))}</small></div>`;
   const image=host.querySelector('img');image.tabIndex=0;image.setAttribute('role','button');image.setAttribute('aria-label','자동차등록증 확대 보기');image.onclick=()=>snote168OpenAccountingImage(car,record,image,token);image.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();image.click();}};
   const btn=$('acct-registration-button');snote238SetVehicleButton(btn,'replace','등록증 사진 교체');
  }else{
   host.innerHTML='<div class="acct-registration-empty">▧</div><div><strong>등록된 자동차등록증이 없습니다.</strong><small>업로드하면 담당 딜러 차량 서류에 함께 저장됩니다.</small></div>';
   const btn=$('acct-registration-button');snote238SetVehicleButton(btn,'add','등록증 사진 업로드');
  }
 }catch(err){
  if(token===acctRegistrationLoadToken&&activeCarId===carId)host.innerHTML='<span>등록증을 불러오지 못했습니다. 브라우저 저장소를 확인해주세요.</span>';
 }
}
function snote168OpenAccountingImage(car,record,source,token){
 const view=snoteVehicleViewContext(),url=acctRegistrationUrl,viewer=window.SnoteVehicleImageViewer;
 const valid=()=>!!view&&snoteVehicleSameView(view)&&isAccountant()&&canManageCar(car)&&acctRegistrationLoadToken===token&&acctRegistrationUrl===url;
 if(!viewer||!url||!valid())return;zoomRecordId='snote-accounting:'+record.id;
 viewer.open({src:url,origin:source,printable:true,alt:'자동차등록증 확대',isCurrent:()=>zoomRecordId==='snote-accounting:'+record.id&&valid(),download:()=>{if(!valid())return;const link=document.createElement('a');link.href=url;link.download=record.filename||'자동차등록증';document.body.append(link);link.click();link.remove();}});
}
function openAccountantRegistrationPicker(){
 if(!isAccountant()||!activeCarId||!canManageCar(cars.find(c=>c.id===activeCarId)))return;
 if(!fileDB){toast('현재 브라우저에서는 사진 저장이 불가능합니다.');return}
 $('acct-registration-input')?.click();
}
async function handleAccountantRegistration(event){
 const input=event.target,file=input.files?.[0];input.value='';
 if(!file||!isAccountant()||!activeCarId)return;
 const car=cars.find(c=>c.id===activeCarId&&canManageCar(c));if(!car||!car.ownerId)return;
 if(!['image/jpeg','image/png','image/webp'].includes(file.type))return toast('JPG, PNG, WEBP 이미지 파일만 등록할 수 있습니다.');
 if(file.size>15*1024*1024)return toast('등록증 사진은 15MB 이하만 가능합니다.');
 const carId=car.id,ownerId=car.ownerId;
 try{
  await dbReady;
  if(activeCarId!==carId||!isAccountant())return;
  const old=await accountantRegistrationRecord(carId);
  const current=snote253MessageCurrent(()=>activeCarId===carId&&isAccountant()&&cars.includes(car)&&canManageCar(car));
  if(old&&(!await window.snoteConfirm('기존 자동차등록증 사진을 새 이미지로 교체하시겠습니까?',{isCurrent:current})||!current()))return;
  if(!current())return;
  const record={id:'image-'+Date.now()+'-'+Math.random().toString(36).slice(2,10),carId,ownerId,group:'registration',filename:file.name,createdAt:Date.now(),blob:file};
  await updateDB([record],old?[old.id]:[]);
  if(activeCarId===carId&&isAccountant())await loadAccountingRegistrationPreview(car);
  toast('자동차등록증 사진을 담당 딜러의 차량 서류에 저장했습니다.');
 }catch(err){toast(err?.userMessage||'등록증을 저장하지 못했습니다. 연결 상태를 확인해 주세요.');console.warn('Accounting registration upload failed',err?.code||'NETWORK')}
}
function persistAccountantFinancing(c,loan,lender){
 // 계정 전체 차량 배열을 덮어쓰지 않고, 원래 딜러 저장소의 허용된 두 필드만 갱신한다.
 if(!isFinanceManager()||!canManageCar(c)||!c.ownerId)return false;
 const key=carsStoreKey(c.ownerId),raw=localStorage.getItem(key);
 const records=raw===null?dealerCars(c.ownerId):JSON.parse(raw);
 if(!Array.isArray(records))throw Error('담당 딜러의 저장 데이터를 찾을 수 없습니다.');
 const i=records.findIndex(x=>x.id===c.id&&x.ownerId===c.ownerId);
 if(i<0)throw Error('딜러 차량 원본과 일치하는 항목이 없습니다.');
 records[i]=SnoteMoney.storeCar({...SnoteMoney.car(records[i]),inventoryLoan:loan,inventoryLender:lender});
 localStorage.setItem(key,JSON.stringify(records));
 return true;
}
function accountantPrestockAdjustment(car,desired){
 const plate=normalizePrestockPlate(car.plate);
 const existing=prestockStoredRows();if(!Array.isArray(existing))throw Error('소속 상사의 선재고 자료를 먼저 확인해 주세요.');
 const valid=prestockAllRows(),known=new Set(valid.map(row=>row.id));
 const related=valid.filter(r=>normalizePrestockPlate(r.plate)===plate&&!r.repaid);
 const base=related.filter(r=>r.type!=='adjustment').reduce((sum,r)=>sum+Number(r.amount||0),0);
 const adjustment=desired-base;
 if(!Number.isSafeInteger(adjustment))throw Error('선재고 금액을 확인해주세요.');
 // 과거 지급 및 상환 내역을 보존하고 차액 조정행만 교체한다.
 const rows=existing.filter(r=>!(r&&known.has(r.id)&&r.type==='adjustment'&&normalizePrestockPlate(r.plate)===plate));
 if(adjustment!==0){
  if(rows.length>=2200)throw Error('선재고 저장 건수 한도에 도달했습니다.');
  rows.push({id:'ps-'+Date.now()+'-'+Math.random().toString(36).slice(2,10),date:todayLocal(),model:(car.model||'차량')+' · 선재고 금액 조정',plate:car.plate,dealer:dealerLabel(car),amount:adjustment,repaid:false,type:'adjustment'});
 }
 return rows;
}
function saveAccountantVehicle({closeAfterSave=true}={}){
 if(snote334MediaConflictCurrent()){toast('서류는 저장했습니다. 차량 정보가 변경되어 초안을 저장할 수 없습니다. 창을 닫고 최신 차량 정보를 다시 열어 주세요.');return Promise.resolve(false);}
 const context=snoteVehicleContext();if(!isAccountant()||!context)return Promise.resolve(false);
 if(snoteVehicleSaveTask&&snoteVehicleCurrent(snoteVehicleSaveTask.context))return snoteVehicleSaveTask.promise;
 const job={context,promise:null};snoteVehicleSaveTask=job;snoteVehicleSaveBusy(true);
 job.promise=(async()=>{const c=context.car;try{
  if(context.cloud){const ready=await window.zc86Cloud.flush();if(!snoteVehicleCurrent(context))return false;if(ready?.ok!==true||window.zc86Cloud.conflict)throw Error('기존 서버 저장 상태를 먼저 확인해 주세요.');snoteVehicleAcknowledgePending(context);}
  const submitted=snoteVehicleDraftSignature();
  const loanRaw=($('acct-edit-loan')?.value||'').replaceAll(',','').trim();
  const loan=loanRaw===''?0:Number(loanRaw);
  if(!/^\d+$/.test(loanRaw||'0')||!Number.isSafeInteger(loan)||loan<0||loan>1000000000000)throw Error('재고대출금은 원 단위 정수로 입력해주세요.');
  const lender=$('acct-edit-lender')?.value||'';
  if(!snote169LenderAllowed(lender,c.inventoryLender))throw Error('등록된 재고금융사를 선택해주세요.');
  const psRaw=($('acct-edit-prestock')?.value||'').replaceAll(',','').trim();
  const desired=$('acct-edit-prestock')?(psRaw===''?0:prestockParseWon(psRaw)):prestockForCar(c);
  if(!Number.isSafeInteger(desired)||desired<0)throw Error('선재고는 원 단위 정수로 입력해주세요.');
  const plate=normalizePrestockPlate(c.plate);
  const current=prestockForCar(c);
  if(desired!==current&&!plate)throw Error('선재고를 수정하려면 차량번호가 정상 등록되어야 합니다.');
  const samePlate=cars.filter(x=>normalizePrestockPlate(x.plate)===plate);
  if(desired!==current&&samePlate.length>1)throw Error('동일 차량번호의 차량이 여러 대라 선재고 조정이 불가능합니다.');
  const prestockChanged=desired!==current;
  const oldCarsKey=carsStoreKey(c.ownerId),oldCars=localStorage.getItem(oldCarsKey);
  const oldLoan=inventoryLoanOf(c),oldLender=c.inventoryLender||'';
  const oldLedger=prestockChanged?prestockStoredRows():null;if(prestockChanged&&!Array.isArray(oldLedger))throw Error('소속 상사의 선재고 자료를 먼저 확인해 주세요.');
  const rows=prestockChanged?accountantPrestockAdjustment(c,desired):null;
  if(!persistAccountantFinancing(c,loan,lender))throw Error('딜러 차량 데이터 저장에 실패했습니다.');
  if(prestockChanged){
   if(!savePrestockRows(rows)){
    try{if(oldCars===null)localStorage.removeItem(oldCarsKey);else localStorage.setItem(oldCarsKey,oldCars)}catch(_){/* 저장 복원 실패는 별도 경고 */}
    throw Error('선재고 장부 저장에 실패하여 차량 정보도 원래대로 복원했습니다.');
   }
  }
  c.inventoryLoan=loan;c.inventoryLender=lender;zc182SyncFinanceFromCar(c);
  const stagedLedger=prestockChanged?JSON.stringify(prestockStoredRows()):null;
  const pending={context,submitted,revision:window.snoteVehicleWriteState?.(context.id)?.revision,undo(){if(!snoteVehicleCurrent(context))return false;if(c.inventoryLoan===loan&&c.inventoryLender===lender){if(!persistAccountantFinancing(c,oldLoan,oldLender))return false;c.inventoryLoan=oldLoan;c.inventoryLender=oldLender;zc182SyncFinanceFromCar(c);}if(prestockChanged&&JSON.stringify(prestockStoredRows())===stagedLedger){if(!savePrestockRows(oldLedger))return false;}return true;}};snoteVehicleUnconfirmedWrite=pending;
  buildStats();renderCars();
  if(['finance','inventoryFinance','prestock'].includes(route))buildAlt();
  if(context.cloud){const saved=await window.zc86Cloud.flush();if(!snoteVehicleCurrent(context))return false;if(saved?.ok!==true||window.zc86Cloud.conflict)throw Error('서버 저장을 확인하지 못했습니다. 입력 내용을 유지하고 다시 시도해 주세요.');}
  if(snoteVehicleUnconfirmedWrite===pending)snoteVehicleUnconfirmedWrite=null;
  return snoteVehicleSaveFinished(context,submitted,{closeAfterSave});
 }catch(e){if(snoteVehicleCurrent(context))toast(e.message||'금융정보 저장에 실패했습니다.');return false;}
 finally{if(snoteVehicleSaveTask===job){snoteVehicleSaveTask=null;if(snoteVehicleCurrent(context))snoteVehicleSaveBusy(false);}}
 })();return job.promise;
}

function renderVehicle(){if(isAccountant()||window.SnoteSharedVehicleDetail?.active()){renderVehicleIncome(null);}if(window.SnoteSharedVehicleDetail?.active())return window.SnoteSharedVehicleDetail.render();const deleteCar=cars.find(item=>item.id===activeCarId);const encarButton=$('vehicle-encar-check');if(encarButton){encarButton.hidden=deleteCar?.status==='판매완료';encarButton.dataset.encarIdCar=String(deleteCar?.id||'');}if($('vehicle-header-delete'))$('vehicle-header-delete').hidden=!deleteCar||isAccountant()||!canManageCar(deleteCar);const draft=snoteVehicleDraftForRender();if(isAccountant()){const c=cars.find(x=>x.id===activeCarId&&canManageCar(x));if(c){renderAccountantVehicle(c);snoteVehicleRestoreDraft(draft);}snoteRefreshVehiclePresentation();return;}placeFinanceLenderAtTop(false);if(!currentUser||!activeCarId)return;const c=cars.find(x=>x.id===activeCarId&&canManageCar(x));if(!c)return;const photos=carPhotos(c.id),all=carFiles(c.id);const featured=coverPhoto(c);$('vehicle-title').textContent=c.model;$('vehicle-meta').textContent=`${isAccountant()?'담당 '+dealerLabel(c)+' · ':''}${c.plate}  ·  ${detailYearLabel(c)}  ·  ${c.km}km${c.color?' · '+c.color:''}${c.purchaseAt?' · 매입일 '+c.purchaseAt:''}`;
  $('vehicle-overview').innerHTML=[['상태',statusSelect(c)],['재고금융 분류',lenderBadge(c)],['현금 투자금',`<span id="vehicle-cash-investment" class="${inventoryInvestmentOf(c)-inventoryLoanOf(c)<0?'equity-negative':''}">${num(inventoryInvestmentOf(c)-inventoryLoanOf(c))}원</span>`]].map(([label,val])=>`<div class="vehicle-metric${label==='현금 투자금'?' vehicle-cash':''}"><label>${label}</label><strong>${val}</strong></div>`).join('');
  renderDetailIdentity(c);window.SnoteRegistrationDetail?.bind(c);renderDetailCosts(c);
  renderVehiclePhotos(c);
  renderDocTab();snoteVehicleRestoreDraft(draft);updateVehicleVINAction();snoteRefreshVehiclePresentation();}
async function handleMediaFiles(event,group){if(window.SnoteSharedVehicleDetail?.active()){event.target.value='';return;}if(isAccountant()){toast('경리 계정은 차량 사진과 서류를 변경할 수 없습니다.');return;}const input=event.target;const raw=Array.from(input.files||[]);input.value='';if(!raw.length||!activeCarId)return;const carId=activeCarId;const chosen=group==='photos'?raw:raw.slice(0,1);if(raw.some(file=>!file.type.startsWith('image/'))){toast('이미지 파일만 등록할 수 있습니다.');return}if(chosen.some(f=>f.size>15*1024*1024)){toast('파일당 최대 15MB까지 등록할 수 있습니다.');return}let existing=carFiles(carId);if(group==='photos'){const remaining=5-carPhotos(carId).length;if(raw.length>remaining){toast(`실차 사진은 최대 5장입니다. 현재 ${remaining}장까지 추가할 수 있습니다.`);return}}
 const previous=group==='photos'?[]:existing.filter(m=>m.group===group).map(m=>m.id);const records=chosen.map((file,i)=>({id:'image-'+Date.now()+'-'+i+'-'+Math.random().toString(36).slice(2,9),carId,ownerId:cars.find(c=>c.id===carId)?.ownerId||currentUser.username,group,filename:file.name,createdAt:Date.now()+i,blob:file}));try{const uploadView=snoteVehicleViewContext();
 await updateDB(records,previous);await refreshMedia();
 if(group==='registration'&&snoteVehicleSameView(uploadView)&&activeCarId===carId&&canManageCar(cars.find(c=>c.id===carId))){
   void snote334RegistrationUploadOCR(chosen[0],carId,{recordId:records[0].id});
 }
 toast(group==='photos'?`실차 사진 ${chosen.length}장을 저장했습니다.`:'차량 서류를 저장했습니다.')}catch(err){toast(err?.userMessage||'이미지를 저장하지 못했습니다. 연결 상태와 저장공간을 확인해 주세요.');console.warn('차량 첨부 저장 실패',err?.code||'NETWORK')}}
function setCoverPhoto(id){const item=carFiles(activeCarId).find(f=>f.id===id&&f.group==='photos');if(!item)return;covers[activeCarId]=id;saveCover();renderVehicle();renderCars();toast('대표 사진을 변경했습니다.')}
async function removeMedia(id){const item=carFiles(activeCarId).find(f=>f.id===id);if(!item)return;const current=snote253MessageCurrent(()=>carFiles(activeCarId).includes(item)&&canManageCar(cars.find(c=>c.id===activeCarId)));if(!await window.snoteConfirm(`${item.group==='photos'?'실차 사진':'차량 서류'}를 휴지통으로 이동할까요?`,{isCurrent:current})||!current())return;try{await updateDB([],[id]);if(covers[activeCarId]===id){delete covers[activeCarId];saveCover()}if(zoomRecordId===id)closeZoom();await refreshMedia();if(item.group==='registration')showVinOcrState('info','등록증이 삭제되었습니다. 차대번호는 자동으로 삭제되지 않습니다.');toast('사진·서류를 휴지통으로 이동했습니다.')}catch(err){toast('삭제하지 못했습니다.')}}
function snoteVehicleDocumentShare(view,item){
 if(!SNOTE174_DOCUMENT_GROUPS.has(item?.group)||typeof window.snoteDocumentMmsOpen!=='function')return null;
 const bridge=window.snoteDocumentMmsBridge,base=bridge?.context?.();if(!base||base.carId!==String(view.id)||item.ownerId!==base.ownerAlias||!bridge.current(base))return null;
 const {id,group,url}=item;
 const valid=()=>snoteVehicleSameView(view)&&window.snoteDocumentMmsBridge===bridge&&bridge.current(base)&&carFiles(view.id).some(file=>file.id===id&&file.url===url&&file.group===group&&file.ownerId===base.ownerAlias);
 return {current:valid,open:()=>valid()&&window.snoteDocumentMmsOpen({id,group})};
}
async function openZoom(id,source){if(!activeCarId)return;let item=carFiles(activeCarId).find(f=>f.id===id);const view=snoteVehicleViewContext(),viewer=window.SnoteVehicleImageViewer;if(!item||!view)return;if(!viewer){toast('이미지 뷰어를 불러오지 못했습니다. 새로고침해 주세요.');return;}zoomRecordId=id;try{item=await snoteEnsureVehicleMedia(item);}catch(_){if(snoteVehicleSameView(view)&&zoomRecordId===id){zoomRecordId=null;toast('사진을 불러오지 못했습니다. 다시 눌러 주세요.');}return;}if(!item?.url||zoomRecordId!==id||!snoteVehicleSameView(view)||!canManageCar(view.car))return;viewer.open({src:item.url,origin:source,isCurrent:()=>zoomRecordId===id&&snoteVehicleSameView(view)&&canManageCar(view.car)&&carFiles(view.id).some(file=>file.id===id&&file.url===item.url),download:()=>downloadZoom(),printable:['registration','inspection1','inspection2'].includes(item.group),printKind:item.group==='registration'?'registration':'inspection',share:snoteVehicleDocumentShare(view,item)});}
function closeZoom({animate=false,restoreFocus=true}={}){const viewer=window.SnoteVehicleImageViewer,id=zoomRecordId;if(animate&&viewer)return viewer.close({animate:true,restoreFocus}).then(closed=>{if(closed&&zoomRecordId===id&&!viewer.active())zoomRecordId=null;return closed;});zoomRecordId=null;if(viewer)viewer.close({restoreFocus});else{$('zoom-overlay').classList.remove('open');$('zoom-overlay').setAttribute('aria-hidden','true');$('zoom-image').removeAttribute('src');}return Promise.resolve(true);}
function downloadZoom(){if(window.SnoteSharedVehicleDetail?.active())return window.SnoteSharedVehicleDetail.downloadZoom();if(!zoomRecordId||!activeCarId)return;const item=carFiles(activeCarId).find(f=>f.id===zoomRecordId);if(!item)return;const a=document.createElement('a');a.href=item.url;a.download=item.filename||'image';document.body.appendChild(a);a.click();a.remove()}
document.addEventListener('keydown',e=>{if(window.SnoteMessages?.active())return;if(e.key==='Escape'){if($('vin-select-overlay').classList.contains('open')){closeVinAreaPicker();return;}if($('contract-overlay').classList.contains('open')){closeContractPreview();return;}if($('quote-overlay').classList.contains('open')){closeQuotePreview();return;}if(document.querySelector('.color-picker.expanded')){closeColorPickers();return;}if(pendingStatusChange)closeStatusModal();else if(zoomRecordId)closeZoom();else if(activeCarId)closeVehicle();else closeAdd({animate:true})}});
window.addEventListener('beforeprint',()=>{
 if(!$('contract-overlay')?.classList.contains('open'))return;
 const job=snote170ContractPrintJob;
 // Native print must use the exact copies whose required images were checked.
 if(job?.prepared&&!job.cancelled&&snote165ContractViewCurrent(job.actor,job.car,job.view))return;
 buildContractPrintPages();
});
async function snoteFileDatabaseReady(db){fileDB=db;if(!snoteMediaStartupDeferred)await refreshMedia();}
dbReady=openFileDB({migrate:false}).then(snoteFileDatabaseReady).catch(e=>{console.warn('IndexedDB unavailable',e);fileDB=null;toast('현재 브라우저에서는 사진 저장을 지원하지 않을 수 있습니다.')});

window.snoteMessageContext=()=>{let key='';try{key=window.snoteVehicleShareBridge?.badgeContext?.()?.key||'';}catch{}return{actor:currentUser,key:key||currentUser?.username||'',route:typeof route==='string'?route:'',vehicle:typeof activeCarId==='undefined'?null:activeCarId};};
let toastTimer;function toast(msg){clearTimeout(toastTimer);$('toast').textContent=msg;$('toast').style.display='block';if(window.snoteNotify)window.snoteNotify(msg,{key:'toast'});toastTimer=setTimeout(()=>{$('toast').style.display='none';window.SnoteMessages?.dismiss('toast');},3000)}
new MutationObserver(()=>{if($('toast').style.display==='none')window.SnoteMessages?.dismiss('toast');}).observe($('toast'),{attributes:true,attributeFilter:['style']});
$('addicon').innerHTML=ico('plus');document.querySelectorAll('.search-icon').forEach(el=>el.innerHTML=ico('search'));document.querySelectorAll('.arrow-right').forEach(el=>el.innerHTML=ico('arrow'));buildStats();navigate('buy');

/* v1.2 Demo identity. This is intentionally a local design prototype, not production authentication.
   Passwords are not stored as plaintext; RRN inputs are never read, collected or persisted. */
let accountDB=null;let validatedId='';
let snote201LocalAuthTask=null,snote201AccountCacheTask=null;
function snote201PrimeAccountCache(){
 if(!snote201AccountCacheTask)snote201AccountCacheTask=openAccountDB({migrate:false}).then(db=>{if(!accountDB)accountDB=db;return db;}).catch(error=>{snote201AccountCacheTask=null;throw error;});
 return snote201AccountCacheTask;
}
function snote201EnsureLocalAuth(){
 if(!snote201CanUseLocal())return Promise.reject(Error('온라인 계정은 서버 로그인으로 이용해 주세요.'));
 if(!snote201LocalAuthTask)snote201LocalAuthTask=snote201PrimeAccountCache().then(()=>initializeAuth()).catch(error=>{snote201LocalAuthTask=null;throw error;});
 return snote201LocalAuthTask;
}
function snote201StorageMessage(error,fallback){return typeof error?.code==='string'&&error.code.startsWith('IDB_')?error.message:fallback;}
async function snote201RestoreLocalSession(){
 if(window.SnoteRecoveryRedirecting)return;
 // Online Auth gets the first opportunity to restore its verified session.
 // A hosted cache alias is never a local authentication credential.
 if(!snote201CanUseLocal()||currentUser||!snote201SessionStorage)return;
 const key=window.SnoteStorageCompat.keys.session;
 const hint=()=>snote201SessionStorage.readLocal(key,{mode:'local',validate:value=>/^[a-z][a-z0-9_]{3,19}$/.test(value)&&!value.startsWith('cld_')});
 const sid=hint();if(!sid||!/^[a-z][a-z0-9_]{3,19}$/.test(sid)||sid.startsWith('cld_'))return;
 const cloud=window.zc86Cloud,current=()=>snote201CanUseLocal()&&!currentUser&&window.zc86Cloud===cloud&&hint()===sid;
 try{
  await snote201EnsureLocalAuth();if(!current())return;
  const account=await getAccount(sid);if(!current())return;
  if(account)await enterWorkspace(account,{isCurrent:()=>snote201CanUseLocal()&&window.zc86Cloud===cloud&&hint()===sid&&(!currentUser||currentUser.username===sid)});
  else snote201SessionStorage.clearSession();
 }catch(error){if(current())showAuthError('login',snote201StorageMessage(error,'저장된 체험 계정을 확인하지 못했습니다. 다시 로그인해 주세요.'));}
}
function openAccountDB(options={migrate:true}){return window.SnoteIdbCompat.open('accounts',options);}
function getAccount(username){return new Promise((resolve,reject)=>{if(!accountDB)return reject(new Error('계정 데이터베이스가 열리지 않았습니다.'));let r=accountDB.transaction('users','readonly').objectStore('users').get(username);r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>reject(r.error)})}
function getAllAccounts(){return new Promise((resolve,reject)=>{if(!accountDB)return resolve([]);const r=accountDB.transaction('users','readonly').objectStore('users').getAll();r.onsuccess=()=>resolve((r.result||[]).map(x=>({username:x.username,name:x.name,company:x.company,role:x.role||'dealer'})));r.onerror=()=>reject(r.error)})}
function createAccount(record){return new Promise((resolve,reject)=>{let tx=accountDB.transaction('users','readwrite'),req=tx.objectStore('users').add(record);tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error||req.error);tx.onerror=()=>reject(tx.error||req.error)})}
function bytesHex(a){return [...a].map(x=>x.toString(16).padStart(2,'0')).join('')}
function fromHex(s){return Uint8Array.from(s.match(/.{1,2}/g).map(x=>parseInt(x,16)))}
async function hashPassword(password,salt){let key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:fromHex(salt),iterations:180000,hash:'SHA-256'},key,256);return bytesHex(new Uint8Array(bits))}
function showAuthError(which,message){const el=$(which+'-error');el.classList.add('visible');snote253Feedback(el,message);}
function clearAuthError(which){$(which+'-error').classList.remove('visible')}
function showAuthMode(mode){const sign=mode==='signup';$('auth-content').classList.toggle('signup-mode',sign);$('login-tab').classList.toggle('active',!sign);$('signup-tab').classList.toggle('active',sign);$('auth-heading').textContent=sign?'새 계정 만들기':'다시 만나서 반가워요';$('auth-description').textContent=sign?'딜러 정보 입력 후 내 업무 공간을 생성하세요.':'로그인하고 내 차량 재고를 확인하세요.';$('login-form').style.display=sign?'none':'grid';$('signup-form').style.display=sign?'grid':'none';clearAuthError('login');clearAuthError('signup');$('login-success').style.display='none';if(sign)populateOrgs()}
const initialCompanies=['S-NOTE (데모)','새빛자동차매매 (샘플)'];const initialUnions=['수도권 자동차매매조합 (샘플)','기타 조합 (샘플)'];
function getOrgs(kind){const key='s-note-office-v12-'+kind+'-options';try{let old=JSON.parse(snote201ReadLocal(key,undefined,value=>Array.isArray(JSON.parse(value)))||'null');return Array.isArray(old)&&old.length?old:(kind==='company'?initialCompanies:initialUnions)}catch(_){return kind==='company'?initialCompanies:initialUnions}}
function populateOrgs(){for(const kind of ['company','union']){const select=$('signup-'+kind),value=select.value;select.innerHTML='<option value="">선택해주세요</option>'+getOrgs(kind).map(name=>`<option value="${esc(name)}">${esc(name)}</option>`).join('')+'<option value="__new__">＋ 목록에 없는 '+(kind==='company'?'상사':'조합')+' 신규 추가</option>';if([...select.options].some(o=>o.value===value))select.value=value;showNewOrg(kind)}}
function showNewOrg(kind){const show=$('signup-'+kind).value==='__new__';$(kind+'-new').classList.toggle('show',show);$('signup-'+kind+'-new').required=show}
function orgValue(kind){return $('signup-'+kind).value==='__new__'?$('signup-'+kind+'-new').value.trim():$('signup-'+kind).value}
function saveOrg(kind,name){if(!name)return;const values=getOrgs(kind);if(!values.includes(name)){values.push(name);try{localStorage.setItem('s-note-office-v12-'+kind+'-options',JSON.stringify(values))}catch(_){}}}
function clearIdCheck(){validatedId='';const el=$('id-help');el.textContent='아이디 중복 확인을 진행해 주세요.';el.className='auth-help'}
async function checkUsername(){clearAuthError('signup');const id=$('signup-id').value.trim().toLowerCase();const help=$('id-help');validatedId='';if(!/^[a-z][a-z0-9_]{3,19}$/.test(id)){help.className='auth-help err';help.textContent='영문으로 시작하는 영문·숫자·밑줄 4~20자로 입력하세요.';return}try{await snote201EnsureLocalAuth();const item=await getAccount(id);help.className='auth-help '+(item?'err':'ok');help.textContent=item?'이미 사용 중인 아이디입니다.':'사용 가능한 아이디입니다. ✓';if(!item)validatedId=id}catch(error){help.className='auth-help err';help.textContent=snote201StorageMessage(error,'중복 확인 기능이 현재 브라우저에서 작동하지 않습니다.');}}
async function registerAccount(event){event.preventDefault();if(!isAccountant()){showAuthError('signup','딜러 계정은 경리 담당자가 설정 메뉴에서 추가합니다.');return;}clearAuthError('signup');const id=$('signup-id').value.trim().toLowerCase(),pass=$('signup-pw').value,name=$('signup-name').value.trim(),phone=$('signup-phone').value.trim(),emp=$('signup-employee').value.trim(),company=orgValue('company'),union=orgValue('union');
 if(id!==validatedId)return showAuthError('signup','먼저 아이디 중복 확인을 완료해 주세요.');if(pass.length<8)return showAuthError('signup','비밀번호는 8자 이상으로 입력해 주세요.');if(pass!==$('signup-pw2').value)return showAuthError('signup','비밀번호 확인이 일치하지 않습니다.');if(!/^0[0-9\- ]{8,13}$/.test(phone))return showAuthError('signup','휴대전화 번호를 확인해 주세요.');if(!name||!emp||!company||!union)return showAuthError('signup','필수 항목을 모두 입력해 주세요.');
 const btn=$('signup-submit');btn.disabled=true;btn.textContent='계정 생성 중…';try{await snote201EnsureLocalAuth();const salt=bytesHex(crypto.getRandomValues(new Uint8Array(16))),passwordHash=await hashPassword(pass,salt);const userRrn=$('signup-rrn-birth').value.trim()+$('signup-rrn-back').value.trim();let rrnCipher=null;if(userRrn){if(!/^\d{13}$/.test(userRrn))throw new Error('주민번호는 앞 6자리와 뒤 7자리를 모두 입력해 주세요.');rrnCipher=await zc80EncryptAccountRrn(pass,{username:id,salt},userRrn)}await createAccount({username:id,passwordHash,salt,name,phone,employeeNo:emp,company,union,role:'dealer',rrnCipher,createdAt:Date.now()});saveOrg('company',company);saveOrg('union',union);validatedId='';event.target.reset();$('signup-rrn-birth').value='';$('signup-rrn-back').value='';showAuthMode('login');$('login-id').value=id;$('login-success').style.display='block'}catch(e){showAuthError('signup',e?.name==='ConstraintError'?'이미 사용 중인 아이디입니다. 다시 확인해 주세요.':snote201StorageMessage(e,'등록에 실패했습니다. 브라우저 저장 설정을 확인하세요.'));clearIdCheck()}finally{btn.disabled=false;btn.textContent='회원가입 완료'}}
async function loginAccount(event){event.preventDefault();clearAuthError('login');const id=$('login-id').value.trim().toLowerCase(),pass=$('login-pw').value;const btn=$('login-submit');btn.disabled=true;btn.textContent='확인 중…';try{await snote201EnsureLocalAuth();const account=await getAccount(id);const hash=account?await hashPassword(pass,account.salt):null;if(!account||hash!==account.passwordHash){showAuthError('login','계정 ID 또는 비밀번호를 확인해주세요.');return}await zc80RememberLogin(pass,account);await enterWorkspace(account)}catch(e){showAuthError('login',snote201StorageMessage(e,'로그인 중 문제가 발생했습니다. 브라우저 설정을 확인해 주세요.'))}finally{btn.disabled=false;btn.textContent='로그인';$('login-pw').value=''}}
async function loginAccountingDemo(){$('login-id').value='accounting';$('login-pw').value='account1234';await loginAccount({preventDefault(){}})}
async function loginDemo(){try{await snote201EnsureLocalAuth();const account=await getAccount('demo');if(account){await zc80RememberLogin('demo1234',account);await enterWorkspace(account);} else showAuthError('login','테스트 계정이 준비되지 않았습니다.')}catch(error){showAuthError('login',snote201StorageMessage(error,'체험 계정에 로그인할 수 없습니다.'))}}
function snote185LoadDashboardDisplay(account){
 const actor=currentUser,api=window.snoteDashboardDisplayBridge;let scope;try{scope=api?.context?.();}catch{return;}
 const current=()=>{try{return currentUser===actor&&actor?.username===account.username&&snoteWorkspaceVisible()&&(scope?window.snoteDashboardDisplayBridge===api&&api.current(scope)===true:!window.snoteDashboardDisplayBridge?.context?.());}catch{return false;}};
 // Optional display metadata must not delay authentication, locks or the first usable frame.
 requestAnimationFrame(()=>requestAnimationFrame(()=>{if(current())void Promise.resolve().then(()=>{if(current())return window.SnoteDashboardDisplay?.load(account);}).catch(()=>{});}));
}
async function enterWorkspace(account,options={}){
 const localEntry=!options.deferMedia&&!String(account.username).startsWith('cld_'),localCloud=window.zc86Cloud;
 let localActor=currentUser;
 const check=()=>{
  if(options.isCurrent&&options.isCurrent()!==true)throw Error('REGISTRATION_CONTEXT_CHANGED');
  if(localEntry&&(!snote201CanUseLocal()||currentUser!==localActor||window.zc86Cloud!==localCloud))throw Error('로그인 정보가 변경되었습니다.');
 };check();
 if(localEntry){
  await snote201EnsureLocalAuth();check();
  const localFiles=await openFileDB({migrate:true});check();
  fileDB=localFiles;
 }
 window.SnoteMessages?.clear();
 window.SnoteContractOffice?.reset();
 snoteMediaStartupDeferred=!!options.deferMedia;
 const idleApp=$('snote-app');if(idleApp){idleApp.inert=false;idleApp.removeAttribute('aria-hidden');}
 snoteWorkspaceSalesReady=false;snoteRefreshSalesOverview();window.snote236ResetPagination?.();snote226ResetSalesMonth();snote222ResetContractSession();window.snoteResetWorkspaceUi?.();window.snoteResetDocumentMms?.();window.snoteResetIncomeSettlement?.();window.snoteResetVehicleTaxonomy?.();window.snoteResetCalculator?.();window.snoteCloseFinanceDetail?.();closeDashboardGate();zcDashboardGateGranted=false;zcDashboardUnlocked=false;
 window.snoteResetDealerScheduler?.();
 if(zc80SensitiveUser!==account.username)zc80SensitiveLock();
 currentUser={username:account.username,name:account.name,company:account.company,union:account.union,employeeNo:account.employeeNo,role:account.role||'dealer'};
 if(localEntry)localActor=currentUser;
 window.SnoteDashboardDisplay?.reset();
 window.SnoteDashboardDisplay?.prepare?.(account);
 const [,,accounts]=await Promise.all([window.SnoteFinanceLock?.load(account),window.SnoteIdleSession?.load(account),getAllAccounts()]);check();
 dealerAccounts=accounts;sessionStorage.setItem('s-note-office-v12-session',account.username);loadCarsForUser();loadCovers();snoteWorkspaceSalesReady=true;
 $('auth-shell').classList.add('hidden');snotePaintProfileIdentity(account.name,isAccountant()?'accountant':isSnoteAdmin()?'admin':'dealer');$('profile-avatar').textContent=account.name.slice(0,1);
 if(!options.deferMedia){if(fileDB){await refreshMedia();check();}else {mediaByCar={};modelPhotos=[];}}
 buildStats();snoteEnterWorkspaceRoute();window.snoteMonthlyWorkbookRefresh?.();snote185LoadDashboardDisplay(account);
}
async function logout(){if(window.zc86Cloud?.ready)return window.zc86Cloud.signOut();if(!currentUser)return;const current=snote253MessageCurrent();if(!await window.snoteConfirm('로그아웃하시겠습니까?',{isCurrent:current})||!current())return;window.SnoteMessages?.clear();window.snoteResetDealerScheduler?.();sessionStorage.removeItem('snote-idle:v1:local-session:'+encodeURIComponent(currentUser.username));window.SnoteIdleSession?.reset();window.snoteProfileEditor?.close({force:true});window.snoteResetProfileAssets?.();snote222ResetContractSession();window.snoteResetWorkspaceUi?.();window.snoteResetDocumentMms?.();window.snoteResetIncomeSettlement?.();window.snoteResetCalculator?.();window.snoteCloseFinanceDetail?.();window.snoteResetVehicleTaxonomy?.();window.snoteMonthlyWorkbookReset?.();zc80DismissUnlock(false);zc80SensitiveLock();closeDashboardGate();window.SnoteFinanceLock?.reset();window.SnoteDashboardDisplay?.reset();closeAutoRegistration();zcDashboardGateGranted=false;zcDashboardUnlocked=false;closeMobileDrawer();document.body.classList.remove('accountant-mode');sessionStorage.removeItem('s-note-office-v12-session');currentUser=null;cars=[];covers={};mediaByCar={};modelPhotos=[];modelPhotoUrls.forEach(u=>URL.revokeObjectURL(u));modelPhotoUrls=[];mediaObjectUrls.forEach(u=>URL.revokeObjectURL(u));mediaObjectUrls=[];closeVehicle();closeAdd();$('auth-shell').classList.remove('hidden');$('login-id').value='';$('login-pw').value='';showAuthMode('login');$('login-id').focus();snoteResetWorkspaceNavigation();snoteWriteAuthHistory('login','replace')}
async function seedSampleAccount(username,password,name,role,employeeNo){
 if(await getAccount(username))return;
 const salt=bytesHex(crypto.getRandomValues(new Uint8Array(16)));
 await createAccount({username,passwordHash:await hashPassword(password,salt),salt,name,role,phone:'',employeeNo,company:'S-NOTE (샘플)',union:initialUnions[0],createdAt:Date.now()});
}
async function initializeAuth(){try{restoreFinanceCompanies();const actor=currentUser,cloud=window.zc86Cloud;const db=await openAccountDB();
 if(!snote201CanUseLocal()||currentUser!==actor||window.zc86Cloud!==cloud)throw Error('로그인 정보가 변경되었습니다.');
 accountDB=db;
 await seedSampleAccount('demo','demo1234','관리자','dealer','DEMO-01');
 await seedSampleAccount('dealer2','dealer1234','샘플 딜러 2','dealer','DEMO-02');
 await seedSampleAccount('accounting','account1234','경리 직원(샘플)','accountant','OFFICE-01');
 // Sample vehicles are created only on first visit; never overwrite existing dealer data.
 if(snote201ReadLocal(carsStoreKey('dealer2'),'dealer2',value=>Array.isArray(JSON.parse(value)))===null){
  localStorage.setItem(carsStoreKey('dealer2'),JSON.stringify([
   {id:'sample-dealer2-1',ownerId:'dealer2',model:'기아 K5 2.0 프레스티지 (샘플)',plate:'789가1234',year:2024,km:'18,200',purchaseAt:'2026-10-08',buy:2100,sell:2390,status:'판매중',inventoryLoan:1200,inventoryLender:'현대캐피탈',emoji:'🚘'},
   {id:'sample-dealer2-2',ownerId:'dealer2',model:'현대 투싼 NX4 하이브리드 (샘플)',plate:'321나9876',year:2023,km:'39,600',purchaseAt:'2026-09-14',buy:2520,sell:2940,soldPrice:2850,soldAt:'2026-10-11',status:'판매완료',emoji:'🚙'}]));
 }
 }catch(error){throw error;}}

/* v1.80 encrypted customer identification: password-derived AES-256-GCM. Resident numbers
   are NOT stored in plaintext and are never sent to the address bridge. This demo is not
   a production 개인정보처리시스템; legal basis and server authorization are needed in production. */
let zc80SensitiveKey=null,zc80SensitiveUser=null,zc80UnlockResolve=null;
let snote201SensitiveMaterial=null,snote201LegacyKey=null,snote201LegacyKeyTask=null,snote201SensitiveEpoch=0;
function zc80SensitiveLock(){++snote201SensitiveEpoch;zc80SensitiveKey=null;zc80SensitiveUser=null;snote201SensitiveMaterial=null;snote201LegacyKey=null;snote201LegacyKeyTask=null;}
function snote201CipherSalt(account,version){
 if(version!==1&&version!==2)throw Error('지원하지 않는 식별번호 암호화 형식입니다.');
 const prefix=version===1?window.SnoteStorageCompat.legacyCryptoSaltPrefix:'s-note-rrn-v2:';
 return new TextEncoder().encode(prefix+account.username+':'+account.salt);
}
function snote201DeriveMaterial(material,account,version){return crypto.subtle.deriveKey({name:'PBKDF2',salt:snote201CipherSalt(account,version),iterations:220000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
async function zc80DeriveKey(pass,account,version=2){
 const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveKey']);
 return snote201DeriveMaterial(material,account,version);
}
async function zc80RememberLogin(pass,account,isCurrent=()=>true){
 zc80SensitiveLock();const epoch=snote201SensitiveEpoch;
 const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveKey']);
 const key=await snote201DeriveMaterial(material,account,2);
 if(epoch!==snote201SensitiveEpoch||!isCurrent())throw Error('로그인 정보가 변경되었습니다. 다시 확인해 주세요.');
 // Retain only a non-extractable CryptoKey, never the password. Derive the old
 // read key on demand, so normal hosted login pays for one derivation only.
 snote201SensitiveMaterial={material,account:{username:account.username,salt:account.salt}};
 zc80SensitiveKey=key;zc80SensitiveUser=account.username;
}
async function snote201KeyForCipher(version){
 if(version===2)return zc80SensitiveKey;
 if(version!==1||!snote201SensitiveMaterial)throw Error('식별번호 잠금을 다시 해제해 주세요.');
 if(snote201LegacyKey)return snote201LegacyKey;
 if(!snote201LegacyKeyTask){
  const epoch=snote201SensitiveEpoch,snapshot=snote201SensitiveMaterial;
  const task=snote201DeriveMaterial(snapshot.material,snapshot.account,1).then(key=>{
   if(epoch!==snote201SensitiveEpoch||snote201SensitiveMaterial!==snapshot)throw Error('로그인 정보가 변경되었습니다.');
   snote201LegacyKey=key;return key;
  });
  snote201LegacyKeyTask=task;
  task.finally(()=>{if(snote201LegacyKeyTask===task)snote201LegacyKeyTask=null;}).catch(()=>{});
 }
 return snote201LegacyKeyTask;
}
function zc80DismissUnlock(result=false){
 if(!result)zc80SensitiveLock();
 const el=document.getElementById('zc80-unlock');if(el)el.hidden=true;
 const pass=document.getElementById('zc80-pass');if(pass)pass.value='';
 const done=zc80UnlockResolve;zc80UnlockResolve=null;if(done)done(result);
}
async function zc80SubmitUnlock(event){
 event.preventDefault();
 const pass=document.getElementById('zc80-pass').value,actor=currentUser,unlock=zc80UnlockResolve;
 const current=snote253MessageCurrent(()=>!!actor&&zc80UnlockResolve===unlock&&!document.getElementById('zc80-unlock').hidden);
 const err=document.getElementById('zc80-unlock-error');err.textContent='';
 try{
  const a=actor&&await getAccount(actor.username);if(!current())return;
  const verified=!!a&&(window.zc86Cloud?.ready?await window.zc86Cloud.verifyPassword(pass):(await hashPassword(pass,a.salt))===a.passwordHash);if(!current())return;
  if(!verified){snote253Feedback(err,'현재 로그인 계정의 비밀번호가 일치하지 않습니다.','error',document.getElementById('zc80-pass'));return;}
  await zc80RememberLogin(pass,a,current);if(!current())return;
  zc80DismissUnlock(true);
 }catch(e){if(current())snote253Feedback(err,'암호화 키를 사용할 수 없습니다. HTTPS 또는 보안 컨텍스트에서 실행해 주세요.');}
}
async function zc80RequireKey(){
 if(!currentUser||isAccountant())return false;
 if(zc80SensitiveKey&&zc80SensitiveUser===currentUser.username)return true;
 if(zc80UnlockResolve)return false;
 document.getElementById('zc80-unlock-user').textContent=(currentUser.name||currentUser.username)+' · '+currentUser.username;
 document.getElementById('zc80-unlock-error').textContent='';
 document.getElementById('zc80-unlock').hidden=false;
 const result=new Promise(resolve=>zc80UnlockResolve=resolve);
 requestAnimationFrame(()=>document.getElementById('zc80-pass').focus());
 return result;
}
function zc80B64(buf){const a=new Uint8Array(buf);let str='';for(const x of a)str+=String.fromCharCode(x);return btoa(str);}
function zc80UnB64(v){const a=atob(v);return Uint8Array.from(a,c=>c.charCodeAt(0));}
async function zc80EncryptAccountRrn(password,account,digits){
 const key=await zc80DeriveKey(password,account);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(digits));
 return {alg:'AES-256-GCM',v:2,iv:zc80B64(iv),data:zc80B64(ciphertext)};
}
async function zc80EncryptRrn(raw){
 const digits=zc72Digits(raw);
 if(!/^(?:\d{10}|\d{13})$/.test(digits))return null;
 const actor=currentUser;
 if(!await zc80RequireKey())throw new Error('주민번호 보관을 취소했습니다.');
 if(currentUser!==actor||zc80SensitiveUser!==actor?.username)throw Error('로그인 정보가 변경되었습니다.');
 const epoch=snote201SensitiveEpoch,key=zc80SensitiveKey;
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(digits));
 if(epoch!==snote201SensitiveEpoch||currentUser!==actor)throw Error('로그인 정보가 변경되었습니다.');
 return {alg:'AES-256-GCM',v:2,iv:zc80B64(iv),data:zc80B64(cipher)};
}
async function zc80DecryptRrn(record){
 if(!record?.rrnCipher)return '';
 const actor=currentUser;
 if(!await zc80RequireKey())throw new Error('주민번호 잠금 해제 취소');
 const epoch=snote201SensitiveEpoch;
 try{const key=await snote201KeyForCipher(record.rrnCipher.v??1);const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:zc80UnB64(record.rrnCipher.iv)},key,zc80UnB64(record.rrnCipher.data));if(epoch!==snote201SensitiveEpoch||currentUser!==actor||zc80SensitiveUser!==actor?.username)throw Error('CONTEXT_CHANGED');return zc72RrnDisplay(new TextDecoder().decode(plain));}
 catch(e){throw new Error('주민번호 복호화에 실패했습니다. 계정 비밀번호 또는 저장된 자료를 확인해 주세요.');}
}
async function zc80SaveRrnField(ownerId,carId,raw){
 const digits=zc72Digits(raw);if(!/^(?:\d{10}|\d{13})$/.test(digits))return false;
 if(currentUser?.username!==ownerId)return false;
 const cipher=await zc80EncryptRrn(digits);
 const record=await zc72ReadCar(ownerId,carId);
 if(!record||currentUser?.username!==ownerId)return false;
 record.rrnCipher=cipher;delete record.rrn;record.updatedAt=Date.now();
 await zc72Write(record);return true;
}
let zc80ContractRrnSave=null;
async function zc80StoreContractRrn(){
 if(!contractCarId||!currentUser||!$('contract-overlay').classList.contains('open'))return true;
 if(snote183IsPrintDraft('contract'))return false;
 const value=zc72Digits($('ct-buyer-id').value),actor=currentUser,car=contractCarId,view=snote214ContractView;
 if(!value||value===snote214ContractIdentityBaseline)return true;
 if(!/^(?:\d{10}|\d{13})$/.test(value))throw Error('주민번호 13자리 또는 사업자번호 10자리를 확인해 주세요.');
 if(snote214ContractIdentityTask?.view===view&&snote214ContractIdentityTask.value===value)return snote214ContractIdentityTask.promise;
 const pending={view,value};pending.promise=(async()=>{const saved=await zc80SaveRrnField(actor.username,car,value);if(!saved)throw Error('식별번호를 저장하지 못했습니다. 현재 입력을 유지한 채 다시 시도해 주세요.');if(currentUser===actor&&view===snote214ContractView&&contractCarId===car)snote214ContractIdentityBaseline=value;return true;})();
 snote214ContractIdentityTask=pending;
 try{return await pending.promise}finally{if(snote214ContractIdentityTask===pending)snote214ContractIdentityTask=null;}
}
function snote183StoreContractInput(){
 const actor=currentUser,car=contractCarId,view=snote214ContractView,value=$('ct-buyer-id').value;
 return zc80StoreContractRrn().catch(error=>{if(snote165ContractViewCurrent(actor,car,view)&&$('ct-buyer-id').value===value)toast(error.message);});
}
document.getElementById('ct-buyer-id').addEventListener('change',()=>{if(/^(?:\d{10}|\d{13})$/.test(zc72Digits($('ct-buyer-id').value)))void snote183StoreContractInput()});
document.getElementById('ct-buyer-id').addEventListener('input',()=>{
 if(zc80ContractRrnSave)clearTimeout(zc80ContractRrnSave);
 const actor=currentUser,car=contractCarId,view=snote214ContractView,value=$('ct-buyer-id').value;
 zc80ContractRrnSave=setTimeout(()=>{zc80ContractRrnSave=null;if(snote165ContractViewCurrent(actor,car,view)&&$('ct-buyer-id').value===value&&/^(?:\d{10}|\d{13})$/.test(zc72Digits(value)))void snote183StoreContractInput()},1000);
});
let zc80ReceiptCarId=null;
async function snote214StoreReceiptIdentity(){
 if(!zc80ReceiptCarId||!currentUser)return true;
 if(snote183IsPrintDraft('receipt'))return false;
 const value=zc72Digits($('zc76-rrn').value),actor=currentUser,car=zc80ReceiptCarId,view=snote214ReceiptView;
 if(!value||value===snote214ReceiptIdentityBaseline)return true;
 if(!/^(?:\d{10}|\d{13})$/.test(value))throw Error('주민번호 13자리 또는 사업자번호 10자리를 확인해 주세요.');
 if(snote214ReceiptIdentityTask?.view===view&&snote214ReceiptIdentityTask.value===value)return snote214ReceiptIdentityTask.promise;
 const pending={view,value};pending.promise=(async()=>{const saved=await zc80SaveRrnField(actor.username,car,value);if(!saved)throw Error('식별번호를 저장하지 못했습니다. 현재 입력을 유지한 채 다시 시도해 주세요.');if(currentUser===actor&&view===snote214ReceiptView&&zc80ReceiptCarId===car)snote214ReceiptIdentityBaseline=value;return true;})();
 snote214ReceiptIdentityTask=pending;
 try{return await pending.promise}finally{if(snote214ReceiptIdentityTask===pending)snote214ReceiptIdentityTask=null;}
}
window.addEventListener('DOMContentLoaded',()=>document.getElementById('zc76-rrn')?.addEventListener('change',async function(){
 if(!zc80ReceiptCarId||!currentUser||!/^(?:\d{10}|\d{13})$/.test(zc72Digits(this.value)))return;
 const actor=currentUser,car=zc80ReceiptCarId,view=snote214ReceiptView,value=this.value,current=()=>currentUser===actor&&zc80ReceiptCarId===car&&snote214ReceiptView===view&&!$('zc76-receipt-overlay').hidden&&this.value===value;
 try{if(await snote214StoreReceiptIdentity()&&current())toast('고객 식별번호를 암호화해 저장했습니다.');}
 catch(e){if(current())toast(e.message||'주민번호 저장 실패')}
}));

// Hosted startup opens only the new cache. Local accounts/photos are migrated
// after an explicit local sign-in, before seeding or displaying any local rows.
void snote201PrimeAccountCache().catch(()=>{});
