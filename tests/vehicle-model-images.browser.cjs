'use strict';
// Local fixture intercepts all HTTP. The catalog response and photo store are synthetic.
const assert=require('node:assert/strict');
const {chromium}=require('./encar/node_modules/playwright');
const {fixture,setBrowser,finish}=require('./encar/browser-smoke.cjs');
const id='bravi-1f9a316a8d3e5d0c0c39cf5f',version='bravi-20261210-v1';

// Hold the bridge response until the list, account or actual photo has changed.
// These checks run against the real catalog bridge's session/context guard.
async function legacyAndRaces(p,thumb){
 const first=thumb(1),image=first.locator('img');
 const pending=()=>p.waitForFunction(()=>typeof __legacyModels.release==='function',null,{timeout:6000});
 const probe=await p.evaluate(()=>{
  const canvas=document.createElement('canvas');canvas.width=400;canvas.height=250;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#154f72';ctx.fillRect(40,40,320,170);
  const webp=canvas.toDataURL('image/webp').split(',')[1];
  const state=window.__legacyModels={queries:[],release:null};
  state.scan=()=>SnoteModelImages.scan(document.getElementById('list-screen'));
  state.finish=async()=>{
   const release=state.release;state.release=null;release();
   await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
  };
  window.snoteVehicleTaxonomyBridge.modelImages=async(context,queries)=>{
   if(!context?.key||context.key!==window.snoteVehicleTaxonomyBridge.context()?.key)throw Error('Wrong lookup scope');
   const hits=queries.map((q,idx)=>({idx,webp})).filter(({idx})=>/G29|W213/i.test(JSON.stringify(queries[idx])));
   if(hits.length){
    state.queries.push(...structuredClone(queries));
    await new Promise(resolve=>state.release=resolve);
   }
   return hits;
  };
  const car=cars.find(c=>c.id==='encar-car-1');
  Object.assign(car,{make:'BMW',group:'Z4',generation:'Z4 G29',grade:'',subgrade:'',
   model:'BMW Z4 G29',vin:'WBAFAKE0123456789',memo:'private-memo-marker',
   taxonomyCatalogRef:{researchId:'research-abc',datasetVersion:'legacy-v1',user:'private-user-marker'}});
  const key=SnoteModelImages.key(car);
  renderCars();
  return {key,privateValues:[car.id,car.plate,car.vin,car.memo,car.ownerId,currentUser.name,car.taxonomyCatalogRef.user]};
 });
 assert(probe.key,'A legacy research ID must not discard an identifiable generation');
 assert.match(JSON.stringify(JSON.parse(probe.key)),/G29/i);
 await pending();
 const requests=await p.evaluate(()=>__legacyModels.queries);
 assert(requests.some(q=>/G29/i.test(JSON.stringify(q))),'Legacy generation reached the RPC');
 const encoded=JSON.stringify([requests,JSON.parse(probe.key)]);
 for(const value of probe.privateValues.filter(Boolean))assert(!encoded.includes(value),'Only catalog identifiers may leave the vehicle list');
 assert.equal(await image.getAttribute('data-model-key'),probe.key);
 // A response that arrives while the session is unavailable must not stick in the cache.
 const stale=await p.evaluate(async()=>{
  const s=__encarFixtureState;s.ready=false;s.loading=true;
  try{
   await __legacyModels.finish();
   return document.querySelectorAll('#list-screen [data-model-image]').length;
  }finally{s.loading=false;s.ready=true;}
 });
 assert.equal(stale,0);
 await p.evaluate(()=>__legacyModels.scan());
 await pending();
 assert((await p.evaluate(()=>__legacyModels.queries.length))>requests.length,'Ready session retries stale requests');
 await p.evaluate(()=>__legacyModels.finish());
 await first.locator('img[data-model-image]').waitFor({state:'visible',timeout:6000});
 assert.equal(await image.evaluate(async e=>{await e.decode();return e.naturalWidth;}),400);
 // A revoked member must receive neither a stale result nor a fresh query.
 await p.evaluate(()=>{
  const car=cars.find(c=>c.id==='encar-car-1');
  Object.assign(car,{make:'벤츠',group:'E클래스',generation:'E클래스 W213',model:'벤츠 E클래스 W213',
   taxonomyCatalogRef:{researchId:'research-old-mercedes'}});
  renderCars();
 });
 await pending();
 const denied=await p.evaluate(async()=>{
  const member=__encarFixtureState.members[0],n=__legacyModels.queries.length;
  member.active=false;
  try{
   await __legacyModels.finish();
   __legacyModels.scan();await Promise.resolve();
   return [document.querySelectorAll('#list-screen [data-model-image]').length,__legacyModels.queries.length-n];
  }finally{member.active=true;}
 });
 assert.deepEqual(denied,[0,0]);
 await p.evaluate(()=>__legacyModels.scan());
 await pending();
 // A real photo added before the outstanding catalog response always wins.
 const cover=await p.evaluate(async()=>{
  const car=cars.find(c=>c.id==='encar-car-1'),canvas=document.createElement('canvas');
  const url=URL.createObjectURL(await new Promise(done=>canvas.toBlob(done,'image/png')));
  mediaObjectUrls.push(url);
  mediaByCar[car.id]=[{id:'late-cover',ownerId:car.ownerId,carId:car.id,group:'photos',filename:'late.png',createdAt:2,url}];
  covers[car.id]='late-cover';renderCars();await __legacyModels.finish();return url;
 });
 assert.equal(await image.getAttribute('src'),cover);
 assert.equal(await image.getAttribute('data-model-image'),null);
 assert.equal(await p.evaluate(()=>__encarFixtureWrites.length),0);
}
async function check(width){
 const f=await fixture(width,null,{lookupUnavailable:true}),p=f.page;
 try{
  await p.setViewportSize({width,height:width===390?844:900});
  await p.evaluate(async({id,version})=>{
   await closeVehicle({discard:true});
   const canvas=document.createElement('canvas');canvas.width=400;canvas.height=250;
   const ctx=canvas.getContext('2d');ctx.fillStyle='#216193';ctx.fillRect(12,55,376,154);
   const webp=canvas.toDataURL('image/webp').split(',')[1];
   window.__modelRequests=[];
   window.snoteVehicleTaxonomyBridge.modelImages=async(context,queries)=>{
    if(!context?.key||context.key!==window.snoteVehicleTaxonomyBridge.context()?.key)throw Error('Missing session scope');
    __modelRequests.push(...queries);
    return queries.map((q,idx)=>({idx,webp,similar:q.fallback==='0726'}))
     .filter(({idx,similar})=>similar||queries[idx].generation==='카니발 4세대');
   };
   await window.SnoteVehicleCatalog.ready;
   const ref=window.SnoteVehicleCatalog.reference(id);
   if(ref?.datasetVersion!==version)throw Error('Test catalog changed');
   const [first,second]=cars;
   Object.assign(first,{make:ref.make,group:ref.group,generation:ref.model,grade:ref.grade,subgrade:ref.subgrade,
    model:'기아 카니발 4세대',taxonomyCatalogRef:ref});
   Object.assign(second,{make:'포드',group:'트랜짓 커넥트',generation:'트랜짓 커넥트',grade:'2.0',subgrade:'1세대',
    model:'포드 트랜짓 커넥트',taxonomyCatalogRef:null});
   mediaByCar={[first.id]:[],[second.id]:[]};covers={};
   window.__originalStore=JSON.stringify({cars,mediaByCar,covers,writes:__encarFixtureWrites});
   window.snote236ResetPagination();navigate('buy');
  },{id,version});
  const mode=width===390?'cards':'list';
  if(await p.locator('#list-screen').getAttribute('data-vehicle-view')!==mode)await p.locator('#snote-vehicle-view-switch').click();
  const thumb=n=>p.locator('#list-screen .car-thumb:visible').filter({has:p.locator('[data-snote-list-photo="encar-car-'+n+'"]')});
  const featured=thumb(1).locator('img[data-model-image]'),unknown=thumb(2).locator('img');
  const size=locator=>locator.evaluate(e=>{
   const rect=e.getBoundingClientRect();
   return [rect.width,rect.height,e.parentElement.getBoundingClientRect().height];
  });
  const checkDefault=async()=>{
   await featured.waitFor({state:'visible',timeout:8000});
   const props=await featured.evaluate(async e=>{await e.decode();return [e.naturalWidth,e.naturalHeight,getComputedStyle(e).objectFit,e.alt];});
   assert.deepEqual(props.slice(0,3),[400,250,'contain']);assert.match(props[3],/기본 이미지/);
   const box=await featured.evaluate(e=>{
    const t=e.parentElement,css=getComputedStyle(t),rect=e.getBoundingClientRect();
    return [rect.width,rect.height,css.backgroundColor,css.backgroundImage,css.borderTopWidth,
     getComputedStyle(e).backgroundColor,t.getBoundingClientRect().bottom-rect.bottom];
   });
   const transparent='rgba(0, 0, 0, 0)',expectedWidth=width===390?96:80;
   assert.deepEqual(box,[expectedWidth,expectedWidth*250/400,transparent,'none','0px',transparent,12]);
   assert.match(await thumb(1).evaluate(e=>getComputedStyle(e,'::after').content),/참고 이미지/);
   assert.match(await unknown.getAttribute('src'),/vehicle-placeholder\.webp/);
   assert.equal(await unknown.getAttribute('data-model-image'),null);
  };
  await checkDefault();
  const referenceSize=await size(featured);
  const requests=await p.evaluate(()=>__modelRequests);
  assert(requests.some(q=>q.make==='기아'&&q.family==='카니발'&&q.generation==='카니발 4세대'&&q.id===id&&q.version===version));
  assert(!JSON.stringify(requests).includes('12가3456'),'No license plate in model image requests');
  const source=await featured.getAttribute('src');
  await thumb(1).locator('[data-snote-list-photo]').click();
  await p.waitForFunction(()=>document.getElementById('zoom-overlay').dataset.imageState==='ready',null,{timeout:6000});
  assert.equal(await p.locator('#zoom-image').getAttribute('src'),source);
  assert.match(await p.locator('#zoom-image-frame').evaluate(e=>getComputedStyle(e,'::after').content),/참고 이미지/);
  assert.equal(await p.locator('#zoom-image-frame').evaluate(e=>getComputedStyle(e).backgroundColor),'rgba(0, 0, 0, 0)');
  assert.equal(await p.locator('#vehicle-overlay').isVisible(),false);
  await p.keyboard.press('Escape');await p.locator('#zoom-overlay').waitFor({state:'hidden'});
  const real=await p.evaluate(async()=>{
   const canvas=document.createElement('canvas');canvas.width=640;canvas.height=320;
   const url=URL.createObjectURL(await new Promise(resolve=>canvas.toBlob(resolve,'image/png')));
   const car=cars.find(c=>c.id==='encar-car-1');
   mediaObjectUrls.push(url);
   mediaByCar[car.id]=[{id:'synthetic-photo',carId:car.id,ownerId:car.ownerId,group:'photos',filename:'cover.png',createdAt:1,url}];
   covers[car.id]='synthetic-photo';renderCars();return url;
  });
  const actual=thumb(1).locator('img');
  await actual.evaluate(e=>e.decode());
  assert.equal(await actual.getAttribute('src'),real);assert.equal(await actual.getAttribute('data-model-image'),null);
  assert.deepEqual(await size(actual),referenceSize);
  assert.equal(await actual.evaluate(e=>getComputedStyle(e).objectFit),'cover');
  assert.doesNotMatch(await thumb(1).evaluate(e=>getComputedStyle(e,'::after').content),/참고 이미지/);
  await thumb(1).locator('[data-snote-list-photo]').click();
  await p.waitForFunction(()=>document.getElementById('zoom-overlay').dataset.imageState==='ready',null,{timeout:6000});
  assert.equal(await p.locator('#zoom-image').getAttribute('src'),real);
  assert.deepEqual(await p.locator('#zoom-image').evaluate(e=>[e.naturalWidth,e.naturalHeight]),[640,320]);
  await p.keyboard.press('Escape');await p.locator('#zoom-overlay').waitFor({state:'hidden'});
  await p.evaluate(()=>{mediaByCar['encar-car-1']=[];delete covers['encar-car-1'];renderCars();});
  await checkDefault();
  assert(await p.evaluate(()=>__originalStore===JSON.stringify({cars,mediaByCar,covers,writes:__encarFixtureWrites})),
   'Default images must not become actual vehicle media or trigger writes');
  await p.evaluate(()=>{
   Object.assign(cars.find(c=>c.id==='encar-car-2'),{make:'BYD',group:'씰',model:'BYD SEAL',generation:'SEAL'});
   renderCars();
  });
  await thumb(2).locator('img[data-model-image="similar"]').waitFor({state:'visible',timeout:6000});
  assert.deepEqual(await size(thumb(2).locator('img')),referenceSize);
  assert.equal(await thumb(2).evaluate(e=>getComputedStyle(e,'::after').content),'none');
  assert.doesNotMatch(await thumb(2).locator('img').evaluate(e=>e.title+' '+e.alt),/유사\s*차량/);
  await thumb(2).locator('[data-snote-list-photo]').click();
  await p.waitForFunction(()=>document.getElementById('zoom-overlay').dataset.imageState==='ready',null,{timeout:6000});
  assert.equal(await p.locator('#zoom-image-frame').evaluate(e=>getComputedStyle(e,'::after').content),'none');
  assert.doesNotMatch(await p.locator('#zoom-image').getAttribute('alt'),/유사\s*차량/);
  await p.keyboard.press('Escape');await p.locator('#zoom-overlay').waitFor({state:'hidden'});
  await p.evaluate(()=>{Object.assign(cars.find(c=>c.id==='encar-car-2'),{make:'포드',group:'트랜짓 커넥트',generation:'트랜짓 커넥트',model:'포드 트랜짓 커넥트'});renderCars();});
  await legacyAndRaces(p,thumb);
  console.log('PASS',width,'legacy lookup, retry, access and late photo guards');
  console.log('PASS',width,'catalog thumbnail, missing match, preview, real photo priority and removal');
 }finally{await finish(f);}
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
 setBrowser(browser);
 try{for(const width of [1440,390])await check(width);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
