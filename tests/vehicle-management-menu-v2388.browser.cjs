'use strict';
// Real login, menus and routes; all accounts, data and HTTP replies are synthetic.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require('./encar/node_modules/playwright');
const {setup,backend:baseBackend}=require('./accountant-navigation-v2239.browser.cjs');
const {constants:{PASSWORD}}=require('./dealer-scheduler.browser.cjs');
const schedulerModel=require('../assets/dealer-scheduler-store.js').model;
const ROOT=path.resolve(__dirname,'..'),OUT=process.env.SNOTE_VEHICLE_MENU_V2388_DIR||'/workspace/work/vehicle-menu-v2388/browser';
const FILES=['index.html','snote-app-core.js','assets/accountant-navigation.js','assets/accountant-navigation.css','assets/sidebar-hover.css','assets/workspace-responsive-shell.js','assets/workspace-responsive-shell.css'];
const checks=[];fs.mkdirSync(OUT,{recursive:true});
function backend(){
 const state=baseBackend(),rpc=state.rpc;
 state.rpc=async(label,input)=>{
  if(input.name!=='snote_schedule_list_v3')return rpc(label,input);
  const result=await rpc(label,{...input,name:'snote_schedule_list'});if(result.error)return result;
  const data=result.data;data.schemaVersion=3;data.instanceState={pending:false,rangeStart:data.rangeStart,rangeEnd:data.rangeEnd};data.businessOverlays=[];
  for(const key of['events','todayEvents','upcomingEvents','overdueEvents'])data[key]=data[key].map(event=>({...event,extended:schedulerModel.defaultExtended()}));
  return result;
 };return state;
}
const sources=()=>Object.fromEntries(FILES.map(file=>[file,crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT,file))).digest('hex')]));
const text=value=>value.replace(/\s/g,'');
function record(name,extra={}){checks.push({name,...extra});console.log('PASS '+name);}
async function settled(page){
 await page.waitForFunction(()=>!document.querySelector('main.content[data-route-transition]')&&getComputedStyle(document.body).visibility==='visible');
 await page.evaluate(()=>document.fonts.ready);
 await page.evaluate(async()=>{const roots=[...document.querySelectorAll('.sidebar,#mobile-drawer')];await Promise.all(roots.flatMap(root=>root.getAnimations({subtree:true})).filter(a=>a.effect?.getComputedTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));});
}
async function navigate(page,route){assert.equal(await page.evaluate(route=>navigate(route),route),true);await page.waitForFunction(route=>window.route===route||typeof window.route==='undefined'&&document.querySelector('#desktop-nav [data-page="'+route+'"][aria-current=page]'),route);await settled(page);}
function controls(page,role,width){
 const nav=page.locator(width<=760?'#mobile-drawer-nav':'#desktop-nav');
 const group=nav.locator(role==='accountant'?'[data-accountant-group=vehicles]':'.snote-vehicle-menu');
 return{nav,group,trigger:group.locator(role==='accountant'?'[data-accountant-group-toggle=vehicles]':'summary'),buy:group.locator('[data-page=buy]'),sell:group.locator('[data-page=sell]')};
}
async function drawer(page,width){if(width<=760&&!await page.evaluate(()=>document.body.classList.contains('mobile-drawer-visible'))){await page.locator('#mobile-menu-trigger').click();await page.waitForFunction(()=>document.body.classList.contains('mobile-drawer-visible'));await settled(page);}}
async function closeDrawer(page){
 if(await page.evaluate(()=>document.body.classList.contains('mobile-drawer-visible'))){await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.body.classList.contains('mobile-drawer-visible'));}
 // Mobile Back first closes the menu's existing popup-history layer. Wait for
 // that layer to retire before testing a traversal between application pages.
 await page.waitForFunction(()=>!history.state?.snoteMobilePopup);await settled(page);
}
async function open(page,c){if(!await c.buy.isVisible()){await c.trigger.click();await c.buy.waitFor({state:'visible'});await settled(page);}}
async function aria(page){
 const audit=await page.evaluate(()=>{const navs=[...document.querySelectorAll('#desktop-nav,#mobile-drawer-nav')],ids=navs.flatMap(nav=>[nav,...nav.querySelectorAll('[id]')]).map(e=>e.id).filter(Boolean);return{duplicates:ids.filter((id,i)=>ids.indexOf(id)!==i),missing:navs.flatMap(nav=>[...nav.querySelectorAll('[aria-controls]')]).flatMap(e=>(e.getAttribute('aria-controls')||'').split(/\s+/)).filter(id=>id&&!document.getElementById(id))};});
 assert.deepEqual(audit,{duplicates:[],missing:[]});
}
async function geometry(page,c,width){
 const result=await c.group.evaluate(group=>{const nav=group.closest('nav'),r=nav.getBoundingClientRect(),elements=[...group.querySelectorAll('button,summary')].filter(e=>e.getClientRects().length),bounds=e=>{const r=e.getBoundingClientRect();return{x:r.x,right:r.right,width:r.width,height:r.height};};return{viewport:innerWidth,document:document.documentElement.scrollWidth,nav:bounds(nav),entries:elements.map(e=>({label:e.getAttribute('aria-label')||e.textContent.trim(),...bounds(e)})),mainIcons:[...group.querySelectorAll('.snote-menu-icon')].map(e=>({display:getComputedStyle(e).display,width:e.getBoundingClientRect().width})),arrows:[...group.querySelectorAll('.snote-acct-nav-chevron,.snote-vehicle-menu-chevron')].map(e=>({display:getComputedStyle(e).display,width:e.getBoundingClientRect().width}))};});
 assert(result.document<=width+1,JSON.stringify(result));assert(result.nav.x>=-1&&result.nav.right<=width+1,JSON.stringify(result));
 for(const e of result.entries){assert(e.x>=result.nav.x-1&&e.right<=result.nav.right+1,JSON.stringify(result));assert(e.width>20&&e.height>20,JSON.stringify(result));}
 if(width<=760){assert(result.mainIcons.every(e=>e.display==='none'||e.width===0),JSON.stringify(result));assert(result.arrows.length&&result.arrows.some(e=>e.display!=='none'&&e.width>0),JSON.stringify(result));}
 return result;
}
async function roleCase(browser,role){
 const f=await setup(browser,1440,role+'@example.invalid',backend()),page=f.page;
 try{
  const writesBefore={datasets:f.state.writes.length,documents:f.state.boxWrites.length};
  const bottomBefore=await page.locator('#bottom-nav button').evaluateAll(buttons=>buttons.map(e=>({text:e.textContent.replace(/\s/g,''),onclick:e.getAttribute('onclick')})));
  assert.deepEqual(await page.evaluate(()=>({buy:snotePageAllowed('buy'),sell:snotePageAllowed('sell'),group:snotePageAllowed('vehicleManagement')})),{buy:true,sell:true,group:false});
  for(const width of[1440,1000,390,320]){
   await page.setViewportSize({width,height:950});await navigate(page,'dashboard');await drawer(page,width);let c=controls(page,role,width);
   assert.equal(await c.group.count(),1);assert.equal(text(await c.trigger.innerText()),'차량관리');
   assert.deepEqual(await c.group.locator('[data-page]').evaluateAll(buttons=>buttons.map(e=>[e.dataset.page,(e.dataset.navLabel||e.textContent).replace(/\s/g,'')])),[['buy','매입관리'],['sell','판매완료']]);
   for(const nav of['#desktop-nav','#mobile-drawer-nav']){assert.equal(await page.locator(nav+' [data-page=buy]').count(),1);assert.equal(await page.locator(nav+' [data-page=sell]').count(),1);assert.equal(await page.locator(nav+'>[data-page=buy],'+nav+'>[data-page=sell]').count(),0);}
   await open(page,c);const beforeRoute=await page.evaluate(()=>route);
   await c.trigger.focus();await c.trigger.press('Enter');await c.buy.waitFor({state:'hidden'});assert.equal(await page.evaluate(()=>route),beforeRoute);
   await c.trigger.press('Space');await c.buy.waitFor({state:'visible'});await settled(page);assert.equal(await page.evaluate(()=>route),beforeRoute);
   const beforeGeometry=await geometry(page,c,width);await aria(page);
   await c.buy.click();await page.waitForFunction(()=>route==='buy');await settled(page);if(width<=760)assert.equal(await page.evaluate(()=>document.body.classList.contains('mobile-drawer-visible')),false);
   await drawer(page,width);c=controls(page,role,width);await c.buy.waitFor({state:'visible'});assert.equal(await c.buy.getAttribute('aria-current'),'page');assert.equal(await c.sell.getAttribute('aria-current'),null);
   await c.sell.click();await page.waitForFunction(()=>route==='sell');await settled(page);await drawer(page,width);c=controls(page,role,width);await c.sell.waitFor({state:'visible'});assert.equal(await c.sell.getAttribute('aria-current'),'page');assert.equal(await c.buy.getAttribute('aria-current'),null);
   if(width<=760)await closeDrawer(page);
   await page.evaluate(()=>history.back());await page.waitForFunction(()=>route==='buy');await settled(page);await drawer(page,width);c=controls(page,role,width);assert.equal(await c.buy.getAttribute('aria-current'),'page');await c.buy.waitFor({state:'visible'});
   const afterGeometry=await geometry(page,c,width);await aria(page);
   assert.deepEqual(await page.locator('#bottom-nav button').evaluateAll(buttons=>buttons.map(e=>({text:e.textContent.replace(/\s/g,''),onclick:e.getAttribute('onclick')}))),bottomBefore);
   await page.screenshot({path:path.join(OUT,role+'-'+width+'.png'),animations:'disabled'});
   record(role+' '+width+': grouped routes, keyboard disclosure, selection/history, unchanged bottom navigation and fitting layout',{beforeGeometry,afterGeometry});
   if(width<=760)await closeDrawer(page);
  }
  assert.deepEqual({datasets:f.state.writes.length,documents:f.state.boxWrites.length},writesBefore,'Navigation must not modify business records');
  await f.finish();
 }catch(error){await page.screenshot({path:path.join(OUT,'failure-'+role+'.png'),fullPage:true}).catch(()=>{});await f.context.close();throw error;}
}
async function roleSwitch(browser){
 const f=await setup(browser,390,'accountant@example.invalid',backend()),page=f.page;
 try{
  await navigate(page,'buy');await drawer(page,390);await open(page,controls(page,'accountant',390));
  await page.evaluate(()=>{window.__vehicleMenuLogout=zc86Cloud.signOut();});const confirm=page.locator('#snote-message-dialog[open][data-message-kind=confirm]');await confirm.waitFor();await confirm.locator('[data-message-accept]').click();await page.evaluate(()=>__vehicleMenuLogout);await page.waitForFunction(()=>currentUser===null&&!__normalState.ready);
  await page.locator('#zc-cloud-login').waitFor({state:'visible'});
  await page.waitForFunction(()=>!__normalState.busy);
  // Editing a remembered account's email deliberately clears its password.
  // Enter the new account first, then its password, as a user would do.
  await page.locator('#snote95-remember').setChecked(false);
  await page.locator('#zc-cloud-email').fill('dealer@example.invalid');
  await page.locator('#zc-cloud-password').fill(PASSWORD);
  await page.locator('#snote95-remember').setChecked(true);
  assert.equal(await page.locator('#zc-cloud-email').inputValue(),'dealer@example.invalid');
  assert.equal(await page.locator('#zc-cloud-password').inputValue(),PASSWORD);
  await page.locator('#zc-cloud-submit').click();await f.ready();
  await page.waitForFunction(()=>currentUser?.role==='dealer'&&!__normalState.busy);
  await settled(page);await drawer(page,390);
  assert.equal(await page.locator('#desktop-nav [data-accountant-group],#mobile-drawer-nav [data-accountant-group]').count(),0);
  assert.equal(await page.locator('#desktop-nav .snote-vehicle-menu,#mobile-drawer-nav .snote-vehicle-menu').count(),2);
  await open(page,controls(page,'dealer',390));await aria(page);
  await page.locator('#mobile-drawer-nav .snote-vehicle-menu [data-page=sell]').click();await page.waitForFunction(()=>route==='sell');await settled(page);
  assert.equal(await page.locator('#desktop-nav [data-page=sell][aria-current=page]').count(),1);
  record('accountant logout and dealer login replace hierarchy without stale groups or duplicate routes');await f.finish();
 }catch(error){await page.screenshot({path:path.join(OUT,'failure-role-switch.png'),fullPage:true}).catch(()=>{});await f.context.close();throw error;}
}
async function main(){
 const before=sources(),browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
 try{const group=process.env.SNOTE_VEHICLE_MENU_V2388_GROUP;if(!group||group==='roles')for(const role of['dealer','admin','accountant'])await roleCase(browser,role);if(!group||group==='role-switch')await roleSwitch(browser);assert.deepEqual(sources(),before,'Product sources changed during QA');fs.writeFileSync(path.join(OUT,group?'results-'+group+'.json':'results.json'),JSON.stringify({ok:true,version:'2.388',syntheticOnly:true,operatingReads:0,operatingWrites:0,checks,sourceHashes:before,limitations:['Headless Chromium viewport emulation and synthetic authenticated backend; no production accounts.']},null,2)+'\n');}
 finally{await browser.close();}
}
if(require.main===module)main().catch(error=>{fs.writeFileSync(path.join(OUT,'failure.txt'),error.stack||String(error));console.error(error.stack||error);process.exitCode=1;});
