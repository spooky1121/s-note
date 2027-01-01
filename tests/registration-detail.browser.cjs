'use strict';
// Synthetic form, in-memory cloud fixture, no live authentication, storage or OCR.
const assert=require('node:assert/strict');
const {chromium}=require('./encar/node_modules/playwright');
const {fixture,setBrowser,finish}=require('./encar/browser-smoke.cjs');
const {attach}=require('./registration-synthetic.cjs');
const {parseDocument}=require('../functions/api/ocr.js');
const {extractRegistrationReport,fillEmptyRegistrationFields}=require('../functions/_shared/registration-extract.mjs');
const annotation={text:'차명 Model Y Long Range ⑤ 형식 및 모델연도 003 2025\n제작연월 2024-11'};
const fields=parseDocument(annotation);
const {extra,taxEvidence}=extractRegistrationReport(annotation,fields,true);
fillEmptyRegistrationFields(fields,extra);
assert.equal(taxEvidence.registrationFormat,'003');
assert.equal(taxEvidence.modelYear,'2025');
const evidence={...taxEvidence,firstRegistrationDate:'2025-02-01',vehicleType:'중형 승용',
  usage:'자가용',origin:'외산',fuelType:'전기',engineType:'3D3',seatingCapacity:5,maxPayloadKg:0,displacementCc:1998,
  grossWeightKg:2500,specManagementNumber:'A08-1-00115-0237-1321'};
