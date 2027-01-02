'use strict';
// Retake guidance, contradiction holds and typed values on the purchase
// screen. Synthetic page, local replies. No customer photo or real endpoint.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium}=require('./encar/node_modules/playwright');
const {setBrowser,finish}=require('./encar/browser-smoke.cjs');
const W=require('./registration-wizard.browser.cjs');
const {attach}=require('./registration-synthetic.cjs');
const source=fs.readFileSync(require.resolve('../assets/purchase-document.js'),'utf8');
async function run(width){
 const f=await W.setup(width),p=f.page,el=id=>p.locator('#'+id);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'snote-hold-'));
 let calls=0,evidence;
 p.setDefaultTimeout(15000);
 try{
  await p.evaluate(()=>{
    window.Tesseract={createWorker:async()=>{let vin=false;return {
      setParameters:async o=>{vin=!!o.tessedit_char_whitelist;},
      recognize:async()=>({data:{text:vin?'KMHTEST12RA123456':'872가0348',confidence:99}}),terminate:async()=>{}};}};
    const c=SnoteRegistrationCatalog;window.votes=[];
    window.SnoteRegistrationCatalog=Object.freeze({...c,compareFormat:(q,...rest)=>{votes.push(q);return c.compareFormat(q,...rest);}});
  });
  const fields={model:'Model Y Long Range',registrationFormat:'003',year:'2024',manufactureYearMonth:'2024-02'};
  await p.route('**/api/ocr',route=>{calls++;return route.fulfill({json:{ok:true,engine:'google-vision',fields,taxEvidence:evidence}});});
  await p.evaluate(code=>{
    SnotePurchaseDocument.stop();
    document.getElementById('purchase-doc').remove();document.getElementById('purchase-doc-facts').remove();
    new Function('location',code)({origin:'https://s-note.kr'});
    SnotePurchaseDocument.start(document.querySelector('#purchase-registration-step-1'),true);
  },source);
  const status=p.locator('#purchase-doc [role=status]'),checked=el('purchase-doc-reviewed');
  const message=()=>p.evaluate(()=>SnotePurchaseDocument.validate()?.message||'');
  const normal={vehicleType:'중형 승용',usage:'자가용',origin:'외산',manufacturer:'테슬라',model:'Model Y Long Range',registrationFormat:'003',
    modelYear:'2024',manufactureYearMonth:'2024-02',firstRegistrationDate:'2024-03-02',fuelType:'전기',engineType:'3D3',
    seatingCapacity:5,maxPayloadKg:0,displacementCc:null,grossWeightKg:2354,specManagementNumber:'A08-1-00115-0237-1321',conflicts:[]};
  async function select(reply,change){
    evidence=reply;await attach(p,change==='blank'?'blank':'upright',undefined,true);
    const data=await p.evaluate(async change=>{
      const image=await createImageBitmap(syntheticDocument),c=document.createElement('canvas');
      // Cut above the specification table, as when only the top is photographed.
      c.width=image.width;c.height=change==='cut'?430:image.height;
      c.getContext('2d').drawImage(image,0,0);
      return Array.from(new Uint8Array(await (await new Promise(r=>c.toBlob(r))).arrayBuffer()));
    },change);
    const file=path.join(dir,'page.png');fs.writeFileSync(file,Buffer.from(data));
    const [chooser]=await Promise.all([p.waitForEvent('filechooser'),p.locator('#purchase-doc [data-doc=pick]').click()]);
    await chooser.setFiles(file);
    await p.waitForFunction(()=>['done','error'].includes(document.querySelector('#purchase-doc [role=status]').dataset.state)&&SnotePurchaseDocument.validate()?.message!=='등록증 분석이 끝나면 다음 단계로 진행하세요.');
    return status.textContent();
  }
  const clear=()=>p.locator('#purchase-doc [data-doc=remove]').click();

  await attach(p,'upright',undefined,true);await p.evaluate(()=>{window.syntheticFull=syntheticDocument;});
  // Nothing leaves the device and the next picture is described.
  const frame=await select(normal,'blank');
  assert.match(frame,/경계를 확인하지 못해 사진을 전송하지 않았습니다.*네 모서리.*직접 입력/);assert.equal(calls,0);

  // Erase rules one at a time. Whatever stops the photo must be explained,
  // and every photo that is stopped must stay on the device.
  const stops=await p.evaluate(async()=>{
    const out=[];
    for(const [x,y,w,h] of [[70,165,30,200],[480,165,120,200],[590,165,40,200],[70,165,820,12],[200,165,20,200],[870,165,20,200],[70,290,820,80]]){
      const image=await createImageBitmap(syntheticFull),c=document.createElement('canvas');
      c.width=image.width;c.height=image.height;const g=c.getContext('2d');
      g.drawImage(image,0,0);g.fillStyle='white';g.fillRect(x,y,w,h);
      const file=await new Promise(r=>c.toBlob(r)),crop=await SnoteRegistrationCrop.purchase(file,()=>true);
      out.push({sent:!!crop,advice:SnoteRegistrationCrop.advice(file)});
    }
    const small=document.createElement('canvas');small.width=480;small.height=640;small.getContext('2d').fillRect(0,0,9,9);
    const file=await new Promise(r=>small.toBlob(r));await SnoteRegistrationCrop.purchase(file,()=>true);
    out.push({sent:false,advice:SnoteRegistrationCrop.advice(file),small:true});
    return out;
  });
  if(process.env.SNOTE_SHOW)console.log(stops);
  for(const stop of stops)assert.equal(!!stop.advice,!stop.sent,JSON.stringify(stop));
  assert(stops.filter(x=>!x.sent).length>=3);
  assert.match(stops.at(-1).advice,/사진이 작습니다/);
  assert.equal(await p.evaluate(()=>SnoteRegistrationCrop.advice(null)+SnoteRegistrationCrop.advice(new Blob(['x']))),'');
  assert.equal(calls,0);

  // Agreement: no new prompt and no missing cells.
  const clean=await select(normal);
  assert.doesNotMatch(clean,/비워 둔 칸|다시 찍|판독과 다른/,clean);
  assert.equal(await el('purchase-doc-tax-seatingCapacity').inputValue(),'5');
  assert(await p.evaluate(()=>votes.at(-1).vin==='KMHTEST12RA123456'),'An agreeing photo is compared as before');
  await clear();

  // A cell left empty and a table outside the picture need different actions.
  assert.match(await select({...normal,seatingCapacity:null}),/비워 둔 칸: 승차정원\. 원본을 보고/);
  await clear();
  const cut=await select({...normal,seatingCapacity:null,maxPayloadKg:null,grossWeightKg:null,specManagementNumber:null},'cut');
  assert.match(cut,/하단 제원표를 찾지 못했습니다.*제원관리번호, 승차정원, 총중량, 최대적재량\./);
  assert.doesNotMatch(cut,/배기량/);
  await clear();

  // Contradictory values stay visible for correction but cannot be used yet.
  const held=await select({...normal,vehicleType:'중형 승합',seatingCapacity:1});
  assert.match(held,/승합인데 승차정원이 1명/);
  assert.equal(await p.evaluate(()=>votes.at(-1).vin),undefined,'A contradictory photo casts no vote');
  assert.equal(await el('purchase-doc-tax-seatingCapacity').inputValue(),'1','Never corrected automatically');
  assert(await checked.isVisible());assert.match(await message(),/원본과 대조/);
  assert.equal(await p.evaluate(()=>SnotePurchaseDocument.facts()),null,'Not available to tax or storage');
  await el('purchase-doc-tax-seatingCapacity').fill('11');assert.match(await message(),/원본과 대조/);
  await checked.check();assert.equal(await message(),'');
  assert.equal((await p.evaluate(()=>SnotePurchaseDocument.facts())).seatingCapacity,11);

  // A typed value survives the next photo; the difference is named and held.
  const typed=await select({...normal,vehicleType:'중형 승합',seatingCapacity:1});
  assert.equal(await el('purchase-doc-tax-seatingCapacity').inputValue(),'11');
  assert.match(typed,/직접 입력한 값을 유지했습니다.*승차정원 \(판독 1\)/);
  assert.doesNotMatch(typed,/승합인데/,'The typed value already settles the contradiction');
  assert.match(await message(),/직접 입력한 승차정원 값이 사진 판독과 다릅니다/);
  await checked.check();assert.equal(await message(),'');
  await el('purchase-doc-tax-seatingCapacity').fill('1');
  assert.equal(await checked.isChecked(),false,'An edit withdraws the earlier confirmation');
  await clear();
  assert.equal(await el('purchase-doc-tax-seatingCapacity').inputValue(),'1','Typed values remain after the photo is removed');
  assert.equal(await p.locator('#purchase-doc-facts').evaluate(n=>n.scrollWidth<=n.clientWidth+2),true);
  assert.equal(await p.locator('#purchase-doc').evaluate(n=>n.scrollWidth<=n.clientWidth+2),true);
  console.log('PASS registration holds',width);
 }catch(e){console.log(await p.locator('#purchase-doc [role=status]').textContent().catch(()=>''),f.errors.slice(0,2));throw e;}
 finally{fs.rmSync(dir,{recursive:true,force:true});await finish(f);}
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking']});
 setBrowser(browser);try{for(const w of [1440,390])await run(w);}finally{await browser.close();}
})().catch(e=>{console.error(e.stack?.slice(0,700));process.exitCode=1;});
