/* Same-company inventory is a separate, read-only server projection. */
(()=>{'use strict';
 if(window.SnoteCompanyListings)return;
 const TEXT_KEYS=Object.freeze(['id','ownerId','dealerName','model','plate','make','group','generation','grade','subgrade','year','yearMonth','color','fuel','transmission','displacement','vin','registrationFormat','manufactureYearMonth','parkingLocation']);
 const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,PAGE_SIZE=15,SORT_KEY='dom-companyListings-snote-company-listings-table';
 const number=new Intl.NumberFormat('ko-KR');let active=null;
 const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
 const text=value=>(typeof value==='string'||typeof value==='number')?String(value).replace(/[\u0000-\u001f\u007f]/g,'').slice(0,240):'';
 const normalized=value=>String(value||'').normalize('NFKC').toLocaleLowerCase('ko').replace(/\s+/g,'');
 const drawing=(name)=>{const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');for(const[k,v]of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.6','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}))svg.setAttribute(k,v);const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',name==='refresh'?'M20 5v6h-6M4 19v-6h6M5.5 8a7 7 0 0 1 11.6-2L20 9M4 15l2.9 3A7 7 0 0 0 18.5 16':name==='search'?'M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0':'m8 5 7 7-7 7');svg.append(p);return svg;};
 const current=s=>{try{return active===s&&s.live&&s.page.isConnected&&s.host.contains(s.page)&&s.bridge.current(s.context)===true;}catch{return false;}};
 function record(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||typeof raw.id!=='string'||!raw.id||raw.id.length>200||!UUID.test(raw.ownerId||'')||!['판매중','계약중'].includes(raw.status)||raw.moneyUnit!=='KRW')throw Error('INVALID_LISTING');
  const row={};for(const key of TEXT_KEYS){if(raw[key]!==null&&raw[key]!==undefined&&!['string','number'].includes(typeof raw[key]))throw Error('INVALID_LISTING');row[key]=text(raw[key]);}
  row.status=raw.status;row.moneyUnit='KRW';
  const km=typeof raw.km==='string'&&/^(?:\d{1,9}|\d{1,3}(?:,\d{3}){1,2})(?:\.\d+)?$/.test(raw.km)?Number(raw.km.replace(/,/g,'')):raw.km;
  row.km=typeof km==='number'&&Number.isFinite(km)&&km>=0?km:null;
  if(raw.sell!==null&&(!Number.isSafeInteger(raw.sell)||raw.sell<0))throw Error('INVALID_LISTING');row.sell=raw.sell;
  return Object.freeze(row);
 }
 const key=row=>JSON.stringify([row.ownerId,row.id]);
 const year=row=>window.SnoteVehicleYear?.label?.(row,{empty:'미등록'})||((row.year||'').replace(/^20(?=\d{2}$)/,'')||'미등록');
 const money=row=>row.sell===null?'미등록':number.format(row.sell)+'원';
 const mileage=row=>row.km===null?'미등록':number.format(row.km)+' km';
 const model=row=>row.model||[row.make,row.group,row.generation].filter(Boolean).join(' ')||'차량정보 미등록';
 const grade=row=>[row.grade,row.subgrade].filter(Boolean).join(' · ');
 function message(s,value,state='idle'){s.message.textContent=value;s.message.dataset.state=state;s.message.hidden=!value;}
 function closeDetail(s,restore=true){if(!s.dialog)return;const dialog=s.dialog,opener=s.opener;s.dialog=null;s.openKey=null;s.opener=null;try{if(dialog.open)dialog.close();}catch{}dialog.replaceChildren();dialog.remove();if(restore&&current(s)){const target=opener?.isConnected?opener:s.search;if(target?.getClientRects().length)target.focus({preventScroll:true});}}
 function reset(){const s=active;if(!s)return;active=null;s.live=false;s.ticket++;clearInterval(s.guard);clearTimeout(s.timer);s.controller?.abort();closeDetail(s,false);s.rows=[];s.fingerprint='';window.SnoteListSort?.unbind?.(SORT_KEY);window.SnoteListSort?.reset?.(SORT_KEY);s.page.replaceChildren();s.page.remove();}
 function badge(row){return node('span','company-listing-status'+(row.status==='계약중'?' is-contract':''),row.status);}
 function brand(row){const e=node('small','company-listing-brand'),emblem=window.SnoteManufacturerIcons?.create?.(row.make,row.model);if(emblem)e.append(emblem);e.append(document.createTextNode(row.make||'제조사 미등록'));return e;}
 function fillDetail(s,row){
  const content=s.dialog?.querySelector('.company-listing-detail-body');if(!content)return;content.replaceChildren();
  const top=node('header','company-listing-detail-head'),copy=node('div');copy.append(node('p','company-listing-detail-plate',row.plate||'차량번호 미등록'),node('h2','',model(row)),brand(row));top.append(copy,badge(row));
  const price=node('div','company-listing-detail-price');price.append(node('span','','판매 예정가'),node('strong','',money(row)));
  const info=node('section','company-listing-info');info.append(node('h3','','차량정보'));const fields=node('dl');
  const entries=[['차량번호',row.plate],['담당 딜러',row.dealerName],['제조사',row.make],['차명',row.model],['모델',row.group],['세부모델',row.generation],['등급',grade(row)],['연식',year(row)],['제작연월',row.manufactureYearMonth],['주행거리',mileage(row)],['색상',row.color],['연료',row.fuel],['변속기',row.transmission],['배기량',row.displacement?row.displacement+' cc':''],['차대번호',row.vin],['형식',row.registrationFormat],['주차위치',row.parkingLocation]];
  for(const[label,value]of entries){const group=node('div');group.append(node('dt','',label),node('dd','',value||'미등록'));fields.append(group);}info.append(fields);content.append(top,price,info);
 }
 function openDetail(s,row,opener){
  if(!current(s))return reconcile(s);if(!s.rows.includes(row))return;closeDetail(s,false);
  const dialog=node('dialog','company-listing-detail');dialog.id='snote-company-listing-detail';dialog.setAttribute('aria-label','상사 매물 차량정보');
  const close=node('button','company-listing-close close-button','×');close.type='button';close.setAttribute('aria-label','닫기');close.title='닫기';close.addEventListener('click',()=>closeDetail(s));
  const content=node('div','company-listing-detail-body');dialog.append(close,content);s.dialog=dialog;s.openKey=key(row);s.opener=opener;document.body.append(dialog);fillDetail(s,row);
  dialog.addEventListener('cancel',event=>{event.preventDefault();closeDetail(s);});dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)closeDetail(s);}});
  dialog.showModal();close.focus({preventScroll:true});window.SnoteCloseControls?.refresh?.();
 }
 function render(s){
  if(!current(s))return reconcile(s);const query=normalized(s.search.value),status=s.status.value;
  const filtered=s.rows.filter(row=>(status==='all'||row.status===status)&&(!query||[row.plate,row.model,row.make,row.group,row.generation,row.grade,row.subgrade,row.dealerName].some(value=>normalized(value).includes(query))));
  const rows=window.SnoteListSort?.apply?.(filtered,SORT_KEY)||filtered;
  s.count.textContent=number.format(rows.length)+'대';s.pageNumber=Math.max(0,Math.min(s.pageNumber,Math.ceil(rows.length/PAGE_SIZE)-1));const visible=rows.slice(s.pageNumber*PAGE_SIZE,(s.pageNumber+1)*PAGE_SIZE);
  s.body.replaceChildren();
  for(const row of visible){
   const tr=node('tr','company-listing-row');tr.dataset.companyVehicle=key(row);tr.tabIndex=0;tr.setAttribute('role','button');tr.setAttribute('aria-label',(row.plate||model(row))+' 차량정보 보기');
   tr.addEventListener('click',()=>openDetail(s,row,tr));tr.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();openDetail(s,row,tr);}});
   const vehicle=node('td','company-listing-name');vehicle.append(node('strong','',model(row)),brand(row));if(grade(row))vehicle.append(node('small','company-listing-grade',grade(row)));
   const plate=node('td','company-listing-plate',row.plate||'미등록'),spec=node('td','company-listing-spec');spec.append(node('span','',year(row)),node('small','',[mileage(row),row.fuel,row.color].filter(Boolean).join(' · ')));
   const dealer=node('td','company-listing-dealer',row.dealerName||'미등록'),price=node('td','company-listing-price',money(row)),state=node('td','company-listing-state');state.append(badge(row));
   tr.append(vehicle,plate,spec,dealer,price,state);s.body.append(tr);
  }
  s.empty.hidden=!!rows.length||s.loading&&!s.loaded;s.empty.textContent=s.rows.length?'검색 결과가 없습니다.':'등록된 상사 매물이 없습니다.';
  s.paging.hidden=rows.length<=PAGE_SIZE;s.prev.disabled=s.pageNumber===0;s.next.disabled=(s.pageNumber+1)*PAGE_SIZE>=rows.length;s.position.textContent=(s.pageNumber+1)+' / '+Math.max(1,Math.ceil(rows.length/PAGE_SIZE));
 }
 async function load(s){
  if(!current(s))return reconcile(s);if(s.loading)return s.task;
  s.loading=true;s.refresh.disabled=true;s.page.setAttribute('aria-busy','true');message(s,s.loaded?'':'상사 매물을 불러오는 중입니다.');s.retry.hidden=true;
  const ticket=++s.ticket,controller=new AbortController();s.controller=controller;
  s.task=(async()=>{try{
   const raw=await Promise.race([s.bridge.load(s.context,{signal:controller.signal}),new Promise((_,reject)=>{s.timer=setTimeout(()=>{controller.abort();reject(Error('LISTING_TIMEOUT'));},15000);})]);
   if(!current(s)||ticket!==s.ticket)return;
   if(!raw||raw.companyId!==s.context.companyId||!Array.isArray(raw.vehicles)||raw.complete!==true||raw.vehicles.length>5000)throw Error('INVALID_LISTINGS');
   const rows=raw.vehicles.map(record),unique=new Set();for(const row of rows){const id=key(row);if(unique.has(id))throw Error('DUPLICATE_LISTING');unique.add(id);}
   const fingerprint=JSON.stringify(rows);s.loaded=true;s.lastLoaded=Date.now();message(s,'');
   if(fingerprint!==s.fingerprint){s.rows=rows;s.fingerprint=fingerprint;render(s);if(s.dialog){const row=rows.find(row=>key(row)===s.openKey);if(row)fillDetail(s,row);else closeDetail(s);}}

  }catch(error){if(current(s)&&ticket===s.ticket){const code=String(error?.code||error?.message||'');if(['FORBIDDEN','CONTEXT_CHANGED','42501','SNOTE_PROFILE_CONTEXT','INVALID_RESPONSE','INVALID_LISTING','INVALID_LISTINGS','DUPLICATE_LISTING','TOO_LARGE','SETUP_REQUIRED'].includes(code)||[401,403].includes(error?.status)){closeDetail(s);s.rows=[];s.loaded=false;s.fingerprint='';s.pageNumber=0;render(s);}message(s,code==='FORBIDDEN'?'상사 매물의 조회 권한을 확인하지 못했습니다. 다시 로그인한 뒤 확인해 주세요.':code==='TOO_LARGE'?'상사 매물 전체 목록을 표시하지 못했습니다. 잠시 후 다시 확인해 주세요.':s.loaded?'최신 목록을 확인하지 못했습니다. 다시 불러와 주세요.':'상사 매물을 불러오지 못했습니다. 다시 시도해 주세요.','error');s.retry.hidden=false;}}
  finally{clearTimeout(s.timer);s.timer=null;if(ticket===s.ticket){s.loading=false;s.task=null;s.controller=null;if(current(s)){s.refresh.disabled=false;s.page.removeAttribute('aria-busy');if(!s.loaded)s.empty.hidden=true;if(s.queued){s.queued=false;void load(s);}}else if(active===s)reconcile(s);}}})();return s.task;
 }
 function mount(host,{bridge}={}){
  const context=bridge?.context?.();if(!(host instanceof Element)||!context||context.ready!==true||!['dealer','admin','accountant'].includes(context.role)||bridge.current?.(context)!==true)return false;
  if(active?.host===host&&active.bridge===bridge&&current(active))return true;reset();
  const page=node('section','company-listings');page.id='snote-company-listings';page.setAttribute('aria-label','상사 매물');
  const head=node('header','company-listings-heading'),heading=node('div'),title=node('h2','','상사 매물'),count=node('span','company-listings-count','0대');count.dataset.companyCount='';title.append(count);heading.append(title);head.append(heading);
  const tools=node('div','company-listings-tools'),searchBox=node('label','company-listings-search search'),search=node('input');search.type='search';search.dataset.companySearch='';search.maxLength=120;search.autocomplete='off';search.placeholder='차량번호 · 차명 · 딜러 검색';search.setAttribute('aria-label','상사 매물 검색');searchBox.append(drawing('search'),search);
  const status=node('select');status.dataset.companyStatus='';status.setAttribute('aria-label','차량 상태');for(const[value,label]of [['all','전체 상태'],['판매중','판매중'],['계약중','계약중']]){const option=node('option','',label);option.value=value;status.append(option);}
  const refresh=node('button','company-listings-refresh');refresh.type='button';refresh.setAttribute('aria-label','상사 매물 새로고침');refresh.title='새로고침';refresh.append(drawing('refresh'));tools.append(searchBox,status,refresh);
  const statusMessage=node('p','company-listings-message');statusMessage.setAttribute('role','status');statusMessage.setAttribute('aria-live','polite');statusMessage.hidden=true;
  const retry=node('button','company-listings-retry','다시 불러오기');retry.type='button';retry.dataset.companyRetry='';retry.hidden=true;
  const wrap=node('div','company-listings-table-wrap'),table=node('table','company-listings-table'),thead=node('thead'),tr=node('tr');for(const label of ['차량','차량번호','차량정보','담당 딜러','판매 예정가','상태']){const th=node('th','',label);th.scope='col';tr.append(th);}thead.append(tr);const body=node('tbody');table.id='snote-company-listings-table';table.append(thead,body);wrap.append(table);
  const empty=node('p','company-listings-empty');empty.hidden=true;
  const paging=node('nav','company-listings-pagination');paging.hidden=true;paging.setAttribute('aria-label','상사 매물 페이지');const prev=node('button','','이전'),next=node('button','','다음'),position=node('span');prev.type=next.type='button';paging.append(prev,position,next);
  page.append(head,tools,statusMessage,retry,wrap,empty,paging);host.replaceChildren(page);
  const s={host,page,bridge,context,search,status,refresh,message:statusMessage,retry,body,count,empty,paging,prev,next,position,rows:[],fingerprint:'',pageNumber:0,ticket:0,guard:null,timer:null,live:true,loading:false,loaded:false,lastLoaded:0,dialog:null};active=s;
  window.SnoteListSort?.values?.(SORT_KEY,(row,_label,column)=>[model(row),row.plate,year(row),row.dealerName,row.sell,row.status][column]??'');window.SnoteListSort?.bind?.(SORT_KEY,()=>{if(current(s)){s.pageNumber=0;render(s);}});
  search.addEventListener('input',()=>{s.pageNumber=0;render(s);});status.addEventListener('change',()=>{s.pageNumber=0;render(s);});refresh.addEventListener('click',()=>void load(s));retry.addEventListener('click',()=>void load(s));prev.addEventListener('click',()=>{s.pageNumber--;render(s);});next.addEventListener('click',()=>{s.pageNumber++;render(s);});
  s.guard=setInterval(()=>{if(!current(s))reconcile(s);},300);void load(s);return true;
 }
 function reconcile(s){if(active!==s)return;const host=s.host,bridge=s.bridge;reset();if(host.isConnected){try{const context=bridge.context?.();if(context&&bridge.current(context)===true)mount(host,{bridge});}catch{}}}
 const refreshVisible=()=>{const s=active;if(!s||!current(s))return;if(s.loading){s.queued=true;return;}void load(s);};
 addEventListener('snote:sales-data-changed',refreshVisible);
 addEventListener('focus',()=>{if(active&&current(active)&&Date.now()-active.lastLoaded>5000)refreshVisible();});
 addEventListener('snote:route-changed',()=>{if(active&&!current(active))reconcile(active);});
 for(const event of ['snote:auth-reset','pagehide'])addEventListener(event,reset);
 window.SnoteCompanyListings=Object.freeze({mount,reset,refresh:refreshVisible});
})();
