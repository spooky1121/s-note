'use strict';
// v2.389 세무자료 관리 screen against a synthetic accountant bridge.
// Synthetic vehicles, names and numbers only; the Excel module is a local stand-in
// so this suite checks the rows and the confirmation flow the screen hands to it.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium}=require('./encar/node_modules/playwright');
const ROOT=path.resolve(__dirname,'..'),ORIGIN='https://tax-materials.test';
const NO_DEALER='9001011000001',NO_BROKER='9002021000002',NO_SUPPLIER='9003031000003';
const TYPES={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.html':'text/html'};
const PAGE=`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/assets/tax-materials.css?v=2.389"></head><body style="margin:0;padding:20px;font-family:sans-serif"><main id="alt-content"></main>
<script>
window.__state={key:'k1',ready:true,loads:0,reveals:[],confirms:[],answer:true,identity:${JSON.stringify(NO_BROKER)}};
const sold=(id,soldAt,income)=>({id:JSON.stringify(['dealer-a',id]),plate:id==='c1'?'11가1111':'22나2222',model:'가상 차량 '+id,vin:'SYNTHVIN'+id,year:'2021',status:'판매완료',purchaseAt:'2026-01-15',soldAt,buy:9000000,dealerName:'가상 딜러A',dealerKey:'dealer-a',costs:[],income});
window.__projection={complete:true,vehicles:[
 {id:JSON.stringify(['dealer-a','p1']),plate:'33다3333',model:'가상 SUV',vin:'SYNTHVINP1',year:'2020',status:'판매중',purchaseAt:'2026-03-10',soldAt:'',buy:15000000,dealerName:'가상 딜러A',dealerKey:'dealer-a',
  costs:[{key:'polish',label:'차량광택비용',amount:150000},{key:'repair',label:'범퍼 수리',amount:300000},{key:'acquisitionTax',label:'취득세',amount:50000}],income:null},
 {id:JSON.stringify(['company','p1-copy']),plate:'33다3333',model:'가상 SUV',vin:'SYNTHVINP1',year:'2020',status:'판매중',purchaseAt:'2026-03-10',soldAt:'',buy:15000000,dealerName:'상사',dealerKey:'company',costs:[],income:null},
 sold('c1','2026-03-05',{complete:true,dealerAmount:1000000,brokerAmount:200000,brokerName:'가상 알선',brokerIdentityStored:true}),
 sold('c2','2026-03-20',{complete:true,dealerAmount:500000,brokerAmount:300000,brokerName:'가상 알선',brokerIdentityStored:false})]};
window.snoteAccountantBusinessBridge={
 context(page){const s=__state;return page==='acctTax'&&s.ready?Object.freeze({ready:true,key:s.key}):null;},
 current(c){return !!c&&__state.ready&&c.key===__state.key;},
 async load(c,page){__state.loads++;if(page!=='acctTax')throw Error('page');return structuredClone(__projection);},
 async revealBrokerIdentity(c,id,isCurrent){__state.reveals.push(id);await new Promise(r=>setTimeout(r,__state.delay||20));if(!isCurrent())throw Object.assign(Error('x'),{code:'CONTEXT_CHANGED'});return __state.identity;}
};
// Headless Linux Chrome reports Korean download names as "download"; record the name the page asks for.
{const click=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){(window.__downloads||(window.__downloads=[])).push({name:this.download,blob:this.href.startsWith('blob:')});return click.call(this);};}
window.__confirm=(message,options)=>{__state.confirms.push({message,title:options?.title||''});return Promise.resolve(__state.answer);};
</script>
<script src="/assets/tax-materials-model.js?v=2.389"></script><script src="/assets/tax-materials.js?v=2.389"></script>
<script>window.__mounted=SnoteTaxMaterials.mount(document.getElementById('alt-content'),{bridge:snoteAccountantBusinessBridge,confirm:__confirm});</script></body></html>`;
// Stand-in for Codex's workbook module: records exactly what the screen passes in.
const EXCEL=`export async function prepareTaxExcel(){return (kind,rows)=>{(window.__excel||(window.__excel=[])).push({kind,rows:structuredClone(rows)});return new Blob(['synthetic '+kind],{type:'application/octet-stream'});};}`;
const T='#snote-tax-materials',checks=[];
function pass(name){checks.push(name);console.log('PASS '+name);}

async function open(browser,width){
 const context=await browser.newContext({viewport:{width,height:900},acceptDownloads:true}),page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await context.route(ORIGIN+'/**',route=>{const url=new URL(route.request().url());
  if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:PAGE});
  if(url.pathname==='/assets/tax-materials-excel.js')return route.fulfill({contentType:'text/javascript',body:EXCEL});
  const file=path.join(ROOT,decodeURIComponent(url.pathname));if(!file.startsWith(ROOT+path.sep)||!fs.existsSync(file))return route.fulfill({status:404,body:''});
  return route.fulfill({contentType:TYPES[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});});
 await page.goto(ORIGIN+'/');await page.locator(T+'[aria-busy=false] .tax-card').first().waitFor();
 // Pin the period to 2026 1기 regardless of today's date.
 await page.locator('.tax-seg[data-mode=half]').click();await page.getByRole('combobox',{name:'연도'}).selectOption('2026');await page.getByRole('combobox',{name:'기간'}).selectOption('1');
 return {context,page,errors};
}
const noLeak=async(page,values)=>{const html=await page.evaluate(()=>document.getElementById('alt-content').outerHTML+[...document.querySelectorAll('input')].map(i=>i.value).join('|')),storage=await page.evaluate(()=>JSON.stringify([{...localStorage},{...sessionStorage},location.href,document.cookie]));for(const v of values){assert(!html.includes(v),'Full number must not be in the page markup');assert(!storage.includes(v),'Numbers must not reach storage, URL or cookies');}};

