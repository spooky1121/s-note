'use strict';
// End-to-end, local only. No real accounts, Storage or outbound HTTP.
// NODE_PATH=<pglite node_modules> [CNOTE_ROOT=<checkout>] [CAR_FIXTURES=<webp dir>] node tests/vehicle-thumbnail-list.browser.cjs
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('./encar/node_modules/playwright');
const {createThumbnailFixture,setActor,COMPANY,OWNER}=require('./vehicle-photo-thumbnails.sql.cjs');
const root=path.resolve(__dirname,'..'),out=process.env.THUMBNAIL_REPORT_DIR||'/tmp/vehicle-thumbnail-report';
const sites=[root,...(process.env.CNOTE_ROOT?[path.resolve(process.env.CNOTE_ROOT)]:[])];
const models=['기아 카니발 4세대','벤츠 E클래스 W213','제네시스 G80','제네시스 GV80','현대 그랜저 IG'];
const cases=models.map((model,i)=>({id:'example-'+i,model,ownerId:'cld_'+OWNER.replaceAll('-','').slice(0,18),
 plate:(12+i)+'가3456',year:2024,km:'10,000',buy:17000000,sell:21000000,moneyUnit:'KRW',purchaseAt:'2026-11-01',
 status:i===4?'판매완료':'판매중',soldAt:i===4?'2026-11-08':''}));
