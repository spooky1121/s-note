'use strict';
// Synthetic Auth, transient OCR, scanner inbox and company vehicle media only.
// Every document is generated locally. No provider, operating DB or scanner I/O.
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const base=require('./scanner-registration-batch-v2260.browser.cjs');
const inbox=require('./accountant-scanner-v2247.browser.cjs');
const {constants:{COMPANY,OTHER_COMPANY,A,B}}=require('./dealer-scheduler.browser.cjs');
const imageSize=(bytes,type)=>{if(type==='image/png')return{width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20)};if(type==='image/jpeg'){let at=2;while(at+9<bytes.length){assert.equal(bytes[at++],255);while(bytes[at]===255)at++;const marker=bytes[at++],length=bytes.readUInt16BE(at);if([192,193,194].includes(marker))return{height:bytes.readUInt16BE(at+3),width:bytes.readUInt16BE(at+5)};at+=length;}}throw Error('Unexpected synthetic image format');};
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex'),clone=value=>structuredClone(value);
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const selectors={root:'#snote-scanner',files:'#snote-scanner-files',draft:'[data-scanner-session-id^="draft:"]',check:'[data-scanner-draft-check]',preview:'[data-scanner-draft-preview]',discard:'[data-scanner-draft-discard]',save:'#snote-scanner-save-selected',count:'[data-scanner-selected-count]',row:'[data-scanner-record-id]',dialog:'#snote-message-dialog[open][data-message-kind=confirm]'};
const groups={registration:'registration','performance-1':'inspection1','performance-2':'inspection2'};
const labels={registration:'자동차 등록증','performance-1':'자동차 성능지 1장','performance-2':'자동차 성능지 2장',unclassified:'미분류'};
const response=(route,status,body)=>route.fulfill({status,contentType:'application/json',headers:{'cache-control':'no-store'},body:JSON.stringify(body)});
function analysis(spec,phase='analyze'){
 const type=spec.documentType||'registration',known=type!=='unclassified',ready=known&&spec.plate&&!(type==='registration'&&phase==='analyze')&&!spec.review;
 return{documentType:type,label:labels[type],rotation:spec.rotation||0,orientation:spec.orientation||'portrait',needsReview:!!spec.directionReview,plate:ready?spec.plate:null,plateNeedsReview:known&&!ready,plateStatus:!known?'not-applicable':ready?'ready':type==='registration'&&phase==='analyze'&&!spec.directionReview?'pending':'review'};
}
function publicAnalysis(result,item){
 if(result.documentType==='unclassified')return{...result,plate:null,plateNeedsReview:false,plateStatus:'not-applicable',filename:null};
 const date=new Date(Date.parse(item.createdAt)+9*3600000).toISOString().slice(0,10),ext=item.mimeType==='image/png'?'png':item.mimeType==='image/webp'?'webp':'jpg';
 const name=result.documentType==='registration'?base.filename(item,result.plate):'성능기록부 '+(result.documentType==='performance-1'?'1':'2')+'장'+result.plate+'(스캔'+date+').'+ext;
 return{...result,filename:result.plateStatus==='ready'?name:null};
}
async function addDocument(f,spec){const file=await base.generated(f.page,{name:spec.name,plate:spec.plate||'123가4567',rotation:spec.rotation||0,type:spec.type||'image/jpeg',accent:spec.accent||'#08a8e9'});Object.assign(file,spec);f.documents.set(file.name,file);f.byHash.set(sha(file.bytes),file);return file;}
async function multipart(req){const form=await new Request(req.url(),{method:'POST',headers:req.headers(),body:req.postDataBuffer()}).formData();return{form,file:form.get('file'),body:Object.fromEntries([...form].filter(([key])=>key!=='file'))};}
function actorFor(f,req,companyId){const actor=f.state.scope(req.headers().authorization?.replace(/^Bearer /,''));assert(actor&&actor.active!==false&&['admin','accountant'].includes(actor.role)&&actor.companyId===companyId,'Only a currently authorized same-company actor can use the synthetic API');return actor;}
function proofFor(f,actor,requestId,source,result){
 const payload={v:1,companyId:actor.companyId,userId:actor.id,requestId,source,analysis:result,expiresAt:new Date(Date.parse(f.state.now)+30*60000).toISOString()};
 const proof=Buffer.from(JSON.stringify(payload)).toString('base64url')+'.'+crypto.createHash('sha256').update(JSON.stringify(payload)).digest('base64url');
 assert(proof.length<4096);f.state.draftProofs.set(proof,payload);return{ok:true,requestId,source:clone(source),analysis:clone(result),proof,expiresAt:payload.expiresAt};
}
function link(f,actor,proof){
 const s=f.state,result=proof.analysis,group=groups[result.documentType];if(!group)return{status:'not-applicable'};
 if(result.plateStatus!=='ready'||!result.plate||result.needsReview)return{status:'review',group};
 const matches=s.draftTargets.filter(row=>row.companyId===actor.companyId&&row.plate===result.plate&&!row.deleted);
 if(!matches.length)return{status:'unmatched',group};if(matches.length!==1)return{status:'ambiguous',group};
 const target=matches[0],key=JSON.stringify([target.companyId,target.ownerId,target.carId,group]);
 if(s.draftMedia.has(key)||s.mediaRows.some(row=>row.company_id===target.companyId&&row.owner_id===target.ownerId&&row.car_id===target.carId&&row.group_name===group))return{status:'existing',group};if(s.draftLinkError)return{status:'error',group};
 const value={companyId:target.companyId,ownerId:target.ownerId,carId:target.carId,group,requestId:proof.requestId,sha256:proof.source.sha256};
 const source=f.byHash.get(proof.source.sha256),id='99100000-0000-4000-8000-'+String(s.draftLinkWrites.length+1).padStart(12,'0'),ext=proof.source.mimeType==='image/png'?'png':proof.source.mimeType==='image/webp'?'webp':'jpg',filePath=[target.companyId,target.ownerId,encodeURIComponent(target.carId),id+'.'+ext].join('/');const media={id,company_id:target.companyId,owner_id:target.ownerId,car_id:target.carId,group_name:group,file_path:filePath,original_name:source.name,mime_type:proof.source.mimeType,file_size:source.bytes.length,created_at:'2027-03-15T00:30:00.000Z'};s.mediaRows.unshift(media);s.draftMediaBytes.set(filePath,{bytes:source.bytes,type:proof.source.mimeType,companyId:target.companyId});s.draftMedia.set(key,value);s.draftLinkWrites.push(clone(value));s.draftEvents.push({phase:'link',requestId:proof.requestId});return{status:'linked',group};
}
async function install(f){
 const p=f.page,s=f.state;s.tempCalls=[];s.draftSaveCalls=[];s.draftProofs=new Map();s.draftSaved=new Map();s.draftAllowed=new Set();s.draftSaveHold=null;s.draftTempHold=null;s.draftTempErrors=new Map();s.draftLostAck=false;s.draftLinkError=false;s.draftEvents=[];s.draftMedia=new Map();s.draftMediaBytes=new Map();s.draftVehicleDownloads=[];s.draftLinkWrites=[];s.draftOriginalRows=s.scannerRows.size;
 s.draftTargets=[{companyId:COMPANY,ownerId:A,carId:'unsigned-a',plate:'123가4567'},{companyId:COMPANY,ownerId:B,carId:'stock-b',plate:'45나6789'},{companyId:OTHER_COMPANY,ownerId:A,carId:'foreign-same-plate',plate:'123가4567'}];
 s.mediaEnabled=true;for(const target of s.draftTargets){const data=s.companyData.get(target.companyId)?.datasets.find(row=>row.ownerId===target.ownerId&&row.dataset==='cars'),car=data?.payload.find(row=>row.id===target.carId);if(car)car.plate=target.plate;}
 const oldDownload=s.download.bind(s);s.download=async(label,input)=>{const file=s.draftMediaBytes.get(input.filePath);if(!file)return oldDownload(label,input);const actor=s.scope(input.token);assert(actor&&actor.companyId===file.companyId&&input.bucket==='zc-vehicle-private');s.draftVehicleDownloads.push({companyId:actor.companyId,filePath:input.filePath,sha256:sha(file.bytes)});return{base64:file.bytes.toString('base64'),type:file.type,error:null};};
 await p.route('**/api/scanner',async route=>{const req=route.request();if((req.headers()['content-type']||'').startsWith('multipart/form-data')){const{body}=await multipart(req);if(body.action==='upload')assert(s.draftAllowed.has(body.requestId),'No durable fallback upload before its explicit confirmation');}return route.fallback();});
 await p.route('**/api/scanner-draft',async route=>{
  const req=route.request(),{form,file,body}=await multipart(req),registration=body.phase==='registration';assert.equal(req.method(),'POST');assert.equal(new URL(req.url()).search,'');assert.deepEqual([...form.keys()].sort(),(registration?['phase','companyId','requestId','proof','file']:['phase','companyId','requestId','file',...(body.previousProof?['previousProof']:[])]).sort());assert(UUID.test(body.requestId));const actor=actorFor(f,req,body.companyId),bytes=Buffer.from(await file.arrayBuffer());assert(bytes.length&&bytes.length<=5*1024*1024);let source,spec;
  if(registration){const previous=s.draftProofs.get(body.proof);assert(previous&&previous.requestId===body.requestId&&previous.userId===actor.id&&previous.companyId===actor.companyId);source=previous.source;spec=f.byHash.get(source.sha256);assert(spec);assert.equal(file.type,'image/jpeg');const pixels=await base.bitmap(p,bytes);assert.deepEqual([pixels.width,pixels.height],spec.rotation%180?[source.height,Math.ceil(source.width*.3)]:[source.width,Math.ceil(source.height*.3)]);if(spec.cropCanary!==false){assert.equal(pixels.magenta,0,'Only the corrected source upper30% reaches the registration phase');assert(pixels.corner[2]>pixels.corner[0]+50);}}
  else{assert.equal(body.phase,'analyze');spec=f.byHash.get(sha(bytes));assert(spec,'Only generated document bytes are accepted');source={sha256:sha(bytes),...imageSize(bytes,file.type),mimeType:file.type};}
  const previous=body.previousProof?s.draftProofs.get(body.previousProof):null;if(body.previousProof){assert(previous&&previous.userId===actor.id&&previous.companyId===actor.companyId&&previous.requestId!==body.requestId&&previous.source.sha256!==source.sha256&&previous.analysis.documentType==='performance-1'&&previous.analysis.plateStatus==='ready');assert(Date.parse(previous.expiresAt)>Date.parse(s.now));}
  const call={phase:body.phase,companyId:body.companyId,requestId:body.requestId,sourceSha256:source.sha256,bytes:bytes.length,name:spec.name,...(previous?{previousRequestId:previous.requestId}:{})};s.tempCalls.push(call);
  if(s.draftTempHold&&(!s.draftTempHold.phase||s.draftTempHold.phase===body.phase)&&(!s.draftTempHold.name||s.draftTempHold.name===spec.name)){const hold=s.draftTempHold;hold.started.resolve();await hold.release.promise;}
  const failure=s.draftTempErrors.get(spec.name);if(failure){if(failure.once)s.draftTempErrors.delete(spec.name);return response(route,failure.status||503,{ok:false,code:failure.code||'OCR_SETUP_REQUIRED',error:'Synthetic temporary OCR unavailable'});}
  let result=analysis(spec,body.phase);if(previous&&result.documentType==='performance-2'&&spec.missingPlate&&!spec.review&&!spec.directionReview&&!result.plate)result={...result,plate:previous.analysis.plate,plateNeedsReview:false,plateStatus:'ready'};return response(route,200,proofFor(f,actor,body.requestId,source,result));
 });
 await p.route('**/api/scanner-save',async route=>{
  const req=route.request(),{form,file,body}=await multipart(req);assert.deepEqual([...form.keys()].sort(),['companyId','requestId','file','proof'].sort());assert(UUID.test(body.requestId));const actor=actorFor(f,req,body.companyId),bytes=Buffer.from(await file.arrayBuffer()),proof=s.draftProofs.get(body.proof);assert(s.draftAllowed.has(body.requestId),'No scanner save or vehicle write before its explicit confirmation');assert(proof&&proof.requestId===body.requestId&&proof.companyId===actor.companyId&&proof.userId===actor.id&&proof.source.sha256===sha(bytes)&&proof.source.mimeType===file.type);
  const call={requestId:body.requestId,companyId:body.companyId,name:file.name,sha256:sha(bytes),proofSha256:sha(Buffer.from(body.proof))};s.draftSaveCalls.push(call);let result=s.draftSaved.get(body.requestId);
  if(!result){const linkage=link(f,actor,proof);s.currentUpload={type:file.type,size:file.size};const item=s.scannerSeed(actor.companyId,file.name,'2027-03-14T15:30:00.'+String(s.scannerSequence).padStart(6,'0')+'Z');s.currentUpload=null;s.scannerBytes.set(item.id,bytes);const metadata=publicAnalysis(proof.analysis,item);s.scannerAnalyses.set(item.id,metadata);result={ok:true,companyId:actor.companyId,item,duplicate:false,analysis:metadata,linkage};s.draftSaved.set(body.requestId,clone(result));s.draftEvents.push({phase:'inbox',requestId:body.requestId});}
  else result={...clone(result),duplicate:true};
  if(s.draftSaveHold){const hold=s.draftSaveHold;hold.started.resolve();await hold.release.promise;}
  if(s.draftLostAck){s.draftLostAck=false;return response(route,502,{ok:false,code:'NETWORK',error:'Synthetic saved response lost'});}return response(route,200,result);
 });
 return f;
}
async function fixture(browser,options={}){const f=await base.fixture(browser,options);await install(f);await addDocument(f,{name:'pending-registration.png',type:'image/png',plate:'123가4567'});await addDocument(f,{name:'pending-performance-1.jpg',documentType:'performance-1',plate:'45나6789'});await addDocument(f,{name:'pending-performance-2.jpg',documentType:'performance-2',plate:null,review:true});await addDocument(f,{name:'pending-unknown.jpg',documentType:'unclassified',plate:null});return f;}
async function stage(f,names,method='input'){
 const files=names.map(name=>{const d=f.documents.get(name);assert(d);return{name,mimeType:d.type,buffer:d.bytes};});
 if(method==='drop')await f.page.locator('[data-scanner-dropzone]').evaluate((target,items)=>{const transfer=new DataTransfer();for(const item of items)transfer.items.add(new File([Uint8Array.from(atob(item.base64),c=>c.charCodeAt(0))],item.name,{type:item.type}));target.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}));},files.map(value=>({name:value.name,type:value.mimeType,base64:value.buffer.toString('base64')})));
 else await f.page.locator(selectors.files).setInputFiles(files);return files;
}
async function confirmSave(f,accept=true){
 const p=f.page;await p.locator(selectors.save).click();const dialog=p.locator(selectors.dialog);await dialog.waitFor();assert((await dialog.innerText()).includes('선택된 이미지 저장 하시겠습니까?'));
 if(accept){const checked=await p.locator(selectors.check+':checked').evaluateAll(inputs=>inputs.map(input=>input.dataset.scannerDraftCheck));assert(checked.length);checked.forEach(id=>f.state.draftAllowed.add(id));}
 await dialog.locator(accept?'[data-message-accept]':'[data-message-cancel]').click();await dialog.waitFor({state:'hidden'});
}
const draft=(page,id)=>page.locator('[data-scanner-session-id="draft:'+id+'"]');
async function checkedIds(page){return page.locator(selectors.check).evaluateAll(inputs=>inputs.map(input=>({id:input.dataset.scannerDraftCheck,checked:input.checked})));}
function noDurableWrites(f){assert.equal(f.state.scannerRows.size,f.state.draftOriginalRows);assert.equal(f.state.draftSaveCalls.length,0);assert.equal(f.state.draftLinkWrites.length,0);assert.equal(f.state.scannerCalls.filter(c=>c.action==='upload').length,0);}
module.exports={fixture,install,addDocument,stage,confirmSave,checkedIds,draft,selectors,analysis,noDurableWrites,base,sha,clone,COMPANY,OTHER_COMPANY,A,B};
