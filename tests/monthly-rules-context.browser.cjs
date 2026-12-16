// v2.379 monthly rules dialog/context regression (synthetic data only).
const fs=require('fs'),path=require('path'),assert=require('assert');const {chromium}=require('./encar/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const fixtureScript=`import {createBook,fingerprint} from '/assets/monthly-workbook-model.js?v=2.379';
const context={key:'company-a:user-a:frame-1',companyId:'company-a',userId:'user-a',companyName:'가상 상사',canEdit:true,mode:'cloud'};
const b=createBook('2026-11');b.rules.sell.mode='manual';b.rules.yard.monthlyCap=5;b.rules.yard.lightRate=100000;b.opening={mode:'manual',amount:100000000};
const rows=[['가상 A',12,10,0,0,0,720000,4300000,1000000],['가상 B',11,13,0,0,2,660000,5500000,800000],['가상 C',10,0,9,0,0,60000,null,null]];
rows.forEach((r,i)=>Object.assign(b.dealers[i],{name:r[0],buyCount:r[1],sellCount:r[2],buyExempt:r[3],yardExempt:r[4],lightCount:r[5],buyFee:r[6],sellFee:r[7],yardFee:r[8]}));
b.expenses[0].amount=6600000;b.accounts[0].balance=110000000;b.accounts[1].balance=9000000;b.differenceItems[0]={id:'difference-1',label:'다음 달 4대보험 출금 예정(가상)',amount:300000};
const payload=[b],versions={'2026-11':await fingerprint(b)};
const frame=document.createElement('iframe');frame.id='monthly';frame.src='/monthly.html?v=2.379';frame.style.cssText='display:block;width:100%;height:3000px;border:0';
window.addEventListener('message',e=>{const d=e.data;if(d.type==='SNOTE_MONTHLY_WORKBOOK_READY')frame.contentWindow.postMessage({type:'SNOTE_MONTHLY_WORKBOOK_INIT',context,payload,versions,inventoryFinance:null},location.origin);if(d.type==='SNOTE_MONTHLY_HEIGHT')frame.style.height=Math.max(650,d.height+16)+'px';});document.body.append(frame);
window.sendB=async()=>{const bb=createBook('2026-11');frame.contentWindow.postMessage({type:'SNOTE_MONTHLY_WORKBOOK_RESET',message:'전환'},location.origin);frame.contentWindow.postMessage({type:'SNOTE_MONTHLY_WORKBOOK_INIT',context:{key:'company-B:user:frame-2',companyId:'company-B',userId:'user-a',companyName:'테스트 B',canEdit:true,mode:'cloud'},payload:[bb],versions:{'2026-11':await fingerprint(bb)},inventoryFinance:null},location.origin);};
window.saves=[];window.addEventListener('message',e=>{if(e.data?.type==='SNOTE_MONTHLY_WORKBOOK_SAVE')window.saves.push(e.data);});`;
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
for(const width of [1440]){const ctx=await browser.newContext({viewport:{width,height:1000}}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
await p.clock.install({time:new Date('2026-11-20T12:00:00Z')});
await ctx.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!=='https://monthly.test')return route.abort();if(u.pathname==='/fixture')return route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><script type="module" src="/fixture.js"></script></head><body style="margin:0"></body></html>'});if(u.pathname==='/fixture.js')return route.fulfill({contentType:'application/javascript',body:fixtureScript});const file=u.pathname.slice(1);const fp=path.join(root,file);if(!fs.existsSync(fp))return route.fulfill({status:404,body:''});return route.fulfill({contentType:file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':file.endsWith('.woff2')?'font/woff2':'application/javascript',body:fs.readFileSync(fp)});});
await p.goto('https://monthly.test/fixture');
await p.waitForFunction(()=>document.querySelector('#monthly')?.contentWindow?.document.querySelector('#book-fields')?.disabled===false,null,{timeout:20000}).catch(e=>console.log('wait fail',errors));
const f=p.frames().find(x=>x.url().includes('/monthly.html'));await p.clock.fastForward(800);await p.waitForTimeout(200);

const st=()=>f.evaluate(()=>({open:document.getElementById('fee-rules-dialog').open,cap:document.getElementById('rule-yard-cap').value,opening:document.getElementById('opening-amount').value,openingInvalid:document.getElementById('opening-amount').getAttribute('aria-invalid'),mode:document.getElementById('opening-mode').value}));
await f.click('#fee-rules-button');await f.fill('#rule-yard-cap','7');
await p.evaluate(()=>window.sendB());await p.waitForTimeout(500);await p.clock.fastForward(500);
{const v=await st();assert.equal(v.open,false);assert.equal(v.cap,'');assert.equal(v.opening,'');}
await f.click('#fee-rules-button');
await f.click('#save-fee-rules');await p.clock.fastForward(3000);await p.waitForTimeout(300);
const saves=await p.evaluate(()=>window.saves.map(x=>({key:x.contextKey,cap:x.book?.rules?.yard?.monthlyCap})));assert.ok(saves.length>0);assert.ok(saves.every(x=>x.key==='company-B:user:frame-2'&&x.cap===null));

// month switch with dialog open, opening invalid, and inheritance of unsaved edits
await p.evaluate(()=>{window.holdSaves=true;});
await f.selectOption('#opening-mode','manual');await f.fill('#opening-amount','12x');
await f.click('#fee-rules-button');await f.fill('#rule-yard-cap','7');await f.click('#save-fee-rules');
await f.click('#fee-rules-button');await f.fill('#rule-yard-cap','9');
await f.fill('#month-input','2026-12');await f.dispatchEvent('#month-input','change');await p.waitForTimeout(300);
const dec=await f.evaluate(()=>({open:document.getElementById('fee-rules-dialog').open,summary:document.getElementById('fee-rules-summary').textContent}));
assert.equal(dec.open,false);assert.match(dec.summary,/7대/);{const v=await st();assert.equal(v.opening,'');assert.equal(v.openingInvalid,null);}
await f.fill('#month-input','2026-11');await f.dispatchEvent('#month-input','change');await p.waitForTimeout(300);
{const v=await st();assert.equal(v.opening,'12x');assert.equal(v.openingInvalid,'true');}
// draft recovery keeps the invalid opening raw
await p.evaluate(()=>window.sendB());await p.waitForTimeout(500);await p.clock.fastForward(500);
await f.waitForSelector('#recover-draft:not([hidden])',{timeout:5000});await f.click('#recover-draft');await p.waitForTimeout(200);
{const v=await st();assert.equal(v.opening,'12x');assert.equal(v.openingInvalid,'true');assert.equal(v.mode,'manual');}
{const r=await f.evaluate(()=>({adj:document.querySelector('[data-total="adjustment"]').textContent,label:[...document.querySelectorAll('.reconcile-panel dt')].map(x=>x.textContent)}));assert.ok(r.label.includes('현금조정 후 정산'));assert.ok(!r.label.includes('최종 정산'));assert.notEqual(r.adj,'');}
assert.deepEqual(errors,[]);console.log('monthly rules context: ok');
await ctx.close();}
await browser.close();})();
