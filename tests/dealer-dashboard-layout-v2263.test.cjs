'use strict';
// Actual dashboard IIFE and pure projections; only the scheduler view and the
// already verified bridge are replaced. No Chromium, network or database.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('./encar/node_modules/jsdom');
const ROOT=path.resolve(__dirname,'..');
const code=name=>fs.readFileSync(path.join(ROOT,'assets',name),'utf8');
const copy=value=>JSON.parse(JSON.stringify(value));
const flush=async()=>{for(let i=0;i<8;i++)await new Promise(done=>setImmediate(done));};
const ready=rows=>({state:'ready',rows});
const vehicle=(patch={})=>({id:'old-car',ownerId:'dealer-A',model:'가상 장기 차량',plate:'가상1001',status:'판매중',purchaseAt:'2026-07-01',...patch});
function workflow(role='dealer'){
 const old=vehicle(),contract=vehicle({id:'contract-car',model:'가상 계약 차량',plate:'가상1002',status:'계약중',purchaseAt:'2026-11-20'});
 return {role,asOf:'2026-11-29',vehicles:ready([old,contract]),customerInput:ready([{carId:old.id,ownerId:old.ownerId,status:'pending',expiresAt:'2099-12-01T00:00:00Z'}]),documents:ready([{...old,missingGroups:['registration']}]),settlement:ready([{...contract,needsReview:true}])};
}
function snapshot(role='dealer',key='scope-'+role+'-A'){
 const value={key,month:'2026-11',loading:false,locked:false,hideMargin:false,workflow:workflow(role),rows:[{...vehicle(),inventoryCost:1234500,inventoryLoan:0,margin:200000}]};
 if(role==='accountant')Object.assign(value,{mode:'accountant',rows:[],hideMargin:true,workSummary:{totalCount:3,inventoryCount:2,contractCount:1,monthPurchaseCount:1,inventoryBuyAmount:1234500,monthSaleCount:1,series:[{month:'2026-09',purchases:1,sales:0},{month:'2026-10',purchases:1,sales:0},{month:'2026-11',purchases:1,sales:1}]},financeSummary:{limit:0,used:0,lenders:[]}});
 return value;
}
function fixture(t,{role='dealer',mobile=false}={}){
 const dom=new JSDOM('<main id="workspace"><section id="snote-dashboard-home" hidden></section><section id="snote-home-weather" hidden><button id="snote-weather" type="button"><span data-weather-temp>—°</span></button><span id="weather-live" aria-live="polite"></span></section></main>',{url:'https://s-note.kr/',runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window,doc=w.document,host=doc.getElementById('snote-dashboard-home'),weather=doc.getElementById('snote-home-weather'),weatherButton=doc.getElementById('snote-weather');
 const f={dom,w,doc,host,weather,weatherButton,snapshot:snapshot(role),authorized:true,calls:[],events:[],mounts:0,activations:0,deactivations:0,newsMounts:0,requests:0};
 const media=new w.EventTarget();media.matches=mobile;media.media='(max-width:760px)';w.matchMedia=()=>media;
 w.route='dashboard';w.fetch=()=>{f.requests++;throw Error('Dashboard view must not perform network requests');};
 w.snoteHomeDashboardBridge={snapshot:()=>f.snapshot,current:key=>f.authorized&&w.route==='dashboard'&&key===f.snapshot.key,openTask:(kind,key,target)=>{f.calls.push({kind,key,target:target?copy(target):undefined});return true;},navigate:(page,key)=>{f.calls.push({page,key});return true;},unlock:key=>{f.calls.push({unlock:key});return true;}};
 w.SnoteDashboardNews={mount(){f.newsMounts++;throw Error('Automotive news UI is removed for every role');},reset(){}};
 for(const name of ['snote:home-auxiliary-open','snote:home-auxiliary-close','snote:home-dashboard-rendered'])w.addEventListener(name,event=>f.events.push({type:name,detail:copy(event.detail)}));
 w.SnoteDealerSchedulerUI={mount(element){
  f.mounts++;const layout=doc.createElement('div');layout.className='snote-scheduler-layout';
  const calendar=doc.createElement('section');calendar.className='snote-scheduler-calendar';calendar.textContent='가상 월간 달력';
  const aside=doc.createElement('aside');aside.className='snote-scheduler-sidebar';
  const agenda=doc.createElement('div');agenda.className='snote-scheduler-agenda';
  for(const[kind,label]of [['today','오늘 일정'],['upcoming','다가올 일정']]){const section=doc.createElement('section');section.dataset.agenda=kind;const heading=doc.createElement('h3');heading.textContent=label;section.append(heading);agenda.append(section);}
  const slot=doc.createElement('div');slot.className='snote-scheduler-work-slot';aside.append(agenda,slot);layout.append(calendar,aside);element.replaceChildren(layout);
  f.scheduler=element;f.agenda=agenda;f.workSlot=slot;
  return {activate(){f.activations++;},deactivate(){f.deactivations++;},setWork(content){slot.replaceChildren();if(content)slot.append(content);}};
 }};
 w.eval(code('sales-overview.js'));w.eval(code('home-priorities.js'));w.eval(code('home-dashboard.js'));
 f.q=selector=>host.querySelector(selector);f.qa=selector=>[...host.querySelectorAll(selector)];
 f.repaint=async(patch={})=>{f.snapshot={...f.snapshot,...patch};w.dispatchEvent(new w.Event('snote:home-workflow-changed'));await flush();};
 f.changeRole=async(next,key='scope-'+next+'-B')=>{f.snapshot=snapshot(next,key);w.dispatchEvent(new w.Event('snote:home-workflow-changed'));await flush();};
 f.route=async page=>{w.route=page;w.dispatchEvent(new w.CustomEvent('snote:route-changed',{detail:{page}}));await flush();};
 f.toggle=async(element,open)=>{element.open=open;element.dispatchEvent(new w.Event('toggle'));await flush();};
 t.after(()=>w.close());return f;
}
function noNews(f){
 assert.equal(f.doc.querySelector('#snote-dashboard-news'),null);
 assert.equal(f.doc.querySelector('[aria-label="자동차 칼럼"]'),null);
 assert(!f.host.textContent.includes('자동차 칼럼'));
 assert.equal(f.newsMounts,0);assert.equal(f.requests,0);
 assert(f.events.every(event=>event.detail?.kind!=='news'),'The removed news pane emits no activation events');
}
function dealerRow(f){
 const cards=f.qa('.snote-home-priority-card');assert.equal(cards.length,1,'The dealer retains only the existing long inventory card');
 const card=cards[0];assert.equal(card.dataset.workKind,'long-inventory');
 let row=card.parentElement;while(row&&!row.contains(f.weather))row=row.parentElement;
 assert(row&&row!==f.host&&f.workSlot.contains(row),'Long inventory and the persistent weather host share a work-slot row');
 assert(row.classList.contains('snote-home-dealer-summary'));assert(card.closest('.snote-home-long-inventory'));assert.equal(f.weather.dataset.weatherPresentation,'card','The existing weather controller receives the dealer card presentation');
 const chart=f.q('.snote-home-chart-group');assert(chart,'The existing chart remains available');
 assert(!row.contains(chart),'The chart is outside the long inventory/weather row');
 assert(row.compareDocumentPosition(chart)&f.w.Node.DOCUMENT_POSITION_FOLLOWING,'The chart follows the work row');
 assert(f.agenda.compareDocumentPosition(row)&f.w.Node.DOCUMENT_POSITION_FOLLOWING,'The work row follows Today/Upcoming agenda');
 return {card,row,chart};
}

test('dealer keeps only long inventory beside weather beneath agenda, with the chart below',async t=>{
 const f=fixture(t);await flush();assert.equal(f.host.dataset.state,'ready');
 assert(![...f.host.children].some(element=>element.classList.contains('snote-home-priorities')));assert(!f.qa('h2').some(heading=>heading.textContent.trim()==='업무 현황'));
 assert.equal(f.q('[data-work-kind="customer-input"]'),null);assert.equal(f.q('[data-work-kind="contract-progress"]'),null);
 const {card}=dealerRow(f);assert.equal(card.querySelector('strong').textContent,'1');assert.equal(card.querySelector('.snote-home-priority-title').textContent,'장기 재고');
 assert.equal(card.querySelector('[data-home-task-id]').dataset.homeTaskId,'old-car');assert.equal(card.querySelector('[data-home-task-id]').dataset.homeTaskOwner,'dealer-A');
 assert.equal(f.doc.getElementById('snote-home-weather'),f.weather);assert.equal(f.weather.hidden,false);assert.equal(f.mounts,1);noNews(f);
});

test('unverified long inventory remains unknown rather than a confirmed zero',async t=>{
 const f=fixture(t);await flush();
 for(const state of ['loading','unavailable']){
  await f.repaint({workflow:{...f.snapshot.workflow,vehicles:{state}}});const {card}=dealerRow(f);
  assert.equal(card.dataset.workState,state);assert.equal(card.querySelector('.snote-home-priority-amount strong').textContent,'—');assert.equal(card.querySelector('.snote-home-priority-amount small'),null);assert.equal(card.querySelectorAll('[data-home-task-id]').length,0);
 }
 await f.repaint({workflow:{...f.snapshot.workflow,vehicles:ready([])}});const {card}=dealerRow(f);assert.equal(card.dataset.workState,'ready');assert.equal(card.querySelector('.snote-home-priority-amount strong').textContent,'0');noNews(f);
});

test('long inventory retains exact task/key/owner delegation and stale cards cannot act',async t=>{
 const f=fixture(t);await flush();const {card}=dealerRow(f),full=card.querySelector('[data-home-task="long-inventory"]'),item=card.querySelector('[data-home-task-id]');
 full.click();item.click();assert.deepEqual(f.calls,[{kind:'long-inventory',key:'scope-dealer-A',target:undefined},{kind:'long-inventory',key:'scope-dealer-A',target:{id:'old-car',ownerId:'dealer-A'}}]);
 f.calls.length=0;await f.repaint({key:'scope-dealer-next'});full.click();item.click();assert.deepEqual(f.calls,[]);
 dealerRow(f).card.querySelector('[data-home-task-id]').click();assert.deepEqual(f.calls,[{kind:'long-inventory',key:'scope-dealer-next',target:{id:'old-car',ownerId:'dealer-A'}}]);
 f.calls.length=0;f.authorized=false;dealerRow(f).card.querySelector('[data-home-task]').click();assert.deepEqual(f.calls,[]);
});

test('same weather node and listeners survive dealer rerenders and a role change',async t=>{
 const f=fixture(t);await flush();let clicks=0;f.weatherButton.addEventListener('click',()=>clicks++);
 f.weatherButton.focus();assert.equal(f.doc.activeElement,f.weatherButton);
 await f.repaint({rows:[{...f.snapshot.rows[0],margin:300000}]});dealerRow(f);assert.equal(f.doc.activeElement,f.weatherButton,'Repainting the visible weather card preserves its button focus');assert.equal(f.doc.querySelectorAll('#snote-home-weather').length,1);assert.equal(f.doc.getElementById('snote-weather'),f.weatherButton);f.weatherButton.click();assert.equal(clicks,1);
 await f.changeRole('accountant');assert.equal(f.doc.getElementById('snote-home-weather'),f.weather);assert.equal(f.weather.hidden,true);assert.equal(f.weather.dataset.weatherPresentation,undefined);assert.equal(f.doc.querySelectorAll('#snote-weather').length,1);
 const aux=f.q('#snote-home-auxiliary');assert(aux&&!aux.open);await f.toggle(aux,true);f.weatherButton.click();assert.equal(clicks,2);assert.equal(f.mounts,1);noNews(f);
});

test('dealer weather activation is current-scoped, closes on route leave and reopens only for the new scope',async t=>{
 const f=fixture(t);await flush();const weatherEvents=()=>f.events.filter(event=>event.detail?.kind==='weather');
 assert(weatherEvents().some(event=>event.type==='snote:home-auxiliary-open'&&event.detail.key==='scope-dealer-A'));
 await f.route('buy');assert.equal(f.weather.hidden,true);assert.equal(f.host.hidden,true);assert(weatherEvents().some(event=>event.type==='snote:home-auxiliary-close'&&event.detail.key==='scope-dealer-A'));
 const before=weatherEvents().length;await f.repaint({key:'scope-dealer-new-login'});assert.equal(weatherEvents().length,before,'An inactive page cannot activate the weather');
 await f.route('dashboard');assert.equal(f.weather.hidden,false);assert(weatherEvents().some(event=>event.type==='snote:home-auxiliary-open'&&event.detail.key==='scope-dealer-new-login'));assert.equal(f.doc.getElementById('snote-home-weather'),f.weather);noNews(f);
});

for(const role of ['admin','accountant'])test(role+' retains three top priorities and a collapsed weather-only auxiliary',async t=>{
 const f=fixture(t,{role});await flush();assert.equal(f.host.dataset.state,'ready');
 assert(f.host.firstElementChild.classList.contains('snote-home-priorities'));
 assert.deepEqual(f.qa('.snote-home-priority-card').map(card=>card.dataset.workKind),role==='accountant'?['transfer-registration','missing-documents','settlement-review']:['customer-input','contract-progress','long-inventory']);
 const aux=f.q('#snote-home-auxiliary');assert(aux&&!aux.open);assert.equal(f.weather.hidden,true);assert.equal(f.weather.dataset.weatherPresentation,undefined);assert(aux.contains(f.weather));noNews(f);
 await f.toggle(aux,true);assert.equal(f.weather.hidden,false);assert.equal(f.events.filter(event=>event.type==='snote:home-auxiliary-open').at(-1).detail.key,f.snapshot.key);noNews(f);
 await f.repaint(role==='accountant'?{workSummary:{...f.snapshot.workSummary,inventoryBuyAmount:2345600}}:{rows:[{...f.snapshot.rows[0],margin:300000}]});
 const latest=f.q('#snote-home-auxiliary');assert(latest.open,'The current scope retains its explicit weather disclosure');assert.equal(f.doc.getElementById('snote-home-weather'),f.weather);
 await f.toggle(latest,false);assert.equal(f.weather.hidden,true);assert.equal(f.events.filter(event=>event.type==='snote:home-auxiliary-close').at(-1).detail.key,f.snapshot.key);noNews(f);
});

test('detached auxiliary toggles cannot activate an old role or company scope',async t=>{
 const f=fixture(t,{role:'admin'});await flush();const old=f.q('#snote-home-auxiliary');await f.toggle(old,true);
 await f.changeRole('accountant','scope-accountant-other-company');const latest=f.q('#snote-home-auxiliary');assert(latest&&!latest.open);const before=f.events.length;
 await f.toggle(old,true);assert.equal(f.events.length,before);assert.equal(f.weather.hidden,true);assert(latest.contains(f.weather));noNews(f);
});

test('locked financial data remains protected while removed news never returns',async t=>{
 for(const role of ['dealer','admin']){
  const f=fixture(t,{role});await flush();await f.repaint({locked:true,rows:[]});assert.equal(f.host.dataset.state,'locked');assert(f.q('.snote-home-unlock'));assert.equal(f.q('.snote-home-chart-group'),null);assert(!f.host.textContent.includes('1,234,500'));noNews(f);
  f.q('.snote-home-unlock').click();assert.deepEqual(f.calls.at(-1),{unlock:f.snapshot.key});
 }
});