async function purchase(page){
 const T1=page.locator('#tax-panel');
 assert.equal(await page.getByRole('tab',{name:'매입세액공제'}).getAttribute('aria-selected'),'true');
 const stats=await page.locator('.tax-card').allTextContents();
 assert.match(stats[0],/조회 매입3건/);assert.match(stats[1],/누락3건/);assert.match(stats[2],/준비 완료0건/);
 // Summary cards jump to their tab and filter.
 await page.getByRole('button',{name:/^미수취 합계/}).click();
 assert.equal(await page.getByRole('tab',{name:'차량별 지출'}).getAttribute('aria-selected'),'true');
 assert.equal(await page.locator('.tax-chip[data-state=missing]').getAttribute('aria-pressed'),'true');
 await page.getByRole('button',{name:/^누락 3건/}).click();
 assert.equal(await page.getByRole('tab',{name:'매입세액공제'}).getAttribute('aria-selected'),'true');
 assert.equal(await page.locator('.tax-chip[data-state=missing]').getAttribute('aria-pressed'),'true');
 // Duplicates are judged on the whole list: showing only the company keeps its copy excluded.
 await page.getByRole('combobox',{name:'딜러'}).selectOption({label:'상사'});await page.locator('.tax-chip[data-state=all]').click();
 assert.deepEqual(await T1.locator('.tax-row:not(.tax-row-head) .tax-pill').allTextContents(),['공제 제외']);
 await page.getByRole('combobox',{name:'딜러'}).selectOption('all');
 // The company copy of the same deal is excluded automatically.
 await page.locator('.tax-chip[data-state=excluded]').click();
 assert.match(await T1.locator('.tax-row:not(.tax-row-head)').first().textContent(),/동일 거래 중복/);
 await page.locator('.tax-chip[data-state=all]').click();
 const row=T1.locator('.tax-row',{hasText:'33다3333'}).filter({hasText:'누락'});
 assert.equal(await row.locator('.tax-check').isDisabled(),true,'review cannot be ticked while fields are missing');
 await row.getByRole('button',{name:'33다3333 보완'}).click();
 const dialog=page.locator('.tax-dialog[open]');await dialog.waitFor();
 await dialog.getByLabel('사업자·주민번호').fill('12345');await dialog.getByRole('button',{name:'적용'}).click();
 assert.match(await dialog.locator('.tax-form-error').textContent(),/10자리 또는 13자리/);
 await dialog.getByLabel('거래구분').selectOption('영수증');await dialog.getByLabel('공급자명').fill('가상 공급자');await dialog.getByLabel('사업자·주민번호').fill('900303-1000003');
 await dialog.getByRole('button',{name:'적용'}).click();await dialog.waitFor({state:'hidden'});
 const fixed=T1.locator('.tax-row',{hasText:'가상 공급자'});
 assert.match(await fixed.textContent(),/검토 대기/);assert.match(await fixed.textContent(),/900303-1\*{6}/);
 await fixed.getByRole('checkbox',{name:'33다3333 담당자 검토 확인'}).check();
 assert.match(await fixed.textContent(),/준비 완료/);
 await noLeak(page,[NO_SUPPLIER,'900303-1000003']);
 // Cancelling the identity warning downloads nothing.
 await page.evaluate(()=>{__state.answer=false;});
 await page.getByRole('button',{name:/준비 완료 1건 엑셀/}).click();await page.waitForTimeout(150);
 assert.equal(await page.evaluate(()=>window.__excel?.length||0),0);
 await page.evaluate(()=>{__state.answer=true;});
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:/준비 완료 1건 엑셀/}).click()]);
 assert(download);assert.deepEqual(await page.evaluate(()=>window.__downloads.at(-1)),{name:'중고차 매입세액공제_2026년 1기.xls',blob:true});
 const sent=await page.evaluate(()=>window.__excel.at(-1));
 assert.equal(sent.kind,'purchase');
 assert.deepEqual(sent.rows,[{doc:'영수증',code:'',no:NO_SUPPLIER,name:'가상 공급자',count:1,model:'가상 SUV',qty:1,plate:'33다3333',vin:'SYNTHVINP1',price:15000000,date:'2026-03-10',review:true}]);
 assert.match(await page.evaluate(()=>__state.confirms.at(-1).message),/사업자·주민번호/);
 // Choosing 세금계산서 excludes the row; choosing another type brings it back.
 await T1.locator('.tax-row',{hasText:'11가1111'}).getByRole('button',{name:'11가1111 보완'}).click();
 await dialog.getByLabel('거래구분').selectOption('세금계산서');await dialog.getByRole('button',{name:'적용'}).click();
 assert.match(await T1.locator('.tax-row',{hasText:'11가1111'}).textContent(),/공제 제외.*세금계산서 수취/);
 // Editing again releases the review tick.
 await fixed.getByRole('button',{name:'33다3333 상세'}).click();await dialog.getByLabel('공급자명').fill('가상 공급자2');await dialog.getByRole('button',{name:'적용'}).click();
 assert.match(await T1.locator('.tax-row',{hasText:'가상 공급자2'}).textContent(),/검토 대기/);
}

