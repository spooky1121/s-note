'use strict';
// Actual dashboard, role bridge, observer and weather controller. Accounts,
// schedules and first-party responses are synthetic; no external requests.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require('./encar/node_modules/playwright');
const {boot,constants:{PASSWORD,DB}}=require('./normal-login.browser.cjs');
const {backend}=require('./calendar-accountant-v2244.browser.cjs');
const ROOT=path.resolve(__dirname,'..'),OUT=process.env.SNOTE_WEATHER_DASHBOARD_ARTIFACTS||'/tmp/snote-weather-dashboard';
fs.mkdirSync(OUT,{recursive:true});
async function settle(page){
 await page.waitForFunction(()=>!document.querySelector('main.content[data-route-transition]')&&getComputedStyle(document.body).visibility==='visible');
 await page.evaluate(async()=>{await document.fonts.ready;const scopes=[document.querySelector('.sidebar'),document.getElementById('snote-dashboard-home')].filter(Boolean);await Promise.all(scopes.flatMap(element=>element.getAnimations({subtree:true})).filter(animation=>animation.effect?.getComputedTiming().iterations!==Infinity).map(animation=>animation.finished.catch(()=>{})));await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));});
}
async function check(browser,role,width){
 const state=backend(),rpc=state.rpc,model=require('../assets/dealer-scheduler-store.js').model;
 state.rpc=async(label,input)=>{
  if(input.name!=='snote_schedule_list_v3')return rpc(label,input);
  const result=await rpc(label,{...input,name:'snote_schedule_list_v2'});if(result.error)return result;
  const data=result.data;data.schemaVersion=3;data.instanceState={pending:false,rangeStart:data.rangeStart,rangeEnd:data.rangeEnd};data.businessOverlays=[];
  for(const key of['events','todayEvents','upcomingEvents','overdueEvents'])data[key]=data[key].map(event=>({...event,extended:model.defaultExtended()}));return result;
 };
 const label=role+'-'+width,f=await boot(browser,state,'weather-'+label,{width,clock:true}),p=f.page,calls=[];
 try{
  await p.clock.setSystemTime(new Date('2027-03-14T15:30:00Z'));
  await p.route(DB+'/rest/v1/rpc/snote_*',async route=>{
   const request=route.request(),headers={'access-control-allow-origin':'*','access-control-allow-methods':'POST,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type,cache-control,pragma'};
   if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
   const result=await state.rpc('weather-'+label,{name:new URL(request.url()).pathname.split('/').at(-1),args:request.postDataJSON(),token:request.headers().authorization?.replace(/^Bearer /,'')});
   return route.fulfill({status:result.error?400:200,headers,contentType:'application/json',body:JSON.stringify(result.error||result.data)});
  });
  await p.route('**/api/weather*',async route=>{
   const request=route.request(),url=new URL(request.url());
   assert.equal(request.method(),'GET');assert.equal(request.headers().authorization,undefined);
   assert.equal(request.postData(),null);calls.push({path:url.pathname,query:url.search});
   const now=await p.evaluate(()=>Date.now());
   return route.fulfill({contentType:'application/json',body:JSON.stringify({ok:true,temperature:12.3,code:0,region:'합성 관측소',summary:'맑음',source:'기상청',observedAt:new Date(now).toISOString()})});
  });
  assert.equal(calls.length,0,'The login screen does not activate weather');
  await p.locator('#snote95-remember').setChecked(true);await p.locator('#zc-cloud-password').fill(PASSWORD);await p.locator('#zc-cloud-email').fill(role+'@example.invalid');await p.locator('#zc-cloud-submit').click();
  await f.ready();await p.waitForFunction(()=>!__normalState.busy);await p.locator('#snote-dashboard-home[data-state=ready]').waitFor();await p.locator('#snote-dealer-scheduler[data-state=ready]').waitFor();await settle(p);
  const card=p.locator('#snote-home-weather'),badge=p.locator('#snote-weather');
  assert.equal(await p.evaluate(()=>currentUser.role),role);assert.equal(await card.getAttribute('data-weather-presentation'),'card');
  if(width<=760){
   assert.equal(await card.isVisible(),false);await badge.evaluate(button=>button.click());await p.clock.fastForward(300001);assert.equal(calls.length,0,'Hidden mobile weather never requests or polls');
  }else{
   await card.scrollIntoViewIfNeeded();await p.waitForFunction(()=>document.getElementById('snote-weather').dataset.state==='ready',null,{timeout:3000});
   assert.equal(await card.isVisible(),true);assert.equal(await badge.locator('[data-weather-temp]').textContent(),'12°');assert.equal(await card.locator('.snote-home-weather-region').textContent(),'합성 관측소');assert.equal(await card.locator('.snote-home-weather-summary').textContent(),'맑음');assert.equal(calls.length,1,'Visible weather activates once');assert.equal(calls[0].query,'?refresh=1');
   await p.evaluate(()=>{dispatchEvent(new Event('snote:home-workflow-changed'));dispatchEvent(new Event('snote:sales-data-changed'));});await settle(p);assert.equal(calls.length,1,'Same dashboard rendering does not duplicate weather');
   await p.clock.runFor(800);await badge.click();await p.waitForFunction(()=>document.getElementById('snote-weather').dataset.state==='ready');assert.equal(calls.length,2,'Refresh works for every visible dashboard role');
   await p.evaluate(()=>navigate('buy'));await settle(p);const left=calls.length;await p.clock.fastForward(300001);assert.equal(calls.length,left,'Leaving the dashboard stops polling');
   await p.evaluate(()=>navigate('dashboard'));await p.locator('#snote-dashboard-home[data-state=ready]').waitFor();await card.scrollIntoViewIfNeeded();await p.waitForFunction(()=>document.getElementById('snote-weather').dataset.state==='ready');assert.equal(calls.length,left+1,'Returning to a visible card resumes its current scope');await settle(p);assert.equal(await card.isVisible(),true);
  }
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.equal(state.writes.length,0);assert.equal(state.boxWrites.length,0);
  const evidence=await p.evaluate(()=>{const host=document.getElementById('snote-home-weather'),button=document.getElementById('snote-weather'),r=host.getBoundingClientRect();return{role:currentUser.role,weatherState:button.dataset.state,temperature:button.querySelector('[data-weather-temp]').textContent,weatherDisplay:getComputedStyle(host).display,weatherHeight:r.height,presentation:host.dataset.weatherPresentation};});
  await p.screenshot({path:path.join(OUT,label+'.png'),fullPage:true});await f.finish();return{role,width,requests:calls.length,...evidence};
 }catch(error){
  const evidence=await p.evaluate(()=>{const host=document.getElementById('snote-home-weather'),button=document.getElementById('snote-weather');return{role:currentUser?.role,weatherState:button?.dataset.state,temperature:button?.querySelector('[data-weather-temp]')?.textContent,presentation:host?.dataset.weatherPresentation,visible:!!host&&getComputedStyle(host).display!=='none'&&host.getBoundingClientRect().height>0};}).catch(()=>null);
  fs.writeFileSync(path.join(OUT,'failure-'+label+'.json'),JSON.stringify({requests:calls,evidence,error:error.message},null,2)+'\n');await p.screenshot({path:path.join(OUT,'failure-'+label+'.png'),fullPage:true}).catch(()=>{});await f.context.close();throw error;
 }
}
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'}),results=[];try{
 for(const width of[1440,1024,390])for(const role of['admin','dealer','accountant']){const label=role+'-'+width;if(process.env.SNOTE_WEATHER_DASHBOARD_CASE&&!process.env.SNOTE_WEATHER_DASHBOARD_CASE.split(',').includes(label))continue;results.push(await check(browser,role,width));console.log('PASS weather dashboard '+label);}
 const files=['assets/workspace-refine.js','assets/home-dashboard.js','assets/home-dashboard.css','tests/weather-dashboard.browser.cjs'],sourceHashes=Object.fromEntries(files.map(file=>[file,crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT,file))).digest('hex')]));
 fs.writeFileSync(path.join(OUT,'receipt.json'),JSON.stringify({ok:true,syntheticOnly:true,productionReads:0,productionWrites:0,sourceHashes,results},null,2)+'\n');
 }finally{await browser.close();}})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
