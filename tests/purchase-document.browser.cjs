'use strict';
// Synthetic document, local Google Vision response, production parser and
// database function. Never contacts Vision, customer storage or a real tenant.
const assert=require('node:assert/strict');
const {chromium}=require('./encar/node_modules/playwright');
const {setBrowser,finish}=require('./encar/browser-smoke.cjs');
const W=require('./registration-wizard.browser.cjs');
const {database,read}=require('./vehicle-prices-2027.sql.cjs');
const {extractRegistrationReport}=require('../functions/_shared/registration-extract.mjs');
const text=['차종 중형 승용','용도 자가용','차명 Model Y Long Range','형식 및 모델연도 003 2025',
  '제작연월 2024.11','원동기형식 3D3','연료의 종류 전기','최초등록일 2025-01-02'].join('\n');
async function attach(p,kind,scene){
 return p.evaluate(async ({kind,scene})=>{
   const c=document.createElement('canvas'),rotate=kind==='sideways';
   c.width=rotate?1344:960;c.height=rotate?960:1344;
   const g=c.getContext('2d');
   g.fillStyle='white';g.fillRect(0,0,c.width,c.height);
   if(rotate){g.translate(672,480);g.rotate(Math.PI/2+.082);g.translate(-480,-672);}
   if(kind!=='blank'){
     function table(top,span,rows){
       // Keep the rules about a pixel wide after shrinking a page onto the desk.
       const rule=scene?2:1;
       g.fillStyle='black';
       for(let i=0;i<=rows.length;i++){
         g.fillRect(80,top+i*32,span+rule,rule);
         if(i<rows.length)for(const r of [0,...rows[i],1])g.fillRect(80+Math.round(span*r),top+i*32,rule,32);
       }
     }
     table(172,800,[[.16,.50,.66,.8,.89],[.16,.50,.66,.85],[.16,.50,.66],[.06,.16,.5,.66],[.06,.16]]);
     table(452,400,[[.30],...Array(5).fill([.27,.50,.76])]);
     g.font='14px sans-serif';
     for(const [x,y,s] of [[615,193,'중형 승용'],[800,193,'자가용'],[216,225,'Model Y Long Range'],
       [615,225,'003'],[772,225,'2025'],[615,257,'3D3'],[87,472,'제원관리번호'],[87,633,'연료'],[200,633,'전기']])g.fillText(s,x,y);
     // Red sentinels in the owner, address and adjacent inspection cells.
     g.fillStyle='red';for(const [x,y] of [[220,275],[220,307],[486,455]])g.fillRect(x,y,110,16);
     // Audit examines the same layout but excludes both vehicle identifiers.
     g.fillStyle='blue';for(const y of [178,242])g.fillRect(215,y,90,16);
     if(rotate){
       const shade=g.createLinearGradient(0,0,960,0);
       shade.addColorStop(0,'rgba(0,0,0,.48)');shade.addColorStop(1,'rgba(0,0,0,0)');
       g.fillStyle=shade;g.fillRect(0,0,960,1344);
     }
   }
   if(scene){
     const desk=document.createElement('canvas');desk.width=1800;desk.height=1300;
     const surface=desk.getContext('2d');
     surface.fillStyle=scene==='white'?'white':'#463a34';surface.fillRect(0,0,desk.width,desk.height);
     // A larger blank sheet competes with the off-centre registration.
     if(scene==='pair')surface.drawImage(c,100,160,600,840);
     else if(scene!=='empty'){
       surface.fillStyle='white';surface.fillRect(80,100,680,952);
     }
     surface.translate(1280,760);
     surface.rotate((scene==='landscape'?93:scene==='white'?-17:3)*Math.PI/180);
     surface.drawImage(c,-300,-420,600,840);
     const blob=await new Promise(r=>desk.toBlob(r));
     window.syntheticDocument=new File([blob],'desk.png',{type:'image/png'});
     return;
   }
   const dt=new DataTransfer(),blob=await new Promise(r=>c.toBlob(r));
   dt.items.add(new File([blob],'synthetic.png',{type:'image/png'}));
   const file=document.querySelector('#purchase-doc input');file.files=dt.files;file.dispatchEvent(new Event('change'));
   window.syntheticDocument=blob;
   return blob.size;
 },{kind,scene});
}
async function checkCrops(p,scene,data){
  const pixels=await p.evaluate(async data=>{
    async function sample(blob){
      const image=await createImageBitmap(blob);
      const c=document.createElement('canvas');c.width=image.width;c.height=image.height;
      const g=c.getContext('2d');g.drawImage(image,0,0);image.close();
      const rgba=g.getImageData(0,0,c.width,c.height).data;
      let ink=0,red=0,blue=0;
      for(let i=0;i<rgba.length;i+=4){
        if(rgba[i]<130)ink++;
        if(rgba[i]>rgba[i+1]+90&&rgba[i]>rgba[i+2]+90)red++;
        if(rgba[i+2]>rgba[i]+90&&rgba[i+2]>rgba[i+1]+90)blue++;
      }
      return {ink,red,blue};
    }
    const file=window.syntheticDocument;
    const purchase=data?new Blob([Uint8Array.from(atob(data),v=>v.charCodeAt(0))])
      :(await SnoteRegistrationCrop.purchase(file,()=>true))?.blob;
    const crop=await SnoteRegistrationCrop.propose(file);
    const approved=SnoteRegistrationCrop.approved(crop);
    return {purchase:purchase?await sample(purchase):null,audit:crop?await sample(crop):null,approved};
  },data);
  if(scene==='pair'||scene==='empty'){
    assert.equal(pixels.purchase,null,scene+' purchase');assert.equal(pixels.audit,null,scene+' audit');
    return;
  }
  assert(pixels.purchase&&pixels.audit,'Expected both crops for '+scene);
  for(const part of [pixels.purchase,pixels.audit]){
    assert(part.ink>300);assert.equal(part.red,0,'No owner/address/inspection marks sent to OCR');
  }
  assert(pixels.purchase.blue>300);assert.equal(pixels.audit.blue,0);assert.equal(pixels.approved,false);
}
async function run(db,width){
 const f=await W.setup(width),p=f.page,el=id=>p.locator('#'+id);
 p.setDefaultTimeout(9000);
 let calls=0,body;
 try{
  const verifyUpload=await require('./purchase-document-storage.cjs')(f);
  await p.exposeFunction('priceDb',read(db));
  await p.evaluate(()=>{
    const client=__encarFixtureState.client,prior=client.rpc;
    client.rpc=async(name,args)=>name==='snote_vehicle_price_lookup'?{data:await priceDb(args.q),error:null}:prior(name,args);
  });
  await p.route('**/api/ocr',async route=>{
    assert.equal(route.request().method(),'POST');body=route.request().postDataBuffer();
    calls++;assert.equal(route.request().headers()['x-snote-tax-evidence'],'1');
    const fields={model:'Model Y Long Range',registrationFormat:'003',year:'2025',manufactureYearMonth:'2024-11'};
    const {taxEvidence}=extractRegistrationReport({text},fields,true);
    await route.fulfill({json:{ok:true,engine:'google-vision',fields,taxEvidence}});
  });
  assert(await el('purchase-doc').isVisible());
  const analyze=p.locator('#purchase-doc [data-doc=run]');
  for(const scene of width===1440?['portrait','pair','empty']:['landscape','white']){
    await attach(p,scene==='empty'?'blank':'upright',scene);
    await checkCrops(p,scene);
  }
  assert.equal(calls,0);
  await attach(p,'blank');
  await analyze.click();
  await p.waitForFunction(()=>document.querySelector('#purchase-doc p').dataset.state==='error');
  assert.equal(await el('registration-crop').isVisible(),false);
  await attach(p,'upright');
  await analyze.evaluate(b=>{b.click();document.querySelector('#purchase-doc [data-doc=remove]').click();});
  assert(await analyze.isDisabled());
  const originalSize=await attach(p,width===390?'sideways':'upright');
  assert(await analyze.isEnabled());
  if(width===390)await el('new-registration-format').fill('1003');
  assert.equal(calls,0);
  await analyze.evaluate(b=>{b.click();b.click();});
  await p.waitForFunction(()=>document.querySelector('#purchase-doc p').dataset.state==='done');
  assert.equal(await el('registration-crop').isVisible(),false);
  assert(await analyze.isDisabled());
  assert.equal(calls,1);
  assert(body.length>0&&body.length<=6*1024*1024);
  await checkCrops(p,'OCR upload',body.toString('base64'));
  if(width===390){
    assert.equal(await el('new-registration-format').inputValue(),'1003','Keep direct edits');
    await el('new-registration-format').fill('003');
  }
  assert.equal(await el('new-registration-format').inputValue(),'003');
  assert.equal(await el('new-make').inputValue(),'테슬라');
  assert.equal(await el('new-group').inputValue(),'모델 Y');
  assert.equal(await el('new-generation').inputValue(),'모델 Y');
  assert.equal(await p.evaluate(()=>snote98Choice('grade')),'롱 레인지 AWD');
  assert.equal(await el('purchase-doc-tax-firstRegistrationDate').inputValue(),'2025-01-02');
  assert.equal(await el('purchase-doc-tax-origin').inputValue(),'imported');
  assert.equal(await el('new-year').inputValue(),'2025');
  assert.equal(await el('new-manufacture-year-month').inputValue(),'2024-11');
  assert.equal(await p.evaluate(()=>{const e=document.querySelector('#purchase-registration-step-1');return e.scrollWidth<=e.clientWidth+2}),true);
  await el('new-purchase-date').fill('2027-01-01');
  await el('purchase-registration-next').click();await W.currentStep(p,2);
  await el('new-buy').fill('27000000');await el('new-tax-stock').check();
  await el('pv-history').selectOption('unchanged');
  await p.waitForFunction(()=>document.getElementById('new-acquisitionTax').value==='357,000');
  const info=await p.evaluate(()=>SnotePurchaseTax.read().valuation);
  assert.deepEqual([info.rawFormat,info.searchFormat,info.method,info.lookupYear,info.selection.row,info.selection.priceWon,info.calculation.rateText,info.calculation.standardWon],
    ['003','3','tesla-003-2027',2027,495,68000000,'0.500',34000000]);
  await el('purchase-registration-previous').click();await el('purchase-registration-next').click();
  await el('purchase-registration-next').click();await W.currentStep(p,3);
  const {row}=await W.completeAndWait(p);
  await verifyUpload(row.id);
  assert.equal(await p.evaluate(()=>registrationUploads[0].bytes),originalSize,'Attach the original, not the OCR composite');
  assert.equal(row.registrationFormat,'003');assert.equal(row.registrationEvidence.name,'Model Y Long Range');
  assert.equal(row.costs.acquisitionTax,357000);assert.equal(calls,1);
  assert.equal(row.inventoryAcquisitionTax.valuation.method,'tesla-003-2027');
  console.log('PASS inline',width);
 }catch(e){
   console.log(await p.evaluate(()=>['#purchase-doc p','#purchase-registration-message','#pv-match','#new-tax-result','#new-grade','#purchase-doc-tax-count'].map(q=>document.querySelector(q)?.textContent?.slice(0,120))),f.errors.slice(0,2));throw e;
 }finally{await finish(f);}
}
(async()=>{
 const db=await database();await db.exec("set role authenticated;set fixture.session='active';set fixture.actor='dealer'");
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking']});
 setBrowser(browser);try{for(const w of [1440,390])await run(db,w);}finally{await browser.close();await db.close();}
})().catch(e=>{console.error(e.stack?.slice(0,480));process.exitCode=1;});