async function expense(page){
 await page.getByRole('tab',{name:'차량별 지출'}).click();await page.locator('.tax-chip[data-state=all]').click();
 const panel=page.locator('#tax-panel'),group=panel.locator('.tax-group',{hasText:'33다3333'});
 assert.equal(await group.locator('.tax-row:not(.tax-row-head)').count(),4,'the purchase line plus three costs');
 assert.match(await group.locator('.tax-purchase-line').textContent(),/2026-03-10차량 매입.*15,000,000원/);
 assert.equal(await group.locator('.tax-row:not(.tax-row-head)').getByText('날짜 미확인').count(),3,'undated spending is not given the purchase date');
 assert.match(await group.locator('.tax-group-sums').textContent(),/기간 내 15,000,000원날짜 미확인 3건 500,000원/);
 assert.equal(await panel.locator('.tax-group',{hasText:'상사'}).count(),0,'the duplicate company copy adds no second purchase');
 assert.match(await panel.locator('.tax-total').textContent(),/기간 내 확인 3건 · 33,000,000원날짜 미확인 3건 · 500,000원 \(합계·엑셀 제외\)/);
 await group.getByRole('button',{name:'33다3333 범퍼 수리 수정'}).click();
 const dialog=page.locator('.tax-dialog[open]');await dialog.getByLabel('지출일').fill('2026-03-15');await dialog.getByLabel('지급처').fill('가상 공업사');await dialog.getByLabel('증빙').selectOption('이체내역만');
 await dialog.getByRole('button',{name:'적용'}).click();await dialog.waitFor({state:'hidden'});
 assert.match((await page.locator('.tax-card').allTextContents())[3],/300,000원/,'unreceived proof adds to the 미수취 card');
 await page.locator('.tax-chip[data-state=missing]').click();
 assert.equal(await panel.locator('.tax-group .tax-row:not(.tax-row-head)').count(),1);
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:/기간 내 확인 1건 엑셀/}).click()]);
 assert(download);assert.deepEqual(await page.evaluate(()=>window.__downloads.at(-1)),{name:'차량별 지출_2026년 1기.xlsx',blob:true});
 const sent=await page.evaluate(()=>window.__excel.at(-1));
 assert.deepEqual(sent,{kind:'expense',rows:[{plate:'33다3333',model:'가상 SUV',dealer:'가상 딜러A',date:'2026-03-15',item:'범퍼 수리',vendor:'가상 공업사',amount:300000,proof:'이체내역만'}]});
 await page.locator('.tax-chip[data-state=all]').click();
}

