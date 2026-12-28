'use strict';
// Local fixture intercepts all HTTP. The catalog response and photo store are synthetic.
const assert=require('node:assert/strict');
const {chromium}=require('./encar/node_modules/playwright');
const {fixture,setBrowser,finish}=require('./encar/browser-smoke.cjs');
const id='bravi-1f9a316a8d3e5d0c0c39cf5f',version='bravi-20261210-v1';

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
    // An unresolved generation deliberately receives no result.
    return queries.map((q,idx)=>({idx,webp})).filter(({idx})=>queries[idx].generation==='카니발 4세대');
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
  const checkDefault=async()=>{
   await featured.waitFor({state:'visible',timeout:8000});
   const props=await featured.evaluate(async e=>{await e.decode();return [e.naturalWidth,e.naturalHeight,getComputedStyle(e).objectFit,e.alt];});
   assert.deepEqual(props.slice(0,3),[400,250,'contain']);assert.match(props[3],/기본 이미지/);
   assert.match(await unknown.getAttribute('src'),/vehicle-placeholder\.webp/);
   assert.equal(await unknown.getAttribute('data-model-image'),null);
  };
  await checkDefault();
  const requests=await p.evaluate(()=>__modelRequests);
  assert(requests.some(q=>q.make==='기아'&&q.family==='카니발'&&q.generation==='카니발 4세대'&&q.id===id&&q.version===version));
  assert(!JSON.stringify(requests).includes('12가3456'),'No license plate in model image requests');
  const source=await featured.getAttribute('src');
  await thumb(1).locator('[data-snote-list-photo]').click();
  await p.waitForFunction(()=>document.getElementById('zoom-overlay').dataset.imageState==='ready',null,{timeout:6000});
  assert.equal(await p.locator('#zoom-image').getAttribute('src'),source);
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
  await p.evaluate(()=>{mediaByCar['encar-car-1']=[];delete covers['encar-car-1'];renderCars();});
  await checkDefault();
  assert(await p.evaluate(()=>__originalStore===JSON.stringify({cars,mediaByCar,covers,writes:__encarFixtureWrites})),
   'Default images must not become actual vehicle media or trigger writes');
  console.log('PASS',width,'catalog thumbnail, missing match, preview, real photo priority and removal');
 }finally{await finish(f);}
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
 setBrowser(browser);
 try{for(const width of [1440,390])await check(width);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
