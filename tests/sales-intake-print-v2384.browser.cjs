'use strict';
// The actual dealer sale popup and shared viewer, with synthetic JPEGs and local API responses.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('./encar/node_modules/playwright');
const {fixture,setBrowser,finish}=require('./encar/browser-smoke.cjs');
const OUT=process.env.INTAKE_PRINT_ARTIFACTS||'/tmp/snote-sale-attachments-v2384-print',FOCUS=process.env.INTAKE_PRINT_FOCUS||'all',results=[];
fs.mkdirSync(OUT,{recursive:true});
const labels={owner:'차주 신분증',joint:'공동명의자 신분증',business:'사업자등록증',family:'주민등록등본 또는 가족관계증명서'};

async function setup(width=1440){
 const f=await fixture(width,null,{lookupUnavailable:true}),p=f.page;p.setDefaultTimeout(7000);
 const photos=await p.evaluate(()=>Object.fromEntries(['owner','joint','business','family'].map((slot,i)=>{
  const c=document.createElement('canvas');c.width=i%2?580:800;c.height=i%2?800:580;
  const x=c.getContext('2d');x.fillStyle=['#edf3fa','#f7eeee','#edf7ef','#f7f2e8'][i];x.fillRect(0,0,c.width,c.height);x.fillStyle='#234';x.font='28px sans-serif';x.fillText('SYNTHETIC ONLY '+slot,35,65);return[slot,c.toDataURL('image/jpeg').split(',')[1]];
 })));
 const now=new Date().toISOString(),item={id:'44444444-4444-4444-8444-444444444444',phone:'01000000000',status:'submitted',deliveryStatus:'sent',createdAt:now,expiresAt:now,submittedAt:now,revokedAt:null,hasRrn:false,canonicalApplied:false,submission:{name:'가상 고객',phone:'01000000000',addressBase:'합성시 가상로 123',sameAddress:true,signedAt:now,signature:{version:1,strokes:[[[.1,.6],[.42,.3],[.39,.7],[.8,.45]]]},receiptDetails:{children:'two',business:'invoice',privacyConsent:true,insuranceConfirmed:true,delegationConfirmed:true,cashConfirmed:false,consentVersion:'receipt-v1'}}};
 f.intake={item,calls:[],listCalls:0};
 await f.context.route('https://encar-smoke.example/api/customer-intake',route=>{
  const req=route.request(),body=req.postDataJSON();assert.ok(req.headers().authorization);f.intake.calls.push(body.action+':'+(body.slot||''));
  if(body.action==='list'){f.intake.listCalls++;return route.fulfill({json:{ok:true,requests:[item]}});}
  assert.equal(body.action,'read-photo','This test may only list and read synthetic attachments; no messages or writes');assert.equal(body.id,item.id);
  return route.fulfill({json:body.slot==='list'?{ok:true,slots:Object.keys(labels)}:{ok:true,jpeg:photos[body.slot]}});
 });
 await p.evaluate(()=>{
  window.snoteNotify=async()=>{};
  window.__intakePrint={prints:[],frames:[],images:[],events:[],holdViewer:false,holdPrint:false,failViewer:false,native:false,viewerRelease:null,printRelease:null,timeout:null};
  const oldDecode=HTMLImageElement.prototype.decode,oldAppend=Element.prototype.append,oldSetTimeout=window.setTimeout;
  HTMLImageElement.prototype.decode=function(...args){if(this.id!=='zoom-image')return oldDecode.apply(this,args);if(__intakePrint.failViewer)return Promise.reject(Error('Synthetic image decode failure'));if(__intakePrint.holdViewer)return new Promise(resolve=>{__intakePrint.viewerRelease=()=>resolve(oldDecode.apply(this,args));});return oldDecode.apply(this,args);};
  Element.prototype.append=function(...nodes){for(const sheet of nodes){if(sheet instanceof HTMLIFrameElement&&sheet.dataset.snoteVehiclePrint){
   __intakePrint.frames.push(sheet);sheet.addEventListener('load',()=>{
    const win=sheet.contentWindow,nativePrint=win.print.bind(win),frameDecode=win.HTMLImageElement.prototype.decode;
    __intakePrint.images.push(sheet.contentDocument.querySelector('img'));
    for(const event of ['beforeprint','afterprint'])win.addEventListener(event,()=>__intakePrint.events.push(event));
    win.HTMLImageElement.prototype.decode=function(...args){if(__intakePrint.holdPrint)return new Promise(resolve=>{__intakePrint.printRelease=()=>resolve(frameDecode.apply(this,args));});return frameDecode.apply(this,args);};
    win.print=()=>{const doc=sheet.contentDocument,img=doc.querySelector('img');__intakePrint.prints.push({kind:sheet.dataset.snoteVehiclePrint,title:doc.title,text:doc.body.textContent,children:[...doc.body.children].map(e=>e.tagName),src:img?.getAttribute('src'),alt:img?.alt,complete:img?.complete,naturalWidth:img?.naturalWidth,style:doc.querySelector('style')?.textContent});if(__intakePrint.native)nativePrint();};
   },{once:true});
  }}return oldAppend.apply(this,nodes);};
  window.setTimeout=function(fn,ms,...args){if(ms===90000)__intakePrint.timeout=()=>fn(...args);return oldSetTimeout(fn,ms,...args);};
 });
 await p.evaluate(()=>openSaleProgress());await p.locator('.sale-doc-open').first().waitFor();
 assert(!f.intake.calls.some(c=>c.startsWith('read-photo')),'Opening the popup must not preload private images');
 return f;
}
async function sheet(f){await f.page.locator('.sale-doc-open').first().click();await f.page.locator('.sale-doc-sheet [data-slot="family"]').waitFor();}
async function image(f,slot){await f.page.locator('.sale-doc-sheet [data-slot="'+slot+'"]').click();await f.page.waitForFunction(()=>document.getElementById('zoom-overlay').dataset.imageState==='ready');}
async function emptyPrivate(f){const p=f.page;await p.waitForFunction(()=>!SnoteVehicleImageViewer.active()&&document.getElementById('zoom-image').getAttribute('src')===null&&!document.querySelector('iframe[data-snote-vehicle-print]'));assert.equal(await p.evaluate(()=>__intakePrint.frames.every(frame=>!frame.isConnected)&&__intakePrint.images.every(image=>!image?.getAttribute('src'))),true,'Detached print documents must not retain the image source');}
async function cleanup(f){await f.page.evaluate(()=>{closeSaleProgress();});await finish(f);}