async function payroll(page){
 await page.getByRole('tab',{name:'인건비 (3.3%)'}).click();
 await page.locator('.tax-seg[data-mode=month]').click();await page.getByRole('combobox',{name:'기간'}).selectOption('3');
 const panel=page.locator('#tax-panel'),rows=()=>panel.locator('.tax-row:not(.tax-row-head):not(.tax-sub)');
 assert.equal(await rows().count(),4,'dealer sales stay per entry until a number exists and same-name brokers stay apart');
 assert.equal(await rows().filter({hasText:'가상 알선'}).count(),2);
 // A stored broker number is fetched only on request and shown masked.
 await rows().filter({hasText:'가상 알선'}).getByRole('button',{name:'저장 번호 불러오기'}).click();
 await page.locator('.tax-status[data-tone=ok]').waitFor();
 assert.equal(await page.evaluate(()=>__state.reveals.length),1);
 assert.match(await panel.textContent(),/900202-1\*{6}/);await noLeak(page,[NO_BROKER]);
 await panel.getByRole('button',{name:'번호 보기 가상 알선'}).click();
 assert.match(await panel.textContent(),/900202-1000002/);
 await panel.getByRole('button',{name:'번호 숨기기 가상 알선'}).click();await noLeak(page,[NO_BROKER]);
 // The other same-name broker gets the same number by hand: only now do they merge.
 await rows().filter({hasText:'가상 알선'}).filter({hasText:'보완 필요'}).getByRole('button',{name:'번호 입력'}).click();
 const dialog=page.locator('.tax-dialog[open]');await dialog.getByLabel('주민등록번호').fill(NO_BROKER);await dialog.getByRole('button',{name:'적용'}).click();
 const broker=rows().filter({hasText:'가상 알선'});assert.equal(await broker.count(),1);assert.match(await broker.textContent(),/500,000원/);
 // The dealer's number applies to all of that account's sales.
 await rows().filter({hasText:'가상 딜러A'}).first().getByRole('button',{name:'번호 입력'}).click();
 await dialog.getByLabel('주민등록번호').fill(NO_DEALER);await dialog.getByRole('button',{name:'적용'}).click();
 const dealer=rows().filter({hasText:'가상 딜러A'});assert.equal(await dealer.count(),1);assert.match(await dealer.textContent(),/1,500,000원/);
 // Manual add, then exclude one settlement entry.
 await panel.getByRole('button',{name:'수기 추가'}).click();
 await dialog.getByLabel('성명').fill('가상 수기');await dialog.getByLabel('주민등록번호').fill('9004041000004');await dialog.getByLabel('세전 지급액').fill('400,000');await dialog.getByRole('button',{name:'적용'}).click();
 await dealer.getByRole('button',{name:'2건'}).click();
 await panel.locator('.tax-sub').filter({hasText:'22나2222'}).getByRole('button',{name:/지급 제외/}).click();
 assert.match(await rows().filter({hasText:'가상 딜러A'}).textContent(),/1,000,000원/);
 await noLeak(page,[NO_DEALER,NO_BROKER,'9004041000004']);
 // An existing number can be corrected from the person row.
 await rows().filter({hasText:'가상 수기'}).getByRole('button',{name:'가상 수기 번호 수정'}).click();
 await dialog.getByLabel('주민등록번호').fill('9004041000044');await dialog.getByRole('button',{name:'적용'}).click();
 await panel.getByRole('button',{name:'번호 보기 가상 수기'}).click();assert.match(await rows().filter({hasText:'가상 수기'}).textContent(),/900404-1000044/);
 await panel.getByRole('button',{name:'번호 숨기기 가상 수기'}).click();
 await rows().filter({hasText:'가상 수기'}).getByRole('button',{name:'가상 수기 번호 수정'}).click();
 await dialog.getByLabel('주민등록번호').fill('9004041000004');await dialog.getByRole('button',{name:'적용'}).click();
 const [download]=await Promise.all([page.waitForEvent('download'),panel.getByRole('button',{name:/준비 완료 3명 엑셀/}).click()]);
 assert(download);assert.deepEqual(await page.evaluate(()=>window.__downloads.at(-1)),{name:'사업소득 인건비_2026-03.xlsx',blob:true});
 const sent=await page.evaluate(()=>window.__excel.at(-1));
 assert.deepEqual(sent,{kind:'payroll',rows:[{month:'2026-03',name:'가상 딜러A',no:NO_DEALER,amount:1000000},{month:'2026-03',name:'가상 수기',no:'9004041000004',amount:400000},{month:'2026-03',name:'가상 알선',no:NO_BROKER,amount:500000}]});
 assert.match(await page.evaluate(()=>__state.confirms.at(-1).message),/주민등록번호/);
}

