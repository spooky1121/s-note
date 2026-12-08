'use strict';
// Real application and CAS flow, using synthetic Auth/data only.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('./encar/node_modules/playwright');
const {fixture,setBrowser,finish}=require('./encar/browser-smoke.cjs');
const OUT=process.env.VEHICLE_YEAR_ARTIFACTS||'/workspace/work/vehicle-year-v2306/browser';
const SCENARIO=process.env.VEHICLE_YEAR_SCENARIO||'all';
const ACTOR='11111111-1111-4111-8111-111111111111',ALIAS='cld_'+ACTOR.replaceAll('-','').slice(0,18);
const A='encar-car-1',B='encar-car-2',results=[];
fs.mkdirSync(OUT,{recursive:true});
function initial(year=2026){return [{id:A,ownerId:ALIAS,model:'합성 연식 차량',plate:'12가3456',year,km:'10,000',buy:10000000,sell:12000000,moneyUnit:'KRW',purchaseAt:'2026-01-01',status:'판매중',extra:'기존 견적 비고',costs:{},repairItems:[],inventoryLoan:0,inventoryLender:'',unknown:{keep:true}},{id:B,ownerId:ALIAS,model:'두 번째 합성 차량',plate:'34나5678',year:2025,km:'20,000',buy:15000000,sell:17000000,moneyUnit:'KRW',purchaseAt:'2026-02-01',status:'판매중',costs:{},repairItems:[],inventoryLoan:0,inventoryLender:''}];}
const field=p=>p.locator('#detail-year');
const state=p=>p.evaluate(()=>({cars:structuredClone(__encarFixtureCars),writes:structuredClone(__encarFixtureWrites)}));
const serverYear=async(p,id=A)=>(await state(p)).cars.find(c=>c.id===id).year;
async function open(p,id=A){await p.evaluate(id=>openVehicle(id),id);await p.locator('#vehicle-overlay.open').waitFor();await field(p).waitFor({state:'visible'});}
async function save(p){const ok=await p.evaluate(()=>saveVehicleCosts({closeAfterSave:false}));await p.evaluate(()=>hideVehicleSaveSuccess());return ok;}
async function release(p){await p.evaluate(()=>{__encarFixtureWriteMode='ok';__encarFixtureReleaseWrite();});}
async function editRaw(p,value){await field(p).evaluate((e,value)=>{e.value=value;e.dispatchEvent(new Event('input',{bubbles:true}));},value);}
async function basic(width){
 const f=await fixture(width,initial()),p=f.page;
 try{
  assert.equal(await field(p).inputValue(),'2026');assert.equal(await field(p).isEditable(),true);assert.equal(await field(p).getAttribute('inputmode'),'numeric');assert.equal(await field(p).getAttribute('maxlength'),'7');assert.equal(await p.evaluate(()=>snoteVehicleHasChanges()),false);
  const before=await state(p);await field(p).fill('2024');assert.equal(await p.evaluate(()=>snoteVehicleHasChanges()),true);
  await p.evaluate(()=>__encarFixtureWriteMode='hold');await p.locator('#design-vehicle-primary[data-action="save"]').click();await p.waitForFunction(()=>__encarFixtureWriteWaiting);
  assert.equal(await serverYear(p),2026);assert.equal(await p.locator('#vehicle-save-success').getAttribute('aria-hidden'),'true');
  await release(p);await p.locator('#vehicle-overlay.open').waitFor({state:'hidden'});assert.equal(await serverYear(p),2024);
  const stored=await state(p);assert.equal(stored.writes.length,1);assert.equal(stored.writes[0].p_owner,ACTOR);assert.equal(stored.cars[0].buy,before.cars[0].buy);assert.equal(stored.cars[0].extra,before.cars[0].extra);assert.deepEqual(stored.cars[0].unknown,before.cars[0].unknown);assert.deepEqual(stored.cars[1],before.cars[1]);
  await open(p);assert.equal(await field(p).inputValue(),'2024');assert.match(await p.locator('#vehicle-meta').textContent(),/2024년식/);assert.equal(await p.evaluate(()=>snoteVehicleHasChanges()),false);
  assert.match(await p.locator('[data-registration-car-id="'+A+'"]').first().textContent(),/2024년/);
  await field(p).scrollIntoViewIfNeeded();assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.equal(await p.locator('#vehicle-overlay .vehicle-modal').evaluate(e=>e.scrollWidth>e.clientWidth),false);await p.screenshot({path:path.join(OUT,'year-'+width+'.png')});
  await p.evaluate(async()=>{await closeVehicle({discard:true});cars.find(c=>c.id==='encar-car-1').year=1990;});f.answerConfirm(true,/서버에 저장된 데이터로 다시 불러올까요/);await p.evaluate(()=>zc86Cloud.reload());await open(p);assert.equal(await field(p).inputValue(),'2024');
  await finish(f);const fresh=await fixture(width,stored.cars);assert.equal(await field(fresh.page).inputValue(),'2024');assert.equal((await state(fresh.page)).writes.length,0);await finish(fresh);
  results.push({name:'year-only scoped ACK/save/list/header/reload/fresh-context',width,passed:true});console.log('PASS',width,'year-only save waits for ACK and restores in popup, list and fresh context');
 }catch(error){await p.screenshot({path:path.join(OUT,'failure-basic-'+width+'.png')}).catch(()=>{});await f.context.close().catch(()=>{});throw error;}
}
async function editing(){
 const f=await fixture(1440,initial()),p=f.page;
 try{
  for(const value of ['1970','2035']){await field(p).fill(value);assert.equal(await save(p),true);assert.equal(await serverYear(p),Number(value));}
  await field(p).fill('');assert.equal(await save(p),true);assert.equal(await serverYear(p),null);assert.equal(await field(p).inputValue(),'');assert.match(await p.locator('#vehicle-meta').textContent(),/연식 미입력/);
  const count=(await state(p)).writes.length;
  for(const value of ['1969','2036','20245','2024.5','20a4','-024','2e03']){await editRaw(p,value);assert.equal(await save(p),false,value);assert.equal((await state(p)).writes.length,count);assert.equal(await serverYear(p),null);assert.equal(await field(p).inputValue(),value);assert.equal(await p.locator('#vehicle-overlay').getAttribute('aria-hidden'),'false');}
  await field(p).fill('2023');assert.equal(await save(p),true);
  await field(p).fill('2021');f.answerConfirm(false);await p.locator('#vehicle-overlay .detail-close').click();await p.locator('#vehicle-overlay.open').waitFor({state:'hidden'});await open(p);assert.equal(await field(p).inputValue(),'2023');
  await field(p).fill('2022');f.answerConfirm(true);await p.locator('#vehicle-overlay .detail-close').click();await p.locator('#vehicle-overlay.open').waitFor({state:'hidden'});assert.equal(await serverYear(p),2022);await open(p);
  await field(p).fill('2020');await p.evaluate(()=>__encarFixtureWriteMode='fail');await p.locator('#design-vehicle-primary[data-action="save"]').click();await p.waitForFunction(()=>__encarFixtureWriteFailures>0&&document.getElementById('vehicle-overlay').getAttribute('aria-busy')==='false');assert.equal(await serverYear(p),2022);assert.equal(await field(p).inputValue(),'2020');assert.equal(await p.locator('#vehicle-save-success').getAttribute('aria-hidden'),'true');
  await p.evaluate(()=>__encarFixtureWriteMode='ok');assert.equal(await save(p),true);assert.equal(await serverYear(p),2020);
  await field(p).fill('2023');await p.evaluate(()=>__encarFixtureWriteMode='hold');await p.locator('#design-vehicle-primary[data-action="save"]').click();await p.waitForFunction(()=>__encarFixtureWriteWaiting);await field(p).fill('2024');await release(p);await p.waitForFunction(()=>document.getElementById('vehicle-overlay').getAttribute('aria-busy')==='false');assert.equal(await serverYear(p),2023);assert.equal(await field(p).inputValue(),'2024');assert.equal(await p.evaluate(()=>snoteVehicleHasChanges()),true);await p.evaluate(()=>renderVehicle());assert.equal(await field(p).inputValue(),'2024');assert.equal(await save(p),true);assert.equal(await serverYear(p),2024);
  await field(p).fill('2021');await p.evaluate(()=>__encarFixtureWriteMode='hold');await p.locator('#design-vehicle-primary[data-action="save"]').click();await p.waitForFunction(()=>__encarFixtureWriteWaiting);await open(p,B);await field(p).fill('2027');await release(p);await p.waitForFunction(()=>!__encarFixtureWriteWaiting);assert.equal(await field(p).inputValue(),'2027');assert.equal(await p.evaluate(()=>activeCarId),B);assert.equal(await serverYear(p,A),2021);assert.equal(await serverYear(p,B),2025);await p.evaluate(()=>closeVehicle({discard:true}));
  await finish(f);results.push({name:'boundaries/clear/invalid/discard/close-save/failed-ACK/retry/additional-edits/late-ACK',passed:true});console.log('PASS year validation, clear, dirty confirmation, failed ACK retry and draft isolation');
 }catch(error){await p.screenshot({path:path.join(OUT,'failure-editing.png')}).catch(()=>{});await f.context.close().catch(()=>{});throw error;}
}
async function compatibility(){
 for(const year of ['2021','2021.05',1960]){
  const f=await fixture(1440,initial(year)),p=f.page;
  try{assert.equal(await field(p).inputValue(),String(year));await p.locator('#detail-memo').fill('연식과 무관한 메모');assert.equal(await save(p),true);assert.strictEqual(await serverYear(p),year);await field(p).fill('2020');assert.equal(await save(p),true);assert.strictEqual(await serverYear(p),2020);await finish(f);}
  catch(error){await f.context.close().catch(()=>{});throw error;}
 }
 const f=await fixture(1440,initial()),p=f.page;
 try{
  await p.evaluate(async()=>{
   await closeVehicle({discard:true});
   const S=__encarFixtureState,id='22222222-2222-4222-8222-222222222222';S.members.push({user_id:id,company_id:S.company.id,active:true,role:'accountant',display_name:'합성 경리'});S.user={id,email:'accountant@example.invalid'};currentUser={...currentUser,username:'cld_'+id.replaceAll('-','').slice(0,18),name:'합성 경리',role:'accountant'};document.body.classList.add('accountant-mode');route='finance';
   // This fixture has no authenticated accountant company projection. Exercise
   // the actual readonly renderer as a component, without bypassing the drawer's
   // scoped open guard or claiming a complete accountant login flow.
   const car=cars.find(item=>item.id==='encar-car-1');renderAccountantVehicle(car);
  });
  assert.equal(await p.evaluate(()=>isAccountant()),true);
  assert.equal(await field(p).evaluate(e=>e.readOnly||e.disabled),true);assert.equal(await field(p).inputValue(),'2026');assert.equal((await state(p)).writes.length,0);assert.equal(await serverYear(p),2026);
  await p.evaluate(()=>document.getElementById('detail-year').remove());assert.deepEqual(await p.evaluate(()=>readDetailYearPatch({year:2026})),{});await finish(f);
  results.push({name:'unchanged legacy year type, accountant readonly-renderer component and cached-HTML compatibility',passed:true});console.log('PASS unchanged legacy years, accountant readonly-renderer component and missing-input compatibility');
 }catch(error){await f.context.close().catch(()=>{});throw error;}
}
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});setBrowser(browser);try{if(['all','basic'].includes(SCENARIO))for(const width of [1440,390,320])await basic(width);if(['all','editing'].includes(SCENARIO))await editing();if(['all','compatibility'].includes(SCENARIO))await compatibility();fs.writeFileSync(path.join(OUT,'results'+(SCENARIO==='all'?'':'-'+SCENARIO)+'.json'),JSON.stringify({passed:true,scenario:SCENARIO,results},null,2)+'\n');}finally{await browser.close();}})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
