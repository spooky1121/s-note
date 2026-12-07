'use strict';
// Actual local index/Auth/store/UI; all users, vehicle rows and schedules are synthetic.
// The inherited network fixture intercepts requests and cannot modify a hosted service.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require('./encar/node_modules/playwright');
const {backend,setup}=require('./accountant-scanner-v2247.browser.cjs');
const {constants:{A,B,C,ACCOUNTANT,COMPANY}}=require('./dealer-scheduler.browser.cjs');
const ROOT=path.resolve(__dirname,'..'),OUT=process.env.SNOTE_SCHEDULER_ALL_EVENTS_DIR||'/workspace/work/scheduler-all-events-v2307/browser';fs.mkdirSync(OUT,{recursive:true});
const CAL='#snote-dealer-scheduler .snote-scheduler-calendar',HOST='#snote-dealer-scheduler',DIALOG='#snote-dealer-scheduler-dialog',WIDTHS=(process.env.SNOTE_SCHEDULER_ALL_EVENTS_WIDTHS||'1440,390,320').split(',').map(Number);
const FILES=['index.html','snote-app-core.js','snote-app-cloud.js','assets/dealer-scheduler.js','assets/dealer-scheduler.css','assets/dealer-scheduler-store.js'];
const hash=x=>crypto.createHash('sha256').update(x).digest('hex'),hashes=()=>Object.fromEntries(FILES.map(file=>[file,hash(fs.readFileSync(path.join(ROOT,file)))]));
const checks=[];
function makeState(){
 const s=backend();s.events.clear();s.expected=new Map();
 for(const [owner,prefix] of [[A,'딜러 본인'],[ACCOUNTANT,'경리 본인']]){
  const list=[];for(const [day,count] of [['2027-03-09',2],['2027-03-10',3],['2027-03-18',7]])for(let i=0;i<count;i++)list.push(s.seed(owner,{title:prefix+' '+count+'개 일정 '+(i+1)+' 길이가 긴 제목도 유지',eventDate:day,endDate:day,recurrence:'none',time:String(9+i).padStart(2,'0')+':30'}));
  list.push(s.seed(owner,{title:prefix+' 주간 경계를 넘는 기간',eventDate:'2027-03-14',endDate:'2027-03-22',recurrence:'none'}));
  list.push(s.seed(owner,{title:prefix+' 겹치는 기간',eventDate:'2027-03-15',endDate:'2027-03-19',recurrence:'none'}));s.expected.set(owner,list);
 }
 for(const [owner,title] of [[B,'동료 딜러 비공개'],[C,'다른 상사 비공개']])s.seed(owner,{title,eventDate:'2027-03-18'});
 const dataset=s.companyData.get(COMPANY).datasets.find(row=>row.dataset==='cars'&&row.ownerId===A),base={ownerId:'UNTRUSTED_PAYLOAD_OWNER',year:2026,km:10000,buy:10000000,sell:12000000,moneyUnit:'KRW',purchaseAt:'2027-03-18'};
 dataset.payload=[{...base,id:'dense-contract',model:'딜러 계약 차량',plate:'00가1101',status:'계약중',contractAt:'2027-03-18'},{...base,id:'dense-sale',model:'딜러 판매 차량',plate:'00가1102',status:'판매완료',soldAt:'2027-03-18',soldPrice:11000000}];
 const from=s.from;s.from=async(label,input)=>{const result=await from(label,input);return input.table==='zc_datasets'&&Array.isArray(result?.data)?{...result,data:result.data.map(row=>row.dataset==='cars'&&row.owner_id===A?{...row,payload:structuredClone(dataset.payload),revision:dataset.revision}:row)}:result;};
 s.expectedCars=structuredClone(dataset.payload);return s;
}
async function ready(p){await p.locator(HOST+'[data-state=ready]').waitFor();await p.waitForFunction(()=>!document.querySelector('main.content[data-route-transition]')&&getComputedStyle(document.body).visibility==='visible');await p.evaluate(()=>document.fonts.ready);await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));}
function selector(id){return CAL+' .snote-scheduler-range-bar[data-event-id="'+id+'"]';}
async function clickEditor(p,event){
 await p.locator(selector(event.id)).first().click();await p.locator(DIALOG+'[open]').waitFor();assert.equal(await p.locator(DIALOG+' [name=title]').inputValue(),event.title);assert.equal(await p.locator(DIALOG+' [name=eventDate]').inputValue(),event.eventDate);assert.equal(await p.locator(DIALOG+' [name=endDate]').inputValue(),event.endDate||event.eventDate);await p.locator(DIALOG+' .snote-scheduler-cancel').click();await p.locator(DIALOG+'[open]').waitFor({state:'hidden'});
}
async function geometry(p){return p.locator(CAL).evaluate(calendar=>{
 const box=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height};},rows=[...calendar.querySelectorAll('.snote-scheduler-calendar-row')];
 return {width:innerWidth,pageWidth:document.documentElement.scrollWidth,calendar:box(calendar),overflow:calendar.scrollWidth>calendar.clientWidth+1,rows:rows.map(row=>({row:box(row),bars:[...row.querySelectorAll('.snote-scheduler-range-bar')].map(e=>({id:e.dataset.eventId,day:e.dataset.rangeStart,end:e.dataset.rangeEnd,lane:Number(e.dataset.lane),title:{whiteSpace:getComputedStyle(e.querySelector('.snote-scheduler-event-title')).whiteSpace,...box(e.querySelector('.snote-scheduler-event-title'))},...box(e)})),trades:[...row.querySelectorAll('[data-vehicle-calendar-event]')].map(e=>({kind:e.dataset.kind,cell:box(e.closest('[data-date]')),...box(e)})),dates:[...row.querySelectorAll('.snote-scheduler-date')].map(e=>box(e))}))};
 });}
