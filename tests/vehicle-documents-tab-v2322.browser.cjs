'use strict';
// Real drawer, media controls and scoped metadata adapter. All files/auth/HTTP
// acknowledgements are synthetic; no operating account or data is accessed.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('./encar/node_modules/playwright');
const {fixture,setBrowser,finish}=require('./encar/browser-smoke.cjs');
const {sharedSetup,openActual,closeWith}=require('./vehicle-image-viewer.browser.cjs');
const OUT=process.env.DOCUMENTS_TAB_OUT||'/workspace/work/vehicle-documents-tab-v2322';fs.mkdirSync(OUT,{recursive:true});
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aROsAAAAASUVORK5CYII=','base64'),results=[];
async function media(f){
 await f.context.route('**/rest/v1/rpc/snote_recycle_media',async route=>{const body=route.request().postDataJSON();assert.match(route.request().headers().authorization,/^Bearer /);const result=await f.page.evaluate(body=>__documentsApplyMedia(body),body);await route.fulfill({contentType:'application/json',body:JSON.stringify(result)});});
 await f.page.evaluate(async()=>{
  const S=__encarFixtureState,original=S.client.from.bind(S.client),rows=[],blobs=new Map();window.__documentsWrites=0;
  S.client.supabaseUrl='https://documents-tab-synthetic.supabase.co';S.client.supabaseKey='synthetic-public';
  S.client.from=table=>{if(table!=='zc_media')return original(table);const filters={},q={select(){return q;},eq(k,v){filters[k]=v;return q;},in(k,v){filters[k]=new Set(v);return q;},order(){return q;},limit(){return q;},then(resolve,reject){const data=structuredClone(rows.filter(row=>Object.entries(filters).every(([k,v])=>v instanceof Set?v.has(row[k]):row[k]===v)));return Promise.resolve({data,count:data.length,error:null}).then(resolve,reject);}};return q;};
  S.client.storage={from(){return{async upload(key,blob){blobs.set(key,blob);return{data:{path:key},error:null};},async download(key){return{data:blobs.get(key),error:null};},async remove(keys){keys.forEach(key=>blobs.delete(key));return{data:[],error:null};}};}};
  window.__documentsApplyMedia=body=>{if(body.p_company!==S.company.id||body.p_owner!==S.user.id||body.p_car_id!==activeCarId)throw Error('Wrong synthetic media scope');const ids=new Set(body.p_remove.map(row=>row.id));for(let i=rows.length-1;i>=0;i--)if(ids.has(rows[i].id))rows.splice(i,1);rows.push(...body.p_records.map(row=>({...row,created_at:new Date().toISOString()})));__documentsWrites++;return{ok:true,kind:'media',ownerId:S.user.id,carId:activeCarId,cars:{payload:structuredClone(__encarFixtureCars),revision:__encarFixtureRevision},covers:{payload:{},revision:0},customerChanged:false,mediaChanged:true};};
  // OCR is an independent feature; avoid downloading an OCR engine in this UI test.
  runRegistrationVinOCR=async()=>{};
  await refreshMedia();renderVehicle();
 });
}
async function count(p,value){await p.waitForFunction(v=>document.getElementById('design-vehicle-documents-count')?.textContent===v,value);}
async function choose(p,kind,label){const pending=p.waitForEvent('filechooser');await p.getByRole('button',{name:label,exact:true}).click();await(await pending).setFiles({name:kind+'.png',mimeType:'image/png',buffer:PNG});}
async function own(width){const f=await fixture(width,null,{lookupUnavailable:true}),p=f.page;try{
 await media(f);await count(p,'0/3');assert.equal(await p.locator('#design-vehicle-documents,[data-document-kind]').count(),0);assert.deepEqual(await p.locator('#design-vehicle-tabs>button').allTextContents(),['차량정보','비용·정산','서류 0/3']);
 const ids=await p.evaluate(()=>{window.__documentsOriginal={vin:document.getElementById('detail-vin'),memo:document.getElementById('detail-memo'),photo:document.getElementById('photo-grid'),docs:document.querySelector('.vehicle-document-panel'),ocr:document.getElementById('registration-ocr-zone')};return{car:activeCarId,writes:__encarFixtureWrites.length};});
 await p.locator('#detail-memo').fill('탭 이동 중 보존할 미저장 메모');
 await p.locator('#design-vehicle-tab-money').click();await p.locator('#detail-inventory-loan').fill('1,234');await p.locator('#design-vehicle-tab-documents').click();assert.equal(await p.locator('.vehicle-document-panel').isVisible(),true);assert.equal(await p.locator('#photo-grid').isVisible(),false);assert.equal(await p.locator('#detail-memo').inputValue(),'탭 이동 중 보존할 미저장 메모');assert.equal(await p.locator('#detail-inventory-loan').inputValue(),'1,234');
 // Upload re-render behavior belongs to the existing storage flow. Test that
 // path with a clean draft, then test navigation with fresh unsaved input.
 await p.evaluate(()=>{document.getElementById('detail-memo').value='';document.getElementById('detail-inventory-loan').value='';});
 await choose(p,'registration','자동차등록증 사진 등록');await count(p,'1/3');assert.equal(await p.locator('#design-vehicle-tab-documents').getAttribute('aria-selected'),'true');
 await p.locator('#doc-grid .doc-thumb').click();await p.locator('#zoom-overlay.open').waitFor();assert.equal(await p.locator('#zoom-print').isVisible(),true);assert.equal(await p.locator('#zoom-download').isVisible(),true);await p.evaluate(()=>closeZoom({animate:false}));
 await p.locator('#doc-tab-inspection').click();await choose(p,'inspection1','성능·상태점검기록부 · 1페이지 사진 등록');await count(p,'2/3');await choose(p,'inspection2','성능·상태점검기록부 · 2페이지 사진 등록');await count(p,'3/3');
 f.answerConfirm(true,/휴지통/);await p.getByRole('button',{name:'성능·상태점검기록부 · 2페이지 삭제',exact:true}).click();await count(p,'2/3');
 await p.locator('#design-vehicle-tab-basic').click();await p.locator('#detail-memo').fill('탭 이동 중 보존할 미저장 메모');await p.locator('#design-vehicle-tab-money').click();await p.locator('#detail-inventory-loan').fill('1,234');await p.locator('#design-vehicle-tab-documents').click();await p.locator('#design-vehicle-tab-basic').click();assert.equal(await p.locator('#photo-grid').isVisible(),true);assert.equal(await p.locator('.vehicle-document-panel').isVisible(),false);assert.equal(await p.locator('#detail-inventory-loan').inputValue(),'1,234');assert.equal(await p.locator('#detail-memo').inputValue(),'탭 이동 중 보존할 미저장 메모');
 assert.equal(await p.evaluate(()=>Object.entries(__documentsOriginal).every(([key,el])=>el===({vin:document.getElementById('detail-vin'),memo:document.getElementById('detail-memo'),photo:document.getElementById('photo-grid'),docs:document.querySelector('.vehicle-document-panel'),ocr:document.getElementById('registration-ocr-zone')})[key])),true);
 assert.equal(await p.evaluate(()=>__encarFixtureWrites.length),ids.writes,'Document changes never save a vehicle draft');assert.equal(await p.evaluate(()=>__documentsWrites),4);
 await p.locator('#design-vehicle-tab-documents').click();const geometry=await p.locator('#design-vehicle-tabs').evaluate(el=>({fits:el.scrollWidth<=el.clientWidth+1,page:document.documentElement.scrollWidth<=innerWidth,buttons:[...el.children].map(b=>b.getBoundingClientRect().width)}));assert(geometry.fits&&geometry.page,JSON.stringify(geometry));await p.screenshot({path:path.join(OUT,'documents-'+width+'.png')});
 await p.evaluate(()=>closeVehicle({discard:true}));await p.evaluate(()=>openVehicle('encar-car-2'));await count(p,'0/3');assert.equal(await p.locator('#design-vehicle-tab-basic').getAttribute('aria-selected'),'true');
 await finish(f);results.push({kind:'owned uploads/delete/count/draft/preview/print-controls/new-car',width,passed:true});console.log('PASS documents tab '+width);
 }catch(error){await p.screenshot({path:path.join(OUT,'failure-'+width+'.png')}).catch(()=>{});await f.context.close().catch(()=>{});throw error;}}
async function shared(width){const f=await sharedSetup(width,900),p=f.page;try{
 await count(p,'3/3');await p.locator('#design-vehicle-tab-documents').click();assert.equal(await p.locator('.vehicle-document-panel').isVisible(),true);assert.equal(await p.locator('#doc-grid .doc-footer').count(),0);await openActual(p,p.locator('#doc-grid .doc-thumb'),{label:'new shared documents tab'});assert.equal(await p.locator('#zoom-print').isVisible(),true);await closeWith(p);assert.equal(await p.locator('#design-vehicle-tab-documents').getAttribute('aria-selected'),'true');assert.equal(await p.locator('#doc-grid .doc-thumb').evaluate(el=>document.activeElement===el),true);await finish(f);results.push({kind:'shared readonly preview/print/focus return',width,passed:true});console.log('PASS shared documents tab '+width);
 }finally{await f.context.close().catch(()=>{});}}
(async()=>{const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium'});setBrowser(browser);try{for(const width of[1440,390,320])await own(width);await shared(390);fs.writeFileSync(path.join(OUT,'browser-receipt.json'),JSON.stringify({passed:true,syntheticOnly:true,productionReads:0,productionWrites:0,results},null,2)+'\n');}finally{await browser.close();}})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