async function normal(width){const f=await setup(width),p=f.page;try{
 await sheet(f);assert.equal(await p.locator('.sale-doc-item').count(),4);
 for(const [slot,label]of Object.entries(labels)){
  await image(f,slot);const print=p.locator('#zoom-print');assert.equal(await print.isVisible(),true);assert.equal(await print.isEnabled(),true);assert.equal(await print.getAttribute('aria-label'),label+' 인쇄');
  assert.equal(await p.locator('#zoom-download').isHidden(),true);assert.equal(await p.locator('#zoom-share').isHidden(),true);
  assert.match(await print.locator('svg').evaluate(e=>getComputedStyle(e).stroke),/rgb\(220, 57, 69\)/,'The existing SNOTE red printer icon is visible');
  const source=await p.locator('#zoom-image').getAttribute('src'),before=await p.evaluate(()=>__intakePrint.prints.length);
  await print.click();await p.waitForFunction(n=>__intakePrint.prints.length===n+1,before);
  const actual=await p.evaluate(()=>__intakePrint.prints.at(-1));assert.equal(actual.kind,'intake');assert.equal(actual.src,source);assert.equal(actual.alt,label);assert.equal(actual.title,'');assert.equal(actual.text,'');assert.deepEqual(actual.children,['IMG']);assert(actual.complete&&actual.naturalWidth>0);assert.match(actual.style,/@page\{size:A4 (landscape|portrait);margin:0\}/);assert(!actual.style.includes('#zc72'),'Print is isolated from application layout');
  assert.equal(await print.isDisabled(),true,'A pending native print cannot be duplicated');assert.equal(await p.evaluate(()=>SnoteVehicleImageViewer.print()),false);
  await p.evaluate(()=>document.querySelector('iframe[data-snote-vehicle-print]').contentWindow.dispatchEvent(new Event('afterprint')));
  await p.waitForFunction(()=>!document.querySelector('iframe[data-snote-vehicle-print]'));assert.equal(await print.isEnabled(),true);
  if(slot==='family')await p.screenshot({path:path.join(OUT,'family-print-'+width+'.png')});
  await p.keyboard.press('Escape');await p.waitForFunction(()=>!SnoteVehicleImageViewer.active());assert.equal(await p.locator('#zoom-image').getAttribute('src'),null);assert.equal(await p.locator('.sale-doc-sheet').count(),1);assert.equal(await p.evaluate(()=>document.activeElement.getAttribute('aria-label')),label+' 크게 보기');
 }
 if(width===1440){await image(f,'owner');await p.evaluate(()=>{__intakePrint.native=true;});await p.locator('#zoom-print').click();await p.waitForFunction(()=>__intakePrint.events.includes('beforeprint')&&__intakePrint.events.includes('afterprint')&&!document.querySelector('iframe[data-snote-vehicle-print]'));await p.keyboard.press('Escape');await p.waitForFunction(()=>!SnoteVehicleImageViewer.active());results.push({case:'native-chromium-frame-beforeprint-afterprint-and-disposal',passed:true});}
 await p.keyboard.press('Escape');await p.locator('.sale-doc-sheet').waitFor({state:'detached'});await cleanup(f);results.push({case:'real-popup-four-attachment-print-callback-and-afterprint',width,passed:true});console.log('PASS attachment print callback and afterprint',width);
}catch(e){await p.screenshot({path:path.join(OUT,'failure-normal-'+width+'.png')}).catch(()=>{});await f.context.close();throw e;}}

