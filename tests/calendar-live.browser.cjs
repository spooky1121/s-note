'use strict';
// Real store/calendar/settings modules; all identities, channels and replies are
// synthetic. Every browser request except the local fixture document is blocked.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require('./encar/node_modules/playwright');
const ROOT=path.resolve(__dirname,'..'),OUT=process.env.SNOTE_CALENDAR_LIVE_OUT||'/workspace/work/weather-calendar-live-v2355/realtime/browser';
const FILES=['assets/dealer-scheduler-store.js','assets/dealer-scheduler.js','assets/dealer-scheduler.css','assets/google-calendar-settings.js','assets/google-calendar-settings.css'];
const hashes=()=>Object.fromEntries(FILES.map(file=>[file,crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT,file))).digest('hex')]));
const checks=[];
async function fixture(browser,{holdFirstMonth=false,holdFirstStatus=false}={}){
 const context=await browser.newContext({viewport:{width:1440,height:850},reducedMotion:'reduce'}),page=await context.newPage(),outbound=[],errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',route=>{outbound.push(route.request().url());return route.request().url()==='https://snote.test/'?route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="ko"><meta charset="utf-8"><title>Synthetic calendar live regression</title><style>body{margin:0;font-family:Arial;background:#f5f9fc}#snote-app{padding:24px;max-width:1400px;margin:auto;box-sizing:border-box}#spacer{height:1000px}</style><div id="snote-app"><section id="snote-dealer-scheduler"></section></div><div id="spacer"></div></html>'}):route.abort();});
 await page.goto('https://snote.test/');await page.clock.install({time:new Date('2026-12-12T03:00:00Z')});await page.clock.pauseAt(new Date('2026-12-12T03:00:01Z'));
 for(const file of ['assets/dealer-scheduler.css','assets/google-calendar-settings.css'])await page.addStyleTag({content:fs.readFileSync(path.join(ROOT,file),'utf8')});
 await page.addScriptTag({content:fs.readFileSync(path.join(ROOT,'assets/dealer-scheduler-store.js'),'utf8')});
 await page.evaluate(({holdFirstMonth,holdFirstStatus})=>{
  const M=SnoteDealerSchedulerData.model,actor='11111111-1111-4111-8111-111111111111',company='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',stamp='2026-12-12T03:00:00.000Z';
  const context={key:'synthetic-owner-session-one',actorId:actor,companyId:company,role:'dealer',ready:true};
  const row=(id,title,date)=>({id,title,notes:'Synthetic private note',eventDate:date,endDate:date,recurrence:'none',time:'10:00',completed:false,revision:1,createdAt:stamp,updatedAt:stamp,extended:M.defaultExtended()});
  const s=window.__live={context,revision:'1',rows:[row('dddddddd-dddd-4ddd-8ddd-dddddddddddd','Initial December event','2026-12-18'),row('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','Initial January event','2027-01-20')],monthCalls:[],revisionCalls:0,statusCalls:0,writes:0,hidden:false,offline:false,listeners:new Set(),retired:[],watchStarts:0,watchStops:0,holdFirstMonth,holdFirstStatus,holdMonth:false,holdStatus:false,metadata:{companyId:company,userId:actor,configured:true,connection:{id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',email:'synthetic@example.invalid',calendarName:'S-NOTE 업무 일정',enabled:true,direction:'bidirectional',topics:['personal'],revision:1,status:'connected',lastSyncAt:stamp,lastError:'',conflictCount:0},availableTopics:[{id:'personal',label:'개인 일정',available:true}]}};
  Object.defineProperty(document,'hidden',{configurable:true,get:()=>s.hidden});Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>s.hidden?'hidden':'visible'});Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>!s.offline});
  s.visible=value=>{s.hidden=!value;document.dispatchEvent(new Event('visibilitychange'));};s.online=value=>{s.offline=!value;dispatchEvent(new Event(value?'online':'offline'));};
  s.emitChanged=revision=>{for(const listener of [...s.listeners])listener.wake(revision);};s.emitStatus=status=>{for(const listener of [...s.listeners])listener.status(status);};
  const current=c=>!!s.context&&c?.key===s.context.key&&c.actorId===s.context.actorId&&c.companyId===s.context.companyId;
  const watch=(ctx,wake,status)=>{if(!current(ctx))throw{code:'CONTEXT_CHANGED'};const listener={ctx,wake,status};s.listeners.add(listener);s.watchStarts++;queueMicrotask(()=>{if(s.listeners.has(listener)&&current(ctx))status('SUBSCRIBED');});let live=true;return()=>{if(!live)return;live=false;s.listeners.delete(listener);s.retired.push(listener);s.watchStops++;};};
  const envelope=(ctx,month)=>{
   const range=M.monthRange(month),today=M.businessDate(),all=s.rows.map(row=>M.occurrences(row,row.eventDate,row.endDate)[0]);
   const groups={calendar:all.filter(x=>x.occurrenceStartDate<=range.rangeEnd&&x.occurrenceEndDate>=range.rangeStart),today:all.filter(x=>x.occurrenceStartDate<=today&&x.occurrenceEndDate>=today),upcoming:all.filter(x=>!x.completed&&x.occurrenceStartDate>today),overdue:all.filter(x=>!x.completed&&x.occurrenceEndDate<today)};
   return{schemaVersion:3,ok:true,companyId:ctx.companyId,ownerId:ctx.actorId,month,today,...range,liveRevision:s.revision,events:groups.calendar,todayEvents:groups.today,upcomingEvents:groups.upcoming,overdueEvents:groups.overdue,counts:Object.fromEntries(Object.entries(groups).map(([key,items])=>[key,items.length])),truncated:{calendar:false,today:false,upcoming:false,overdue:false},dayCounts:Object.fromEntries(M.calendarGrid(month).filter(Boolean).map(day=>[day,groups.calendar.filter(x=>x.occurrenceStartDate<=day&&x.occurrenceEndDate>=day).length])),instanceState:{pending:false,...range},businessOverlays:[]};
  };
  window.snoteDealerSchedulerBridge={schemaVersion:3,context:()=>s.context,current,watch,
   revision:async(ctx,{signal}={})=>{s.revisionCalls++;if(!current(ctx)||signal?.aborted)throw{code:'CONTEXT_CHANGED'};return{ok:true,companyId:ctx.companyId,ownerId:ctx.actorId,revision:s.revision};},
   listMonth:async(ctx,month,{signal}={})=>{s.monthCalls.push({key:ctx.key,month,revision:s.revision});const value=structuredClone(envelope(ctx,month));if(s.holdMonth||s.holdFirstMonth&&s.monthCalls.length===1)return new Promise(resolve=>s.releaseMonth=()=>resolve(value));if(!current(ctx)||signal?.aborted)throw{code:'CONTEXT_CHANGED'};return value;},
   save:async()=>{s.writes++;throw{code:'SYNTHETIC_NO_WRITE'};},remove:async()=>{s.writes++;throw{code:'SYNTHETIC_NO_WRITE'};}};
  window.snoteGoogleCalendarBridge={context:()=>s.context,current,watch,status:async ctx=>{s.statusCalls++;const value=structuredClone(s.metadata);if(s.holdStatus||s.holdFirstStatus&&s.statusCalls===1)return new Promise(resolve=>s.releaseStatus=()=>resolve(value));if(!current(ctx))throw{code:'CONTEXT_CHANGED'};return value;}};
  window.snoteConfirm=async()=>true;window.snoteNotify=()=>{};window.snotePrepareRouteChange=()=>true;
 },{holdFirstMonth,holdFirstStatus});
 for(const file of ['assets/google-calendar-settings.js','assets/dealer-scheduler.js'])await page.addScriptTag({content:fs.readFileSync(path.join(ROOT,file),'utf8')});
 await page.evaluate(()=>{window.__controller=SnoteDealerSchedulerUI.mount(document.getElementById('snote-dealer-scheduler'));__controller.activate();});
 const advance=async(ms=500)=>{await page.clock.runFor(ms);await page.evaluate(()=>Promise.resolve());};
 return{page,context,outbound,errors,advance};
}
const counts=p=>p.evaluate(()=>({months:__live.monthCalls.length,revisions:__live.revisionCalls,status:__live.statusCalls,listeners:__live.listeners.size}));
async function integration(browser){
 const f=await fixture(browser),p=f.page;try{
  await f.advance(900);assert.equal(await p.locator('#snote-dealer-scheduler').getAttribute('data-state'),'ready');
  await p.evaluate(()=>window.__grid=document.querySelector('.snote-scheduler-grid'));const baseline=await counts(p);
  await p.evaluate(()=>{__live.emitChanged(__live.revision);__live.emitChanged(__live.revision);});await f.advance(1200);
  assert.equal((await counts(p)).months,baseline.months);assert.equal(await p.evaluate(()=>__grid===document.querySelector('.snote-scheduler-grid')),true);
  await p.evaluate(()=>{window.__busyChanges=[];new MutationObserver(records=>{for(const r of records)if(r.attributeName==='aria-busy')__busyChanges.push(r.target.getAttribute('aria-busy'));}).observe(document.getElementById('snote-dealer-scheduler'),{attributes:true});__live.rows[0].title='External December update';__live.rows[0].revision++;__live.revision='2';__live.emitChanged('2');__live.emitChanged('2');});await f.advance(700);
  assert.equal((await counts(p)).months,baseline.months+1);assert.match(await p.locator('#snote-dealer-scheduler').innerText(),/External December update/);assert.equal(await p.evaluate(()=>__busyChanges.includes('true')),false);
  checks.push({case:'revision wake coalesces one quiet current-month read; unchanged revision preserves exact grid DOM',passed:true});
  await p.locator('[data-month-control=next]').click();await f.advance(500);assert.equal(await p.locator('#snote-scheduler-month-label').innerText(),'2027년 1월');
  await p.locator('.snote-scheduler-range-bar[data-event-id="eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"]').click();
  const dialog=p.locator('#snote-dealer-scheduler-dialog');await dialog.locator('[name=title]').fill('Unsaved local draft');
  const beforeDraft=await p.evaluate(()=>{const input=document.querySelector('#snote-dealer-scheduler-dialog [name=title]'),body=document.querySelector('.snote-scheduler-dialog-body');input.focus({preventScroll:true});input.setSelectionRange(3,11);body.scrollTop=70;window.scrollTo(0,80);window.__draftInput=input;return{scroll:body.scrollTop,page:scrollY,selection:[input.selectionStart,input.selectionEnd]};});
  const beforeChange=await counts(p);await p.evaluate(()=>{__live.rows[1].title='External January update';__live.rows[1].revision++;__live.revision='3';__live.emitChanged('3');});await f.advance(700);
  assert.equal((await counts(p)).months,beforeChange.months+1);assert.equal(await p.locator('#snote-scheduler-month-label').innerText(),'2027년 1월');assert.equal(await dialog.locator('[name=title]').inputValue(),'Unsaved local draft');
  const retained=await p.evaluate(()=>({sameInput:__draftInput===document.activeElement,selection:[__draftInput.selectionStart,__draftInput.selectionEnd],scroll:document.querySelector('.snote-scheduler-dialog-body').scrollTop,page:scrollY,day:document.querySelector('.snote-scheduler-day.is-selected')?.dataset.date,month:__live.monthCalls.at(-1).month}));
  assert.deepEqual(retained,{sameInput:true,selection:beforeDraft.selection,scroll:beforeDraft.scroll,page:beforeDraft.page,day:'2027-01-20',month:'2027-01'});
  await p.screenshot({path:path.join(OUT,'retained-january-draft.png')});await dialog.locator('.snote-scheduler-cancel').click();await f.advance(50);
  checks.push({case:'external update retains selected month/day, unsaved editor input identity, focus, selection and scroll',passed:true});
  const metadataBefore=await counts(p);await p.evaluate(()=>{__live.metadata.connection.status='reauth_required';__live.metadata.connection.lastSyncAt='2026-12-12T03:05:00Z';__live.emitStatus('CHANGED');__live.emitStatus('CHANGED');});await f.advance(700);
  assert.equal((await counts(p)).months,metadataBefore.months);assert.equal((await counts(p)).status,metadataBefore.status+1);assert.match(await p.locator('[data-google-calendar-status]').getAttribute('aria-label'),/재연결 필요/);
  await p.evaluate(()=>{__live.emitStatus('SUBSCRIBED');});await f.advance(700);assert.equal((await counts(p)).months,metadataBefore.months);
  checks.push({case:'empty status event and reconnect update Google badge without a full calendar read',passed:true});
  await p.evaluate(()=>{__live.visible(false);});const hidden=await counts(p);assert.equal(hidden.listeners,0);await f.advance(180000);assert.deepEqual(await counts(p),hidden);
  await p.evaluate(()=>__live.visible(true));await f.advance(800);const returned=await counts(p);assert.equal(returned.months,hidden.months);assert.equal(returned.revisions,hidden.revisions+1);
  await p.evaluate(()=>__live.online(false));const offline=await counts(p);assert.equal(offline.listeners,0);await f.advance(120000);assert.deepEqual(await counts(p),offline);
  await p.evaluate(()=>{__live.rows[1].title='Changed while offline';__live.rows[1].revision++;__live.revision='4';__live.online(true);});await f.advance(900);assert.equal((await counts(p)).months,offline.months+1);assert.match(await p.locator('#snote-dealer-scheduler').innerText(),/Changed while offline/);
  checks.push({case:'hidden/offline stop subscriptions and network reads; unchanged foreground return checks revision only; changed reconnect reconciles once',passed:true});
  await p.evaluate(()=>{__controller.deactivate();document.getElementById('snote-dealer-scheduler').hidden=true;dispatchEvent(new CustomEvent('snote:route-changed',{detail:{page:'buy'}}));});const left=await counts(p);assert.equal(left.listeners,0);await f.advance(120000);assert.deepEqual(await counts(p),left);
  await p.evaluate(()=>{document.getElementById('snote-dealer-scheduler').hidden=false;__controller.activate();dispatchEvent(new CustomEvent('snote:route-changed',{detail:{page:'dashboard'}}));});await f.advance(900);assert.equal((await counts(p)).months,left.months+1);
  await p.evaluate(()=>{__live.holdMonth=true;__live.rows[0].title='Stale account reply must not appear';__live.rows[0].revision++;__live.revision='5';__live.emitChanged('5');__live.holdStatus=true;window.__heldStatus=SnoteGoogleCalendarSettings.refresh(true);});await f.advance(200);assert.equal(await p.evaluate(()=>typeof __live.releaseMonth==='function'&&typeof __live.releaseStatus==='function'),true);
  await p.evaluate(()=>{__live.context=null;dispatchEvent(new Event('snote:auth-reset'));__live.releaseMonth();__live.releaseStatus();for(const listener of __live.retired){listener.wake('99');listener.status('CHANGED');}});await f.advance(1000);const loggedOut=await counts(p);assert.equal(loggedOut.listeners,0);await f.advance(180000);assert.deepEqual(await counts(p),loggedOut);assert.doesNotMatch(await p.locator('body').innerText(),/Stale account reply|synthetic@example.invalid|Changed while offline/);
  checks.push({case:'route leave and logout remove watches/timers; held old-owner responses and retired callbacks cannot restore private content',passed:true});
  assert.equal(await p.evaluate(()=>__live.writes),0);assert.deepEqual(f.outbound,['https://snote.test/']);assert.deepEqual(f.errors,[]);return{counts:await counts(p),outbound:f.outbound.length};
 }catch(error){await p.screenshot({path:path.join(OUT,'failure-integration.png'),fullPage:true}).catch(()=>{});throw error;}finally{await f.context.close();}
}
async function bootstrap(browser){
 const f=await fixture(browser,{holdFirstMonth:true,holdFirstStatus:true}),p=f.page;try{
  await p.evaluate(()=>{__live.rows[0].title='Mutation before live baseline';__live.rows[0].revision++;__live.revision='2';__live.metadata.connection.status='reauth_required';__live.emitChanged('2');__live.emitStatus('CHANGED');__live.releaseMonth();__live.releaseStatus();});await f.advance(1200);
  assert.match(await p.locator('#snote-dealer-scheduler').innerText(),/Mutation before live baseline/);assert.equal((await counts(p)).months,2);assert.match(await p.locator('[data-google-calendar-status]').getAttribute('aria-label'),/재연결 필요/);assert.equal((await counts(p)).status,2);
  assert.deepEqual(f.outbound,['https://snote.test/']);assert.deepEqual(f.errors,[]);await p.screenshot({path:path.join(OUT,'bootstrap-reconciled.png')});checks.push({case:'initial month/status snapshots held across an external mutation reconcile after subscription without swallowing the baseline or metadata wake',passed:true});
 }catch(error){await p.screenshot({path:path.join(OUT,'failure-bootstrap.png'),fullPage:true}).catch(()=>{});throw error;}finally{await f.context.close();}
}
async function main(){fs.mkdirSync(OUT,{recursive:true});const before=hashes(),browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});try{const integrationResult=await integration(browser);await bootstrap(browser);assert.deepEqual(hashes(),before,'Frontend source changed during browser verification');fs.writeFileSync(path.join(OUT,'receipt.json'),JSON.stringify({ok:true,syntheticOnly:true,operatingReads:0,operatingWrites:0,checks,integrationResult,sourceHashes:before,testSha256:crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex')},null,2)+'\n');console.log('PASS calendar live browser '+checks.length+' scenarios; real store/UI/settings, all data synthetic');}finally{await browser.close();}}
module.exports={main,fixture};if(require.main===module)main().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
