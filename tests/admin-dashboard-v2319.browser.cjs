'use strict';
// Actual app/Auth/role bridges. All accounts, vehicles, schedules and replies are synthetic.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require('./encar/node_modules/playwright');
const {backend,boot,constants:{A,B,ADMIN,PASSWORD}}=require('./dealer-scheduler.browser.cjs');
const ROOT=path.resolve(__dirname,'..'),OUT=process.env.SNOTE_ADMIN_HOME_ARTIFACTS||'/workspace/work/admin-dashboard-v2319';fs.mkdirSync(OUT,{recursive:true});
const HOME='#snote-dashboard-home',CAL='#snote-dealer-scheduler';
function currentScheduleContract(state){
 const rpc=state.rpc,model=require('../assets/dealer-scheduler-store.js').model;
 state.rpc=async(label,input)=>{
  if(input.name!=='snote_schedule_list_v2')return rpc(label,input);
  const result=await rpc(label,{...input,name:'snote_schedule_list'});if(result.error)return result;
  const data=result.data,range=model.monthRange(data.month),series=rows=>rows.map(row=>({...row,endDate:row.eventDate,recurrence:'none'})),events=model.occurrences(series(data.events),range.rangeStart,range.rangeEnd);
  const dayCounts=Object.fromEntries(model.calendarGrid(data.month).filter(Boolean).map(day=>[day,events.filter(event=>event.occurrenceStartDate<=day&&event.occurrenceEndDate>=day).length]));
  return{data:{...data,...range,dayCounts,schemaVersion:2,events,todayEvents:model.occurrences(series(data.todayEvents),data.today,data.today),upcomingEvents:model.occurrences(series(data.upcomingEvents),'2027-03-16','2028-03-15'),overdueEvents:model.occurrences(series(data.overdueEvents),'2026-03-15','2027-03-14')},error:null};
 };
}
const hashes=()=>Object.fromEntries(['assets/home-dashboard.js','assets/home-dashboard.css','snote-app-core.js','snote-app-cloud.js','assets/dealer-scheduler.js'].map(file=>[file,crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT,file))).digest('hex')]));
const settle=p=>p.evaluate(async()=>{await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));});
async function ready(p){await p.locator(HOME+'[data-state=ready]').waitFor();await p.locator(CAL+'[data-state=ready]').waitFor();await settle(p);}
async function projection(p){return p.locator(HOME).evaluate(home=>{
 const bounds=selector=>{const e=home.querySelector(selector);if(!e)return null;const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};};
 const shape=e=>e.tagName.toLowerCase()+(e.id?'#'+e.id:'')+(e.className?'.'+String(e.className).trim().replace(/\s+/g,'.'):'');
 return {state:home.dataset.state,mode:home.dataset.mode,children:[...home.children].map(shape),work:[...home.querySelector('.snote-home-work').children].map(shape),priorities:[...home.querySelectorAll('[data-work-kind]')].map(e=>e.dataset.workKind),tabs:[...home.querySelectorAll('.snote-home-chart-tab')].map(e=>e.textContent),weatherCard:home.querySelector('#snote-home-weather')?.dataset.weatherPresentation,auxiliary:!!home.querySelector('#snote-home-auxiliary'),agenda:[...home.querySelectorAll('[data-agenda]')].map(e=>({kind:e.dataset.agenda,visible:e.getBoundingClientRect().height>0})),weatherVisible:home.querySelector('#snote-home-weather').getBoundingClientRect().height>0,home:bounds(':scope'),calendar:bounds('.snote-scheduler-calendar'),workBounds:bounds('.snote-home-work'),chart:bounds('.snote-home-chart-group'),overflow:document.documentElement.scrollWidth>innerWidth||home.scrollWidth>home.clientWidth+1};
 });}
