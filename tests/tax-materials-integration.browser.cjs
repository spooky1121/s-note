'use strict';
// Real S-NOTE shell, feature loader, account switches and downloaded files.
// Company data, identities, documents and network replies are synthetic.
const root='../',fs=require('fs'),assert=require('assert/strict'),path=require('path');
const {chromium}=require(root+'tests/encar/node_modules/playwright');
const {setup,backend}=require(root+'tests/accountant-navigation-v2239.browser.cjs');
const {constants:{COMPANY,A,B,TODAY}}=require(root+'tests/accountant-dashboard-documents-v2238.browser.cjs');
const scheduler=require(root+'assets/dealer-scheduler-store.js').model;
const x=require(root+'assets/vendor/sheetjs-0.20.3/xlsx.full.min.js');
const {syntheticResidentNumber}=require(root+'tests/synthetic-resident-number.cjs');
const output=process.env.SNOTE_TAX_INTEGRATION_DIR;
if(output)fs.mkdirSync(output,{recursive:true});
const no=syntheticResidentNumber('040315','300000').replace('-','');
const income=require(root+'assets/income-settlement-model.js');
function stateOf(){
 const state=backend(),rpc=state.rpc;
 state.rpc=async(label,input)=>{
  if(input.name!=='snote_schedule_list_v3')return rpc(label,input);
  const result=await rpc(label,{...input,name:'snote_schedule_list'});if(result.error)return result;
  const data=result.data;data.schemaVersion=3;data.instanceState={pending:false,rangeStart:data.rangeStart,rangeEnd:data.rangeEnd};data.businessOverlays=[];
  for(const key of['events','todayEvents','upcomingEvents','overdueEvents'])data[key]=data[key].map(event=>({...event,extended:scheduler.defaultExtended()}));
  return result;
 };
 const company=state.companyData.get(COMPANY),vehicles=company.datasets.find(d=>d.ownerId===A).payload;
 Object.assign(vehicles[0],{vin:'TEST0000000000001',costs:{bodywork:120000,polish:65000,repair:30000},repairItems:[{memo:'테스트 수리',amount:33000}],sellerName:'가상매도인'});
 Object.assign(vehicles[1],{purchaseAt:'2026-06-10',costs:{advertising:155000}});
 let doc=income.createDocument({dealerName:'가상지급인',model:vehicles[2].model,plate:vehicles[2].plate,soldWon:20000000,buyWon:16000000});
 doc.cells.D47=110000;doc.cells.H49='가상알선인';
 vehicles[2].incomeSettlement={type:doc.type,version:1,templateVersion:doc.templateVersion,sourceVersion:'0'.repeat(64),writeId:'mock123',updatedAt:TODAY+'T00:00:00Z',document:doc};
 vehicles[2].incomeSettlement.privateCipher='dummy';
 state.record=vehicles[2].incomeSettlement;
 state.documents.get(COMPANY)[1].payload.sellerName='가상 B 매도인';
 return state;
}
const dimensions=async(p)=>await p.evaluate(()=>({vw:innerWidth,doc:document.documentElement.scrollWidth,nav:document.querySelector('#desktop-nav [data-page=acctTax]')?.textContent}));
async function check(browser,role){
 const state=stateOf(),f=await setup(browser,1440,role+'@example.invalid',state),p=f.page; p.setDefaultTimeout(10000);
 const errors=[];
 p.on('pageerror',e=>errors.push(e.name));
 // Deliberately let the controller load before its model.
 await p.route('**/assets/tax-materials-model.js*',async r=>{
  await new Promise(resolve=>setTimeout(resolve,240));
  await r.fallback();
 });
 try{
  const allowed=await p.evaluate(()=>snotePageAllowed('acctTax'));
  assert.equal(allowed,role==='accountant');
  if(!allowed){
   assert.equal(await p.locator('[data-page="acctTax"]').count(),0);
   assert.notEqual(await p.evaluate(()=>navigate('acctTax')),true);
   console.log('PASS no tax access',role); return;
  }
  const writes=state.writes.length;
  await p.locator('#desktop-nav [data-page="acctTax"]').click();
  await p.waitForFunction(()=>route==='acctTax');
  await p.locator('#tax-panel .tax-row:not(.tax-row-head)').first().waitFor();
  const body=await p.locator('main.content').innerText();
  assert(body.includes('가상 B 매도인'));
  assert(!body.includes('타상사 차량 절대제외'));
  for(const width of [1440,390,320]){
   await p.setViewportSize({width,height:width>400?940:860});
   await p.waitForTimeout(260);
   const d=await dimensions(p);assert(d.doc<=d.vw+1,JSON.stringify(d));
   if(output)await p.screenshot({path:path.join(output,role+'-tax-'+width+'.png')});
  }
  await p.setViewportSize({width:1440,height:960});
  const query=p.locator('.tax-query');
  assert.equal(await query.evaluate(el=>getComputedStyle(el).backgroundImage),'none','shared search frame must not add a second icon');
  await query.fill('11가1001');
  assert.equal(await p.locator('#tax-panel .tax-row:not(.tax-row-head)').count(),1);
  await query.fill('');await query.blur();
  await exercise({p,state,body});assert.deepEqual(errors,[]);
  assert.equal(state.writes.length,writes);assert.equal(state.boxWrites.length,0);
  console.log('PASS no dataset/document writes');
 }finally{await f.context.close()}
}
async function exercise({p,state,body}){
 assert(body.includes('11가1001')&&body.includes('22가2001'));
 const panel=p.locator('#tax-panel'), dialog=p.locator('.tax-dialog[open]'), accept=p.locator('#snote-message-dialog[open] [data-message-accept]');
 const row=panel.locator('.tax-row',{hasText:'11가1001'});
 const apply=async()=>{await dialog.getByRole('button',{name:'적용'}).click();await dialog.waitFor({state:'hidden'})};
 const sheet=async(btn,confirm=true)=>{
   const launch=async()=>{await btn.click();if(confirm)await accept.click()};
   const [dl]=await Promise.all([p.waitForEvent('download',{timeout:8500}),launch()]);
   const book=x.read(fs.readFileSync(await dl.path()),{type:'buffer'});
   console.log('PASS',dl.suggestedFilename());return book.Sheets[book.SheetNames[0]];
 };
 await row.getByRole('button',{name:'11가1001 보완'}).click();
 assert.equal(await dialog.getByLabel('공급자명').inputValue(),'가상 양도인');
 await dialog.getByLabel('거래구분').selectOption('영수증');
 await dialog.getByLabel('공급자명').fill('가상 보완');
 await dialog.getByLabel('사업자·주민번호').fill(no);await apply();
 await row.getByRole('checkbox').check();
 const buyBtn=p.getByRole('button',{name:/준비 완료 1건 엑셀/});
 await buyBtn.click();await p.locator('#snote-message-dialog[open] [data-message-cancel]').click();
 const buy=await sheet(buyBtn);
 assert(buy.C10.v===no&&buy.H10.v==='11가1001'&&buy.J10.v===1001001&&buy.K10.v===20270315&&!buy.C11);
 await p.locator('#tax-tab-expense').click();
 await panel.getByRole('button',{name:'11가1001 테스트 수리 수정'}).click();
 await dialog.getByLabel('지출일').fill('2027-03-15');await dialog.getByLabel('지급처').fill('가상 정비');await dialog.getByLabel('증빙').selectOption('카드전표');await apply();
 const expenses=await sheet(p.getByRole('button',{name:/기간 내 확인.*엑셀/}),false);
 const items=x.utils.sheet_to_json(expenses,{header:1});
 assert(items.some(r=>r[0]==='11가1001'&&r[6]===33000));
 {
   assert(items.some(r=>r[0]==='11가1001'&&r[6]===1001001));
   assert(!items.some(r=>r[6]===155000||r[6]===120000||r[6]===2002002));
 }
 await p.locator('#tax-tab-payroll').click();await p.locator('.tax-seg[data-mode=month]').click();
 const period=p.getByRole('combobox',{name:'기간'});await period.selectOption('3');
 let called=0;const version=await income.documentFingerprint(state.record);
 await p.route('**/api/income-settlement',async r=>{
   const b=r.request().postDataJSON();assert.equal(b.action,'load');assert.equal(b.ownerId,A);assert.equal(b.carId,'sold-a');assert.equal(b.companyId,COMPANY);
   await r.fulfill({json:{ok:true,stored:true,source:{ownerId:A,carId:'sold-a'},baseVersion:++called===1?'stale':version,document:{cells:{H49:'가상알선인',H50:no}}}});
 });
 const reveal=panel.getByRole('button',{name:'저장 번호 불러오기'});
 await reveal.click();await p.locator('.tax-status[data-tone=error]').waitFor();assert.equal(called,1);assert(!await panel.getByRole('button',{name:/번호 보기/}).count());
 await reveal.click();await p.locator('.tax-status[data-tone=ok]').waitFor();assert.equal(called,2);assert(!(await panel.innerText()).includes(no));
 const pay=await sheet(p.getByRole('button',{name:/준비 완료 1.*엑셀/}));
 assert(pay.C2.v===no&&pay.D2.v===income.calculate(state.record.document).totals.brokerIncome);
 const broker=panel.locator('.tax-row',{hasText:'가상알선인'}).filter({hasText:'준비 완료'});
 await broker.getByRole('button',{name:/1건/}).click();await panel.getByRole('button',{name:/가상알선인 지급 수정/}).click();
 await dialog.getByLabel('귀속월').fill('2027-04');await apply();
 assert(!(await panel.innerText()).includes('가상알선인'));
 await period.selectOption('4');assert((await panel.innerText()).includes('가상알선인'));
 await p.getByRole('button',{name:'다시 불러오기'}).click();await accept.click();
 await p.locator('#snote-tax-materials[aria-busy=false]').waitFor();
 assert(!(await panel.innerText()).includes('가상알선인'));
 await period.selectOption('3');await p.locator('#tax-tab-purchase').click();assert(!await row.getByRole('checkbox').isChecked());
 assert(!await p.evaluate(id=>[localStorage,sessionStorage].some(s=>Object.values(s).some(v=>v.includes(id))),no));
 // Cancel leaves the current form intact. A committed departure must remove it
 // synchronously, even when the user returns before the 250 ms session timer.
 await row.getByRole('button',{name:'11가1001 보완'}).click();
 await dialog.getByLabel('공급자명').fill('나가기 테스트용');await apply();
 const dashboard=p.locator('#desktop-nav [data-page="dashboard"]');
 await dashboard.click();await p.locator('#snote-message-dialog[open] [data-message-cancel]').click();
 assert((await row.innerText()).includes('나가기 테스트용'));
 await dashboard.click();await accept.click();await p.waitForFunction(()=>route==='dashboard');
 assert.equal(await p.locator('#snote-tax-materials').count(),0);
 await p.locator('#desktop-nav [data-page="acctTax"]').click();await row.waitFor();
 assert(!(await row.innerText()).includes('나가기 테스트용'));
 console.log('PASS reassigned month, stale settlement guard, temporary inputs cleared');
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH});
 try{for(const role of ['dealer','admin','accountant'])await check(browser,role)}finally{await browser.close()}
})().catch(e=>{console.error(e.stack.slice(0,700));process.exitCode=1})