function assertGeometry(g){
 assert(g.pageWidth<=g.width+1,'No page horizontal overflow: '+JSON.stringify(g));assert.equal(g.overflow,false);assert(g.calendar.x>=-1&&g.calendar.right<=g.width+1);
 for(const {row,bars,trades,dates} of g.rows){for(const event of [...bars,...trades]){assert(event.width>0&&event.height>=10,'Every loaded event has a positive visible hitbox');assert(event.x>=row.x-1&&event.right<=row.right+1&&event.y>=row.y-1&&event.bottom<=row.bottom+1,'Event fits its calendar row: '+JSON.stringify({row,event}));}
  for(const trade of trades)assert(trade.x>=trade.cell.x-1&&trade.right<=trade.cell.right+1&&trade.bottom<=trade.cell.bottom+1,'Vehicle marker fits its day cell');
  for(const bar of bars){assert.equal(bar.title.whiteSpace,'nowrap','Each compact event title remains one line');assert(bar.title.height<=bar.height+1,'A title cannot wrap below its compact event bar');}
  for(let i=0;i<bars.length;i++)for(let j=i+1;j<bars.length;j++){const a=bars[i],b=bars[j],overlapX=Math.min(a.right,b.right)-Math.max(a.x,b.x),overlapY=Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y);assert(overlapX<=1||overlapY<=1,'Personal event hitboxes never overlap: '+JSON.stringify({a,b}));}
  for(const bar of bars)for(const other of [...trades,...dates]){const overlapX=Math.min(bar.right,other.right)-Math.max(bar.x,other.x),overlapY=Math.min(bar.bottom,other.bottom)-Math.max(bar.y,other.y);assert(overlapX<=1||overlapY<=1,'Personal bars do not cover dates or vehicle markers: '+JSON.stringify({bar,other}));}
 }
}
async function dayView(p,day){return p.locator(CAL).evaluate((calendar,day)=>{
 const box=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height};},cell=calendar.querySelector('[data-date="'+day+'"]'),row=cell.closest('.snote-scheduler-calendar-row'),head=cell.querySelector('.snote-scheduler-day-head'),date=cell.querySelector('.snote-scheduler-date'),more=cell.querySelector('.snote-scheduler-more'),bars=[...row.querySelectorAll('.snote-scheduler-range-bar')].filter(e=>e.dataset.rangeStart<=day&&e.dataset.rangeEnd>=day),trades=[...cell.querySelectorAll('[data-vehicle-calendar-event]')];
 return{day,row:box(row),calendar:box(calendar),cell:box(cell),head:box(head),date:box(date),more:more?{text:more.textContent,insideHead:head.contains(more),font:parseFloat(getComputedStyle(more).fontSize),weight:parseInt(getComputedStyle(more).fontWeight),background:getComputedStyle(more).backgroundColor,...box(more)}:null,personal:bars.map(e=>({id:e.dataset.eventId,font:parseFloat(getComputedStyle(e).fontSize),...box(e)})),trades:trades.map(e=>({kind:e.dataset.kind,...box(e)}))};
 },day);}