async function check(browser,role,width,{locked=false}={}){
 const state=backend(),id=role==='admin'?ADMIN:A;currentScheduleContract(state);state.lock=locked;state.seed(id,{title:'본인 일정'});state.seed(B,{title:'타 직원 비공개 일정'});
 const f=await boot(browser,state,width,'admin-home-'+role+'-'+width+'-'+locked,role+'@example.invalid'),p=f.page;
 try{
  if(width<=760)await p.setViewportSize({width,height:844});
  await p.locator(CAL+'[data-state=ready]').waitFor();await p.locator(HOME+'[data-state='+(locked?'locked':'ready')+']').waitFor();await settle(p);
  assert.equal(await p.locator('#zc-dashboard-gate').isVisible(),false,'Fresh home shows the personal calendar without automatically opening the finance gate');
  const access=await p.evaluate(()=>({role:currentUser.role,company:snotePageAllowed('companyBuy'),prestock:snotePageAllowed('prestock'),own:snoteHomeDashboardBridge.snapshot().rows.map(row=>row.id)}));
  assert.equal(access.role,role);assert.equal(access.company,role==='admin');assert.equal(access.prestock,role==='admin');
  if(locked){
   assert.deepEqual(access.own,[]);assert.equal(await p.locator(HOME+' .snote-home-chart-group').count(),0);assert.equal(await p.locator(HOME+' .snote-home-unlock').count(),1);
   await p.evaluate(()=>navigate('finance'));await p.locator('#zc-dashboard-gate').waitFor({state:'visible'});assert.equal(await p.evaluate(()=>route),'dashboard');await p.keyboard.press('Escape');
   const session=await p.evaluate(()=>SnoteIdleSession.inspect().sessionId);await p.locator(HOME+' .snote-home-unlock').click();await p.locator('#zc-dashboard-gate').waitFor({state:'visible'});await p.locator('#zc-dashboard-gate-password').fill(PASSWORD);await p.locator('#zc-dashboard-gate-submit').click();await p.locator('#zc-dashboard-gate').waitFor({state:'hidden'});await ready(p);assert.equal(await p.evaluate(()=>SnoteIdleSession.inspect().sessionId),session);
  }
  const before=await p.evaluate(()=>JSON.stringify(cars));
  await p.evaluate(({B})=>{cars.push({id:'foreign-home-car',ownerId:'cld_'+B.replaceAll('-','').slice(0,18),model:'타 직원 비공개 차량',plate:'88가8888',purchaseAt:'2026-01-01',status:'판매중',buy:990000000,sell:999000000,moneyUnit:'KRW',inventoryLoan:0,costs:{}});window.dispatchEvent(new Event('snote:sales-data-changed'));},{B});await settle(p);
  assert.deepEqual(await p.evaluate(()=>snoteHomeDashboardBridge.snapshot().rows.map(row=>row.id)),['scheduler-car-'+id]);
  assert.equal(await p.locator(HOME+' [data-work-kind=long-inventory] .snote-home-priority-amount strong').textContent(),'1');
  assert.doesNotMatch(await p.locator(HOME).innerText(),/타 직원 비공개/);assert((await p.locator(HOME).innerText()).includes('본인 일정'));
  const value=await projection(p);assert.equal(value.state,'ready');assert.equal(value.mode,'owner');assert.deepEqual(value.priorities,['long-inventory']);assert.equal(value.auxiliary,false);assert.equal(value.weatherCard,'card');assert.deepEqual(value.tabs,['매입 대수','판매 대수','판매 수익']);assert.equal(value.overflow,false);
  if(width<=760){assert(value.agenda.every(row=>!row.visible));assert.equal(value.weatherVisible,false);}else{assert(value.agenda.every(row=>row.visible));assert.equal(value.weatherVisible,true);}
  assert.equal(state.writes.length,0);assert(!state.rpcCalls.some(row=>/zc_write_dataset|finance_lock_save|profile_save/.test(row.name)));assert.equal(await p.evaluate(original=>JSON.stringify(cars.filter(row=>row.id!=='foreign-home-car'))===original,before),true);
  await p.screenshot({path:path.join(OUT,role+'-'+width+(locked?'-locked-unlocked':'')+'.png'),fullPage:width<=760});
  return {role,width,initiallyLocked:locked,scopeOwnOnly:true,adminRightsPreserved:true,financeGatePreserved:true,...value};
 }catch(error){await p.screenshot({path:path.join(OUT,'failure-'+role+'-'+width+'.png'),fullPage:true}).catch(()=>{});throw error;}finally{await f.finish();}
}
(async()=>{const before=hashes(),browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'}),results=[];try{
 for(const width of [1440,390,320]){const pair=[];for(const role of ['dealer','admin']){const r=await check(browser,role,width);results.push(r);pair.push(r);console.log('PASS '+role+' dashboard '+width);}
  const fields=['state','mode','children','work','priorities','tabs','weatherCard','auxiliary','agenda','weatherVisible','calendar','workBounds','chart','overflow'];for(const field of fields)assert.deepEqual(pair[0][field],pair[1][field],field+' differs between dealer/admin at '+width);
 }
 for(const role of ['dealer','admin']){results.push(await check(browser,role,1440,{locked:true}));console.log('PASS '+role+' fresh locked dashboard and finance gate');}
 assert.deepEqual(hashes(),before);fs.writeFileSync(path.join(OUT,'browser-validation.json'),JSON.stringify({ok:true,version:'2.319',sourceHashes:before,syntheticOnly:true,operatingReads:0,operatingWrites:0,results},null,2)+'\n');
 }finally{await browser.close();}})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
