/* Customer columns share a search row, trash and view controls. The original
   sorting and view selectors stay in the DOM and handle the actual changes. */
(()=>{
 'use strict';
 if(window.SnoteCustomerColumns)return;
 const SVG='http://www.w3.org/2000/svg';
 const ICONS={list:'<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',cards:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>'};
 const PURCHASE_SORT=['customerName','plate','amountWon','date'];
 const COLUMNS=[
  {column:'.snote-customer-column-purchase',tools:'.pcf-customer-tools',group:'.pcf-customer-views',mode:b=>b.dataset.purchaseCustomerView,name:'매입 고객'},
  {column:'.snote-customer-column-sales',tools:'.snote-customer-search',group:'.snote-customer-view-toggle',mode:b=>b.dataset.customerViewChoice,name:'판매 고객'}
 ];

 function current(spec,column){
  const group=column.querySelector(spec.group);if(!group)return null;
  const buttons=[...group.querySelectorAll('button')].filter(b=>spec.mode(b));
  const active=buttons.find(b=>b.getAttribute('aria-pressed')==='true')||buttons[0];
  return active?{buttons,mode:spec.mode(active)}:null;
 }
 function paint(button,spec,column){
  const state=current(spec,column);button.hidden=!state;if(!state)return;
  const next=state.mode==='cards'?'list':'cards',label=spec.name+' '+(next==='cards'?'카드 보기':'목록 보기');
  if(button.dataset.next===next)return;
  button.dataset.next=next;button.setAttribute('aria-label',label);button.dataset.tooltip=label;button.dataset.snoteIconHelp=label;button.dataset.snoteIconTitle=label;
  const svg=document.createElementNS(SVG,'svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.8');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');svg.innerHTML=ICONS[next];
  button.replaceChildren(svg);
 }
 // One icon per column; it shows the view it switches to and clicks that original button.
 function toggle(spec,column){
  const tools=column.querySelector(spec.tools);if(!tools)return;
  const archive=column.querySelector('.pcf-customer-head>.pcf-archive-view');
  if(archive)tools.append(archive);
  const input=tools.querySelector('input[type="search"]');
  if(input&&input.placeholder!=='검색')input.placeholder='검색';
  let button=tools.querySelector(':scope>.snote-customer-view-one');
  if(!button){
   button=document.createElement('button');button.type='button';button.className='snote-customer-view-one snote-icon-interactive snote-flat-icon-control';
   button.addEventListener('click',()=>{const state=current(spec,column);state?.buttons.find(b=>spec.mode(b)!==state.mode)?.click();paint(button,spec,column);});
   tools.append(button);
  }
  paint(button,spec,column);
 }
 // Only request the paged customer summaries allowed by the existing recycle
 // service. Do not copy archived records into the active customer data set.
 function mountSalesTrash(host,scope,isCurrent){
  const bridge=window.snoteRecycleBinBridge,view=host.querySelector('#snote-customer-view');
  if(!view||!scope||!bridge?.current(scope)||!scope.kinds?.includes('customer')||!isCurrent())return;
  const column=host.closest('.snote-customer-column-sales'),tools=view.querySelector('.snote-customer-search');
  const title=column.querySelector('#snote-sales-customers-title'),counts=column.querySelector('#snote-sales-customers-count');
  const element=(tag,cls,text)=>{const e=document.createElement(tag);e.className=cls;if(text!=null)e.textContent=text;return e;};
  const button=(label,cls,path)=>{
   const b=element('button',cls);b.type='button';b.setAttribute('aria-label',label);
   if(path)b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
   else b.textContent=label;
   return b;
  };
  const openLabel='판매 고객 휴지통 보기',backLabel='판매 고객 목록으로 돌아가기';
  const toggle=button(openLabel,'snote-sales-trash-toggle','M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7');
  toggle.setAttribute('aria-pressed','false');toggle.dataset.tooltip=openLabel;
  const label=element('label','search sales-trash-search'),input=element('input','');
  input.type='search';input.placeholder='검색';input.autocomplete='off';input.maxLength=120;input.setAttribute('aria-label','판매 고객 휴지통 검색');
  label.append(tools.querySelector('label.search svg').cloneNode(true),input);
  tools.querySelector('label.search').after(toggle);
  const count=element('span','sales-trash-count'),panel=element('section','sales-trash-panel');
  count.setAttribute('role','status');counts.append(count);
  panel.setAttribute('aria-label','삭제된 판매 고객');view.append(panel);
  let open=false,page=1,request=0,timer,busy=false,sort='deletedAt',direction='desc';
  const active=()=>open&&view.isConnected&&isCurrent();
  const message=text=>{const line=element('p','empty',text);line.setAttribute('role','status');panel.replaceChildren(line);};
  async function restore(item,origin){
   if(!active()||busy||!panel.contains(origin))return;
   const valid=()=>active()&&panel.contains(origin);
   busy=true;toggle.disabled=input.disabled=true;panel.inert=true;
   try{
    if(!await window.snoteConfirm('이 판매 고객을 목록으로 복원하시겠습니까?',{isCurrent:valid})||!valid())return;
    await bridge.restore(scope,{id:item.id});
    // A confirmed restore advances snote214CustomerView, invalidating the
    // previous list. Re-read from the server only in this same workspace.
    if(view.isConnected&&bridge.current(scope)&&typeof route!=='undefined'&&route==='users'){
     window.toast?.('판매 고객을 복원했습니다.');
     void window.buildCustomerManagement();
    }
   }catch(error){
    if(valid()){
     const notice=element('p','sales-trash-error',error?.userMessage||'복원 결과를 확인하지 못했습니다. 목록을 다시 확인해 주세요.');
     notice.setAttribute('role','alert');panel.querySelector('.sales-trash-error')?.remove();panel.prepend(notice);
    }
   }finally{
    busy=false;toggle.disabled=input.disabled=false;panel.inert=false;
    if(valid())origin.focus({preventScroll:true});
   }
  }
  async function load(){
   if(!active()||busy)return;
   const id=++request,query=input.value.trim();
   count.textContent='';message('불러오는 중…');
   try{
    const result=await bridge.list(scope,{kind:'customer',page,pageSize:20,query,sort,direction});
    if(!active()||id!==request)return;
    const {items,total}=result;
    if(!Array.isArray(items)||items.length>20||!Number.isSafeInteger(total)||total<items.length||
     items.some(r=>r?.kind!=='customer'||typeof r.id!=='string'||!r.id))throw Error('INVALID_RESPONSE');
    const pages=Math.max(1,Math.ceil(total/20));
    if(page>pages){page=pages;return load();}
    count.textContent=total.toLocaleString('ko-KR')+'명';
    if(!items.length){message(query?'검색 결과가 없습니다.':'판매 고객 휴지통이 비어 있습니다.');return;}
    const filters=element('div','snote-customer-sort-chips sales-trash-sort'),list=element('ul','sales-trash-items');
    for(const [key,name] of [['label','고객'],['deletedAt','삭제일']]){
     const b=button(name+(sort===key?(direction==='asc'?' ↑':' ↓'):''),'snote-customer-sort-chip');
     b.setAttribute('aria-pressed',String(sort===key));
     b.onclick=()=>{direction=sort===key&&direction==='asc'?'desc':'asc';sort=key;page=1;void load();};
     filters.append(b);
    }
    for(const item of items){
     const row=element('li','sales-trash-row'),info=element('div','sales-trash-info'),name=item.label||'이름 없는 고객';
     info.append(element('strong','',name));
     const date=new Date(item.deletedAt);
     const detail=[item.model,item.plate,scope.role==='admin'&&item.ownerName?'담당 '+item.ownerName:'',item.deletedAt&&Number.isFinite(+date)?date.toLocaleDateString('ko-KR')+' 삭제':''];
     info.append(element('small','',detail.filter(Boolean).join(' · ')));
     const action=button(name+' 복원','snote-list-action sales-trash-restore','M3 11a9 9 0 1 1 2.6 7M3 4v7h7M12 7v5l3 2');
     action.dataset.tooltip='판매 고객 복원';action.onclick=()=>void restore(item,action);
     row.append(info,action);list.append(row);
    }
    panel.replaceChildren(filters,list);
    if(pages>1){
     const nav=element('nav','sales-trash-pages'),prev=button('이전',''),next=button('다음','');
     nav.setAttribute('aria-label','판매 고객 휴지통 페이지');prev.disabled=page===1;next.disabled=page===pages;
     prev.onclick=()=>{page--;void load();};next.onclick=()=>{page++;void load();};
     nav.append(prev,element('span','',page+' / '+pages),next);panel.append(nav);
    }
   }catch{
    if(active()&&id===request){message('휴지통을 불러오지 못했습니다.');const retry=button('다시 시도','snote-customer-sort-chip');retry.onclick=load;panel.append(retry);}
   }
  }
  input.oninput=()=>{if(!active()||busy)return;clearTimeout(timer);++request;page=1;panel.replaceChildren();timer=setTimeout(load,220);};
  toggle.onclick=()=>{
   if(!view.isConnected||!isCurrent()||busy)return;
   clearTimeout(timer);++request;open=!open;page=1;input.value='';count.textContent='';panel.replaceChildren();
   column.dataset.archived=String(open);title.textContent=open?'판매 고객 휴지통':'판매 고객';
   toggle.setAttribute('aria-pressed',String(open));toggle.setAttribute('aria-label',open?backLabel:openLabel);
   toggle.dataset.tooltip=toggle.dataset.snoteIconHelp=toggle.dataset.snoteIconTitle=open?backLabel:openLabel;
   if(open){toggle.before(label);void load();}else label.remove();
  };
 }
 function purchaseSort(column,key){
  const section=column.querySelector('.pcf-customers'),select=section?.querySelector('.pcf-customer-sort select'),direction=section?.querySelector('.pcf-customer-sort .pcf-direction');
  if(!select||!direction)return;
  if(select.value===key){direction.click();section.dataset.snoteHeadingSort=String(-Number(section.dataset.snoteHeadingSort||1));}
  else{select.value=key;select.dispatchEvent(new Event('change',{bubbles:true}));section.dataset.snoteHeadingSort='1';}
  purchaseHeadings(column);chips(column);
 }
 // Purchase table: headings sort like the sales table (first click ascending, again reverses).
 function purchaseHeadings(column){
  const section=column.querySelector('.pcf-customers'),select=section?.querySelector('.pcf-customer-sort select'),direction=section?.querySelector('.pcf-customer-sort .pcf-direction');
  const cells=section?[...section.querySelectorAll('.pcf-table thead th')]:[];if(!select||!direction||cells.length<4)return;
  if(!section.dataset.snoteHeadingSort)section.dataset.snoteHeadingSort='1';
  if(!select.value)section.dataset.snoteHeadingSort='1';
  cells.forEach((th,i)=>{
   const key=PURCHASE_SORT[i];if(!key)return;
   let button=th.querySelector(':scope>.snote-sort-header');
   if(!button){
    const text=th.textContent.trim();button=document.createElement('button');button.type='button';button.className='snote-sort-header';
    const label=document.createElement('span');label.textContent=text;const arrow=document.createElement('span');arrow.className='snote-sort-arrow';arrow.setAttribute('aria-hidden','true');button.append(label,arrow);
    th.replaceChildren(button);th.dataset.sortLabel=text;
    button.addEventListener('click',()=>purchaseSort(column,key));
   }
   const active=select.value===key,up=section.dataset.snoteHeadingSort!=='-1';
   const sort=active?(up?'ascending':'descending'):'none';if(th.getAttribute('aria-sort')!==sort)th.setAttribute('aria-sort',sort);
   const arrow=button.querySelector('.snote-sort-arrow'),glyph=active?(up?'↑':'↓'):'';if(arrow.textContent!==glyph)arrow.textContent=glyph;
   button.setAttribute('aria-label',th.dataset.sortLabel+' '+(active&&up?'내림차순':'오름차순')+' 정렬');
  });
  const last=cells[cells.length-1];if(last&&last.textContent.trim()==='자료')last.textContent='관리';
  for(const cell of section.querySelectorAll('td[data-label="자료"]'))cell.dataset.label='관리';
 }
 // Where the table headings are not shown (phones, card view), one compact row of column names
 // sorts instead — never both at once. Purchase drives its original sort; sales clicks the
 // original (hidden) heading button, so both keep their own sorting logic.
 const visible=e=>!!e&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden';
 function chips(column){
  const purchase=column.classList.contains('snote-customer-column-purchase');
  const table=column.querySelector(purchase?'.pcf-table':'.zc72-customers table');
  const anchor=column.querySelector(purchase?'.pcf-customer-tools':'.snote-customer-search');
  if(!table||!anchor)return;
  const heads=[...table.querySelectorAll('thead th')].filter((th,i)=>purchase?i<PURCHASE_SORT.length:th.querySelector('.snote-sort-header')&&th.dataset.sortLabel!=='관리');
  let row=column.querySelector(':scope .snote-customer-sort-chips:not(.sales-trash-sort)');
  if(!row||row.previousElementSibling!==anchor){
   row?.remove();row=document.createElement('div');row.className='snote-customer-sort-chips';row.setAttribute('role','group');
   row.setAttribute('aria-label',(purchase?'매입':'판매')+' 고객 정렬');anchor.after(row);
  }
  const show=heads.length>0&&!visible(table.tHead);
  if(row.hidden===show)row.hidden=!show;
  if(!show)return;
  const labels=heads.map(th=>th.dataset.sortLabel||th.textContent.trim());
  if(row.dataset.labels!==labels.join('|')){
   row.dataset.labels=labels.join('|');row.replaceChildren();
   heads.forEach((th,i)=>{const b=document.createElement('button');b.type='button';b.className='snote-customer-sort-chip';b.dataset.index=String(i);
    const t=document.createElement('span');t.textContent=labels[i];const a=document.createElement('span');a.className='snote-sort-arrow';a.setAttribute('aria-hidden','true');b.append(t,a);
    b.addEventListener('click',()=>{const cell=[...table.querySelectorAll('thead th')].filter((x,j)=>purchase?j<PURCHASE_SORT.length:x.querySelector('.snote-sort-header')&&x.dataset.sortLabel!=='관리')[i];
     if(purchase)purchaseSort(column,PURCHASE_SORT[i]);else cell?.querySelector('.snote-sort-header')?.click();schedule();});
    row.append(b);});
  }
  [...row.children].forEach((b,i)=>{const sort=heads[i]?.getAttribute('aria-sort')||'none',on=sort!=='none',glyph=on?(sort==='ascending'?'↑':'↓'):'';
   if(b.getAttribute('aria-pressed')!==String(on))b.setAttribute('aria-pressed',String(on));
   const a=b.querySelector('.snote-sort-arrow');if(a.textContent!==glyph)a.textContent=glyph;
   const label=labels[i]+' '+(on&&sort==='ascending'?'내림차순':'오름차순')+' 정렬';if(b.getAttribute('aria-label')!==label)b.setAttribute('aria-label',label);});
 }
 let queued=false;
 function apply(){
  queued=false;
  const root=document.getElementById('snote-customer-columns');if(!root)return;
  for(const spec of COLUMNS){const column=root.querySelector(spec.column);if(column)toggle(spec,column);}
  const purchase=root.querySelector('.snote-customer-column-purchase');if(purchase)purchaseHeadings(purchase);
  for(const column of root.querySelectorAll('.snote-customer-column-purchase,.snote-customer-column-sales'))chips(column);
 }
 function schedule(){if(!queued){queued=true;queueMicrotask(apply);}}
 new MutationObserver(schedule).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['aria-pressed','aria-sort','data-customer-view']});
 addEventListener('resize',schedule,{passive:true});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',schedule,{once:true});else schedule();
 window.SnoteCustomerColumns={refresh:apply,mountSalesTrash};
})();
