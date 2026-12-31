// Unsaved purchase only. Reuse the existing Vision endpoint,
// tax evidence controls and the single attachment queue on successful save.
(()=>{
 'use strict';
 const by=id=>document.getElementById(id);
 let ui,job,url='',active=false,loaded=false,last='',actor,session,scan;
 const automatic=new Map(),catalogFields=['make','group','generation','grade'];
 const status=(message,state='')=>{ui.status.textContent=message;ui.status.dataset.state=state;};
 function current(){
   return active&&currentUser===actor&&session===snote220RegistrationSession&&by('overlay').classList.contains('open')
     &&['admin','dealer'].includes(actor?.role)&&SnotePurchaseRegistration.mode()==='purchase'&&!SnotePurchaseRegistration.isPending()&&!SnotePurchaseRegistration.isSaving();
 }
 function cancel(){
   if(job){job.controller.abort();job=null;}
   scan=null;
   if(ui)ui.run.disabled=!zcAutoRegPendingFile;
 }
 function stop(){
   cancel();active=false;actor=null;automatic.clear();last='';loaded=false;
   if(url)URL.revokeObjectURL(url);url='';
   if(ui){ui.preview.removeAttribute('src');ui.file.value='';ui.model.value='';ui.review.reset();ui.facts.open=false;}
 }
 function picture(file){
   if(url)URL.revokeObjectURL(url);
   url=file?URL.createObjectURL(file):'';
   if(file)ui.preview.src=url;else ui.preview.removeAttribute('src');
   ui.preview.hidden=ui.remove.hidden=!file;ui.run.disabled=!file;
   ui.pick.textContent=file?'사진 변경':'이미지 등록';
   ui.run.textContent='등록증 분석';
   status(file?'분석 시 차량번호·차대번호를 포함한 차량 정보와 제원 영역만 자동 선택해 Google Vision에 한 번 전송합니다.':'등록증을 첨부하고 분석하면 차량 정보를 채웁니다.');
 }
 function mount(panel){
   const box=document.createElement('section'),facts=document.createElement('details');
   box.id='purchase-doc';facts.id='purchase-doc-facts';
   box.innerHTML=`<div class="doc-main"><img hidden alt="등록증 미리보기"><div class="doc-copy"><strong>자동차 등록증</strong>
   <p role="status"></p></div><div class="doc-tools"><input type="file" hidden accept="image/jpeg,image/png,image/webp" aria-label="자동차 등록증 이미지">
   <button type="button" data-doc="pick">이미지 등록</button><button type="button" data-doc="run" disabled>등록증 분석</button><button type="button" data-doc="remove" hidden>삭제</button></div></div>`;
   facts.innerHTML=`<summary>등록증 인식값 확인 및 수정</summary><div class="doc-model"><label>등록증 차명<input maxlength="85" autocomplete="off" id="purchase-doc-model"></label><button type="button">분류표 대조</button></div>`;
   panel.prepend(box);panel.querySelector('.purchase-registration-vehicle-grid').after(facts);
   const field=k=>by(({registrationFormat:'new-registration-format',manufactureYearMonth:'new-manufacture-year-month'})[k]||'purchase-doc-'+k);
   const review=SnoteRegistrationTaxReview.create(facts.querySelector('.doc-model'),field,'purchase-doc-');
   const button=k=>box.querySelector('[data-doc="'+k+'"]');
   ui={box,facts,review,model:field('model'),preview:box.querySelector('img'),file:box.querySelector('input'),
     pick:button('pick'),run:button('run'),remove:button('remove'),status:box.querySelector('p')};
   const {file,pick,remove,run}=ui;
   pick.onclick=()=>file.click();
   file.onchange=()=>{
     const next=file.files?.[0];file.value='';
     if(!current()||!next)return;
     if(!['image/jpeg','image/png','image/webp'].includes(next.type)||!next.size||next.size>10*1024*1024)
       return status('10MB 이하 JPG, PNG, WEBP 이미지를 선택하세요.','error');
     replace(next);
   };
   remove.onclick=()=>{if(current())replace(null);};
   run.onclick=analyze;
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
 }
 function replace(file){
   cancel();
   // Keep manually entered values. Clear only outputs still owned by this scan.
   const allAuto=catalogFields.every(f=>!snote98Choice(f)||automatic.get(by('new-'+f))===by('new-'+f).value);
   for(const [node,v] of automatic){
     if(node.value!==v||!allAuto&&catalogFields.some(f=>node.id==='new-'+f))continue;
     node.value='';
   }
   if(allAuto&&automatic.has(by('new-make')))fillVehicleSelect('make');
   automatic.clear();ui.review.reset();ui.facts.open=false;
   if(last)SnotePurchaseTax.prefill({category:'',use:''});
   last='';loaded=false;zcAutoRegPendingFile=file;picture(file);updateAddSummary();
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
 async function analyze(){
   const file=zcAutoRegPendingFile;
   if(!current()||job||!file||scan?.done)return;
   const controller=new AbortController(),task=job={controller};
   const valid=()=>job===task&&current()&&zcAutoRegPendingFile===file;
   ui.run.disabled=true;status('분석할 영역을 찾고 있습니다.');
   let timer;
   try{
     if(!scan){
       const crop=await SnoteRegistrationCrop.purchase(file,valid);
       if(!valid())return;
       if(!crop)return status('차량 정보 표를 구분하지 못해 전송하지 않았습니다. 등록증 전체가 선명하게 보이도록 다시 찍거나 직접 입력하세요.','error');
       timer=setTimeout(()=>controller.abort(),60000);
       const fields=await snote334RecognizeVisionFields(crop.blob,valid,controller.signal,(_,copy)=>{if(valid())status(copy);},true);
       if(!valid())return;
       if(!fields)throw Error('등록증 분석 중단');
       scan={fields,hasSpecs:crop.hasSpecs,done:false};
     }
     const {fields}=scan;
     const e=fields.taxEvidence||{},conflicts=new Set(e.conflicts||[]);
     const clean=(k,v)=>{const value=zc77Sanitize(k,v);return zc77Valid(k,value)?value:'';};
     const raw={...e,model:clean('model',e.model||fields.model),registrationFormat:clean('registrationFormat',e.registrationFormat||fields.registrationFormat),
       manufactureYearMonth:clean('manufactureYearMonth',e.manufactureYearMonth||fields.manufactureYearMonth)};
     for(const k of conflicts)delete raw[k];
     const {data,derived}=await SnoteRegistrationCatalog.enrich(raw);
     if(!valid())return;
     const sameId=(k,v)=>!v||!by('new-'+k).value||by('new-'+k).value.replace(/\s/g,'').toUpperCase()===v;
     const plate=clean('plate',fields.plate),vin=clean('vin',fields.vin);
     if(!sameId('plate',plate)||!sameId('vin',vin))return status('기존 차량번호 또는 차대번호가 다릅니다. 사진과 입력값을 확인하세요.','error');
     scan.done=true;
     write(by('new-plate'),plate);write(by('new-vin'),vin);write(ui.model,data.model);
     write(by('new-registration-format'),data.registrationFormat);
     write(by('new-manufacture-year-month'),data.manufactureYearMonth);
     write(by('new-year'),clean('year',data.modelYear));
     if(by('new-year').value)data.modelYear=by('new-year').value;
     ui.review.populate(data,fields.payloadZeroCandidate,derived);loaded=true;ui.facts.open=true;
     if(!conflicts.size)classify(ui.model.value,ui.review.read().make);
     else status('상충하는 항목을 원본과 대조해 주세요.','error');
     if(!scan.hasSpecs)ui.status.textContent+=' 제원표를 구분하지 못했습니다. 누락된 제원을 직접 확인하세요.';
     updateAddSummary();
   }catch(error){
     if(valid())status(error.name==='AbortError'?'분석 시간이 초과됐습니다. 다시 시도하세요.':'이미지를 분석하지 못했습니다. 사진과 로그인 상태를 확인하세요.','error');
   }finally{
     clearTimeout(timer);
     if(job===task){
       job=null;ui.run.disabled=!!scan?.done;
       ui.run.textContent=scan?.done?'분석 완료':scan?'결과 다시 적용':'등록증 분석';
     }
   }
 }
 function facts(){return current()&&loaded?ui.review.read():null;}
 function validate(){
   if(!current())return;
   if(job)return {message:'등록증 분석이 끝나면 다음 단계로 진행하세요.',field:ui.pick};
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
