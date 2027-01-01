'use strict';
// Run the actual registration screens and cloud bridge. Only the camera,
// OCR engine and remote RPC results are synthetic, with all HTTP intercepted.
const assert=require('node:assert/strict');
const {chromium}=require('./encar/node_modules/playwright');
const {fixture,setBrowser,finish}=require('./encar/browser-smoke.cjs');
const {attach}=require('./registration-synthetic.cjs');

async function run(){
 const f=await fixture(390,null,{lookupUnavailable:true}),p=f.page;
 const values=prefix=>p.evaluate(prefix=>['make','group','generation','grade'].map(k=>document.getElementById(prefix+'-'+k).value),prefix);
 const count=()=>p.evaluate(()=>__formatChecks.length);
 let title='',calls=0;
 try{
  await attach(p,'upright',null,true);
  await p.route('**/api/ocr',async route=>{
   calls++;
   const fields={model:title,registrationFormat:'QA20-X'};
   await route.fulfill({json:{ok:true,engine:'google-vision',fields,taxEvidence:{...fields,conflicts:[]}}});
  });
  await p.evaluate(async()=>{
   await snote2184EnsureCatalog();
   await closeVehicle({discard:true,animate:false});
   const car=cars[0];
   mediaByCar[car.id]=[{id:'doc',ownerId:car.ownerId,carId:car.id,group:'registration',blob:syntheticDocument}];
   const client=__encarFixtureState.client,prior=client.rpc;
   const {familyCode}=SnoteRegistrationCatalog.classify('그랜저');
   window.__formatChecks=[];
   client.rpc=async(name,args)=>{
    if(name!=='snote_vehicle_format_compare')return prior(name,args);
    __formatChecks.push([args.p_format,!!args.p_plate_key,args.p_family_code,!!args.p_car_id]);
    return {data:{familyCode,sampleCount:6,topCount:5,confirmedCount:6},error:null};
   };
   window.__readPlate=car.plate;
   window.Tesseract={createWorker:async()=>{
    let vin=false;
    return {setParameters:async options=>{vin=!!options.tessedit_char_whitelist;},
      recognize:async()=>({data:{text:vin?'':window.__readPlate,confidence:99}}),terminate:async()=>{}};
   }};
   openVehicle(car.id);
  });
  const initial=await p.evaluate(()=>cars[0].model);
  await p.evaluate(()=>snote334AnalyzeSavedRegistration());
  assert.deepEqual(await values('detail'),['현대','그랜저','','']);
  assert.equal(await p.evaluate(()=>getDetailModel().model),initial);
  assert.equal(await p.evaluate(()=>snoteVehicleHasChanges()),true);
  assert.equal(await p.evaluate(()=>!!cars[0].group),false,'An inferred family must remain a draft');
  assert.deepEqual(await p.evaluate(()=>__formatChecks),[['QA20-X',true,null,false]]);
  assert.equal(await p.evaluate(()=>saveVehicleCosts({closeAfterSave:false})),true);
  assert.deepEqual(await p.evaluate(()=>[cars[0].model,cars[0].make,cars[0].group,snote334IndependentFamily(cars[0])]),
    [initial,'현대','그랜저',false]);
  assert.equal(await count(),1,'Saving an inferred family cannot cast another vote');
  await p.evaluate(()=>{window.__readPlate=cars[1].plate;return snote334AnalyzeSavedRegistration();});
  assert.equal(await count(),1,'A conflicting identifier cannot record a sample');
  await p.evaluate(async()=>{
   await closeVehicle({discard:true,animate:false});
   await navigate('buy');
   window.__readPlate='';
  });
  const wizard=async()=>{
   await p.evaluate(()=>{
    openAutoRegistration();
    const dt=new DataTransfer(),el=document.getElementById('zc-auto-reg-file');
    dt.items.add(new File([syntheticDocument],'mock.png',{type:'image/png'}));
    el.files=dt.files;
    el.dispatchEvent(new Event('change',{bubbles:true}));
   });
   await p.waitForFunction(()=>!zc77Busy&&snote200LastMode==='google');
  };
  await wizard();
  await p.evaluate(()=>continueAutoRegistration());
  assert.deepEqual(await values('new'),['현대','그랜저','','']);
  assert.equal(await count(),2,'Proceeding must reuse the comparison');
  assert.deepEqual(await p.evaluate(()=>__formatChecks[1]),['QA20-X',false,null,false]);
  await p.evaluate(()=>closeAdd());
  title='쏘렌토';
  await wizard();
  await p.evaluate(()=>continueAutoRegistration());
  assert.deepEqual(await values('new'),['','','',''],'Conflicting family evidence blocks a name-only fallback');
  assert.equal(await count(),3);
  await p.evaluate(()=>closeAdd());
  title='';
  await wizard();
  await p.locator('#zc-auto-reg-registrationFormat').fill('QA20-Y');
  await p.evaluate(()=>continueAutoRegistration());
  assert.deepEqual(await values('new'),['','','',''],'Edited format invalidates the previous answer');
  assert.equal(await count(),4);
  assert.equal(calls,5);
  console.log('PASS verified detail draft, save without feedback, identifier mismatch, wizard reuse, conflict and edited format');
 }finally{await finish(f);}
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',
  args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking']});
 setBrowser(browser);
 try{await run();}finally{await browser.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
