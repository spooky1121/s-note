'use strict';
// Current classic core projections and guarded navigation; synthetic records only.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{JSDOM}=require('./encar/node_modules/jsdom');
const source=fs.readFileSync(require.resolve('../snote-app-core.js'),'utf8');
const between=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const tick=async()=>{for(let i=0;i<8;i++)await new Promise(done=>setImmediate(done));};
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return{promise,resolve};};
function renderer(role='dealer',page='buy'){
 const f={role,page,mobile:true,statusCalls:0,saleCalls:0};const ctx={window:{matchMedia:()=>({matches:f.mobile}),SnoteReceivedVehicleList:{has:()=>false}},route:page,isAccountant:()=>role==='accountant',isPurchaseListRoute:()=>page==='buy',num:n=>Number(n).toLocaleString('ko-KR'),esc:v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),salePrice:c=>{f.saleCalls++;return c.soldPrice;},snote161ContractingClass:()=>'',snoteListPhotoThumb:c=>'<div class="car-thumb"><button data-snote-list-photo="'+c.id+'">사진</button></div>',snote176PurchaseColumn:(name,html)=>html,snote239EncarIcon:()=>'<button class="snote-list-encar">광고</button>',snote177ListQuoteButton:()=>'<button class="snote-purchase-quote">견적</button>',snote221IncomeButton:()=>'<button class="snote221-income-button">소득정산</button>',statusSelect:c=>{f.statusCalls++;return '<select class="status-select" onchange="changeVehicleStatus(event,\''+c.id+'\')"><option>'+c.status+'</option></select>';},snote177PurchaseHeaders:()=>'',snote177PurchaseReadouts:()=>'',snote222VehicleColor:()=>'',inventoryLoanOf:()=>0,snote202FinanceState:()=>'',snote174DocumentCountHtml:()=>'',snote202InventoryAge:()=>12,dealerLabel:()=> '가상 담당',formatKm:()=> '0'};
 ctx.currentUser={role,username:'synthetic-owner'};
 vm.createContext(ctx);
 vm.runInContext(between('function snote334RegistrationFormat(', 'function snote346ManufactureYearMonth('),ctx);
 vm.runInContext(between('function snoteListCanSearchFormat(', '/* v1.39 reference image hierarchy:'),ctx);
 vm.runInContext(between('function detailYearValue(car){','function detailYearLabel(car){'),ctx);
 vm.runInContext(between('function accountantCarTable(', 'let snoteListWorkflowCaptured=null;'),ctx);
 vm.runInContext(between('function snoteListRegistrationFormatHtml(', 'function snotePurchaseDateSortKey('),ctx);
 f.ctx=ctx;return f;
}
const car={id:'synthetic-car',model:'가상 긴 차량명 <테스트>',plate:'123가4567',status:'판매중',buy:12345678,sell:98765432,soldPrice:23456789,purchaseAt:'2026-10-01',soldAt:'2026-11-02',year:2020,km:100};
test('mobile buy uses one original status control and purchase amount/date in two explicit rows',()=>{
 const f=renderer(),html=f.ctx.carMobile([car],true),doc=new JSDOM(html).window.document;assert.equal(doc.querySelectorAll('.snote-workflow-row-primary').length,1);assert.equal(doc.querySelectorAll('.snote-workflow-row-secondary').length,1);assert.equal(doc.querySelectorAll('select.status-select').length,1);assert.equal(f.statusCalls,1);assert.equal(f.saleCalls,0);assert.equal(doc.querySelector('.snote-workflow-amount').textContent,'12,345,678원');assert.equal(doc.querySelector('.snote-workflow-date').textContent,'2026.10.01');assert.equal(doc.querySelector('.snote-workflow-model').textContent,car.model);assert.equal(doc.querySelector('.snote-workflow-model script'),null);assert(doc.querySelector('[data-snote-list-photo]'));assert(doc.querySelector('.snote-purchase-quote'));assert.match(doc.querySelector('.status-select').getAttribute('onchange'),/changeVehicleStatus/);
});
test('mobile sold uses actual sale helper and sold date; existing income action remains',()=>{
 const f=renderer('dealer','sell'),doc=new JSDOM(f.ctx.carMobile([{...car,status:'판매완료'}])).window.document;assert.equal(doc.querySelector('.snote-workflow-amount').textContent,'23,456,789원');assert.equal(doc.querySelector('.snote-workflow-date').textContent,'2026.11.02');assert.equal(doc.querySelector('[data-column-priority=soldPrice]').textContent,'23,456,789원');assert.equal(doc.querySelectorAll('.status-select').length,1);assert(doc.querySelector('.snote221-income-button'));assert.equal(doc.querySelector('.snote-purchase-quote'),null);
});
test('accountant sold keeps PC column count and identifiers while swapping only authoritative price/date text',()=>{
 const buy=renderer('accountant','buy'),sold=renderer('accountant','sell'),a=new JSDOM(buy.ctx.accountantCarTable([car])).window.document,b=new JSDOM(sold.ctx.accountantCarTable([{...car,status:'판매완료'}])).window.document;const common=d=>[...d.querySelectorAll('thead th[data-purchase-column]')].map(n=>n.dataset.purchaseColumn);assert.deepEqual(common(a).filter(x=>!['documents','advertising','age'].includes(x)),common(b));assert.equal(b.querySelector('td[data-purchase-column=buyPrice]').textContent,'23,456,789원');assert.equal(b.querySelector('td[data-purchase-column=purchaseDate]').textContent,'2026-11-02');assert.equal(a.querySelector('td[data-purchase-column=buyPrice]').textContent,'12,345,678원');assert.equal(a.querySelector('td[data-purchase-column=purchaseDate]').textContent,'2026-10-01');assert.equal(b.querySelector('th[data-column-priority=soldPrice]').textContent,'판매가');
});
test('registration format search respects personal ownership, role, active filters and received projections',()=>{
 for(const role of ['admin','dealer','accountant']){
  for(const route of ['buy','sell','companyBuy']){
   const {ctx}=renderer(role,route),input={value:'ab12'},status={value:'all'},ownerId=ctx.currentUser.username;
   const own={...car,ownerId,status:route==='sell'?'판매완료':'판매중',registrationFormat:'AB-12 Z'};
   const shared={...own,id:'received',model:'공유 테스트'},other={...own,id:'other',ownerId:'other'};
   const sharedRows=ctx.window.SnoteReceivedVehicleList;
   sharedRows.has=row=>row===shared;sharedRows.rows=()=>[shared];
   ctx.window.snoteCompanyPurchaseIsReady=()=>true;
   ctx.window.snoteCompanyPurchaseBridge={carAllowed:()=>true};
   Object.assign(ctx,{cars:[own,other],$:key=>key.endsWith('-query')?input:status,accountantFilter:()=> 'all',
    isPurchaseListRoute:()=>route!=='sell',snotePurchaseCarVisible:row=>route==='companyBuy'||row===own,
    snote226ActiveSalesMonth:()=> 'current',snote226SalesMonthMatches:()=>true});
   const expected=role!=='accountant'&&route!=='companyBuy';
   const ids=()=>Array.from(ctx.getFiltered('list'),row=>row.id);
   assert.deepEqual(ids(),expected?[own.id]:[]);
   assert.equal(input.placeholder.includes('형식'),expected);
   assert.equal(ctx.getFiltered('dash').length,0);
   for(const item of [shared,other])assert.equal(ctx.snoteListRegistrationFormatHtml(item),'');
   assert.equal(Boolean(ctx.snoteListRegistrationFormatHtml(own)),expected);
   input.value='１２ ｚ';assert.deepEqual(ids(),expected?[own.id]:[]);
   status.value='매입취소';assert.deepEqual(ids(),[]);status.value='all';
   if(route==='sell'){ctx.snote226SalesMonthMatches=()=>false;assert.deepEqual(ids(),[]);ctx.snote226SalesMonthMatches=()=>true;}
   ctx.window.snoteWorkPriorityFilter={matches:()=>false};assert.deepEqual(ids(),[]);delete ctx.window.snoteWorkPriorityFilter;
   input.value=car.plate;assert(ids().includes(own.id));
   input.value='공유';assert.deepEqual(ids(),role!=='accountant'&&route==='buy'?[shared.id]:[]);
  }
 }
});
test('format stays in the model column and escapes untrusted text in desktop and mobile layouts',()=>{
 const f=renderer(),{ctx}=f,ownerId=ctx.currentUser.username;
 const format='AA"<img src=x> & '.padEnd(200,'X');
 const row={...car,ownerId,registrationFormat:format};
 const table=ctx.carTable([row],true),mobile=ctx.carMobile([row],true);
 f.mobile=false;
 for(const html of [table,mobile,ctx.carMobile([row],true)]){
  const doc=new JSDOM(html).window.document,field=doc.querySelector('[data-purchase-column="model"].snote-list-registration-format');
  assert.equal(field.textContent,'형식 '+format);
  assert.equal(field.title,field.textContent);assert.equal(field.style.textOverflow,'ellipsis');
  assert.equal(doc.querySelector('img'),null);assert.equal(doc.querySelectorAll('.status-select').length,1);
 }
 for(const value of [null,undefined,' ','AA\nZ','0'.repeat(13),'X'.repeat(201)]){
  assert.equal(ctx.snoteListRegistrationFormatHtml({...row,registrationFormat:value}),'');
 }
});
function navigation(){
 const dom=new JSDOM('<main id="original-list"><input id="list-query" value="유지"></main>',{url:'https://s-note.kr/',runScripts:'outside-only'}),w=dom.window,f={dom,w,commits:[],prepareCalls:[],loaded:new Set(['dashboard']),gates:new Map(),scope:'company-A',lock:false,allowed:true,gatesShown:0};
 w.currentUser={username:'synthetic-A',role:'dealer'};w.route='dashboard';w.snote240LegacyInformationTabs={};w.$=id=>w.document.getElementById(id);w.snotePageAllowed=()=>f.allowed;w.toast=()=>{};w.snotePurchaseContext=()=>({key:f.scope});w.snoteFinanceLocked=()=>f.lock;w.openDashboardGate=()=>{f.gatesShown++;};w.snoteListWorkflowCaptured=null;
 w.SnoteRouteFeatures={ready:page=>f.loaded.has(page),prepare:async(page,options)=>{f.prepareCalls.push({page,options});options.onState({status:'loading'});if(f.gates.has(page))await f.gates.get(page).promise;if(!options.isCurrent())return false;f.loaded.add(page);options.onState({status:'ready'});return true;}};
 w.commit=(next,options,prepared)=>{f.commits.push({next,options,prepared});w.route=next;return true;};
 const prelude=between('let snoteRouteLoadFeedback=null;','function navigate('),full=source.slice(source.indexOf('function navigate(')),prefix=full.slice(0,full.indexOf('if((next!==route'));
 w.eval(prelude+prefix+'return commit(next,options,prepared); }');f.close=()=>w.close();return f;
}
test('delayed optional route preparation leaves the existing page intact and only latest intent commits',async()=>{
 const f=navigation();try{const first=deferred(),second=deferred();f.gates.set('buy',first);f.gates.set('users',second);const original=f.w.document.getElementById('original-list'),a=f.w.navigate('buy');await tick();assert.equal(f.w.route,'dashboard');assert.equal(f.w.document.getElementById('original-list'),original);assert.equal(f.w.document.getElementById('list-query').value,'유지');assert.equal(f.w.document.getElementById('snote-route-load-status').dataset.state,'loading');const b=f.w.navigate('users');await tick();second.resolve();assert.equal(await b,true);first.resolve();assert.equal(await a,false);assert.deepEqual(f.commits.map(x=>x.next),['users']);}finally{f.close();}
});
test('loader absence shows scoped retry and retries only the current intent without replacing page DOM',async()=>{
 const f=navigation();try{const loader=f.w.SnoteRouteFeatures;delete f.w.SnoteRouteFeatures;assert.equal(await f.w.navigate('buy'),false);const status=f.w.document.getElementById('snote-route-load-status');assert.equal(status.dataset.state,'error');assert.equal(status.querySelector('[data-route-load-retry]').hidden,false);assert.equal(f.commits.length,0);f.w.SnoteRouteFeatures=loader;status.querySelector('button').click();await tick();assert.deepEqual(f.commits.map(x=>x.next),['buy']);assert.equal(status.hidden,true);}finally{f.close();}
});
test('auth role/scope change drops late prepared screens and finance/permission gates precede module loads',async()=>{
 for(const change of['actor','role','scope','reset']){const f=navigation(),gate=deferred();try{f.gates.set('buy',gate);const task=f.w.navigate('buy');await tick();if(change==='actor')f.w.currentUser={username:'synthetic-B',role:'dealer'};if(change==='role')f.w.currentUser.role='accountant';if(change==='scope')f.scope='company-B';if(change==='reset')f.w.dispatchEvent(new f.w.Event('snote:auth-reset'));gate.resolve();assert.equal(await task,false);assert.equal(f.commits.length,0);}finally{f.close();}}
 const f=navigation();try{f.lock=true;assert.equal(f.w.navigate('buy'),undefined);assert.equal(f.prepareCalls.length,0);assert.equal(f.gatesShown,1);f.lock=false;f.allowed=false;assert.equal(f.w.navigate('buy'),false);assert.equal(f.prepareCalls.length,0);}finally{f.close();}
});
test('own detail snapshot keeps all original sale actions across statuses and unknown document data stays unknown',()=>{
 const dom=new JSDOM('<div id="vehicle-overlay" aria-busy="false"><div id="vehicle-header-actions"><button class="contract-launch"></button><button id="vehicle-header-save"></button></div></div>',{runScripts:'outside-only'}),w=dom.window;const actor={username:'synthetic',role:'dealer'},item={...car,contractAt:'2026-11-29'};let groups=null,authorized=true,dirty=false;
 w.$=id=>w.document.getElementById(id);w.snoteVehicleViewContext=()=>({actor,car:item,id:item.id,opening:1});w.canManageCar=()=>authorized;w.isAccountant=()=>false;w.snoteVehicleContext=()=>({scopeKey:'verified-own'});w.snote175DocumentGroups=()=>groups;w.snoteVehicleSaveTask=null;w.snoteVehicleSameView=()=>true;w.snoteVehicleHasChanges=()=>dirty;w.snoteWorkCar=()=>item;w.snotePurchaseContext=()=>({key:'verified-own'});w.num=n=>Number(n).toLocaleString('ko-KR');w.salePrice=c=>c.soldPrice;
 try{w.eval(between('function snoteRefreshVehiclePresentation(){','function snoteVehicleSaveBusy('));for(const status of['판매중','계약중','판매완료']){item.status=status;const value=w.snoteVehicleDetailPresentation();assert.equal(value.contractAt,'2026-11-29');assert.equal(value.canSale,true);assert.equal(value.amountText,status==='판매완료'?'23,456,789원':'12,345,678원');assert.equal(value.documents.registration,'unknown');}groups=['registration'];dirty=true;const value=w.snoteVehicleDetailPresentation();assert.equal(value.documents.registration,'present');assert.equal(value.documents.inspection1,'missing');assert.equal(value.dirty,true);assert.equal(value.canSave,true);w.$('vehicle-header-save').disabled=true;assert.equal(w.snoteVehicleDetailPresentation().canSave,false);authorized=false;assert.equal(w.snoteVehicleDetailPresentation(),null);}finally{w.close();}
});
test('list hooks recapture after leaving and returning to the same route; changed filters are never rewritten',async()=>{
 const dom=new JSDOM('<section id="list-screen" data-vehicle-view="cards"><input id="list-query" value="원래 검색"><input id="list-filter" value="all"><nav id="list-pagination"><button aria-current="page">2</button></nav><article data-registration-car-id="car-A" tabindex="0"></article></section><div id="vehicle-overlay"></div>',{runScripts:'outside-only'}),w=dom.window,captures=[],restores=[];let scope='company-A',resets=0;
 w.currentUser={username:'synthetic',role:'dealer'};w.route='buy';w.snoteNavigationSession='verified-login';w.$=id=>w.document.getElementById(id);w.snotePurchaseContext=()=>({ready:true,key:scope,ownerAlias:'synthetic',role:'dealer'});w.accountantFilter=()=> 'all';w.snote226ActiveSalesMonth=()=> '2026-11';w.SnoteListSort={revision:()=>3};w.SnoteVehicleListWorkflow={capture:value=>{captures.push(value);return true;},reset(){resets++;},restore:async value=>{restores.push(value);return value.current();}};
 try{w.eval(between('let snoteListWorkflowCaptured=null;','function snote165OpenListVehicle('));assert.equal(w.snoteCaptureVehicleListPosition('car-A'),true);assert.equal(w.snoteCaptureVehicleListPosition('car-A'),true);assert.equal(captures.length,1);w.route='dashboard';w.dispatchEvent(new w.Event('snote:route-changed'));w.route='buy';w.dispatchEvent(new w.Event('snote:route-changed'));assert.equal(w.snoteCaptureVehicleListPosition('car-A'),true);assert.equal(captures.length,2);assert.equal(await w.snoteRestoreVehicleListPosition(),true);assert.equal(restores.length,1);assert.equal(w.$('list-query').value,'원래 검색');assert.equal(w.$('list-pagination').querySelector('[aria-current]').textContent,'2');assert.equal(w.snoteCaptureVehicleListPosition('car-A'),true);w.$('list-query').value='새 검색';assert.equal(await w.snoteRestoreVehicleListPosition(),false);assert.equal(w.$('list-query').value,'새 검색');assert.equal(resets,1);assert.equal(w.snoteCaptureVehicleListPosition('car-A'),true);scope='company-B';assert.equal(await w.snoteRestoreVehicleListPosition(),false);assert.equal(restores.length,1);}finally{w.close();}
});
test('authoritative document presence wins over uploader-only legacy groups',()=>{
 const dom=new JSDOM('<div id="vehicle-overlay" aria-busy="false"><div id="vehicle-header-actions"><button class="contract-launch"></button><button id="vehicle-header-save"></button></div></div>',{runScripts:'outside-only'}),w=dom.window,item={...car};
 w.$=id=>w.document.getElementById(id);w.snoteVehicleViewContext=()=>({actor:{username:'synthetic',role:'dealer'},car:item,id:item.id,opening:1});w.canManageCar=()=>true;w.isAccountant=()=>false;w.snoteVehicleContext=()=>({scopeKey:'own'});w.snote175DocumentGroups=()=>[];w.snoteVehicleDocumentPresence=()=>({registration:'present',inspection1:'unknown',inspection2:'unknown'});w.snoteVehicleSaveTask=null;w.snoteVehicleHasChanges=()=>false;w.snoteWorkCar=()=>item;w.num=String;w.salePrice=c=>c.soldPrice;
 try{w.eval(between('function snoteRefreshVehiclePresentation(){','function snoteVehicleSaveBusy('));const value=w.snoteVehicleDetailPresentation();assert.equal(value.documents.registration,'present');assert.equal(value.documents.inspection1,'unknown');assert.equal(value.documents.inspection2,'unknown');}finally{w.close();}
});
