'use strict';
// The new-vehicle form with a synthetic dealer, photo and reader. No network.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium}=require('./encar/node_modules/playwright');
const {setBrowser,finish}=require('./encar/browser-smoke.cjs');
const W=require('./registration-wizard.browser.cjs');
const source=fs.readFileSync(require.resolve('../assets/purchase-document.js'),'utf8');
const OUT=process.env.SNOTE_UI_OUTPUT_DIR||'';
const shot=(p,name)=>OUT?p.screenshot({path:path.join(OUT,name+'.png')}):null;

async function taxes(width){
 const f=await W.setup(width),p=f.page,el=id=>p.locator('#'+id);
 p.setDefaultTimeout(12000);
 const amount=async(expected,note)=>assert.equal(await el('new-acquisitionTax').inputValue(),expected==null?'':expected.toLocaleString('ko-KR'),note);
 try{
  await W.identity(p,'가상 차량');
  await el('new-purchase-date').fill('2027-01-02');
  await el('purchase-registration-next').click();await W.currentStep(p,2);
  // Defaults: private passenger car, no invoice, comparison folded, stock relief always on.
  assert.deepEqual(await p.evaluate(()=>['category','use'].map(k=>document.getElementById('new-tax-'+k).value)),['passenger','private']);
  assert.deepEqual(await el('new-tax-category').locator('option:not([hidden])').allTextContents(),['승용','경승용','승합','화물']);
  assert.deepEqual(await el('new-tax-use').locator('option').allTextContents(),['비영업용','영업용']);
  assert.equal(await el('new-tax-invoice').isChecked(),false);
  assert.equal(await el('new-tax-supply').isVisible(),false);
  assert.equal(await el('new-tax-standard-box').evaluate(e=>e.open),false);
  assert.equal(await el('new-tax').getByText('상품용 감면 요건',{exact:false}).count(),0);
  for(const gone of ['stock','basis','vat','missing','exception','electric','light'])assert.equal(await el('new-tax-'+gone).count(),0,gone);
  // The checkbox sits on the title's own line, right after the title.
  const place=await p.evaluate(()=>{const r=e=>e.getBoundingClientRect(),t=r(document.querySelector('#new-tax label[for=new-acquisitionTax]')),c=r(document.querySelector('.purchase-tax-invoice label'));return {gap:c.left-t.right,level:Math.abs((c.top+c.bottom)/2-(t.top+t.bottom)/2),right:c.right<=innerWidth};});
  assert(place.gap>=0&&place.gap<=24&&place.level<=4&&place.right,JSON.stringify(place));
  await amount(null);
  await el('new-buy').fill('34790000');await amount(365290);
  assert.match(await el('new-tax-result').textContent(),/차대금 34,790,000원 × 7% · 상품용 85% 감면/);
  await shot(p,'tax-plain-'+width);
  await el('new-tax-invoice').check();await amount(332080);
  assert.match(await el('new-tax-result').textContent(),/공급가액 31,627,273원 \(차대금 ÷ 1\.1\) × 7%/);
  assert.equal(await el('new-tax-supply').isVisible(),true);assert.equal(await el('new-tax-supply').getAttribute('placeholder'),'예상 31,627,273원');
  // A supply price from the invoice comes first; clearing it estimates again.
  await el('new-tax-supply').fill('30000000');await amount(315000);assert.match(await el('new-tax-result').textContent(),/공급가액 30,000,000원 \(입력\)/);
  await shot(p,'tax-invoice-'+width);
  await el('new-tax-supply').fill('');await amount(332080);
  await el('new-tax-supply').fill('34790001');await amount(null);assert.match(await el('new-tax-result').textContent(),/매입가를 넘을 수 없습니다/);
  await el('purchase-registration-next').click();await W.currentStep(p,2);
  await el('new-tax-invoice').uncheck();await amount(365290,'Turning the invoice off forgets its supply price');
  await el('new-tax-invoice').check();assert.equal(await el('new-tax-supply').inputValue(),'');await amount(332080);
  // The standard value is the floor of both ways, also while folded.
  await el('new-tax-standard-box').locator('summary').click();
  await el('new-tax-standard').fill('33000000');await amount(346500);
  await el('new-tax-standard-box').locator('summary').click();
  assert.equal(await el('new-tax-standard').isVisible(),false);await amount(346500);
  assert.match(await el('new-tax-standard-state').textContent(),/33,000,000원 적용/);assert.match(await el('new-tax-result').textContent(),/시가표준액 33,000,000원/);
  await el('new-tax-supply').fill('30000000');await amount(346500);
  await el('new-tax-invoice').uncheck();await amount(365290);assert.match(await el('new-tax-standard-state').textContent(),/과세표준보다 낮음/);
  // Statutory rates; 2,000,000 won of gross tax is the edge for each of them.
  await el('new-tax-standard').evaluate(e=>{e.value='';e.dispatchEvent(new Event('input',{bubbles:true}));});
  for(const [category,use,last] of [['passenger','private',28571428],['van','private',40000000],['truck','private',40000000],['lightPassenger','private',50000000],['passenger','business',50000000],['truck','business',50000000]]){
   await el('new-tax-category').selectOption(category);await el('new-tax-use').selectOption(use);
   await el('new-buy').fill(String(last));await amount(0,category+' '+use);
   await el('new-buy').fill(String(last+1));await amount(300000,category+' '+use);
  }
  await el('new-tax-category').selectOption('passenger');await el('new-tax-use').selectOption('private');
  // An amount the user typed stays through every later change.
  await el('new-acquisitionTax').fill('123457');
  await el('new-buy').fill('34790000');await el('new-tax-invoice').check();await el('new-tax-category').selectOption('truck');await amount(123457);
  await el('new-tax-restore').click();await amount(0);
  await el('new-tax-category').selectOption('passenger');await amount(332080);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  // A new form starts from the defaults, whatever was chosen before.
  await p.evaluate(async()=>{await closeAdd();openAdd();});await W.currentStep(p,1);
  assert.equal(await p.locator('#new-tax-invoice').count(),1);assert.equal(await el('new-tax-invoice').isChecked(),false);
  assert.equal(await el('new-tax-category').inputValue(),'passenger');assert.equal(await el('new-acquisitionTax').inputValue(),'');assert.equal(await el('new-tax-standard').inputValue(),'');
  // Types printed on a certificate: same reading twice never undoes a choice.
  const read=value=>p.evaluate(value=>{SnotePurchaseTax.prefill(value);return [document.getElementById('new-tax-category').value,document.getElementById('new-tax-use').value];},value);
  assert.deepEqual(await read({category:'truck',use:'business'}),['truck','business']);
  await p.evaluate(()=>{const e=document.getElementById('new-tax-category');e.value='van';e.dispatchEvent(new Event('change',{bubbles:true}));});
  assert.deepEqual(await read({category:'truck',use:'business'}),['van','business']);
  assert.deepEqual(await read({category:'',use:''}),['passenger','private'],'Removing the photo restores the defaults');
  assert.deepEqual(await read({category:'lightVan',use:'private'}),['','private']);
  assert.match(await el('new-tax-result').textContent(),/경승합은 자동계산 대상이 아닙니다/);await amount(null);
  console.log('PASS purchase tax',width);
 }catch(error){if(OUT)await p.screenshot({path:path.join(OUT,'tax-fail-'+width+'.png')}).catch(()=>{});throw error;}
 finally{await finish(f);}
}

