'use strict';
// Synthetic quotes only. Check the screen and native A4 output without saving the PDF.
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {createRequire} = require('node:module');
const smoke = require.resolve('./encar/browser-smoke.cjs');
const {chromium} = createRequire(smoke)('playwright');
const {fixture, setBrowser, finish} = require(smoke);

async function check(width) {
  const car = {id:'encar-car-1',model:'합성 검증 차량',plate:'12가3456',year:2026,status:'판매중',
    km:'10,000',buy:3000,sell:4000,purchaseAt:'2026-12-30',costs:{performanceInspection:0}};
  const f = await fixture(width,[car],{lookupUnavailable:true,paymentAccountsRegistered:true});
  const p = f.page;
  const field = name => p.locator('#quote-'+name);
  const warning = p.locator('#quote-paper .q8-cost-section #quote-ev-fee-warning');
  async function open() {
    await p.locator('#vehicle-overlay.open .quote-launch').click();
    await p.locator('#quote-overlay.open').waitFor();
    await p.waitForFunction(() => window.SnoteQuoteTransferUI?.snapshot()?.versions?.eco);
    assert.equal(await warning.count(),1);
    assert.equal(await warning.textContent(),'');
    assert.equal(await warning.isVisible(),false);
  }
  async function label(key,text) {
    await field(key+'-label').fill(text);
    await field(key+'-label').press('Enter');
  }
  async function amounts(tax,adjustment) {
    const fmt = value => value.toLocaleString('ko-KR');
    const subtotal = tax+444000+440000+adjustment;
    assert.equal(await field('acquisition').inputValue(),fmt(tax));
    assert.equal(await field('bond').inputValue(),'444,000');
    assert.equal(await field('transfer-subtotal').textContent(),fmt(subtotal));
    assert.equal(await field('bank-transfer').textContent(),fmt(subtotal));
    assert.equal(await field('grand-total').textContent(),fmt(40000000+subtotal));
  }
  try {
    await open();
    await amounts(2800000,0);
    await label('fee','전기차 감면');
    assert.equal(await warning.isVisible(),true);
    assert.match(await warning.textContent(),/감면액이 비어/);
    await field('fee').fill('-');
    assert.match(await warning.textContent(),/감면액이 비어/);
    await field('fee').fill('0');
    assert.equal(await warning.isVisible(),false);
    await field('fee').fill('900000');
    assert.equal(await field('fee').inputValue(),'-900,000');
    assert.equal(await warning.isVisible(),false);
    await amounts(2800000,-900000);

    await field('acquisition').fill('1900000');
    assert.match(await warning.textContent(),/직접 입력한 취득세/);
    await amounts(1900000,-900000);
    await field('acquisition').fill('0');
    assert.match(await warning.textContent(),/직접 입력한 취득세/);
    await amounts(0,-900000);
    const restore = field('acquisition').locator('xpath=../..').locator('.snote-quote-estimate-reset');
    await restore.click();
    assert.equal(await warning.isVisible(),false);
    await amounts(2800000,-900000);

    await label('stamp','할인');
    await field('stamp').fill('10000');
    assert.equal(await field('stamp').inputValue(),'-10,000');
    assert.equal(await warning.isVisible(),false);
    await amounts(2800000,-910000);
    await label('stamp','ＥＶ 취득세 감면 금액');
    assert.match(await warning.textContent(),/중복 항목/);
    await field('stamp').fill('');
    assert.match(await warning.textContent(),/비어/);
    assert.doesNotMatch(await warning.textContent(),/중복/);
    await field('stamp').fill('900000');
    assert.match(await warning.textContent(),/중복 항목/);
    await amounts(2800000,-1800000);
    await field('acquisition').fill('1900000');
    await label('platefee','전기자동차 취득세 감면액');
    const notes = await warning.textContent();
    for(const text of ['감면액이 비어','중복 항목','직접 입력한 취득세']) assert.ok(notes.includes(text));
    assert.equal(await warning.isVisible(),true);
    assert.equal(await warning.getAttribute('data-html2canvas-ignore'),'true');
    await amounts(1900000,-1800000);
    assert.ok(await field('paper').evaluate(paper => {
      const rect = name => paper.querySelector(name).getBoundingClientRect();
      return rect('.q8-bank-section').bottom <= rect('.q8-bottom').top+1 &&
        rect('.q8-bottom').bottom <= paper.getBoundingClientRect().bottom+1;
    }),'Screen warning must leave room for payment details and footer');

    await p.evaluate(() => {window.print = () => {window.__manualPrinted=true;};});
    await p.locator('#quote-overlay [data-document-print]').click();
    await p.waitForFunction(() => window.__manualPrinted);
    await p.emulateMedia({media:'print'});
    assert.equal(await warning.isVisible(),false);
    const pdf = await p.pdf({format:'A4',preferCSSPageSize:true,printBackground:true});
    assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,1);
    const text = execFileSync('pdftotext',['-layout','-','-'],{input:pdf,encoding:'utf8'}).replace(/\s/g,'');
    assert.doesNotMatch(text,/중복항목|감면액이비어|직접입력한취득세/);
    assert.match(text,/전기차감면/);
    assert.match(text,/40,984,000/);
    await p.emulateMedia({media:'screen'});
    assert.equal(await warning.isVisible(),true);
    await p.locator('#quote-overlay .quote-close').click();
    await open();
    await amounts(2800000,0);
    assert.equal(await p.evaluate(()=>__encarFixtureWrites.length),0);
    console.log('PASS quote manual EV warnings, unchanged amounts, one clean A4, reset',width);
  } finally {await finish(f);}
}

(async()=>{
  const browser = await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking','--disable-component-update','--no-proxy-server']});
  setBrowser({newContext:options=>browser.newContext({...options,offline:true,serviceWorkers:'block',acceptDownloads:false,hasTouch:options.viewport?.width===390})});
  try {await check(1366);await check(390);}
  finally {await browser.close();}
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
