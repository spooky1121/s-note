'use strict';
// Isolated, offline module harness. No backend, credentials or real dealer data.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { chromium } = require('./encar/node_modules/playwright');
const ROOT = path.resolve(__dirname, '..');
const OUT = process.env.SNOTE_RATE_UI_OUTPUT || '/workspace/work/monthly-summary-v2344/rates-ui';
fs.mkdirSync(OUT, { recursive: true });
const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222', INACTIVE = '99999999-9999-4999-8999-999999999999';
const files = ['assets/monthly-workbook-rate-settings.js', 'assets/monthly-workbook-rate-settings.css', 'tests/monthly-workbook-rate-settings.test.mjs', 'tests/monthly-workbook-rate-settings.browser.cjs'];
const hashes = () => Object.fromEntries(files.map(file => [file, crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, file))).digest('hex')]));
const checks = [];
const parentScript = `
const frame=document.querySelector('iframe');
const scope={key:'company-a:user-a:frame-1',companyId:'company-a',userId:'user-a',canEdit:true,mode:'cloud'};
const base={companyId:scope.companyId,userId:scope.userId,month:'2026-11',version:1,rates:{'${A}':{buyRate:0,sellRate:1000,yardRate:null},'${INACTIVE}':{buyRate:111,sellRate:222,yardRate:333}}};
window.TEST={frame,scope,base,requests:[],autoLoad:true,send(request,data){frame.contentWindow.postMessage({type:'SNOTE_MONTHLY_RATE_RESULT',contextKey:request.contextKey,requestId:request.requestId,month:request.month,...data},location.origin)},load(index=-1,snapshot=this.base){this.send(this.requests.filter(r=>r.type.endsWith('_LOAD')).at(index),{state:'loaded',snapshot})},save(index=-1,overrides={}){const request=this.requests.filter(r=>r.type.endsWith('_SAVE')).at(index);this.send(request,{state:'saved',snapshot:{...this.base,version:request.expectedVersion+1,rates:request.rates,...overrides}})},error(code='NETWORK'){this.send(this.requests.at(-1),{state:'error',code})}};
window.addEventListener('message',event=>{if(event.source!==frame.contentWindow||event.origin!==location.origin)return;const message=event.data;if(!['SNOTE_MONTHLY_RATE_LOAD','SNOTE_MONTHLY_RATE_SAVE'].includes(message?.type))return;TEST.requests.push(message);if(message.type.endsWith('_LOAD')&&TEST.autoLoad)TEST.load()});`;
const childScript = `
window.TEST={scope:{key:'company-a:user-a:frame-1',companyId:'company-a',userId:'user-a',canEdit:true,mode:'cloud'},month:'2026-11',valid:true,callbacks:[],closed:[],errors:[],dealers:[{memberId:'${A}',name:'가상 딜러 <img src=x onerror=alert(1)>'},{memberId:'${B}',name:'두 번째 가상 딜러'}]};
document.querySelector('button').onclick=async()=>{try{const module=await import('/assets/monthly-workbook-rate-settings.js?v=2.344');TEST.handle=await module.openDealerRateSettings({scope:TEST.scope,month:TEST.month,dealers:TEST.dealers,isCurrent:()=>TEST.valid,onSaved:snapshot=>TEST.callbacks.push(snapshot)});TEST.handle.closed.then(result=>TEST.closed.push(result))}catch(error){TEST.errors.push(error.code||error.message)}};`;
let browser;
async function fixture(width = 1440) {
  const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
  const page = await context.newPage(), errors = [], requests = [], external = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.install({ time: new Date('2026-11-01T12:00:00Z') });
  await context.route('**/*', route => {
    const url = new URL(route.request().url()); requests.push(url.pathname);
    if (url.origin !== 'https://rates.test') { external.push(url.href); return route.abort(); }
    if (url.pathname === '/fixture') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><style>body{margin:0}iframe{display:block;width:100%;height:1000px;border:0}</style><iframe src="/child"></iframe><script type="module" src="/parent.js"></script>' });
    if (url.pathname === '/parent.js') return route.fulfill({ contentType: 'application/javascript', body: parentScript });
    if (url.pathname === '/child') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;font-family:system-ui,sans-serif}#open{margin:20px;min-height:40px}</style><button id="open">단가 설정</button><script type="module" src="/child.js"></script>' });
    if (url.pathname === '/child.js') return route.fulfill({ contentType: 'application/javascript', body: childScript });
    if (['/assets/monthly-workbook-rate-settings.js', '/assets/monthly-workbook-rate-settings.css'].includes(url.pathname)) return route.fulfill({ contentType: url.pathname.endsWith('.css') ? 'text/css' : 'application/javascript', body: fs.readFileSync(path.join(ROOT, url.pathname.slice(1))) });
    return route.abort();
  });
  await page.goto('https://rates.test/fixture');
  const frame = page.frames().find(frame => frame.url().endsWith('/child'));
  await frame.waitForFunction(() => !!window.TEST);
  return { context, page, frame, errors, requests, external };
}
async function open(fixture, auto = true) {
  await fixture.page.evaluate(auto => { TEST.autoLoad = auto; }, auto);
  await fixture.frame.locator('#open').click();
  await fixture.frame.locator('dialog[open]').waitFor();
  if (auto) await fixture.frame.waitForFunction(() => TEST.handle?.status === 'ready');
}
function input(f, id = A, field = 'buyRate') { return f.frame.locator('[data-member-id="' + id + '"] [data-field="' + field + '"]'); }
async function submit(f) { await f.frame.locator('.monthly-rate-save').click(); await f.page.waitForTimeout(20); }
async function finish(f, name) {
  assert.deepEqual(f.errors, []); assert.deepEqual(f.external, []);
  checks.push(name); await f.context.close(); console.log('PASS ' + name);
}

