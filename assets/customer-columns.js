/* v2.366: 고객 관리 — purchase and sales columns share one header layout, one search style and
   the same controls: a single list/card toggle icon in each heading, and sorting by clicking a
   table heading (the sort drop-downs and direction arrows are gone). The original controls stay
   in the DOM, hidden, and are driven by click/change so their existing logic is unchanged. */
(()=>{
 'use strict';
 if(window.SnoteCustomerColumns)return;
 const SVG='http://www.w3.org/2000/svg';
 const ICONS={list:'<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',cards:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>'};
 const PURCHASE_SORT=['customerName','plate','amountWon','date'];
 const COLUMNS=[
  {column:'.snote-customer-column-purchase',heading:'.pcf-customer-head',group:'.pcf-customer-views',mode:b=>b.dataset.purchaseCustomerView,name:'매입 고객'},
  {column:'.snote-customer-column-sales',heading:'.snote-customer-panel-heading',group:'.snote-customer-view-toggle',mode:b=>b.dataset.customerViewChoice,name:'판매 고객'}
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
  const heading=column.querySelector(spec.heading);if(!heading)return;
  let button=heading.querySelector(':scope>.snote-customer-view-one');
  if(!button){
   button=document.createElement('button');button.type='button';button.className='snote-customer-view-one snote-icon-interactive snote-flat-icon-control';
   button.addEventListener('click',()=>{const state=current(spec,column);state?.buttons.find(b=>spec.mode(b)!==state.mode)?.click();paint(button,spec,column);});
   heading.append(button);
  }
  paint(button,spec,column);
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
  let row=column.querySelector(':scope .snote-customer-sort-chips');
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
 window.SnoteCustomerColumns={refresh:apply};
})();
