'use strict';
// Real worksheet iframe; all requests and parent replies use synthetic local data.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const XLSX=require('../assets/vendor/sheetjs-0.20.3/xlsx.full.min.js');
const ROOT=path.resolve(__dirname,'..'),OUT=process.env.SNOTE_UI_OUTPUT_DIR||path.join(os.tmpdir(),'snote-monthly-settlement-v2344');fs.mkdirSync(OUT,{recursive:true});
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',C='33333333-3333-4333-8333-333333333333';
const fixtureScript=`import {createBook,fingerprint,mergeMonth} from '/assets/monthly-workbook-model.js?v=2.370';
const A='${A}',B='${B}',C='${C}';
const context={key:'fixture-company:user:frame-1',companyId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',userId:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',companyName:'검증 상사',canEdit:true,mode:'cloud'};
let payload=[],versions={};
for(const month of ['2026-10','2026-11']){const book=createBook(month);Object.assign(book.dealers[0],{name:'가상 하나',buyCount:9,sellCount:8,buyFee:11,sellFee:22,yardFee:33,memo:'보존 메모'});Object.assign(book.dealers[1],{id:'dealer-member:'+B,name:'가상 둘',buyCount:7,sellCount:6,buyFee:44,sellFee:55,yardFee:66,memo:'날짜 누락 보존'});Object.assign(book.revenues[0],{description:'검증 수익',amount:400,memo:'수익 메모'});book.expenses[0].amount=200;book.adjustments[0].amount=-37;book.note='보존 월 메모';payload.push(book);versions[month]=await fingerprint(book);}
const frame=document.createElement('iframe');frame.id='monthly';frame.src='/monthly.html?v=2.344';frame.style.cssText='display:block;width:100%;height:2600px;border:0';
const send=data=>frame.contentWindow.postMessage(data,location.origin);
const api=window.TEST={A,B,C,context,frame,saves:[],loads:[],dealerRequests:[],rateRequests:[],rateSaves:[],autoAck:true,autoRates:false,rateState:{},
 init(next=context){send({type:'SNOTE_MONTHLY_WORKBOOK_INIT',context:next,payload,versions});},
 activity(index=this.dealerRequests.length-1,change={}){const q=this.dealerRequests[index];const dealerActivity={companyId:context.companyId,month:q.month,key:context.companyId+':'+q.month,ready:true,dealers:[{memberId:A,name:'가상 하나',buyCount:2,sellCount:3,missingPurchaseDates:0,missingSoldDates:0},{memberId:B,name:'가상 둘',buyCount:null,sellCount:4,missingPurchaseDates:1,missingSoldDates:0},{memberId:C,name:'가상 셋',buyCount:0,sellCount:0,missingPurchaseDates:0,missingSoldDates:0}],...(change.dealerActivity||{})};send({type:'SNOTE_MONTHLY_WORKBOOK_DEALERS',contextKey:q.contextKey,requestId:q.requestId,...change,dealerActivity});},
 snapshot(month='2026-11',version=1,rates){return{companyId:context.companyId,userId:context.userId,month,version,rates:rates||{[A]:{buyRate:100,sellRate:200,yardRate:30},[B]:{buyRate:100,sellRate:null,yardRate:0},[C]:{buyRate:0,sellRate:0,yardRate:0}}};},
 rates(index=this.rateRequests.length-1,change={}){const q=this.rateRequests[index],snapshot=this.rateState[q.month]||this.snapshot(q.month);send({type:'SNOTE_MONTHLY_RATE_RESULT',contextKey:q.contextKey,requestId:q.requestId,month:q.month,state:'loaded',snapshot,...change});},
 async ack(index){const q=this.saves[index],book=structuredClone(q.book);book.updatedAt='2026-11-01T12:00:00Z';book.writeId=q.requestId;payload=mergeMonth(payload,book);versions[book.month]=await fingerprint(book);send({type:'SNOTE_MONTHLY_WORKBOOK_RESULT',contextKey:q.contextKey,requestId:q.requestId,clientSeq:q.clientSeq,month:q.month,state:'saved',book,baseVersion:versions[book.month]});},
 conflict(index){const q=this.saves[index];send({type:'SNOTE_MONTHLY_WORKBOOK_RESULT',contextKey:q.contextKey,requestId:q.requestId,clientSeq:q.clientSeq,month:q.month,state:'conflict',remoteBook:payload.find(book=>book.month===q.month),baseVersion:versions[q.month]});},
 rateResult(index=this.rateSaves.length-1,state='saved'){const q=this.rateSaves[index],snapshot=this.snapshot(q.month,q.expectedVersion+1,q.rates);if(state==='saved')this.rateState[q.month]=snapshot;send({type:'SNOTE_MONTHLY_RATE_RESULT',contextKey:q.contextKey,requestId:q.requestId,month:q.month,state,snapshot});},
 reset(next){send({type:'SNOTE_MONTHLY_WORKBOOK_RESET'});if(next)Object.assign(context,next);this.init();},
 send,
};
window.addEventListener('message',async event=>{if(event.source!==frame.contentWindow||event.origin!==location.origin)return;const d=event.data;if(d.type==='SNOTE_MONTHLY_WORKBOOK_READY')api.init();if(d.type==='SNOTE_MONTHLY_HEIGHT')frame.style.height=Math.max(650,d.height+16)+'px';if(d.type==='SNOTE_MONTHLY_WORKBOOK_SAVE'){api.saves.push(d);if(api.autoAck)await api.ack(api.saves.length-1);}if(d.type==='SNOTE_MONTHLY_WORKBOOK_DEALERS_REQUEST')api.dealerRequests.push(d);if(d.type==='SNOTE_MONTHLY_RATE_LOAD'){api.rateRequests.push(d);if(api.autoRates)api.rates();}if(d.type==='SNOTE_MONTHLY_RATE_SAVE')api.rateSaves.push(d);if(d.type==='SNOTE_MONTHLY_WORKBOOK_LOAD'){api.loads.push(d);send({type:'SNOTE_MONTHLY_WORKBOOK_SYNC',contextKey:d.contextKey,requestId:d.requestId,state:'saved',payload,versions});}});document.body.append(frame);`;
let browser;const checks=[];
function pass(name){checks.push(name);console.log('PASS '+name);}
async function fixture(width=1440){
 const context=await browser.newContext({viewport:{width,height:1000},reducedMotion:'reduce'}),page=await context.newPage(),errors=[],external=[],requests=[];
 page.on('pageerror',error=>errors.push(error.message));
 await context.addInitScript(()=>window.addEventListener('snote:message-open',()=>document.querySelector('#snote-message-dialog[open] [data-message-accept]')?.click()));
 await page.clock.install({time:new Date('2026-11-01T12:00:00Z')});
 await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!=='https://monthly.test'){external.push(u.href);return route.abort();}requests.push(u.pathname);if(u.pathname==='/fixture')return route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/assets/message-popup.css"><script src="/assets/message-popup.js" defer></script><script type="module" src="/fixture.js"></script></head><body style="margin:0"></body></html>'});if(u.pathname==='/fixture.js')return route.fulfill({contentType:'application/javascript',body:fixtureScript});const file=path.resolve(ROOT,u.pathname.slice(1));if(!file.startsWith(ROOT+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.abort();return route.fulfill({contentType:file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':file.endsWith('.js')?'application/javascript':file.endsWith('.woff2')?'font/woff2':'application/octet-stream',body:fs.readFileSync(file)});});
 await page.goto('https://monthly.test/fixture');await page.waitForFunction(()=>TEST?.dealerRequests.length&&TEST.rateRequests.length&&TEST.frame.contentWindow.document.querySelector('#book-fields').disabled===false);const frame=page.frames().find(value=>value.url().includes('/monthly.html'));assert(frame);return{context,page,frame,errors,external,requests};
}
async function tick(f,time=600){await f.page.clock.fastForward(time);await f.page.waitForTimeout(40);}
async function close(f){assert.deepEqual(f.errors,[]);assert.deepEqual(f.external,[]);await f.context.close();}
const row=(f,id)=>f.frame.locator('#dealer-body tr[data-row-id="dealer-member:'+id+'"]');
const field=(f,id,name)=>row(f,id).locator('[data-field='+name+']');
// v2.361: the fixture's typed fees (11/22/33) on a same-name row and any past month are replaced only after the explicit confirmation.
async function confirmRecalc(f){const button=f.frame.locator('#dealer-recalc');await button.waitFor({state:'visible'});await button.click();const accept=f.page.locator('#snote-message-dialog[open] [data-message-accept]');try{await accept.click({timeout:3000});}catch{/* The parent harness may answer the confirmation itself. */}await button.waitFor({state:'hidden'});}
async function hydrate(f){await f.page.evaluate(()=>{TEST.rates();TEST.activity();});await confirmRecalc(f);await row(f,A).waitFor();await tick(f);}
async function selectMonth(f,month){await f.frame.locator('#month-input').fill(month);await f.frame.locator('#month-input').dispatchEvent('change');await f.page.waitForTimeout(25);}
async function value(f,id,name,expected){assert.equal(await field(f,id,name).inputValue(),expected,id+' '+name);}
async function download(f,id,name){const pending=f.page.waitForEvent('download');await f.frame.locator(id).click();const result=await pending;assert.match(result.suggestedFilename(),name);return fs.readFileSync(await result.path());}
function textRow(sheet,label){const found=Object.entries(sheet).find(([key,item])=>/^[A-H]\d+$/.test(key)&&item.v===label);assert(found,label);return Number(found[0].slice(1));}
function configuredWorkbook(bytes,buyRate=100){
 const workbook=XLSX.read(bytes,{type:'buffer',cellStyles:true}),sheet=workbook.Sheets['월정산'],units=workbook.Sheets['단가 설정'];
 assert.deepEqual(workbook.SheetNames,['월정산','단가 설정']);assert.equal(units.A4.v,'가상 하나');assert.equal(units.B4.v,buyRate);assert.equal(units.C4.v,200);assert.equal(units.D4.v,30);
 for(const [target,count,rate,cached]of [['D7','B7','B',buyRate*2],['E7','C7','C',600],['F7','C7','D',90]]){const reference="'단가 설정'!$"+rate+'$4';assert.equal(sheet[target].f,'IF(COUNT('+count+','+reference+')=2,'+count+'*'+reference+',"")');assert.equal(sheet[target].v,cached);}
 assert.equal(sheet.D8.f,undefined,'Unconfirmed purchase count keeps the manual fee');assert.equal(sheet.D8.v,44);assert.equal(sheet.E8.f,undefined,'Unset sell rate keeps the manual fee');assert.equal(sheet.E8.v,55);assert.equal(sheet.F8.v,0);assert.match(sheet.F8.f,/C8\*/,'Yard fee uses sell quantity');
 for(const id of [A,B,C,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'])assert.equal(bytes.includes(Buffer.from(id)),false,'Identity is not exported');
 return{workbook,sheet,units};
}
(async()=>{browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});try{
 {
  const f=await fixture(375);try{
   const panel=f.frame.locator('#purchase-tax-summary');
   await selectMonth(f,'2026-10');
   const totals=()=>f.frame.locator('.settlement-breakdown dd').allTextContents();
   const before=await totals();
   const activity=amountWon=>f.page.evaluate(amountWon=>TEST.activity(undefined,{dealerActivity:{
    acquisitionTax:{amountWon,confirmedCount:1,estimatedCount:1,missingAmounts:1,missingPurchaseDates:2}
   }}),amountWon);
   await activity(344290);await tick(f);
   assert.match(await panel.textContent(),/344,290원.*소계.*예상 취득세 1대 포함.*세액 미확인 1대.*매입일 미확인 2대/);
   assert.match(await panel.textContent(),/원가에 포함/);
   assert.equal(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth&&el.getBoundingClientRect().right<=innerWidth),true);
   await activity(0);await tick(f);
   assert.equal(await f.frame.locator('#purchase-tax-amount').textContent(),'0원');
   assert.deepEqual(await totals(),before);
   assert.equal(await f.page.evaluate(()=>TEST.saves.length),0);
   await selectMonth(f,'2026-11');await tick(f);
   assert.equal(await panel.isVisible(),false);
   await activity(346500);await tick(f);assert.equal(await panel.isVisible(),true);
   await f.page.evaluate(()=>TEST.reset());await tick(f);
   assert.equal(await panel.isVisible(),false);
   assert.doesNotMatch(await panel.textContent(),/346,500/);
   pass('mobile acquisition tax summary leaves prior month and totals untouched and clears on month or account switch');
  }finally{await close(f);}
 }
 {
  const f=await fixture();try{
   assert.equal(f.requests.some(name=>/monthly-workbook-(?:xlsx|rate-settings)|xlsx.full/.test(name)),false,'No optional export/settings module on initial load');
   assert.equal(await f.frame.locator('#save-status').isVisible(),false);assert.equal(await f.frame.locator('#footer-status').isVisible(),false);
   await f.page.evaluate(()=>{TEST.activity(0,{contextKey:'stale-company'});TEST.activity(0,{dealerActivity:{month:'2026-10'}});TEST.rates(0,{month:'2026-10'});TEST.rates(0,{requestId:'stale-request'});TEST.activity(0,{dealerActivity:{companyId:'other-company'}});TEST.rates(0,{snapshot:{...TEST.snapshot(),companyId:'other-company'}});});await tick(f,50);
   assert.equal(await row(f,A).count(),0);assert.equal(await f.page.evaluate(()=>TEST.saves.length),0);
   await hydrate(f);await value(f,A,'buyCount','2');await value(f,A,'sellCount','3');await value(f,A,'buyFee','200');await value(f,A,'sellFee','600');await value(f,A,'yardFee','90');await value(f,A,'memo','보존 메모');await f.page.evaluate(()=>TEST.rates(0,{snapshot:TEST.snapshot('2026-11',0,{[TEST.A]:{buyRate:999,sellRate:999,yardRate:999}})}));await tick(f,50);await value(f,A,'buyFee','200');
   await value(f,B,'buyCount','7');await value(f,B,'sellCount','4');await value(f,B,'buyFee','44');await value(f,B,'sellFee','55');await value(f,B,'yardFee','0');await value(f,C,'buyCount','0');await value(f,C,'buyFee','0');
   assert.match(await f.frame.locator('#dealer-source-status').textContent(),/날짜가 없어/);
   for(const name of ['name','buyCount','sellCount','buyFee','sellFee','yardFee'])assert.equal(await field(f,A,name).evaluate(element=>element.readOnly),true,name);
   for(const name of ['buyFee','sellFee','memo'])assert.equal(await field(f,B,name).evaluate(element=>element.readOnly),false,name);
   assert.equal(await row(f,A).locator('[data-delete]').isDisabled(),true);assert.equal(await f.frame.locator('#revenue-body [data-field=amount]').first().isEditable(),true);
   assert.deepEqual(await f.frame.locator('.settlement-breakdown dd').allTextContents(),['989','400','1,389','200','1,189']);
   assert.equal(await f.frame.locator('.settlement-breakdown dl>div').count(),5);assert.equal(await f.frame.locator('.settlement-summary').count(),0);
   assert.equal(await f.frame.locator('#save-status').isVisible(),false);assert.equal(await f.frame.locator('#footer-status').isVisible(),false);
   const ids=await f.frame.locator('#dealer-body tr').evaluateAll(elements=>elements.map(element=>element.dataset.rowId));await f.page.evaluate(()=>TEST.activity());await tick(f);assert.deepEqual(await f.frame.locator('#dealer-body tr').evaluateAll(elements=>elements.map(element=>element.dataset.rowId)),ids);
   const saved=await f.page.evaluate(()=>TEST.saves.at(-1).book);assert.equal(saved.note,'보존 월 메모');assert.equal(saved.adjustments[0].amount,-37);
   pass('real iframe scoped roster, stable IDs, actual counts, SELL-yard formula, null preservation, explicit zero, locks and five lower totals');
  }finally{await close(f);}
 }
 {
  const f=await fixture();try{
   const input=f.frame.locator('#revenue-body [data-field=amount]').first();await input.fill('12.');await input.evaluate(element=>{element.setSelectionRange(1,1);window.__typing=element;});
   await f.page.evaluate(()=>{TEST.rates();TEST.activity();});await tick(f,60);assert.equal(await row(f,A).count(),0);assert.equal(await input.inputValue(),'12.');assert.equal(await input.evaluate(element=>element===window.__typing&&element===document.activeElement&&element.selectionStart===1),true);assert.equal(await input.getAttribute('aria-invalid'),'true');
   await f.frame.locator('#month-input').focus();await tick(f);assert.equal(await row(f,A).count(),0,'Invalid raw value blocks derivation after blur');assert.equal(await f.frame.locator('#save-status').isVisible(),true);assert.equal(await f.frame.locator('#save-status').getAttribute('data-state'),'error');
   await input.fill('500');await input.evaluate(element=>{element.setSelectionRange(2,2);window.__typing=element;});await tick(f);assert.equal(await row(f,A).count(),0,'Valid actively edited input still defers derivation');assert.equal(await input.evaluate(element=>element===window.__typing&&element===document.activeElement&&element.selectionStart===2),true);
   await f.frame.locator('#month-input').focus();await tick(f);await confirmRecalc(f);await row(f,A).waitFor();await value(f,A,'buyFee','200');assert.equal(await input.inputValue(),'500');
   pass('delayed automation preserves active node, caret and invalid raw input; resumes after validation and blur');
  }finally{await close(f);}
 }
 {
  const f=await fixture();try{
   await f.page.evaluate(()=>TEST.autoAck=false);const memo=f.frame.locator('#revenue-body [data-field=memo]').first();await memo.fill('진행 저장 메모');await f.frame.locator('#month-input').focus();await tick(f);assert.equal(await f.page.evaluate(()=>TEST.saves.length),1);
   await f.page.evaluate(()=>{TEST.rates();TEST.activity();});await tick(f,50);assert.equal(await row(f,A).count(),0,'Pending workbook CAS blocks automation');
   await f.page.evaluate(()=>TEST.conflict(0));await tick(f,50);assert.equal(await f.frame.locator('#conflict-banner').isVisible(),true);assert.equal(await row(f,A).count(),0,'Conflict blocks automation');assert.equal(await memo.inputValue(),'진행 저장 메모');assert.equal(await f.frame.locator('#save-status').isVisible(),true);
   await f.page.evaluate(()=>TEST.autoAck=true);await f.frame.locator('#overwrite-server').click();await tick(f);await confirmRecalc(f);await row(f,A).waitFor();await tick(f);assert.equal(await memo.inputValue(),'진행 저장 메모');await value(f,A,'buyFee','200');
   // A recovered local draft must remain intact until the user chooses a source.
   await f.page.evaluate(()=>{TEST.autoAck=false;});await memo.fill('복구 대상');await f.frame.locator('#month-input').focus();await tick(f);await f.page.evaluate(()=>TEST.reset());await tick(f,50);await f.frame.locator('#draft-banner').waitFor({state:'visible'});
   await f.page.evaluate(()=>{TEST.rates();TEST.activity( TEST.dealerRequests.length-1,{dealerActivity:{dealers:[{memberId:TEST.A,name:'변경 이름',buyCount:99,sellCount:99,missingPurchaseDates:0,missingSoldDates:0}]}});});await tick(f,50);assert.equal(await field(f,A,'name').inputValue(),'가상 하나');assert.equal(await f.frame.locator('#book-fields').evaluate(element=>element.disabled),true);
   await f.frame.locator('#recover-draft').click();await f.frame.locator('#month-input').focus();await tick(f);assert.equal(await memo.inputValue(),'복구 대상');
   const last=await f.page.evaluate(()=>TEST.saves.length-1);await f.page.evaluate(index=>TEST.ack(index),last);await tick(f);await value(f,A,'name','변경 이름');await value(f,A,'buyCount','99');
   pass('pending, conflict and recovery defer automatic changes, preserve drafts and resume after CAS resolution');
  }finally{await close(f);}
 }
 {
  const f=await fixture();try{
   await hydrate(f);await f.page.evaluate(()=>TEST.autoRates=true);await f.frame.locator('#dealer-rate-settings').click();const dialog=f.frame.locator('#monthly-dealer-rate-dialog');await dialog.waitFor();assert(f.requests.includes('/assets/monthly-workbook-rate-settings.js'));assert(f.requests.includes('/assets/monthly-workbook-rate-settings.css'));
   const buy=dialog.locator('[data-member-id="'+A+'"] [data-field=buyRate]');await buy.fill('250');await dialog.locator('.monthly-rate-save').click();await f.page.waitForFunction(()=>TEST.rateSaves.length===1);assert.equal(await f.page.evaluate(()=>TEST.rateSaves[0].expectedVersion),1);assert.equal(await f.page.evaluate(()=>TEST.rateSaves[0].month),'2026-11');
   await f.page.evaluate(()=>TEST.rateResult(0,'conflict'));await dialog.locator('.monthly-rate-status[data-state=error]').waitFor();assert.equal(await buy.inputValue(),'250');assert.equal(await dialog.locator('.monthly-rate-save').isDisabled(),true);
   await f.page.evaluate(()=>TEST.rateState['2026-11']=TEST.snapshot('2026-11',2));await dialog.locator('.monthly-rate-review').click();await dialog.locator('.monthly-rate-save').waitFor({state:'visible'});await f.page.waitForTimeout(30);assert.equal(await buy.inputValue(),'250');await dialog.locator('.monthly-rate-save').click();await f.page.waitForFunction(()=>TEST.rateSaves.length===2);assert.equal(await f.page.evaluate(()=>TEST.rateSaves[1].expectedVersion),2);
   await f.page.evaluate(()=>TEST.rateResult(1));await dialog.waitFor({state:'detached'});await tick(f);await value(f,A,'buyFee','500');await value(f,A,'yardFee','90');assert.equal(await f.page.evaluate(()=>TEST.saves.at(-1).book.dealers.find(row=>row.id.endsWith('11111111-1111-4111-8111-111111111111')).buyFee),500);
   const configured=await download(f,'#xlsx-button',/2026-11.*\.xlsx$/);configuredWorkbook(configured,250);fs.writeFileSync(path.join(OUT,'monthly-settlement-configured.xlsx'),configured);
   // A different month gets only its matching UUID-keyed snapshot.
   await selectMonth(f,'2026-10');await f.page.evaluate(()=>{TEST.activity();TEST.rates(TEST.rateRequests.length-1,{snapshot:TEST.snapshot('2026-10',4,{[TEST.A]:{buyRate:7,sellRate:8,yardRate:9}})});});await confirmRecalc(f);await tick(f);await value(f,A,'buyFee','14');await value(f,A,'yardFee','27');
   await f.page.evaluate(()=>{TEST.rates(0);TEST.activity(0);});await tick(f,50);await value(f,A,'buyFee','14');
   await f.page.evaluate(()=>TEST.reset({key:'read-only-scope',canEdit:false}));await tick(f,50);assert.equal(await f.frame.locator('#dealer-rate-settings').isDisabled(),true);assert.equal(await f.frame.locator('#book-fields').evaluate(element=>element.disabled),true);assert.equal(await f.frame.locator('#monthly-dealer-rate-dialog').count(),0);
   pass('gear lazily loads real settings; month-specific UUID rates use CAS conflict/review/save, recompute and autosave; read-only roles block edits');
  }finally{await close(f);}
 }
 for(const width of [1440,390,320]){
  const f=await fixture(width);try{
   await hydrate(f);const geometry=await f.frame.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,summary:document.querySelector('.settlement-breakdown').getBoundingClientRect().y,bottom:Math.max(...[...document.querySelectorAll('.revenue-panel,.expense-panel')].map(element=>element.getBoundingClientRect().bottom))}));assert.equal(geometry.overflow,false);assert(geometry.summary>=geometry.bottom);
   await f.page.screenshot({path:path.join(OUT,'monthly-settlement-'+width+'.png'),fullPage:true});
   if(width===1440){
    const csv=await download(f,'#csv-button',/2026-11.*\.csv$/);assert.deepEqual([...csv.subarray(0,3)],[239,187,191]);assert(csv.toString().includes('보존 메모'));assert.equal(f.requests.includes('/assets/monthly-workbook-xlsx.js'),false);
    const bytes=await download(f,'#xlsx-button',/2026-11.*\.xlsx$/);assert.deepEqual([...bytes.subarray(0,4)],[80,75,3,4]);assert(f.requests.includes('/assets/monthly-workbook-xlsx.js'));assert.equal(f.requests.some(name=>/xlsx.full/.test(name)),false);
    fs.writeFileSync(path.join(OUT,'monthly-settlement.xlsx'),bytes);const {sheet}=configuredWorkbook(bytes);assert.match(sheet.A3.v,/날짜가 없어/,'Source warning is retained in the workbook');assert.equal(sheet.G7.f,'IF(COUNT(D7:F7)=0,"",SUM(D7:F7))');assert.equal(sheet.G7.v,890);assert.equal(sheet.H7.v,'보존 메모');const summary=textRow(sheet,'정산 요약');for(const [index,key]of ['dealerIncome','revenueIncome','income','expense','operatingNet'].entries()){const current=Number((await f.frame.locator('.settlement-breakdown [data-total='+key+']').textContent()).replaceAll(',',''));assert.equal(sheet['G'+(summary+index+1)].v,current);assert(sheet['G'+(summary+index+1)].f);}
    await f.frame.evaluate(()=>{window.print=()=>window.__print=document.querySelector('#print-snapshot').textContent;});await f.frame.locator('#print-button').click();await f.frame.waitForFunction(()=>typeof window.__print==='string');assert.equal(await f.frame.locator('#print-snapshot input').count(),0);assert.doesNotMatch(await f.frame.evaluate(()=>window.__print),/서버 저장 완료|서버에 저장된 자료/);assert.equal(await f.frame.locator('#print-snapshot .print-summary>div').count(),5);
   }
   const file=await download(f,'#statement-xlsx-button',/^월별 결산서_2026-11.*미확정\.xlsx$/);
   const report=XLSX.read(file,{type:'buffer'}).Sheets['11월'];
   // v2.380 statement layout is label-anchored: find each value by the label beside it.
   const labelled=(col,label,valueCol)=>{for(const key of Object.keys(report)){const m=/^([A-Z]+)(\d+)$/.exec(key);if(m&&m[1]===col&&report[key].v===label)return report[valueCol+m[2]];}throw new Error('missing '+label);};
   const dealerTotal=Object.values(report).find(c=>/^SUM\(E(\d+):G\1\)$/.test(c?.f||''));
   assert.equal(dealerTotal.v,890);
   assert(Object.values(report).some(c=>typeof c?.v==='string'&&/미확정/.test(c.v)));
   assert.equal(labelled('B','순수익 (수입 − 지출)','E').v,Number((await f.frame.locator('.settlement-breakdown [data-total=operatingNet]').textContent()).replaceAll(',','')));
   assert.equal(labelled('B','이번 달 결산액','E').v,'','Unknown carry stays blank');
   assert.equal(labelled('F','차액 (통장 − 결산)','I').v,'','Unknown bank difference stays blank');
   if(width===320){await f.frame.locator('#revenue-body [data-field=amount]').first().fill('999999999999');await f.frame.locator('#expense-body [data-field=amount]').first().fill('-999999999999');await f.frame.locator('#month-input').focus();await tick(f);assert.equal(await f.frame.locator('.settlement-breakdown [data-total=operatingNet]').textContent(),'2,000,000,000,987');assert.equal(await f.frame.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await f.page.screenshot({path:path.join(OUT,'monthly-settlement-large-320.png'),fullPage:true});}
   pass(width+' responsive lower settlement summary, local scrolling'+(width===1440?', retained CSV, lazy real ZIP/XLSX with exact cached cross-sheet rate formulas and clean print':width===320?', maximum input amounts without page overflow':''));
  }finally{await close(f);}
 }
 fs.writeFileSync(path.join(OUT,'result.json'),JSON.stringify({passed:checks.length,checks,syntheticOnly:true,liveNetwork:false},null,2)+'\n');console.log('ARTIFACTS '+OUT);
}finally{await browser?.close();}})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
