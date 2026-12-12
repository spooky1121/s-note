'use strict';
// Synthetic same-origin iframe only. Every request is intercepted; no live services.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const ROOT=path.resolve(__dirname,'..'),OUT=process.env.SNOTE_UI_OUTPUT_DIR||path.join(os.tmpdir(),'snote-operating-settlement-v2337');fs.mkdirSync(OUT,{recursive:true});
// Reuse the established parent/child protocol fixture rather than imitate the workbook state machine.
const oldFixture=fs.readFileSync(path.join(ROOT,'tests/monthly-workbook-ui.browser.cjs'),'utf8');
const match=oldFixture.match(/const fixtureScript=`([\s\S]*?)`;/);assert(match,'Existing offline workbook protocol fixture');
const fixtureScript=match[1].replace('payload.push(current);',"Object.assign(current.adjustments[0],{label:'숨김 현금 기록',amount:-37});current.accounts[0].balance=4321;Object.assign(current.receivables[0],{label:'숨김 미수',amount:999,note:'숨김 미수 메모'});current.note='숨김 월 메모';payload.push(current);");
const results=[];let browser;
function record(name){results.push(name);console.log('PASS '+name);}
async function fixture(width=1440){
 const context=await browser.newContext({viewport:{width,height:1000},reducedMotion:'reduce'}),page=await context.newPage(),errors=[],external=[];
 page.on('pageerror',error=>errors.push(error.message));
 await context.addInitScript(()=>{window.addEventListener('snote:message-open',()=>document.querySelector('#snote-message-dialog[open] [data-message-accept]')?.click());});
 await page.clock.install({time:new Date('2026-11-01T12:00:00Z')});
 await context.route('**/*',route=>{
  const u=new URL(route.request().url());if(u.origin!=='https://monthly.test'){external.push(u.href);return route.abort();}
  if(u.pathname==='/fixture')return route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/assets/message-popup.css"><script src="/assets/message-popup.js" defer></script><script type="module" src="/fixture.js"></script></head><body style="margin:0"></body></html>'});
  if(u.pathname==='/fixture.js')return route.fulfill({contentType:'application/javascript',body:fixtureScript});
  const rel=u.pathname.slice(1),file=path.resolve(ROOT,rel);if(!file.startsWith(ROOT+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.abort();
  return route.fulfill({contentType:rel.endsWith('.html')?'text/html':rel.endsWith('.css')?'text/css':rel.endsWith('.js')?'application/javascript':rel.endsWith('.woff2')?'font/woff2':'application/octet-stream',body:fs.readFileSync(file)});
 });
 await page.goto('https://monthly.test/fixture');await page.waitForFunction(()=>document.querySelector('#monthly')?.contentWindow?.document.querySelector('#book-fields')?.disabled===false);
 const frame=page.frames().find(value=>value.url().includes('/monthly.html'));assert(frame);return{context,page,frame,errors,external};
}
async function settle(f){await f.page.clock.fastForward(550);await f.page.waitForTimeout(35);}
async function close(f){assert.deepEqual(f.errors,[]);assert.deepEqual(f.external,[]);await f.context.close();}
async function paste(input,text){await input.evaluate((element,value)=>{const data=new DataTransfer();data.setData('text/plain',value);element.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));},text);}
(async()=>{browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});try{
 for(const width of [1440,1280,1100,850,761,760,390,360]){
  const f=await fixture(width);try{
   await settle(f);assert.equal(await f.frame.locator('.primary-grid>.panel').count(),3);assert.equal(await f.frame.locator('.settlement-breakdown dl>div').count(),5);assert.equal(await f.frame.locator('.settlement-summary').count(),0);assert.deepEqual(await f.frame.locator('.primary-grid h2').allTextContents(),['딜러별 입금','운영 수익','운영 지출']);
   assert.equal(await f.frame.locator('#cash-heading,#bank-heading,#legacy-section,.secondary-grid,.finance-panel,#receivable-heading,#month-note').count(),0);
   const geometry=await f.frame.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,panels:[...document.querySelectorAll('.primary-grid>.panel')].map(element=>{const r=element.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width};}),tables:[...document.querySelectorAll('.primary-grid .table-scroll')].map(element=>({overflow:getComputedStyle(element).overflowX,client:element.clientWidth,scroll:element.scrollWidth})),plus:[...document.querySelectorAll('[data-add]')].map(element=>{const r=element.getBoundingClientRect();return[r.width,r.height];}),minus:[...document.querySelectorAll('[data-delete]')].map(element=>{const r=element.getBoundingClientRect();return[r.width,r.height];})}));
   assert.equal(geometry.overflow,false,JSON.stringify(geometry));
   const [dealer,revenue,expense]=geometry.panels;if(width>760){assert(Math.abs(dealer.x-revenue.x)<1);assert(Math.abs(revenue.width-expense.width)<1);assert(expense.x>revenue.x);assert(Math.abs(dealer.width-(expense.x+expense.width-revenue.x))<1);assert(revenue.y>dealer.y);assert(Math.abs(revenue.y-expense.y)<1);}else{assert(Math.max(...geometry.panels.map(x=>x.width))-Math.min(...geometry.panels.map(x=>x.width))<1);assert(Math.max(...geometry.panels.map(x=>x.x))-Math.min(...geometry.panels.map(x=>x.x))<1);assert(revenue.y>dealer.y&&expense.y>revenue.y);}
   for(const box of geometry.plus)assert(Math.abs(box[0]-19.6)<.15&&Math.abs(box[1]-19.6)<.15,JSON.stringify(box));for(const box of geometry.minus)assert(Math.abs(box[0]-16.8)<.15&&Math.abs(box[1]-16.8)<.15,JSON.stringify(box));
   assert(geometry.tables.every(table=>['auto','scroll'].includes(table.overflow)));
   for(const group of ['dealer','revenue','expense'])assert.equal(await f.frame.locator('#'+group+'-body tr').first().locator('td:last-child [data-field=memo]').count(),1);
   if([1440,390].includes(width))await f.page.screenshot({path:path.join(OUT,'operating-settlement-'+width+'.png'),fullPage:true});record(width+' full-width dealer with bottom halves/mobile stack, local scroll, far-right memo and exact compact action boxes');
  }finally{await close(f);}
 }
 {
  const f=await fixture();try{
   await f.page.evaluate(()=>{TEST.autoAck=true;});
   const label=f.frame.locator('[data-column-group=dealers][data-field=buyFee]'),fee=f.frame.locator('#dealer-body tr').first().locator('[data-field=buyFee]');
   await label.fill('직접 수정 수입');await label.press('Enter');await fee.fill('1234');await f.frame.locator('#dealer-body tr').first().locator('[data-field=memo]').fill('숫자 98765 메모');
   await f.frame.locator('#revenue-body tr').first().locator('[data-field=description]').fill('가상 운영 수입');await f.frame.locator('#revenue-body tr').first().locator('[data-field=amount]').fill('400');await f.frame.locator('#revenue-body tr').first().locator('[data-field=memo]').fill('수익 메모');
   await f.frame.locator('#expense-body tr').first().locator('[data-field=amount]').fill('200');await f.frame.locator('#expense-body tr').first().locator('[data-field=memo]').fill('지출 메모');
   await fee.focus();await fee.evaluate(element=>window.__originalFee=element);await settle(f);await f.frame.locator('#save-status[data-state=saved]').waitFor({state:'attached'});assert.equal(await f.frame.locator('#save-status').isVisible(),false);assert.equal(await f.frame.locator('#footer-status').isVisible(),false);assert.equal(await fee.evaluate(element=>element===document.activeElement&&element===window.__originalFee),true);
   assert.equal(await f.frame.locator('.dealer-table [data-total=dealerIncome]').textContent(),'1,234');assert.equal(await f.frame.locator('.revenue-table [data-total=revenueIncome]').textContent(),'400');assert.equal(await f.frame.locator('.settlement-breakdown [data-total=income]').textContent(),'1,634');assert.equal(await f.frame.locator('.settlement-breakdown [data-total=operatingNet]').textContent(),'1,434');
   const saved=await f.page.evaluate(()=>TEST.saves.at(-1).book);assert.equal(saved.columnLabels.dealers.buyFee,'직접 수정 수입');assert.equal(saved.dealers[0].memo,'숫자 98765 메모');assert.equal(saved.revenues[0].amount,400);assert.equal(saved.expenses[0].memo,'지출 메모');assert.equal(saved.adjustments[0].amount,-37);assert.equal(saved.accounts[0].balance,4321);assert.equal(saved.finance[0].limit,777);assert.equal(saved.receivables[0].amount,999);assert.equal(saved.note,'숨김 월 메모');
   await label.fill('');await settle(f);assert.equal(await label.getAttribute('aria-invalid'),'true');assert.equal(await f.frame.locator('.settlement-breakdown [data-total=income]').textContent(),'—');await label.fill('직접 수정 수입');await settle(f);await f.frame.locator('#save-status[data-state=saved]').waitFor({state:'attached'});
   const count=await f.frame.locator('#revenue-body tr').count();await f.frame.locator('[data-add=revenues]').click();assert.equal(await f.frame.locator('#revenue-body tr').count(),count+1);await f.frame.locator('#revenue-body tr').last().locator('[data-delete]').click();assert.equal(await f.frame.locator('#revenue-body tr').count(),count);await f.frame.locator('#undo-delete').click();assert.equal(await f.frame.locator('#revenue-body tr').count(),count+1);
   record('inline headers/memos autosave with unchanged fee focus, correct independent totals, hidden fields retained and row undo');
   await f.frame.evaluate(()=>{window.print=()=>window.__newPrint=document.getElementById('print-snapshot').innerHTML;});await f.frame.locator('#print-button').click();await f.frame.waitForFunction(()=>typeof window.__newPrint==='string');
   assert.equal(await f.frame.locator('#print-snapshot .print-section').count(),3);assert.equal(await f.frame.locator('#print-snapshot input,#print-snapshot textarea').count(),0);assert.equal(await f.frame.locator('#print-snapshot').getByText('숨김 현금 기록',{exact:true}).count(),0);assert((await f.frame.locator('#print-snapshot').innerText()).includes('직접 수정 수입'));assert((await f.frame.locator('#print-snapshot').innerText()).includes('숫자 98765 메모'));
   const snapshot=await f.frame.locator('#print-snapshot').innerHTML(),printPage=await f.context.newPage();await printPage.setContent('<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>'+fs.readFileSync(path.join(ROOT,'assets/monthly-workbook.css'),'utf8')+'</style></head><body><div id="print-snapshot">'+snapshot+'</div></body></html>');await printPage.emulateMedia({media:'print'});
   assert.equal(await printPage.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.equal(await printPage.locator('.print-section .print-note').last().evaluate(element=>getComputedStyle(element).whiteSpace),'pre-wrap');
   await printPage.pdf({path:path.join(OUT,'operating-settlement.pdf'),format:'A4',landscape:true,printBackground:true,preferCSSPageSize:true});await printPage.close();record('three text-only print tables keep custom headers, totals and memo with A4 landscape export');
  }finally{await close(f);}
 }
 {
  const f=await fixture(390);try{
   await f.page.evaluate(()=>{TEST.autoAck=true;});const first=f.frame.locator('#dealer-body tr').first().locator('[data-field=name]');
   await paste(first,'가상 딜러\t2\t3\t100\t200\t300\t777 메모');assert.equal(await f.frame.locator('#dealer-body tr').first().locator('[data-field=memo]').inputValue(),'777 메모');assert.equal(await f.frame.locator('.dealer-table [data-total=dealerIncome]').textContent(),'600');
   const before=await f.frame.locator('#dealer-body').innerHTML;await paste(first,'변경 금지\t2\t3\t1.25\t200\t300\t오류 메모');assert.equal(await f.frame.locator('#dealer-body').innerHTML,before);
   await paste(f.frame.locator('#expense-body tr').first().locator('[data-field=label]'),'가상 비용\t50');assert.equal(await f.frame.locator('#expense-body tr').first().locator('[data-field=amount]').inputValue(),'50');
   await paste(first,'가상 Excel\t\t2\t3\t10\t20\t30\t9999\t추가 기타');assert.equal(await f.frame.locator('.dealer-table [data-total=dealerIncome]').textContent(),'60');assert.equal(await f.frame.locator('#dealer-body tr').first().locator('[data-field=memo]').inputValue(),'추가 기타');
   await settle(f);record('legacy dealer/expense TSV plus memo and smart Excel paste remain atomic');
  }finally{await close(f);}
 }
 fs.writeFileSync(path.join(OUT,'result.json'),JSON.stringify({passed:results.length,checks:results,syntheticOnly:true,liveNetwork:false},null,2)+'\n');console.log('ARTIFACTS '+OUT);
}catch(error){console.error(error.stack||error);throw error;}finally{await browser?.close();}})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