function assertDay(view,total){
 const shown=view.personal.length+view.trades.length;assert(shown<=4,'At most four event lines are shown for one date');
 for(const event of view.personal)assert(event.font>=8.5,'Compact personal schedule text stays readable');
 if(total>shown){assert(view.more,'Hidden events keep an explicit +N badge');assert.equal(view.more.text.replace(/\s/g,''),'+'+(total-shown)+'건');assert.equal(view.more.insideHead,true,'The remaining count stays beside the date in its header');assert(view.more.x>=view.head.x-1&&view.more.right<=view.head.right+1&&view.more.y>=view.head.y-1&&view.more.bottom<=view.head.bottom+1,'Count badge fits the date header');assert(view.date.right<=view.more.x+1||view.more.right<=view.date.x+1,'Date and count badge never overlap');assert(view.more.weight>=600,'The +N badge is emphasized');}
 else assert.equal(view.more,null,'A date with all events visible has no redundant +N badge');
 return shown;
}
async function dayList(p,day,events,vehicleCount){
 await p.locator(CAL+' [data-date="'+day+'"] .snote-scheduler-more').click();await p.locator(DIALOG+'[open]').waitFor();assert.equal(await p.locator(DIALOG+' form').isVisible(),false);
 assert.deepEqual(await p.locator(DIALOG+' .snote-scheduler-agenda-item').evaluateAll(nodes=>nodes.map(e=>e.dataset.eventId).sort()),events.map(e=>e.id).sort(),'Full day popup retains every loaded own personal event');
 assert.equal(await p.locator(DIALOG+' [data-vehicle-calendar-event]').count(),vehicleCount);
}
async function role(browser,email,owner){
 const state=makeState(),expected=state.expected.get(owner),f=await setup(browser,1440,email,state),p=f.page,measurements=[];
 try{
  await ready(p);const original=JSON.stringify([...state.events.values()]),denseDay='2027-03-18',dense=expected.filter(e=>e.eventDate<=denseDay&&(e.endDate||e.eventDate)>=denseDay),vehicleCount=owner===A?4:0;
  for(const width of WIDTHS){await p.setViewportSize({width,height:950});await ready(p);
   for(const [day,count] of [['2027-03-09',2],['2027-03-10',3]]){assert.equal(await p.locator(CAL+' .snote-scheduler-range-bar[data-range-start="'+day+'"][data-range-end="'+day+'"]').count(),count,'Ordinary '+count+' schedules all fit directly in the date');assertDay(await dayView(p,day),count);for(const event of expected.filter(e=>e.eventDate===day))await clickEditor(p,event);}
   const before=await dayView(p,denseDay);assertDay(before,dense.length+vehicleCount);
   const spanning=expected.find(e=>e.eventDate==='2027-03-14'),segments=p.locator(selector(spanning.id));assert.equal(await segments.count(),2,'A visible period keeps a segment in both weeks');const lane=await segments.first().getAttribute('data-lane');assert.deepEqual(await segments.evaluateAll(nodes=>nodes.map(e=>({start:e.dataset.rangeStart,end:e.dataset.rangeEnd,column:e.style.gridColumn,lane:e.dataset.lane}))),[{start:'2027-03-14',end:'2027-03-22',column:'1 / 8',lane},{start:'2027-03-14',end:'2027-03-22',column:'1 / 3',lane}]);assert(await segments.first().evaluate(e=>e.classList.contains('continues-after')));assert(await segments.last().evaluate(e=>e.classList.contains('continues-before')));
   const text=await p.locator(HOST).innerText();assert(!/동료 딜러 비공개|다른 상사 비공개/.test(text));assert(!text.includes(owner===A?'경리 본인':'딜러 본인'));
   if(owner===ACCOUNTANT){assert.equal(await p.locator(CAL+' [data-vehicle-calendar-event]').count(),0);assert.equal(await p.locator(CAL+' .snote-scheduler-vehicle-legend:visible').count(),0);assert.equal(await p.evaluate(()=>snoteDealerVehicleCalendarBridge.snapshot()),null);}
   else{const contract=p.locator(CAL+' [data-date="'+denseDay+'"] [data-kind=contract]');assert.equal(await contract.count(),1);assert.match(await contract.getAttribute('aria-label'),/읽기 전용/);await contract.click();assert.equal(await p.locator(DIALOG+'[open]').count(),0);}
   for(const event of dense){await dayList(p,denseDay,dense,vehicleCount);await p.locator(DIALOG+' .snote-scheduler-agenda-item[data-event-id="'+event.id+'"]').click();assert.equal(await p.locator(DIALOG+' [name=title]').inputValue(),event.title);assert.equal(await p.locator(DIALOG+' [name=eventDate]').inputValue(),event.eventDate);assert.equal(await p.locator(DIALOG+' [name=endDate]').inputValue(),event.endDate||event.eventDate);await p.locator(DIALOG+' .snote-scheduler-cancel').click();await p.locator(DIALOG+'[open]').waitFor({state:'hidden'});}
   const more=[];for(let i=0;i<20;i++)more.push(state.seed(owner,{title:'추가 밀집 일정 '+i,eventDate:denseDay,endDate:denseDay,recurrence:'none'}));
   const readCount=state.scheduleCalls.length;await p.evaluate(()=>dispatchEvent(new CustomEvent('snote:scheduler-context-changed')));await p.waitForFunction(()=>document.querySelector('#snote-dealer-scheduler')?.dataset.state==='ready');for(let i=0;i<100&&state.scheduleCalls.length===readCount;i++)await new Promise(resolve=>setTimeout(resolve,10));await p.waitForFunction(total=>document.querySelector('#snote-dealer-scheduler [data-date="2027-03-18"] .snote-scheduler-more')?.textContent.includes(String(total)),dense.length+vehicleCount+20-before.personal.length-before.trades.length);await ready(p);
   const after=await dayView(p,denseDay);assertDay(after,dense.length+vehicleCount+20);assert(Math.abs(after.row.height-before.row.height)<1,'Adding twenty schedules cannot grow the week row');assert(Math.abs(after.calendar.height-before.calendar.height)<1,'Adding twenty schedules cannot grow the month calendar');
   await dayList(p,denseDay,[...dense,...more],vehicleCount);const last=more.at(-1);await p.locator(DIALOG+' .snote-scheduler-agenda-item[data-event-id="'+last.id+'"]').click();assert.equal(await p.locator(DIALOG+' [name=title]').inputValue(),last.title);await p.locator(DIALOG+' .snote-scheduler-cancel').click();await p.locator(DIALOG+'[open]').waitFor({state:'hidden'});
   const g=await geometry(p);assertGeometry(g);measurements.push({width,before,after,geometry:g});await p.evaluate(()=>scrollTo({top:0,behavior:'instant'}));await p.screenshot({path:path.join(OUT,(owner===A?'dealer':'accountant')+'-'+width+'.png'),fullPage:true});
   for(const event of more)state.events.delete(event.id);await p.evaluate(()=>dispatchEvent(new CustomEvent('snote:scheduler-context-changed')));await p.waitForFunction(total=>document.querySelector('#snote-dealer-scheduler [data-date="2027-03-18"] .snote-scheduler-more')?.textContent.replace(/\s/g,'')==='+'+total+'건',dense.length+vehicleCount-before.personal.length-before.trades.length);await ready(p);
  }
  assert.equal(JSON.stringify([...state.events.values()]),original);assert.equal(state.scheduleWrites.length,0);assert.equal(state.writes.length,0);assert.deepEqual(state.companyData.get(COMPANY).datasets.find(row=>row.dataset==='cars'&&row.ownerId===A).payload,state.expectedCars);
  const result={role:owner===A?'dealer':'accountant',widths:WIDTHS,sameDayCounts:[2,3,7],personalEvents:expected.length,spanningSegments:2,clickedEditors:WIDTHS.length*15,maximumVisibleLines:4,fixedHeightAfterTwentyMore:true,calendarGeometry:measurements,personalAndVehicleScopePreserved:true,scheduleWrites:0,vehicleWrites:0};checks.push(result);console.log('PASS '+result.role+' 2/3 visible, 7+ compact four lines, exact +N popup/editors, fixed height and scope at '+WIDTHS.join('/'));await f.finish();
 }catch(error){await p.screenshot({path:path.join(OUT,'failure-'+(owner===A?'dealer':'accountant')+'.png'),fullPage:true}).catch(()=>{});fs.writeFileSync(path.join(OUT,'failure-details.json'),JSON.stringify({error:error.stack,geometry:await geometry(p).catch(()=>null),scheduleCalls:state.scheduleCalls.slice(-8)},null,2));await f.context.close();throw error;}
}
if(require.main===module)(async()=>{const before=hashes(),browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});try{const group=process.env.SNOTE_SCHEDULER_ALL_EVENTS_ROLE;if(!group||group==='dealer')await role(browser,'dealer@example.invalid',A);if(!group||group==='accountant')await role(browser,'accountant@example.invalid',ACCOUNTANT);assert.deepEqual(hashes(),before,'Product sources changed while browser tests ran');fs.writeFileSync(path.join(OUT,'results'+(group?'-'+group:'')+'.json'),JSON.stringify({ok:true,syntheticOnly:true,operatingReads:0,operatingWrites:0,checks,sourceHashes:before,testSha256:hash(fs.readFileSync(__filename)),limitations:['Synthetic Auth/RPC responses only; no hosted database or real account changed.','Desktop/mobile Chromium viewport emulation, not physical devices.']},null,2)+'\n');}finally{await browser.close();}})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
