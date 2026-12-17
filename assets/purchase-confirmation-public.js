/* Purchase confirmation stays in memory. Only the server can attest the
   recipient, transaction snapshot, verification and completed signature. */
(()=>{'use strict';
 const API='/api/purchase-confirmation',TOKEN=/^[a-f0-9]{64}$/,UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
 const PHONE=/^(?:010\d{8}|01[16789]\d{7,8})$/,MAX_AMOUNT=1000000000000,REQUEST_MS=25000;
 const byId=id=>document.getElementById('pc-'+id),canvas=byId('signature-canvas'),ink=canvas.getContext('2d');
 const allStages=['phone','details','tax','bank','signature'],text=(id,value)=>{const e=byId(id),v=String(value??'');if(e.textContent!==v)e.textContent=v;};
 const detailFields=['car-model','car-year','car-mileage','car-color','owner-type','identity-kind','owner-name','company-name','resident-number','identity-number','address-base','address-detail'],bankFields=['bank-name','bank-account','bank-holder'],taxFields=['tax-issuance','tax-exceptions','tax-penalties'];
 const POLICY='purchase-owner-split-v1',PREVIOUS_POLICY='purchase-tax-model-details-v1',OLDER_POLICY='purchase-tax-model-v1',TAX_VERSION='2026-12-17';
 const privateFields=[...detailFields,...bankFields];
 let flow='purchase-v1',policy='',taxBinding='',detailsSeal='';
 const isV2=()=>flow==='purchase-v2',pendingPolicy=value=>value===POLICY,businessOwner=()=>['sole_business','corporation'].includes(byId('owner-type').value),taxRequired=()=>isV2()&&pendingPolicy(policy)&&businessOwner(),stages=()=>isV2()?allStages.filter(name=>name!=='tax'||taxRequired()):['phone','details','signature'];
 let token='',info=null,phase='loading',busy='',epoch=0,controller=null,disposed=false,ticker=null,completedReceipt=null;
 let challenge=null,retryAt=0,submitRetryAt=0,session='',sessionExpires=0,snapshot=null,lastPhone='';
 let strokes=[],overflow=false,activePointer=null,pendingSubmission=null,uncertain=false,addressSession=null;
 class ApiError extends Error{constructor(code,status=0,retryAfter=0){super(code);this.code=code;this.status=status;this.retryAfter=retryAfter;}}
 class Obsolete extends Error{}
 const phoneValue=value=>String(value||'').replace(/\D/g,''),validPhone=()=>PHONE.test(phoneValue(byId('phone').value));
 const remaining=value=>Math.max(0,Math.ceil((value-Date.now())/1000)),current=value=>!disposed&&value===epoch;
 const validSession=()=>!!session&&!!snapshot&&sessionExpires>Date.now();
 const signatureLocked=()=>disposed||phase!=='signature'||!validSession()||!!busy||!!pendingSubmission;
 const hasControls=value=>/[\u0000-\u001f\u007f]/.test(value);
 const date=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))?Date.parse(value):0;
 const money=value=>new Intl.NumberFormat('ko-KR').format(value)+'원';
 function formattedPhone(value){return value.length===11?value.replace(/^(\d{3})(\d{4})(\d{4})$/,'$1-$2-$3'):value.replace(/^(\d{3})(\d{3,4})(\d{4})$/,'$1-$2-$3');}
 function message(value='',tone='info',focus=false){const box=byId('message');text('message',value);box.dataset.tone=tone;box.hidden=!value;if(value&&focus)box.focus({preventScroll:false});}
 function invalidate(){epoch++;controller?.abort();controller=null;busy='';}
 function privateReset({clearPhone=true}={}){
  closeAddressSearch(false);
  challenge=null;session='';sessionExpires=0;snapshot=null;pendingSubmission=null;uncertain=false;submitRetryAt=0;
  byId('code').value='';if(clearPhone){byId('phone').value='';lastPhone='';}
  for(const id of ['customer-name','plate','amount','verified-phone','signature-summary'])text(id,'');
  for(const id of ['vehicle-confirmed','amount-confirmed','consent','identity-consent'])byId(id).checked=false;
  for(const id of privateFields){byId(id).value='';byId(id).removeAttribute('aria-invalid');}
  if(typeof clearPhotos==='function')clearPhotos();
  document.querySelectorAll('[name="pc-owner-type-choice"]').forEach(e=>{e.checked=false;});resetTaxEvidence();text('bank-holder-status','');byId('bank-holder-status').hidden=true;
  updateIdentityLabels();
  clearSignature(true);
 }
 function configureFlow(value,customerPolicy=''){
  flow=value;policy=customerPolicy;byId('progress').dataset.flow=flow;byId('progress').dataset.policy=policy;
  for(const step of ['bank','complete'])document.querySelector('[data-pc-step="'+step+'"]').hidden=!isV2();
  layoutSteps();
  byId('customer-fields').hidden=!isV2();byId('identity-consent-row').hidden=!isV2();byId('owner-type-fields').hidden=!isV2();
  text('details-step-label',isV2()?'정보 입력':'정보 확인');
  text('details-heading',isV2()?'소유주 정보를 입력해 주세요':'거래 정보가 맞는지 확인해 주세요');
  text('details-next',isV2()?'다음':'확인하고 서명하기');
  text('signature-back',isV2()?'수령계좌 다시 보기':'거래 정보 다시 보기');
  text('consent-label',isV2()?'개인정보 수집·이용과 서명 저장에 동의합니다.':'거래정보 확인과 서명 저장에 동의합니다.');
  text('privacy-note',isV2()?privacyCopy():'성명·휴대전화 번호·차량번호·매매금액·서명을 요청한 상사에 전달합니다.');
 }
 // The tax notice step exists only for business owners; numbering follows the visible steps.
 function privacyCopy(){const type=byId('owner-type').value;return '계약서·인수증 작성과 차량 대금 지급을 위해 '+(type==='sole_business'?'성함(상호)·주민등록번호·사업자등록번호':type==='corporation'?'성함·법인명·사업자등록번호':'성함·주민등록번호')+'·전화번호·주소·수령계좌·거래정보·서명을 요청한 상사에 전달합니다.';}
 function layoutSteps(keep){const tax=keep??taxRequired();document.querySelector('[data-pc-step="tax"]').hidden=!tax;byId('progress').dataset.tax=String(tax);text('bank-back',tax?'세금계산서 안내 다시 보기':'소유주 정보 다시 보기');text('signature-step-number',isV2()?(tax?'5':'4'):'3');document.querySelector('[data-pc-step="bank"]>span').textContent=tax?'4':'3';document.querySelector('[data-pc-step="complete"]>span').textContent=tax?'6':'5';}
 function updateIdentityLabels(){
  const ownerType=byId('owner-type').value,business=['sole_business','corporation'].includes(ownerType);byId('identity-kind').value=ownerType?(business?'business':'resident'):'';
  // 개인: 성함 + 주민등록번호. 일반사업자: 성함(상호) + 주민등록번호 + 사업자등록번호. (법인은 기존 서버 규칙만 유지)
  const sole=ownerType==='sole_business';
  text('owner-name-label',sole?'성함(상호)':'성함');text('company-name-label','차량 소유 법인명');byId('company-name-row').hidden=ownerType!=='corporation';byId('company-name').required=ownerType==='corporation';
  byId('resident-number-row').hidden=!sole;byId('resident-number').required=sole;
  photoRow('business').hidden=!business;if(!business&&(photos.has('business')||preparing.has('business')))clearPhoto('business');
  text('identity-label',ownerType?(business?'사업자등록번호':'주민등록번호'):'식별번호');byId('identity-number').maxLength=business?12:14;
  text('identity-help',ownerType?'계약서 작성에 사용할 번호를 입력해 주세요.':'차량 소유주 구분을 먼저 선택해 주세요.');
  if(isV2())text('privacy-note',privacyCopy());
  text('identity-consent-label',(sole?'주민등록번호와 사업자등록번호':business?'사업자등록번호':'주민등록번호')+'를 계약서 작성에 제공하는 데 동의합니다.');
  layoutSteps();
 }
 const value=id=>byId(id).value.normalize('NFC').trim();
 function resetTaxEvidence(){taxBinding='';detailsSeal='';for(const id of taxFields)byId(id).checked=false;}
 function resetSignatureEvidence(){clearSignature(true);byId('consent').checked=false;byId('identity-consent').checked=false;}
 function detailsBinding(){return JSON.stringify([...detailFields.map(id=>[id,value(id)]),['photos',photoVersion]]);}
 const taxChecks=()=>taxFields.every(id=>byId(id).checked),sealValid=()=>!!detailsSeal&&detailsSeal===detailsBinding(),taxValid=()=>sealValid()&&(!taxRequired()||taxChecks()&&!!taxBinding&&taxBinding===detailsBinding());
 const normalizedName=name=>String(name).normalize('NFKC').normalize('NFC').replace(/\p{White_Space}/gu,'');
 const expectedHolder=()=>value('owner-type')==='corporation'?value('company-name'):value('owner-name');
 const holderMatches=()=>!!normalizedName(expectedHolder())&&normalizedName(value('bank-holder'))===normalizedName(expectedHolder());
 function holderStatus(){const present=!!value('bank-holder'),invalid=present&&!holderMatches();text('bank-holder-status',invalid?'차량 소유주와 예금주가 일치하지 않습니다. 입력한 성명 또는 법인명을 확인해 주세요.':'');byId('bank-holder-status').hidden=!invalid;if(present)byId('bank-holder').setAttribute('aria-invalid',String(invalid));}
 function fieldValid(id){
  const v=value(id);if(hasControls(v))return false;
  if(id==='car-model')return!hasControls(byId(id).value)&&!!v&&v.length<=200;
  if(['car-year','car-mileage','car-color'].includes(id)&&hasControls(byId(id).value))return false;
  if(id==='car-year')return!v||/^\d{4}(?:-(?:0[1-9]|1[0-2]))?$/.test(v)&&Number(v.slice(0,4))>=1970&&Number(v.slice(0,4))<=2035;
  if(id==='car-mileage')return!v||/^\d{1,7}$/.test(v)&&Number(v)<=9999999;
  if(id==='car-color')return v.length<=60;
  if(id==='owner-type')return ['personal','sole_business','corporation'].includes(v);
  if(id==='identity-kind')return!!value('owner-type')&&v===(value('owner-type')==='personal'?'resident':'business');
  if(id==='company-name')return v.length<=100&&(value('owner-type')==='corporation'?!!v:!v);
  if(id==='resident-number')return value('owner-type')==='sole_business'?residentValid(v):!v;
  if(id==='address-detail')return v.length<=240;
  if(id==='identity-number'){
   const n=v.replace(/[- ]/g,'');if(!/^\d+$/.test(n))return false;
   if(byId('identity-kind').value==='business'){if(n.length!==10)return false;const w=[1,3,7,1,3,7,1,3,5];let sum=0;for(let i=0;i<9;i++)sum+=Number(n[i])*w[i];sum+=Math.floor(Number(n[8])*5/10);return(10-sum%10)%10===Number(n[9]);}
   return residentValid(n);
  }
  if(id==='bank-account')return /^[\d -]{6,48}$/.test(v)&&/^\d{6,32}$/.test(v.replace(/[- ]/g,''));
  const limit=id==='address-base'?240:id==='bank-name'?80:id==='bank-holder'?100:60;return!!v&&v.length<=limit;
 }
 // Document photos stay in memory, re-encoded to JPEG here; the server seals them before SQL.
 // Each slot has a job number: removing, replacing, changing the owner type or resetting invalidates a photo still being prepared.
 const PHOTO_SLOTS=['identity','business','vehicle'],photos=new Map(),preparing=new Set(),photoJobs={identity:0,business:0,vehicle:0};let photoVersion=0;
 const neededPhotos=()=>['identity','vehicle',...(businessOwner()?['business']:[])];
 const photosValid=()=>!preparing.size&&neededPhotos().every(slot=>photos.has(slot))&&[...photos.keys()].every(slot=>neededPhotos().includes(slot));
 function documentsPayload(){const result={};for(const slot of neededPhotos())result[slot]=photos.get(slot).slice('data:image/jpeg;base64,'.length);return result;}
 function photoRow(slot){return document.querySelector('[data-pc-photo="'+slot+'"]');}
 function clearPhoto(slot,state='첨부하지 않음'){const row=photoRow(slot);photoJobs[slot]++;preparing.delete(slot);if(photos.delete(slot))photoVersion++;row.querySelector('input').value='';const img=row.querySelector('img');img.removeAttribute('src');img.hidden=true;row.querySelector('.pc-photo-remove').hidden=true;row.querySelector('.pc-photo-pick span').textContent='사진 선택';row.querySelector('.pc-photo-state').textContent=state;row.dataset.ready='false';}
 function clearPhotos(){for(const slot of PHOTO_SLOTS)clearPhoto(slot);}
 async function resizePhoto(file){
  if(!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)||!file.size||file.size>16*1024*1024)throw Error('format');
  const url=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reader.onabort=()=>reject(Error('file'));reader.readAsDataURL(file);});
  const img=new Image();try{img.src=url;await img.decode();const w=img.naturalWidth,h=img.naturalHeight;if(w*h>52000000||Math.min(w,h)<120)throw Error('resolution');
   const surface=document.createElement('canvas');
   for(const side of[1660,1360,1120]){const scale=Math.min(1,side/Math.max(w,h));surface.width=Math.round(w*scale);surface.height=Math.round(h*scale);const brush=surface.getContext('2d',{alpha:false});brush.fillStyle='white';brush.fillRect(0,0,surface.width,surface.height);brush.drawImage(img,0,0,surface.width,surface.height);
    for(const quality of[.88,.78,.68,.56,.44]){const data=surface.toDataURL('image/jpeg',quality);if(data.startsWith('data:image/jpeg;base64,')&&data.length<=737303)return data;}}
   throw Error('size');
  }finally{img.removeAttribute('src');}
 }
 function residentValid(value){const n=String(value).replace(/[- ]/g,'');
   if(!/^\d{13}$/.test(n)||!/[1-8]/.test(n[6]))return false;const year=Number(n.slice(0,2))+(Number(n[6])%4<=2&&Number(n[6])%4!==0?1900:2000),month=Number(n.slice(2,4)),day=Number(n.slice(4,6)),d=new Date(Date.UTC(year,month-1,day));return month>=1&&month<=12&&day>=1&&d.getUTCFullYear()===year&&d.getUTCMonth()===month-1&&d.getUTCDate()===day;
 }
 const detailsValid=()=>detailFields.every(fieldValid)&&photosValid(),bankValid=()=>bankFields.every(fieldValid)&&holderMatches();
 function checkFields(ids){const invalid=ids.find(id=>!fieldValid(id));for(const id of ids)byId(id).setAttribute('aria-invalid',String(!fieldValid(id)));if(invalid){byId(invalid).focus();message('입력한 정보를 다시 확인해 주세요.','error');return false;}return true;}
 function customer(){return{ownerName:value('owner-name'),companyName:value('company-name'),identityKind:value('identity-kind'),identityNumber:value('identity-number').replace(/[- ]/g,''),addressBase:value('address-base'),addressDetail:value('address-detail'),bankName:value('bank-name'),bankAccount:value('bank-account').replace(/[- ]/g,''),bankHolder:value('bank-holder'),ownerType:value('owner-type'),taxNoticeVersion:TAX_VERSION,taxAcknowledgements:businessOwner()?Object.freeze({issuance:true,exceptions:true,penalties:true}):null,...(value('owner-type')==='sole_business'?{residentNumber:value('resident-number').replace(/[- ]/g,'')}:{}),carModel:value('car-model'),carYear:value('car-year'),carMileageKm:value('car-mileage')===''?null:Number(value('car-mileage')),carColor:value('car-color')};}
 function vehicleReview(){return[value('car-model'),value('car-year')?'연식 '+value('car-year'):'',value('car-mileage')!==''?'주행거리 '+new Intl.NumberFormat('ko-KR').format(Number(value('car-mileage')))+' km':'',value('car-color')?'색상 '+value('car-color'):''].filter(Boolean).join(' · ');}
 // The independent address window receives only an origin and a random nonce.
 // Customer data, verification credentials and transaction tokens stay here.
 function closeAddressSearch(restoreFocus){
  const previous=addressSession;addressSession=null;
  if(previous){clearTimeout(previous.timer);clearInterval(previous.watch);try{previous.popup.close();}catch{}}
  byId('address-search-status').hidden=true;
  if(restoreFocus&&previous&&!byId('address-search').disabled)byId('address-search').focus();
 }
 function addressStatus(copy,failed=false){text('address-search-message',copy);byId('address-search-status').dataset.tone=failed?'error':'info';}
 function addressAllowed(){return!disposed&&isV2()&&phase==='details'&&!busy&&!pendingSubmission&&validSession()&&!byId('address-base').disabled;}
 function openAddressSearch(){
  if(!addressAllowed())return;closeAddressSearch(false);
  let nonce;try{nonce=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');}catch{message('주소 검색을 열지 못했습니다. 주소를 직접 입력해 주세요.','error');return;}
  const url=new URL('/address-search.html',location.origin);url.searchParams.set('parentOrigin',location.origin);url.hash=nonce;
  let popup;try{popup=window.open(url.toString(),'snote_purchase_address_'+nonce,'width=560,height=750,resizable=yes,scrollbars=yes');}catch{}
  if(!popup){message('주소 검색창이 차단되었습니다. 팝업을 허용한 뒤 다시 눌러 주세요. 주소를 직접 입력할 수도 있습니다.','error');return;}
  const own={popup,nonce,version:epoch,timer:null,watch:null};addressSession=own;byId('address-search-status').hidden=false;addressStatus('새 창에서 주소 검색을 불러오고 있습니다.');
  own.timer=setTimeout(()=>{if(addressSession===own)addressStatus('검색창이 열리지 않으면 검색을 취소한 뒤 다시 눌러 주세요. 주소를 직접 입력할 수도 있습니다.',true);},15000);
  own.watch=setInterval(()=>{if(addressSession!==own)return;try{if(popup.closed)closeAddressSearch(true);}catch{closeAddressSearch(true);}},500);
  try{popup.focus();}catch{}
 }
 byId('address-search').addEventListener('click',openAddressSearch);
 byId('address-search-cancel').addEventListener('click',()=>closeAddressSearch(true));
 byId('address-search-focus').addEventListener('click',()=>{try{addressSession?.popup.focus();}catch{closeAddressSearch(true);}});
 window.addEventListener('message',event=>{
  const own=addressSession,data=event.data;
  if(!own||event.source!==own.popup||event.origin!==location.origin||!data||typeof data!=='object'||Array.isArray(data)||data.type!=='SNOTE_CUSTOMER_ADDRESS'||data.nonce!==own.nonce)return;
  if(!current(own.version)||!addressAllowed()){closeAddressSearch(false);return;}
  if(data.kind==='ready'){clearTimeout(own.timer);addressStatus('검색창에서 주소를 선택하면 자동으로 입력됩니다.');}
  else if(data.kind==='error'){clearTimeout(own.timer);addressStatus('주소 검색을 불러오지 못했습니다. 다시 시도하거나 주소를 직접 입력해 주세요.',true);}
  else if(data.kind==='closed')closeAddressSearch(true);
  else if(data.kind==='selected'){
   if(typeof data.address!=='string'||!data.address.trim()||data.address.length>200||hasControls(data.address)||(data.postcode&&(typeof data.postcode!=='string'||!/^\d{5}$/.test(data.postcode))))return;
   const address=data.address.normalize('NFC').trim();if(value('address-base')!==address)byId('address-detail').value='';byId('address-base').value=address;
   for(const id of ['address-base','address-detail'])byId(id).removeAttribute('aria-invalid');resetTaxEvidence();resetSignatureEvidence();closeAddressSearch(false);updateControls();byId('address-detail').focus();message('주소를 입력했습니다. 상세주소를 확인해 주세요.');
  }
 });
 function show(next,focus=false){
  if(next!=='details')closeAddressSearch(false);
  phase=next;byId('loading').hidden=next!=='loading';byId('terminal').hidden=next!=='terminal';
  allStages.forEach(name=>{byId('stage-'+name).hidden=next!==name;const item=document.querySelector('[data-pc-step="'+name+'"]');if(next===name)item.setAttribute('aria-current','step');else item.removeAttribute('aria-current');item.dataset.complete=String(stages().indexOf(next)>stages().indexOf(name));});
  byId('progress').hidden=!stages().includes(next);byId('session-timing').hidden=!['details','tax','bank','signature'].includes(next);
  if(next==='signature')requestAnimationFrame(resizeSignature);
  updateControls();if(focus&&stages().includes(next))byId(next==='phone'?'phone-heading':next+'-heading').focus({preventScroll:false});
 }
 function terminal(title,copy,{success=false,retry=false}={}){
  // Completion keeps the step count the customer just went through; clearing the owner type must not renumber it.
  const hadTax=taxRequired();invalidate();privateReset();clearInterval(ticker);ticker=null;if(!retry)token='';if(success&&isV2())layoutSteps(hadTax);
  const panel=byId('terminal');panel.dataset.tone=success?'success':'error';text('terminal-symbol',success?'✓':'!');text('terminal-title',title);text('terminal-copy',copy);byId('retry-info').hidden=!retry;message('');show('terminal');if(success&&isV2()){byId('progress').hidden=false;document.querySelectorAll('[data-pc-step]').forEach(item=>{item.dataset.complete=String(item.dataset.pcStep!=='complete');if(item.dataset.pcStep==='complete')item.setAttribute('aria-current','step');});}byId('terminal-title').focus({preventScroll:false});
 }
 function expiredLink(code){return code==='INVALID_LINK'||code==='EXPIRED'||code==='REVOKED';}
 function linkError(code){
  if(code==='EXPIRED')terminal('링크 사용 기한이 지났습니다','담당자에게 새 확인 링크를 요청해 주세요.');
  else if(code==='REVOKED')terminal('사용이 취소된 링크입니다','담당자에게 다시 확인해 주세요.');
  else terminal('링크를 확인해 주세요','문자로 안내받은 확인 링크를 다시 열어 주세요.');
 }
 function completed(value,already=false){
  const when=date(value);completedReceipt={submittedAt:when?new Date(when).toISOString():null,already};const time=when?new Intl.DateTimeFormat('ko-KR',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Seoul'}).format(when):'';
  terminal(already?'이미 서명이 접수된 링크입니다':'서명이 저장되었습니다',time?'접수 일시 '+time+'\n담당자에게 전달되었습니다.':'담당자에게 전달되었습니다.',{success:true});
 }
 function recoverSession(){
  invalidate();privateReset({clearPhone:false});show('phone',true);message('휴대전화 인증 시간이 지났습니다. 인증번호로 다시 확인해 주세요.','error');
 }
 function errorMessage(error,action){
  if(error.code==='INVALID_CODE')return '인증번호가 맞지 않거나 유효시간이 지났습니다. 번호를 다시 확인해 주세요.';
  if(error.code==='LOCKED')return '인증 시도 횟수를 초과했습니다. 새 인증번호를 요청해 주세요.';
  if(error.code==='RATE_LIMITED')return '요청이 많습니다. 잠시 후 다시 시도해 주세요.';
  if(error.code==='SMS_SEND_FAILED')return '인증 문자가 접수되지 않았습니다. 잠시 후 다시 요청해 주세요.';
  if(error.code==='SMS_SEND_UNKNOWN')return '문자 접수 여부를 확인하지 못했습니다. 잠시 후 다시 요청해 주세요.';
  if(error.code==='VALIDATION_ERROR')return action==='send-code'?'문자를 받은 휴대전화 번호가 맞는지 확인해 주세요.':'입력 내용과 서명을 다시 확인해 주세요.';
  if(error.code==='BANK_HOLDER_MISMATCH')return '차량 소유주와 예금주가 일치하지 않습니다. 입력한 성명 또는 법인명을 확인해 주세요.';
  if(error.code==='CUSTOMER_FORM_UPDATED')return '확인 화면이 변경되었습니다. 받으신 문자의 원래 링크를 다시 열어 처음부터 입력해 주세요.';
  if(error.code==='SERVICE_UNAVAILABLE'||error.code==='DB_SETUP_REQUIRED'||error.code==='SERVER_SETUP_REQUIRED')return '확인 서비스를 준비하지 못했습니다. 잠시 후 다시 시도하거나 담당자에게 문의해 주세요.';
  return '연결 상태를 확인한 뒤 다시 시도해 주세요.';
 }
 async function request(action,values,version){
  const own=new AbortController();controller=own;const photos=action==='submit'&&!!values?.documents,timeout=setTimeout(()=>own.abort(),photos?REQUEST_MS*3:REQUEST_MS);
  try{
   const response=await fetch(API,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json',...(photos?{'X-Snote-Photos':'1'}:{})},body:JSON.stringify({action,...values}),signal:own.signal});
   if(!current(version))throw new Obsolete();
   if(!(response.headers.get('content-type')||'').toLowerCase().includes('application/json'))throw new ApiError('INVALID_RESPONSE',response.status||502);
   let body;try{body=await response.json();}catch{throw new ApiError('INVALID_RESPONSE',response.status||502);}
   if(!current(version))throw new Obsolete();
   if(!response.ok||body?.ok!==true){const code=typeof body?.code==='string'?body.code:'INVALID_RESPONSE',seconds=Number(body?.retryAfter??response.headers.get('retry-after'));throw new ApiError(code,response.status,Number.isFinite(seconds)&&seconds>0?Math.min(86400,seconds):0);}
   return body;
  }catch(error){if(!current(version)||error instanceof Obsolete)throw new Obsolete();if(error instanceof ApiError)throw error;throw new ApiError('NETWORK_ERROR');}
  finally{clearTimeout(timeout);if(controller===own)controller=null;}
 }
 function infoValid(value){return value&&[undefined,'purchase-v1','purchase-v2'].includes(value.flowVersion)&&[undefined,'purchase-tax-v1',OLDER_POLICY,PREVIOUS_POLICY,POLICY].includes(value.customerPolicyVersion)&&['pending','completed','revoked','expired'].includes(value.status)&&typeof value.companyName==='string'&&value.companyName.length<=200&&typeof value.ownerName==='string'&&value.ownerName.length<=120&&typeof value.phoneMasked==='string'&&(!value.phoneMasked||/^[0-9* -]{4,30}$/.test(value.phoneMasked)&&value.phoneMasked.includes('*'))&&date(value.expiresAt)>0;}
 function snapshotValid(value,phone){return value&&typeof value==='object'&&!Array.isArray(value)&&typeof value.customerName==='string'&&value.customerName.trim().length>0&&value.customerName.length<=60&&!hasControls(value.customerName)&&typeof value.plate==='string'&&value.plate.trim().length>0&&value.plate.length<=20&&!hasControls(value.plate)&&Number.isSafeInteger(value.amountWon)&&value.amountWon>0&&value.amountWon<=MAX_AMOUNT&&typeof value.phone==='string'&&PHONE.test(value.phone)&&value.phone===phone;}
 async function loadInfo(){
  if(!token){linkError('INVALID_LINK');return;}
  invalidate();privateReset();info=null;message('');busy='info';show('loading');startTicker();const version=epoch;
  try{
   const value=await request('info',{token},version);if(!infoValid(value))throw new ApiError('INVALID_RESPONSE',502);if(value.flowVersion==='purchase-v2'&&value.status==='pending'&&!pendingPolicy(value.customerPolicyVersion))throw new ApiError('CUSTOMER_FORM_UPDATED',409);info=value;configureFlow(value.flowVersion||'purchase-v1',value.customerPolicyVersion||'');
   text('company',value.companyName||'담당 상사');text('intro',(value.ownerName?value.ownerName+' 담당자가':'담당자가')+' 보낸 거래 정보를 확인합니다.');text('phone-masked',value.phoneMasked?'안내 번호 '+value.phoneMasked:'');
   if(value.status==='completed'){completed(value.submittedAt,true);return;}
   if(value.status==='revoked'||value.status==='expired'){linkError(value.status.toUpperCase());return;}
   if(date(value.expiresAt)<=Date.now()){linkError('EXPIRED');return;}
   text('link-expiry','링크 사용 기한 '+new Intl.DateTimeFormat('ko-KR',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Seoul'}).format(date(value.expiresAt)));show('phone');
  }catch(error){if(error instanceof Obsolete)return;if(expiredLink(error.code))linkError(error.code);else terminal('정보를 불러오지 못했습니다',errorMessage(error,'info'),{retry:true});}
  finally{if(current(version)){busy='';updateControls();}}
 }
 async function sendCode(){
  if(disposed||phase!=='phone'||busy||uncertain||remaining(retryAt)>0)return;
  const phone=phoneValue(byId('phone').value);if(!PHONE.test(phone)){byId('phone').setAttribute('aria-invalid','true');message('휴대전화 번호를 확인해 주세요.','error',true);return;}
  byId('phone').removeAttribute('aria-invalid');lastPhone=phone;challenge=null;byId('code').value='';busy='send';message('인증번호를 요청하고 있습니다.');updateControls();const version=epoch;
  try{
   const value=await request('send-code',{token,phone},version);if(!UUID.test(value.challengeId||'')||date(value.expiresAt)<=Date.now())throw new ApiError('INVALID_RESPONSE',502);
   challenge={id:value.challengeId,phone,expires:date(value.expiresAt)};retryAt=Date.now()+Math.max(60,Math.min(86400,Number(value.retryAfter)||60))*1000;message('인증번호를 보냈습니다. 문자로 받은 숫자를 입력해 주세요.','success');updateControls();requestAnimationFrame(()=>{if(current(version)&&challenge)byId('code').focus({preventScroll:false});});
  }catch(error){if(error instanceof Obsolete)return;if(expiredLink(error.code)){linkError(error.code);return;}retryAt=Date.now()+Math.max(error.retryAfter||0,/(?:SMS_SEND|NETWORK|INVALID_RESPONSE)/.test(error.code)?60:0)*1000;message(errorMessage(error,'send-code'),'error',true);}
  finally{if(current(version)){busy='';updateControls();}}
 }
 async function verify(){
  if(disposed||phase!=='phone'||busy||uncertain)return;
  const phone=phoneValue(byId('phone').value),code=byId('code').value;
  if(!challenge||challenge.phone!==phone||challenge.expires<=Date.now()||!/^\d{6}$/.test(code)){byId('code').setAttribute('aria-invalid','true');message('문자로 받은 인증번호 6자리를 확인해 주세요.','error',true);return;}
  busy='verify';message('휴대전화 번호를 확인하고 있습니다.');updateControls();const version=epoch;
  try{
   const value=await request('verify',{token,challengeId:challenge.id,code},version);if((value.flowVersion||'purchase-v1')!==flow||isV2()&&(!pendingPolicy(value.customerPolicyVersion)||value.customerPolicyVersion!==policy)||!TOKEN.test(value.session||'')||date(value.sessionExpiresAt)<=Date.now()||!snapshotValid(value.snapshot,phone))throw new ApiError('INVALID_RESPONSE',502);
   session=value.session;sessionExpires=date(value.sessionExpiresAt);snapshot=Object.freeze({...value.snapshot});challenge=null;byId('code').value='';byId('code').removeAttribute('aria-invalid');
   text('customer-name',snapshot.customerName);text('plate',snapshot.plate);text('amount',money(snapshot.amountWon));text('verified-phone',formattedPhone(snapshot.phone));text('signature-summary',snapshot.plate+' · '+money(snapshot.amountWon));message('');show('details',true);
  }catch(error){if(error instanceof Obsolete)return;if(expiredLink(error.code)){linkError(error.code);return;}if(error.code==='ALREADY_SUBMITTED'){completed(null,true);return;}if(error.code==='LOCKED')challenge=null;if(error.retryAfter)retryAt=Math.max(retryAt,Date.now()+error.retryAfter*1000);message(errorMessage(error,'verify'),'error',true);}
  finally{if(current(version)){busy='';updateControls();}}
 }
 function signatureValid(){
  if(!ink||overflow||!strokes.length||activePointer!==null)return false;
  const prior=[];for(const stroke of strokes)for(const point of stroke){const units=point.map(v=>Math.round(v*10000));if(prior.some(p=>(p[0]-units[0])**2+(p[1]-units[1])**2>50**2))return true;prior.push(units);}return false;
 }
 function signatureStatus(value,error=false){text('signature-status',value);byId('signature-status').dataset.tone=error?'error':'info';}
 function drawSignature(){
  if(!ink)return;ink.clearRect(0,0,canvas.width,canvas.height);ink.strokeStyle='#243746';ink.fillStyle='#243746';ink.lineWidth=2.3*(canvas.width/Math.max(1,canvas.getBoundingClientRect().width));ink.lineCap='round';ink.lineJoin='round';
  for(const stroke of strokes){if(!stroke.length)continue;ink.beginPath();ink.moveTo(stroke[0][0]*canvas.width,stroke[0][1]*canvas.height);if(stroke.length===1){ink.arc(stroke[0][0]*canvas.width,stroke[0][1]*canvas.height,ink.lineWidth/2,0,Math.PI*2);ink.fill();}else{for(let i=1;i<stroke.length;i++)ink.lineTo(stroke[i][0]*canvas.width,stroke[i][1]*canvas.height);ink.stroke();}}
 }
 function resizeSignature(){const rect=canvas.getBoundingClientRect();if(!rect.width||!rect.height)return;const ratio=Math.max(1,Math.min(3,window.devicePixelRatio||1)),width=Math.round(rect.width*ratio),height=Math.round(rect.height*ratio);if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}drawSignature();}
 function clearSignature(force=false){if(!force&&signatureLocked())return;activePointer=null;strokes=[];overflow=false;canvas.removeAttribute('aria-invalid');signatureStatus(ink?'손가락이나 마우스로 직접 서명해 주세요.':'이 브라우저에서는 서명을 입력할 수 없습니다. 다른 브라우저를 사용해 주세요.',!ink);drawSignature();}
 function point(event){const rect=canvas.getBoundingClientRect();return[(event.clientX-rect.left)/Math.max(1,rect.width),(event.clientY-rect.top)/Math.max(1,rect.height)].map(v=>Math.round(Math.max(0,Math.min(1,v))*10000)/10000);}
 function appendPoint(event,final=false){const stroke=strokes[strokes.length-1];if(!stroke)return;const next=point(event),last=stroke[stroke.length-1];if(Math.hypot(next[0]-last[0],next[1]-last[1])<(final?.0001:.004))return;if(stroke.length>=256||strokes.reduce((n,s)=>n+s.length,0)>=1200){overflow=true;signatureStatus('서명이 너무 길어졌습니다. 지우고 다시 서명해 주세요.',true);return;}stroke.push(next);drawSignature();}
 function updateControls(){
  const frozen=!!pendingSubmission,working=!!busy,phone=phoneValue(byId('phone').value),wait=remaining(retryAt);
  byId('phone').disabled=working||frozen;byId('send-code').disabled=working||frozen||!validPhone()||wait>0||phase!=='phone';text('send-code',busy==='send'?'인증번호 요청 중…':wait?'다시 요청 · '+wait+'초':challenge?'인증번호 다시 받기':'인증번호 받기');
  text('send-timing',wait?'인증번호 재요청은 '+wait+'초 뒤 가능합니다.':'');byId('code-fields').hidden=!challenge;byId('code').disabled=working||frozen;byId('verify').disabled=working||frozen||!challenge||challenge.phone!==phone||challenge.expires<=Date.now()||!/^\d{6}$/.test(byId('code').value);text('verify',busy==='verify'?'인증번호 확인 중…':'인증하고 계속');
  const left=challenge?remaining(challenge.expires):0;text('code-timing',challenge?(left?'남은 시간 '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0'):'인증번호 유효시간이 지났습니다. 다시 요청해 주세요.'):'');
  for(const id of ['vehicle-confirmed','amount-confirmed','consent','identity-consent',...taxFields,...privateFields])byId(id).disabled=working||frozen||id==='identity-number'&&!value('owner-type');
  document.querySelectorAll('[name="pc-owner-type-choice"]').forEach(e=>{e.disabled=working||frozen;});
  for(const slot of PHOTO_SLOTS){const row=photoRow(slot);row.querySelector('input').disabled=working||frozen;row.querySelector('.pc-photo-remove').disabled=working||frozen;}
  byId('details-next').disabled=working||frozen||!validSession()||!byId('vehicle-confirmed').checked||!byId('amount-confirmed').checked||isV2()&&!detailsValid();
  byId('tax-next').disabled=working||frozen||!validSession()||!detailsValid()||!taxChecks();
  byId('bank-next').disabled=working||frozen||!validSession()||!detailsValid()||!taxValid()||!bankValid();
  byId('address-search').disabled=working||frozen||!isV2()||phase!=='details'||!validSession();
  if(addressSession&&(working||frozen||disposed||phase!=='details'||!validSession()))closeAddressSearch(false);
  for(const id of ['tax-back','bank-back','signature-back'])byId(id).disabled=working||frozen;byId('signature-clear').disabled=working||frozen||!strokes.length;canvas.setAttribute('aria-disabled',String(signatureLocked()));
  const submitWait=remaining(submitRetryAt);byId('submit').disabled=working||submitWait>0||!(uncertain&&pendingSubmission)&&(!validSession()||!byId('vehicle-confirmed').checked||!byId('amount-confirmed').checked||!byId('consent').checked||!signatureValid()||isV2()&&(!detailsValid()||!taxValid()||!bankValid()||!byId('identity-consent').checked));text('submit',busy==='submit'?'서명 저장 중…':submitWait?'다시 확인 · '+submitWait+'초':uncertain?'저장 결과 다시 확인':'서명 제출');
  text('session-timing',validSession()?'인증 유효시간 '+Math.ceil(remaining(sessionExpires)/60)+'분':'');byId('main').setAttribute('aria-busy',String(working));
 }
 async function submit(){
  if(disposed||phase!=='signature'||busy||remaining(submitRetryAt)>0)return;
  if(!pendingSubmission){
   if(!validSession()){recoverSession();return;}
   if(!byId('vehicle-confirmed').checked||!byId('amount-confirmed').checked||!byId('consent').checked||!signatureValid()||isV2()&&(!detailsValid()||!taxValid()||!bankValid()||!byId('identity-consent').checked)){canvas.setAttribute('aria-invalid','true');message(isV2()?(taxRequired()?'거래 정보와 세금계산서 안내, 동의 항목을 확인하고 직접 서명해 주세요.':'거래 정보와 동의 항목을 확인하고 직접 서명해 주세요.'):'거래 정보와 동의 항목을 확인하고 직접 서명해 주세요.','error',true);return;}
   const signature={version:1,strokes:strokes.map(s=>s.map(p=>p.slice()))};pendingSubmission=Object.freeze({token,session,submissionId:crypto.randomUUID(),vehicleConfirmed:true,amountConfirmed:true,consent:true,signature,...(isV2()?{flowVersion:flow,customer:Object.freeze(customer()),identityConsent:true,documents:Object.freeze(documentsPayload())}:{})});
  }
  busy='submit';message('서명을 저장하고 있습니다.');updateControls();const version=epoch,body=pendingSubmission;
  try{
   const value=await request('submit',body,version);if(!UUID.test(value.id||'')||!UUID.test(value.recordId||'')||!date(value.submittedAt)||typeof value.alreadySubmitted!=='boolean')throw new ApiError('INVALID_RESPONSE',502);completed(value.submittedAt);
  }catch(error){
   if(error instanceof Obsolete)return;if(expiredLink(error.code)){linkError(error.code);return;}if(error.code==='ALREADY_SUBMITTED'){completed(null,true);return;}if(error.code==='SESSION_EXPIRED'){recoverSession();return;}if(error.code==='CUSTOMER_FORM_UPDATED'){terminal('확인 화면이 변경되었습니다',errorMessage(error,'submit'),{retry:true});return;}
   if(error.code==='BANK_HOLDER_MISMATCH'){pendingSubmission=null;uncertain=false;resetSignatureEvidence();show('bank',true);holderStatus();message(errorMessage(error,'submit'),'error',true);return;}
   if(error.status>=400&&error.status<500&&error.code!=='RATE_LIMITED'){pendingSubmission=null;uncertain=false;message(errorMessage(error,'submit'),'error',true);}
   else{uncertain=true;submitRetryAt=Date.now()+(error.retryAfter||0)*1000;message(error.code==='RATE_LIMITED'?'요청이 많습니다. 안내된 시간 뒤 같은 내용으로 다시 확인해 주세요.':'저장 결과를 확인하지 못했습니다. 같은 내용으로 다시 확인해 주세요.','error',true);}
  }finally{if(current(version)){busy='';updateControls();}}
 }
 byId('send-code').addEventListener('click',()=>void sendCode());
 byId('phone-form').addEventListener('submit',event=>{event.preventDefault();if(challenge)void verify();else void sendCode();});
 byId('phone').addEventListener('input',()=>{
  const next=phoneValue(byId('phone').value);if(pendingSubmission){byId('phone').value=snapshot?.phone||lastPhone;return;}
  if(next!==lastPhone){lastPhone=next;invalidate();privateReset({clearPhone:false});if(stages().includes(phase))show('phone');message('');}byId('phone').removeAttribute('aria-invalid');updateControls();
 });
 byId('code').addEventListener('input',()=>{byId('code').value=byId('code').value.replace(/\D/g,'').slice(0,6);byId('code').removeAttribute('aria-invalid');updateControls();});
 byId('details-next').addEventListener('click',()=>{if(busy||pendingSubmission)return;if(!validSession()){recoverSession();return;}if(isV2()&&!checkFields(detailFields))return;if(byId('vehicle-confirmed').checked&&byId('amount-confirmed').checked){message('');if(isV2())detailsSeal=detailsBinding();show(isV2()?(taxRequired()?'tax':'bank'):'signature',true);if(isV2()&&!taxRequired())holderStatus();}});
 byId('tax-next').addEventListener('click',()=>{if(busy||pendingSubmission||!taxRequired())return;if(!validSession()){recoverSession();return;}if(!detailsValid()){resetTaxEvidence();resetSignatureEvidence();show('details',true);message('소유주 정보를 다시 확인해 주세요.','error');return;}if(!taxChecks()){message('세금계산서 안내의 세 항목을 모두 확인해 주세요.','error',true);return;}taxBinding=detailsBinding();message('');show('bank',true);holderStatus();});
 function returnToDetails(){resetTaxEvidence();resetSignatureEvidence();message('');show('details',true);}
 byId('tax-back').addEventListener('click',()=>{if(!busy&&!pendingSubmission)returnToDetails();});
 byId('bank-next').addEventListener('click',()=>{if(busy||pendingSubmission||!isV2())return;if(!validSession()){recoverSession();return;}if(!taxValid()){const tax=taxRequired()&&sealValid();resetTaxEvidence();resetSignatureEvidence();show(tax?'tax':'details',true);message(tax?'소유주 정보가 변경되었습니다. 세금계산서 안내를 다시 확인해 주세요.':'소유주 정보가 변경되었습니다. 다시 확인해 주세요.','error');return;}if(!holderMatches()){holderStatus();message('차량 소유주와 예금주가 일치하지 않습니다. 입력한 성명 또는 법인명을 확인해 주세요.','error',true);return;}if(checkFields([...detailFields,...bankFields])){message('');text('signature-summary',snapshot.plate+' · '+money(snapshot.amountWon)+'\n'+vehicleReview()+'\n'+value('owner-name')+(value('company-name')?' · '+value('company-name'):''));show('signature',true);}});
 byId('bank-back').addEventListener('click',()=>{if(!busy&&!pendingSubmission){if(taxRequired()){message('');show('tax',true);}else returnToDetails();}});
 byId('signature-back').addEventListener('click',()=>{if(!busy&&!pendingSubmission){message('');show(isV2()?'bank':'details',true);}});
 document.querySelectorAll('[name="pc-owner-type-choice"]').forEach(radio=>radio.addEventListener('change',()=>{if(busy||pendingSubmission||!radio.checked)return;const oldKind=value('identity-kind');byId('owner-type').value=radio.value;updateIdentityLabels();if(oldKind&&oldKind!==value('identity-kind')){byId('identity-number').value='';message('소유주 구분에 맞는 '+(value('identity-kind')==='business'?'사업자등록번호':'주민등록번호')+'를 다시 입력해 주세요.');}byId('resident-number').value='';byId('company-name').value='';resetTaxEvidence();resetSignatureEvidence();holderStatus();updateControls();}));
 for(const id of [...detailFields,...bankFields].filter(id=>!['identity-kind','owner-type'].includes(id)))byId(id).addEventListener('input',()=>{if(pendingSubmission)return;byId(id).removeAttribute('aria-invalid');if(detailFields.includes(id))resetTaxEvidence();resetSignatureEvidence();if(id==='bank-holder'||id==='owner-name'||id==='company-name')holderStatus();if(id==='bank-holder'&&holderMatches()&&byId('message').textContent==='차량 소유주와 예금주가 일치하지 않습니다. 입력한 성명 또는 법인명을 확인해 주세요.')message('');updateControls();});
 for(const id of [...detailFields,...bankFields].filter(id=>!['identity-kind','owner-type'].includes(id)))byId(id).addEventListener('blur',()=>{if(pendingSubmission||busy||!isV2()||!value(id))return;const invalid=!fieldValid(id)||id==='bank-holder'&&!holderMatches();byId(id).setAttribute('aria-invalid',String(invalid));if(id==='identity-number')text('identity-help',invalid?(value('identity-kind')==='business'?'사업자등록번호 10자리가 맞는지 확인해 주세요.':'주민등록번호의 생년월일과 13자리를 확인해 주세요.'):'계약서 작성에 사용할 번호를 입력해 주세요.');if(id==='bank-holder')holderStatus();});
 for(const id of taxFields)byId(id).addEventListener('change',()=>{if(pendingSubmission)return;taxBinding='';resetSignatureEvidence();updateControls();});
 for(const id of ['vehicle-confirmed','amount-confirmed'])byId(id).addEventListener('change',()=>{if(pendingSubmission)return;if(!byId(id).checked){clearSignature(true);byId('consent').checked=false;}updateControls();});
 for(const slot of PHOTO_SLOTS){const row=photoRow(slot),input=row.querySelector('input');
  row.querySelector('.pc-photo-remove').addEventListener('click',()=>{if(busy||pendingSubmission)return;clearPhoto(slot);resetTaxEvidence();resetSignatureEvidence();updateControls();input.focus();});
  input.addEventListener('change',async()=>{const file=input.files[0];if(!file||busy||pendingSubmission)return;const version=epoch,job=++photoJobs[slot],state=row.querySelector('.pc-photo-state'),live=()=>current(version)&&photoJobs[slot]===job&&!pendingSubmission;
   // While a photo is prepared the slot counts as missing, so 다음 and 제출 stay disabled.
   if(photos.delete(slot))photoVersion++;preparing.add(slot);row.dataset.ready='false';state.textContent='사진을 준비하고 있습니다.';resetTaxEvidence();resetSignatureEvidence();updateControls();
   try{const data=await resizePhoto(file);if(!live())return;photos.set(slot,data);photoVersion++;const img=row.querySelector('img');img.src=data;img.hidden=false;row.querySelector('.pc-photo-remove').hidden=false;row.querySelector('.pc-photo-pick span').textContent='다시 선택';state.textContent='첨부됨';row.dataset.ready='true';}
   catch{if(live()){clearPhoto(slot,'사진을 읽지 못했습니다. 밝은 곳에서 다시 찍어 주세요.');resetTaxEvidence();resetSignatureEvidence();updateControls();}}
   finally{if(photoJobs[slot]===job&&current(version)){preparing.delete(slot);input.value='';resetTaxEvidence();resetSignatureEvidence();updateControls();}}});}
 byId('consent').addEventListener('change',updateControls);byId('identity-consent').addEventListener('change',updateControls);byId('signature-clear').addEventListener('click',()=>{clearSignature();updateControls();canvas.focus({preventScroll:true});});byId('submit').addEventListener('click',()=>void submit());byId('retry-info').addEventListener('click',()=>void loadInfo());
 canvas.addEventListener('pointerdown',event=>{if(signatureLocked()||activePointer!==null||!ink||event.pointerType==='mouse'&&event.button!==0)return;event.preventDefault();if(strokes.length>=24||strokes.reduce((n,s)=>n+s.length,0)>=1200){overflow=true;signatureStatus('서명이 너무 길어졌습니다. 지우고 다시 서명해 주세요.',true);updateControls();return;}resizeSignature();activePointer=event.pointerId;strokes.push([point(event)]);try{canvas.setPointerCapture(event.pointerId);}catch{}canvas.removeAttribute('aria-invalid');message('');drawSignature();updateControls();});
 canvas.addEventListener('pointermove',event=>{if(event.pointerId!==activePointer||signatureLocked()||overflow)return;event.preventDefault();appendPoint(event);});
 function endPointer(event){if(event.pointerId!==activePointer)return;if(!signatureLocked()&&!overflow&&!['pointercancel','lostpointercapture'].includes(event.type))appendPoint(event,true);activePointer=null;if(!overflow)signatureStatus(signatureValid()?'서명이 입력되었습니다.':'선이 보이도록 직접 서명해 주세요.');updateControls();}
 for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,endPointer);
 if(window.ResizeObserver)new ResizeObserver(resizeSignature).observe(canvas);window.addEventListener('resize',resizeSignature);
 function tick(){if(disposed||document.hidden)return;if(validSession()===false&&session&&!busy&&!pendingSubmission&&['details','tax','bank','signature'].includes(phase)){recoverSession();return;}updateControls();}
 function startTicker(){if(!ticker)ticker=setInterval(tick,1000);}
 document.addEventListener('visibilitychange',()=>{if(document.hidden){clearInterval(ticker);ticker=null;}else if(!disposed&&phase!=='terminal'){tick();startTicker();}});
 window.addEventListener('pagehide',()=>{disposed=true;invalidate();clearInterval(ticker);ticker=null;privateReset();message('');show('loading');});
 window.addEventListener('pageshow',event=>{if(event.persisted){disposed=false;if(completedReceipt){completed(completedReceipt.submittedAt,completedReceipt.already);return;}startTicker();void loadInfo();}});
 try{const fragment=location.hash.slice(1);if(TOKEN.test(fragment))token=fragment;history.replaceState({snotePurchaseConfirmation:true},'',location.pathname);}catch{token='';}
 configureFlow('purchase-v1');clearSignature(true);startTicker();if(!token)linkError('INVALID_LINK');else void loadInfo();
})();
