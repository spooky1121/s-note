// Owner-only, one-document preview. Never included in production index.html.
// Requires the authenticated registration bridge and a server-side single-call limit.
// /one-verdict receives only opt-in enumerated results and flags, no text, prices or images.
'use strict';
addEventListener('DOMContentLoaded',()=>{
 const C=window.SnoteRegistrationComparison,B=window.SnoteRegistrationAuditBridge,T=window.SnoteInventoryAcquisitionTax,V=window.SnoteVehicleStandardValue;
 if(!C||!B||!V||!T)return;
 const trigger=document.createElement('button'),dialog=document.createElement('dialog');
 dialog.className='snote-popup-native';dialog.style.cssText='border:0;border-radius:16px;padding:18px;width:min(650px,94vw);max-height:90dvh;overflow:auto;color:#152f48;font:14px/1.6 sans-serif';
 dialog.innerHTML=`<style>#check-one button,#one-btn{border:0;border-radius:9px;background:#1753bb;color:white;padding:10px 14px;font-weight:600;cursor:pointer}#check-one button:disabled{opacity:.5}#check-one [hidden]{display:none!important}#check-one label{display:block;margin:6px 0}#check-one table{border-collapse:collapse;width:100%;table-layout:fixed;font-size:13px}#check-one td{padding:4px;border-bottom:1px solid #dedede;word-break:break-word}#check-one input:not([type=checkbox]){box-sizing:border-box;width:100%;max-width:100%;border:1px solid #bdcde0;padding:6px;border-radius:5px;font-size:14px}#check-one p{margin:10px 0}#check-one strong{display:block;white-space:pre-line}#check-one output{color:#184799;white-space:pre-line}</style>
 <header><b style="font-size:17px">등록증 한 장 검사</b><button id="close" style="background:#526276">닫기</button></header>
 <div class="snote-popup-native-body">
 <p>저장된 대조값이 많은 차량 한 건을 선택합니다. 소유자·주소·차량번호·차대번호를 제외하고 항목명과 제원만 남겨 주세요. 원본과 저장 세액은 변경되지 않습니다.</p>
 <strong role="status"></strong><button id="pick">영역 다시 선택</button>
 <img hidden alt="전송할 영역" style="display:block;max-height:32vh;width:100%;object-fit:contain">
 <div hidden id="form">
 <p>자동 인식과 등록값을 비교합니다. 대조값을 보완한 뒤 아래에서 재검산하세요. 최초 판정은 유지됩니다. 취득세 모의 계산에는 저장된 차대금을 사용합니다.</p>
 <table><thead><tr><th>항목</th><th>대조값</th><th>인식</th><th>판정</th></tr></thead><tbody></tbody></table>
 <label>검사용 취득일<input type="date" id="date"></label><small id="basis"></small>
 <label><input type="checkbox" id="history"> 용도 변경 없는 일반 중고차</label>
 <label><input type="checkbox" id="stock"> 매매업자 상품용 감면 요건 충족</label>
 <p>두 조건을 확인하지 않은 경우 해당 조건을 가정한 모의 계산만 표시합니다. 용도변경·다른 감면·과표 예외는 별도 확인이 필요합니다.</p>
 <label><input type="checkbox" id="share"> Codex에 16개 항목별 판정과 계산 검증 결과만 공유 (사진·인식값·금액 제외)</label>
 <button id="run">선택 영역 한 장만 Google Vision으로 분석</button>
 <button hidden id="again">과세표준 다시 비교 · 추가 OCR 없음</button><output aria-live="polite"></output>
 </div></div>`;
 dialog.id='check-one';trigger.textContent='등록증 1장 검사';trigger.id='one-btn';
 trigger.style.cssText='position:fixed;bottom:70px;right:14px;z-index:99990';trigger.hidden=true;
 document.body.append(trigger,dialog);
 const $=sel=>dialog.querySelector(sel),status=$('strong'),pick=$('#pick'),img=$('img'),form=$('#form'),run=$('#run'),again=$('#again'),out=$('output');
 let state=null,spent=false;
 const alive=s=>state===s&&s&&dialog.open&&s.actor===currentUser&&B.valid();
 function clear(){if(img.hasAttribute('src'))URL.revokeObjectURL(img.src);img.removeAttribute('src');img.hidden=true;}
 function close(){if(state?.choosing)SnoteRegistrationCrop.cancel();state=null;clear();B.release();$('tbody').replaceChildren();dialog.close();form.hidden=true;status.textContent=out.textContent=$('#basis').textContent='';$('#date').value='';for(const input of dialog.querySelectorAll('[type=checkbox]'))input.checked=false;}
 $('#close').onclick=close;dialog.oncancel=e=>{e.preventDefault();close();};
 window.addEventListener('snote:auth-reset',close);window.addEventListener('pagehide',close);
 function refresh(){if(state&&!alive(state))close();trigger.hidden=!!state||!B.valid()||spent||!document.getElementById('zc-auto-reg-overlay').hidden;}
 setInterval(refresh,1500);refresh();
 async function crop(s){
   pick.hidden=true;run.disabled=true;clear();s.crop=null;
   try{
    status.textContent='등록증 한 장을 준비합니다.';
    if(!s.original)s.original=await B.image(s.row.index);
    if(!alive(s))return;
    s.choosing=true;
    const image=await SnoteRegistrationCrop.choose(s.original,{specsOnly:true,analyze:true});s.choosing=false;
    if(!alive(s))return;
    if(!image||image===s.original||!SnoteRegistrationCrop.approved(image)){status.textContent='아직 전송하지 않았습니다.';return;}
    s.crop=image;img.src=URL.createObjectURL(image);img.hidden=false;
    form.hidden=false;run.disabled=false;await run.onclick();
   }catch{if(alive(s))status.textContent='등록증을 열지 못했습니다. 상사 관리자 권한과 파일을 확인해 주세요.';}
   finally{if(alive(s))pick.hidden=spent;}
 }
 pick.onclick=()=>{if(alive(state)&&!spent)crop(state);};
 trigger.onclick=async()=>{
   if(state||spent||!B.valid())return;dialog.showModal();window.SnoteRegistrationAudit?.fitDialog(dialog);const s=state={actor:currentUser};pick.hidden=true;again.hidden=true;
   status.textContent='등록된 차량의 대조 항목을 확인합니다.';
   try{
    const rows=await B.list();if(!alive(s))return;
    const score=r=>C.expected(r).filter(Boolean).length+Number(!!r.format)*3+Number(!!r.manufactureYearMonth)*3+Number(r.buyWon>0)*4+Number(/^2027-/.test(r.purchaseAt))*10;
    s.row=rows.filter(r=>!SnoteRegistrationCatalog.excludedTruck(r)&&(r.name||r.format)).sort((a,b)=>score(b)-score(a))[0];
    if(!s.row){status.textContent='대조 가능한 등록증이 없습니다.';return;}
    s.expected=C.expected(s.row);s.inputs=C.keys.map((k,i)=>{
      const tr=$('tbody').insertRow();tr.insertCell().textContent=C.labels[k];const input=document.createElement('input');
      input.setAttribute('aria-label',C.labels[k]+' 대조값');input.placeholder='대조값 입력';input.autocomplete='off';input.maxLength=120;input.value=s.expected[i];tr.insertCell().append(input);tr.insertCell();tr.insertCell();return input;
    });
    const current=/^2027-/.test(s.row.purchaseAt);
    $('#date').value=current?s.row.purchaseAt:'2027-01-01';
    $('#basis').textContent=current?'이번 취득일 기준':'기존 취득일이 2027년으로 확인되지 않아 2027년 1월 1일로 모의 계산합니다.';
    await crop(s);
   }catch{if(alive(s))status.textContent='등록증 목록을 확인하지 못했습니다.';}
 };
 const fmt=n=>n.toLocaleString('ko-KR')+'원';
 async function calculate(s){
  if(!alive(s)||!s.item)return;
  const rev=++s.rev;again.disabled=true;
  const input=s.inputs.map(x=>C.clean(x.value)),a=s.item.actual;
  const item={...s.item,actual:a.map((v,i)=>input[i]&&input[i]!==s.expected[i]?input[i]:v||input[i]),
    results:s.item.results.map((r,i)=>input[i]&&input[i]!==s.expected[i]?'수동 확인':r),acquiredOn:$('#date').value,unchanged:true};
  if(input[8]&&input[8]!==s.expected[8]&&/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(input[8]))item.manufactureYear=input[8].slice(0,4);
  const extra=input.filter((x,i)=>x&&(!a[i]||x!==s.expected[i])).length;
  const trial=!$('#history').checked||!$('#stock').checked||item.acquiredOn!==s.row.purchaseAt;
  const price=s.row.buyWon;
  const result={verdicts:s.item.raw.results.map(v=>['일치','불일치','누락','대조값 없음'].indexOf(v)),supplemented:extra,simulation:trial,lookup:false,standard:false,tax:false,verified:false};
  let v,ref,candidates=[],copy='';
  try{
   const look={verifiedSearch:async(...args)=>{const r=await SnoteVehiclePriceLookup.verifiedSearch(...args);ref=r.match;candidates=r.candidates||[];result.lookup=!!ref;return r;}};
   const val={rules:V.rules,calculate:q=>(v=V.calculate(q))};
   copy=await C.assess(item,look,val,window.snoteVehicleTaxonomyBridge);
   if(!alive(s)||rev!==s.rev)return;
   if(!ref&&!candidates.length){
    const missing=[0,1,2,3,4].filter(i=>!item.actual[i]).map(i=>C.labels[C.keys[i]]);
    if(missing.length)copy='기준가격 대조 보류 · '+missing.join(', ')+' 항목을 확인하세요.';
   }
   if(!ref&&candidates.length)copy+='\n후보 · 자동 확정 보류\n'+candidates.slice(0,4).map(x=>[x.make,x.name||x.model,x.format,x.fuel,fmt(x.priceWon)].filter(Boolean).join(' ')).join('\n');
   if(v&&ref&&v.standardWon===ref.standards?.[v.appliedUse]?.[Math.min(v.age,20)]){
    result.standard=true;
    if(!/^\d+$/.test(price)||Number(price)<=0||!T.validWon(Number(price)))copy+='\n저장된 차대금이 없어 취득세 계산을 보류합니다.';
    else if(v.category==='motorcycle')copy+='\n이륜차 세율은 별도 확인하세요.';
    else {
     const light=item.actual[0].startsWith('경형'),category=light?({passenger:'lightPassenger',truck:'lightTruck',van:'lightVan'})[v.category]:v.category;
     const calc=T.calculate({category,use:v.use,stock:true,acquiredOn:item.acquiredOn,priceWon:Number(price),standardWon:v.standardWon});
     const rate=light||v.use==='business'?4:v.category==='passenger'?7:5;
     const base=Math.max(Number(price),v.standardWon),gross=BigInt(base)*BigInt(rate);
     const due=gross<=200000000n?0:Number((gross*15n/100000n)*10n);
     const check=BigInt(ref.priceWon)*BigInt(v.rateText.slice(2))/10000000n*10000n;
     result.tax=true;result.verified=calc.baseWon===base&&calc.amountWon===due&&calc.rate===rate&&Number(check)===v.standardWon;
     copy=['고시 기준가격  '+fmt(ref.priceWon),'적용 연도  '+v.basisYear+'년 ('+(v.yearSource==='modelYear'?'모델연도 대체':'제작연도')+')',
     '잔가율  '+v.rateText+' · '+(v.age?v.age+'년 경과':'1년 미만'),'시가표준액  '+fmt(v.standardWon),
     '적용 과세표준  '+fmt(calc.baseWon)+' ('+(calc.standardApplied?'시가표준액':'저장 차대금')+')',
     '기본세율  '+calc.rate+'% · 상품용 감면 적용','예상 매입취득세  '+fmt(calc.amountWon),
     ref.sheet+' '+ref.row+'행 · '+(result.verified?'검산 일치':'검산 불일치'),v.warning].filter(Boolean).join('\n');
    }
   }
  }catch{copy='고시 조회 또는 입력 근거를 확인해 주세요. 계산을 보류했습니다.';}
  if(!alive(s)||rev!==s.rev)return;
  out.textContent=(trial?'[2027년 모의 계산] ':'[상품용 예상액] ')+(extra?'대조값 '+extra+'개 보완':'')+'\n'+copy+'\n';
  if($('#share').checked){
    try{const response=await fetch('/one-verdict',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify(result)});
     if(alive(s)&&rev===s.rev)out.textContent+=response.ok?'판정만 공유했습니다.\n':'공유하지 못했습니다.\n';
    }catch{}
  }
  if(alive(s)&&rev===s.rev)again.disabled=false;
 }
 again.onclick=()=>{if(alive(state)){clearTimeout(state.timer);return calculate(state);}};
 form.oninput=()=>{const s=state;if(s?.item){s.rev++;clearTimeout(s.timer);out.textContent='입력값으로 다시 비교 중…';again.disabled=false;s.timer=setTimeout(()=>calculate(s),500);}};
 run.onclick=async()=>{
  const s=state;if(!alive(s)||spent||!s.crop)return;
  spent=true;run.disabled=true;pick.hidden=true;s.original=null;
  s.expected=s.inputs.map(x=>C.clean(x.value));s.inputs.forEach(x=>x.disabled=true);
  status.textContent='Google Vision 분석 중입니다. 중복 요청은 차단했습니다.';
  try{
   const data=await B.recognize(s.crop);s.crop=null;
   if(!alive(s)||!data?.taxEvidence)throw Error();
   const raw=C.compare(s,data);
   const enriched=await SnoteRegistrationCatalog.enrich({...data.taxEvidence,model:raw.actual[3],registrationFormat:raw.actual[4]});
   if(!alive(s))return;
   const merged=C.compare(s,{...data,taxEvidence:enriched.data});
   s.item={expected:s.expected,...merged,raw,conflicts:data.taxEvidence.conflicts,manufactureYear:data.taxEvidence.manufactureYear};
   s.item.results.forEach((r,i)=>{const cells=$('tbody').rows[i].cells;const source=enriched.derived[C.keys[i]];cells[2].textContent=(s.item.actual[i]||'—')+(source?' · '+source:'');cells[3].textContent=cells[3].dataset.verdict=r;s.inputs[i].disabled=false;});
   status.textContent='DB 보완 후 · '+['일치','불일치','누락','대조값 없음'].map(x=>x+' '+s.item.results.filter(r=>r===x).length).join(' · ')+'\n미인식 항목은 직접 보완해 재검산할 수 있습니다. 원래 판정은 유지됩니다.';
   run.hidden=true;again.hidden=false;s.rev=0;await calculate(s);if(alive(s))out.scrollIntoView({block:'nearest'});
  }catch{if(alive(s))status.textContent='분석을 끝내지 못했습니다. 추가 호출을 중단했습니다.';}
 };
});
