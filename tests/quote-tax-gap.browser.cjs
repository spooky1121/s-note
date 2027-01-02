'use strict';
// Synthetic quote only. The notice is for the person editing. It must not
// reach the printed page, the shared image, any total or the next quote.
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {createRequire}=require('node:module');
const smoke=require.resolve('./encar/browser-smoke.cjs');
const {chromium}=createRequire(smoke)('playwright');
const {fixture,setBrowser,finish}=require(smoke);
async function check(width){
  const f=await fixture(width,[{id:'encar-car-1',model:'합성 검증 차량',plate:'12가3456',year:2026,status:'판매중',km:'10,000',buy:1500,sell:2000,
    purchaseAt:'2026-12-30',costs:{performanceInspection:0}}],{lookupUnavailable:true,paymentAccountsRegistered:true});
  const p=f.page,notice=p.locator('#quote-ev-fee-warning'),toggle=p.locator('#quote-transfer-details summary');
  const totals=()=>p.evaluate(()=>['acquisition','bond'].map(k=>document.getElementById('quote-'+k).value).concat(
    ['transfer-subtotal','grand-total','bank-transfer'].map(k=>document.getElementById('quote-'+k).textContent)));
  const set=async values=>{await toggle.click();for(const [k,v] of Object.entries(values)){const e=p.locator('#quote-transfer-'+k);
    if(typeof v==='boolean')await e.setChecked(v);else if(await e.evaluate(x=>x.tagName==='SELECT'))await e.selectOption(v);else await e.fill(String(v));}await toggle.click();};
  const open=async()=>{await p.locator('#vehicle-overlay.open .quote-launch').click();await p.locator('#quote-overlay.open').waitFor();
    await p.waitForFunction(()=>window.SnoteQuoteTransferUI?.snapshot()?.versions?.eco&&document.querySelector('#quote-transfer-regions option'));};
  try{
    await open();
    const plain=await totals();
    assert.equal(await notice.isVisible(),false);
    await set({category:'truck',use:'private',technology:'ordinary',acquiredOn:'2027-01-02',transferDate:'2027-01-03',standardWon:1000000,standardConfirmed:true});
    assert.deepEqual(await totals(),plain);
    assert.equal(await notice.innerText(),'등록 기준 취득세는 1,000,000원으로 견적의 1,400,000원보다 400,000원 적습니다. 원인: 비영업용 화물 세율 5%. 고객에게 안내하기 전에 확인하세요.');
    await set({category:'lightPassenger',standardConfirmed:true});
    assert.match(await notice.innerText(),/600,000원 적습니다.*경차 감면은 포함하지 않았습니다/);
    await set({category:'passenger',technology:'BEV',fuel:'전기',cc:0,make:'테슬라',name:'Model 3 Long Range',efficiency:'5.6',voltage:360,capacity:236,
      rangeKm:528,drive:'4륜구동(상시)',tires:'235/45R18',standardWon:30000000,standardConfirmed:true});
    const electric=await totals();
    assert.equal(electric[0],'500,000');
    assert.equal(await notice.innerText(),'등록 기준 취득세는 1,200,000원으로 견적의 500,000원보다 700,000원 많습니다 (전기차 감면 후 기준). 원인: 매매가보다 높은 시가표준액 30,000,000원. 고객에게 안내하기 전에 확인하세요.');
    assert.equal(await notice.getAttribute('data-html2canvas-ignore'),'true');
    const room=await p.evaluate(()=>{const r=s=>document.querySelector('#quote-paper '+s).getBoundingClientRect();return r('.q8-bottom').top-r('.q8-bank-section').bottom;});
    assert.ok(room>=-1,'Notice overlaps the footer '+room);
    await p.locator('#quote-paper').evaluate(e=>e.classList.add('snote-image-capture-root'));
    assert.equal(await notice.isVisible(),false);
    await p.locator('#quote-paper').evaluate(e=>e.classList.remove('snote-image-capture-root'));
    await p.evaluate(()=>{window.print=()=>{window.__printed=true;};});
    await p.locator('#quote-overlay [data-document-print]').click();await p.waitForFunction(()=>window.__printed);
    await p.emulateMedia({media:'print'});
    assert.equal(await notice.isVisible(),false);
    const pdf=await p.pdf({format:'A4',preferCSSPageSize:true,printBackground:true});
    assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,1);
    const text=execFileSync('pdftotext',['-layout','-','-'],{input:pdf,encoding:'utf8'}).replace(/\s/g,'');
    assert.doesNotMatch(text,/등록기준|700,000|시가표준액/);assert.match(text,/500,000/);
    await p.emulateMedia({media:'screen'});
    assert.deepEqual(await totals(),electric);
    // Typing the same relief by hand keeps the same comparison.
    await p.locator('#quote-fee-label').fill('전기차 감면');await p.locator('#quote-fee-label').press('Enter');
    assert.match(await notice.innerText(),/감면액이 비어/);assert.doesNotMatch(await notice.innerText(),/등록 기준/);
    await p.locator('#quote-fee').fill('900000');
    assert.match(await notice.innerText(),/700,000원 많습니다/);
    assert.equal((await totals())[3],electric[3]);
    await p.locator('#quote-fee').fill('');await p.locator('#quote-fee-label').fill('수수료');await p.locator('#quote-fee-label').press('Enter');
    await p.locator('#quote-acquisition').fill('0');
    assert.equal(await notice.isVisible(),false);
    assert.equal((await totals())[0],'0');
    await p.locator('#quote-acquisition').locator('xpath=../..').locator('.snote-quote-estimate-reset').click();
    assert.match(await notice.innerText(),/700,000원 많습니다/);
    await p.locator('#quote-overlay .quote-close').click();await p.locator('#vehicle-overlay.open').waitFor();
    await open();
    assert.deepEqual(await totals(),plain);assert.equal(await notice.isVisible(),false);
    assert.equal(await p.evaluate(()=>__encarFixtureWrites.length),0);
    console.log('PASS quote tax difference notice',width);
  }finally{await finish(f);}
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',
    args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking','--no-proxy-server']});
  setBrowser({newContext:o=>browser.newContext({...o,offline:true,serviceWorkers:'block',hasTouch:o.viewport?.width===390})});
  try{await check(1366);await check(390);}finally{await browser.close();}
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
