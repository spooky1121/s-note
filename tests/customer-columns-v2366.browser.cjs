'use strict';
// v2.366 고객 관리: same controls in both columns — one list/card toggle icon, heading sort, no
// sort drop-down or direction arrow. Synthetic data only (customer-split-layout fixture).
const assert=require('node:assert/strict');
const{chromium}=require('./encar/node_modules/playwright'),{setBrowser}=require('./encar/browser-smoke.cjs');
const{boot,done}=require('./customer-split-layout-v2336.browser.cjs');
const P='.snote-customer-column-purchase',S='.snote-customer-column-sales';
async function ready(p){await p.locator('.pcf-table tbody tr').first().waitFor();await p.locator('#snote-customer-rows tr').first().waitFor();await p.waitForTimeout(200);}
const view=(p,sel)=>p.locator(sel+' [data-customer-view]').first().getAttribute('data-customer-view');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});setBrowser(browser);const results=[];
 try{
  for(const width of[1440,1280,1200,760,390]){
   const f=await boot(width),p=f.page;await ready(p);
   const ui=await p.evaluate(()=>{const visible=e=>!!e&&getComputedStyle(e).display!=='none'&&e.getClientRects().length>0;const q=s=>[...document.querySelectorAll('#snote-customer-columns '+s)];
    return{dropdowns:q('select').filter(visible).length,direction:q('.pcf-direction,[data-sort-direction]').filter(visible).length,dirInfo:q('.pcf-direction,[data-sort-direction]').filter(visible).map(e=>e.outerHTML.slice(0,200)+' parent='+e.parentElement.className),oldToggles:q('[data-purchase-customer-view],[data-customer-view-choice]').filter(visible).length,toggles:q('.snote-customer-view-one').filter(visible).length,
     searchHeights:q('.pcf-search input,.snote-customer-search label.search').map(e=>Math.round(e.getBoundingClientRect().height)),searchFill:q('.pcf-search input,.snote-customer-search label.search').map(e=>getComputedStyle(e).backgroundColor),
     titles:q('#purchase-confirmation-customers-title,#snote-sales-customers-title').map(e=>getComputedStyle(e).fontSize),overflow:document.documentElement.scrollWidth>innerWidth};});
   assert.equal(ui.dropdowns,0,'No sort drop-down');assert.equal(ui.direction,0,'No direction arrow '+JSON.stringify(ui.dirInfo));assert.equal(ui.oldToggles,0,'Two-button switch hidden');assert.equal(ui.toggles,2,'One toggle icon per column');
   assert.equal(new Set(ui.searchHeights).size,1,JSON.stringify(ui));assert.equal(new Set(ui.searchFill).size,1,JSON.stringify(ui));assert.equal(new Set(ui.titles).size,1,JSON.stringify(ui));assert(!ui.overflow,'no page overflow');
   for(const col of[P,S]){
    const one=p.locator(col+' .snote-customer-view-one');
    assert.equal(await view(p,col),'list');assert.match(await one.getAttribute('aria-label'),/카드 보기$/);
    await one.click();await p.waitForTimeout(250);assert.equal(await view(p,col),'cards');assert.match(await one.getAttribute('aria-label'),/목록 보기$/);
    await one.click();await p.waitForTimeout(250);assert.equal(await view(p,col),'list');
   }
   results.push(width+': one toggle icon per column switches list/cards; drop-down and arrow gone; same search and title style');
   // fix1: tables fit their columns and the action cell never covers the previous cell.
   const fit=await p.evaluate(()=>[...document.querySelectorAll('#snote-customer-columns [data-customer-view="list"] :is(.pcf-table,.zc72-customers table)')].filter(t=>t.tHead&&t.tHead.getClientRects().length).map(t=>{const w=t.parentElement.getBoundingClientRect(),r=t.getBoundingClientRect(),row=t.tBodies[0].rows[0],c=row?[...row.cells]:[];const last=c[c.length-1]?.getBoundingClientRect(),prev=c[c.length-2]?.getBoundingClientRect();return{fits:r.width<=w.width+1&&r.right<=w.right+1,clear:!last||!prev||last.left>=prev.right-1};}));
   for(const t of fit){assert(t.fits,width+' table fits '+JSON.stringify(fit));assert(t.clear,width+' actions do not cover '+JSON.stringify(fit));}
   // fix2: very long company names / addresses wrap inside their cell; the table still fits, the
   // action cell is not sticky and never covers the previous cell; plate and amount stay on one line.
   if(width>=1200){
    await p.evaluate(()=>{document.querySelector('.pcf-table tbody tr td:first-child strong').textContent='주식회사한국자동차판매센터금융서비스영업점';const c=document.querySelector('#snote-customer-rows tr').cells;c[1].querySelector('b').textContent='주식회사한국자동차판매센터금융서비스영업점';c[3].lastChild.textContent='경기도성남시분당구판교역로이백삼십오에이치스퀘어엔동칠층';});
    const long=await p.evaluate(()=>[...document.querySelectorAll('#snote-customer-columns [data-customer-view="list"] :is(.pcf-table,.zc72-customers table)')].map(t=>{const w=t.parentElement.getBoundingClientRect(),r=t.getBoundingClientRect(),c=[...t.tBodies[0].rows[0].cells],last=c[c.length-1],prev=c[c.length-2];
     const oneLine=e=>{const range=document.createRange();range.selectNodeContents(e);return range.getClientRects().length<=1;};
     return{fits:r.right<=w.right+1,clear:last.getBoundingClientRect().left>=prev.getBoundingClientRect().right-1,position:getComputedStyle(last).position,codes:t.classList.contains('pcf-table')?[oneLine(c[1]),oneLine(c[2])]:[...c[0].querySelectorAll('small'),...c[1].querySelectorAll('small')].map(oneLine)};}));
    for(const t of long){assert(t.fits&&t.clear,width+' long names '+JSON.stringify(long));assert.equal(t.position,'static');assert(t.codes.every(Boolean),width+' plates/amounts/phones on one line '+JSON.stringify(long));}
    results.push(width+': long company names and addresses wrap in their cells; table fits, codes on one line');
   }
   // fix1: a sort row appears only where headings are hidden — never both.
   const sortUi=await p.evaluate(()=>[...document.querySelectorAll('#snote-customer-columns .snote-customer-column-purchase,#snote-customer-columns .snote-customer-column-sales')].map(c=>{const head=c.querySelector('thead'),chips=c.querySelector('.snote-customer-sort-chips');return{head:!!head&&head.getClientRects().length>0,chips:!!chips&&!chips.hidden&&chips.getClientRects().length>0,count:chips?chips.children.length:0};}));
   for(const u of sortUi){assert.notEqual(u.head,u.chips,width+' exactly one sort control '+JSON.stringify(sortUi));if(u.chips)assert(u.count>=4);}
   if(width<=760){const sizes=await p.locator('.snote-customer-view-one').evaluateAll(b=>b.map(e=>[e.getBoundingClientRect().width,e.getBoundingClientRect().height]));for(const[w,h]of sizes)assert(w>=44&&h>=44,'44px toggle '+JSON.stringify(sizes));}
   if(width===390){
    const names=()=>p.locator('.pcf-table tbody tr td:first-child strong').allInnerTexts();
    const chip=p.locator('.snote-customer-column-purchase .snote-customer-sort-chip',{hasText:'매매금액'});
    await chip.click();await p.waitForTimeout(200);assert.equal(await chip.getAttribute('aria-pressed'),'true');const asc=await names();
    await chip.click();await p.waitForTimeout(200);assert.equal(await chip.locator('.snote-sort-arrow').innerText(),'↓');assert.deepEqual(await names(),[...asc].reverse(),'Phone chip reverses on second tap');
    const salesChip=p.locator('.snote-customer-column-sales .snote-customer-sort-chip',{hasText:'고객'});
    const first=()=>p.locator('#snote-customer-rows tr').first().locator('[data-customer-car]').getAttribute('data-customer-car');
    await salesChip.click();await p.waitForTimeout(200);assert.equal(await salesChip.getAttribute('aria-pressed'),'true');const a=await first();
    await salesChip.click();await p.waitForTimeout(200);assert.equal(await salesChip.locator('.snote-sort-arrow').innerText(),'↓');assert.notEqual(await first(),a,'Sales chip reverses');
    results.push('390: sort chips sort both columns by real taps, second tap reverses');
   }
   if(width===1440){await p.locator('.snote-customer-column-sales .snote-customer-view-one').click();await p.waitForTimeout(250);
    assert.equal(await p.locator('.snote-customer-column-sales .snote-customer-sort-chips').isVisible(),true,'Card view shows the sort row');
    await p.locator('.snote-customer-column-sales .snote-customer-view-one').click();await p.waitForTimeout(250);
    assert.equal(await p.locator('.snote-customer-column-sales .snote-customer-sort-chips').isVisible(),false,'List view with headings hides it');}
   if(width===1440){
    const names=()=>p.locator('.pcf-table tbody tr td:first-child strong').allInnerTexts();
    const amount=p.locator('.pcf-table thead th').nth(2).locator('.snote-sort-header');
    await amount.click();await p.waitForTimeout(200);
    assert.equal(await p.locator('.pcf-table thead th').nth(2).getAttribute('aria-sort'),'ascending');const asc=await names();
    await amount.click();await p.waitForTimeout(200);
    assert.equal(await p.locator('.pcf-table thead th').nth(2).getAttribute('aria-sort'),'descending');const desc=await names();
    assert.deepEqual(desc,[...asc].reverse(),'Second click reverses');
    assert.equal(await p.locator('.pcf-customer-sort select').inputValue(),'amountWon','Drives the original sort');
    assert.equal(await p.locator('.pcf-table thead th').last().innerText(),'관리');
    const sales=p.locator('.zc72-customers thead th').nth(1).locator('.snote-sort-header');await sales.click();await p.waitForTimeout(200);
    assert.equal(await p.locator('.zc72-customers thead th').nth(1).getAttribute('aria-sort'),'ascending');
    const fit=await p.evaluate(()=>{const t=document.querySelector('.zc72-customers table'),w=t.parentElement;return t.getBoundingClientRect().width<=w.getBoundingClientRect().width+1;});assert(fit,'Sales table fits its column');
    results.push('purchase and sales headings sort (click again reverses); action heading 관리; sales table fits');
   }
   await done(f);
  }
  console.log(results.map(r=>'ok - '+r).join('\n'));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
