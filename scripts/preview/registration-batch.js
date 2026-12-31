// Authenticated personal preview. No vehicle writes, automatic upload on
// login, credentials, document identifiers or OCR text in the summary.
'use strict';
addEventListener('DOMContentLoaded',()=>{
 const B=window.SnoteRegistrationAuditBridge,C=window.SnoteRegistrationComparison,P=window.SnoteRegistrationCrop;
 if(!B||!C||!P?.propose)return;
 const start=document.createElement('button'),d=document.createElement('dialog');
 start.id='audit-batch';start.hidden=true;start.textContent='등록증 전체 검사';
 start.style.cssText='position:fixed;bottom:124px;right:14px;z-index:99990;padding:10px 14px;border-radius:9px;border:none;color:white;background:#075e54;font-weight:bold';
 d.id='snote-batch-check';d.className='snote-popup-native';
 d.innerHTML=`<style>
 #snote-batch-check{width:min(680px,96vw);padding:0;border:0;color:#162d44;font:14px/1.55 sans-serif}
 #snote-batch-check[open]{display:flex;flex-direction:column;box-sizing:border-box;max-height:calc(100dvh - 16px)!important;overflow:hidden!important}
 #snote-batch-check>header{display:flex;justify-content:space-between;align-items:center;padding:12px;border-bottom:1px solid #cee1ec}
 #snote-batch-check>section{overflow:auto;min-height:0;padding:14px;overscroll-behavior:contain}
 #snote-batch-check img{display:block;width:100%;margin:6px 0}
 #snote-batch-check article{border-top:1px solid #ccd9ee;padding:10px 0}
 #snote-batch-check button{background:#1253b2;color:white;border:0;padding:9px 12px;border-radius:8px;margin:4px}
 #snote-batch-check button:disabled{opacity:.45}#snote-batch-check button[hidden]{display:none!important}
 #snote-batch-check output{white-space:pre-line;display:block}
 </style><header><strong>등록증 전체 검사</strong><button data-close>중지 및 닫기</button></header>
 <section><p>현재 상사의 등록증을 이 기기에서 한 장씩 확인합니다. 자동 선택한 부분만 표시합니다. 화면에 개인정보가 남아 있으면 제외하거나 영역을 다시 지정하세요.</p>
 <output></output><div></div><footer hidden>
 <p>Google Vision에 선택한 영역을 건당 한 번 보냅니다. 2027년 취득, 용도 변경 없음과 상품용 감면 요건을 가정합니다. 세액이나 차량 정보는 저장하지 않습니다.</p>
 <label><input type="checkbox" data-share> Codex에 검사 건수와 항목별 판정 통계만 공유 (사진·문자·금액 제외)</label><br>
 <button data-run>선택 영역 확인 후 일괄 분석</button></footer></section>`;
 document.body.append(start,d);
 const find=s=>d.querySelector(s),list=find('div'),run=find('[data-run]'),note=find('output'),footer=find('footer');
 let job,spent=false;
 const active=s=>s&&s===job&&d.open&&s.actor===currentUser&&B.valid();
 function close(){
   if(!job)return;
   if(job.choosing)P.cancel();
   for(const r of job.pending)if(r.url)URL.revokeObjectURL(r.url);
   job=null;B.release();list.replaceChildren();note.textContent='';footer.hidden=true;find('[data-share]').checked=false;d.close();
 }
 d.oncancel=e=>{e.preventDefault();close();};find('[data-close]').onclick=close;
 window.addEventListener('pagehide',close);window.addEventListener('snote:auth-reset',close);
 function refresh(){
   if(job&&!active(job))close();
   start.hidden=!!job||spent||!B.valid()||!!document.querySelector('dialog[open]')||!document.getElementById('zc-auto-reg-overlay').hidden;
 }
 setInterval(refresh,1500);refresh();
 function count(s){
   if(!active(s))return;
   const n=s.pending.filter(r=>r.use.checked&&r.blob).length;
   run.disabled=!n||!!s.choosing;run.textContent='영역 확인 후 '+n+'장 분석';
 }
 function render(s,r,blob){
   if(r.url)URL.revokeObjectURL(r.url);
   r.blob=blob;r.url=blob?URL.createObjectURL(blob):null;
   r.box.replaceChildren();
   const label=document.createElement('label'),adjust=document.createElement('button');
   r.use=document.createElement('input');r.use.type='checkbox';r.use.checked=!!blob;r.use.disabled=!blob;r.use.onchange=()=>count(s);
   label.append(r.use,' '+(r.row.index+1)+'번 '+(blob?'분석 대상':'자동 선택 불가 · 제외'));
   adjust.textContent='영역 직접 지정';
   adjust.onclick=async()=>{
     if(!active(s)||s.choosing||spent)return;
     s.choosing=true;count(s);
     try{
       const file=await B.image(r.row.index);
       if(!active(s))return;
       const part=await P.choose(file,{specsOnly:true});
       if(active(s)&&part)render(s,r,part);
     }catch{if(active(s))adjust.textContent='다시 열기';}
     finally{s.choosing=false;count(s);}
   };
   r.box.append(label,adjust);
   if(blob){const img=document.createElement('img');img.src=r.url;img.alt='전송 영역';img.loading='lazy';r.box.append(img);}
 }
 start.onclick=async()=>{
   if(!B.valid()||job||spent)return;
   const s=job={actor:currentUser,pending:[]};
   d.showModal();note.textContent='목록 확인 중';
   try{
     const all=await B.list();if(!active(s))return;
     const rows=all.filter(row=>!SnoteRegistrationCatalog.excludedTruck(row));
     if(!rows.length){note.textContent='등록증이 없습니다.';return;}
     list.inert=true;
     for(const row of rows){
       if(!active(s))return;
       note.textContent='기기에서 영역 확인 중 '+(s.pending.length+1)+' / '+rows.length+' · 전송 0건';
       let blob;
       try{const file=await B.image(row.index);if(!active(s))return;blob=await P.propose(file);}catch{}
       if(!active(s))return;
       const r={row,box:document.createElement('article')};
       s.pending.push(r);list.append(r.box);render(s,r,blob);
     }
     list.inert=false;footer.hidden=false;count(s);
     note.textContent='포터2·봉고3 제외 '+(all.length-rows.length)+'건 · '+rows.length+'건 중 '+s.pending.filter(r=>!!r.blob).length+'건 자동 선택 · 전송 전';
   }catch{if(active(s))note.textContent='목록을 가져오지 못했습니다. 관리자 권한을 확인하세요.';}
 };
 run.onclick=async()=>{
   const s=job;if(!active(s)||s.choosing||spent)return;
   const selected=s.pending.filter(r=>r.blob&&r.use.checked);
   if(!selected.length)return;
   spent=true;footer.hidden=true;list.inert=true;note.scrollIntoView();
   const totals={total:s.pending.length,selected:selected.length,processed:0,failed:0,derivedMake:0,derivedOrigin:0,price:0,standard:0,tax:0,
     fields:C.keys.map(()=>[0,0,0,0])};
   const sharing=find('[data-share]').checked;
   for(const r of selected){
     if(!active(s))return;
     try{
       if(!P.approved(r.blob)&&!P.confirmPreview(r.blob))throw Error();
       const data=await B.recognize(r.blob);
       if(!active(s))return;
       if(!data?.taxEvidence)throw Error();
       const base={expected:C.expected(r.row)},raw=C.compare(base,data);
       const enriched=await SnoteRegistrationCatalog.enrich({...data.taxEvidence,model:raw.actual[3],registrationFormat:raw.actual[4]});
       if(!active(s))return;
       const e=enriched.data,comp=C.compare(base,{...data,taxEvidence:e});
       totals.processed++;
       if(enriched.derived.manufacturer)totals.derivedMake++;
       if(enriched.derived.origin)totals.derivedOrigin++;
       raw.results.forEach((v,i)=>totals.fields[i][['일치','불일치','누락','대조값 없음'].indexOf(v)]++);
       const item={...comp,conflicts:e.conflicts,manufactureYear:e.manufactureYear,acquiredOn:'2027-01-01',unchanged:true};
       let v,match,text;
       try{
         text=await C.assess(item,{verifiedSearch:async(...args)=>{const result=await SnoteVehiclePriceLookup.verifiedSearch(...args);match=result.match;return result;}},
           {rules:SnoteVehicleStandardValue.rules,calculate:q=>(v=SnoteVehicleStandardValue.calculate(q))},window.snoteVehicleTaxonomyBridge);
         if(match)totals.price++;
         if(match&&v&&v.standardWon===match.standards?.[v.appliedUse]?.[Math.min(v.age,20)]){
           totals.standard++;
           if(r.row.buyWon>0&&v.category!=='motorcycle'){
             const category=e.vehicleType.startsWith('경형')?({passenger:'lightPassenger',van:'lightVan',truck:'lightTruck'})[v.category]:v.category;
             const tax=SnoteInventoryAcquisitionTax.calculate({category,use:v.use,stock:true,priceWon:r.row.buyWon,acquiredOn:item.acquiredOn,standardWon:v.standardWon});
             totals.tax++;text+=' · 모의 취득세 '+tax.amountWon.toLocaleString('ko-KR')+'원';
           }
         }
       }catch{text='고시 또는 이력 확인 필요';}
       if(!active(s))return;
       r.box.textContent=(r.row.index+1)+'번 · '+(e.model||'차명 미확인')+' · '+(e.manufacturer||'제조사 미확인')+' · '+(e.origin||'국산/외산 미확인')+' · '+text;
     }catch{if(!active(s))return;totals.failed++;r.box.textContent=(r.row.index+1)+'번 · 재호출 없이 보류';}
     if(r.url)URL.revokeObjectURL(r.url);r.url=r.blob=null;
     note.textContent='선택 '+totals.selected+'건 · 성공 '+totals.processed+'건 · 실패 '+totals.failed+'건\n제조사 보완 '+totals.derivedMake+'건 · 국산/외산 보완 '+totals.derivedOrigin+'건\n고시 일치 '+totals.price+'건 · 시가표준액 '+totals.standard+'건 · 모의 세액 '+totals.tax+'건';
     if(sharing)try{await fetch('/batch-summary',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(totals)});}catch{}
     if(totals.failed>=3&&!totals.processed)break;
   }
   if(active(s)){note.textContent+='\n검사 종료 · 차량 변경 없음';note.scrollIntoView();}
 };
});