async function scanning(width){
 const f=await W.setup(width),p=f.page,dir=fs.mkdtempSync(path.join(os.tmpdir(),'snote-scan-')),file=path.join(dir,'page.png');
 p.setDefaultTimeout(12000);
 try{
  fs.writeFileSync(file,Buffer.from(await p.evaluate(async()=>{const c=document.createElement('canvas');c.width=900;c.height=1200;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,900,1200);return Array.from(new Uint8Array(await (await new Promise(r=>c.toBlob(r))).arrayBuffer()));})));
  await p.evaluate(source=>{
   SnotePurchaseDocument.stop();for(const id of ['purchase-doc','purchase-doc-facts'])document.getElementById(id).remove();
   window.__mode='hold';
   const crop={masked:()=>true,purchase:async file=>({blob:file,hasSpecs:false,layout:'legacy'})};
   const vision=(blob,active,signal)=>new Promise((resolve,reject)=>{
    window.__finish=()=>resolve({plate:'123가4567',vin:'KMHL341ABSU123456',model:'쏘나타',registrationFormat:'DN8-TEST',year:'2025',manufactureYearMonth:''});
    window.__fail=()=>reject(Error('synthetic'));signal.addEventListener('abort',()=>{window.__aborted=(window.__aborted||0)+1;reject(new DOMException('x','AbortError'));});});
   new Function('location','SnoteRegistrationCrop','snote334RecognizeVisionFields',source)({origin:'https://s-note.kr'},crop,vision);
   SnotePurchaseDocument.start(document.querySelector('#purchase-registration-step-1'),true);
  },source);
  const scan=p.locator('#purchase-doc .doc-scan'),box=p.locator('#purchase-doc'),status=box.locator('[role=status]');
  assert.equal(await p.locator('#purchase-doc-notice').count(),0);assert.doesNotMatch(await box.textContent(),/선택 사항입니다|Google Vision/);
  const pick=async()=>{await p.evaluate(()=>{window.__finish=null;});const [chooser]=await Promise.all([p.waitForEvent('filechooser'),box.locator('[data-doc=pick]').click()]);await chooser.setFiles(file);await p.waitForFunction(()=>typeof window.__finish==='function');};
  const idle=async()=>{await scan.waitFor({state:'hidden'}).catch(async e=>{throw Error(await status.textContent()+' | '+e.message.slice(0,60));});assert.equal(await box.getAttribute('aria-busy'),'false');};
  assert.equal(await scan.isVisible(),false,'Nothing moves before a photo is chosen');
  await pick();assert.equal(await scan.isVisible(),true);assert.equal(await box.getAttribute('aria-busy'),'true');assert.equal(await scan.getAttribute('aria-hidden'),'true');
  assert.match(await status.textContent(),/분석하고 있습니다/);
  const beam=p.locator('#purchase-doc .doc-scan b');
  assert.equal(await beam.evaluate(e=>getComputedStyle(e).animationName),'purchase-doc-scan');
  const fits=await scan.evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&e.scrollWidth<=e.clientWidth;});assert(fits);
  await p.waitForTimeout(700);await shot(p,'scan-'+width);
  await p.emulateMedia({reducedMotion:'reduce'});assert.equal(await beam.evaluate(e=>getComputedStyle(e).animationName),'none');assert.equal(await scan.isVisible(),true);await p.emulateMedia({reducedMotion:'no-preference'});
  // Success, failure, removal and closing each end it.
  await p.evaluate(()=>__finish());await idle();assert.equal(await p.locator('#new-plate').inputValue(),'123가4567');
  await pick();assert.equal(await scan.isVisible(),true);await p.evaluate(()=>__fail());await idle();assert.equal(await status.getAttribute('data-state'),'error');
  await pick();await box.locator('[data-doc=remove]').click();await idle();assert.equal(await p.evaluate(()=>__aborted),1);
  await pick();await p.evaluate(()=>closeAdd());assert.equal(await scan.evaluate(e=>e.hidden),true);assert.equal(await p.evaluate(()=>__aborted),2);
  await p.evaluate(()=>openAdd());await W.currentStep(p,1);await idle();
  await pick();await p.evaluate(()=>window.dispatchEvent(new Event('snote:auth-reset')));assert.equal(await scan.evaluate(e=>e.hidden),true);
  console.log('PASS certificate scan picture',width);
 }finally{fs.rmSync(dir,{recursive:true,force:true});await finish(f);}
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking']});
 setBrowser(browser);
 try{for(const width of (process.env.WIDTHS||"1440,390,320").split(",").map(Number)){await taxes(width);await scanning(width);}}finally{await browser.close();}
})().catch(error=>{console.error(error.stack?.slice(0,1400));process.exitCode=1;});
