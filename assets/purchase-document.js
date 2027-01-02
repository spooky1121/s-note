// Unsaved purchase only. Reuse the existing Vision endpoint,
// tax evidence controls and the single attachment queue on successful save.
(()=>{
 'use strict';
 const by=id=>document.getElementById(id);
 let ui,job,active=false,loaded=false,last='',actor,session,recognized,original,verify,attachedIds;
 const permitted=()=>location.origin==='https://s-note.kr';
 let learnedChoice=null,completion=null,assisted=false,wizardAssisted=false;
 let differing=[],history,photos,forgetReading,restoredSpecs,observation,methodObservation,needsReview=false;
 function reviewPrompt(required,reason=''){
   needsReview=!!required;
   ui.checked.checked=false;
   ui.prompt.hidden=!(needsReview||observation||differing.length);
   ui.explanation.textContent=required?reason+' · 원본과 대조했습니다.':differing.length?'직접 입력한 '+differing.map(x=>x.label).join(', ')+' 값을 원본과 대조했습니다.':'원본과 대조했습니다. 저장 시 칸별 판독 결과를 반영합니다.';
 }
 const automatic=new Map(),catalogFields=['make','group','generation','grade'];
 const status=(message,state='')=>{ui.status.textContent=message;ui.status.dataset.state=state;};
 function current(){
   return active&&currentUser===actor&&session===snote220RegistrationSession&&by('overlay').classList.contains('open')
     &&['admin','dealer'].includes(actor?.role)&&SnotePurchaseRegistration.mode()==='purchase'&&!SnotePurchaseRegistration.isPending()&&!SnotePurchaseRegistration.isSaving();
 }
 function disarm(){
   ui.file.value='';ui.file.disabled=true;
   ui.pick.disabled=!permitted();
 }
 function cancel(){
   if(job){job.controller.abort();job=null;}
   recognized=original=verify=attachedIds=learnedChoice=completion=null;assisted=false;
   restoredSpecs=null;forgetReading=null;observation=null;methodObservation=null;differing=[];
   if(ui)reviewPrompt(false);
   if(ui)disarm();
 }
 function stop(){
   cancel();active=false;actor=null;automatic.clear();last='';loaded=wizardAssisted=false;
   if(ui){ui.model.value='';ui.review.reset();ui.facts.open=false;}
 }
 function picture(file){
   ui.remove.hidden=!file;
   ui.attach.hidden=!original;
   ui.attach.textContent=zcAutoRegPendingFile?'원본 첨부 취소':'원본도 첨부';
   ui.attach.setAttribute('aria-pressed',String(!!zcAutoRegPendingFile));
   ui.pick.textContent=file?'사진 변경':'이미지 등록';
   ui.pick.disabled=!permitted();
 }
 function mount(panel){
   const box=document.createElement('section'),facts=document.createElement('details');
   box.id='purchase-doc';facts.id='purchase-doc-facts';
   box.innerHTML=`<input type="file" hidden disabled accept="image/jpeg,image/png,image/webp" aria-label="자동차 등록증 이미지">
   <div class="doc-main"><strong>자동차 등록증 자동 분석</strong>
   <div class="doc-tools"><button type="button" data-doc="pick" aria-describedby="purchase-doc-notice" disabled>이미지 등록</button><button type="button" data-doc="attach" hidden>원본도 첨부</button><button type="button" data-doc="remove" hidden>삭제</button></div></div>
   <p id="purchase-doc-notice">사진을 선택하면 차량 정보와 제원만 잘라 S-NOTE를 통해 Google Vision으로 보냅니다. 차량번호와 차대번호는 이 기기에서 읽습니다. 같은 상사에서 형식을 대조할 때 형식·차종 코드와 중복 확인용 식별값을 기록합니다. 원본을 대조하고 저장하면 내 계정에 양식별 판독 결과와 중복 확인용 식별값을 기록합니다. 원본 첨부는 선택 사항입니다.</p>
   <p role="status"></p>`;
   facts.innerHTML=`<summary>등록증 인식값 확인 및 수정</summary><div class="doc-model"><label>등록증 차명<input maxlength="85" autocomplete="off" id="purchase-doc-model"></label><button type="button">분류표 대조</button></div><label class="doc-confirm" hidden><input type="checkbox" id="purchase-doc-reviewed"><span></span></label>`;
   panel.prepend(box);panel.querySelector('.purchase-registration-vehicle-grid').after(facts);
   const field=k=>by(({registrationFormat:'new-registration-format',manufactureYearMonth:'new-manufacture-year-month'})[k]||'purchase-doc-'+k);
   const review=SnoteRegistrationTaxReview.create(facts.querySelector('.doc-model'),field,'purchase-doc-');
   const button=k=>box.querySelector('[data-doc="'+k+'"]');
   const prompt=facts.querySelector('.doc-confirm'),checked=by('purchase-doc-reviewed');
   ui={box,facts,review,prompt,checked,explanation:prompt.querySelector('span'),model:field('model'),file:box.querySelector('[type=file]'),attach:button('attach'),
     pick:button('pick'),remove:button('remove'),status:box.querySelector('[role=status]')};
   const {file,pick,remove,attach}=ui;
   // An edit invalidates any earlier approval, including manual corrections.
   panel.addEventListener('input',event=>{
     if(event.target!==checked&&active&&(facts.contains(event.target)||
       /^new-(vin|plate|year|registration-format|manufacture-year-month|make|group|generation|grade)$/.test(event.target.id)))checked.checked=false;
   });
   const allowed=()=>permitted()&&current();
   attach.onclick=async e=>{
     if(!e.isTrusted||!allowed()||job||!original)return;
     if(zcAutoRegPendingFile){
       zcAutoRegPendingFile=attachedIds=null;
       picture(original);
       return status('원본 첨부를 취소했습니다. 인식값은 유지됩니다.');
     }
     const expected={plate:identifier('plate',by('new-plate').value),vin:identifier('vin',by('new-vin').value)};
     if(!expected.plate&&!expected.vin||mismatch(recognized,false))
       return status('원본 대조를 위해 차량번호와 차대번호를 확인하고 입력하세요.','error');
     const task=job={controller:new AbortController()};
     const live=()=>job===task&&allowed()&&!zcAutoRegPendingFile;
     status('이 기기에서 차량번호와 차대번호를 대조하고 있습니다.');
     try{
       const result=await verify(expected,live);
       if(!live())return;
       if(result!=='match'||changedSince(expected))
         return status(result==='mismatch'?'번호가 일치하지 않아 원본을 첨부하지 않았습니다.':'번호를 확인할 수 없습니다. 차량번호와 차대번호를 모두 입력하고 다시 시도하세요.','error');
       attachedIds=expected;zcAutoRegPendingFile=original;
       status('번호가 일치합니다. 차량 저장 시 등록증 원본도 첨부합니다.','done');
     }catch{
       if(live())status('번호 대조에 실패해 원본을 첨부하지 않았습니다.','error');
     }finally{
       if(job===task){job=null;picture(original);}
     }
   };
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
   remove.onclick=()=>{if(current()){forgetReading?.();replace(null);}};
   for(const node of [ui.model,by('new-registration-format'),by('new-vin'),by('new-plate'),
      field('tax-seatingCapacity'),field('tax-specManagementNumber')]){
     node.addEventListener('input',()=>{
       if(!current())return;
       forgetReading?.();forgetReading=null;
       if(!restoredSpecs)return;
       for(const [key,value] of Object.entries(restoredSpecs)){
         const control=field('tax-'+(key==='fuelType'?'fuel':key));
         if(control!==node&&control.value===String(value))control.value='';
       }
       restoredSpecs=null;
       status('대조 기준이 바뀌어 이전 사진이나 저장 기록으로 보완한 제원을 지웠습니다.');
       updateAddSummary();
     });
   }
   facts.querySelector('button').onclick=reclassify;
   for(const node of [ui.model,by('new-registration-format'),by('new-vin'),by('new-plate'),field('tax-make')]){
     node.addEventListener('input',()=>{
       if(!current()||!completion)return;
       // Remove only suggestions that still belong to this comparison.
       // Preserve typed corrections and any independently verified attachment.
       for(const key of Object.keys(completion.fill)){
         const linked=key==='model'?ui.model:by(key==='vin'?'new-vin':'new-registration-format');
         if(linked!==node&&linked.value===automatic.get(linked))linked.value='';
         automatic.delete(linked);
       }
       completion=null;
       clearClassification();
       status('대조 기준이 바뀌었습니다. 수정한 값으로 분류표를 다시 대조하세요.');
       updateAddSummary();
     });
   }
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
 // Keep a legacy wizard photo local until the same explicit ID check as
 // inline registration succeeds. Opening or closing the form never queues it.
 function offer(file,fromComparison=false){
   if(!current()||!permitted()||job||!file?.size||original)return;
   // The wizard writes the main form directly. Its suggestions can outlive
   // the optional photo, so retain the warning until this draft closes.
   original=file;recognized={};wizardAssisted||=fromComparison;
   verify=async(expected,live)=>{
     const scan=await SnoteRegistrationCrop.purchase(file,live);
     if(!live()||!scan?.blob?.size||!SnoteRegistrationCrop.masked(scan.blob))return 'unknown';
     return scan.verify(expected,live);
   };
   picture(file);
   status('인식값을 가져왔습니다. 원본은 번호를 대조한 뒤 별도로 첨부할 수 있습니다.');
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
   automatic.clear();
   loaded=ui.review.reset({keepEdits:true})||!!ui.model.value;
   ui.facts.open=loaded;
   if(last)SnotePurchaseTax.prefill({category:'',use:''});
   last='';picture(file);status('');updateAddSummary();
 }
 function write(node,value){
   if(!value||node.value&&node.value!==automatic.get(node))return;
   node.value=value;automatic.set(node,node.value);
 }
 // Typed values win over the photo, but a code, date or count that reads
 // differently waits until either side has been compared with the original.
 function typedOver(node,label,value){
   const same=x=>String(x||'').normalize('NFKC').replace(/\s/g,'').toUpperCase();
   return value&&node.value&&node.value!==automatic.get(node)&&same(node.value)!==same(value)?[{input:node,label,read:String(value)}]:[];
 }
 const stillDiffers=()=>differing.filter(({input,was})=>input.value.trim()&&input.value===was);
 // Rechecking a revised title can reduce an exact match to just a
 // family. Discard stale dependent choices, protecting manual selections
 // together with the parent choices on which they depend.
 async function reclassify(){
   if(!current()||job)return;
   const manufacturer=ui.review.read().make;
   const vin=by('new-vin').value,plate=by('new-plate').value;
   const cross=window.snoteRegistrationCrossCheck?.({model:ui.model.value,manufacturer,vin,plate,
     registrationFormat:by('new-registration-format').value});
   if(cross?.blocked)return status(cross.note,'error');
   if(cross){
     write(ui.model,cross.fill.model);
     write(by('new-registration-format'),cross.fill.registrationFormat);
     completion=cross;assisted=true;loaded=true;
   }
   const model=ui.model.value;
   const registrationFormat=by('new-registration-format').value;
   const currentSession=session;
   const valid=()=>current()&&!job&&session===currentSession&&model===ui.model.value&&
     vin===by('new-vin').value&&plate===by('new-plate').value&&
     registrationFormat===by('new-registration-format').value&&manufacturer===ui.review.read().make;
   // A manual recheck can read the prior tallies but cannot cast a vote.
   const match=registrationFormat&&permitted()?await SnoteRegistrationCatalog.compareFormat(
     {model,manufacturer,registrationFormat},{valid}):null;
   if(!valid())return;
   clearClassification();
   applyMatch(match);
   if(completion||match?.learned)reviewPrompt(true,'차량 분류 보완');
   updateAddSummary();
 }
 function clearClassification(){
   const nodes=catalogFields.map(f=>by('new-'+f));
   let locked=false,level='';
   for(let i=nodes.length-1;i>=0;i--){
     const node=nodes[i];
     if(node.value&&node.value!==automatic.get(node))locked=true;
     if(!locked&&node.value){
       node.value='';
       level=['group','model','grade','trim'][i];
     }
     automatic.delete(node);
   }
   if(level)fillVehicleSelect(level);
 }
 function applyMatch(match,official){
   learnedChoice=null;
   if(match?.blocked)return status(match.note,'error');
   classify(ui.model.value,ui.review.read().make,match?.family||official,match?.learned);
   if(match?.learned)learnedChoice=match.family;
   if(match?.note)ui.status.textContent+=' '+match.note;
   if(completion)ui.status.textContent+=' '+completion.note;
 }
 function independent(car){
   return !assisted&&!wizardAssisted&&(!learnedChoice||car.make!==learnedChoice.make||car.group!==learnedChoice.group);
 }
 function classify(name,make,family,learned){
   const detail=SnoteRegistrationCatalog.detail(name,make);
   const maker=!detail&&make&&SnoteRegistrationCatalog.classify(name,make);
   const inferred=family&&(!make||make===family.make)?family:null;
   const row=detail||inferred||(maker&&!maker.group?{make:maker.make}:null);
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
   if(!row.group){
     status('차명과 제조사를 확인하세요. '+row.make+'에서 차종을 직접 선택하세요.','error');return;
   }
   status((row===inferred?(learned?'누적 형식 대조 · ':'형식표 대조 · '):'')+[row.make,row.group,row.generation,row.grade,row.subgrade].filter(Boolean).join(' · ')+
     (row.id?' · 분류표 일치':' · 미선택 등급과 트림을 확인하세요.'),'done');
 }
 function identifier(key,value){
   return String(value||'').normalize('NFKC').toUpperCase().replace(key==='plate'?/[\s.·-]/g:/\s/g,'');
 }
 function changedSince(values){
   for(const key of ['plate','vin']){
     const field=by('new-'+key);
     if(identifier(key,field.value)!==values[key])return field;
   }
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
     if(!crop?.blob?.size||!SnoteRegistrationCrop.masked(crop.blob))return status(SnoteRegistrationCrop.advice?.(file)||'등록증을 구분하지 못해 전송하거나 첨부하지 않았습니다. 한 장만 크게 찍거나 직접 입력하세요.','error');
     let sessionLearning;
     try{sessionLearning=window.SnoteRegistrationLearning?.begin(crop.layout);}catch{/* Optional. */}
     timer=setTimeout(()=>controller.abort(),60000);
     const fields=await snote334RecognizeVisionFields(crop.blob,valid,controller.signal,undefined,true,{uncertain:()=>sessionLearning?.uncertain?.()||[]});
     if(!valid())return;
     if(!fields)throw Error('등록증 분석 중단');
     const e=fields.taxEvidence||{},conflicts=new Set(e.conflicts||[]);
     const clean=SnoteRegistrationComparison.visionValue;
     const reported={plate:clean('plate',fields.plate),vin:clean('vin',fields.vin)};
     if(Object.keys(reported).some(k=>conflicts.has(k)||fields[k]&&(!reported[k]||identifier(k,fields[k])!==reported[k])))
       return status('차량번호 또는 차대번호가 불명확해 첨부하지 않았습니다. 사진을 다시 선택하거나 직접 입력하세요.','error');
     const raw=SnoteRegistrationComparison.reviewFields(fields);
     const before={...raw};
     let retryOrder={},reviewedSeat=false,regionConflict='',layoutSource='',method;
     const recheckSeat=raw.recheckSeat===true&&Number.isInteger(raw.seatingCapacity)&&
       raw.seatingCapacity>0&&raw.seatingCapacity<=60;
     delete raw.recheckSeat;
     // The masked grid contains neither identifier. A number from the
     // model row, the final syllable of 형식 and a year can resemble a
     // plate when OCR flattens the rows. Use only the local cells.
     let wideFormatLetter=false,fragments,restoredVin=false;
     const ids=crop.identifiers?{plate:'',vin:''}:reported;
     if(crop.identifiers&&(fields.taxEvidence||raw.model||raw.registrationFormat||raw.manufactureYearMonth)){
       status('이 기기에서 차량번호와 차대번호를 읽고 있습니다.');
       const missingSpecs=crop.hasSpecs&&!conflicts.size?{
         fuelType:!raw.fuelType&&!fields.extra?.fuelType&&!!raw.displacementCc&&
           !!raw.specManagementNumber&&!!raw.seatingCapacity,
         seatingCapacity:raw.seatingCapacity==null||raw.seatingCapacity==='',
         ...(recheckSeat?{reviewSeat:raw.seatingCapacity}:{}),
         specManagementNumber:raw.specManagementNumber==null||raw.specManagementNumber===''
       }:null;
       if(sessionLearning&&missingSpecs){
         retryOrder=sessionLearning.order(missingSpecs);
         const preferred=missingSpecs.seatingCapacity&&sessionLearning.preferredMethod?.();
         if(preferred)missingSpecs.preferredMethod=preferred;
         if(retryOrder.specFirst)missingSpecs.specFirst=true;
         if(retryOrder.verifyField)missingSpecs.verifyField=retryOrder.verifyField;
       }
       // Two-digit counts on low-resolution forms need both the full
       // numeral and its unit, independently of an identifier guess.
       const separateCount=missingSpecs?.seatingCapacity&&raw.specManagementNumber&&raw.model&&
         raw.registrationFormat&&(!raw.vehicleType||raw.vehicleType.includes('승합'));
       if(separateCount)missingSpecs.separateCount=true;
       const trailer=raw.seatingCapacity==null&&!raw.engineType&&raw.vehicleType==='소형 특수'&&
         /(?:트레일러|trailer)$/i.test(raw.model?.trim()||'');
       const local=await crop.identifiers(()=>valid()&&!controller.signal.aborted,raw.registrationFormat,
         conflicts.size?null:{...missingSpecs,readVin:true,...(trailer?{trailer:true}:{}),...(sessionLearning?{trackRegion:true}:{}),...(raw.modelYear?{modelYear:raw.modelYear}:{})});
       if(local.directVin)before.vin=local.vin;
       reviewedSeat=!!local.localSpecs?.reviewedSeat;
       const comparison=local.regionCheck;
       if(comparison&&local.vin&&local.plate&&!local.restoredVin&&comparison.field===retryOrder.verifyField&&
          String(comparison.value)!==String(raw[comparison.field])){
         regionConflict=comparison.field==='seatingCapacity'?'승차정원':'제원관리번호';
       }
       fragments=local.vinFragments;
       restoredVin=!!(local.restoredVin&&local.vin);
       wideFormatLetter=local.wideFormatLetter===true;
       if(!valid())return;
       if(local.localSpecs&&local.vin&&!conflicts.size&&
          (!ids.plate||ids.plate===local.plate)&&(!ids.vin||ids.vin===local.vin)){
         if(missingSpecs){
           if(recheckSeat&&local.localSpecs.reviewedSeat)raw.seatingCapacity=local.localSpecs.reviewedSeat;
           for(const key of ['seatingCapacity','specManagementNumber','fuelType']){
             if((key!=='fuelType'||local.plate)&&missingSpecs[key]&&local.localSpecs[key])raw[key]=local.localSpecs[key];
           }
         }else if(!crop.hasSpecs&&!raw.seatingCapacity&&!raw.specManagementNumber){
           if(local.localSpecs.seatingCapacity&&(local.localSpecs.specManagementNumber||
              local.localSpecs.offset&&local.plate&&!local.restoredVin))raw.seatingCapacity=local.localSpecs.seatingCapacity;
           if((local.plate||local.localSpecs.seatingCapacity)&&local.localSpecs.specManagementNumber)raw.specManagementNumber=local.localSpecs.specManagementNumber;
         }
         // Inferred row assignments are local draft candidates. Never let
         // one teach the next scan or replace an existing value.
         const parts=local.localSpecs;
         if(parts.method&&local.vin&&local.plate&&!local.restoredVin&&before.seatingCapacity==null&&
            parts.seatingCapacity&&raw.seatingCapacity===parts.seatingCapacity)
           method={kind:parts.method,vin:local.vin,plate:local.plate,seats:parts.seatingCapacity};
         if(parts.accelerated&&method?.kind==='edge')layoutSource='표선 경계에서 승차정원을 두 배율로 대조';
         if(parts.darkGrid&&local.plate&&!local.restoredVin&&!crop.hasSpecs&&
            before.seatingCapacity==null&&!before.specManagementNumber&&parts.specManagementNumber&&
            raw.specManagementNumber===parts.specManagementNumber){
           layoutSource=parts.seatingCapacity?'어두운 표의 정원과 제원관리번호를 두 배율로 대조':
             '어두운 표의 제원관리번호를 두 배율로 대조'+
             (parts.hint?' · 정원 '+parts.hint+'명 후보는 단위 미확인으로 입력 보류':'');
         }
         if(trailer&&parts.trailerZero&&local.plate&&!local.restoredVin&&raw.seatingCapacity==null&&
            raw.specManagementNumber&&raw.specManagementNumber===parts.specManagementNumber){
           layoutSource='피견인 특수차의 인쇄된 0명 대조 · 세액 계산에서 정원 제외';
           raw.seatingCapacity=0;
         }
         if(local.plate&&!local.restoredVin&&parts.seatingCapacity&&raw.seatingCapacity===parts.seatingCapacity&&
            !before.seatingCapacity&&(parts.offset||parts.overlap)){
           layoutSource=parts.overlap?'단위와 겹친 정원 숫자 분리':'표선 아래로 밀린 정원 숫자 대조';
           if(parts.offset&&parts.maxPayloadKg===0&&raw.maxPayloadKg==null&&raw.grossWeightKg&&raw.specManagementNumber){
             raw.maxPayloadKg=0;
             layoutSource='표선 아래로 밀린 정원과 적재량 대조';
           }
         }
       }
       if(separateCount&&raw.seatingCapacity==null&&!local.restoredVin&&!conflicts.size&&
          Number.isInteger(local.seatHint)&&local.seatHint>=10&&local.seatHint<=60){
         if(local.plate&&local.vin&&(!ids.plate||ids.plate===local.plate)&&(!ids.vin||ids.vin===local.vin)){
           raw.seatingCapacity=local.seatHint;
           layoutSource='두 자리 정원과 단위를 두 배율로 대조';
         }else if(!ids.vin&&!local.vin&&!by('new-vin').value){
           layoutSource='승차정원 '+local.seatHint+'명 후보 · 차대번호 미확인으로 자동 입력 보류';
         }
       }
       const measures=fields.measureCandidates;
       if(measures&&local.plate&&local.vin&&!local.restoredVin&&!conflicts.size&&raw.specManagementNumber&&
          (!ids.plate||ids.plate===local.plate)&&(!ids.vin||ids.vin===local.vin)&&
          (measures.seatingCapacity==null||raw.seatingCapacity==null||measures.seatingCapacity===raw.seatingCapacity)&&
          (measures.maxPayloadKg==null||raw.maxPayloadKg==null||measures.maxPayloadKg===raw.maxPayloadKg)){
         if(raw.seatingCapacity==null&&Number.isInteger(measures.seatingCapacity)&&
            measures.seatingCapacity>=1&&measures.seatingCapacity<=60){
           raw.seatingCapacity=measures.seatingCapacity;
           layoutSource='표선과 떨어진 승차정원을 두 배율로 대조';
         }
         if(raw.maxPayloadKg==null&&raw.seatingCapacity&&Number.isInteger(measures.maxPayloadKg)&&
            measures.maxPayloadKg>=0&&measures.maxPayloadKg<raw.grossWeightKg){
           raw.maxPayloadKg=measures.maxPayloadKg;
           layoutSource='승차정원과 적재량의 위치 및 숫자 대조';
         }
       }
       // Local overprint recovery is draft-only and cannot override
       // printed evidence, conflicting identifiers or a production date.
       const date=local.firstRegistrationDate;
       if(!raw.firstRegistrationDate&&!conflicts.size&&local.vin&&local.plate&&
          (!ids.plate||ids.plate===local.plate)&&(!ids.vin||ids.vin===local.vin)&&
          /^(?:19|20)\d{2}-\d{2}-\d{2}$/.test(date)&&
          (!raw.manufactureYearMonth||date.slice(0,7)>=raw.manufactureYearMonth)){
         raw.firstRegistrationDate=date;
       }
       for(const key of ['plate','vin']){
         if(!ids[key]&&local[key])ids[key]=clean(key,local[key]);
       }
     }
     const hasVehicleFields=!!(ids.plate||ids.vin||raw.model&&raw.registrationFormat);
     if(!hasVehicleFields&&!raw.model&&!raw.registrationFormat&&!raw.specManagementNumber&&!raw.manufactureYearMonth)
       return status('차량을 식별하지 못해 첨부하지 않았습니다. 사진을 다시 선택하거나 직접 입력하세요.','error');
     // An empty cell the device could read twice. It still waits for a check
     // unless vehicles already confirmed for this type show the same value.
     const reread=[];
     if(!conflicts.size)for(const [key,value] of Object.entries(fields.secondRead?.filled||{})){
       if(raw[key]!=null&&raw[key]!==''||key==='maxPayloadKg'&&fields.payloadZeroCandidate)continue;
       raw[key]=value;reread.push(key);
     }
     const {data,derived,family}=await SnoteRegistrationCatalog.enrich(raw,{wideFormatLetter});
     if(!valid())return;
     if(controller.signal.aborted)throw new DOMException('Timeout','AbortError');
     if(mismatch(ids,true))return status('기존 차량번호 또는 차대번호가 달라 첨부하지 않았습니다. 사진과 입력값을 확인하세요.','error');
     const compatible=()=>valid()&&!controller.signal.aborted&&!mismatch(ids,true)&&
       (!ui.model.value||ui.model.value===data.model)&&
       (!by('new-registration-format').value||by('new-registration-format').value===data.registrationFormat);
     if(layoutSource){
       assisted=true;
       derived.specifications=layoutSource;
       if(raw.seatingCapacity===0)derived.trailerZero=true;
     }
     const scannedIds={...ids};
     if(restoredVin)scannedIds.vin='';
     const observedYear=!conflicts.size&&!restoredVin&&SnoteRegistrationCatalog.printedModelYear?.(data,ids.vin);
     if(observedYear){
       data.modelYear=observedYear;
       derived.modelYear='등록증 연도와 차대번호 10번째 문자 대조';
     }
     const cross=!restoredVin&&!conflicts.size&&compatible()&&window.snoteRegistrationCrossCheck?.({...data,...ids},fragments);
     if(cross&&!cross.blocked&&(!cross.fill.vin||!by('new-vin').value)){
       completion=cross;assisted=true;
       if(cross.fill.vin)ids.vin=cross.fill.vin;
       if(cross.fill.model)data.model=cross.fill.model;
       if(cross.fill.registrationFormat)data.registrationFormat=cross.fill.registrationFormat;
     }
     if(restoredVin){
       assisted=true;
       completion={fill:{...completion?.fill,vin:ids.vin},
         note:[completion?.note,'차대번호 복원 후보 · 원본과 대조하세요.'].filter(Boolean).join(' ')};
     }
     // Values that contradict each other wait for the original. They cast no
     // vote for a vehicle format and teach no reading method.
     const doubts=SnoteRegistrationComparison.doubts?.(data,restoredVin?{}:ids)||[];
     // Compare with vehicles of the same type that this user saved after checking
     // the original. Suggestions wait for the same check; they are never votes.
     const names={model:'차명',registrationFormat:'형식',specManagementNumber:'제원관리번호',seatingCapacity:'승차정원',
       grossWeightKg:'총중량',maxPayloadKg:'최대적재량',displacementCc:'배기량',fuelType:'연료',modelYear:'모델연도',manufactureYearMonth:'제작연월',firstRegistrationDate:'최초등록일'};
     let typeCheck={fill:{},replace:{},dispute:[],known:{},count:0};
     try{
       if(!conflicts.size&&!cross?.blocked&&compatible())
         typeCheck=SnoteRegistrationCatalog.typeEvidence?.({...data,...ids,restoredVin},window.snoteRegistrationHistory?.()?.records)||typeCheck;
     }catch{/* Optional comparison. Direct readings stay as they are. */}
     // What other cells of this certificate say about the name and the format.
     try{
       typeCheck.nameSeen=!restoredVin&&!data.restored?.includes('model')&&SnoteRegistrationCatalog.nameEvidence?.(data,ids.vin)===true;
       typeCheck.nameClash=SnoteRegistrationCatalog.nameClash?.(data)===true;
       typeCheck.formatInVin=!restoredVin&&SnoteRegistrationCatalog.formatInVin?.(data.registrationFormat,ids.vin)===true;
     }catch{/* The catalogue is optional. */}
     // Another photo of this very car, by both numbers, may complete the two
     // readings of a cell. Values typed by the user take no part.
     const second=fields.secondRead&&{...fields.secondRead,again:{...fields.secondRead.again}};
     let photo={support:[],clash:[]};
     if(second&&!conflicts.size&&!restoredVin&&ids.vin&&ids.plate)try{
       photos??=window.SnoteRegistrationSecondRead?.createLedger?.();
       // Values the device recovered count as its own reading, and values taken
       // from saved vehicles or reference tables count as no reading at all.
       const read={...data},device=Object.keys(names).filter(k=>(before[k]==null||before[k]==='')&&read[k]!=null&&read[k]!=='');
       for(const key of [...Object.keys(completion?.fill||{}),...Object.keys(derived)])delete read[key];
       photo=await photos?.compare(window.snoteRegistrationHistory?.()?.key,ids,read,second.again,device,valid)||photo;
     }catch{/* Without digests each photo stands alone. */}
     if(!valid())return;
     if(controller.signal.aborted)throw new DOMException('Timeout','AbortError');
     for(const key of photo.support)second.again[key]='agree';
     const pending=SnoteRegistrationComparison.unsupported?.(data,{vin:restoredVin?'':ids.vin,...typeCheck,again:second?.again})||[];
     if(typeCheck.nameClash)pending.push('차명과 형식이 서로 다른 차종을 가리킵니다');
     if(photo.clash.length)pending.push('같은 차의 다른 사진과 다르게 읽혔습니다: '+photo.clash.map(k=>names[k]).join(', '));
     const refilled=reread.filter(key=>!photo.support.includes(key)&&!typeCheck.known[key]&&!(key==='specManagementNumber'&&typeCheck.codeSeen));
     if(refilled.length)pending.push('기기에서 다시 읽어 채운 값입니다: '+refilled.map(k=>names[k]).join(', '));
     const weak=SnoteRegistrationComparison.unproven?.(data,second,typeCheck,{vin:restoredVin?'':ids.vin,skip:reread})||{differ:[],open:[]};
     if(weak.differ.length)pending.push('기기에서 다시 읽은 값과 다릅니다: '+weak.differ.map(k=>names[k]||k).join(', '));
     const questioned=!!(doubts.length||pending.length||typeCheck.dispute.length||Object.keys(typeCheck.replace).length);
     const typed=[...typedOver(by('new-registration-format'),'형식',data.registrationFormat),
       ...typedOver(by('new-manufacture-year-month'),'제작연월',data.manufactureYearMonth),
       ...typedOver(by('new-year'),'연식',clean('year',data.modelYear))];
     const match=cross?.blocked?cross:!conflicts.size&&compatible()&&data.registrationFormat?
       await SnoteRegistrationCatalog.compareFormat({...data,...(questioned||layoutSource||completion||derived.registrationFormat||wizardAssisted?{}:ids)},{valid:compatible,official:family}):null;
     if(!valid())return;
     if(controller.signal.aborted)throw new DOMException('Timeout','AbortError');
     if(mismatch(ids,true))return status('기존 차량번호 또는 차대번호가 달라 첨부하지 않았습니다. 사진과 입력값을 확인하세요.','error');
     if(!questioned&&!layoutSource&&!completion&&!match?.blocked&&!match?.learned&&!conflicts.size&&compatible()&&ids.vin&&ids.plate&&
        !wizardAssisted&&!derived.registrationFormat&&!recheckSeat&&!regionConflict){
       try{
         const ctx=window.snoteRegistrationHistory?.();
         history??=SnoteRegistrationCatalog.photoHistory?.();
         const same=()=>compatible()&&window.snoteRegistrationHistory?.()?.key===ctx?.key;
         const previous=ctx&&await history?.compare(ctx.key,{...data,...ids},ctx.records,same);
         if(!valid())return;
         if(previous&&same()){
           forgetReading=previous.forget;
           if(previous.fill){
             assisted=true;
             restoredSpecs=previous.fill;
             Object.assign(data,restoredSpecs);
             derived.specifications=previous.source;
           }
         }
       }catch{/* Optional comparison. Never discard direct OCR evidence. */}
     }
     if(!valid())return;
     if(controller.signal.aborted)throw new DOMException('Timeout','AbortError');
     // Fill only what is still empty on the screen. Typed values always stay.
     const manual=ui.review.read(),suggested=[];
     if(!match?.blocked&&compatible()){
       const specs={};
       for(const [key,value] of Object.entries(typeCheck.fill)){
         if(key==='model'||key==='registrationFormat')continue;
         const shownValue=key==='fuelType'?manual.fuel:manual[key];
         if(data[key]!=null&&data[key]!==''||shownValue!=null&&shownValue!=='')continue;
         specs[key]=data[key]=value;suggested.push(names[key]);
       }
       if(suggested.length)restoredSpecs={...restoredSpecs,...specs};
       const printed={};
       for(const key of ['model','registrationFormat']){
         const value=typeCheck.replace[key]??(data[key]?undefined:typeCheck.fill[key]);
         const field=key==='model'?ui.model:by('new-registration-format');
         if(!value||field.value&&field.value!==automatic.get(field))continue;
         suggested.push(names[key]+(data[key]?' (판독 '+data[key]+')':''));
         printed[key]=data[key]=value;
       }
       if(Object.keys(printed).length)completion={fill:{...completion?.fill,...printed},note:completion?.note||''};
       if(suggested.length){
         assisted=true;
         derived.specifications=[derived.specifications,'확인 차량 '+typeCheck.count+'대의 같은 제원 · '+suggested.join(', ')].filter(Boolean).join(' / ');
       }
     }
     // A candidate can be reviewed and kept but may not confirm its own source.
     if(regionConflict||match?.learned||observedYear||derived.registrationFormat||recheckSeat&&!reviewedSeat)assisted=true;
     if(!questioned&&!layoutSource&&hasVehicleFields&&sessionLearning&&!conflicts.size&&!wizardAssisted&&!match?.blocked)
       observation={sessionLearning,before,read:{...raw,vin:ids.vin}};
     if(!questioned&&method&&sessionLearning&&!regionConflict&&!completion&&!conflicts.size&&!wizardAssisted&&
        !match?.blocked&&!match?.learned&&!recheckSeat&&compatible()&&
        ids.vin===method.vin&&ids.plate===method.plate&&method.seats===data.seatingCapacity)
       methodObservation={sessionLearning,method};
     write(by('new-plate'),ids.plate);write(by('new-vin'),ids.vin);write(ui.model,data.model);
     write(by('new-registration-format'),data.registrationFormat);
     write(by('new-manufacture-year-month'),data.manufactureYearMonth);
     write(by('new-year'),clean('year',data.modelYear));
     if(by('new-year').value)data.modelYear=by('new-year').value;
     differing=[...typed,...(ui.review.populate(data,fields.payloadZeroCandidate,derived)||[])]
       .filter((x,i,all)=>x.label!=='모델연도'||!all.some(y=>y.label==='연식')).map(x=>({...x,was:x.input.value}));
     loaded=true;ui.facts.open=true;
     // Ask about what is on the screen: a typed value may already settle it.
     const shown=ui.review.read(),filled={...data,fuelType:shown.fuel||data.fuelType,
       model:ui.model.value||data.model,registrationFormat:by('new-registration-format').value||data.registrationFormat};
     for(const key of ['specManagementNumber','seatingCapacity','grossWeightKg','maxPayloadKg','displacementCc','firstRegistrationDate','modelYear'])filled[key]=shown[key]||shown[key]===0?shown[key]:data[key];
     filled.manufactureYearMonth=shown.manufactureYearMonth||data.manufactureYearMonth;
     // A value that only one reading supports is compared once. Cells the user
     // typed, and cells just suggested, are already covered by their own check.
     const open=weak.open.filter(key=>{
       const now=key==='registrationFormat'?by('new-registration-format').value:key==='model'?ui.model.value:filled[key];
       return String(now??'')===String(data[key])&&!suggested.some(text=>text.startsWith(names[key]));
     });
     const asks=[...SnoteRegistrationComparison.doubts?.(filled,restoredVin?{}:ids)||[],...pending,
       ...typeCheck.dispute.filter(d=>String((d.name==='registrationFormat'?by('new-registration-format').value:filled[d.name])??'')===String(d.read))
         .map(d=>names[d.name]+' 판독값은 '+d.read+'인데 원본을 확인한 같은 제원 '+d.count+'대는 '+d.value+'입니다'),
       ...open.length?['다른 근거로 확인하지 못했습니다: '+open.map(k=>names[k]).join(', ')]:[]];
     reviewPrompt(assisted||asks.length>0,asks.length?asks.join(', '):regionConflict?regionConflict+' 재판독 결과가 다릅니다':derived.specifications||completion?.note||derived.modelYear||
       (derived.registrationFormat?'형식 보완':recheckSeat?'승차정원 재확인':'차량 분류 보완'));
     if(!hasVehicleFields)status('일부 항목만 인식해 사진은 첨부하지 않았습니다. 입력값을 확인하세요.','error');
     else if(!conflicts.size){
       const same=ui.model.value===(data.model||'')&&by('new-registration-format').value===(data.registrationFormat||'');
       applyMatch(same?match:null,same?family:null);
       if(restoredSpecs)ui.status.textContent+=' '+derived.specifications+'에서 빈 제원 보완 · 원본과 대조하세요.';
       if(same&&!match?.blocked&&!completion&&ids.vin){
         const note=window.snoteRegistrationPattern?.({...data,...ids});
         if(note)ui.status.textContent+=' '+note;
       }
     }
     else status('상충하는 항목을 원본과 대조해 주세요.','error');
     if(suggested.length)ui.status.textContent+=' 원본을 확인한 같은 제원 차량을 참고해 '+suggested.join(', ')+' 값을 제안했습니다. 등록증과 대조하세요.';
     if(asks.length)status((conflicts.size?'상충하는 항목이 있습니다. ':'')+asks.join(', ')+'. 원본과 대조하고 틀린 값을 고친 뒤 확인란을 선택하세요.','error');
     if(regionConflict)status(regionConflict+' 재판독 결과가 다릅니다. 원본과 대조해 직접 확인하세요.'+(asks.length?' '+asks.join(', ')+'.':''),'error');
     if(differing.length)ui.status.textContent+=' 직접 입력한 값을 유지했습니다. 사진 판독과 다른 항목: '+differing.map(x=>x.label+' (판독 '+x.read+')').join(', ')+'. 원본과 대조하세요.';
     // Cells the user already filled are not missing.
     const blanks=hasVehicleFields&&SnoteRegistrationComparison.missingNote?.(filled,crop.hasSpecs,{skip:fields.payloadZeroCandidate?['maxPayloadKg']:[]});
     if(blanks)ui.status.textContent+=' '+blanks;
     const top=hasVehicleFields&&SnoteRegistrationComparison.missingTop?.({...filled,plate:by('new-plate').value,vin:by('new-vin').value,model:ui.model.value,registrationFormat:by('new-registration-format').value});
     if(top)ui.status.textContent+=' '+top;
     if(retryOrder.specFirst)ui.status.textContent+=' 확인 표본 '+retryOrder.samples+'대의 판독 결과에 따라 제원관리번호를 먼저 재판독했습니다.';
     updateAddSummary();
     if(hasVehicleFields&&!conflicts.size&&valid()){recognized=scannedIds;original=file;verify=crop.verify;}
   }catch(error){
     if(valid())status(error.name==='AbortError'?'분석 시간이 초과됐습니다. 다시 시도하세요.':'이미지를 분석하지 못했습니다. 사진과 로그인 상태를 확인하세요.','error');
   }finally{
     clearTimeout(timer);
     if(job===task){job=null;picture(original||zcAutoRegPendingFile);}
   }
 }
 function prepareObservation(row){
   if(!current()||job||!original||!ui.checked.checked||!ui.review.confirmed())return;
   const callbacks=[];
   if(observation){
     const {sessionLearning,before,read}=observation;
     try{callbacks.push(sessionLearning.prepare(original,row,before,read,true));}catch{}
   }
   if(methodObservation&&!wizardAssisted&&!completion){
     const {sessionLearning,method}=methodObservation;
     try{callbacks.push(sessionLearning.prepareMethod?.(original,row,method,true));}catch{}
   }
   const ready=callbacks.filter(fn=>typeof fn==='function');
   if(ready.length)return ()=>Promise.allSettled(ready.map(fn=>fn()));
 }
 function facts({forSave=false}={}){
   if(!current())return null;
   // A handoff marker is not evidence for a tax estimate or a reason to
   // overwrite the wizard's existing valuation with an empty review.
   if(!loaded)return forSave&&wizardAssisted?{assisted:true}:null;
   if(needsReview&&!ui.checked.checked)return null;
   const evidence=ui.review.read();
   // A reading that was questioned, corrected and compared with the original is
   // as good as a clean one. A suggested value stays marked as assisted below.
   if(forSave&&(observation||methodObservation||!ui.prompt.hidden))evidence.reviewed=ui.checked.checked;
   // Do not let a suggestion count as new independent evidence on reload.
   if(assisted||wizardAssisted)evidence.assisted=true;
   return evidence;
 }
 function validate(){
   if(!current())return;
   if(job)return {message:'등록증 분석이 끝나면 다음 단계로 진행하세요.',field:ui.remove};
   const changed=attachedIds&&changedSince(attachedIds)||recognized&&mismatch(recognized,false);
   if(changed)return {message:'등록증 인식값과 차량번호 또는 차대번호가 다릅니다. 값을 복원하거나 등록증을 삭제하고 직접 입력하세요.',field:changed};
   if(needsReview&&!ui.checked.checked){
     ui.facts.open=true;
     return {message:'보완한 값을 등록증 원본과 대조하고 확인란을 선택하세요.',field:ui.checked};
   }
   const open=ui.checked.checked?[]:stillDiffers();
   if(open.length){
     ui.facts.open=true;
     return {message:'직접 입력한 '+open.map(x=>x.label).join(', ')+' 값이 사진 판독과 다릅니다. 원본과 대조하고 확인란을 선택하세요.',field:ui.checked};
   }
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
 for(const event of ['snote:auth-reset','pagehide'])addEventListener(event,()=>{history?.reset();photos?.clear();if(active)zcAutoRegPendingFile=null;stop();});
 window.SnotePurchaseDocument=Object.freeze({start,stop,offer,validate,facts,independent,prepareObservation});
})();
