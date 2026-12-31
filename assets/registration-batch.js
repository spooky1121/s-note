// The production origin owns every read, crop and OCR request. A private
// opener can receive a final allowlisted summary only with separate consent.
(()=>{
 'use strict';
 const B=window.SnoteRegistrationAuditBridge,C=window.SnoteRegistrationComparison,P=window.SnoteRegistrationCrop;
 const anchor=document.getElementById('snote-registration-audit-open');
 if(location.origin!=='https://s-note.kr'||!anchor||!B||!C||!P||document.getElementById('audit-batch'))return;
 const start=document.createElement('button'),d=document.createElement('dialog');
 start.id='audit-batch';start.type='button';start.textContent='등록증 전체 검사';
 anchor.after(start);
 d.id='snote-batch-check';d.className='snote-popup-native';
 d.setAttribute('aria-labelledby','batch-caption');
 d.innerHTML=`<header><strong id="batch-caption">등록증 전체 검사</strong><button type="button" data-close>중지 및 닫기</button></header>
 <section class="snote-popup-native-body">
 <output role="status"></output>
 <div data-explain>
 <p>현재 상사에 등록된 자동차등록증 전체가 대상입니다. 지금은 건수만 조회합니다.</p>
 <p>열람에 동의하면 Supabase 비공개 저장소에서 이 브라우저로 원본을 한 장씩 가져옵니다. 기기에서 잘라낸 화면을 직접 확인해 주세요. 구분이 불확실한 사진은 제외됩니다.</p>
 <p>별도로 선택하고 분석을 누른 부분만 운영 S-NOTE → Google Vision으로 전송합니다. 인식 원문은 운영 서버에서 처리하고 브라우저로 추출값을 돌려줍니다. 시가표준액 조회에는 Supabase로 차명·형식 등 검색 조건이 전달됩니다.</p>
 <p>차량과 세액은 변경하지 않습니다. Codex에는 원본·전송 이미지·인식 문자를 보내지 않습니다. 통계 공유는 선택 사항입니다.</p>
 <label><input type="checkbox" data-consent autocomplete="off"> 위 대상의 원본을 이 기기에서 열람하는 데 동의합니다.</label>
 <button type="button" data-read disabled>동의한 원본 불러오기</button></div>
 <div data-list></div>
 <footer hidden>
 <p>소유자·주소·개인번호·차량번호·차대번호·서류번호가 보이거나 확신할 수 없으면 체크하지 마세요. 선택한 영역만 장당 한 번 분석합니다.</p>
 <p>세액은 2027년 취득, 용도 변경 없음과 상품용 감면 요건을 가정한 모의 계산입니다.</p>
 <label><input type="checkbox" data-share autocomplete="off" disabled> 검사 완료 후 Codex 비공개 작업환경에 전체 건수와 16개 항목별 판정 횟수만 한 번 저장하는 데 동의합니다.</label>
 <small data-target></small>
 <button type="button" data-run disabled>확인한 영역 분석</button></footer>
 </section>`;
 document.body.append(d);
 const find=s=>d.querySelector(s),list=find('[data-list]'),note=find('output'),footer=find('footer');
 const consent=find('[data-consent]'),read=find('[data-read]'),run=find('[data-run]'),share=find('[data-share]');
 let job,receiver=null,awaiting=null;
 const active=s=>!!s&&s===job&&!s.controller.signal.aborted&&d.open&&s.actor===currentUser&&B.valid()&&B.current();
 const connected=()=>receiver&&window.opener===receiver.source&&!receiver.source.closed;
 // No query parameter, referrer, wildcard postMessage or arbitrary return URL.
 window.addEventListener('message',e=>{
   if(!e.source||e.source!==window.opener||!/^https:\/\/[a-f0-9]{32}--8788--preview\.chatgpt\.site$/.test(e.origin))return;
   if(e.data==='snote-audit-receiver'&&!job&&!receiver){
     receiver={source:e.source,origin:e.origin};
     e.source.postMessage('snote-audit-connected',e.origin);
   }else if(awaiting&&active(awaiting)&&e.origin===receiver?.origin&&e.source===receiver.source&&
     ['snote-audit-saved','snote-audit-error'].includes(e.data)){
     note.textContent+=e.data==='snote-audit-saved'?'\n통계 공유 완료':'\n통계 저장 실패 · 다시 보내지 않았습니다.';
     awaiting=null;
   }
 });
 function release(r){
   if(r.url)URL.revokeObjectURL(r.url);
   r.url=r.blob=null;
   if(r.img){r.img.onload=r.img.onerror=null;r.img.removeAttribute('src');}
 }
 function close(){
   const s=job;
   if(!s)return;
   job=awaiting=null;list.inert=false;s.controller.abort();clearInterval(s.guard);
   for(const r of s.pending)release(r);
   s.pending.length=0;B.release();list.replaceChildren();note.textContent='';
   share.checked=consent.checked=false;share.disabled=consent.disabled=read.disabled=run.disabled=true;
   footer.hidden=true;find('[data-explain]').hidden=false;find('[data-target]').textContent='';
   if(d.open)d.close();
 }
 d.oncancel=e=>{e.preventDefault();close();};d.onclose=()=>{if(!d.open)close();};
 find('[data-close]').onclick=close;
 for(const event of ['pagehide','snote:auth-reset'])window.addEventListener(event,close);
 function refresh(){
   start.hidden=anchor.hidden||!B.valid();
   if(job&&start.hidden)close();
 }
 new MutationObserver(refresh).observe(anchor,{attributes:true,attributeFilter:['hidden']});refresh();
 start.onclick=async()=>{
   if(start.hidden||!B.valid()||job)return;
   const s=job={actor:currentUser,pending:[],controller:new AbortController(),step:'count'};
   consent.checked=share.checked=false;consent.disabled=read.disabled=share.disabled=run.disabled=true;
   d.showModal();window.SnoteRegistrationAudit?.fitDialog(d);note.textContent='대상 건수 확인 중';
   s.guard=setInterval(()=>{if(job===s&&!active(s))close();},750);
   try{
     s.total=await B.count();
     if(!active(s))return;
     if(!s.total){note.textContent='검사할 등록증이 없습니다.';return;}
     note.textContent='현재 상사 등록증 '+s.total+'장 · 원본 열람 전';
     s.step='consent';consent.disabled=false;
   }catch{if(job===s)note.textContent='대상 건수를 확인할 수 없습니다. 원본을 열지 않았습니다.';}
 };
 consent.onchange=()=>{read.disabled=!active(job)||job.step!=='consent'||!consent.checked;};
 const reviewed=r=>r.blob&&r.ready&&!r.use.disabled&&r.use.checked&&r.img?.isConnected&&
   !r.img.hidden&&r.img.complete&&r.img.naturalWidth>0&&r.img.naturalHeight>0&&
   r.img.src===r.url&&(!r.img.currentSrc||r.img.currentSrc===r.url);
 const selected=s=>s.pending.filter(reviewed);
 function count(s){
   if(!active(s)||s.step!=='review')return;
   const n=selected(s).length;
   run.disabled=!n;run.textContent='개인정보 제외를 확인한 '+n+'장 분석';
 }
 function showCrop(s,r){
   r.use=document.createElement('input');r.use.type='checkbox';r.use.autocomplete='off';
   r.use.disabled=true;r.use.checked=false;r.use.onchange=()=>count(s);
   const label=document.createElement('label'),title=document.createElement('span');
   label.append(r.use,title);r.box.append(label);
   title.textContent=(r.row.index+1)+'번 · 안전한 영역 미확인으로 제외';
   if(!r.blob)return;
   const img=r.img=document.createElement('img');
   img.alt='전송 전 확인할 등록증 영역';img.loading='lazy';
   img.onload=()=>{
     if(!active(s)||!r.blob||!['read','review'].includes(s.step)||!img.naturalWidth||!img.naturalHeight||img.src!==r.url)return;
     r.ready=true;r.use.disabled=false;
     title.textContent=(r.row.index+1)+'번 · 위 이미지에 개인정보와 식별번호가 없음을 확인했습니다.';
   };
   img.onerror=()=>{r.ready=false;r.use.checked=false;r.use.disabled=true;title.textContent='이미지를 확인할 수 없어 제외했습니다.';release(r);count(s);};
   r.box.prepend(img);img.src=r.url=URL.createObjectURL(r.blob);
 }
 read.onclick=async()=>{
   const s=job;
   if(!active(s)||s.step!=='consent'||!consent.checked||read.disabled)return;
   s.step='read';read.disabled=consent.disabled=true;find('[data-explain]').hidden=true;
   try{
     const rows=await B.list();
     if(!active(s))return;
     if(rows.length!==s.total){note.textContent='대상 건수가 바뀌었습니다. 닫고 대상을 다시 확인하세요.';return;}
     for(const row of rows){
       if(!active(s))return;
       note.textContent='기기에서 안전한 영역 확인 중 '+(s.pending.length+1)+' / '+rows.length+' · 외부 분석 전';
       let blob=null;
       try{
         const file=await B.image(row.index,{consent:true});
         if(!active(s))return;
         const part=await P.propose(file);
         if(part instanceof Blob&&part!==file&&part.type==='image/jpeg'&&part.size>0&&part.size<=6*1024*1024)blob=part;
       }catch{/* Do not substitute the source on any failure. */}
       if(!active(s))return;
       const r={row,blob,box:document.createElement('article')};
       s.pending.push(r);list.append(r.box);showCrop(s,r);
     }
     s.step='review';footer.hidden=false;count(s);
     note.textContent=rows.length+'장 중 '+s.pending.filter(r=>r.blob).length+'장 미리보기 준비 · 확인한 사진만 선택하세요.';
     share.disabled=!connected();
     find('[data-target]').textContent=connected()?'통계 수신처를 확인하세요. '+receiver.origin:'연결된 비공개 통계 창이 없어 공유하지 않습니다.';
   }catch{if(active(s))note.textContent='원본 목록을 확인하지 못했습니다. 전송을 중단했습니다.';}
 };
 // Stay inside the existing OCR endpoint's 30 requests/minute ceiling.
 const sent=[];
 async function throttle(s){
   const now=Date.now();
   while(sent.length&&sent[0]+60500<=now)sent.shift();
   if(sent.length>=30){
     note.textContent='분석 요청 한도를 지키기 위해 잠시 대기합니다.';
     await new Promise(resolve=>{
       const signal=s.controller.signal;
       const finish=()=>{clearTimeout(timer);signal.removeEventListener('abort',finish);resolve();};
       const timer=setTimeout(finish,Math.max(0,sent[0]+60500-now));
       signal.addEventListener('abort',finish,{once:true});
     });
   }
 }
 run.onclick=async()=>{
   const s=job;
   if(!active(s)||s.step!=='review'||run.disabled)return;
   const queue=selected(s);
   if(!queue.length)return;
   s.step='busy';run.disabled=true;list.inert=true;
   const consented=share.checked&&!share.disabled&&connected();
   const totals={total:s.total,selected:queue.length,processed:0,failed:0,derivedMake:0,derivedOrigin:0,price:0,standard:0,tax:0,
     fields:C.keys.map(()=>[0,0,0,0])};
   for(const r of s.pending)if(!queue.includes(r)){release(r);r.box.replaceChildren();}
   if(!consented)share.disabled=true;
   for(const r of queue){
     if(!active(s))return;
     await throttle(s);
     if(!active(s))return;
     try{
       if(!reviewed(r)||P.confirmPreview(r.blob)!==true)throw Error();
       sent.push(Date.now());
       const data=await B.recognize(r.blob,s.controller.signal);
       if(!active(s))return;
       if(!data?.taxEvidence)throw Error();
       const base={expected:C.expected(r.row)},raw=C.compare(base,data);
       const enriched=await SnoteRegistrationCatalog.enrich({...data.taxEvidence,model:raw.actual[3],registrationFormat:raw.actual[4]});
       if(!active(s))return;
       const e=enriched.data,comp=C.compare(base,{...data,taxEvidence:e});
       totals.processed++;
       if(enriched.derived.manufacturer)totals.derivedMake++;
       if(enriched.derived.origin)totals.derivedOrigin++;
       // Keep the raw OCR score independent from catalogue enrichment.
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
     release(r);
     note.textContent='선택 '+totals.selected+'건 · 성공 '+totals.processed+'건 · 실패 '+totals.failed+'건\n제조사 보완 '+totals.derivedMake+'건 · 국산/외산 보완 '+totals.derivedOrigin+'건\n고시 일치 '+totals.price+'건 · 시가표준액 '+totals.standard+'건 · 모의 세액 '+totals.tax+'건';
     if(totals.failed>=3&&!totals.processed)break;
   }
   if(!active(s))return;
   s.step='done';footer.hidden=true;
   for(const r of s.pending)release(r);
   s.pending.length=0;
   B.finish();
   const complete=totals.processed+totals.failed===totals.selected;
   note.textContent+='\n'+(complete?'검사 종료':'검사 중단')+' · 전체 '+totals.total+'건 중 미검사 '+(totals.total-totals.processed-totals.failed)+'건 · 차량 변경 없음';
   note.textContent+='\n원문 판정 (분류표 보완 전) · 일치 / 불일치 / 누락 / 대조값 없음';
   totals.fields.forEach((counts,i)=>{note.textContent+='\n'+C.labels[C.keys[i]]+' · '+counts.join(' / ');});
   note.scrollIntoView({block:'nearest'});
   if(!complete||!consented||!share.checked||share.disabled||!active(s))return;
   const summary=window.SnoteRegistrationSummary.aggregate(totals);
   if(!summary||!connected()){note.textContent+='\n통계를 공유하지 않았습니다.';return;}
   awaiting=s;
   try{
     receiver.source.postMessage({type:'snote-audit-finished',summary},receiver.origin);
     note.textContent+='\n최종 통계 1회 전송 · 저장 확인 중';
   }catch{awaiting=null;note.textContent+='\n통계를 공유하지 못했습니다.';}
 };
})();
