/* Verified Encar discovery, saved vehicle links and confirmed planned-price changes. */
(()=>{'use strict';
 if(window.SnoteEncarId)return;
 const bridge=()=>window.snoteEncarIdBridge,ID=/^[1-9][0-9]{5,11}$/,providers=new Set(['overseas','encar','gloar']);
 function rejectedIds(context){try{const values=bridge()?.rejectedIds?.(context);return Array.isArray(values)?[...new Set(values.filter(value=>typeof value==='string'&&ID.test(value)))].slice(0,100).sort():[];}catch{return [];}}
 // v2.363: the car's own maker, model group, year and mileage only; no free text or new input.
 function lookupHints(car){
  if(!car||typeof car!=='object')return null;const hints={};
  const make=String(car.make||car.brand||car.manufacturer||'').normalize('NFKC').trim(),group=String(car.group||car.model||'').normalize('NFKC').trim();
  const year=/^[0-9]{4}/.exec(String(car.year??'').trim())?.[0],km=String(car.km??'').replace(/[\s,]/g,'');
  if(make&&make.length<=40)hints.make=make;if(group)hints.group=group.slice(0,60);
  if(year&&+year>=1980&&+year<=2100)hints.year=+year;if(/^[0-9]{1,7}$/.test(km)&&+km<=2000000)hints.km=+km;
  return Number.isSafeInteger(hints.year)&&Number.isSafeInteger(hints.km)?hints:null;
 }
 function lookupRequest(context,diagnostic=false){const vin=typeof context.vin==='string'&&/^[A-HJ-NPR-Z0-9]{17}$/.test(context.vin)?context.vin:'',excludeIds=rejectedIds(context),hints=diagnostic?null:lookupHints(context.car);return{plate:context.plate,...(vin?{vin}:{}),...(excludeIds.length?{excludeIds}:{}),...(hints?{hints}:{}),...(diagnostic?{diagnostic:'simple'}:{})};}
 let session=null,sequence=0,priceJob=null,priceWrite=null,priceState=null,pendingComparison=null,detailScope=null,priceComparison=null,simpleJob=null,originalCopyJob=null;
 const compared=new Set(),MAX_WON=1000000000000,FRESH_MS=15*60*1000;
 const dialog=document.createElement('dialog');dialog.id='snote-encar-id-dialog';dialog.className='snote-encar-id-dialog snote-popup-native';dialog.setAttribute('aria-labelledby','snote-encar-id-title');
 const title=document.createElement('h2');title.id='snote-encar-id-title';title.textContent='차량 광고 검색';
 const loading=document.createElement('div');loading.className='snote-encar-id-loading';loading.dataset.encarIdLoading='';loading.hidden=true;loading.setAttribute('aria-hidden','true');
 const scan=document.createElement('div');scan.className='snote-encar-id-scan';
 for(const name of['card','beam','lens']){const shape=document.createElement('span');shape.className='snote-encar-id-scan-'+name;scan.append(shape);}
 const dots=document.createElement('div');dots.className='snote-encar-id-loading-dots';for(let index=0;index<3;index++)dots.append(document.createElement('span'));loading.append(scan,dots);
 const output=document.createElement('output');output.dataset.encarAdId='';output.hidden=true;output.setAttribute('aria-label','광고 ID');
 const adLink=document.createElement('a');adLink.dataset.encarAdLink='';adLink.className='snote-encar-id-link';adLink.target='_blank';adLink.rel='noopener noreferrer';adLink.hidden=true;
 const linkInstruction=document.createElement('p');linkInstruction.className='snote-encar-link-instruction';linkInstruction.textContent='광고 링크를 열어 확인해주세요.';linkInstruction.hidden=true;
 const primaryControls=document.createElement('div');primaryControls.className='snote-encar-feedback-actions';primaryControls.hidden=true;
 const status=document.createElement('p');status.className='snote-encar-id-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const candidatePanel=document.createElement('section');candidatePanel.dataset.encarCandidates='';candidatePanel.className='snote-encar-candidates';candidatePanel.hidden=true;candidatePanel.setAttribute('aria-labelledby','snote-encar-candidate-title');
 const candidateTitle=document.createElement('h3');candidateTitle.id='snote-encar-candidate-title';candidateTitle.textContent='엔카 광고 후보';const candidateNotice=document.createElement('p');candidateNotice.className='snote-encar-candidate-notice';candidateNotice.textContent='차량 확인 필요';const candidateDescription=document.createElement('p');candidateDescription.textContent='광고 링크를 열어 확인해주세요.';const candidateLinks=document.createElement('div');candidateLinks.dataset.encarCandidateLinks='';candidatePanel.append(candidateTitle,candidateNotice,candidateDescription,candidateLinks);
 const sourcePanel=document.createElement('section');sourcePanel.dataset.encarSourcePages='';sourcePanel.className='snote-encar-candidates snote-encar-source-pages';sourcePanel.hidden=true;sourcePanel.setAttribute('aria-labelledby','snote-encar-source-title');const sourceTitle=document.createElement('h3');sourceTitle.id='snote-encar-source-title';sourceTitle.textContent='검색된 원문 페이지';const sourceNotice=document.createElement('p');sourceNotice.className='snote-encar-candidate-notice';sourceNotice.textContent='차량 일치 미확인';const sourceDescription=document.createElement('p');sourceDescription.textContent='검색 결과에 나온 원문입니다. 페이지를 열어 차량을 확인해 주세요.';const sourceRows=document.createElement('div');sourceRows.dataset.encarSourcePageLinks='';sourcePanel.append(sourceTitle,sourceNotice,sourceDescription,sourceRows);
 const diagnostics=document.createElement('div');diagnostics.dataset.encarErrorDetails='';diagnostics.className='snote-encar-error-details';diagnostics.hidden=true;diagnostics.setAttribute('role','group');diagnostics.setAttribute('aria-label','오류 진단 결과');
 const automaticDetails=document.createElement('details');automaticDetails.dataset.encarAutomaticDetails='';automaticDetails.className='snote-encar-automatic-details';automaticDetails.hidden=true;const automaticSummary=document.createElement('summary');automaticSummary.textContent='오류내용';automaticSummary.hidden=true;automaticDetails.append(automaticSummary,diagnostics);
 const diagnosticFields={};for(const field of['source','stage','detail','code','http','request','duration','type','ray','observed','release','cloudflare','note']){const line=document.createElement('p');line.setAttribute('data-encar-error-'+field,'');diagnosticFields[field]=line;diagnostics.append(line);}
 const simpleCheck=document.createElement('button');simpleCheck.type='button';simpleCheck.className='snote-encar-price-change';simpleCheck.dataset.encarSimpleCheck='';simpleCheck.textContent='검색 상세 점검';simpleCheck.hidden=true;
 function simpleReportView(original=false){
  const element=document.createElement('div');element.setAttribute(original?'data-encar-original-result':'data-encar-simple-result','');element.hidden=true;element.setAttribute('role','status');element.setAttribute('aria-live','polite');
  const fields={};for(const field of['stage','detail','code','counts','verification','http','id','note']){const line=document.createElement('p');line.setAttribute('data-encar-simple-'+field,'');fields[field]=line;element.append(line);}
  const searches=document.createElement('div');searches.dataset.encarSimpleSearches='';searches.hidden=true;element.append(searches);
  const candidates=document.createElement('div');candidates.dataset.encarSimpleCandidates='';candidates.hidden=true;element.append(candidates);
  const sourceLinks=document.createElement('div');sourceLinks.dataset.encarSimpleSourceLinks='';sourceLinks.hidden=true;element.append(sourceLinks);
  const checks=document.createElement('div');checks.dataset.encarSimpleChecks='';checks.hidden=true;element.append(checks);
  const sources=document.createElement('div');sources.dataset.encarSimpleSources='';sources.hidden=true;element.append(sources);
  const observations=document.createElement('details');observations.dataset.encarSimpleObservations='';observations.hidden=true;
  const observationSummary=document.createElement('summary');observationSummary.textContent='사이트별 확인 조건';const observationRows=document.createElement('div');observations.append(observationSummary,observationRows);element.append(observations);
  return{element,fields,searches,candidates,sourceLinks,checks,sources,observations,observationSummary,observationRows};
 }
 const originalView=simpleReportView(true),simpleView=simpleReportView();
 const simpleResult=simpleView.element,simpleFields=simpleView.fields;
 const originalCopy=document.createElement('button');originalCopy.type='button';originalCopy.className='snote-encar-price-change';originalCopy.dataset.encarOriginalCopy='';originalCopy.textContent='처음 조회 결과 복사';originalCopy.hidden=true;
 const originalCopyStatus=document.createElement('p');originalCopyStatus.dataset.encarOriginalCopyStatus='';originalCopyStatus.setAttribute('role','status');
 diagnostics.append(originalView.element,originalCopy,originalCopyStatus,simpleCheck,simpleResult);
 const closeButton=document.createElement('button');closeButton.type='button';closeButton.className='snote-popup-close snote-encar-id-close';closeButton.dataset.encarClose='';closeButton.setAttribute('aria-label','차량 광고 검색 닫기');closeButton.title='닫기';closeButton.textContent='×';closeButton.addEventListener('click',close);
  // v2.362: help for an unsaved advertisement from the first screen. Nothing here reads the
 // clipboard or contacts another site until the user presses a specific button.
 const adInput=window.SnoteEncarAdInput&&typeof window.SnoteEncarAdInput.parse==='function'?window.SnoteEncarAdInput:null;
 const manualPanel=document.createElement('section');manualPanel.className='snote-encar-id-manual';manualPanel.dataset.encarManual='';manualPanel.hidden=true;manualPanel.setAttribute('aria-labelledby','snote-encar-id-manual-title');
 const manualTitle=document.createElement('h3');manualTitle.id='snote-encar-id-manual-title';manualTitle.textContent='광고 직접 찾기';
 const plateRow=document.createElement('div');plateRow.className='snote-encar-id-manual-plate';const plateLabel=document.createElement('span');plateLabel.textContent='차량번호';const plateValue=document.createElement('strong');plateValue.dataset.encarManualPlate='';
 const copyPlate=document.createElement('button');copyPlate.type='button';copyPlate.className='snote-encar-id-manual-secondary';copyPlate.dataset.encarCopyPlate='';copyPlate.textContent='번호 복사';plateRow.append(plateLabel,plateValue,copyPlate);
 const copyStatus=document.createElement('p');copyStatus.className='snote-encar-id-manual-note';copyStatus.dataset.encarCopyStatus='';copyStatus.setAttribute('role','status');
 const googleSearch=document.createElement('button');googleSearch.type='button';googleSearch.className='snote-encar-id-manual-google';googleSearch.dataset.encarGoogleSearch='';googleSearch.textContent='Google에서 차량번호 검색';
 const googleNote=document.createElement('p');googleNote.className='snote-encar-id-manual-note';googleNote.dataset.encarGoogleNote='';googleNote.textContent='누르면 새 탭에서 차량번호와 "엔카"가 Google로 전송됩니다.';
 const manualLabel=document.createElement('label');manualLabel.htmlFor='snote-encar-id-manual-input';manualLabel.textContent='엔카 공유 주소 또는 광고번호';
 const manualField=document.createElement('input');manualField.id='snote-encar-id-manual-input';manualField.dataset.encarManualInput='';manualField.type='text';manualField.inputMode='url';manualField.autocomplete='off';manualField.spellcheck=false;manualField.maxLength=2048;manualField.setAttribute('autocapitalize','off');manualField.setAttribute('autocorrect','off');manualField.setAttribute('enterkeyhint','done');manualField.placeholder='공유 주소 또는 광고번호';manualField.setAttribute('aria-describedby','snote-encar-id-manual-message');
 const manualMessage=document.createElement('p');manualMessage.id='snote-encar-id-manual-message';manualMessage.className='snote-encar-id-manual-note';manualMessage.dataset.encarManualMessage='';manualMessage.setAttribute('aria-live','polite');
 const manualActions=document.createElement('div');manualActions.className='snote-encar-id-manual-actions';
 const manualOpen=document.createElement('button');manualOpen.type='button';manualOpen.className='snote-encar-id-manual-primary';manualOpen.dataset.encarManualOpen='';manualOpen.textContent='광고 열기';
 const retrySearch=document.createElement('button');retrySearch.type='button';retrySearch.className='snote-encar-id-manual-secondary';retrySearch.dataset.encarRetry='';retrySearch.textContent='다시 검색';retrySearch.hidden=true;manualActions.append(manualOpen,retrySearch);
 const manualConfirm=document.createElement('div');manualConfirm.className='snote-encar-id-manual-confirm';manualConfirm.dataset.encarManualConfirm='';manualConfirm.hidden=true;
 const manualConfirmText=document.createElement('p');manualConfirmText.dataset.encarManualConfirmText='';
 const manualAccept=document.createElement('button');manualAccept.type='button';manualAccept.className='snote-encar-id-manual-primary';manualAccept.dataset.encarManualAccept='';manualAccept.textContent='이 광고가 맞습니다';manualConfirm.append(manualConfirmText,manualAccept);
 const manualReadonly=document.createElement('p');manualReadonly.className='snote-encar-id-manual-note';manualReadonly.dataset.encarManualReadonly='';manualReadonly.textContent='담당 딜러 또는 관리자만 광고 링크를 저장할 수 있습니다.';manualReadonly.hidden=true;
 manualPanel.append(manualTitle,plateRow,copyStatus,googleSearch,googleNote,manualLabel,manualField,manualMessage,manualActions,manualConfirm,manualReadonly);
 if(!adInput){googleSearch.hidden=true;googleNote.hidden=true;manualLabel.hidden=true;manualField.hidden=true;manualMessage.hidden=true;manualOpen.hidden=true;}
 function clearManual(){manualPanel.hidden=true;manualField.value='';manualMessage.textContent='';copyStatus.textContent='';plateValue.textContent='';manualConfirm.hidden=true;manualConfirmText.textContent='';retrySearch.hidden=true;}
 function manualBlocked(s,id){if(rejectedIds(s.context).includes(id))return '이전에 제외한 광고입니다. 직접 입력으로 저장할 수 없습니다.';try{if(bridge()?.linkedElsewhere?.(s.context,id)===true)return '이미 다른 차량에 연결된 광고번호입니다. 광고와 차량을 다시 확인해 주세요.';}catch{}return '';}
 // Returns the ID the field currently names, or null; never opens or saves anything.
 function manualCandidate(s){if(!adInput||!s)return null;const result=adInput.parse(manualField.value);if(!result.ok||manualBlocked(s,result.id))return null;return result.id;}
 function evaluateManual(s){
  if(!adInput||!s)return;const value=manualField.value,result=adInput.parse(value);
  if(!value.trim()){s.manualId=null;manualMessage.textContent='';}
  else if(!result.ok){s.manualId=null;manualMessage.textContent=result.message;}
  else{const blocked=manualBlocked(s,result.id);s.manualId=blocked?null:result.id;manualMessage.textContent=blocked||'광고번호 '+result.id+' · 광고를 열어 차량번호를 확인해 주세요.';}
  // Changing the address always requires another open-and-confirm round.
  if(s.manualOpened&&s.manualOpened!==s.manualId)s.manualOpened=null;
  renderManual(s);
 }
 function renderManual(s){
  if(!s||session!==s||!dialog.open){return;}
  const context=s.context,stored=current(context)&&saved(context);
  if(stored||s.manualDone){manualPanel.hidden=true;return;}
  const readonly=!canFeedback(context),busyNow=!!s.feedbackBusy;
  manualPanel.hidden=false;if(plateValue.textContent!==context.plate)plateValue.textContent=context.plate;
  manualReadonly.hidden=!readonly;manualField.disabled=readonly||busyNow;
  manualOpen.disabled=readonly||busyNow||!s.manualId||manualCandidate(s)!==s.manualId;
  retrySearch.hidden=!(s.searchFailed||s.manual);retrySearch.disabled=busyNow;
  const confirmable=!!s.manualOpened&&s.manualOpened===s.manualId;
  manualConfirm.hidden=!confirmable;if(confirmable){const text='새 탭의 광고에 표시된 차량번호가 '+context.plate+'와 같은지 확인한 뒤 눌러 주세요.';if(manualConfirmText.textContent!==text)manualConfirmText.textContent=text;}
  manualAccept.disabled=!confirmable||readonly||busyNow;copyPlate.disabled=false;googleSearch.disabled=false;
 }
 // Opens url in a new tab only if the browser really created one inside this user click.
 // A blank tab is created first so that success is known synchronously; the tab is then cut
 // off from this page (opener=null) and navigates itself through a no-referrer link.
 function openExternal(url){
  let tab=null;try{tab=window.open('about:blank','_blank');}catch{tab=null;}
  if(!tab)return false;
  try{
   if(tab.closed)return false;
   tab.opener=null;
   const doc=tab.document,meta=doc.createElement('meta');meta.name='referrer';meta.content='no-referrer';(doc.head||doc.documentElement).append(meta);
   const link=doc.createElement('a');link.href=url;link.rel='noopener noreferrer';link.referrerPolicy='no-referrer';(doc.body||doc.documentElement).append(link);link.click();
   return !tab.closed;
  }catch{try{tab.close();}catch{}return false;}
 }
 const BLOCKED_TAB='새 탭을 열지 못했습니다. 브라우저에서 이 사이트의 팝업을 허용한 뒤 다시 눌러 주세요.';
 function openManual(){
  const s=session;if(!s||!live(s)||s.feedbackBusy||!canFeedback(s.context))return;
  evaluateManual(s);const id=s.manualId;if(!id||manualCandidate(s)!==id)return;
  // Confirmation is only offered after a tab was actually created for this exact ID.
  s.manualOpened=null;
  if(!openExternal(adURL(id))){status.textContent=BLOCKED_TAB;renderManual(s);return;}
  if(!live(s)||manualCandidate(s)!==id)return;
  // An explicit open replaces the automatic search for this dialog: stop it so a late reply
  // cannot overwrite the user's choice, and drop any automatic result from the screen.
  if(s.searching&&!s.manual){s.manual=true;clearTimeout(s.timeout);s.controller.abort();busy(false);}
  s.manual=true;clearLink();clearDiagnostics();output.hidden=true;output.value='';s.manualOpened=id;
  status.textContent='광고를 새 탭에서 열었습니다. 광고의 차량번호를 직접 확인해 주세요.';renderManual(s);
 }
 async function acceptManual(){
  const s=session;if(!s||!live(s)||s.feedbackBusy||!canFeedback(s.context))return;
  const id=s.manualOpened;if(!id||s.manualId!==id||manualCandidate(s)!==id)return;
  s.feedbackBusy=true;feedbackButtons(s);dialog.setAttribute('aria-busy','true');status.textContent='광고 링크를 저장하고 있습니다.';
  try{
   const result=await bridge().saveLink(s.context,{id,plate:s.context.plate,provider:'manual',confirmed:true});
   if(!live(s))return;
   if(result?.saved!==true||saved(s.context)?.id!==id)throw Error('UNCONFIRMED_FEEDBACK');
   s.manualDone=true;showAdvertisement(s,id,{confirmed:true});status.textContent='광고 링크를 저장했습니다.';if(s.context.entry==='detail')void refreshPrice(s.context);sync();
  }catch(error){if(live(s))status.textContent=error?.userMessage||writeFailure(error?.code,true);}
  finally{if(live(s)){s.feedbackBusy=false;dialog.removeAttribute('aria-busy');feedbackButtons(s);}}
 }
 function retryLookup(){
  const s=session;if(!s||!live(s)||s.feedbackBusy||!(s.searchFailed||s.manual))return;const{carId,entry}=s.context;
  if(saved(s.context)){close();return;}
  // Restart inside the open dialog: closing and reopening would let the queued close event of
  // the old dialog end the new search. The old session is retired first so its replies are ignored.
  session=null;++sequence;s.controller.abort();clearTimeout(s.timeout);clearLink();clearDiagnostics();clearManual();status.textContent='';busy(false);
  void lookup(carId,{entry,restart:true});if(!session)close();
 }
 async function copyVehiclePlate(){
  const s=session;if(!s||!live(s))return;const plate=s.context.plate;let copied=false;
  try{if(navigator.clipboard&&typeof navigator.clipboard.writeText==='function'){await navigator.clipboard.writeText(plate);copied=true;}}catch{}
  if(!live(s))return;
  if(!copied){const selection=getSelection(),range=document.createRange();range.selectNodeContents(plateValue);selection?.removeAllRanges();selection?.addRange(range);try{copied=document.execCommand('copy');}catch{copied=false;}}
  copyStatus.textContent=copied?'차량번호를 복사했습니다.':'차량번호를 선택했습니다. 길게 눌러 복사해 주세요.';
 }
 function searchGoogle(){const s=session;if(!s||!live(s)||!adInput)return;let url;try{url=adInput.googleSearchUrl(s.context.plate);}catch{return;}if(!openExternal(url))status.textContent=BLOCKED_TAB;}
 copyPlate.addEventListener('click',()=>{void copyVehiclePlate();});
 googleSearch.addEventListener('click',searchGoogle);
 manualField.addEventListener('input',()=>{if(session&&live(session)){session.manualOpened=null;evaluateManual(session);}});
 manualField.addEventListener('keydown',event=>{if(event.key==='Enter')event.preventDefault();});
 manualOpen.addEventListener('click',openManual);manualAccept.addEventListener('click',()=>{void acceptManual();});retrySearch.addEventListener('click',retryLookup);
 dialog.append(closeButton,title,loading,linkInstruction,adLink,primaryControls,output,status,candidatePanel,sourcePanel,manualPanel,automaticDetails);document.body.append(dialog);
 function clearLink(){adLink.hidden=true;adLink.removeAttribute('href');adLink.textContent='';linkInstruction.hidden=true;primaryControls.hidden=true;primaryControls.replaceChildren();}
 function clearObservations(view){view.observationRows.textContent='';view.observations.hidden=true;view.observations.open=false;view.observationSummary.textContent='사이트별 확인 조건';}
 function clearSimpleView(view){view.element.hidden=true;for(const field of Object.values(view.fields))field.textContent='';view.searches.textContent='';view.searches.hidden=true;view.candidates.textContent='';view.candidates.hidden=true;view.sourceLinks.textContent='';view.sourceLinks.hidden=true;view.checks.textContent='';view.checks.hidden=true;view.sources.textContent='';view.sources.hidden=true;clearObservations(view);}
 function clearSimpleProbe(){const job=simpleJob;simpleJob=null;if(job){job.controller.abort();clearTimeout(job.timeout);}originalCopyJob=null;originalCopy.hidden=true;originalCopy.disabled=false;originalCopyStatus.textContent='';simpleCheck.hidden=true;simpleCheck.disabled=false;simpleCheck.textContent='검색 상세 점검';clearSimpleView(originalView);clearSimpleView(simpleView);if(session)session.simpleEligible=false;}
 function clearDiagnostics(){clearSimpleProbe();diagnostics.hidden=true;automaticDetails.hidden=true;automaticDetails.open=false;automaticSummary.hidden=true;candidatePanel.hidden=true;candidateLinks.textContent='';sourcePanel.hidden=true;sourceRows.textContent='';for(const field of Object.values(diagnosticFields))field.textContent='';}
 // Codes identify observed execution stages, not a third-party outage. Never
 // display arbitrary exception text, provider bodies, credentials or car data.
 const serverStages={request:'요청 형식 확인',auth:'로그인 확인',membership:'상사·권한 확인',lookup:'외부 광고 조회',verification:'조회 결과 검증',complete:'조회 완료'};
 function responseDiagnostics(response){const requestId=response.headers.get('X-Snote-Request-Id'),stage=response.headers.get('X-Snote-Lookup-Stage'),text=response.headers.get('X-Snote-Duration-Ms'),durationMs=Number(text);return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId||'')&&Object.hasOwn(serverStages,stage)&&/^\d{1,9}$/.test(text||'')&&Number.isSafeInteger(durationMs)?{requestId,stage,durationMs}:null;}
 function responseMetadata(response){
  const mime=(response.headers.get('Content-Type')||'').slice(0,256).split(';',1)[0].trim().toLowerCase(),ray=response.headers.get('CF-Ray')||'',release=document.documentElement?.dataset.snoteRelease||'';
  return{type:mime==='application/json'?'json':mime==='text/html'||mime==='application/xhtml+xml'?'html':/^text\/[a-z0-9.+-]+$/.test(mime)?'text':'other',rayId:/^[0-9a-f]{16}(?:-[a-z]{3})?$/i.test(ray)?ray.toLowerCase():null,observedAt:new Date().toISOString(),release:/^\d{1,3}\.\d{1,3}$/.test(release)?release:null};
 }
 function cloudflareResponse(data,response){return data?.cloudflare_error===true&&data.error_category==='origin'&&Number.isInteger(data.error_code)&&data.error_code>=100&&data.error_code<=599&&Number.isInteger(response.status)&&response.status>=400&&response.status<=599?{code:data.error_code,category:'origin'}:null;}
 function diagnosticText(value){return value?'\n요청 ID: '+value.requestId+'\n확인 단계: '+serverStages[value.stage]+' · 소요 시간: '+(value.durationMs/1000).toFixed(2)+'초':'';}
 const diagnosticCodes={
  NOT_FOUND:['search','광고 검색 결과','검색 응답에서 광고 페이지를 찾지 못했습니다.',true],
  SEARCH_NOT_CONFIGURED:['snote','검색 서비스 설정','차량번호 검색 서비스의 서버 설정을 확인해야 합니다.',true],
  SEARCH_AUTH_FAILED:['search','검색 서비스 인증','차량번호 검색 서비스에서 인증 거절 응답을 받았습니다.',true],
  SEARCH_RATE_LIMITED:['search','검색 서비스 요청','차량번호 검색 서비스에서 요청 제한 응답을 받았습니다.',true],
  SEARCH_UNAVAILABLE:['search','검색 서비스 응답','차량번호 검색 서비스의 응답을 확인하지 못했습니다.'],
  SEARCH_NO_CANDIDATE:['search','광고 ID 후보 확인','차량번호 검색 결과에서 확인할 광고 ID 후보를 얻지 못했습니다.'],
  ENCAR_ACCESS_BLOCKED:['encar','엔카 원본 정보 조회','엔카 원본 정보 조회에서 접근 제한 응답을 확인했습니다.',true],
  ENCAR_RATE_LIMITED:['encar','엔카 원본 정보 요청','엔카 원본 정보 조회에서 요청 제한 응답을 확인했습니다.',true],
  ENCAR_UNAVAILABLE:['encar','엔카 원본 정보 응답','엔카 원본 차량 정보의 응답을 확인하지 못했습니다.'],
  ENCAR_ID_UNVERIFIED:['overseas','차량번호·광고 ID 대조','선정 해외 매물 원문에서 전체 차량번호와 엔카 광고 ID를 대조하지 못했습니다.'],
  ENCAR_AMBIGUOUS:['overseas','일치 광고 확인','같은 차량번호에 연결된 광고 ID가 여러 개여서 하나로 확정하지 못했습니다.'],
  CLOUDFLARE_ERROR:['cloudflare_response','Cloudflare 서버 응답','Cloudflare의 구조화된 오류 응답을 받았습니다. 실제 장애 원인은 별도 확인이 필요합니다.'],
  INVALID_PLATE:['snote','차량번호 형식 확인','현재 차량번호의 형식을 다시 확인해야 합니다.',true],
  GLOAR_INPUT_UNCONFIRMED:['gloar','차량번호 입력값 확인','GLOAR 검색창의 차량번호 입력값을 확인하지 못했습니다.'],
  GLOAR_INPUT_MISSING:['gloar','검색창 확인','GLOAR 화면에서 검색창을 찾지 못했습니다.'],
  GLOAR_INPUT_UNAVAILABLE:['gloar','검색창 준비','GLOAR 검색창을 사용할 수 없는 상태입니다.'],
  GLOAR_FOCUS_FAILED:['gloar','검색창 선택','GLOAR 검색창을 선택하지 못했습니다.'],
  GLOAR_ENTER_FAILED:['gloar','검색 실행','GLOAR 화면에서 검색 실행을 완료하지 못했습니다.'],
  GLOAR_ACCESS_BLOCKED:['gloar','검색 화면 접근','GLOAR 화면에서 접근 제한 안내를 확인했습니다.',true],
  GLOAR_NAVIGATION_BLOCKED:['gloar','검색 결과 주소 확인','검색 결과의 이동 주소를 검증하지 못했습니다.'],
  GLOAR_SEARCH_UNCONFIRMED:['gloar','검색 결과 확인','검색 결과가 갱신됐는지 확인하지 못했습니다.'],
  GLOAR_ID_UNVERIFIED:['gloar','원본 엔카 ID 확인','검색 결과에서 원본 엔카 광고 ID를 확인하지 못했습니다.'],
  GLOAR_AMBIGUOUS:['gloar','원본 엔카 ID 확인','확인된 광고 ID가 여러 개여서 하나로 확정하지 못했습니다.'],
  GLOAR_UNAVAILABLE:['gloar','검색 화면 응답 확인','GLOAR 검색 화면의 응답을 확인하지 못했습니다.'],
  GLOAR_PAGE_UNAVAILABLE:['gloar','검색 화면 접속','GLOAR 검색 화면 접속을 완료하지 못했습니다.'],
  GLOAR_NO_NAVIGATION:['gloar','검색 결과 이동','검색 결과 화면으로 이동했는지 확인하지 못했습니다.'],
  UPSTREAM_RATE_LIMITED:['cloudflare','브라우저 요청 제한','Cloudflare에서 요청 제한 응답을 받았습니다.',true],
  BROWSER_DAILY_LIMIT:['cloudflare','브라우저 하루 사용 한도','Cloudflare 응답에서 하루 사용 한도 도달을 확인했습니다.',true],
  BROWSER_AUTH_FAILED:['cloudflare','브라우저 인증','Cloudflare에서 브라우저 인증 거절 응답을 받았습니다.',true],
  BROWSER_BUSY:['cloudflare','브라우저 접속','Cloudflare에서 브라우저 사용 중 응답을 받았습니다.',true],
  BROWSER_UNAVAILABLE:['cloudflare','브라우저 연결·실행','검색 브라우저 연결 또는 실행을 완료하지 못했습니다.'],
  LOOKUP_NOT_CONFIGURED:['snote','검색 서버 설정','S-NOTE의 검색 브라우저 설정을 확인해야 합니다.',true],
  AUTH_REQUIRED:['snote','로그인 확인','현재 로그인 정보가 필요합니다.',true],
  AUTH_FAILED:['snote','로그인 확인','현재 로그인 정보를 다시 확인해야 합니다.',true],
  AUTH_UNAVAILABLE:['snote','로그인·권한 확인','로그인 확인 단계의 설정 또는 응답을 확인하지 못했습니다.'],
  STAFF_REQUIRED:['snote','사용 권한 확인','현재 계정의 사용 권한을 확인해야 합니다.',true],
  INVALID_REQUEST:['snote','요청 확인','차량번호 또는 검색 요청 형식을 확인해야 합니다.',true],
  UNAUTHORIZED:['snote','요청 인증','S-NOTE에서 요청 인증을 확인하지 못했습니다.',true],
  FORBIDDEN:['snote','요청 접근 확인','S-NOTE에서 허용되지 않은 요청으로 처리했습니다.',true],
  RATE_LIMITED:['snote','요청 확인','S-NOTE 응답에서 요청 제한을 확인했습니다.',true],
  INVALID_RESPONSE:['unknown','검색 응답 검증','검색 응답의 형식 또는 차량·광고 정보가 올바른지 확인하지 못했습니다.'],
  RESPONSE_UNREADABLE:['unknown','S-NOTE 응답 읽기','검색 서버의 응답 내용을 읽지 못했습니다.'],
  NETWORK_ERROR:['unknown','S-NOTE 서버 연결','브라우저에서 검색 서버의 응답을 받지 못했습니다.'],
  REQUEST_TIMEOUT:['unknown','검색 처리 시간','검색 처리 중 제한 시간을 초과했습니다.'],
  REQUEST_ABORTED:['unknown','검색 요청 종료','검색 요청이 종료됐습니다.'],
  HTTP_UNAVAILABLE:['unknown','S-NOTE 서버 응답','서버 오류 응답을 받아 조회를 완료하지 못했습니다. 매물 없음으로 처리하지 않았습니다.'],
  PROVIDERS_UNAVAILABLE:['unknown','검색 처리','검색 처리 중 확인되지 않은 오류가 발생했습니다.'],
  PROVIDER_UNSUPPORTED:['unknown','검색 화면 검증','검색 화면 또는 주소를 검증하지 못했습니다.']
 };
 function showDiagnostics(code,s){
  clearDiagnostics();
  const known=Object.prototype.hasOwnProperty.call(diagnosticCodes,code),safeCode=known?code:'UNKNOWN_ERROR';
  const info=known?diagnosticCodes[code]:s.phase==='session'?['snote','로그인 정보 확인','로그인 정보를 준비하는 단계에서 오류가 발생했습니다.']:['unknown','검색 처리','오류 원인을 확정할 수 없습니다.'];
  const source={snote:'S-NOTE 서버·인증',search:'선정 해외 매물 검색',overseas:'선정 해외 매물 원문',encar:'엔카 원본 차량 정보',cloudflare:'Cloudflare 연결 구간',cloudflare_response:'Cloudflare 오류 응답',gloar:'GLOAR 검색 화면',unknown:'확인되지 않음'}[info[0]];
  diagnosticFields.source.textContent='오류 구간: '+source;diagnosticFields.stage.textContent='확인 단계: '+info[1];diagnosticFields.detail.textContent=info[2];diagnosticFields.code.textContent='오류 코드: '+safeCode;
  diagnosticFields.http.textContent='S-NOTE 응답: '+(Number.isInteger(s.httpStatus)&&s.httpStatus>=100&&s.httpStatus<=599?'HTTP '+s.httpStatus:'HTTP 응답 없음');
  if(s.diagnostic){diagnosticFields.request.textContent='요청 ID: '+s.diagnostic.requestId;diagnosticFields.stage.textContent='확인 단계: '+serverStages[s.diagnostic.stage];diagnosticFields.duration.textContent='소요 시간: '+(s.diagnostic.durationMs/1000).toFixed(2)+'초';}
  if(s.response){diagnosticFields.type.textContent='응답 형식: '+{json:'JSON',html:'HTML',text:'텍스트',other:'기타'}[s.response.type];diagnosticFields.observed.textContent='확인 시각: '+s.response.observedAt;if(s.response.rayId)diagnosticFields.ray.textContent='CF-Ray: '+s.response.rayId;if(s.response.release)diagnosticFields.release.textContent='앱 버전: '+s.response.release;}
  if(s.cloudflare)diagnosticFields.cloudflare.textContent='Cloudflare 응답 코드: '+s.cloudflare.code+' · 분류: 원본 연결 (origin)';
  diagnosticFields.note.textContent=info[3]?'해당 처리 결과를 확인했습니다.':'해당 구간에서 중단됐으며, 서버 장애 여부는 확인되지 않았습니다.';
  diagnostics.hidden=false;automaticDetails.hidden=false;automaticDetails.open=false;automaticSummary.hidden=false;s.simpleEligible=true;simpleCheck.hidden=false;
  if(s.sameRunReport){originalView.element.hidden=false;renderSimpleReport(s.sameRunReport,{httpStatus:s.httpStatus,label:'처음 조회 결과'},originalView);originalCopy.hidden=false;simpleCheck.textContent='다시 점검';}
 }
 const candidateFailureCodes=new Set(['SEARCH_AUTH_FAILED','SEARCH_UNAVAILABLE','SEARCH_RATE_LIMITED','ENCAR_ID_UNVERIFIED','ENCAR_AMBIGUOUS']);
 const sourceLinkFailureCodes=new Set([...candidateFailureCodes,'SEARCH_NO_CANDIDATE']);
 function validatedSenatSourceUrl(value){
  if(typeof value!=='string'||value.length>2048||/[\u0000-\u001f\u007f-\u009f\\]/.test(value)||/%(?![0-9a-f]{2})/i.test(value))return null;
  const authority=value.match(/^https?:\/\/([^/?#]*)/i)?.[1];if(!authority||!['senatcars.ru','www.senatcars.ru'].includes(authority.toLowerCase()))return null;
  try{const url=new URL(value);if(!['http:','https:'].includes(url.protocol)||!['senatcars.ru','www.senatcars.ru'].includes(url.hostname)||url.username||url.password||url.port||url.href.length>2048||/[^\x21-\x7e]/.test(url.href))return null;const sensitive=new Set(['token','access_token','refresh_token','api_key','apikey','secret','api_secret','authorization','password','jwt','session','sessionid','signature','sig']);for(const key of url.searchParams.keys())if(sensitive.has(key.toLowerCase()))return null;return url.href;}catch{return null;}
 }
 function showCandidateLinks(s,code){
  const candidates=s.sameRunReport?.candidates?.filter(candidate=>!rejectedIds(s.context).includes(candidate.id));if(!candidateFailureCodes.has(code)||!live(s)||!candidates?.length)return false;
  candidateLinks.replaceChildren();s.offeredIds=new Set(candidates.map(candidate=>candidate.id));
  for(const candidate of candidates){const row=document.createElement('div');row.className='snote-encar-candidate-row';row.dataset.encarFeedbackRow=candidate.id;const link=document.createElement('a');link.dataset.encarCandidateLink=candidate.id;link.href=adURL(candidate.id);link.textContent=adURL(candidate.id);link.target='_blank';link.rel='noopener noreferrer';link.addEventListener('click',event=>{if(!live(s)||candidatePanel.hidden||rejectedIds(s.context).includes(candidate.id)||link.getAttribute('href')!==adURL(candidate.id)||!s.sameRunReport?.candidates.some(value=>value.id===candidate.id&&value.source===candidate.source))event.preventDefault();});const controls=document.createElement('div');controls.className='snote-encar-feedback-actions';row.append(link,controls);feedbackControls(s,candidate.id,controls);candidateLinks.append(row);}
  candidatePanel.hidden=false;automaticDetails.open=false;automaticSummary.hidden=false;status.textContent='';return true;
 }
 function canFeedback(context){try{return current(context)&&(typeof bridge()?.canWriteFeedback==='function'?bridge().canWriteFeedback(context)===true:writable(context));}catch{return false;}}
 function feedbackControls(s,id,host){
  for(const [accept,label]of [[true,'맞습니다.'],[false,'다릅니다']]){const button=document.createElement('button');button.type='button';button.className=accept?'snote-encar-feedback-accept':'snote-encar-feedback-reject';button.dataset[accept?'encarAccept':'encarReject']=id;button.textContent=label;button.disabled=!canFeedback(s.context);if(button.disabled)button.title='담당 딜러 또는 관리자만 광고 링크를 저장·제외할 수 있습니다.';button.onclick=()=>{if(host.isConnected&&dialog.contains(host))void giveFeedback(s,id,accept);};host.append(button);}
 }
 function feedbackButtons(s){for(const button of dialog.querySelectorAll('[data-encar-accept],[data-encar-reject]'))button.disabled=!!s.feedbackBusy||!canFeedback(s.context);renderManual(s);}
 function showAdvertisement(s,id,{confirmed=false}={}){
  if(!live(s)||rejectedIds(s.context).includes(id))return false;clearLink();clearDiagnostics();s.offeredIds=new Set([id]);title.textContent='차량 광고 검색';output.value=id;output.textContent='';output.hidden=true;linkInstruction.hidden=confirmed;adLink.href=adURL(id);adLink.textContent=adURL(id);adLink.hidden=false;primaryControls.hidden=confirmed;if(!confirmed)feedbackControls(s,id,primaryControls);status.textContent='';return true;
 }
 async function giveFeedback(s,id,accept){
  if(!live(s)||s.feedbackBusy||!s.offeredIds?.has(id)||!canFeedback(s.context))return;
  s.feedbackBusy=true;feedbackButtons(s);dialog.setAttribute('aria-busy','true');status.textContent=accept?'광고 링크를 저장하고 있습니다.':'광고를 제외하고 있습니다.';
  try{
   const result=accept?await bridge().saveLink(s.context,{id,plate:s.context.plate,provider:s.foundProvider==='encar'&&s.foundId===id?'encar':'overseas',confirmed:true}):await bridge().rejectLink(s.context,{id,plate:s.context.plate});
   if(!live(s))return;
   if(result?.saved!==true||(accept?saved(s.context)?.id!==id:!Array.isArray(result.excludedIds)||!result.excludedIds.includes(id)||!rejectedIds(s.context).includes(id)))throw Error('UNCONFIRMED_FEEDBACK');
   if(accept){showAdvertisement(s,id,{confirmed:true});status.textContent='광고 링크를 저장했습니다.';if(s.context.entry==='detail')void refreshPrice(s.context);}
   else{s.offeredIds.delete(id);for(const row of candidateLinks.querySelectorAll('[data-encar-feedback-row]'))if(row.dataset.encarFeedbackRow===id)row.remove();if(!candidateLinks.children.length)candidatePanel.hidden=true;if(adLink.getAttribute('href')===adURL(id))clearLink();status.textContent='이 광고를 제외했습니다. 다음 검색부터 다시 표시하지 않습니다.';}
   sync();
  }catch(error){if(live(s))status.textContent=error?.userMessage||writeFailure(error?.code,true);}
  finally{if(live(s)){s.feedbackBusy=false;dialog.removeAttribute('aria-busy');feedbackButtons(s);}}
 }
 function showSourceLinks(s,code){
  const links=s.sameRunReport?.sourceLinks;if(!sourceLinkFailureCodes.has(code)||!live(s)||!links?.length)return false;
  for(const value of links){const row=document.createElement('div');row.className='snote-encar-candidate-row';const label=document.createElement('p');label.textContent='Senat Cars · 원문 페이지';const link=document.createElement('a');link.dataset.encarSourceLink='';link.href=value.url;link.textContent=value.url;link.target='_blank';link.rel='noopener noreferrer';link.addEventListener('click',event=>{if(!live(s)||sourcePanel.hidden||!sourceRows.contains(link)||link.getAttribute('href')!==value.url||!s.sameRunReport?.sourceLinks.some(item=>item.url===value.url))event.preventDefault();});row.append(label,link);sourceRows.append(row);}
  sourcePanel.hidden=false;automaticDetails.open=false;automaticSummary.hidden=false;status.textContent='';return true;
 }
 function busy(active){loading.hidden=!active;if(active)dialog.setAttribute('aria-busy','true');else dialog.removeAttribute('aria-busy');}
 function close(){const active=session;session=null;++sequence;if(active){active.controller.abort();clearTimeout(active.timeout);}if(dialog.open)dialog.close();busy(false);title.textContent='차량 광고 검색';output.value='';output.textContent='';output.hidden=true;clearLink();clearDiagnostics();clearManual();status.textContent='';sync();queueMicrotask(resumeComparison);}
 function live(s){return session===s&&dialog.open&&bridge()?.current(s.context)===true;}
 async function abortable(signal,operation){
  if(signal.aborted)throw Error('ABORTED');
  let abort;const interrupted=new Promise((resolve,reject)=>{abort=()=>reject(Error('ABORTED'));signal.addEventListener('abort',abort,{once:true});});
  try{return await Promise.race([Promise.resolve().then(()=>{if(signal.aborted)throw Error('ABORTED');return operation();}),interrupted]);}finally{signal.removeEventListener('abort',abort);}
 }
 async function json(response,signal){if(!/application\/json/i.test(response.headers.get('Content-Type')||''))throw Error('INVALID_RESPONSE');const reader=response.body?.getReader();if(!reader)throw Error('INVALID_RESPONSE');let size=0;const chunks=[];try{for(;;){const{done,value}=await abortable(signal,()=>reader.read());if(done)break;size+=value.byteLength;if(size>16384)throw Error('INVALID_RESPONSE');chunks.push(value);}}catch(e){try{void Promise.resolve(reader.cancel()).catch(()=>{});}catch{}throw e;}finally{reader.releaseLock();}const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.byteLength;}return JSON.parse(new TextDecoder().decode(bytes));}
 const simpleStages={configuration:'검색 서비스 설정',search:'선정 해외 매물 검색',verification:'매물 원문 확인',complete:'점검 완료'};
 const simpleCodes={FOUND:'매물 원문의 차량번호와 엔카 광고 ID를 확인했습니다.',INVALID_PLATE:'차량번호 형식을 확인해야 합니다.',SEARCH_NOT_CONFIGURED:'기존 검색 서비스 키가 설정되지 않았습니다.',SEARCH_AUTH_FAILED:'검색 서비스에서 인증을 거절했습니다.',SEARCH_RATE_LIMITED:'검색 서비스에서 요청 제한을 확인했습니다.',SEARCH_UNAVAILABLE:'검색 서비스의 응답을 확인하지 못했습니다.',SEARCH_NO_CANDIDATE:'선정 해외 사이트에서 확인할 광고 ID 후보를 얻지 못했습니다.',ENCAR_ACCESS_BLOCKED:'엔카 원본 화면에서 접근 제한을 확인했습니다.',ENCAR_RATE_LIMITED:'엔카 원본 조회에서 요청 제한을 확인했습니다.',ENCAR_UNAVAILABLE:'엔카 원본 화면의 응답을 확인하지 못했습니다.',ENCAR_ID_UNVERIFIED:'선정 해외 매물의 차량번호와 엔카 광고 ID를 확인하지 못했습니다.',ENCAR_AMBIGUOUS:'같은 차량번호에 연결된 광고 ID가 여러 개여서 하나로 확정하지 못했습니다.',REQUEST_ABORTED:'점검 요청이 종료됐습니다.',REQUEST_TIMEOUT:'점검 제한 시간이 초과됐습니다.',REPORT_UNAVAILABLE:'점검 결과를 정리하지 못했습니다. 다시 확인해 주세요.'};
 const simpleCountLimits={searchRequests:9,searchResults:27,candidateIds:6,nativeRequests:6,verifiedIds:6};
 const simpleCheckCodes={FOUND:'일치 확인',ENCAR_ID_MISMATCH:'광고 ID 불일치',ENCAR_PLATE_MISMATCH:'차량번호 불일치',ENCAR_DUMMY:'대체 매물',ENCAR_NOT_ADVERTISING:'광고 중 아님',ENCAR_STATUS_UNVERIFIED:'광고 상태 미확인',ENCAR_STATE_MISSING:'차량 정보 미발견',ENCAR_ACCESS_BLOCKED:'접근 제한',ENCAR_RATE_LIMITED:'요청 제한',ENCAR_UNAVAILABLE:'응답 미확인'};
 const simpleCheckShapes={overseas_page:'해외 매물 원문',official_json:'엔카 공식 정보',official_page:'엔카 공식 원문',preloaded:'기존 차량 정보',next_data:'신규 차량 정보',missing:'미발견'};
 const simpleSourceNames={trust:'Trust Encar',senat:'Senat Cars',autopotok:'Autopotok',alokar:'Alokar Cars',makina:'Makina Korea',vostok:'VostokDrive',tlv:'TLV Auto',pro100:'Pro100 Korea',family:'Family Motors',region:'Region Auto',ngt:'NGT Auto',auvan:'Auvan',luxury:'Luxury Cars Kosova',umex:'UMEX',dkauto:'DKAuto'};
 const simpleSearchOutcomes={complete:'조회 완료',timeout:'시간 초과',network_error:'연결 실패',http_error:'HTTP 오류',invalid_response:'응답 형식 오류',aborted:'조회 취소'};
 const simpleSourceLimits={pages:27,rawPages:27,plateMatchedPages:27,explicitIdPages:27,photoIdPages:27,extractedPages:5,failedExtractPages:5};
 const simpleObservationPlates={missing:'없음',target:'일치',other:'다름',multiple:'여러 번호'};
 const simpleObservationOrigins={encar:'엔카',other:'기타',missing:'없음',conflicting:'혼재'};
 const simpleObservationReasons={no_body:'본문 없음',raw_plate_conflict:'본문 차량번호 충돌',indexed_plate_missing:'검색 결과에 차량번호 없음',indexed_field_unmatched:'차량번호 항목 확인 안 됨',origin_missing:'엔카 출처 확인 안 됨',origin_conflict:'출처 정보 충돌',gallery_missing:'사진 정보 없음',id_missing:'광고 ID 확인 안 됨',matched:'차량번호·ID 단서 확인',page_conflict:'같은 매물의 정보 충돌'};
 const simpleObservationFlags=['indexedFieldMatched','publisherIdHint','imageArrayPresent','ciImagesPresent','multiViewPresent','indexedStandaloneMatched','rawContentPresent','indexedContentPresent'];
 function simpleReport(data){
  const record=value=>!!value&&typeof value==='object'&&!Array.isArray(value),keys=(value,allowed)=>Object.keys(value).every(key=>allowed.includes(key));
  if(!record(data)||!keys(data,['ok','status','report'])||data.ok!==true||data.status!=='diagnostic'||!record(data.report))return null;
  const report=data.report;if(!keys(report,['code','stage','counts','upstreamStatus','id','checks','sources','observations','searches','candidates','sourceLinks'])||typeof report.code!=='string'||typeof report.stage!=='string'||!Object.hasOwn(simpleCodes,report.code)||!Object.hasOwn(simpleStages,report.stage)||!record(report.counts))return null;
  if(Object.keys(report.counts).length!==5||!keys(report.counts,Object.keys(simpleCountLimits)))return null;
  for(const [name,maximum]of Object.entries(simpleCountLimits))if(!Number.isSafeInteger(report.counts[name])||report.counts[name]<0||report.counts[name]>maximum)return null;
  if(report.counts.verifiedIds>report.counts.nativeRequests||report.counts.nativeRequests>report.counts.candidateIds)return null;
  if(Object.hasOwn(report,'upstreamStatus')&&(!Number.isInteger(report.upstreamStatus)||report.upstreamStatus<100||report.upstreamStatus>599))return null;
  if(report.code==='FOUND'){if(report.stage!=='complete'||typeof report.id!=='string'||!ID.test(report.id)||report.counts.verifiedIds!==1||report.counts.nativeRequests<1)return null;}
  else if(Object.hasOwn(report,'id'))return null;
  if((report.code==='INVALID_PLATE'||report.code==='SEARCH_NOT_CONFIGURED')&&report.stage!=='configuration'||report.code.startsWith('SEARCH_')&&report.code!=='SEARCH_NOT_CONFIGURED'&&!(report.stage==='search'||report.stage==='verification'&&['SEARCH_UNAVAILABLE','SEARCH_AUTH_FAILED','SEARCH_RATE_LIMITED'].includes(report.code))||report.code.startsWith('ENCAR_')&&report.stage!=='verification')return null;
  const checks=[];
  if(Object.hasOwn(report,'checks')){
   if(!Array.isArray(report.checks)||report.checks.length>6||report.checks.length>report.counts.nativeRequests)return null;
   const seen=new Set();
   for(const value of report.checks){
    if(!record(value))return null;const{id,code,stateShape,preloadedMarker,nextDataMarker,upstreamStatus}=value;
    if(typeof id!=='string'||!ID.test(id)||seen.has(id)||typeof code!=='string'||!Object.hasOwn(simpleCheckCodes,code)||typeof stateShape!=='string'||!Object.hasOwn(simpleCheckShapes,stateShape)||typeof preloadedMarker!=='boolean'||typeof nextDataMarker!=='boolean')return null;
    if(['overseas_page','official_json','official_page'].includes(stateShape)&&(preloadedMarker||nextDataMarker)||stateShape==='preloaded'&&!preloadedMarker||stateShape==='next_data'&&!nextDataMarker||code==='FOUND'&&!['overseas_page','official_json','official_page','preloaded'].includes(stateShape))return null;
    const check={id,code,stateShape,preloadedMarker,nextDataMarker};
    if(Object.hasOwn(value,'upstreamStatus')){if(!Number.isInteger(upstreamStatus)||upstreamStatus<100||upstreamStatus>599)return null;check.upstreamStatus=upstreamStatus;}
    seen.add(id);checks.push(check);
   }
   const matched=checks.filter(value=>value.code==='FOUND');if(matched.length!==report.counts.verifiedIds||report.code==='FOUND'&&matched[0]?.id!==report.id)return null;
  }
  const overseas=checks.length>0&&checks.every(value=>['overseas_page','official_page'].includes(value.stateShape));
  if(report.code==='ENCAR_AMBIGUOUS'&&report.counts.verifiedIds<2&&!(overseas&&report.counts.candidateIds>=2&&report.counts.verifiedIds===0))return null;
  const sourceLinks=[];
  if(Object.hasOwn(report,'sourceLinks')){
   if(!Array.isArray(report.sourceLinks)||report.sourceLinks.length>3||report.sourceLinks.length>report.counts.searchResults)return null;
   const seen=new Set();
   for(const value of report.sourceLinks){if(!record(value)||value.source!=='senat')return null;const url=validatedSenatSourceUrl(value.url);if(!url||seen.has(url))return null;seen.add(url);sourceLinks.push({source:'senat',url});}
  }
  const candidates=[];
  if(Object.hasOwn(report,'candidates')){
   if(!Array.isArray(report.candidates)||report.candidates.length>6)return null;
   const seen=new Set();
   for(const value of report.candidates){if(!record(value)||typeof value.id!=='string'||!ID.test(value.id)||seen.has(value.id)||typeof value.source!=='string'||!Object.hasOwn(simpleSourceNames,value.source))return null;seen.add(value.id);candidates.push({id:value.id,source:value.source});}
   if(candidates.length>report.counts.candidateIds)return null;
  }
  const searches=[];
  if(Object.hasOwn(report,'searches')){
   if(!Array.isArray(report.searches)||report.searches.length>Object.keys(simpleSourceNames).length)return null;
   const seen=new Set();
   for(const value of report.searches){
    if(!record(value)||typeof value.source!=='string'||!Object.hasOwn(simpleSourceNames,value.source)||seen.has(value.source)||typeof value.outcome!=='string'||!Object.hasOwn(simpleSearchOutcomes,value.outcome)||!Number.isSafeInteger(value.results)||value.results<0||value.results>9||value.outcome!=='complete'&&value.results!==0||!Number.isSafeInteger(value.elapsedMs)||value.elapsedMs<0||value.elapsedMs>45000)return null;
    const item={source:value.source,outcome:value.outcome,results:value.results,elapsedMs:value.elapsedMs};
    if(Object.hasOwn(value,'upstreamStatus')){if(!Number.isInteger(value.upstreamStatus)||value.upstreamStatus<100||value.upstreamStatus>599||value.outcome==='complete'&&(value.upstreamStatus<200||value.upstreamStatus>299))return null;item.upstreamStatus=value.upstreamStatus;}
    seen.add(item.source);searches.push(item);
   }
  }
  const sources=[];
  if(Object.hasOwn(report,'sources')){
   if(!Array.isArray(report.sources)||report.sources.length>Object.keys(simpleSourceNames).length)return null;
   const seen=new Set();
   for(const value of report.sources){
    if(!record(value)||typeof value.source!=='string'||!Object.hasOwn(simpleSourceNames,value.source)||seen.has(value.source))return null;
    const item={source:value.source};
    for(const [name,maximum]of Object.entries(simpleSourceLimits)){const count=value[name];if(!Number.isSafeInteger(count)||count<0||count>maximum)return null;item[name]=count;}
    seen.add(item.source);sources.push(item);
   }
  }
  const observations=[];
  if(Object.hasOwn(report,'observations')){
   if(!Array.isArray(report.observations)||report.observations.length>32)return null;
   for(const value of report.observations){
    if(!record(value)||typeof value.source!=='string'||!Object.hasOwn(simpleSourceNames,value.source)||!Number.isSafeInteger(value.pageIndex)||value.pageIndex<0||value.pageIndex>26||!['search','extract'].includes(value.phase)||typeof value.rawPlate!=='string'||!Object.hasOwn(simpleObservationPlates,value.rawPlate)||typeof value.indexedPlate!=='string'||!Object.hasOwn(simpleObservationPlates,value.indexedPlate)||typeof value.origin!=='string'||!Object.hasOwn(simpleObservationOrigins,value.origin)||typeof value.reason!=='string'||!Object.hasOwn(simpleObservationReasons,value.reason))return null;
    const item={source:value.source,pageIndex:value.pageIndex,phase:value.phase,rawPlate:value.rawPlate,indexedPlate:value.indexedPlate,origin:value.origin,reason:value.reason};
    for(const field of simpleObservationFlags){if(typeof value[field]!=='boolean')return null;item[field]=value[field];}
    if(Object.hasOwn(value,'urlId')){if(!Object.hasOwn(simpleSourceNames,item.source)||typeof value.urlId!=='string'||!ID.test(value.urlId))return null;item.urlId=value.urlId;}
    observations.push(item);
   }
  }
  return {...report,checks,sources,observations,searches,candidates,sourceLinks};
 }
 function simpleLive(job){return simpleJob===job&&!job.controller.signal.aborted&&live(job.session)&&job.session.simpleEligible&&!diagnostics.hidden;}
 function simpleHTTP(job){return '점검 응답: '+(Number.isInteger(job.httpStatus)&&job.httpStatus>=100&&job.httpStatus<=599?'HTTP '+job.httpStatus:'HTTP 응답 없음');}
 function renderSimpleReport(report,job,view=simpleView){
  const{fields:simpleFields,checks:simpleChecks,sources:simpleSources,observations:simpleObservations,observationSummary:simpleObservationSummary,observationRows:simpleObservationRows}=view;
  const count=report.counts;simpleFields.stage.textContent=(job.reportLabel||job.label||'검색 상세 점검')+' · 확인 단계: '+simpleStages[report.stage];simpleFields.detail.textContent=simpleCodes[report.code];simpleFields.code.textContent='점검 코드: '+report.code;
  simpleFields.counts.textContent='검색 요청: '+count.searchRequests+'회 · 검색 결과: '+count.searchResults+'건';simpleFields.verification.textContent='광고 ID 후보: '+count.candidateIds+'개 · 후보 확인: '+count.nativeRequests+'개 · 일치 확인: '+count.verifiedIds+'개';simpleFields.http.textContent=simpleHTTP(job)+(Object.hasOwn(report,'upstreamStatus')?' · 외부 응답: HTTP '+report.upstreamStatus:'');
  simpleFields.id.textContent=report.code==='FOUND'?'점검에서 확인한 광고 ID: '+report.id:'';simpleFields.note.textContent='점검 결과이며 차량에 저장하지 않았습니다.';
  view.candidates.textContent='';view.candidates.hidden=!report.candidates.length;
  for(const candidate of report.candidates){const line=document.createElement('p');line.dataset.encarSimpleCandidateRow='';line.textContent='광고 후보 ID '+candidate.id+' · 출처: '+simpleSourceNames[candidate.source]+' · 차량 확인 필요';if(candidateFailureCodes.has(report.code)){const s=session,link=document.createElement('a');link.dataset.encarReportCandidateLink=candidate.id;link.href=adURL(candidate.id);link.textContent='엔카 광고 열기';link.target='_blank';link.rel='noopener noreferrer';link.addEventListener('click',event=>{if(!s||!live(s)||view.element.hidden||!view.element.contains(link)||link.getAttribute('href')!==adURL(candidate.id))event.preventDefault();});line.append(' · ',link);}view.candidates.append(line);}
  const sourceLinks=sourceLinkFailureCodes.has(report.code)?report.sourceLinks:[];view.sourceLinks.textContent='';view.sourceLinks.hidden=!sourceLinks.length;
  for(const value of sourceLinks){const line=document.createElement('p');line.dataset.encarSimpleSourceLinkRow='';line.textContent='Senat Cars · 차량 일치 미확인 · ';const s=session,link=document.createElement('a');link.dataset.encarReportSourceLink='';link.href=value.url;link.textContent=value.url;link.target='_blank';link.rel='noopener noreferrer';link.addEventListener('click',event=>{if(!s||!live(s)||view.element.hidden||!view.element.contains(link)||link.getAttribute('href')!==value.url)event.preventDefault();});line.append(link);view.sourceLinks.append(line);}
  view.searches.textContent='';view.searches.hidden=!report.searches.length;
  if(report.searches.some(search=>search.outcome!=='complete')){const warning=document.createElement('p');warning.dataset.encarSimpleSearchStatus='';warning.textContent='일부 사이트 조회 실패 · 완료된 조회 결과만 반영했습니다.';view.searches.append(warning);}
  for(const search of report.searches){const line=document.createElement('p');line.dataset.encarSimpleSearchRow=search.source;line.textContent=simpleSourceNames[search.source]+' · '+simpleSearchOutcomes[search.outcome]+' · 소요 '+(search.elapsedMs/1000).toFixed(2)+'초 · 결과 '+search.results+'건'+(Object.hasOwn(search,'upstreamStatus')?' · HTTP '+search.upstreamStatus:'');view.searches.append(line);}
  simpleChecks.textContent='';simpleChecks.hidden=!report.checks.length;
  for(const check of report.checks){const line=document.createElement('p');line.dataset.encarSimpleCheckRow='';line.textContent='후보 ID '+check.id+' · 판독 상태: '+simpleCheckCodes[check.code]+' ('+check.code+') · 정보 형식: '+simpleCheckShapes[check.stateShape]+' · 기존 표식: '+(check.preloadedMarker?'있음':'없음')+' · 신규 표식: '+(check.nextDataMarker?'있음':'없음')+(Object.hasOwn(check,'upstreamStatus')?' · HTTP '+check.upstreamStatus:'');simpleChecks.append(line);}
  simpleSources.textContent='';simpleSources.hidden=!report.sources.length;
  for(const source of report.sources){const line=document.createElement('p');line.dataset.encarSimpleSourceRow=source.source;line.textContent=simpleSourceNames[source.source]+' · 결과 '+source.pages+' · 원문 '+source.rawPages+' · 차량번호 '+source.plateMatchedPages+' · 광고 ID '+source.explicitIdPages+' · 사진 ID '+source.photoIdPages+' · 본문 읽기 '+source.extractedPages+' · 본문 읽기 실패 '+source.failedExtractPages;simpleSources.append(line);}
  clearObservations(view);simpleObservations.hidden=!report.observations.length;simpleObservationSummary.textContent='사이트별 확인 조건 ('+report.observations.length+'건)';
  for(const observation of report.observations){const row=document.createElement('div');row.dataset.encarSimpleObservation='';const summary=document.createElement('p'),flags=document.createElement('p');summary.textContent=simpleSourceNames[observation.source]+' · 페이지 '+(observation.pageIndex+1)+' · '+(observation.phase==='search'?'검색 결과':'본문 읽기')+' · 본문 번호: '+simpleObservationPlates[observation.rawPlate]+' · 검색 번호: '+simpleObservationPlates[observation.indexedPlate]+' · 출처: '+simpleObservationOrigins[observation.origin]+' · 사유: '+simpleObservationReasons[observation.reason];const yes=value=>value?'있음':'없음';flags.textContent='본문/검색 본문: '+yes(observation.rawContentPresent)+'/'+yes(observation.indexedContentPresent)+' · 번호 항목/독립 번호: '+yes(observation.indexedFieldMatched)+'/'+yes(observation.indexedStandaloneMatched)+' · 게시자 ID 단서: '+yes(observation.publisherIdHint)+' · 사진 배열/엔카 사진/여러 장: '+yes(observation.imageArrayPresent)+'/'+yes(observation.ciImagesPresent)+'/'+yes(observation.multiViewPresent)+(Object.hasOwn(observation,'urlId')?' · 주소의 ID 단서: '+observation.urlId+' (미확정)':'');row.append(summary,flags);simpleObservationRows.append(row);}
 }
 async function probeSimple(){
  const s=session;if(!s||!live(s)||!s.simpleEligible||diagnostics.hidden||simpleCheck.hidden||simpleJob)return false;
  const controller=new AbortController(),job={session:s,controller,timeout:null,timedOut:false,httpStatus:null,label:s.sameRunReport?'다시 점검':'검색 상세 점검',reportLabel:s.sameRunReport?'다시 점검 결과':'검색 상세 점검'};simpleJob=job;simpleCheck.disabled=true;simpleCheck.textContent=job.label+' 중…';clearSimpleView(simpleView);simpleResult.hidden=false;simpleFields.stage.textContent=job.reportLabel+' 확인 중…';
  job.timeout=setTimeout(()=>{job.timedOut=true;controller.abort();},55000);
  try{
   const token=await abortable(controller.signal,()=>bridge().accessToken(s.context));if(!simpleLive(job))return false;if(typeof token!=='string'||!token)throw Error('AUTH_REQUIRED');
   const pending=Promise.resolve().then(()=>{if(!simpleLive(job))throw Error('ABORTED');return fetch('/api/encar-id',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(lookupRequest(s.context,true)),credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal});});
   void pending.then(response=>{if(!simpleLive(job))try{void Promise.resolve(response?.body?.cancel?.()).catch(()=>{});}catch{}},()=>{});
   const response=await abortable(controller.signal,()=>pending);job.httpStatus=response.status;const data=await json(response,controller.signal);if(!simpleLive(job))return false;if(response.status!==200||!response.ok)throw Error('HTTP_UNAVAILABLE');
   const report=simpleReport(data);if(!report)throw Error('INVALID_RESPONSE');renderSimpleReport(report,job);return true;
  }catch(error){if(simpleLive(job)||job.timedOut&&simpleJob===job&&live(s)){
   const code=job.timedOut?'REQUEST_TIMEOUT':error?.message==='AUTH_REQUIRED'?'AUTH_REQUIRED':Number.isInteger(job.httpStatus)&&job.httpStatus!==200?'HTTP_UNAVAILABLE':'INVALID_RESPONSE';
   simpleFields.stage.textContent=job.reportLabel+' · 응답 확인';simpleFields.detail.textContent=code==='REQUEST_TIMEOUT'?'점검 제한 시간이 초과됐습니다.':code==='AUTH_REQUIRED'?'로그인 정보를 다시 확인해 주세요.':'점검 응답을 확인하지 못했습니다.';simpleFields.code.textContent='점검 코드: '+code;simpleFields.http.textContent=simpleHTTP(job);simpleFields.note.textContent='차량에는 아무 정보도 저장하지 않았습니다.';
  }return false;}finally{clearTimeout(job.timeout);if(simpleJob===job){simpleJob=null;simpleCheck.disabled=false;simpleCheck.textContent=job.label;}}
 }
 simpleCheck.addEventListener('click',()=>{void probeSimple();});
 originalCopy.addEventListener('click',async()=>{
  const s=session;if(!s||!live(s)||!s.sameRunReport||originalView.element.hidden||originalCopyJob)return;
  const job={session:s};originalCopyJob=job;originalCopy.disabled=true;originalCopyStatus.textContent='';
  const lines=[...Object.values(diagnosticFields),...Object.values(originalView.fields),...originalView.searches.children,...originalView.candidates.children,...originalView.sourceLinks.children,...originalView.checks.children,...originalView.sources.children,...originalView.observationRows.querySelectorAll('p')].map(node=>node.textContent.trim()).filter(Boolean);
  try{if(typeof navigator.clipboard?.writeText!=='function')throw Error('UNAVAILABLE');await navigator.clipboard.writeText(lines.join('\n'));if(originalCopyJob===job&&live(s))originalCopyStatus.textContent='처음 조회 결과를 복사했습니다.';}
  catch{if(originalCopyJob===job&&live(s))originalCopyStatus.textContent='복사하지 못했습니다. 처음 조회 결과의 내용을 직접 선택해 복사해 주세요.';}
  finally{if(originalCopyJob===job){originalCopyJob=null;originalCopy.disabled=false;}}
 });
 const pricePanel=document.createElement('div');pricePanel.id='snote-encar-advertisement';pricePanel.className='snote-encar-advertisement';pricePanel.hidden=true;
 const priceLabel=document.createElement('span');priceLabel.id='snote-encar-ad-price';priceLabel.className='snote-encar-ad-price';
 const priceChange=document.createElement('button');priceChange.id='snote-encar-price-change';priceChange.type='button';priceChange.className='snote-encar-price-change';priceChange.textContent='판매가 변경';
 const priceMessage=document.createElement('span');priceMessage.id='snote-encar-price-message';priceMessage.className='snote-encar-price-message';priceMessage.setAttribute('role','status');priceMessage.setAttribute('aria-live','polite');
 pricePanel.append(priceLabel,priceChange,priceMessage);document.getElementById('vehicle-title')?.after(pricePanel);
 const setText=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
 const setProperty=(node,key,value)=>{if(node[key]!==value)node[key]=value;};
 const adURL=id=>'https://fem.encar.com/cars/detail/'+id+'?listAdvType=share&adnm=mo_detail_url';
 const won=value=>Number.isSafeInteger(value)&&value>0&&value<=MAX_WON;
 const current=context=>!!context&&bridge()?.current(context)===true;
 const writable=context=>!!context&&['admin','dealer'].includes(context.actor?.role);
 function saved(context){
  try{const value=bridge()?.saved?.(context);if(!value||value.plate!==context.plate||typeof value.id!=='string'||!ID.test(value.id)||value.url!==adURL(value.id)||typeof value.verifiedAt!=='string'||!Number.isFinite(Date.parse(value.verifiedAt)))return null;return value;}catch{return null;}
 }
 function openSavedAdvertisement(context,record){
  const latest=current(context)&&saved(context);if(!latest||latest.id!==record.id||latest.url!==record.url||rejectedIds(context).includes(record.id))return false;
  // Stay in the user's activation and use native navigation with no opener or
  // referrer. Only an acknowledged saved record can skip discovery/confirmation.
  const link=document.createElement('a');link.href=latest.url;link.target='_blank';link.rel='noopener noreferrer';link.hidden=true;document.body.append(link);
  link.addEventListener('click',event=>{const now=current(context)&&saved(context);if(!now||now.id!==record.id||now.url!==record.url||link.href!==record.url||rejectedIds(context).includes(record.id))event.preventDefault();});
  try{link.click();return true;}finally{link.remove();}
 }
 function detailContext(){const id=document.getElementById('vehicle-encar-check')?.dataset.encarIdCar;return id?bridge()?.context(id,'detail'):null;}
 function priced(value){return !!value&&won(value.priceWon)&&value.priceSource==='encar'&&typeof value.priceCheckedAt==='string'&&Number.isFinite(Date.parse(value.priceCheckedAt));}
 function fresh(value){const age=Date.now()-Date.parse(value?.priceCheckedAt||'');return priced(value)&&age>=-60000&&age<=FRESH_MS;}
 function planned(context){try{const value=bridge()?.plannedPrice?.(context);return Number.isSafeInteger(value)&&value>=0&&value<=MAX_WON?value:null;}catch{return null;}}
 function priceFailure(code){const messages={
  BROWSER_DAILY_LIMIT:'Cloudflare 광고 브라우저의 하루 사용 한도에 도달했습니다.',UPSTREAM_RATE_LIMITED:'Cloudflare 광고 브라우저가 요청을 제한했습니다. 잠시 후 다시 확인해 주세요.',BROWSER_BUSY:'다른 광고 금액을 확인 중입니다. 잠시 후 다시 확인해 주세요.',BROWSER_AUTH_FAILED:'Cloudflare 광고 브라우저 인증 설정을 확인해 주세요.',BROWSER_UNAVAILABLE:'Cloudflare 광고 브라우저에 연결하지 못했습니다.',LOOKUP_NOT_CONFIGURED:'광고 금액 조회 서버 설정을 확인해 주세요.',
  ENCAR_RATE_LIMITED:'엔카에서 요청을 제한했습니다. 잠시 후 다시 확인해 주세요.',ENCAR_ACCESS_BLOCKED:'엔카에서 광고 금액 조회를 제한하고 있습니다.',ENCAR_VEHICLE_MISMATCH:'광고의 차량번호가 현재 차량과 달라 금액을 적용하지 않았습니다.',ENCAR_NOT_ADVERTISING:'판매 종료된 광고여서 금액을 적용하지 않았습니다.',ENCAR_STATUS_UNVERIFIED:'현재 광고 상태를 확인하지 못했습니다.',ENCAR_LOCATION_UNVERIFIED:'엔카 광고 페이지의 주소를 확인하지 못했습니다.',ENCAR_PRICE_AMBIGUOUS:'광고 금액이 여러 개여서 판매가를 확정하지 못했습니다.',ENCAR_PRICE_UNVERIFIED:'광고 금액을 정확하게 확인하지 못했습니다.',ENCAR_PRICE_UNAVAILABLE:'엔카 광고 금액을 확인하지 못했습니다. 저장된 링크는 열 수 있습니다.',
  AUTH_REQUIRED:'다시 로그인한 뒤 광고 금액을 확인해 주세요.',AUTH_FAILED:'다시 로그인한 뒤 광고 금액을 확인해 주세요.',AUTH_UNAVAILABLE:'광고 금액 조회의 로그인 확인을 완료하지 못했습니다.',STAFF_REQUIRED:'현재 차량의 조회 권한을 확인해 주세요.',PLATE_MISMATCH:'광고의 차량번호를 확인하지 못해 금액을 적용하지 않았습니다.',REQUEST_TIMEOUT:'엔카 광고 금액 확인 시간이 초과됐습니다. 다시 확인해 주세요.',PRICE_UNAVAILABLE:'광고 금액을 확인하지 못했습니다. 잠시 후 다시 확인해 주세요.'
 };return Object.hasOwn(messages,code)?messages[code]:'광고 금액을 확인하지 못했습니다. 잠시 후 다시 확인해 주세요.';}
 function writeFailure(code,link=false){const messages={FORBIDDEN:link?'본인 담당 차량의 광고 링크만 저장할 수 있습니다.':'판매예정가 변경 권한을 확인해 주세요.',CONTEXT_CHANGED:'차량이나 입력 내용이 변경되었습니다. 현재 내용을 다시 확인해 주세요.',CONFLICT:'다른 화면에서 차량이 변경되었습니다. 최신 자료를 확인해 주세요.',PENDING:'진행 중인 차량 저장이 끝난 뒤 다시 시도해 주세요.'};return Object.hasOwn(messages,code)?messages[code]:(link?'광고 링크를 저장하지 못했습니다. 차량 저장 상태를 확인한 뒤 다시 시도해 주세요.':'판매예정가를 저장하지 못했습니다. 현재 입력과 서버 저장 상태를 확인해 주세요.');}
 function notify(text,options={}){window.snoteNotify(text,options);}
 function lookupFailure(s){if(!live(s))return;status.textContent='죄송합니다. 광고 페이지를 찾지 못했습니다.';}
 function cancelPrice(){if(priceJob){priceJob.controller.abort();clearTimeout(priceJob.timeout);}priceJob=null;priceState=null;pendingComparison=null;priceComparison=null;}
 function reset(){cancelPrice();priceWrite=null;detailScope=null;compared.clear();close();pricePanel.hidden=true;setText(priceLabel,'');setText(priceMessage,'');priceLabel.removeAttribute('title');}
 function sameStored(context,record){const value=current(context)&&saved(context);return value&&value.id===record.id&&value.plate===record.plate&&value.priceWon===record.priceWon&&value.priceCheckedAt===record.priceCheckedAt&&value.priceSource==='encar';}
 async function applyPrice(context,record,expected){
  if(priceWrite||!sameStored(context,record)||planned(context)!==expected||!writable(context))return false;
  const operation={context,id:record.id};priceWrite=operation;sync();
  try{const result=await bridge().changePrice(context,expected);if(!current(context)||priceWrite!==operation)return false;if(result?.saved!==true||result.priceWon!==record.priceWon)throw Error('INVALID_RESPONSE');notify('저장되었습니다.',{tone:'success',isCurrent:()=>current(context)});return true;}
  catch(error){if(current(context)&&priceWrite===operation){priceState={key:context.key,id:record.id,message:writeFailure(error?.code)};notify(priceState.message,{tone:'error',isCurrent:()=>current(context)&&saved(context)?.id===record.id});}return false;}
  finally{if(priceWrite===operation){priceWrite=null;sync();}}
 }
 async function comparePrice(context,record,{repeat=false}={}){
  if(!sameStored(context,record)||!priced(record)||!writable(context))return false;
  const expected=planned(context);if(expected===null||expected===record.priceWon)return false;
  const key=JSON.stringify([context.key,record.id,record.priceWon,expected]);if(!repeat&&compared.has(key))return false;
  // Keep the confirmation available when returning from the explicitly opened advertisement.
  if(dialog.open||document.hidden){pendingComparison={context,record,repeat};return false;}
  if(compared.size>=128)compared.clear();compared.add(key);pendingComparison=null;
  const comparison={},job=priceJob,valid=()=>priceComparison===comparison&&priceJob===job&&!priceWrite&&!dialog.open&&!document.hidden&&sameStored(context,record)&&planned(context)===expected&&writable(context);priceComparison=comparison;
  try{const accepted=await window.snoteConfirm('엔카 광고가 '+record.priceWon.toLocaleString('ko-KR')+'원입니다.\n현재 판매예정가는 '+expected.toLocaleString('ko-KR')+'원입니다.\n판매예정가를 엔카 광고금액으로 변경하시겠습니까?',{isCurrent:valid});
   if(!accepted||!valid())return false;return applyPrice(context,record,expected);
  }finally{if(priceComparison===comparison)priceComparison=null;}
 }
 function resumeComparison(){const value=pendingComparison;if(!value||dialog.open||document.hidden)return;pendingComparison=null;void comparePrice(value.context,value.record,{repeat:value.repeat});}
 async function refreshPrice(context=detailContext(),{force=false,repeat=false}={}){
  renderPrice();
  const record=context&&saved(context);if(!current(context)||context.entry!=='detail'||!record||!writable(context))return false;
  if(priceJob&&priceJob.context.key===context.key&&priceJob.id===record.id)return priceJob.promise;
  if(!force&&fresh(record)){await comparePrice(context,record,{repeat});return true;}
  cancelPrice();const controller=new AbortController(),job={context,id:record.id,controller,timeout:null,timedOut:false,promise:null};priceJob=job;priceState=null;
  const live=()=>priceJob===job&&!controller.signal.aborted&&current(context)&&saved(context)?.id===record.id;
  job.timeout=setTimeout(()=>{job.timedOut=true;controller.abort();},50000);sync();
  job.promise=(async()=>{try{
   const token=await abortable(controller.signal,()=>bridge().accessToken(context));if(!live())return false;if(!token)throw Object.assign(Error('AUTH_REQUIRED'),{code:'AUTH_REQUIRED'});
   const response=await abortable(controller.signal,()=>fetch('/api/encar-ad-price',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({id:record.id,plate:context.plate}),credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal}));
   job.diagnostic=responseDiagnostics(response);const data=await json(response,controller.signal);if(!live())return false;
   if(!response.ok||data?.ok!==true)throw Object.assign(Error('PRICE_UNAVAILABLE'),{code:typeof data?.code==='string'?data.code:'PRICE_UNAVAILABLE'});
   const checked=Date.parse(data.checkedAt),age=Date.now()-checked;
   if(data.id!==record.id||data.plate!==context.plate||data.source!=='encar'||!won(data.priceWon)||typeof data.checkedAt!=='string'||!Number.isFinite(checked)||age< -60000||age>86400000)throw Error('INVALID_RESPONSE');
   clearTimeout(job.timeout);
   const result=await bridge().savePrice(context,{id:data.id,plate:data.plate,priceWon:data.priceWon,checkedAt:new Date(checked).toISOString(),source:'encar'});if(!live())return false;
   const stored=saved(context);if(result?.saved!==true||!stored||stored.id!==record.id||stored.priceWon!==data.priceWon||stored.priceSource!=='encar')throw Error('INVALID_RESPONSE');
   priceState=null;sync();await comparePrice(context,stored,{repeat});return true;
  }catch(error){if(live()||job.timedOut&&priceJob===job&&current(context)&&saved(context)?.id===record.id){priceState={key:context.key,id:record.id,message:priceFailure(job.timedOut?'REQUEST_TIMEOUT':error?.code)+diagnosticText(job.diagnostic)};notify(priceState.message,{tone:'error',key:'encar-price:'+context.key+':'+record.id,isCurrent:()=>current(context)&&saved(context)?.id===record.id});}return false;}
  finally{clearTimeout(job.timeout);if(priceJob===job){priceJob=null;sync();}}})();return job.promise;
 }
 function renderPrice(){
  const context=detailContext(),record=context&&saved(context),scope=context?context.key:null;
  if(detailScope!==scope){cancelPrice();detailScope=scope;compared.clear();}
  if(priceJob&&!current(priceJob.context))cancelPrice();
  if(!context||!record){setProperty(pricePanel,'hidden',true);setText(priceLabel,'');setText(priceMessage,'');priceLabel.removeAttribute('title');return;}
  setProperty(pricePanel,'hidden',false);const checking=!!priceJob&&priceJob.context.key===context.key&&priceJob.id===record.id,writing=!!priceWrite&&priceWrite.context.key===context.key;
  setText(priceLabel,priced(record)?'엔카 광고가 '+record.priceWon.toLocaleString('ko-KR')+'원':checking?'엔카 광고가 확인 중…':'엔카 광고가 확인 필요');
  if(priced(record))setProperty(priceLabel,'title','광고 금액 확인 · '+new Date(record.priceCheckedAt).toLocaleString('ko-KR'));else priceLabel.removeAttribute('title');
  const expected=planned(context);setProperty(priceChange,'hidden',!priced(record)||!writable(context)||expected===null||expected===record.priceWon);setProperty(priceChange,'disabled',checking||writing);
  setText(priceMessage,'');
 }
 priceChange.addEventListener('click',()=>{const context=detailContext(),record=context&&saved(context);if(record)void refreshPrice(context,{force:!fresh(record),repeat:true});});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)resumeComparison();});window.addEventListener('focus',resumeComparison);
 window.addEventListener('snote:encar-advertisement-changed',()=>sync());
 async function lookup(carId,options={}){
  const context=bridge()?.context(String(carId??''),options.entry);if(!context)return false;
  if(session)return false;
  const stored=saved(context);
  if(stored&&!rejectedIds(context).includes(stored.id))return openSavedAdvertisement(context,stored);
  const controller=new AbortController(),s={context,controller,sequence:++sequence,timeout:null,timedOut:false,phase:'session',httpStatus:null,searching:true,searchFailed:false,manual:false,manualId:null,manualOpened:null,manualDone:false};session=s;
  title.textContent='차량 광고 검색';output.hidden=true;output.textContent='';output.value='';clearLink();clearDiagnostics();status.textContent='차량의 광고페이지를 찾고있습니다.';busy(true);clearManual();if(!(options.restart&&dialog.open))dialog.showModal();renderManual(s);sync();
  s.timeout=setTimeout(()=>{s.timedOut=true;controller.abort();},55000);
  try{
   const token=await abortable(controller.signal,()=>bridge().accessToken(context));if(!live(s))return false;if(!token)throw Error('AUTH_REQUIRED');
   s.phase='request';const response=await abortable(controller.signal,()=>fetch('/api/encar-id',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(lookupRequest(context)),credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal}));
   s.httpStatus=response.status;s.diagnostic=responseDiagnostics(response);s.response=responseMetadata(response);s.phase='response';let data;
   try{data=await json(response,controller.signal);}catch(error){if(!response.ok&&!controller.signal.aborted)throw Error('HTTP_UNAVAILABLE');throw error;}
   if(!live(s)||s.manual)return false;s.phase='result';
   if(!response.ok){if(data?.ok===false&&data.status==='error'&&data.code!=='FOUND'&&data.report?.code===data.code){const report=simpleReport({ok:true,status:'diagnostic',report:data.report});if(report&&report.code!=='FOUND')s.sameRunReport=report;}if(!(typeof data?.code==='string'&&data.code!=='CLOUDFLARE_ERROR'&&Object.hasOwn(diagnosticCodes,data.code))){const evidence=cloudflareResponse(data,response);if(evidence){s.cloudflare=evidence;throw Error('CLOUDFLARE_ERROR');}}throw Error(typeof data?.code==='string'&&data.code!=='NOT_FOUND'&&data.code!=='CLOUDFLARE_ERROR'?data.code:'HTTP_UNAVAILABLE');}
   if(data?.code==='CLOUDFLARE_ERROR')throw Error('INVALID_RESPONSE');
   if(response.status===200&&data?.ok===false&&data.status==='not_found'&&data.code==='NOT_FOUND')throw Error('NOT_FOUND');
   if(data?.ok!==true||data.status!=='found')throw Error(data?.code!=='NOT_FOUND'&&Object.hasOwn(diagnosticCodes,data?.code)?data.code:'INVALID_RESPONSE');
   if(data.plate!==context.plate||typeof data.id!=='string'||!ID.test(data.id)||!providers.has(data.provider))throw Error('INVALID_RESPONSE');
   clearTimeout(s.timeout);s.phase='result';if(s.manual)return false;
   s.foundProvider=data.provider;s.foundId=data.id;
   if(!showAdvertisement(s,data.id)){status.textContent='제외한 광고입니다. 창을 닫고 다시 검색해 주세요.';return false;}
   return true;
  }catch(error){if(live(s)&&!s.manual){s.searchFailed=true;const raw=error?.message==='CLOUDFLARE_ERROR'&&!s.cloudflare?'':error?.message,code=s.timedOut?'REQUEST_TIMEOUT':raw==='NOT_FOUND'||Object.prototype.hasOwnProperty.call(diagnosticCodes,raw)?raw:s.phase==='request'?'NETWORK_ERROR':s.phase==='response'?'RESPONSE_UNREADABLE':'UNKNOWN_ERROR';output.hidden=true;clearLink();showDiagnostics(code,s);const candidatesShown=showCandidateLinks(s,code);showSourceLinks(s,code);if(!candidatesShown)lookupFailure(s);}}finally{clearTimeout(s.timeout);if(live(s)){s.searching=false;if(!s.manual){busy(false);if(!window.SnoteMessages?.active()&&!manualPanel.contains(document.activeElement)){if(!candidatePanel.hidden)candidateLinks.querySelector('a')?.focus();else if(!sourcePanel.hidden)sourceRows.querySelector('a')?.focus();else closeButton.focus();}}renderManual(s);}}
  return false;
 }
 function sync(){
  if(session&&!bridge()?.current(session.context)){close();return;}
  if(session)renderManual(session);
  renderPrice();
  for(const button of document.querySelectorAll('button[data-encar-id-car],a.snote-list-encar[data-encar-id-car],#vehicle-encar-check')){
   const detail=button.id==='vehicle-encar-check',carId=button.dataset.encarIdCar;
   const context=bridge()?.context(carId,detail?'detail':'list');
   if(button.tagName==='A'){
    // Saved list links use native navigation and an index-local activation guard.
    // A temporarily open detail drawer must not strip their URL and leave them
    // dependent on this optional search/price bundle being available to reopen it.
    if(context){const record=saved(context);
     if(record){if(button.getAttribute('href')!==record.url)button.setAttribute('href',record.url);button.removeAttribute('aria-disabled');button.removeAttribute('tabindex');}
     else{button.removeAttribute('href');if(button.getAttribute('aria-disabled')!=='true')button.setAttribute('aria-disabled','true');setProperty(button,'tabIndex',-1);}
    }
    continue;
   }
   setProperty(button,'disabled',!context||!!session&&!saved(context));
   if(detail){const label=context&&saved(context)?'엔카 광고 열기':'엔카 광고 찾기';if(button.getAttribute('aria-label')!==label)button.setAttribute('aria-label',label);if(button.dataset.tooltip!==label)button.dataset.tooltip=label;}
  }
 }
 const detail=document.getElementById('vehicle-encar-check');detail?.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();void lookup(detail.dataset.encarIdCar,{entry:'detail'});});
 adLink.addEventListener('click',event=>{if(!session||!live(session)||adLink.hidden){event.preventDefault();close();}});
 dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
 dialog.addEventListener('close',()=>{if(session)close();});
 const list=document.getElementById('list-screen');if(list)new MutationObserver(sync).observe(list,{childList:true,subtree:true});
 const overlay=document.getElementById('vehicle-overlay');if(overlay)new MutationObserver(sync).observe(overlay,{attributes:true,attributeFilter:['class','aria-hidden'],childList:true,subtree:true});
 setInterval(sync,350);
 document.getElementById('detail-sell')?.addEventListener('input',()=>renderPrice());
 window.SnoteEncarId=Object.freeze({lookup,reset,refreshPrice,sync});sync();
})();
