// Optional browser suite. Requires Playwright, PGlite, pdf-lib and fflate.
// All files and provider results are synthetic. Outbound network is stubbed.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {fixture,env,COMPANY,ACCOUNTANT}=require('./scanner-review-fixture.cjs');
const {PDFDocument,degrees}=require('pdf-lib'),{zipSync}=require('fflate');
(async()=>{
 const {onRequest:review}=await import('../functions/api/scanner-review.js');
 const {onRequest:scanner}=await import('../functions/api/scanner.js');
 const {inspectAPIRequest}=await import('../functions/_shared/api-security.js');
 const f=await fixture();await f.cars([{id:'a',plate:'123가4567',model:'가상 차량 A',vin:''},{id:'b',plate:'19나1234',model:'가상 차량 B',vin:''}]);
 const count=()=>f.value('select count(*)::int from snote_scanner_private.review_links');
 const original=global.fetch;global.fetch=f.transport;
 const ocr=['자동차성능상태점검기록부 차량번호 123가4567','자동차 기타정보 점검 장면 촬영 사진','인수증','자동차 기타정보','자동차성능상태점검기록부 차량번호 19나1234'];
 f.setAnnotation(()=>({pages:[{blocks:[{paragraphs:[{words:ocr.shift().split(' ').map(w=>({confidence:.98,symbols:[...w].map(text=>({text}))}))}]}]}]}));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true}),p=await browser.newPage({viewport:{width:1440,height:900}});
 p.setDefaultTimeout(6500);
 const pageErrors=[];p.on('pageerror',e=>{console.log('pageerror',e.message.slice(0,140));pageErrors.push(e);});
 const origin='http://localhost:8205';
 await p.route('**/*',async route=>{
  try{
   const req=route.request(),url=new URL(req.url()),u=url.pathname;
   if(url.origin!==origin)return route.abort();
   if(u==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8><script src="/assets/feature-loader.js"></script><main id=host></main>'});
   if(u.startsWith('/assets/')){
    const file=path.resolve(__dirname,'..'+u);
    return route.fulfill({contentType:u.endsWith('.css')?'text/css':'text/javascript',body:fs.readFileSync(file)});
   }
   if(u.startsWith('/api/')){
    const request=new Request(url,{method:'POST',headers:{...req.headers(),origin},body:req.postDataBuffer()});
    const checked=inspectAPIRequest(request);
    const res=checked.response||await (u==='/api/scanner'?scanner:review)({request,env});
    const body=Buffer.from(await res.arrayBuffer());
    if(!res.ok)console.log(u,res.status,JSON.parse(body).code);
    return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body});
   }
   return route.fulfill({status:404});
  }catch(e){console.log('route',e.message.slice(0,90));return route.abort();}
 });
 try{
  await p.goto(origin);
  await p.evaluate(async({companyId,userId})=>{
   await SnoteFeatures.load('scanner');
   const context={key:'demo',ready:true,deviceKey:'dev',companyId,userId},h={Authorization:'Bearer a.b.c'};
   window.SnoteScannerDevice={createController:opts=>{window.device=opts;return {setBlocked(){},dispose(){},busy:()=>false,pending:()=>false}}};
   window.SnoteScannerDraft={analyze:async()=>({analysis:{documentType:'unclassified',rotation:0,orientation:'unknown',needsReview:true}})};
   window.client={current:()=>true,request:async(value,blob)=>{
    const body=JSON.stringify({...value,companyId});
    const r=await fetch('/api/scanner-review',{method:'POST',headers:{...h,'Content-Type':blob?.type||'application/json',...(blob?{'X-Snote-Review':body}:{})},body:blob||body});
    if(r.ok&&['image','original'].includes(value.action))return r.blob();
    const j=await r.json();if(!r.ok)throw Object.assign(Error(j.code),{code:j.code});return j.result;
   }};
   const bridge={current:()=>true,context:()=>context,list:async()=>({items:[],nextCursor:null}),read:async()=>new Blob(),
    review:()=>window.client,upload:async(c,v)=>{
     const form=new FormData();for(const [k,x]of Object.entries({action:'upload',companyId,requestId:v.requestId,file:v.file}))form.append(k,x);
     const r=await fetch('/api/scanner',{method:'POST',headers:h,body:form});return r.json();
    }};
   if(!SnoteScanner.mount(document.querySelector('#host'),{bridge}))throw Error('mount');
  },{companyId:COMPANY,userId:ACCOUNTANT});
  await p.waitForFunction(()=>!!window.device);
  await p.evaluate(async()=>{
   const files=[];
   for(let i=1;i<=3;i++){
    const c=document.createElement('canvas');c.width=720;c.height=920;
    const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,720,920);ctx.fillStyle='navy';ctx.font='44px Arial';ctx.fillText('SAMPLE '+i,50,150);
    files.push(new File([await new Promise(r=>c.toBlob(r,'image/jpeg'))],i+'.jpg',{type:'image/jpeg'}));
   }
   if(!device.onAcquired(files,{}))throw Error('device');
  });
  const by=s=>p.getByRole('button',{name:s,exact:true});
  await by('차량별 서류 분류 미리보기').click();
  await p.locator('.sr-dialog .sr-source input').first().check();
  await by('스캔 이력에 보관하고 분류').click();
  await by('한 번에 확정').waitFor();
  assert.equal(await count(),0);
  assert.deepEqual(await p.locator('.sr-tag').allTextContents(),['번호 일치','순서로 추정','확인 필요']);
  if(process.env.ARTIFACTS)await p.screenshot({path:path.join(process.env.ARTIFACTS,'image-preview.png')});
  await p.locator('.sr-tools input').uncheck();
  assert.equal(await p.locator('select[aria-label*="뒷장"]').inputValue(),'');
  await p.locator('.sr-tools input').check();
  await p.waitForFunction(()=>document.querySelector('.sr-dialog').getAttribute('aria-busy')!=='true');
  const row=p.locator('.sr-row').filter({hasText:'성능지 앞장'}).first();
  await row.locator('select').selectOption('b');
  assert.equal(await p.locator('.sr-row').filter({hasText:'성능지 뒷장'}).locator('select').inputValue(),'');
  await row.locator('select').selectOption('a');
  await by('닫기').click();assert.equal(await count(),0);
  await by('차량별 서류 분류 미리보기').click();
  await p.locator('.sr-source input').first().check();await by('선택한 문서 분류').click();
  await by('한 번에 확정').click();await by('선택한 문서 분류').waitFor();
  assert.equal(await count(),2);console.log('feeder OK');
  await by('닫기').click();await p.evaluate(()=>SnoteScannerReview.attached(client,'a'));
  await p.locator('.sr-attachment').first().click();await p.locator('.sr-zoom img').waitFor();
  await p.locator('.sr-zoom button').click();await by('닫기').click();
  console.log('viewer OK');
  const pdf=await PDFDocument.create();
  for(const x of [1,2]){const pg=pdf.addPage();pg.setRotation(degrees(270));pg.drawText('Page '+x,{x:100,y:400,size:28});}
  const bytes=await pdf.save();
  await by('차량별 서류 분류 미리보기').click();
  await p.locator('.sr-dialog input[type=file]').setInputFiles({name:'synthetic.zip',mimeType:'application/zip',buffer:Buffer.from(zipSync({'test.pdf':bytes}))});
  await by('한 번에 확정').waitFor({timeout:15000});
  assert.equal(await p.locator('.sr-tag').first().textContent(),'순서로 추정');
  await p.setViewportSize({width:390,height:844});
  if(process.env.ARTIFACTS)await p.screenshot({path:path.join(process.env.ARTIFACTS,'pdf-preview.png')});
  assert.equal(await p.locator('.sr-body').evaluate(e=>e.scrollWidth<=e.clientWidth),true);
  await by('한 번에 확정').click();await by('선택한 문서 분류').waitFor();
  assert.equal(await count(),4);
  const download=p.waitForEvent('download');await by('원본 저장').first().click();
  assert.deepEqual(fs.readFileSync(await (await download).path()),Buffer.from(bytes));
  assert.equal(pageErrors.length,0);console.log('PDF 270 / ZIP / mobile / original bytes OK');
 }catch(e){console.log(e.message.slice(0,300));console.log(await p.locator('dialog footer').allTextContents());if(process.env.ARTIFACTS)await p.screenshot({path:path.join(process.env.ARTIFACTS,'failed.png')});process.exitCode=1}
 finally{global.fetch=original;await browser.close();await f.db.close();}
})().catch(e=>{console.log(e.message.slice(0,180));process.exitCode=1})
