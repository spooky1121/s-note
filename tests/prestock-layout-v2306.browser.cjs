'use strict';
// Shipped app and snapshot readers; every company, ledger, and HTTP reply is synthetic.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const{chromium}=require('./encar/node_modules/playwright');
const{fixture,setBrowser,finish}=require('./encar/browser-smoke.cjs');
const{setup:setupCompany}=require('./company-purchase.browser.cjs');
const{hydrateFinance}=require('./finance-ledger-fixture.cjs');
const OUT=process.env.PRESTOCK_LAYOUT_ARTIFACT_DIR||'/workspace/work/vehicle-year-v2306/prestock-layout';
fs.mkdirSync(OUT,{recursive:true});
const row=(id,n,repaid=false)=>({id,date:'2026-11-'+String(n).padStart(2,'0'),model:'합성 선재고 '+id,plate:'71가'+String(1000+n),dealer:'검증 담당자',amount:10000+n,repaid,extra:{preserve:id}});
const unpaid=Array.from({length:17},(_,n)=>row('ps-unpaid-'+String(n+1).padStart(2,'0'),n+6));
// Same-day input order and a partially repaid row retain the existing ledger semantics.
unpaid[2].date=unpaid[1].date;
unpaid[1].repaidAmount=500;unpaid[1].extra.partial=true;
const paid=Array.from({length:5},(_,n)=>row('ps-paid-'+String(n+1).padStart(2,'0'),n+1,true));
const ledger=[...paid,...unpaid];
const limits=[['검증 금융',10000000,0],{_snote203_meta:{prestock:{total:100000000,bank:'가상 은행',account:'SYNTHETIC-ACCOUNT',holder:'가상 상사'}}}];
async function boot(width,rows=ledger){
 const f=await fixture(width),p=f.page;await setupCompany(p);
 await p.evaluate(()=>{const S=__encarFixtureState;S.members.find(member=>member.user_id===S.user.id).role='accountant';currentUser={...currentUser,role:'accountant'};buildMenus();});
 await hydrateFinance(f,[],limits,rows);
 await p.evaluate(()=>{closeDashboardGate();navigate('prestock');SnoteListSort.reset('prestock');refreshPrestockDisplay();window.__layoutInitial=JSON.stringify(__financeScope.rows.find(row=>row.dataset==='prestock').payload);});
 await p.locator('#ps-entry-form').waitFor();await p.locator('.snote-prestock-ledger').waitFor();
 await p.waitForFunction(()=>window.SnoteRouteTransition?.pending()!==true);return f;
}
async function ids(p){
 const result=await p.evaluate(()=>({desktop:[...document.querySelectorAll('#ps-tbody > tr[data-prestock-row]')].map(row=>row.dataset.prestockRow),mobile:[...document.querySelectorAll('#ps-mobile-list > [data-prestock-row]')].map(row=>row.dataset.prestockRow)}));
 assert.deepEqual(result.desktop,result.mobile,'Desktop and mobile must show the same page');return result.desktop;
}
async function nextPage(p,delta){
 await p.getByRole('button',{name:delta>0?'선재고 다음 페이지':'선재고 이전 페이지',exact:true}).click();
}
async function unchanged(p){
 const result=await p.evaluate(()=>({same:__layoutInitial===JSON.stringify(__financeScope.rows.find(row=>row.dataset==='prestock').payload),writes:__financeScope.writes.length}));
 assert.deepEqual(result,{same:true,writes:0},'Ordering and pagination never rewrite financial rows or metadata');
}
async function geometry(p,width){
 const result=await p.evaluate(()=>{const entry=document.querySelector('.snote-prestock-entry').getBoundingClientRect(),ledger=document.querySelector('.snote-prestock-ledger').getBoundingClientRect();return{entry:{x:entry.x,y:entry.y,width:entry.width,bottom:entry.bottom},ledger:{x:ledger.x,y:ledger.y,width:ledger.width,bottom:ledger.bottom},overflow:document.documentElement.scrollWidth>innerWidth};});
 assert.equal(result.overflow,false,width+'px viewport has no document overflow');
 if(width===1440){assert(Math.abs(result.entry.y-result.ledger.y)<2,'Desktop panels align at their top');assert(Math.abs(result.ledger.width/result.entry.width-2)<0.08,'Desktop ledger is twice the entry panel width');assert(result.ledger.x>result.entry.x+result.entry.width,'Desktop panels are side by side');}
 else{assert(result.ledger.y>=result.entry.bottom,'Narrow panels stack');assert(Math.abs(result.entry.width-result.ledger.width)<2,'Stacked panels have matching width');}
 await p.screenshot({path:path.join(OUT,'prestock-'+width+'.png'),fullPage:true});
 return result;
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});setBrowser(browser);
 try{
  for(const width of[1440,390,320]){
   const f=await boot(width),p=f.page;
   try{
    const first=unpaid.slice(0,15).map(row=>row.id),second=[...unpaid.slice(15),...paid].map(row=>row.id);
    assert.deepEqual(await ids(p),first,'First 15 slots prioritize unpaid rows');
    assert.match(await p.locator('#ps-list-controls .ps-list-count').innerText(),/총 22건 · 1–15건 표시/);
    assert.equal(await p.getByRole('button',{name:'선재고 이전 페이지',exact:true}).isDisabled(),true);
    assert((await ids(p)).includes('ps-unpaid-12'),'An unpaid row beyond the original first 15 displaces an earlier completed row');
    assert((await ids(p)).includes('ps-unpaid-02'),'A partially repaid, still-unpaid row stays in the priority group');
    const sums=await p.evaluate(()=>({total:prestockSums().total,repaid:prestockSums().repaid,balance:prestockSums().balance,rows:prestockAllRows().length}));
    const total=unpaid.reduce((sum,row)=>sum+row.amount,0);assert.deepEqual(sums,{total,repaid:paid.length,balance:100000000-total,rows:ledger.length});
    await geometry(p,width);
    await nextPage(p,1);assert.deepEqual(await ids(p),second,'Remaining unpaid precede completed rows on page 2');
    assert.match(await p.locator('#ps-list-controls .ps-list-count').innerText(),/총 22건 · 16–22건 표시/);
    assert.equal(await p.getByRole('button',{name:'선재고 다음 페이지',exact:true}).isDisabled(),true);
    await nextPage(p,-1);assert.deepEqual(await ids(p),first);await unchanged(p);
    if(width===1440){
     // The selected header sort remains effective inside each repayment group.
     const sort=p.locator('#ps-scroll thead th').last().locator('button');await sort.click();await sort.click();
     assert.deepEqual(await ids(p),[...unpaid].sort((a,b)=>b.amount-a.amount).slice(0,15).map(row=>row.id));
     await nextPage(p,1);assert.deepEqual(await ids(p),[...unpaid].sort((a,b)=>b.amount-a.amount).slice(15).concat([...paid].sort((a,b)=>b.amount-a.amount)).map(row=>row.id));
     await unchanged(p);
     const fences=await p.evaluate(()=>{const S=__encarFixtureState,company=S.company,member=S.members.find(row=>row.user_id===S.user.id),role=currentUser.role,memberRole=member.role;
      S.company={id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'};const foreign=snotePrestockLedgerBridge.rows()===null&&prestockAllRows().length===0;
      S.company=company;member.role='dealer';currentUser.role='dealer';const dealer=snotePrestockLedgerBridge.rows()===null&&prestockAllRows().length===0;
      member.role=memberRole;currentUser.role=role;return{foreign,dealer};});
     assert.deepEqual(fences,{foreign:true,dealer:true},'Grouping preserves company and role access fences');
    }
    await finish(f);console.log('PASS '+width+'px 1:2/stacked layout, no overflow, 15-row unpaid-first pagination, stable ties/partial repayment, unchanged totals/metadata'+(width===1440?', selected sort and company/role scope':''));
   }catch(error){await p.screenshot({path:path.join(OUT,'failure-'+width+'.png'),fullPage:true}).catch(()=>{});await f.context.close().catch(()=>{});throw error;}
  }
  // Completed records fill free page slots and remain available on subsequent pages.
  for(const unpaidCount of[0,3]){
   const completed=Array.from({length:18},(_,n)=>row('ps-completed-'+String(n+1).padStart(2,'0'),n+1,true));
   const pending=Array.from({length:unpaidCount},(_,n)=>row('ps-pending-'+(n+1),n+20));
   const f=await boot(1440,[...completed,...pending]),p=f.page;
   try{
    const ordered=[...pending,...completed].map(row=>row.id);assert.deepEqual(await ids(p),ordered.slice(0,15));
    await nextPage(p,1);assert.deepEqual(await ids(p),ordered.slice(15));await unchanged(p);
    assert.equal((await p.evaluate(()=>prestockAllRows().length)),ordered.length);
    await finish(f);console.log('PASS '+unpaidCount+' unpaid rows: completed records fill the remaining 15-row page slots and all later records are retained');
   }catch(error){await f.context.close().catch(()=>{});throw error;}
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error.stack||error.message);process.exitCode=1;});
