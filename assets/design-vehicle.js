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
 const tabs=[['basic','차량정보·서류'],['money','비용·정산']];
 const captions=new Map([['vehicle-header-save','변경사항 저장'],['vehicle-encar-check','엔카'],['vehicle-header-share','공유'],['vehicle-header-delete','차량 삭제'],['vehicle-header-received-leave','공유 취소']]);
 const documentNames={registration:'자동차등록증',inspection1:'성능지 1장',inspection2:'성능지 2장'},documentStates={present:'등록됨',missing:'미등록',unknown:'확인 필요'};
 let selected='basic',lastKey=null,wasOpen=false,frame=0,menuOpen=false;
 const panels=new Map();let actions,footer,primary,primaryCaption,more,menu,nav,summary,documents;
 function node(tag,className,id){const value=document.createElement(tag);if(className)value.className=className;if(id)value.id=id;return value;}
 function snapshot(){try{const value=window.snoteVehicleDetailPresentation?.();return value&&typeof value==='object'?value:null;}catch{return null;}}
 function available(button){const hidden=button?.closest('[hidden]');return !!button&&!button.hidden&&!button.disabled&&button.getAttribute('aria-disabled')!=='true'&&(!hidden||hidden===menu);}
 function labelActions(){for(const button of actions?.querySelectorAll('button.vehicle-header-action')||[]){const label=captions.get(button.id)||(button.classList.contains('contract-launch')?'판매진행':button.classList.contains('quote-launch')?'견적서':'');if(!label)continue;let caption=button.querySelector('.design-vehicle-action-label');if(!caption){caption=node('span','design-vehicle-action-label');caption.setAttribute('aria-hidden','true');button.append(caption);}text(caption,label);}}
 function closeMore(restore=false){menuOpen=false;if(menu&&!menu.hidden)menu.hidden=true;if(more)more.setAttribute('aria-expanded','false');if(restore)more?.focus();}
 function mount(){
  if(footer)return true;
  const modal=root.querySelector('.vehicle-modal'),heading=root.querySelector('.vehicle-heading'),body=root.querySelector('.vehicle-body'),info=root.querySelector('.vehicle-info-column'),media=root.querySelector('.vehicle-media-grid'),cost=byId('car-cost-section');actions=byId('vehicle-header-actions');
  if(!modal||!heading||!body||!info||!media||!cost||!actions)return false;
  summary=byId('design-vehicle-summary')||node('div','design-vehicle-summary','design-vehicle-summary');summary.replaceChildren();
  const identity=node('div','design-vehicle-summary-identity'),plate=node('strong',null,'design-vehicle-plate'),status=node('span','design-vehicle-status','design-vehicle-status'),contractDate=node('span','design-vehicle-contract-date','design-vehicle-contract-date'),contractLabel=node('span'),contractTime=node('time',null,'design-vehicle-contract-day');text(contractLabel,'계약일');contractDate.hidden=true;contractDate.append(contractLabel,contractTime);identity.append(plate,status,contractDate);
  const amount=node('div','design-vehicle-summary-amount'),amountLabel=node('span',null,'design-vehicle-price-label'),price=node('strong',null,'design-vehicle-price');amount.append(amountLabel,price);summary.append(identity,amount);heading.insertBefore(summary,byId('vehicle-meta'));
  nav=byId('design-vehicle-tabs')||node('div','design-vehicle-tabs','design-vehicle-tabs');nav.replaceChildren();nav.setAttribute('role','tablist');nav.setAttribute('aria-label','차량 상세 항목');heading.append(nav);
  const basic=node('section','design-vehicle-panel design-vehicle-summary-panel','design-vehicle-panel-basic');
  const overview=byId('vehicle-overview'),accounting=byId('acct-readonly-panel');if(overview)basic.append(overview);if(accounting)basic.append(accounting);
  documents=node('section','design-vehicle-documents','design-vehicle-documents');documents.setAttribute('aria-label','차량 서류 등록 현황');
  for(const [kind,label]of Object.entries(documentNames)){const button=node('button','design-vehicle-document');button.type='button';button.dataset.documentKind=kind;const name=node('span','design-vehicle-document-name'),state=node('span','design-vehicle-document-state');text(name,label);button.append(name,state);button.addEventListener('click',()=>{const current=snapshot();if(!current||current.key!==lastKey||!root.classList.contains('open'))return;if(current.accountant){byId('acct-registration-preview')?.scrollIntoView?.({block:'nearest'});return;}select('basic');const tab=byId(kind==='registration'?'doc-tab-registration':'doc-tab-inspection');tab?.click();tab?.focus({preventScroll:true});(tab?.closest('.media-section')||media).scrollIntoView?.({block:'start'});});documents.append(button);}
  media.classList.remove('design-vehicle-panel','design-vehicle-inactive');media.removeAttribute('aria-hidden');if(media.getAttribute('role')==='tabpanel'){media.removeAttribute('role');media.removeAttribute('aria-labelledby');}
  basic.append(documents,info,media);body.prepend(basic);panels.set('basic',basic);panels.set('money',cost);
  for(const [key,label]of tabs){const panel=panels.get(key);if(!panel.id)panel.id='design-vehicle-panel-'+key;panel.classList.add('design-vehicle-panel');panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby','design-vehicle-tab-'+key);const button=node('button');button.type='button';button.id='design-vehicle-tab-'+key;button.dataset.vehicleTab=key;button.setAttribute('role','tab');button.setAttribute('aria-controls',panel.id);text(button,label);button.addEventListener('click',()=>select(key));nav.append(button);}
  nav.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)||!event.target.matches('[data-vehicle-tab]'))return;const buttons=[...nav.querySelectorAll('button:not([hidden])')];if(!buttons.length)return;event.preventDefault();const at=buttons.indexOf(event.target),next=event.key==='Home'?0:event.key==='End'?buttons.length-1:(at+(event.key==='ArrowRight'?1:-1)+buttons.length)%buttons.length;select(buttons[next].dataset.vehicleTab);buttons[next].focus();});
  footer=node('footer','design-vehicle-footer','design-vehicle-footer');footer.setAttribute('aria-label','차량 작업');footer.append(actions);primary=node('button','design-vehicle-primary','design-vehicle-primary');primary.type='button';primaryCaption=node('span','design-vehicle-primary-label');primary.append(primaryCaption);primary.hidden=true;primary.addEventListener('click',()=>{const value=snapshot(),target=primaryTarget(value);if(!value||value.key!==lastKey||!root.classList.contains('open')||value.busy||!target||!available(target))return;target.click();});footer.append(primary);modal.append(footer);
  for(const button of [byId('vehicle-header-save'),actions.querySelector('.contract-launch')])button?.classList.add('design-vehicle-proxy-source');
  const wrapper=node('div','design-vehicle-more');more=node('button','design-vehicle-more-trigger','design-vehicle-more');more.type='button';text(more,'더보기');more.setAttribute('aria-haspopup','menu');more.setAttribute('aria-controls','design-vehicle-more-menu');more.setAttribute('aria-expanded','false');menu=node('div','design-vehicle-more-menu','design-vehicle-more-menu');menu.setAttribute('role','menu');menu.hidden=true;const remove=byId('vehicle-header-delete');if(remove){remove.setAttribute('role','menuitem');menu.append(remove);}wrapper.append(more,menu);actions.append(wrapper);
  more.addEventListener('click',()=>{if(!available(remove))return;menuOpen=!menuOpen;menu.hidden=!menuOpen;more.setAttribute('aria-expanded',String(menuOpen));if(menuOpen)remove.focus();});menu.addEventListener('click',()=>closeMore());wrapper.addEventListener('keydown',event=>{if(event.key==='Escape'&&menuOpen){event.preventDefault();event.stopPropagation();closeMore(true);}});
  document.addEventListener('pointerdown',event=>{if(menuOpen&&!wrapper.contains(event.target))closeMore();});
  new MutationObserver(schedule).observe(actions,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','disabled','aria-disabled']});
  root.dataset.designWorkflow='true';return true;
 }
 function primaryTarget(value){
  if(!value||value.busy)return null;
  if(value.dirty&&value.canSave===true){const button=value.accountant?root.querySelector('#acct-readonly-panel .acct-edit-actions button'):byId('vehicle-header-save');return available(button)?button:null;}
  const sale=actions?.querySelector('.contract-launch');return !value.dirty&&value.canSale===true&&available(sale)?sale:null;
 }
 function select(key){const value=snapshot();if(!panels.has(key)||value?.accountant&&key!=='basic')return;selected=key;applyTabs(value);const body=root.querySelector('.vehicle-body');if(body)body.scrollTop=0;closeMore();}
 function applyTabs(value){
  const accounting=value?.accountant===true;if(accounting)selected='basic';nav.hidden=accounting;
  for(const [key]of tabs){const panel=panels.get(key),button=byId('design-vehicle-tab-'+key),inactive=key!==selected||accounting&&key!=='basic';panel.classList.toggle('design-vehicle-inactive',inactive);if(panel.getAttribute('aria-hidden')!==String(inactive))panel.setAttribute('aria-hidden',String(inactive));button.hidden=accounting&&key!=='basic';if(button.getAttribute('aria-selected')!==String(!inactive))button.setAttribute('aria-selected',String(!inactive));button.tabIndex=inactive?-1:0;}
 }
 function refresh(){
  frame=0;const value=snapshot(),open=root.classList.contains('open');if(!value){closeMore();if(primary)primary.hidden=true;if(!open)wasOpen=false;return;}if(!mount())return;
  if(!open||!value){closeMore();primary.hidden=true;wasOpen=open;return;}
  if(!wasOpen||value.key!==lastKey){selected='basic';closeMore();const body=root.querySelector('.vehicle-body');if(body)body.scrollTop=0;}
  wasOpen=true;lastKey=value.key;root.dataset.designAccountant=String(value.accountant===true);root.dataset.designShared=String(value.shared===true);
  text(byId('vehicle-title'),value.model||'차량 상세');byId('vehicle-title')?.setAttribute('title',value.model||'차량 상세');text(byId('design-vehicle-plate'),value.plate||'차량번호 미입력');text(byId('design-vehicle-status'),value.status||'상태 미확인');byId('design-vehicle-status').dataset.status=value.status==='판매완료'?'sold':value.status==='계약중'?'contract':value.status==='판매중'?'stock':'unknown';text(byId('design-vehicle-price-label'),value.amountLabel||'금액');text(byId('design-vehicle-price'),value.amountText||'—');
  const contractDate=byId('design-vehicle-contract-date'),contractTime=byId('design-vehicle-contract-day'),contracting=value.status==='계약중',day=contracting?contractDay(value.contractAt):'';contractDate.hidden=!contracting;text(contractTime,contracting?day||'확인 필요':'');if(day)contractTime.setAttribute('datetime',day);else contractTime.removeAttribute('datetime');
  const meta=byId('vehicle-meta');if(meta&&value.plate)text(meta,meta.textContent.split(/\s*·\s*/).filter(part=>part.trim()!==value.plate.trim()).join(' · '));
  for(const button of documents.querySelectorAll('[data-document-kind]')){const kind=button.dataset.documentKind,status=Object.hasOwn(documentStates,(value.documents||value.docs)?.[kind])?(value.documents||value.docs)[kind]:'unknown';button.dataset.documentState=status;text(button.querySelector('.design-vehicle-document-state'),documentStates[status]);button.hidden=value.accountant===true&&kind!=='registration';button.setAttribute('aria-label',documentNames[kind]+' '+documentStates[status]);}
  labelActions();applyTabs(value);
  const accountingSave=root.querySelector('#acct-readonly-panel .acct-edit-actions button');accountingSave?.classList.add('design-vehicle-proxy-source');
  const target=primaryTarget(value),pending=value.busy===true&&!primary.hidden;primary.hidden=!target&&!pending;primary.disabled=!!value.busy||!target;if(target){const sale=target===actions.querySelector('.contract-launch'),saleLabel=typeof value.saleLabel==='string'&&value.saleLabel.trim()?value.saleLabel.trim():value.status==='판매완료'?'계약·고객 보기':value.status==='계약중'?'계약 이어가기':'판매 진행';text(primaryCaption,sale?saleLabel:'변경사항 저장');primary.dataset.action=sale?'sale':'save';}
  const remove=byId('vehicle-header-delete');if(more.parentElement.hidden===available(remove))more.parentElement.hidden=!available(remove);if(!available(remove))closeMore();
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(refresh);}
 new MutationObserver(schedule).observe(root,{attributes:true,attributeFilter:['class','aria-hidden','aria-busy']});
 root.addEventListener('input',schedule);root.addEventListener('change',schedule);
 const controller=Object.freeze({refresh:schedule});window.SnoteVehicleDetailPresentation=controller;window.SnoteDesignVehicle=controller;refresh();
})();