async function check(width){
  const f=await fixture(width,null,{lookupUnavailable:true}),p=f.page,el=id=>p.locator('#'+id);
  p.setDefaultTimeout(8000);
  let calls=0,sent;
  try{
    await attach(p,width===1440?'usage-row':'sideways',null,true);
    await p.evaluate(async ({model,width})=>{
      await zc86Cloud.flush();
      await closeVehicle({discard:true,animate:false});
      const car=cars[0];
      Object.assign(car,{year:2025,registrationFormat:'003',model,vehicleMemo:'기존 메모'});
      if(width===390)car.vin='';
      car.costs={...car.costs,acquisitionTax:width===390?304500:0};
      car.inventoryAcquisitionTax={mode:'manual',valuation:{identity:{modelYear:'2023'}}};
      car.registrationDates={acquiredOn:'2026-01-02',manufactureYear:'2024'};
      if(width===390)Object.assign(car.registrationDates,{modelYear:'2025',firstRegistrationDate:'2025-02-01'});
      const wire=cars.map(SnoteMoney.storeCar);
      // Seed both sides of the synthetic cache before testing the protected
      // tax snapshot, as a real load would.
      localStorage.setItem(carsStoreKey(car.ownerId),JSON.stringify(wire));
      await zc86Cloud.flush();
      __encarFixtureWrites.length=0;
      __encarFixtureCars=structuredClone(wire);
      mediaByCar[car.id]=[{id:'doc',ownerId:car.ownerId,carId:car.id,group:'registration',blob:syntheticDocument}];
      openVehicle(car.id);
    },{model:fields.model,width});
    const baseline=await p.evaluate(()=>structuredClone(cars[0]));
    await p.evaluate(mode=>{
      window.__identity=mode;
      window.Tesseract={createWorker:async()=>{
        let vin=false,attempt=0;
        return {
          setParameters:async params=>{vin=!!params.tessedit_char_whitelist;},terminate:async()=>{},
          recognize:async()=>({data:{confidence:vin&&__identity==='new-vin'?[71,88,76,89][attempt++]:99,text:__identity==='unknown'?'':vin?
            (__identity==='new-vin'?'KMHXX00XXEU000001':''):cars[__identity==='mismatch'?1:0].plate}})
        };
      }};
    },width===320?'unknown':width===390?'new-vin':'match');
    await p.route('**/api/ocr',async route=>{
      const req=route.request();
      assert.equal(req.headers()['x-snote-tax-evidence'],'1');
      calls++;
      sent=req.postDataBuffer().toString('base64');
      // Model an unexpected ID in the masked response. Even if it agrees
      // with the record, a local mismatch or missing ID must take priority.
      const echoed=width===320||(width===1440&&calls===1);
      await route.fulfill({json:{ok:true,engine:'google-vision',fields:echoed?{...fields,plate:baseline.plate}:fields,taxEvidence:evidence}});
    });
    const toggle=el('detail-registration-extract'),panel=el('detail-registration-evidence');
    assert(await toggle.isVisible());
    await toggle.click();
    assert(await panel.isVisible());
    assert.equal(calls,0);
    assert.deepEqual(await p.evaluate(()=>{
      const car=cars[0],other=cars[1],previous=other.plate;
      const check=fields=>SnoteRegistrationDetail.verified(car,fields);
      const result=[check({plate:car.plate}),check({plate:car.plate,vin:'KMHXX00XXEU000001'}),check({})];
      other.plate=car.plate;result.push(check({plate:car.plate}));other.plate=previous;
      return result;
    }),[true,false,false,false]);
    if(width===320){
      await el('detail-evidence-tax-engineType').fill('!bad!');
      assert.equal(await p.evaluate(()=>saveVehicleCosts({closeAfterSave:false})),false);
      assert.equal(await p.evaluate(()=>__encarFixtureWrites.length),0);
      await el('detail-evidence-tax-engineType').fill('');
      await p.evaluate(async()=>{
        await closeVehicle({discard:true,animate:false});openVehicle(cars[0].id);
        document.getElementById('detail-year').value='';
        await snote334RegistrationUploadOCR(null,activeCarId,{recordId:'doc',fields:{
          year:'2022',manufactureYearMonth:'2023-03',
          taxEvidence:{firstRegistrationDate:'2022-03-11',modelYear:'2021',conflicts:['modelYear','manufactureYear']}
        }});
      });
      assert.equal(await el('detail-year').inputValue(),'');
      assert.equal(await el('detail-manufacture-year-month').inputValue(),'');
      assert.equal(await el('detail-evidence-tax-modelYear').inputValue(),'');
      await p.evaluate(async()=>{await closeVehicle({discard:true,animate:false});openVehicle(cars[0].id);});
      await toggle.click();
    }
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&document.querySelector('#detail-registration-evidence').scrollWidth<=document.querySelector('#detail-registration-evidence').clientWidth+1));
    if(width===1440){
      await p.evaluate(()=>{window.__identity='mismatch';return snote334AnalyzeSavedRegistration();});
      assert.equal(calls,1);
      assert.match(await el('detail-registration-analysis').textContent(),/달라 입력하지/);
      assert.equal(await p.evaluate(()=>snoteVehicleHasChanges()||__encarFixtureWrites.length>0),false);
      assert.equal(await el('detail-evidence-model').inputValue(),'');
      await p.evaluate(()=>{window.__identity='match';});
    }
    const expectedCalls=calls+1;
    if(width===390)await el('detail-memo').fill('수정 중');
    await el('detail-vin-autofill').click();
    await p.waitForFunction(()=>!snote334RegistrationJob);
    assert.equal(calls,expectedCalls);
    const privacy=await p.evaluate(async bytes=>{
      const pixels=await createImageBitmap(new Blob([Uint8Array.from(atob(bytes),c=>c.charCodeAt())]));
      const canvas=document.createElement('canvas');canvas.width=pixels.width;canvas.height=pixels.height;
      const ctx=canvas.getContext('2d');ctx.drawImage(pixels,0,0);pixels.close();
      const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data;
      let red=0,blue=0;
      for(let i=0;i<rgba.length;i+=4){
        if(rgba[i]>rgba[i+1]+90&&rgba[i]>rgba[i+2]+90)red++;
        if(rgba[i+2]>rgba[i+1]+90&&rgba[i+2]>rgba[i]+90)blue++;
      }
      return {red,blue};
    },sent);
    assert.deepEqual(privacy,{red:0,blue:0});
    assert.equal(await el('detail-evidence-tax-make').inputValue(),'테슬라');
    assert.equal(await el('detail-evidence-tax-maxPayloadKg').inputValue(),'0');
    assert.match(await el('detail-evidence-tax-count').innerText(),/16\/16/);
    const writes=()=>p.evaluate(()=>__encarFixtureWrites.length);
    if(width!==1440){
      assert.equal(await writes(),0,'Existing draft or missing identifier prevents auto-save');
      if(width===390){
        assert.equal(await el('detail-vin').inputValue(),'KMHXX00XXEU000001','The missing VIN is a locally read draft');
        assert.equal(await el('detail-memo').inputValue(),'수정 중');
        await el('detail-evidence-tax-seatingCapacity').fill('7');
        assert.equal(await p.evaluate(()=>SnoteRegistrationDetail.patch(cars[0]).registrationDates),undefined);
        await el('detail-evidence-tax-modelYear').fill('2024');
        assert.deepEqual(await p.evaluate(()=>SnoteRegistrationDetail.patch(cars[0]).registrationDates),
          {...baseline.registrationDates,modelYear:'2024'});
        await el('detail-evidence-tax-firstRegistrationDate').fill('2025-03-12');
      }
      assert(await p.evaluate(()=>saveVehicleCosts({closeAfterSave:false})));
    }else{
      assert.equal(await writes(),1,'Only the verified, clean registration patch can auto-save');
      const after=await p.evaluate(()=>structuredClone(cars[0]));
      assert.deepEqual({...after,registrationDates:undefined,registrationEvidence:undefined,manufactureYearMonth:undefined},
        {...baseline,registrationDates:undefined,registrationEvidence:undefined,manufactureYearMonth:undefined});
      assert.equal(await p.evaluate(()=>snoteVehicleHasChanges()),false);
    }
    assert.equal(await writes(),1);
    const {car,ref}=await p.evaluate(()=>{
      const car=SnoteMoney.car(__encarFixtureCars[0]);
      return {car,ref:SnoteRegistrationComparison.reference(car)};
    });
    const saved=car.registrationEvidence;
    const dates=width===390?{modelYear:'2024',firstRegistrationDate:'2025-03-12'}:{modelYear:'2025',firstRegistrationDate:'2025-02-01'};
    assert.deepEqual(car.registrationDates,{...baseline.registrationDates,...dates});
    for(const key in dates){
      assert.equal(saved[key],dates[key]);
      assert.equal(ref[key],dates[key]);
    }
    assert.equal(car.costs.acquisitionTax,baseline.costs.acquisitionTax);
    assert.deepEqual(car.inventoryAcquisitionTax,baseline.inventoryAcquisitionTax);
    assert.equal(saved.seatingCapacity,width===390?7:5);
    assert.equal(saved.maxPayloadKg,0);
    assert.equal(saved.format,'003');
    assert.equal(saved.name,fields.model);
    await p.evaluate(async()=>{await closeVehicle({discard:true,animate:false});openVehicle(cars[1].id);});
    assert.equal(await el('detail-evidence-tax-make').inputValue(),'');
    await p.evaluate(async()=>{await closeVehicle({discard:true,animate:false});openVehicle(cars[0].id);});
    await toggle.click();
    assert.equal(await el('detail-evidence-tax-seatingCapacity').inputValue(),String(saved.seatingCapacity));
    for(const key in dates)assert.equal(await el('detail-evidence-tax-'+key).inputValue(),dates[key]);
    // A repeat scan may add evidence but cannot erase an earlier correction.
    await p.evaluate(({fields,taxEvidence})=>snote334RegistrationUploadOCR(null,activeCarId,{
      recordId:'doc',fields:{...fields,taxEvidence}
    }),{fields,taxEvidence:{...evidence,seatingCapacity:9}});
    assert.equal(await el('detail-evidence-tax-seatingCapacity').inputValue(),String(saved.seatingCapacity));
    assert(await el('detail-evidence-tax-conflict').isVisible());
    assert.equal(await writes(),1);
    await attach(p,'blank',null,true);
    await p.evaluate(()=>{mediaByCar[activeCarId][0].blob=syntheticDocument;return snote334AnalyzeSavedRegistration();});
    assert.equal(calls,expectedCalls,'Never fall back to the full document');
    assert.equal(await writes(),1);
    await p.evaluate(()=>{currentUser.role='accountant';updateVehicleVINAction();});
    assert(await toggle.isHidden()&&await panel.isHidden());
    assert.equal(await p.evaluate(()=>snote334AnalyzeSavedRegistration()),false);
    await p.evaluate(()=>{currentUser.role='dealer';updateVehicleVINAction();});
    console.log('PASS registration detail',width);
  }catch(error){
    console.error(await p.evaluate(()=>({message:document.getElementById('detail-registration-analysis')?.textContent,
      count:document.getElementById('detail-evidence-tax-count')?.textContent,
      missing:[...document.querySelectorAll('#detail-registration-evidence input,#detail-registration-evidence select')].filter(x=>x.value==='').map(x=>x.id),
      dirty:snoteVehicleHasChanges(),writes:__encarFixtureWrites.length})),f.errors.slice(0,1));throw error;
  }finally{await finish(f);}
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',
    args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking']});
  setBrowser(browser);
  try{for(const width of [1440,390,320])await check(width);}finally{await browser.close();}
})().catch(e=>{console.error(e.stack.slice(0,680));process.exitCode=1;});