(async () => {
  const before = hashes();
  fs.rmSync(path.join(OUT, 'failure.txt'), { force: true });
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' });
  try {
    for (const width of [1440, 320]) {
      const f = await fixture(width);
      assert.equal(f.requests.some(request => request.includes('monthly-workbook-rate-settings')), false, 'Module and CSS must remain unloaded before opening');
      await open(f);
      assert.equal(await input(f).inputValue(), '0');
      assert.equal(await input(f, A, 'yardRate').inputValue(), '');
      assert.equal(await f.frame.locator('dialog img').count(), 0, 'Dealer names use text nodes');
      assert.equal(await f.frame.locator('.monthly-rate-row').count(), 2, 'Inactive records are preserved but not editable');
      assert.match(await f.frame.locator('.monthly-rate-description').textContent(), /마당비는 매도 대수/);
      assert.equal(await f.page.evaluate(() => TEST.requests.filter(r => r.type.endsWith('_SAVE')).length), 0);
      for (const value of ['-1', '1.2', '1,000', '1000000000000']) {
        await input(f).fill(value); await submit(f);
        assert.equal(await input(f).getAttribute('aria-invalid'), 'true');
        assert.equal(await input(f).inputValue(), value);
      }
      assert.equal(await f.page.evaluate(() => TEST.requests.filter(r => r.type.endsWith('_SAVE')).length), 0);
      await input(f).fill('25000'); await input(f, A, 'sellRate').fill(''); await input(f, B, 'yardRate').fill('0');
      assert.equal(await f.frame.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await f.frame.locator('dialog').screenshot({ path: path.join(OUT, 'rates-dialog-' + width + '.png') });
      await submit(f);
      const save = await f.page.evaluate(() => TEST.requests.filter(r => r.type.endsWith('_SAVE')).at(-1));
      assert.equal(save.expectedVersion, 1);
      assert.deepEqual(save.rates[A], { buyRate: 25000, sellRate: null, yardRate: null });
      assert.deepEqual(save.rates[B], { buyRate: null, sellRate: null, yardRate: 0 });
      assert.deepEqual(save.rates[INACTIVE], { buyRate: 111, sellRate: 222, yardRate: 333 });
      assert.equal(await input(f).isDisabled(), true);
      await f.page.evaluate(() => TEST.save());
      await f.frame.locator('dialog').waitFor({ state: 'detached' });
      assert.equal(await f.frame.evaluate(() => TEST.callbacks.length), 1);
      assert.equal(await f.frame.evaluate(() => TEST.closed[0].state), 'saved');
      assert.equal(await f.frame.evaluate(() => TEST.callbacks[0].month), '2026-11');
      await finish(f, width + 'px lazy open, safe names, integer validation, zero/unset and inactive preservation');
    }
    {
      const f = await fixture(); await open(f, false);
      await f.page.waitForFunction(() => TEST.requests.length === 1);
      const valid = await f.page.evaluate(() => TEST.base);
      await f.frame.evaluate(snapshot => { const request = parent.TEST.requests[0]; window.postMessage({ type: 'SNOTE_MONTHLY_RATE_RESULT', contextKey: request.contextKey, requestId: request.requestId, month: request.month, state: 'loaded', snapshot }, location.origin); }, valid);
      await f.page.evaluate(() => { const request = TEST.requests[0]; TEST.send({ ...request, requestId: 'wrong-request' }, { state: 'loaded', snapshot: TEST.base }); TEST.send({ ...request, month: '2026-10' }, { state: 'loaded', snapshot: { ...TEST.base, month: '2026-10' } }); TEST.send({ ...request, contextKey: 'other' }, { state: 'loaded', snapshot: TEST.base }); });
      assert.equal(await input(f).isDisabled(), true);
      await f.page.evaluate(() => TEST.load(-1, { ...TEST.base, companyId: 'other-company' }));
      await f.frame.waitForFunction(() => TEST.handle.status === 'error');
      assert.equal(await input(f).isDisabled(), true);
      await f.frame.locator('.monthly-rate-review').click();
      await f.page.waitForFunction(() => TEST.requests.length === 2);
      await f.page.evaluate(() => TEST.load());
      await f.frame.waitForFunction(() => TEST.handle.status === 'ready');
      assert.equal(await input(f).inputValue(), '0');
      await finish(f, 'source, nonce, context, month and snapshot-company guards with safe load retry');
    }
    {
      const f = await fixture(); await open(f); await input(f).fill('55000'); await submit(f);
      await f.page.evaluate(() => TEST.send(TEST.requests.at(-1), { state: 'conflict', code: 'CONFLICT' }));
      await f.frame.waitForFunction(() => TEST.handle.status === 'conflict');
      assert.equal(await input(f).inputValue(), '55000');
      assert.equal(await f.frame.locator('.monthly-rate-save').isDisabled(), true);
      assert.equal(await f.page.evaluate(() => TEST.requests.filter(r => r.type.endsWith('_SAVE')).length), 1);
      await f.page.evaluate(() => { TEST.autoLoad = false; });
      await f.frame.locator('.monthly-rate-review').click();
      await f.page.waitForFunction(() => TEST.requests.at(-1).type.endsWith('_LOAD'));
      await f.page.evaluate(() => TEST.load(-1, { ...TEST.base, version: 2, rates: { ...TEST.base.rates, [Object.keys(TEST.base.rates)[0]]: { buyRate: 77000, sellRate: 900, yardRate: 100 }, [Object.keys(TEST.base.rates)[1]]: { buyRate: 444, sellRate: 555, yardRate: 666 } } }));
      await f.frame.waitForFunction(() => TEST.handle.status === 'ready');
      assert.equal(await input(f).inputValue(), '55000');
      assert.match(await f.frame.locator('.monthly-rate-remote').first().textContent(), /77,000/);
      await submit(f);
      const save = await f.page.evaluate(() => TEST.requests.at(-1));
      assert.equal(save.expectedVersion, 2); assert.equal(save.rates[INACTIVE].buyRate, 444);
      await f.page.evaluate(() => TEST.save()); await f.frame.locator('dialog').waitFor({ state: 'detached' });
      await finish(f, 'CAS conflict preserves draft and requires visible server review before a new versioned save');
    }
    {
      const f = await fixture(); await open(f); await input(f).fill('33000'); await submit(f);
      await f.page.clock.fastForward(31000);
      await f.frame.waitForFunction(() => TEST.handle.status === 'error');
      assert.equal(await input(f).inputValue(), '33000');
      assert.equal(await f.frame.locator('.monthly-rate-save').isDisabled(), true);
      assert.equal(await f.frame.locator('.monthly-rate-review').textContent(), '저장 결과 확인');
      await f.page.evaluate(() => { TEST.autoLoad = false; TEST.save(); });
      assert.equal(await f.frame.evaluate(() => TEST.callbacks.length), 0, 'Late timed-out SAVE acknowledgements cannot apply');
      await f.frame.locator('.monthly-rate-review').click();
      await f.page.waitForFunction(() => TEST.requests.at(-1).type.endsWith('_LOAD'));
      await f.page.evaluate(() => { const save = TEST.requests.find(r => r.type.endsWith('_SAVE')); TEST.load(-1, { ...TEST.base, version: 2, rates: save.rates }); });
      await f.frame.locator('dialog').waitFor({ state: 'detached' });
      assert.equal(await f.frame.evaluate(() => TEST.callbacks.length), 1);
      assert.equal(await f.page.evaluate(() => TEST.requests.filter(r => r.type.endsWith('_SAVE')).length), 1, 'Unknown writes must be read before retrying');
      await finish(f, 'uncertain save timeout requires LOAD and confirms exact committed map without duplicate mutation');
    }
    {
      const f = await fixture(); await open(f); await input(f).fill('44000'); await submit(f);
      await f.page.evaluate(() => TEST.save(-1, { userId: 'other-user' }));
      await f.frame.waitForFunction(() => TEST.handle.status === 'error');
      assert.equal(await f.frame.evaluate(() => TEST.callbacks.length), 0);
      assert.equal(await input(f).inputValue(), '44000');
      assert.equal(await f.frame.locator('.monthly-rate-save').isDisabled(), true);
      await f.frame.locator('.monthly-rate-close').click();
      await f.page.evaluate(() => TEST.save());
      assert.equal(await f.frame.evaluate(() => TEST.callbacks.length), 0);
      assert.equal(await f.frame.evaluate(() => TEST.closed[0].state), 'cancelled');
      await finish(f, 'invalid saved actor preserves draft and close aborts late acknowledgements');
    }
    {
      const f = await fixture(); await open(f); await input(f).fill('22000'); await submit(f);
      await f.frame.evaluate(() => { TEST.scope.userId = 'other-user'; });
      await f.page.clock.fastForward(250);
      await f.frame.locator('dialog').waitFor({ state: 'detached' });
      await f.page.evaluate(() => TEST.save());
      assert.equal(await f.frame.evaluate(() => TEST.callbacks.length), 0);
      assert.equal(await f.frame.evaluate(() => TEST.closed[0].state), 'context-changed');
      await finish(f, 'actor change aborts pending save before any late rate application');
    }
    {
      const f = await fixture(); await open(f, false);
      await f.page.evaluate(() => TEST.frame.contentWindow.postMessage({ type: 'SNOTE_MONTHLY_WORKBOOK_RESET' }, location.origin));
      await f.frame.locator('dialog').waitFor({ state: 'detached' });
      await f.page.evaluate(() => TEST.load());
      assert.equal(await f.frame.evaluate(() => TEST.callbacks.length), 0);
      await f.frame.evaluate(() => { TEST.scope.canEdit = false; });
      await f.frame.locator('#open').click();
      await f.frame.waitForFunction(() => TEST.errors.includes('FORBIDDEN'));
      assert.equal(await f.frame.locator('dialog').count(), 0);
      assert.equal(await f.page.evaluate(() => TEST.requests.length), 1);
      await finish(f, 'trusted reset cancels load and read-only scope cannot open or request settings');
    }
    assert.deepEqual(hashes(), before, 'Sources must remain stable during browser verification');
    fs.writeFileSync(path.join(OUT, 'browser-results.json'), JSON.stringify({ ok: true, syntheticOnly: true, operatingReads: 0, operatingWrites: 0, browser: await browser.version(), checks, sourceHashes: before }, null, 2) + '\n');
  } finally { await browser.close(); }
})().catch(error => { fs.writeFileSync(path.join(OUT, 'failure.txt'), error.stack || String(error)); console.error(error.stack || error); process.exitCode = 1; });