async function payrollMonths(page){
 // A payment moved to April leaves March and shows in April and in the half-year view.
 const panel=page.locator('#tax-panel'),rows=()=>panel.locator('.tax-row:not(.tax-row-head):not(.tax-sub)');
 const toggle=rows().filter({hasText:'가상 딜러A'}).getByRole('button',{name:/건 보기/});if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();
 await panel.locator('.tax-sub').filter({hasText:'11가1111'}).getByRole('button',{name:/가상 딜러A 지급 수정/}).click();
 const dialog=page.locator('.tax-dialog[open]');await dialog.getByLabel('귀속월').fill('2026-04');await dialog.getByRole('button',{name:'적용'}).click();
 assert.equal(await rows().filter({hasText:'가상 딜러A'}).count(),0,'the only remaining March payment moved out');
 await page.getByRole('combobox',{name:'기간'}).selectOption('4');
 const april=rows().filter({hasText:'가상 딜러A'});assert.match(await april.textContent(),/2026-04.*1,000,000원/);
 await page.locator('.tax-seg[data-mode=half]').click();await page.getByRole('combobox',{name:'기간'}).selectOption('1');
 assert.equal(await rows().filter({hasText:'가상 딜러A'}).count(),1,'a half-year view lists it once, in April');
}
async function lateReveal(page){
 const entered=require('./synthetic-resident-number.cjs').syntheticResidentNumber('900909','100000');
 const panel=page.locator('#tax-panel'),dialog=page.locator('.tax-dialog[open]');
 await page.getByRole('tab',{name:'인건비 (3.3%)'}).click();await page.locator('.tax-seg[data-mode=month]').click();await page.getByRole('combobox',{name:'연도'}).selectOption('2026');await page.getByRole('combobox',{name:'기간'}).selectOption('3');
 await page.evaluate(()=>{__state.delay=600;});
 const broker=panel.locator('.tax-row',{hasText:'가상 알선'}).filter({has:page.getByRole('button',{name:'저장 번호 불러오기'})});
 await broker.getByRole('button',{name:'저장 번호 불러오기'}).click();
 await panel.getByRole('button',{name:'가상 알선 번호 입력'}).click();await dialog.getByLabel('주민등록번호').fill(entered);await dialog.getByRole('button',{name:'적용'}).click();
 await page.locator('.tax-status[data-tone=warn]').waitFor();assert.match(await page.locator('.tax-status').textContent(),/직접 입력한 번호를 유지/);
 await panel.getByRole('button',{name:'번호 보기 가상 알선'}).first().click();
 assert.match(await panel.textContent(),new RegExp(entered));assert.doesNotMatch(await panel.textContent(),/900202-1000002/);
 await page.evaluate(()=>{__state.delay=20;});
 // Reload with temporary inputs asks; cancel keeps them, accept clears and reads again.
 const loads=await page.evaluate(()=>__state.loads);
 await page.evaluate(()=>{__state.answer=false;});await page.getByRole('button',{name:'다시 불러오기'}).click();await page.waitForTimeout(100);
 assert.equal(await page.evaluate(()=>__state.loads),loads);assert.match(await page.evaluate(()=>__state.confirms.at(-1).title),/다시 불러올까요/);
 assert.match(await panel.textContent(),new RegExp(entered));
 await page.evaluate(()=>{__state.answer=true;});await page.getByRole('button',{name:'다시 불러오기'}).click();
 await page.waitForFunction(n=>__state.loads===n+1,loads);await page.locator('#snote-tax-materials[aria-busy=false]').waitFor();
 assert.doesNotMatch(await panel.textContent(),/\*{6}|900909/,'reload starts without supplements or numbers');
 assert.equal(await page.evaluate(()=>SnoteTaxMaterials.beforeLeave()),true);
}
async function lifetime(page){
 // Give the screen one temporary supplement first.
 await page.locator('#tax-panel .tax-row',{hasText:'11가1111'}).getByRole('button',{name:'11가1111 보완'}).click();
 const dialog=page.locator('.tax-dialog[open]');await dialog.getByLabel('공급자명').fill('가상 임시');await dialog.getByRole('button',{name:'적용'}).click();
 // Leaving with temporary inputs asks first; cancelling keeps them.
 await page.evaluate(()=>{__state.answer=false;});
 assert.equal(await page.evaluate(()=>SnoteTaxMaterials.beforeLeave()),false);
 assert.match(await page.evaluate(()=>__state.confirms.at(-1).title),/나갈까요/);
 // A company or account change drops the screen and everything it held.
 await page.evaluate(()=>{__state.key='k2';});
 await page.locator(T).waitFor({state:'detached'});
 assert.equal(await page.evaluate(()=>SnoteTaxMaterials.beforeLeave()),true);
 await page.evaluate(()=>{__state.answer=true;SnoteTaxMaterials.mount(document.getElementById('alt-content'),{bridge:snoteAccountantBusinessBridge,confirm:__confirm});});
 await page.locator(T+'[aria-busy=false] .tax-card').first().waitFor();
 await page.getByRole('tab',{name:'인건비 (3.3%)'}).click();
 assert.doesNotMatch(await page.locator('#tax-panel').textContent(),/\*{6}/,'a fresh mount starts without numbers');
 assert.equal(await page.evaluate(()=>SnoteTaxMaterials.beforeLeave()),true,'nothing temporary means no question');
 // A reveal that finishes after the context changes is discarded.
 await page.locator('.tax-seg[data-mode=month]').click();await page.getByRole('combobox',{name:'연도'}).selectOption('2026');await page.getByRole('combobox',{name:'기간'}).selectOption('3');
 await page.locator('#tax-panel .tax-row',{hasText:'가상 알선'}).getByRole('button',{name:'저장 번호 불러오기'}).click();
 await page.evaluate(()=>{__state.key='k3';});await page.waitForTimeout(400);
 assert.equal(await page.locator(T).count(),0);await noLeak(page,[NO_BROKER]);
}

