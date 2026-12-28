/* The image and recipient live only in this dialog. Chargeable sends are explicit. */
(()=>{'use strict';if(window.snoteDocumentMmsOpen)return;
const dialog=document.createElement('dialog');dialog.id='snote-document-mms';dialog.setAttribute('aria-labelledby','mms-title');dialog.innerHTML='<button type="button" aria-label="서류 문자 공유 닫기">×</button><div class="mms-body"><h2 id="mms-title">서류 문자 보내기</h2><p class="mms-caption">필요한 서류를 선택하세요. 선택한 사진 한 장당 MMS 한 건이 발송됩니다.</p><div class="mms-fields"><label>보내는 번호 · 담당 딜러<input id="mms-from" readonly autocomplete="off"></label><label>받는 번호<input id="mms-to" type="tel" inputmode="tel" autocomplete="off" placeholder="010-0000-0000" maxlength="15"></label></div><div class="mms-preview" role="group" aria-label="보낼 서류 선택"></div><p class="mms-message" role="status" aria-live="polite"></p><a class="mms-sender-link" href="https://console.solapi.com/" target="_blank" rel="noopener noreferrer" hidden>솔라피 발신번호 관리 열기</a><button type="button" class="mms-send" disabled>사진 문자 보내기</button><div class="mms-history" hidden></div></div>';document.body.append(dialog);
const $=s=>dialog.querySelector(s),from=$('#mms-from'),to=$('#mms-to'),preview=$('.mms-preview'),message=$('.mms-message'),sendButton=$('.mms-send'),historyHost=$('.mms-history'),senderLink=$('.mms-sender-link');let state=null;
const labels={pending:'접수 확인 중',sending:'접수 확인 중',accepted:'발송 접수 완료',failed:'접수 실패',unknown:'전송 결과 확인 필요'};
const phone=value=>String(value||'').replace(/[ -]/g,'');
function validPhone(){return /^01(?:0\d{8}|[16789]\d{7,8})$/.test(phone(to.value));}
function modalKeys(event){
 if(window.SnoteMessages?.active())return;
 if(event.key==='Escape'){event.stopPropagation();return;}
 if(event.key!=='Tab'||!dialog.open)return;
 const fields=[...dialog.querySelectorAll('button,input,select,textarea,a[href],[tabindex]')].filter(el=>!el.disabled&&el.tabIndex>=0&&el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden'&&!el.closest('[hidden],[inert]'));
 const at=fields.indexOf(document.activeElement);if(fields.length&&(at<0||!event.shiftKey&&at===fields.length-1||event.shiftKey&&at===0)){event.preventDefault();fields[event.shiftKey?fields.length-1:0].focus();}
}
function current(s){return state===s&&dialog.open&&window.snoteDocumentMmsBridge?.current(s.context);}
function note(text,error=false,success=false){const s=state,popup=!!text&&(error||success)&&typeof window.snoteNotify==='function';message.textContent=text;message.dataset.error=String(error);message.hidden=popup;if(popup)window.snoteNotify(text,{tone:error?'error':'success',key:'document-mms',isCurrent:()=>s?current(s):state===null&&dialog.open});}
const groups=['registration','inspection1','inspection2'];
function matchingFile(files,item){return files.find(f=>f.id===item.id&&f.group===item.group);}
function selected(s){return s.items.filter(x=>x.selected&&x.photo&&(!x.status||x.status==='failed'));}
function controls(s){
 const items=selected(s);
 sendButton.disabled=!current(s)||s.busy||!s.ready||!validPhone()||!items.length;
 sendButton.textContent=s.sending?'문자 전송 중…':items.length?'사진 '+items.length+'장 문자 보내기':'사진 문자 보내기';
 to.disabled=s.busy||!s.ready;
}
async function request(s,action,extra={}){if(!current(s))throw Error('화면이 변경되었습니다.');const token=await window.snoteDocumentMmsBridge.token(s.context);if(!current(s)||!token)throw Error('다시 로그인해 주세요.');const controller=new AbortController();s.controller=controller;const timer=setTimeout(()=>controller.abort(),75000);try{const r=await fetch('/api/document-mms',{method:'POST',cache:'no-store',credentials:'same-origin',redirect:'error',referrerPolicy:'no-referrer',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({action,companyId:s.context.companyId,ownerId:s.context.ownerId,carId:s.context.carId,...extra}),signal:controller.signal});if(!(r.headers.get('Content-Type')||'').includes('application/json'))throw Error('문자 서버 응답을 확인하지 못했습니다. 최근 전송 내역을 확인해 주세요.');let data;try{data=await r.json();}catch{throw Error('문자 서버 응답을 확인하지 못했습니다. 최근 전송 내역을 확인해 주세요.');}if(!current(s))throw Error('화면이 변경되었습니다.');if(!r.ok||data.ok!==true)throw Object.assign(Error(data.error||'서류 문자 요청을 확인하지 못했습니다.'),{code:data.code,sender:data.sender});return data;}finally{clearTimeout(timer);if(s.controller===controller)s.controller=null;}}
function renderHistory(rows){historyHost.replaceChildren();historyHost.hidden=!rows?.length;if(!rows?.length)return;const title=document.createElement('strong');title.textContent='최근 전송 내역';historyHost.append(title);for(const row of rows){const p=document.createElement('p');p.textContent=`${row.label} · 끝번호 ${row.last4} · ${labels[row.status]||'확인 필요'} · ${new Date(row.createdAt).toLocaleString('ko-KR')}`;historyHost.append(p);}}
async function refreshHistory(s){try{const data=await request(s,'history');if(current(s))renderHistory(data.history);}catch{}}
async function compress(blob){if(!(blob instanceof Blob)||blob.size>12*1024*1024)throw Error('사진 크기를 확인해 주세요. 최대 12MB 사진을 준비할 수 있습니다.');let bitmap;try{bitmap=await createImageBitmap(blob);}catch{throw Error('사진을 읽지 못했습니다. JPG·PNG 사진으로 다시 등록해 주세요.');}try{if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>40000000)throw Error('사진의 해상도가 너무 큽니다. 서류 사진을 다시 등록해 주세요.');const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');if(!ctx)throw Error('사진을 준비할 수 없습니다.');for(const edge of [1600,1400,1200,1100]){const scale=Math.min(1,edge/Math.max(bitmap.width,bitmap.height));canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);for(const q of[.9,.8,.7,.6,.5]){const file=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',q));if(!file)throw Error('문자용 사진을 준비하지 못했습니다.');if(file.size<=190000){const bytes=new Uint8Array(await file.arrayBuffer());let text='';for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));return{base64:btoa(text),url:URL.createObjectURL(file),bytes:file.size,width:canvas.width,height:canvas.height};}}}throw Error('문자 사진 용량을 맞추지 못했습니다. 글자가 읽히는 더 작은 서류 사진으로 교체해 주세요.');}finally{bitmap.close();}}
function renderFiles(s){
 preview.replaceChildren();
 for(const item of s.items){
  const card=document.createElement('div');card.className='mms-file';
  const label=document.createElement('label'),check=document.createElement('input'),text=document.createElement('span');
  check.type='checkbox';check.dataset.group=item.group;check.checked=!!item.selected;
  check.disabled=s.busy||!item.photo||!!item.status&&item.status!=='failed';check.setAttribute('aria-label',item.label+' 선택');
  check.addEventListener('change',()=>{item.selected=check.checked;controls(s);});
  text.textContent=item.label;label.append(check,text);card.append(label);
  if(item.photo){
   const link=document.createElement('a');link.href=item.photo.url;link.target='_blank';link.rel='noopener noreferrer';link.setAttribute('aria-label',item.label+' 문자용 사진 확대');
   const img=document.createElement('img');img.src=item.photo.url;img.alt=item.label+' 문자 첨부 미리보기';link.append(img);card.append(link);
  }
  const description=document.createElement('small');
  description.textContent=item.status?labels[item.status]||'확인 필요':item.photo?item.photo.width+' × '+item.photo.height+' · '+Math.ceil(item.photo.bytes/1000)+'KB':item.error||'문자용 사진 준비 중…';
  card.append(description);preview.append(card);
 }
 controls(s);
}
async function prepareFiles(s,source){
 note('문자용 사진을 준비하고 있습니다.');renderFiles(s);
 const bridge=window.snoteDocumentMmsBridge;
 let files=bridge.files(s.context);
 if(s.items.some(item=>!matchingFile(files,item))){
  await bridge.refresh(s.context);
  if(!current(s))return;
  files=bridge.files(s.context);
 }
 for(const item of s.items){
  const file=matchingFile(files,item);
  try{
   if(!file?.blob)throw Error('사진을 불러오지 못했습니다.');
   const photo=await compress(file.blob);
   if(!current(s)){URL.revokeObjectURL(photo.url);return;}
   item.photo=photo;
   item.selected=item.group===source?.group&&item.id===source?.id;
  }catch(e){if(!current(s))return;item.error=e.message;}
 }
 s.busy=false;s.ready=s.items.some(item=>item.photo);
 renderFiles(s);
 if(!s.items.length)note('보낼 수 있는 서류가 없습니다. 차량 상세에서 먼저 등록해 주세요.');
 else if(!s.ready)note('서류 사진을 준비하지 못했습니다. 창을 다시 열어 주세요.',true);
 else if(!selected(s).length)note('확대했던 서류가 변경되었거나 준비되지 않았습니다. 보낼 서류를 직접 선택해 주세요.');
 else note('받는 번호와 선택한 서류를 확인해 주세요. 사진을 누르면 크게 볼 수 있습니다.');
}
function close(){const s=state;state=null;if(s){s.controller?.abort();clearInterval(s.watcher);for(const item of s.items)if(item.photo){URL.revokeObjectURL(item.photo.url);item.photo.base64='';}s.items=[];}to.value='';from.value='';preview.replaceChildren();historyHost.replaceChildren();historyHost.hidden=true;senderLink.hidden=true;note('');if(dialog.open)dialog.close();}
async function open(source){
 close();const context=window.snoteDocumentMmsBridge?.context();dialog.showModal();
 if(!context){note('온라인 딜러 계정으로 로그인한 뒤 차량 서류를 공유해 주세요.',true);sendButton.disabled=true;return;}
 const s={context,items:[],busy:true,ready:false};state=s;
 from.value='확인 중…';controls(s);note('저장된 차량 서류와 딜러 발신번호를 확인하고 있습니다.');
 s.watcher=setInterval(()=>{if(state===s&&!window.snoteDocumentMmsBridge.current(context))close();},250);
 try{
  await window.snoteDocumentMmsBridge.flush(context);if(!current(s))return;
  const data=await request(s,'prepare');if(!current(s))return;
  from.value=data.sender;s.sender=data.sender;
  s.items=groups.map(group=>data.files.find(file=>file.group===group)).filter(Boolean).map(file=>({...file,selected:false,status:null,requestId:null}));
  renderHistory(data.history);await prepareFiles(s,source);if(current(s)&&s.ready)to.focus();
 }catch(e){
  if(current(s)){
   s.busy=false;from.value=e.sender||s.sender||'등록 상태 확인 필요';
   note(e.code==='SETUP_REQUIRED'?'서류 문자 발송 설정이 필요합니다. 관리자에게 문의해 주세요.':e.message,true);
   senderLink.hidden=!['SENDER_UNVERIFIED','SENDER_CHECK_FAILED'].includes(e.code);controls(s);
  }
 }
}
async function send(){const s=state;if(!current(s)||s.busy||sendButton.disabled)return;const list=selected(s),recipient=phone(to.value);s.busy=true;s.sending=true;renderFiles(s);note('사진 문자를 전송하고 있습니다. 창을 닫으면 최근 전송 내역에서 결과를 확인해 주세요.');try{for(const item of list){if(!current(s))return;item.requestId=crypto.randomUUID();item.status='pending';renderFiles(s);try{const data=await request(s,'send',{requestId:item.requestId,to:recipient,expectedSender:s.sender,mediaId:item.id,version:item.version,image:item.photo.base64});if(!current(s))return;item.status=data.status;item.selected=false;if(!['accepted','failed'].includes(data.status)){note('전송 결과를 확인 중입니다. 중복 전송하지 말고 최근 전송 내역을 확인해 주세요.',true);break;}}catch(e){if(!current(s))return;if(['INVALID_REQUEST','SOURCE_CHANGED','SENDER_MISSING','SENDER_UNVERIFIED','SENDER_CHECK_FAILED','SETUP_REQUIRED','FORBIDDEN','UNAUTHORIZED','RATE_LIMITED','CONFLICT'].includes(e.code)){item.status='failed';item.selected=false;note(e.message,true);senderLink.hidden=e.code!=='SENDER_UNVERIFIED';}else{item.status='unknown';item.selected=false;note('전송 결과를 확인하지 못했습니다. 최근 전송 내역을 확인한 뒤 다시 보내 주세요.',true);}break;}renderFiles(s);}if(current(s)&&list.every(x=>x.status==='accepted'))note('MMS 발송을 접수했습니다. 실제 수신 여부는 통신사 처리 후 확인해 주세요.',false,true);else if(current(s)&&list.some(x=>x.status==='failed')&&!list.some(x=>['pending','sending','unknown'].includes(x.status)))note('접수하지 못한 사진이 있습니다. 번호와 사진을 확인하고 해당 사진만 다시 선택해 주세요.',true);await refreshHistory(s);}finally{if(current(s)){s.sending=false;s.busy=false;renderFiles(s);}}}
$('button[aria-label="서류 문자 공유 닫기"]').addEventListener('click',close);dialog.addEventListener('cancel',e=>{e.preventDefault();if(window.SnoteMessages?.active())return;close();});dialog.addEventListener('keydown',modalKeys);dialog.addEventListener('close',()=>{if(state&&!dialog.open)close();});to.addEventListener('input',()=>{const digits=to.value.replace(/\D/g,'').slice(0,11);to.value=digits.length>7?digits.replace(/^(\d{3})(\d{3,4})(\d{4})$/,'$1-$2-$3'):digits.length>3?digits.slice(0,3)+'-'+digits.slice(3):digits;if(state)controls(state);});sendButton.addEventListener('click',send);window.snoteDocumentMmsOpen=open;window.snoteResetDocumentMms=close;addEventListener('pagehide',close);
})();
