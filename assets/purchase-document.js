// Unsaved purchase only. Reuse the existing Vision endpoint,
// tax evidence controls and the single attachment queue on successful save.
(()=>{
 'use strict';
 const by=id=>document.getElementById(id);
 let ui,job,active=false,loaded=false,last='',actor,session,recognized;
 const permitted=()=>location.origin==='https://s-note.kr';
 const automatic=new Map(),catalogFields=['make','group','generation','grade'];
 const status=(message,state='')=>{ui.status.textContent=message;ui.status.dataset.state=state;};
 function current(){
   return active&&currentUser===actor&&session===snote220RegistrationSession&&by('overlay').classList.contains('open')
     &&['admin','dealer'].includes(actor?.role)&&SnotePurchaseRegistration.mode()==='purchase'&&!SnotePurchaseRegistration.isPending()&&!SnotePurchaseRegistration.isSaving();
 }
 function disarm(){
   ui.file.value='';ui.file.disabled=true;
   ui.consent.checked=false;ui.pick.disabled=true;
 }
 function cancel(){
   if(job){job.controller.abort();job=null;}
   recognized=null;
   if(ui)disarm();
 }
 function stop(){
   cancel();active=false;actor=null;automatic.clear();last='';loaded=false;
   if(ui){ui.model.value='';ui.review.reset();ui.facts.open=false;}
 }
 function picture(file){
   ui.remove.hidden=!file;
   ui.consent.disabled=!permitted();
   ui.pick.textContent=file?'사진 변경':'이미지 등록';
 }
 function mount(panel){
   const box=document.createElement('section'),facts=document.createElement('details');
   box.id='purchase-doc';facts.id='purchase-doc-facts';
   box.innerHTML=`<input type="file" hidden disabled accept="image/jpeg,image/png,image/webp" aria-label="자동차 등록증 이미지">
   <div class="doc-main"><div class="doc-copy"><strong>자동차 등록증</strong>
   <p id="purchase-doc-notice">사진을 선택하면 이 기기에서 읽고 차량번호·차대번호를 포함한 차량 정보와 제원만 S-NOTE 서버를 거쳐 Google Vision에 한 번 보냅니다. 차량 등록 시 원본을 S-NOTE 비공개 저장소에 보관합니다.</p>
   <label><input type="checkbox" autocomplete="off" aria-describedby="purchase-doc-notice">이번 사진의 열람·전송 및 자동 분석에 동의합니다.</label></div>
   <div class="doc-tools"><button type="button" data-doc="pick" disabled>이미지 등록</button><button type="button" data-doc="remove" hidden>삭제</button></div></div>
   <p role="status"></p>`;
   facts.innerHTML=`<summary>등록증 인식값 확인 및 수정</summary><div class="doc-model"><label>등록증 차명<input maxlength="85" autocomplete="off" id="purchase-doc-model"></label><button type="button">분류표 대조</button></div>`;
   panel.prepend(box);panel.querySelector('.purchase-registration-vehicle-grid').after(facts);
   const field=k=>by(({registrationFormat:'new-registration-format',manufactureYearMonth:'new-manufacture-year-month'})[k]||'purchase-doc-'+k);
   const review=SnoteRegistrationTaxReview.create(facts.querySelector('.doc-model'),field,'purchase-doc-');
   const button=k=>box.querySelector('[data-doc="'+k+'"]');
   ui={box,facts,review,model:field('model'),file:box.querySelector('[type=file]'),consent:box.querySelector('[type=checkbox]'),
     pick:button('pick'),remove:button('remove'),status:box.querySelector('[role=status]')};
   const {file,pick,remove,consent}=ui;
   const allowed=()=>permitted()&&current()&&consent.checked;
   consent.onchange=e=>{pick.disabled=!e.isTrusted||!allowed();};
   pick.onclick=e=>{
     if(!e.isTrusted||!allowed())return;
     file.disabled=false;file.click();
   };
   file.oncancel=disarm;
   file.onchange=e=>{
     const next=e.isTrusted&&!file.disabled&&allowed()?file.files?.[0]:null;
     disarm();
     if(!next)return;
     if(!['image/jpeg','image/png','image/webp'].includes(next.type)||!next.size||next.size>10*1024*1024){
       replace(null);
       return status('첨부하지 않았습니다. 10MB 이하 JPG, PNG, WEBP 이미지를 선택하세요.','error');
     }
     replace(next);
     void analyze(next);
   };
   remove.onclick=()=>{if(current())replace(null);};
   facts.querySelector('button').onclick=()=>{if(current())classify(ui.model.value,review.read().make);};
   facts.addEventListener('input',()=>{loaded=true;});
   field('tax-modelYear').addEventListener('input',()=>{by('new-year').value=field('tax-modelYear').value;});
   by('new-year').addEventListener('input',()=>{
     if(!current())return;
     field('tax-modelYear').value=by('new-year').value;
     if(loaded)field('tax-modelYear').dispatchEvent(new Event('input',{bubbles:true}));
   });
 }
 function start(panel,purchase){
   stop();
   if(!ui)mount(panel);
   ui.box.hidden=ui.facts.hidden=!purchase;
   if(!purchase)return;
   active=true;actor=currentUser;session=snote220RegistrationSession;
   picture(zcAutoRegPendingFile);
   status(!permitted()?'자동 분석은 운영 S-NOTE에서만 가능합니다.':zcAutoRegPendingFile?'등록증 1장 첨부됨':'');
 }
 function replace(file){
   cancel();
   // Only a completed, matching scan may enter the save queue.
   zcAutoRegPendingFile=null;
   // Keep manually entered values. Clear only outputs still owned by this scan.
   const allAuto=catalogFields.every(f=>!snote98Choice(f)||automatic.get(by('new-'+f))===by('new-'+f).value);
   for(const [node,v] of automatic){
     if(node.value!==v||!allAuto&&catalogFields.some(f=>node.id==='new-'+f))continue;
     node.value='';
   }
   if(allAuto&&automatic.has(by('new-make')))fillVehicleSelect('make');
   automatic.clear();ui.review.reset();ui.facts.open=false;
   if(last)SnotePurchaseTax.prefill({category:'',use:''});
   last='';loaded=false;picture(file);status('');updateAddSummary();
 }
 function write(node,value){
   if(!value||node.value&&node.value!==automatic.get(node))return;
   node.value=value;automatic.set(node,node.value);
 }
 function classify(name,make){
   const row=SnoteRegistrationCatalog.detail(name,make);
   if(!row){status('차명과 제조사를 확인하고 목록에서 직접 선택하세요.','error');return;}
   const values=[row.make,row.group,row.generation,row.id];
   for(const [i,f] of catalogFields.entries()){
     const node=by('new-'+f),value=values[i];
     if(!value)break;
     if(node.value===value)continue;
     if(node.value&&node.value!==automatic.get(node)){
       status('직접 선택한 차량 분류를 유지했습니다. 등록증과 대조하세요.','error');return;
     }
     if(![...node.options].some(o=>o.value===value))break;
     write(node,value);
     fillVehicleSelect(['group','model','grade','trim'][i]);
   }
   status([row.make,row.group,row.generation,row.grade,row.subgrade].filter(Boolean).join(' · ')+
     (row.id?' · 분류표 일치':' · 미선택 등급과 트림을 확인하세요.'),'done');
 }
 function identifier(key,value){
   return String(value||'').normalize('NFKC').toUpperCase().replace(key==='plate'?/[\s.·-]/g:/\s/g,'');
 }
 function mismatch(ids,allowBlank){
   for(const key of ['plate','vin']){
     const field=by('new-'+key),value=identifier(key,field.value);
     if(ids[key]&&!(allowBlank&&!value)&&value!==ids[key])return field;
   }
 }
 async function analyze(file){
   if(!permitted()||!current()||job)return;
   const controller=new AbortController(),task=job={controller};
   const valid=()=>job===task&&permitted()&&current()&&!zcAutoRegPendingFile;
   status('등록증을 분석하고 있습니다.');
   let timer;
   try{
     const crop=await SnoteRegistrationCrop.purchase(file,valid);
     if(!valid())return;
     if(!crop?.blob?.size)return status('등록증을 구분하지 못해 전송하거나 첨부하지 않았습니다. 한 장만 크게 찍거나 직접 입력하세요.','error');
     timer=setTimeout(()=>controller.abort(),60000);
     const fields=await snote334RecognizeVisionFields(crop.blob,valid,controller.signal,undefined,true);
     if(!valid())return;
     if(!fields)throw Error('등록증 분석 중단');
     const e=fields.taxEvidence||{},conflicts=new Set(e.conflicts||[]);
     const clean=SnoteRegistrationComparison.visionValue;
     const ids={plate:clean('plate',fields.plate),vin:clean('vin',fields.vin)};
     if(Object.keys(ids).some(k=>conflicts.has(k)||fields[k]&&(!ids[k]||identifier(k,fields[k])!==ids[k])))
       return status('차량번호 또는 차대번호가 불명확해 첨부하지 않았습니다. 사진을 다시 선택하거나 직접 입력하세요.','error');
     const raw={...e,model:clean('model',e.model||fields.model),registrationFormat:clean('registrationFormat',e.registrationFormat||fields.registrationFormat),
       manufactureYearMonth:clean('manufactureYearMonth',e.manufactureYearMonth||fields.manufactureYearMonth)};
     for(const k of conflicts)delete raw[k];
     const identified=ids.plate||ids.vin||raw.model&&raw.registrationFormat;
     if(!identified&&!raw.model&&!raw.registrationFormat&&!raw.specManagementNumber&&!raw.manufactureYearMonth)
       return status('차량을 식별하지 못해 첨부하지 않았습니다. 사진을 다시 선택하거나 직접 입력하세요.','error');
     const {data,derived}=await SnoteRegistrationCatalog.enrich(raw);
     if(!valid())return;
     if(controller.signal.aborted)throw new DOMException('Timeout','AbortError');
     if(mismatch(ids,true))return status('기존 차량번호 또는 차대번호가 달라 첨부하지 않았습니다. 사진과 입력값을 확인하세요.','error');
     write(by('new-plate'),ids.plate);write(by('new-vin'),ids.vin);write(ui.model,data.model);
     write(by('new-registration-format'),data.registrationFormat);
     write(by('new-manufacture-year-month'),data.manufactureYearMonth);
     write(by('new-year'),clean('year',data.modelYear));
     if(by('new-year').value)data.modelYear=by('new-year').value;
     ui.review.populate(data,fields.payloadZeroCandidate,derived);loaded=true;ui.facts.open=true;
     if(!identified)status('일부 항목만 인식해 사진은 첨부하지 않았습니다. 입력값을 확인하세요.','error');
     else if(!conflicts.size)classify(ui.model.value,ui.review.read().make);
     else status('상충하는 항목을 원본과 대조해 주세요.','error');
     if(!crop.hasSpecs)ui.status.textContent+=' 제원표를 구분하지 못했습니다. 누락된 제원을 직접 확인하세요.';
     updateAddSummary();
     if(identified&&valid()){recognized=ids;zcAutoRegPendingFile=file;}
   }catch(error){
     if(valid())status(error.name==='AbortError'?'분석 시간이 초과됐습니다. 다시 시도하세요.':'이미지를 분석하지 못했습니다. 사진과 로그인 상태를 확인하세요.','error');
   }finally{
     clearTimeout(timer);
     if(job===task){job=null;picture(zcAutoRegPendingFile);}
   }
 }
 function facts(){return current()&&loaded?ui.review.read():null;}
 function validate(){
   if(!current())return;
   if(job)return {message:'등록증 분석이 끝나면 다음 단계로 진행하세요.',field:ui.remove};
   const changed=recognized&&mismatch(recognized,false);
   if(changed)return {message:'등록증 인식값과 차량번호 또는 차대번호가 다릅니다. 값을 복원하거나 등록증을 삭제하고 직접 입력하세요.',field:changed};
   const evidence=facts();if(!evidence)return;
   if(!evidence.make)evidence.make=snote98Choice('make');
   if(!evidence.name)evidence.name=snote98Choice('group');
   const invalid=ui.review.panel.querySelector('[aria-invalid="true"]');
   if(invalid||!ui.review.confirmed()){
     ui.facts.open=true;return {message:'등록증의 상충 항목 또는 입력 형식을 확인하세요.',field:invalid||by('purchase-doc-tax-manufactureYear')};
   }
   const key=JSON.stringify(evidence);
   if(key!==last){SnotePurchaseTax.prefill(evidence);last=key;}
 }
 for(const event of ['snote:auth-reset','pagehide'])addEventListener(event,()=>{if(active)zcAutoRegPendingFile=null;stop();});
 window.SnotePurchaseDocument=Object.freeze({start,stop,validate,facts});
})();
