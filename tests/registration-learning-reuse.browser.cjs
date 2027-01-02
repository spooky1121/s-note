'use strict';
// The whole loop on the real purchase screen with synthetic replies: a person
// corrects and confirms three cars, the next photo of that type is helped, and
// the help disappears as soon as a source is withdrawn. Nothing real is used.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium}=require('./encar/node_modules/playwright');
const {setBrowser,finish}=require('./encar/browser-smoke.cjs');
const W=require('./registration-wizard.browser.cjs');
const source=fs.readFileSync(require.resolve('../assets/purchase-document.js'),'utf8');
const TRUE={model:'Model Y Long Range',registrationFormat:'003',vehicleType:'중형 승용',usage:'자가용',origin:'외산',manufacturer:'테슬라',
  modelYear:'2024',manufactureYearMonth:null,firstRegistrationDate:'2024-05-02',engineType:'3D3',fuelType:'전기',seatingCapacity:5,maxPayloadKg:0,
  displacementCc:null,grossWeightKg:2354,specManagementNumber:'A08-1-00115-0237-1321'};
async function run(width){
 const f=await W.setup(width),p=f.page,dir=fs.mkdtempSync(path.join(os.tmpdir(),'snote-reuse-')),file=path.join(dir,'page.png');
 fs.writeFileSync(file,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64'));
 const bodies=[];let evidence;
 p.setDefaultTimeout(20000);
 try{
  await p.route('**/api/ocr',route=>{
    bodies.push(JSON.stringify(route.request().headers())+(route.request().postDataBuffer()||'').toString('latin1'));
    return route.fulfill({json:{ok:true,engine:'google-vision',fields:{model:evidence.model||'',registrationFormat:evidence.registrationFormat||''},taxEvidence:evidence}});
  });
  await p.evaluate(source=>{
    SnotePurchaseDocument.stop();
    for(const id of ['purchase-doc','purchase-doc-facts'])document.getElementById(id).remove();
    const crop={...SnoteRegistrationCrop,masked:()=>true,purchase:async file=>({blob:file,hasSpecs:true,layout:'legacy',
      identifiers:async()=>({...reuseIds,directVin:true})})};
    new Function('location','SnoteRegistrationCrop',source)({origin:'https://s-note.kr'},crop);
    SnotePurchaseDocument.start(document.querySelector('#purchase-registration-step-1'),true);
  },source);
  const el=id=>p.locator('#'+id),tax=k=>el('purchase-doc-tax-'+k),checked=el('purchase-doc-reviewed'),status=p.locator('#purchase-doc [role=status]');
  const message=()=>p.evaluate(()=>SnotePurchaseDocument.validate()?.message||'');
  const ids=i=>({plate:'87'+i+'가0348',vin:'5YJYGDEE0RF12345'+i});
  async function scan(i,change={}){
    evidence={...TRUE,...change};await p.evaluate(v=>{window.reuseIds=v;},ids(i));
    const [chooser]=await Promise.all([p.waitForEvent('filechooser'),p.locator('#purchase-doc [data-doc=pick]').click()]);
    await chooser.setFiles(file);
    await p.waitForFunction(()=>['done','error'].includes(document.querySelector('#purchase-doc [role=status]').dataset.state)&&SnotePurchaseDocument.validate()?.message!=='등록증 분석이 끝나면 다음 단계로 진행하세요.');
    return status.textContent();
  }
  async function save(n){
    const next=el('purchase-registration-next');
    if(await el('new-purchase-date').inputValue()==='')await el('new-purchase-date').fill('2027-01-02');
    await next.click();await W.currentStep(p,2);await el('new-buy').fill('27000000');
    await next.click();await W.currentStep(p,3);await el('purchase-registration-complete').click();
    await p.waitForFunction(n=>__registrationSuccessCount>=n,n);
    await p.waitForFunction(()=>!document.getElementById('snote-purchase-registration-success'));
    const row=await p.evaluate(vin=>cars.find(c=>c.vin===vin),ids(n).vin);
    await p.evaluate(()=>openAdd());await W.currentStep(p,1);return row;
  }
  // 1. Three cars, each misread in the same cell, corrected and confirmed once.
  for(let i=1;i<=3;i++){
    const text=await scan(i,{maxPayloadKg:2354,grossWeightKg:null});
    assert.match(text,/승용인데 최대적재량이 2354kg/);assert.match(await message(),/원본과 대조/);
    await tax('maxPayloadKg').fill('0');await tax('grossWeightKg').fill('2354');
    assert.match(await message(),/원본과 대조/,'A correction alone is not a confirmation');
    await checked.check();assert.equal(await message(),'');
    const row=await save(i);
    assert.equal(row.registrationEvidence.reviewed,true,'A corrected and confirmed reading becomes a source');
    assert.equal(row.registrationEvidence.assisted,undefined);assert.equal(row.registrationEvidence.grossWeightKg,2354);
  }
  // 2. The next photo of the type has blanks. Values are suggested, not settled.
  const helped=await scan(4,{grossWeightKg:null,seatingCapacity:null});
  assert.match(helped,/원본을 확인한 같은 제원 차량을 참고해 승차정원, 총중량 값을 제안/);
  assert.equal(await tax('grossWeightKg').inputValue(),'2354');assert.equal(await tax('seatingCapacity').inputValue(),'5');
  assert.equal(await p.evaluate(()=>SnotePurchaseDocument.facts()),null,'Not available to tax or storage before the check');
  // Changing the identity withdraws what depended on it.
  await el('new-vin').fill('5YJ3E1EA0RF999999');
  assert.equal(await tax('grossWeightKg').inputValue(),'');assert.equal(await tax('seatingCapacity').inputValue(),'');
  await el('new-vin').fill('');await p.locator('#purchase-doc [data-doc=remove]').click();
  await scan(4,{grossWeightKg:null});await checked.check();
  const fourth=await save(4);
  assert.equal(fourth.registrationEvidence.assisted,true,'A suggested value never becomes a source');
  // 3. A typed value always stays.
  const open=()=>p.evaluate(()=>{document.getElementById('purchase-doc-facts').open=true;});
  await open();await tax('seatingCapacity').fill('7');
  const typed=await scan(5,{seatingCapacity:null});
  assert.equal(await tax('seatingCapacity').inputValue(),'7');assert.doesNotMatch(typed,/승차정원 값을 제안/);
  await p.locator('#purchase-doc [data-doc=remove]').click();await open();await tax('seatingCapacity').fill('');
  // Restart so the previous typing no longer marks the field.
  const fresh=()=>p.evaluate(()=>{document.activeElement?.blur();SnotePurchaseDocument.stop();for(const id of ['new-plate','new-vin'])document.getElementById(id).value='';
    SnotePurchaseDocument.start(document.querySelector('#purchase-registration-step-1'),true);});
  // 4. A differing number is held although it looks valid.
  await fresh();
  assert.match(await scan(5,{seatingCapacity:6}),/승차정원 판독값은 6인데 원본을 확인한 같은 제원 3대는 5/);
  assert.equal(await tax('seatingCapacity').inputValue(),'6','Shown as read');assert.match(await message(),/원본과 대조/);
  // 5. Withdrawing one source, or records of another dealer, stop the help.
  for(const change of ['withdraw','foreign']){
    await fresh();
    await p.evaluate(({change,vin})=>{window.__keep??=structuredClone(cars);cars=structuredClone(__keep);
      const car=cars.find(c=>c.vin===vin);if(change==='foreign')car.ownerId='another-dealer';else car.registrationEvidence.reviewed=false;},{change,vin:ids(1).vin});
    const text=await scan(6,{grossWeightKg:null});
    assert.equal(await tax('grossWeightKg').inputValue(),'',change);assert.match(text,/비워 둔 칸: 총중량/);
  }
  // 6. A corrected electric fuel waits for the original before any relief.
  await p.evaluate(()=>{cars=structuredClone(__keep);});await fresh();
  assert.match(await scan(7,{registrationFormat:'004',specManagementNumber:'A08-1-00116-0001-1321',restored:['fuelType']}),/연료 글자를 보정해 읽었습니다/);
  assert.match(await message(),/원본과 대조/);
  // 7. Saved vehicles are compared on this device only.
  assert(bodies.length>=9);
  for(const body of bodies)for(const secret of ['5YJYGDEE','가0348','A08-1-00115'])assert(!body.includes(secret),'No identifier or learned value leaves the device');
  assert.equal(await p.locator('#purchase-doc-facts').evaluate(n=>n.scrollWidth<=n.clientWidth+2),true);
  console.log('PASS confirmed corrections are reused and withdrawn',width);
 }catch(e){console.log(await p.locator('#purchase-doc [role=status]').textContent().catch(()=>''),await p.evaluate(()=>document.getElementById('purchase-registration-message')?.textContent),f.errors.slice(0,2));throw e;}
 finally{fs.rmSync(dir,{recursive:true,force:true});await finish(f);}
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking']});
 setBrowser(browser);try{for(const w of [1440,390])await run(w);}finally{await browser.close();}
})().catch(e=>{console.error(e.stack?.slice(0,800));process.exitCode=1;});
