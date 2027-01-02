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
const {attach,checkCrops}=require('./registration-synthetic.cjs');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const purchase=fs.readFileSync(require.resolve('../assets/purchase-document.js'),'utf8');
async function run(db,width){
 const f=await W.setup(width),p=f.page,el=id=>p.locator('#'+id);
 p.setDefaultTimeout(9000);
 const samples=fs.mkdtempSync(path.join(os.tmpdir(),'snote-synthetic-'));
 let calls=0,body,reply;
 try{
  const verifyUpload=await require('./purchase-document-storage.cjs')(f);
  await p.exposeFunction('priceDb',read(db));
  await p.evaluate(()=>{
    window.Tesseract={createWorker:async()=>{
      let vin=false;
      return {
        setParameters:async opts=>{vin=!!opts.tessedit_char_whitelist;},
        recognize:async()=>({data:{text:window.__unreadableIds?'':vin?'KMHTEST12RA123456':'872가0348',confidence:99}}),
        terminate:async()=>{}
      };
    }};
    const client=__encarFixtureState.client,prior=client.rpc;
    client.rpc=async(name,args)=>name==='snote_vehicle_price_lookup'?{data:await priceDb(args.q),error:null}:prior(name,args);
  });
  await p.route('**/api/ocr',async route=>{
    assert.equal(route.request().method(),'POST');body=route.request().postDataBuffer();
    calls++;assert.equal(route.request().headers()['x-snote-tax-evidence'],'1');
    if(reply)return route.fulfill({json:{ok:true,engine:'google-vision',fields:reply}});
    // The masked upload cannot supply identifiers. They must come from the local pass.
    const fields={model:'Model Y Long Range',registrationFormat:'003',year:'2025',manufactureYearMonth:'2024-11'};
    const {taxEvidence}=extractRegistrationReport({text},fields,true);
    await route.fulfill({json:{ok:true,engine:'google-vision',fields,taxEvidence}});
  });
  assert(await el('purchase-doc').isVisible());
  const pick=p.locator('#purchase-doc [data-doc=pick]'),consent=p.locator('#purchase-doc [type=checkbox]');
  const state=expected=>p.waitForFunction(v=>document.querySelector('#purchase-doc [role=status]').dataset.state===v,expected);
  assert.equal(await consent.count(),0,'No consent checkbox in single purchase');
  assert.equal(await el('purchase-doc').locator('strong').textContent(),'자동차 등록증 자동 분석');
  assert.equal(await el('purchase-doc-notice').count(),0);
  assert(await pick.isDisabled());
  // This .example fixture uses a simulated location only in the purchase
  // component. All network requests remain intercepted by Playwright.
  await p.evaluate(source=>{
    SnotePurchaseDocument.stop();
    document.getElementById('purchase-doc').remove();
    document.getElementById('purchase-doc-facts').remove();
    new Function('location',source)({origin:'https://s-note.kr'});
    SnotePurchaseDocument.start(document.querySelector('#purchase-registration-step-1'),true);
  },purchase);
  assert.equal(await p.locator('#purchase-doc img,#purchase-doc [data-doc=run]').count(),0);
  assert(await pick.isEnabled());
  assert.equal(await pick.textContent(),'이미지 등록');
  assert.doesNotMatch(await el('purchase-doc').textContent(),/선택 사항입니다/);
  assert.equal(await p.locator('#purchase-doc .doc-scan').isVisible(),false);
  assert.equal(await el('purchase-doc').locator('[role=status]').textContent(),'');
  if(process.env.SNOTE_PURCHASE_QA_DIR)await el('purchase-doc').screenshot({path:path.join(process.env.SNOTE_PURCHASE_QA_DIR,'upload-'+width+'.png')});
  const queued=()=>p.evaluate(()=>!!zcAutoRegPendingFile);
  const select=async(kind,scene)=>{
    if(kind!=='invalid')await attach(p,kind,scene,true);
    const buffer=kind==='invalid'?Buffer.alloc(0):Buffer.from(await p.evaluate(async()=>Array.from(new Uint8Array(await syntheticDocument.arrayBuffer()))));
    assert(await pick.isEnabled());
    const [chooser]=await Promise.all([p.waitForEvent('filechooser'),pick.click()]);
    // Use Chromium's native file selection event, not an injected DOM change.
    const sample=path.join(samples,kind+'-'+(scene||'page')+'.png');
    fs.writeFileSync(sample,buffer);
    await chooser.setFiles(sample);
    assert.equal(await consent.count(),0);
    return buffer.length;
  };
  for(const scene of width===1440?['portrait','pair','empty']:['landscape','white']){
    await attach(p,scene==='empty'?'blank':'upright',scene);
    await checkCrops(p,scene);
  }
  assert.equal(calls,0);
  assert.equal(await queued(),false,'unapproved file ignored');
  await select('blank');
  await state('error');
  assert.equal(await queued(),false);
  if(width===1440){
    await select('upright','pair');
    await state('error');
    assert.equal(await queued(),false);
    await p.evaluate(()=>{
      const safe=SnoteRegistrationCrop;
      window.SnoteRegistrationCrop={...safe,purchase:async file=>{
        window.SnoteRegistrationCrop=safe;
        return {blob:file,hasSpecs:true};
      }};
    });
    await select('upright');
    await state('error');
    assert.equal(calls,0,'Reject a full-size original with no local mask approval before OCR');
    assert.equal(await queued(),false);
  }
  assert.equal(await el('registration-crop').isVisible(),false);
  await p.evaluate(()=>document.querySelector('#purchase-doc [type=file]').addEventListener('change',()=>{
    document.querySelector('#purchase-doc [data-doc=remove]').click();
  },{once:true}));
  await select('upright');
  assert.equal(await queued(),false);
  assert.equal(calls,0);
  if(width===1440){
    await p.evaluate(()=>window.__unreadableIds=true);
    for(const fields of [{},{vin:'not-a-vin',model:'Model Y Long Range',registrationFormat:'003'},{model:'Model Y Long Range'}]){
      reply=fields;
      await select('upright');await state('error');
      assert.equal(await queued(),false);
    }
    assert.equal(await el('purchase-doc-model').inputValue(),'Model Y Long Range','Keep useful partial fields');
    await p.evaluate(()=>window.__unreadableIds=false);
    // A plate-shaped match across masked rows must not override local OCR.
    reply={model:'Model Y Long Range',plate:'345식2024'};
    // A partial cloud response still has the same locally readable source.
    await select('upright');await state('done');
    assert.equal(await el('new-vin').inputValue(),'KMHTEST12RA123456');
    assert.equal(await el('new-plate').inputValue(),'872가0348');
    assert.equal(await queued(),false);
    await p.locator('#purchase-doc [data-doc=remove]').click();
    const catalogueCases=[
      ['mercedes -benz','벤츠','',''],
      ['Mercedes -Benz GLC300 e 4MATIC','벤츠','GLC-클래스',''],
      ['BMW G60 520i M Sport','BMW','5시리즈','5시리즈 (G60)']
    ];
    for(const [title,make,group,generation] of catalogueCases){
      const before=calls;
      reply={model:title};
      await select('upright');await state(group?'done':'error');
      assert.equal(calls,before+1,'One OCR request per masked sample');
      assert.equal(await el('purchase-doc-model').inputValue(),title);
      for(const [key,value] of Object.entries({make,group,generation}))
        assert.equal(await el('new-'+key).inputValue(),value,title);
      assert.equal(!!(await el('new-grade').inputValue()),!!generation,title);
      if(generation){
        const compare=p.locator('.doc-model button');
        await el('purchase-doc-model').fill('BMW 530i');
        await compare.click();
        assert.equal(await el('new-group').inputValue(),group);
        assert.equal(await el('new-generation').inputValue(),'','Clear an obsolete automatic generation');
        assert.equal(await el('new-grade').inputValue(),'','Clear an obsolete automatic trim');
        await el('purchase-doc-model').fill(title);
        await compare.click();
        assert.equal(await el('new-generation').inputValue(),generation);
        const grade=await el('new-grade').inputValue();
        const other=await el('new-grade').evaluate(n=>[...n.options].find(o=>o.value.startsWith('bravi-')&&o.value!==n.value).value);
        await el('new-grade').selectOption(other);
        await el('purchase-doc-model').fill('BMW 530i');
        await compare.click();
        assert.equal(await el('new-grade').inputValue(),other,'Protect a manually chosen trim');
        assert.notEqual(grade,other);
        await el('new-make').selectOption('');
        await el('purchase-doc-model').fill('');
      }
      assert.equal(await queued(),false);
      await p.locator('#purchase-doc [data-doc=remove]').click();
    }
    reply=null;
    await el('new-plate').fill('873가0348');
    await select('upright');await state('error');
    assert.equal(await queued(),false,'A mismatched plate cannot attach a different document');
    assert.equal(await el('new-plate').inputValue(),'873가0348');
    reply={model:'Model Y Long Range',registrationFormat:'003'};
    await p.evaluate(()=>window.__unreadableIds=true);
    await select('upright');await state('done');
    await p.evaluate(()=>window.__unreadableIds=false);
    assert.equal(await queued(),false,'Scanning must not queue an original');
    await p.locator('#purchase-doc [data-doc=attach]').click();
    await state('error');
    assert.equal(await queued(),false,'Model and format alone are not a vehicle identity');
    await el('new-plate').fill('872가0348');
    await el('new-vin').fill('KMHTEST12RA123457');
    await p.locator('#purchase-doc [data-doc=attach]').click();await state('error');
    assert.equal(await queued(),false,'One matching ID cannot override a conflicting VIN');
    await el('new-vin').fill('KMHTEST12RA123456');
    await p.locator('#purchase-doc [data-doc=attach]').click();await state('done');
    assert.equal(await queued(),true,'Explicit attachment requires a verified match');
    await el('new-plate').fill('873가0348');
    assert.equal(await p.evaluate(()=>SnotePurchaseDocument.validate()?.field.id),'new-plate');
    await el('new-plate').fill('');await el('new-vin').fill('');
    await el('purchase-doc-tax-grossWeightKg').fill('2017');
    await select('invalid');await state('error');
    assert.equal(await queued(),false,'Rejected replacement clears the previous attachment');
    assert.equal(await el('purchase-doc-tax-grossWeightKg').inputValue(),'2017','Keep manual specifications');
    assert.equal(calls,6+catalogueCases.length);
    reply=null;
  }else await el('new-registration-format').fill('1003');
  const priorCalls=calls;
  const originalSize=await select(width===390?'sideways':'usage-row');
  await state('done');
  assert.equal(await el('new-plate').inputValue(),'872가0348');
  assert.equal(await el('new-vin').inputValue(),'KMHTEST12RA123456');
  assert.equal(await queued(),false);
  const attachButton=p.locator('#purchase-doc [data-doc=attach]');
  await attachButton.click();await state('done');assert.equal(await queued(),true);
  await attachButton.click();assert.equal(await queued(),false);
  await attachButton.click();await state('done');assert.equal(await queued(),true);
  if(width===1440)assert.equal(await el('purchase-doc-tax-grossWeightKg').inputValue(),'2017');
  assert.equal(await el('registration-crop').isVisible(),false);
  assert(await pick.isEnabled());
  assert.equal(calls,priorCalls+1);
  for(const [key,value] of [['plate','872가0349'],['vin','']]){
    const field=el('new-'+key),before=await field.inputValue();
    await field.fill(value);
    assert.equal(await p.evaluate(()=>SnotePurchaseDocument.validate()?.field.id),'new-'+key);
    await field.fill(before);
  }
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
  await el('new-buy').fill('27000000');
  await p.waitForFunction(()=>!document.getElementById('pv-match').textContent.includes('조회 중'));
  assert.equal(await el('new-acquisitionTax').inputValue(),'0');
  const provisional=await p.evaluate(()=>SnotePurchaseTax.read());
  assert.equal(provisional.provisional,true);
  assert.equal(provisional.relief,'stockExempt');
  assert.equal(provisional.standardWon,null);
  await el('new-tax-standard-box').locator('summary').click();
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
  assert.equal(row.costs.acquisitionTax,357000);assert.equal(calls,priorCalls+1);
  assert.equal(row.inventoryAcquisitionTax.valuation.method,'tesla-003-2027');
  console.log('PASS inline',width);
 }catch(e){
   console.log(await p.evaluate(()=>['#purchase-doc [role=status]','#purchase-registration-message','#pv-match','#new-tax-result','#new-grade','#purchase-doc-tax-count'].map(q=>document.querySelector(q)?.textContent?.slice(0,120))),f.errors.slice(0,2));throw e;
 }finally{fs.rmSync(samples,{recursive:true,force:true});await finish(f);}
}
(async()=>{
 const db=await database();await db.exec("set role authenticated;set fixture.session='active';set fixture.actor='dealer'");
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking']});
 setBrowser(browser);try{for(const w of [1440,390])await run(db,w);}finally{await browser.close();await db.close();}
})().catch(e=>{console.error(e.stack?.slice(0,480));process.exitCode=1;});