async function layout(page,width){
 for(const tab of ['매입세액공제','차량별 지출','인건비 (3.3%)']){
  await page.getByRole('tab',{name:tab}).click();if(tab.startsWith('인건비')){await page.locator('.tax-seg[data-mode=month]').click();await page.getByRole('combobox',{name:'기간'}).selectOption('3');}
  await page.screenshot({path:path.join(os.tmpdir(),`snote-v2389-tax-${width}-${tab.slice(0,3)}.png`),fullPage:true});
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
  assert(overflow<=1,`${width}px ${tab} must not scroll sideways (${overflow}px)`);
  if(width<=560){const tiny=await page.evaluate(()=>[...document.querySelectorAll('#snote-tax-materials *')].filter(e=>e.childNodes.length&&[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())&&e.getClientRects().length&&parseFloat(getComputedStyle(e).fontSize)<12).map(e=>e.className+':'+getComputedStyle(e).fontSize));assert.deepEqual(tiny,[],`${width}px ${tab} keeps text at 12px or larger`);}
 }
 const small=await page.locator('#tax-panel button:visible').evaluateAll(list=>list.filter(b=>{const r=b.getBoundingClientRect();return r.height<32;}).map(b=>b.textContent));
 assert.deepEqual(small,[],'buttons stay comfortably tappable');
 
}

(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||process.env.CHROME_PATH||undefined});
 try{
  {const {context,page,errors}=await open(browser,1440);await purchase(page);pass('1440 purchase: acquisition dating, duplicate exclusion, required-field supplement, review gate, masked number, confirmed export rows');
   await expense(page);pass('1440 expense: per-vehicle grouping, undated spending kept unconfirmed, proof states, export rows');
   await payroll(page);pass('1440 payroll: merge only by number, on-demand masked broker reveal, dealer-wide number, number correction, manual add/exclude, export rows');
   await payrollMonths(page);pass('1440 payroll month: a moved payment follows its new month and half-year view');
   assert.deepEqual(errors,[]);await context.close();}
  {const {context,page,errors}=await open(browser,1440);await lateReveal(page);pass('1440 typed number beats a late stored-number response; reload asks, then clears and reads again');assert.deepEqual(errors,[]);await context.close();}
  {const {context,page,errors}=await open(browser,1440);
   await lifetime(page);pass('1440 lifetime: leave confirmation, context change wipes inputs and late reveals');
   assert.deepEqual(errors,[]);await context.close();}
  for(const width of [1440,390,320]){const {context,page,errors}=await open(browser,width);await layout(page,width);assert.deepEqual(errors,[]);await context.close();pass(width+' layout: no sideways scroll, tappable buttons');}
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
