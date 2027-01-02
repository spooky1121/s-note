'use strict';
// Synthetic photographs and local RPC replies. Exercise the actual wizard,
// learning scheduler, company bridge, save queue and confirmation controls.
const assert=require('node:assert/strict');
const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path'),os=require('node:os');
const {chromium}=require('./encar/node_modules/playwright');
const {setBrowser,finish}=require('./encar/browser-smoke.cjs');
const W=require('./registration-wizard.browser.cjs');
const {attach}=require('./registration-synthetic.cjs');
const source=fs.readFileSync(require.resolve('../assets/purchase-document.js'),'utf8');

async function install(p){
 return p.evaluate(source=>{
   SnotePurchaseDocument.stop();
   for(const id of ['purchase-doc','purchase-doc-facts'])document.getElementById(id).remove();
   const client=__encarFixtureState.client,prior=client.rpc.bind(client);
   const state=window.regionFixture={reads:[],writes:[],orders:[],formats:[],stats:{modern:{
     seats:{direct:0,retry:0,missing:4,corrected:0},
     spec:{direct:0,retry:4,missing:0,corrected:0}
   }}};
   client.rpc=async(name,args)=>{
     if(name==='snote_registration_region_stats'){
       state.reads.push(structuredClone(args));
       return {data:structuredClone(state.stats),error:null};
     }
     if(name==='snote_registration_region_observe'){
       const saved=__encarFixtureCars.find(c=>c.id===args.p_car_id);
       state.writes.push({args:structuredClone(args),ack:__encarFixtureWrites.length,
         reviewed:saved?.registrationEvidence?.reviewed,assisted:!!saved?.registrationEvidence?.assisted});
       for(const key of ['seats','spec']){
         const row=state.stats.modern[key],outcome=args.p_regions[key];
         if(Object.hasOwn(row,outcome))row[outcome]++;
       }
       return {data:{recorded:true,revision:1},error:null};
     }
     if(name==='snote_vehicle_format_compare'){
       state.formats.push(structuredClone(args));
       return {data:{sampleCount:0,topCount:0,confirmedCount:0},error:null};
     }
     if(name==='snote_vehicle_price_lookup')return {data:[],error:null};
     return prior(name,args);
   };
   // Only the OCR boundaries and the purchase component's origin are simulated.
   const crop={masked:()=>true,purchase:async file=>({
     blob:file,hasSpecs:true,layout:'modern',
     identifiers:async(valid,format,missingSpecs)=>{
       const i=state.orders.length;
       state.orders.push(structuredClone(missingSpecs));
       return {plate:'872가034'+i,vin:'KMHTEST12RA12345'+i,directVin:i!==1,restoredVin:i===1,
         ...(i===3?{regionCheck:{field:'seatingCapacity',value:7}}:{}),
         localSpecs:{seatingCapacity:5,specManagementNumber:'070-2-00006-0015-1221'}};
     }
   })};
   const vision=async()=>{
     // Allow the local stats RPC to finish while the masked read is in progress.
     await new Promise(requestAnimationFrame);
     return {model:'Model Y Long Range',registrationFormat:'003',manufactureYearMonth:'2024-11',
       taxEvidence:{...(state.orders.length===3?{seatingCapacity:5,specManagementNumber:'070-2-00006-0015-1221'}:{}),
         // One consistent year on the whole page: made, model and first
         // registration in 2024, as the tenth VIN character (R) says too.
         modelYear:'2024',firstRegistrationDate:'2024-12-03',vehicleType:'중형 승용',fuelType:'전기',usage:'자가용'}};
   };
   new Function('location','SnoteRegistrationCrop','snote334RecognizeVisionFields',source)(
     {origin:'https://s-note.kr'},crop,vision);
   SnotePurchaseDocument.start(document.querySelector('#purchase-registration-step-1'),true);
   const {company_id,user_id}=snoteVehicleTaxonomyBridge.context();
   return {company_id,user_id};
 },source);
}
async function scan(p,kind,ctx,dir){
 await attach(p,kind,null,true);
 const buffer=Buffer.from(await p.evaluate(async()=>Array.from(new Uint8Array(await syntheticDocument.arrayBuffer()))));
 const [chooser]=await Promise.all([p.waitForEvent('filechooser'),p.locator('#purchase-doc [data-doc=pick]').click()]);
 // A path triggers Chromium's trusted event. Keep the original available for hashing after ACK.
 const file=path.join(dir,kind+'.png');
 fs.writeFileSync(file,buffer);
 await chooser.setFiles(file);
 await p.waitForFunction(()=>['error','done'].includes(document.querySelector('#purchase-doc [role=status]').dataset.state));
 const status=p.locator('#purchase-doc [role=status]');
 assert.equal(await status.getAttribute('data-state'),kind==='inverted'?'error':'done',await status.textContent());
 assert.equal(await p.locator('#purchase-doc-tax-seatingCapacity').inputValue(),'5');
 assert.equal(await p.locator('#purchase-doc-tax-specManagementNumber').inputValue(),'070-2-00006-0015-1221');
 assert.equal(await p.locator('#purchase-doc-reviewed').isChecked(),false);
 assert.equal(await p.evaluate(()=>!!zcAutoRegPendingFile),false);
 return crypto.createHash('sha256').update('snote-region-v1|'+ctx.company_id+'|'+ctx.user_id+'|').update(buffer).digest('hex');
}
async function complete(p,n,previous){
 const next=p.locator('#purchase-registration-next');
 await next.click();await W.currentStep(p,2);
 await p.locator('#new-buy').fill('27000000');
 await next.click();await W.currentStep(p,3);
 await p.evaluate(()=>window.__encarFixtureWriteMode='hold');
 await p.locator('#purchase-registration-complete').click();
 await p.waitForFunction(()=>window.__encarFixtureWriteWaiting);
 assert.deepEqual(await p.evaluate(()=>[__encarFixtureWrites.length,regionFixture.writes.length]),[n-1,previous]);
 await p.evaluate(()=>{window.__encarFixtureWriteMode='ok';window.__encarFixtureReleaseWrite();});
 await p.waitForFunction(n=>__registrationSuccessCount===n,n);
 await p.waitForFunction(()=>!document.getElementById('snote-purchase-registration-success'));
 return p.evaluate(()=>({fixture:regionFixture,row:__encarFixtureCars[0],commits:__encarFixtureWrites.length}));
}
async function run(){
 const f=await W.setup(),p=f.page;
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'snote-regions-'));
 try{
   p.setDefaultTimeout(30000);
   const ctx=await install(p),review=p.locator('#purchase-doc-reviewed');
   const key=await scan(p,'upright',ctx,dir);
   const order=await p.evaluate(()=>regionFixture.orders[0]);
   assert(order.trackRegion&&order.seatingCapacity&&order.specManagementNumber);
   assert.equal(order.specFirst,undefined,'Four vehicles are insufficient to change order');
   await review.check();
   await p.locator('#purchase-doc-tax-seatingCapacity').fill('7');
   assert.equal(await review.isChecked(),false,'Corrections require a fresh comparison');
   await review.check();
   const first=await complete(p,1,0);
   assert.equal(first.commits,1);
   // Exact shape excludes OCR text, raw IDs, images, filenames and answers.
   assert.deepEqual(first.fixture.writes,[{ack:1,reviewed:true,assisted:false,args:{
     p_expected_company_id:ctx.company_id,p_car_id:first.row.id,p_document_key:key,p_layout:'modern',
     p_regions:{vin:'direct',year:'direct',seats:'corrected',spec:'retry'}
   }}]);
   assert.equal(first.row.registrationEvidence.seatingCapacity,7);
   console.log('PASS edits clear approval, zero observations while saving, one scoped categorical RPC after ACK');

   await p.evaluate(()=>openAdd());await W.currentStep(p,1);
   const assistedKey=await scan(p,'usage-row',ctx,dir);
   assert.equal(await p.evaluate(()=>regionFixture.orders[1].specFirst),true);
   assert.match(await p.locator('#purchase-doc [role=status]').textContent(),/5대.*제원관리번호/);
   assert.equal(await p.evaluate(()=>SnotePurchaseDocument.validate()?.field.id),'purchase-doc-reviewed');
   await review.check();
   const second=await complete(p,2,1);
   assert.equal(second.commits,2);
   assert.equal(second.fixture.writes.length,2);
   assert.deepEqual(second.fixture.writes[1],{ack:2,reviewed:true,assisted:true,args:{
     p_expected_company_id:ctx.company_id,p_car_id:second.row.id,p_document_key:assistedKey,p_layout:'modern',
     p_regions:{vin:'assisted',year:'assisted',seats:'assisted',spec:'assisted'}
   }});
   assert.deepEqual(second.fixture.stats,first.fixture.stats);
   assert(!second.fixture.formats.some(r=>r.p_car_id===second.row.id));
   console.log('PASS five samples prioritize spec retry, restored VIN cast no independent vote');

   await p.evaluate(()=>openAdd());await W.currentStep(p,1);
   await scan(p,'sideways',ctx,dir);
   const third=await complete(p,3,2);
   assert.equal(third.commits,3);
   assert.equal(third.row.registrationEvidence.reviewed,false);
   assert.equal(third.fixture.writes.length,2);
   assert.deepEqual(third.fixture.reads,Array(3).fill({p_expected_company_id:ctx.company_id}));
   console.log('PASS unchecked registration saves without adding any region observation');
   await p.evaluate(()=>{
     regionFixture.stats.modern.seats={direct:3,retry:0,missing:0,corrected:2};
     openAdd();
   });
   await W.currentStep(p,1);
   await scan(p,'inverted',ctx,dir);
   const comparison=await p.evaluate(()=>regionFixture.orders[3]);
   assert.equal(comparison.verifyField,'seatingCapacity');
   assert(!comparison.seatingCapacity&&!comparison.specManagementNumber);
   assert.match(await p.locator('#purchase-doc [role=status]').textContent(),/승차정원 재판독 결과가 다릅니다/);
   assert.equal(await p.evaluate(()=>SnotePurchaseDocument.validate()?.field.id),'purchase-doc-reviewed');
   assert.equal(await p.evaluate(()=>regionFixture.writes.length),2);
   console.log('PASS frequent corrections verify just the affected cell and preserve the printed value');
 }catch(error){
   console.error(await p.evaluate(()=>({status:document.querySelector('#purchase-doc [role=status]')?.textContent,
     reads:regionFixture.reads.length,orders:regionFixture.orders.length,writes:regionFixture.writes.length,
     commits:__encarFixtureWrites.length,reviewed:__encarFixtureCars[0].registrationEvidence?.reviewed})));
   throw error;
 }finally{fs.rmSync(dir,{recursive:true,force:true});await finish(f);}
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',
   args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking']});
 setBrowser(browser);try{await run();}finally{await browser.close();}
})().catch(error=>{console.error(error.stack?.slice(0,1300));process.exitCode=1;});