async function loading(){const f=await setup(),p=f.page;try{
 await sheet(f);await p.evaluate(()=>{__intakePrint.holdViewer=true;});await p.locator('[data-slot="family"]').click();await p.waitForFunction(()=>typeof __intakePrint.viewerRelease==='function');assert.equal(await p.locator('#zoom-print').isHidden(),true);assert.equal(await p.evaluate(()=>SnoteVehicleImageViewer.print()),false);assert.equal(await p.evaluate(()=>__intakePrint.frames.length),0,'No print document is created before the selected image decodes');
 await p.evaluate(()=>{__intakePrint.holdViewer=false;__intakePrint.viewerRelease();});await p.waitForFunction(()=>document.getElementById('zoom-overlay').dataset.imageState==='ready');
 await p.keyboard.press('Escape');await p.waitForFunction(()=>!SnoteVehicleImageViewer.active());await p.evaluate(()=>{__intakePrint.failViewer=true;});await p.locator('[data-slot="owner"]').click();await p.waitForFunction(()=>document.getElementById('zoom-overlay').dataset.imageState==='error');assert.equal(await p.locator('#zoom-print').isHidden(),true);assert.equal(await p.locator('#zoom-image').getAttribute('src'),null);assert.equal(await p.evaluate(()=>SnoteVehicleImageViewer.print()),false);
 await p.keyboard.press('Escape');await p.waitForFunction(()=>!SnoteVehicleImageViewer.active());await p.evaluate(()=>{__intakePrint.failViewer=false;__intakePrint.holdViewer=true;__intakePrint.viewerRelease=null;});await p.locator('[data-slot="family"]').click();await p.waitForFunction(()=>typeof __intakePrint.viewerRelease==='function');assert.equal(await p.evaluate(()=>{currentUser={...currentUser,username:'different-synthetic-account'};return SnoteVehicleImageViewer.print();}),false);await emptyPrivate(f);await p.evaluate(()=>{__intakePrint.holdViewer=false;__intakePrint.viewerRelease();});await p.waitForTimeout(50);await emptyPrivate(f);
 await cleanup(f);results.push({case:'before-decode-failed-image-and-family-decode-after-auth-switch-print-denied',passed:true});console.log('PASS print denied before decode, on decode failure, and after family decode auth switch');
}catch(e){await f.context.close();throw e;}}

async function stale(kind){const f=await setup(),p=f.page;try{
 await sheet(f);await image(f,'family');await p.evaluate(()=>{__intakePrint.holdPrint=true;});await p.locator('#zoom-print').click();await p.waitForFunction(()=>typeof __intakePrint.printRelease==='function');
 if(kind==='revoke'){f.intake.item.status='revoked';f.intake.item.revokedAt=new Date().toISOString();const before=f.intake.listCalls;await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await p.waitForFunction(()=>!document.querySelector('.sale-doc-sheet'));assert(f.intake.listCalls>before,'The actual authenticated list refresh exposes revocation');}
 else if(kind==='account')assert.equal(await p.evaluate(()=>{currentUser={...currentUser,username:'different-synthetic-account'};return SnoteVehicleImageViewer.print();}),false,'An actor change immediately denies printing before the guard interval');
 else if(kind==='car')assert.equal(await p.evaluate(()=>{activeCarId='encar-car-2';return SnoteVehicleImageViewer.print();}),false,'A vehicle change immediately denies printing before the guard interval');
 else if(kind==='timeout')await p.evaluate(()=>{if(typeof __intakePrint.timeout!=='function')throw Error('Missing real 90000ms sheet timeout');__intakePrint.timeout();});
 else if(kind==='hidden')await p.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'));});
 await emptyPrivate(f);await p.evaluate(()=>{__intakePrint.holdPrint=false;__intakePrint.printRelease();});await p.waitForTimeout(50);assert.equal(await p.evaluate(()=>__intakePrint.prints.length),0,'A stale print preparation cannot invoke native print when its decode finally resolves');await emptyPrivate(f);await cleanup(f);results.push({case:'print-decode-interrupted-'+kind,passed:true});console.log('PASS private print cleanup',kind);
}catch(e){await p.screenshot({path:path.join(OUT,'failure-stale-'+kind+'.png')}).catch(()=>{});await f.context.close();throw e;}}

(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});setBrowser(browser);try{if(FOCUS==='all')for(const width of[1440,390,320])await normal(width);if(['all','loading'].includes(FOCUS))await loading();if(FOCUS==='all')for(const kind of['account','car','revoke','timeout','hidden'])await stale(kind);}finally{await browser.close();fs.writeFileSync(path.join(OUT,FOCUS==='all'?'results.json':'results-'+FOCUS+'.json'),JSON.stringify({syntheticOnly:true,productionReads:0,productionWrites:0,actualSmsSent:0,results},null,2)+'\n');}})().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
