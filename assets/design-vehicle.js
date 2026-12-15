/* Vehicle detail presentation. Existing fields, controls, permissions and save paths stay authoritative. */
(()=>{
 'use strict';
 if(window.SnoteVehicleDetailPresentation)return;
 const root=document.getElementById('vehicle-overlay');if(!root)return;
 const byId=id=>document.getElementById(id),text=(node,value)=>{const next=String(value??'');if(node&&node.textContent!==next)node.textContent=next;};
 function contractDay(value){
  if(typeof value!=='string')return '';const parts=/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(value.trim());if(!parts)return '';
  const day=parts[1]+'-'+parts[2].padStart(2,'0')+'-'+parts[3].padStart(2,'0');return window.SnoteSaleValidation?.date?.(day)===true?day:'';
 }
 const tabs=[['basic','차량정보'],['money','비용·정산'],['documents','사진·서류']];
 const captions=new Map([['vehicle-header-save','변경사항 저장'],['vehicle-encar-check','엔카'],['vehicle-header-share','공유'],['vehicle-header-received-leave','공유 취소']]);
 const documentKinds=['registration','inspection1','inspection2'];
 let selected='basic',lastKey=null,wasOpen=false,frame=0;
 const panels=new Map();let actions,footer,primary,primaryCaption,nav,summary,documentCount;
 function node(tag,className,id){const value=document.createElement(tag);if(className)value.className=className;if(id)value.id=id;return value;}
 function snapshot(){try{const value=window.snoteVehicleDetailPresentation?.();return value&&typeof value==='object'?value:null;}catch{return null;}}
 function available(button){return !!button&&!button.hidden&&!button.disabled&&button.getAttribute('aria-disabled')!=='true'&&!button.closest('[hidden]');}
 function labelActions(){for(const button of actions?.querySelectorAll('button.vehicle-header-action')||[]){const label=captions.get(button.id)||(button.classList.contains('contract-launch')?'판매진행':button.classList.contains('quote-launch')?'견적서':'');if(!label)continue;let caption=button.querySelector('.design-vehicle-action-label');if(!caption){caption=node('span','design-vehicle-action-label');caption.setAttribute('aria-hidden','true');button.append(caption);}text(caption,label);}}
 function mount(){
  if(footer)return true;
  const modal=root.querySelector('.vehicle-modal'),heading=root.querySelector('.vehicle-heading'),body=root.querySelector('.vehicle-body'),info=root.querySelector('.vehicle-info-column'),media=root.querySelector('.vehicle-media-grid'),documentPanel=media?.querySelector('.vehicle-document-panel'),cost=byId('car-cost-section');actions=byId('vehicle-header-actions');
  if(!modal||!heading||!body||!info||!media||!documentPanel||!cost||!actions)return false;
  summary=byId('design-vehicle-summary')||node('div','design-vehicle-summary','design-vehicle-summary');summary.replaceChildren();
  const identity=node('div','design-vehicle-summary-identity'),plate=node('strong',null,'design-vehicle-plate'),status=node('span','design-vehicle-status','design-vehicle-status'),contractDate=node('span','design-vehicle-contract-date','design-vehicle-contract-date'),contractLabel=node('span'),contractTime=node('time',null,'design-vehicle-contract-day');text(contractLabel,'계약일');contractDate.hidden=true;contractDate.append(contractLabel,contractTime);identity.append(plate,status,contractDate);
  const amount=node('div','design-vehicle-summary-amount'),amountLabel=node('span',null,'design-vehicle-price-label'),price=node('strong',null,'design-vehicle-price');amount.append(amountLabel,price);summary.append(identity,amount);const prices=heading.querySelector('.vehicle-header-prices');if(prices)summary.append(prices);heading.insertBefore(summary,byId('vehicle-meta'));
  nav=byId('design-vehicle-tabs')||node('div','design-vehicle-tabs','design-vehicle-tabs');nav.replaceChildren();nav.setAttribute('role','tablist');nav.setAttribute('aria-label','차량 상세 항목');heading.append(nav);
  const basic=node('section','design-vehicle-panel design-vehicle-summary-panel','design-vehicle-panel-basic');
  const overview=byId('vehicle-overview'),accounting=byId('acct-readonly-panel');if(overview)basic.append(overview);if(accounting)basic.append(accounting);
  media.classList.remove('design-vehicle-panel','design-vehicle-inactive');media.removeAttribute('aria-hidden');if(media.getAttribute('role')==='tabpanel'){media.removeAttribute('role');media.removeAttribute('aria-labelledby');}
  const documents=node('section','design-vehicle-documents-panel','design-vehicle-panel-documents');documents.append(media);cost.after(documents);
  basic.append(info);body.prepend(basic);panels.set('basic',basic);panels.set('money',cost);panels.set('documents',documents);
  for(const [key,label]of tabs){const panel=panels.get(key);if(!panel.id)panel.id='design-vehicle-panel-'+key;panel.classList.add('design-vehicle-panel');panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby','design-vehicle-tab-'+key);const button=node('button');button.type='button';button.id='design-vehicle-tab-'+key;button.dataset.vehicleTab=key;button.setAttribute('role','tab');button.setAttribute('aria-controls',panel.id);text(button,label);if(key==='documents'){button.append(document.createTextNode(' '));documentCount=node('span','design-vehicle-document-count','design-vehicle-documents-count');documentCount.setAttribute('aria-hidden','true');button.append(documentCount);}button.addEventListener('click',()=>select(key));nav.append(button);}
  nav.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)||!event.target.matches('[data-vehicle-tab]'))return;const buttons=[...nav.querySelectorAll('button:not([hidden])')];if(!buttons.length)return;event.preventDefault();const at=buttons.indexOf(event.target),next=event.key==='Home'?0:event.key==='End'?buttons.length-1:(at+(event.key==='ArrowRight'?1:-1)+buttons.length)%buttons.length;if(select(buttons[next].dataset.vehicleTab))buttons[next].focus();});
  footer=node('footer','design-vehicle-footer','design-vehicle-footer');footer.setAttribute('aria-label','차량 작업');footer.append(actions);primary=node('button','design-vehicle-primary','design-vehicle-primary');primary.type='button';primaryCaption=node('span','design-vehicle-primary-label');primary.append(primaryCaption);primary.hidden=true;primary.addEventListener('click',()=>{const value=snapshot(),target=primaryTarget(value);if(!value||value.key!==lastKey||!root.classList.contains('open')||value.busy||!target||!available(target))return;target.click();});footer.append(primary);modal.append(footer);
  for(const button of [byId('vehicle-header-save'),actions.querySelector('.contract-launch')])button?.classList.add('design-vehicle-proxy-source');
  new MutationObserver(schedule).observe(actions,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','disabled','aria-disabled']});
  root.dataset.designWorkflow='true';return true;
 }
 function primaryTarget(value){
  if(!value||value.busy)return null;
  if(value.dirty&&value.canSave===true){const button=value.accountant?root.querySelector('#acct-readonly-panel .acct-edit-actions button'):byId('vehicle-header-save');return available(button)?button:null;}
  const sale=actions?.querySelector('.contract-launch');return !value.dirty&&value.canSale===true&&available(sale)?sale:null;
 }
 function select(key){const value=snapshot();if(!value||value.key!==lastKey||!root.classList.contains('open')||!panels.has(key)||value.accountant&&key!=='basic')return false;selected=key;applyTabs(value);const body=root.querySelector('.vehicle-body');if(body)body.scrollTop=0;return true;}
 function applyTabs(value){
  const accounting=value?.accountant===true;if(accounting)selected='basic';nav.hidden=accounting;
  for(const [key]of tabs){const panel=panels.get(key),button=byId('design-vehicle-tab-'+key),inactive=key!==selected||accounting&&key!=='basic';panel.classList.toggle('design-vehicle-inactive',inactive);if(panel.getAttribute('aria-hidden')!==String(inactive))panel.setAttribute('aria-hidden',String(inactive));button.hidden=accounting&&key!=='basic';if(button.getAttribute('aria-selected')!==String(!inactive))button.setAttribute('aria-selected',String(!inactive));button.tabIndex=inactive?-1:0;}
 }
 function refresh(){
  frame=0;const value=snapshot(),open=root.classList.contains('open');if(!value){if(primary)primary.hidden=true;if(!open)wasOpen=false;return;}if(!mount())return;
  if(!open||!value){primary.hidden=true;wasOpen=open;return;}
  if(!wasOpen||value.key!==lastKey){selected='basic';const body=root.querySelector('.vehicle-body');if(body)body.scrollTop=0;}
  wasOpen=true;lastKey=value.key;root.dataset.designAccountant=String(value.accountant===true);root.dataset.designShared=String(value.shared===true);
  if(window.SnoteManufacturerIcons)window.SnoteManufacturerIcons.setLabel(byId('vehicle-title'),value.make,value.model||'차량 상세');else text(byId('vehicle-title'),value.model||'차량 상세');byId('vehicle-title')?.setAttribute('title',value.model||'차량 상세');text(byId('design-vehicle-plate'),value.plate||'차량번호 미입력');text(byId('design-vehicle-status'),value.status||'상태 미확인');byId('design-vehicle-status').dataset.status=value.status==='판매완료'?'sold':value.status==='계약중'?'contract':value.status==='판매중'?'stock':'unknown';text(byId('design-vehicle-price-label'),value.amountLabel||'금액');text(byId('design-vehicle-price'),value.amountText||'—');
  const contractDate=byId('design-vehicle-contract-date'),contractTime=byId('design-vehicle-contract-day'),contracting=value.status==='계약중',day=contracting?contractDay(value.contractAt):'';contractDate.hidden=!contracting;text(contractTime,contracting?day||'확인 필요':'');if(day)contractTime.setAttribute('datetime',day);else contractTime.removeAttribute('datetime');
  const meta=byId('vehicle-meta');if(meta&&value.plate)text(meta,meta.textContent.split(/\s*·\s*/).filter(part=>part.trim()!==value.plate.trim()).join(' · '));
  const states=documentKinds.map(kind=>(value.documents||value.docs)?.[kind]),documentsPending=states.some(status=>status!=='present'&&status!=='missing'),count=states.filter(status=>status==='present').length,documentTab=byId('design-vehicle-tab-documents');text(documentCount,documentsPending?'…':count);documentTab.setAttribute('aria-busy',String(documentsPending));documentTab.setAttribute('aria-label',documentsPending?'사진·서류 등록 현황 확인 중':'사진·서류 · 서류 3개 중 '+count+'개 등록');
  // Budget both price columns for the wider value, including grouping marks.
  // The mobile stylesheet alone consumes this estimate. Keep the amounts intact.
  const prices=root.querySelector('.vehicle-header-prices');
  if(prices){
   const ems=[...prices.querySelectorAll('.detail-money-input')].map(input=>{
    const digits=input.value.replace(/\D/g,'').length;
    return digits*.64+(input.value.length-digits)*.30;
   });
   prices.style.setProperty('--price-ems',String(Math.max(5,...ems)));
  }
  labelActions();applyTabs(value);
  const accountingSave=root.querySelector('#acct-readonly-panel .acct-edit-actions button');accountingSave?.classList.add('design-vehicle-proxy-source');
  const target=primaryTarget(value),pending=value.busy===true&&!primary.hidden;primary.hidden=!target&&!pending;primary.disabled=!!value.busy||!target;if(target){const sale=target===actions.querySelector('.contract-launch'),saleLabel=typeof value.saleLabel==='string'&&value.saleLabel.trim()?value.saleLabel.trim():value.status==='판매완료'?'계약·고객 보기':value.status==='계약중'?'계약 이어가기':'판매 진행';text(primaryCaption,sale?saleLabel:'변경사항 저장');primary.dataset.action=sale?'sale':'save';}
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(refresh);}
 new MutationObserver(schedule).observe(root,{attributes:true,attributeFilter:['class','aria-hidden','aria-busy']});
 root.addEventListener('input',schedule);root.addEventListener('change',schedule);
 window.addEventListener('snote:vehicle-documents-ready',schedule);
 const controller=Object.freeze({refresh:schedule});window.SnoteVehicleDetailPresentation=controller;window.SnoteDesignVehicle=controller;refresh();
})();
