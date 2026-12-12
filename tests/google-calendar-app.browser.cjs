'use strict';
// Real local S-NOTE/Auth/feature loading; every API, account and calendar below is synthetic.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require('./encar/node_modules/playwright');
const {backend:baseBackend,setup}=require('./accountant-scanner-v2247.browser.cjs');
const {constants:{PASSWORD}}=require('./dealer-scheduler.browser.cjs');
const M=require('../assets/dealer-scheduler-store.js').model,OUT=process.env.SNOTE_GCAL_APP_OUT||'/workspace/work/google-calendar-v2321/app';
fs.mkdirSync(OUT,{recursive:true});const clone=x=>structuredClone(x),deferred=()=>{let resolve;const promise=new Promise(done=>resolve=done);return{promise,resolve};},results=[];
const FILES=['snote-app-core.js','snote-app-cloud.js','assets/dealer-scheduler-store.js','assets/dealer-scheduler.js','assets/dealer-scheduler.css','assets/google-calendar-settings.js','assets/google-calendar-settings.css'],hashes=()=>Object.fromEntries(FILES.map(file=>[file,crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname,'..',file))).digest('hex')]));
function backend(){
 const s=baseBackend(),rpc=s.rpc;s.googleCalls=[];s.googleConnections=new Map();s.googleHold=null;s.rich=new Map();s.calendarRpc=[];
 s.rpc=async(label,input)=>{
  if(input.name==='snote_payment_accounts_read'){const actor=s.scope(input.token);return actor?{data:{user_id:actor.id,company_id:actor.companyId,revision:0,accounts:{vehicle:null,transfer:null}},error:null}:{data:null,error:{code:'42501'}};}
  if(!['snote_schedule_list_v3','snote_schedule_save_v3','snote_schedule_exception_v3'].includes(input.name))return rpc(label,input);
  s.calendarRpc.push({name:input.name,args:clone(input.args)});
  if(input.name==='snote_schedule_exception_v3')return{data:null,error:{code:'22023',message:'SCHEDULE_INVALID_EVENT'}};
  if(input.name==='snote_schedule_save_v3'){
   const {extended,...wire}=input.args.p_event,result=await rpc(label,{...input,name:'snote_schedule_save',args:{...input.args,p_event:wire}});if(result.error)return result;
   s.rich.set(wire.id,{...M.defaultExtended(),...s.rich.get(wire.id),...extended});result.data.event.extended=clone(s.rich.get(wire.id));return result;
  }
  const result=await rpc(label,{...input,name:'snote_schedule_list_v2'});if(result.error)return result;const data=result.data;data.schemaVersion=3;data.instanceState={pending:false,rangeStart:data.rangeStart,rangeEnd:data.rangeEnd};data.businessOverlays=[];
  for(const key of ['events','todayEvents','upcomingEvents','overdueEvents'])data[key]=data[key].map(event=>({...event,extended:clone(s.rich.get(event.id)||M.defaultExtended())}));return result;
 };
 return s;
}
function metadata(s,actor){
 if(!s.googleConnections.has(actor.id))s.googleConnections.set(actor.id,{id:crypto.randomUUID(),email:actor.email.replace('@','-google@'),calendarName:'S-NOTE 업무 일정',enabled:true,direction:'bidirectional',topics:['personal'],revision:1,status:'connected',lastSyncAt:null,lastError:'',conflictCount:0,includeDescriptions:false,includeLocations:false});
 return{companyId:actor.companyId,userId:actor.id,configured:true,connection:clone(s.googleConnections.get(actor.id)),availableTopics:[{id:'personal',label:'개인 일정',available:true},{id:'car_purchase',label:'차량 매입일',available:actor.role!=='accountant',reason:actor.role==='accountant'?'본인 개인 일정만 연동합니다.':''},{id:'car_repair',label:'정비 예정일',available:false,reason:'등록된 날짜 항목이 없습니다.'}]};
}
async function attach(f,s){
 await f.page.route('**/api/vehicle-taxonomy-probe*',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({ok:true,provider:'encar-api.com',configured:false})}));
 await f.page.route('**/api/google-calendar',async route=>{
  const request=route.request(),body=request.postDataJSON(),actor=s.scope(request.headers().authorization?.replace(/^Bearer /,''));s.googleCalls.push({action:body.action,actorId:actor?.id,companyId:body.companyId,payload:clone(body.payload)});
  const json=(status,value)=>route.fulfill({status,contentType:'application/json',headers:{'cache-control':'no-store'},body:JSON.stringify(value)});
  if(!actor||actor.companyId!==body.companyId)return json(403,{ok:false,code:'FORBIDDEN'});
  let value=metadata(s,actor);
  if(s.googleHold?.actorId===actor.id&&body.action==='status'){const h=s.googleHold;h.started.resolve();await h.release.promise;return json(200,value);}
  if(body.action==='configure'){const c=s.googleConnections.get(actor.id);if(body.payload.expectedRevision!==c.revision)return json(409,{ok:false,code:'CONFLICT'});Object.assign(c,clone(body.payload),{revision:c.revision+1});value=metadata(s,actor);}
  if(body.action==='sync'){s.googleConnections.get(actor.id).status='queued';value=metadata(s,actor);}
  if(body.action==='conflicts')value={companyId:actor.companyId,userId:actor.id,items:[]};
  return json(200,value);
 });
 await f.page.evaluate(()=>window.SnoteGoogleCalendarSettings?.refresh(true));
}
async function readyCalendar(p){await p.waitForFunction(()=>document.querySelector('#snote-dealer-scheduler[data-state=ready]'));}
async function openProfile(p){if(!await p.locator('#snote-profile-trigger').isVisible()){await p.locator('#mobile-menu-trigger').click();await p.clock.runFor(350);}await p.locator('#snote-profile-trigger').click();await p.locator('#snote-profile-google-calendar:visible').click();await p.locator('#snote-google-calendar-dialog[open]').waitFor();}
async function close(p){await p.locator('#snote-google-calendar-dialog[open] .snote-popup-close').click();await p.locator('#snote-google-calendar-dialog[open]').waitFor({state:'hidden'});}
async function logout(p){await p.evaluate(async()=>{await __normalState.client.auth.signOut({scope:'local'});});await p.waitForFunction(()=>!__normalState.ready&&currentUser===null);}
async function login(f,email){const p=f.page;const notice=p.locator('#snote-message-dialog[open][data-message-kind=notify]');if(await notice.count())await notice.locator('[data-message-accept]').click();await p.locator('#zc-cloud-email').fill(email);await p.locator('#zc-cloud-password').fill(PASSWORD);await p.locator('#zc-cloud-submit').click();await f.ready();await p.waitForFunction(()=>!__normalState.busy);}
function noWrites(s){assert.equal(s.officeCalls.length,0);assert.equal(s.infoWrites.length,0);assert.equal(s.boxWrites.length,0);assert.equal(s.scheduleWrites.length,0);assert.equal(s.monthlyWrites,0);assert(!s.rpcCalls.some(call=>/zc_write_dataset|profile.*save|member.*save|finance.*save/.test(call.name)));}
async function role(browser,email,width){
 const s=backend(),f=await setup(browser,width,email,s),p=f.page;try{
  await attach(f,s);await readyCalendar(p);await p.clock.runFor(1100);await p.waitForFunction(()=>typeof snoteGoogleCalendarBridge?.status==='function');const scope=await p.evaluate(()=>snoteGoogleCalendarBridge.context());assert(scope);assert(s.calendarRpc.some(call=>call.name==='snote_schedule_list_v3'));assert.equal(await p.locator('[data-google-calendar-status]').count(),1);
  if(scope.role!=='accountant'){
   assert.equal(await p.evaluate(()=>navigate('settings')),true);await p.locator('#snote-google-calendar-settings .snote-gcal-identity strong').waitFor();await p.waitForFunction(()=>document.querySelector('#snote-google-calendar-settings .snote-gcal-identity strong')?.textContent.includes('-google@'));
   assert((await p.locator('#snote-google-calendar-settings').innerText()).includes('Google 캘린더 연동'));assert.equal(await p.locator('#snote-google-calendar-settings input[value=car_repair]').isDisabled(),true);
   const select=p.locator('#snote-google-calendar-settings select');await select.selectOption('to_google');await p.locator('#snote-google-calendar-settings button[type=submit]').click();await p.waitForFunction(()=>document.querySelector('#snote-google-calendar-settings .snote-gcal-message')?.textContent==='연동 설정을 적용했습니다.');assert.equal(s.googleConnections.get(scope.actorId).direction,'to_google');assert.equal(s.googleCalls.filter(call=>call.action==='configure').length,1);
   assert.equal(await p.evaluate(()=>navigate('dashboard')),true);await readyCalendar(p);
  }else{assert.equal(await p.evaluate(()=>snotePageAllowed('settings')),false);assert.equal(await p.evaluate(()=>navigate('settings')),false);}
  await openProfile(p);await p.waitForFunction(()=>document.querySelector('#snote-google-calendar-dialog .snote-gcal-identity strong')?.textContent.includes('-google@'));const content=await p.locator('#snote-google-calendar-dialog').innerText();assert(content.includes(s.googleConnections.get(scope.actorId).email));assert.equal(await p.locator('#snote-google-calendar-dialog input[value=car_purchase]').isDisabled(),scope.role==='accountant');
  const geometry=await p.locator('#snote-google-calendar-dialog').evaluate(el=>{const r=el.getBoundingClientRect();return{x:r.x,right:r.right,width:innerWidth,page:document.documentElement.scrollWidth};});assert(geometry.x>=-1&&geometry.right<=width+1&&geometry.page<=width+1,JSON.stringify(geometry));await p.screenshot({path:path.join(OUT,scope.role+'-'+width+'.png')});await close(p);
  await p.locator('[data-google-calendar-status]').click();await p.locator('#snote-google-calendar-dialog[open]').waitFor();await close(p);noWrites(s);results.push({role:scope.role,width,settingsAccess:scope.role!=='accountant',profileAndBadge:true,pinnedMetadataCalls:s.googleCalls.length,calendarV3Calls:s.calendarRpc.length,unrelatedWrites:0});console.log('PASS '+scope.role+' '+width+'px real settings/profile/calendar integration');
 }catch(error){await p.screenshot({path:path.join(OUT,'failure-'+email.split('@')[0]+'-'+width+'.png'),fullPage:true}).catch(()=>{});throw error;}finally{await f.finish();}
}
async function stale(browser){
 const s=backend(),f=await setup(browser,390,'accountant@example.invalid',s),p=f.page;try{
  await attach(f,s);await openProfile(p);await p.waitForFunction(()=>document.querySelector('#snote-google-calendar-dialog .snote-gcal-identity strong')?.textContent.includes('-google@'));const old=await p.evaluate(()=>snoteGoogleCalendarBridge.context()),oldEmail=s.googleConnections.get(old.actorId).email;await p.evaluate(()=>window.__oldGoogleContext=snoteGoogleCalendarBridge.context());
  const h={actorId:old.actorId,started:deferred(),release:deferred()};s.googleHold=h;await p.evaluate(()=>{window.__heldGoogleRefresh=SnoteGoogleCalendarSettings.refresh(true);});await h.started.promise;await logout(p);assert.equal(await p.locator('#snote-google-calendar-dialog[open]').count(),0);await login(f,'accountant-two@example.invalid');s.googleHold=null;h.release.resolve();await p.evaluate(()=>__heldGoogleRefresh);await openProfile(p);await p.waitForFunction(()=>document.querySelector('#snote-google-calendar-dialog .snote-gcal-identity strong')?.textContent.includes('-google@'));const shown=await p.locator('#snote-google-calendar-dialog').innerText();assert(!shown.includes(oldEmail));assert.equal(await p.evaluate(()=>snoteGoogleCalendarBridge.current(__oldGoogleContext)),false);await close(p);noWrites(s);results.push({name:'logout/account switch discards a held old-account Google response',oldContextRejected:true,oldEmailRemoved:true,unrelatedWrites:0});console.log('PASS old-account late Google metadata discarded');
 }finally{s.googleHold?.release.resolve();await f.finish();}
}
if(require.main===module)(async()=>{const before=hashes(),browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});try{await role(browser,'dealer@example.invalid',1440);await role(browser,'admin@example.invalid',1440);await role(browser,'accountant@example.invalid',390);await stale(browser);assert.deepEqual(hashes(),before,'Frozen frontend sources changed during verification');fs.writeFileSync(path.join(OUT,'receipt.json'),JSON.stringify({ok:true,syntheticOnly:true,operatingReads:0,operatingWrites:0,sourceHashes:before,results},null,2)+'\n');}finally{await browser.close();}})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