const sources=new Map(),measurements=[],summary=[];
fs.mkdirSync(out,{recursive:true});
async function seed(browser,db){
 const page=await browser.newPage();
 await page.route('**/*',route=>route.abort());
 // Invoke the exact encoder shipped inside the cloud runtime, failing if the two apps diverge.
 const encoders=sites.map(dir=>{
  const source=fs.readFileSync(path.join(dir,'snote-app-cloud.js'),'utf8');
  return source.slice(source.indexOf('async function snoteVehicleThumbnailImage'),source.indexOf('async function snoteVehicleThumbnailRpc'));
 });
 for(const source of encoders)assert.equal(source,encoders[0]);
 await page.addScriptTag({content:encoders[0]});
 const dir=process.env.CAR_FIXTURES,models=dir?fs.readdirSync(dir).filter(f=>f.endsWith('.webp')).sort():[];
 for(const [i,car] of cases.entries()){
  // A repeatable synthetic high-resolution camera file, optionally featuring a supplied catalog vehicle.
  const photo=await page.evaluate(async({i,webp})=>{
   const canvas=document.createElement('canvas'),w=canvas.width=i===2?1200:2048,h=canvas.height=i===2?1920:1536;
   const g=canvas.getContext('2d'),pixels=g.createImageData(w,h);
   let n=i+19;
   for(let k=0;k<w*h;k++){
    n=(Math.imul(1664525,n)+1013904223)>>>0;
    const color=(k<w*h*.57?201:130)+(n>>>27);
    pixels.data[k*4]=color;pixels.data[k*4+1]=color+5;pixels.data[k*4+2]=color+10;pixels.data[k*4+3]=255;
   }
   g.putImageData(pixels,0,0);
   if(webp){
    const image=new Image();image.src='data:image/webp;base64,'+webp;await image.decode();
    g.drawImage(image,0,h/2-w*.34,w,w*.625);
   }else{
    g.fillStyle=['#026','orange','gray','blue','green'][i];g.fillRect(w*.15,h*.42,w*.7,w*.16);
   }
   const data=canvas.toDataURL('image/jpeg',.93).split(',')[1];
   const file=new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'image/jpeg'});
   return {data,webp:await snoteEncodeVehicleThumbnail(file),size:file.size,width:w,height:h};
  },{i,webp:dir?fs.readFileSync(path.join(dir,models[i]),'base64'):null});
  const id='photo-'+i,filePath=[COMPANY,OWNER,car.id,id+'.jpg'].join('/');
  assert(photo.webp);sources.set(filePath,photo);
  await db.query("insert into storage.objects(bucket_id,name) values('zc-vehicle-private',$1)",[filePath]);
  await db.query("insert into public.zc_media(company_id,owner_id,id,car_id,file_path,original_name,mime_type,file_size,group_name) values ($1,$2,$3,$4,$5,$6,'image/jpeg',$7,'photos')",[COMPANY,OWNER,id,car.id,filePath,id+'.jpg',photo.size]);
  measurements.push({model:car.model,original:photo.size,webp:Buffer.byteLength(photo.webp,'base64'),readJSON:JSON.stringify(photo.webp).length});
 }
 await page.close();
 await setActor(db,OWNER);
}
async function metadata(db){
 const {rows}=await db.query('select * from public.zc_media order by id');
 return JSON.parse(JSON.stringify(rows));
}
async function convert(db,rows){
 for(const m of rows){
  const result=await db.query('select public.snote_vehicle_thumbnail_save($1,$2,$3,$4,$5) ok',[m.company_id,m.owner_id,m.id,m.file_path,sources.get(m.file_path).webp]);
  assert.equal(result.rows[0].ok,true);
 }
}
async function check(browser,db,dir,width,mode){
 const cnote=dir!==root,app=cnote?'cnote':'snote',name=[app,width,mode].join('-');
 const {boot,backend}=require(path.join(dir,'tests/normal-login.browser.cjs'));
 const state=backend(),{rpc,from,download}=state,reads=[],rows=await metadata(db);
 const saves=[];
 // An older database omits the readiness field entirely.
 state.mediaRows=mode==='original'?rows.map(({thumbnail_ready,...row})=>row):rows;
 state.from=(label,input)=>{
  const result=from(label,input);
  if(input.table==='zc_datasets')for(const row of [result.data].flat())if(row?.dataset==='cars')row.payload=structuredClone(cases);
  return result;
 };
 state.download=(label,input)=>{
  const r=download(label,input);if(r.error)return r;
  return {base64:sources.get(input.filePath).data,type:'image/jpeg',error:null};
 };
 state.rpc=async(label,input)=>{
  const {name,args}=input;
  if(name==='snote_company_purchase_rows')return {data:{companyId:COMPANY,datasets:[{dataset:'cars',ownerId:OWNER,revision:0,payload:structuredClone(cases)},{dataset:'covers',ownerId:OWNER,revision:0,payload:{}}],owners:[{id:OWNER,name:'가상 딜러',active:true,memberExists:true}]},error:null};
  if(name==='snote_vehicle_thumbnail_save'){
   assert.equal(mode,'backfill');assert(state.valid(input.token));
   const row=rows.find(m=>m.id===args.p_id);
   assert.deepEqual([args.p_company,args.p_owner,args.p_path,args.p_webp],[COMPANY,OWNER,row.file_path,sources.get(row.file_path).webp]);
   const {rows:result}=await db.query('select public.snote_vehicle_thumbnail_save($1,$2,$3,$4,$5) ok',[args.p_company,args.p_owner,args.p_id,args.p_path,args.p_webp]);
   assert(result[0].ok);saves.push(row.id);
   return {data:true,error:null};
  }
  if(name!=='snote_vehicle_thumbnail_read')return rpc(label,input);
  assert(state.valid(input.token));assert.equal(args.p_company,COMPANY);assert.equal(args.p_owner,OWNER);
  const row=rows.find(m=>m.id===args.p_id);assert.equal(row.file_path,args.p_path);
  reads.push(row.id);
  if(mode==='failures'&&row.id==='photo-0')return {data:null,error:{code:'PGRST202'}};
  if(mode==='failures'&&row.id==='photo-1')return {data:'ZmFrZQ==',error:null};
  const result=await db.query('select public.snote_vehicle_thumbnail_read($1,$2,$3,$4) image',[args.p_company,args.p_owner,args.p_id,args.p_path]);
  assert.equal(result.rows[0].image,sources.get(row.file_path).webp);
  return {data:result.rows[0].image,error:null};
 };
 const f=await boot(browser,state,name,{width,clock:true}),p=f.page;
 const list=cnote?'#cn-page button[data-cn=pick]':width>760?'#list-table':'#list-mobile';
 const selector=list+' img[data-snote-list-thumbnail]';
 const go=async where=>{
  await p.evaluate(where=>{navigate(where);window.CnoteUI?.refresh();},where);
  await p.waitForFunction(where=>route===where&&!window.SnoteRouteTransition?.pending?.(),where);
 };
 const expectImage=async(id,thumb)=>{
  const img=p.locator(selector+'[data-snote-media-lazy="'+id+'"]').first();
  await img.waitFor({state:'visible',timeout:7000});await img.scrollIntoViewIfNeeded();
  const source=sources.get(rows.find(m=>m.id===id).file_path);
  await p.waitForFunction(([selector,id,w,h])=>[...document.querySelectorAll(selector)].some(el=>el.dataset.snoteMediaLazy===id&&el.dataset.snoteMediaState==='ready'&&((el.naturalWidth===w&&el.naturalHeight===h)||(!w&&el.naturalWidth>0))),[selector,id,mode==='backfill'?0:thumb?400:source.width,thumb?250:source.height],{timeout:7500});
  return img;
 };
 try{
  await f.login();await f.ready();await p.waitForFunction(()=>!__normalState.busy&&Object.values(mediaByCar).flat().length===5);
  await go('buy');
  for(let i=0;i<4;i++)await expectImage('photo-'+i,mode==='stored'||mode==='failures'&&i>1);
  const paths=state.downloads.map(d=>d.filePath);
  assert.equal(paths.length,mode==='stored'?0:mode==='failures'?2:4,'unexpected original requests on list');
  assert.equal(reads.length,mode==='stored'||mode==='failures'?4:0);
  assert.equal(new Set(reads).size,reads.length,'duplicate RPC for list + side panel');
  const bytes=paths.reduce((s,p)=>s+sources.get(p).size,0)+reads.reduce((s,id)=>s+measurements[Number(id.slice(-1))].readJSON,0);
  const report={app,width,mode,listOriginals:paths.length,listThumbnails:reads.length};
  if(mode!=='failures')report.listPayloadBytes=bytes;
  if(mode==='backfill'){
   for(let attempt=0;attempt<100&&saves.length<4;attempt++)await p.waitForTimeout(100);
   assert.deepEqual(saves.sort(),['photo-0','photo-1','photo-2','photo-3']);
   assert.deepEqual(await p.evaluate(()=>Object.values(mediaByCar).flat().filter(r=>r.thumbnailReady&&r.thumbnailUrl&&r.blob).map(r=>r.id).sort()),saves);
   report.generated=saves.length;
  }else assert.equal(saves.length,0);
  if(mode==='stored'){
   await p.mouse.move(0,0);await p.waitForTimeout(300);
   await p.screenshot({path:path.join(out,name+'.png')});
   const cached=await p.evaluate(()=>Object.values(mediaByCar).flat().filter(m=>m.thumbnailUrl).map(m=>[m.id,!!m.url,!!m.blob]));
   assert.equal(cached.length,4);assert(cached.every(([,url,blob])=>!url&&!blob));
   if(cnote){
    await p.evaluate(()=>openVehicle('example-0'));
    await p.waitForFunction(()=>document.querySelector('#cn-hero img')?.naturalWidth===2048);
    assert.equal(await p.locator('#cn-hero img').evaluate(i=>i.naturalHeight),1536);
   }else{
    await (await expectImage('photo-0',true)).locator('..').locator('[data-snote-list-photo]').click();
    await p.waitForFunction(()=>document.querySelector('#zoom-overlay.open #zoom-image')?.naturalWidth===2048);
    assert.equal(await p.locator('#zoom-image').evaluate(i=>i.naturalHeight),1536);
   }
   assert.equal(state.downloads.length,1);assert.equal(state.downloads[0].filePath,rows[0].file_path);
   assert.equal(await p.evaluate(()=>carPhotos('example-0')[0].blob.size),measurements[0].original);
   report.detailOriginals=1;
   await p.screenshot({path:path.join(out,name+'-detail.png')});
   if(cnote)await p.evaluate(()=>closeVehicle());else await p.evaluate(()=>closeZoom({animate:false}));
   await p.waitForFunction(()=>!document.querySelector('#vehicle-overlay.open,#zoom-overlay.open'));
   await expectImage('photo-0',true);
   await go('sell');
   if(cnote)await p.waitForFunction(()=>[...document.querySelectorAll('#cn-page img[data-snote-list-thumbnail]')].some(i=>i.naturalWidth===400&&i.dataset.snoteMediaLazy==='photo-4'));
   else await expectImage('photo-4',true);
   assert.equal(state.downloads.length,1);assert.equal(reads.length,5);
   report.sold='thumbnail';
   // A refreshed metadata collection must revoke both caches for the removed row.
   await p.evaluate(()=>{const photo=carPhotos('example-0')[0];window.__removedUrls=[photo.url,photo.thumbnailUrl];});
   state.mediaRows=rows.slice(1);
   await p.evaluate(()=>refreshMedia());
   assert.deepEqual(await p.evaluate(()=>Promise.all(__removedUrls.map(u=>fetch(u).then(()=>false,()=>true)))),[true,true]);
   report.removedURLs='revoked';
  }
  console.log('PASS',JSON.stringify(report));summary.push(report);
  await f.finish();
 }catch(e){
  await p.screenshot({path:path.join(out,name+'-failed.png')}).catch(()=>{});
  console.error(name,f.errors,f.unexpected,reads,state.downloads,await p.evaluate(()=>({route,carCount:cars.length,images:[...document.querySelectorAll('img[data-snote-media-lazy]')].map(i=>[i.dataset.snoteMediaLazy,i.dataset.snoteMediaState,i.naturalWidth,i.clientWidth,i.closest('[id]')?.id])})));throw e;
 }finally{await f.context.close();}
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--host-resolver-rules=MAP * ~NOTFOUND']});
 const db=await createThumbnailFixture();
 try{
  await seed(browser,db);console.table(measurements);
  const before=await metadata(db);assert.equal(before.length,5);assert(before.every(r=>!r.thumbnail_ready));
  if(!process.env.STORED_ONLY)for(const dir of sites)await check(browser,db,dir,1440,'original');
  if(!process.env.STORED_ONLY)await check(browser,db,sites.at(-1),1440,'backfill');
  await convert(db,(await metadata(db)).filter(row=>!row.thumbnail_ready));
  assert.deepEqual((await metadata(db)).map(r=>({...r,thumbnail_ready:false})),before);
  for(const dir of sites){
   for(const width of [1440,390])await check(browser,db,dir,width,'stored');
   if(!process.env.STORED_ONLY)await check(browser,db,dir,1440,'failures');
  }
  fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({measurements,summary},null,2));
 }finally{await db.close();await browser.close();}
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
