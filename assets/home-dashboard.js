/* Scoped dashboard. Owner amounts and accountant workflow counts are separate projections. */
(function(root,factory){
 'use strict';
 const calendar=typeof module==='object'&&module.exports?require('./sales-overview.js'):root?.SnoteSalesOverviewModel;
 const priorities=typeof module==='object'&&module.exports?require('./home-priorities.js'):root?.SnoteHomePriorities;
 if(!calendar)return;
 const model=factory(calendar,priorities);
 if(typeof module==='object'&&module.exports)module.exports=model;
 if(!root?.document)return;
 root.SnoteHomeDashboardModel=model;
 const host=document.getElementById('snote-dashboard-home');if(!host)return;host.dataset.homeLayout='fluid';
 const bridge=()=>root.snoteHomeDashboardBridge;
 const mobile=matchMedia('(max-width:760px)');
 let active=false,paintedKey=null,signature='',scheduled=false,selectedChart='purchases',selectedAccountantChart='purchases',auxiliaryKey=null,auxiliaryOpen=false,auxiliaryRole=null,weatherHost=null,weatherParking=null,weatherFocus=null,weatherCardObserver=null,weatherCardKey=null,weatherCardVisible=false,weatherInfoObserver=null;
 const number=value=>Number(value).toLocaleString('ko-KR');
 const won=value=>value==null?'—':number(value)+'원';
 const node=(tag,text,cls)=>{const item=document.createElement(tag);if(text!=null)item.textContent=text;if(cls)item.className=cls;return item;};
 const schedulerHost=node('section');schedulerHost.id='snote-dealer-scheduler';let schedulerController=null;
 function weather(){
  if(!weatherHost){const value=document.getElementById('snote-home-weather');if(value){weatherHost=value;weatherParking=value.parentNode&&!host.contains(value.parentNode)?value.parentNode:host.parentNode;weatherHost.hidden=true;
   if(!weatherHost.querySelector('.snote-home-weather-label'))weatherHost.prepend(node('span','날씨','snote-home-weather-label'));
   const meta=node('div',null,'snote-home-weather-meta');meta.append(node('span',null,'snote-home-weather-region'),node('span',null,'snote-home-weather-summary'));weatherHost.append(meta);const button=weatherHost.querySelector('#snote-weather');if(button&&typeof root.MutationObserver==='function'){weatherInfoObserver=new root.MutationObserver(updateWeatherInfo);weatherInfoObserver.observe(button,{attributes:true,attributeFilter:['data-state','data-region','data-summary']});}updateWeatherInfo();
  }}return weatherHost;
 }
 function parkWeather(){const value=weather();if(!value)return;if(value.contains(document.activeElement))weatherFocus=document.activeElement;value.hidden=true;if(weatherParking?.isConnected&&value.parentNode!==weatherParking)weatherParking.append(value);}
 function restoreWeatherFocus(key){const focused=weatherFocus;weatherFocus=null;const visible=auxiliaryOpen&&auxiliaryKey===key||weatherCardVisible&&weatherCardKey===key;if(focused&&visible&&current(key)&&weatherHost?.contains(focused)&&!weatherHost.hidden)try{focused.focus({preventScroll:true});}catch{}}
 function emptyHome(){parkWeather();host.replaceChildren();}
 function auxiliaryEvent(open,key){if(weather())root.dispatchEvent(new CustomEvent(open?'snote:home-auxiliary-open':'snote:home-auxiliary-close',{detail:{kind:'weather',key}}));}
 function resetAuxiliary(){if(auxiliaryOpen&&auxiliaryKey)auxiliaryEvent(false,auxiliaryKey);auxiliaryKey=null;auxiliaryOpen=false;auxiliaryRole=null;parkWeather();weatherFocus=null;}
 function announced(mode,key){root.dispatchEvent(new CustomEvent('snote:home-dashboard-rendered',{detail:{mode,key}}));}
 function scheduler(workContent=null){if(!schedulerController)schedulerController=root.SnoteDealerSchedulerUI?.mount?.(schedulerHost)||null;schedulerController?.activate?.();schedulerController?.setWork?.(workContent);return schedulerHost;}
 const svgNode=(tag,attributes)=>{const item=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const[key,value]of Object.entries(attributes))item.setAttribute(key,String(value));return item;};
 const icons={arrow:'M5 12h14m-6-6 6 6-6 6',lock:'M6 10h12v11H6zM8 10V7a4 4 0 0 1 8 0v3'};
 function icon(name){const svg=svgNode('svg',{viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.65,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'});svg.append(svgNode('path',{d:icons[name]||icons.arrow}));return svg;}
 function valid(snapshot){try{return !!snapshot&&typeof snapshot.key==='string'&&snapshot.key.length>0&&model.isMonth(snapshot.month)&&Array.isArray(snapshot.rows)&&typeof snapshot.loading==='boolean'&&typeof snapshot.locked==='boolean'&&bridge()?.current?.(snapshot.key)===true;}catch{return false;}}
 function current(key){try{return active&&paintedKey===key&&bridge()?.current?.(key)===true;}catch{return false;}}
 function action(name,value,key){if(!current(key))return;try{if(name==='unlock')bridge()?.unlock?.(key);else bridge()?.[name]?.(value,key);}catch{refresh();}}
 function taskAction(kind,key,target){if(!current(key))return;try{const result=bridge()?.openTask?.(kind,key,target);if(result&&typeof result.catch==='function')void result.catch(()=>{if(current(key))schedule();});}catch{if(current(key))schedule();}}
 function clear(){stopWeatherCard();schedulerController?.deactivate?.();resetAuxiliary();host.hidden=true;emptyHome();delete host.dataset.mode;paintedKey=null;signature='';}
 function priorityPanel(tasks,key,{standalone=false}={}){
  const panel=node('section',null,standalone?'snote-home-long-inventory':'snote-home-priorities');panel.setAttribute('aria-label',standalone?'장기 재고':'업무 우선순위');
  if(!standalone){const heading=node('header',null,'snote-home-priorities-head');heading.append(node('h2','업무 현황'));panel.append(heading);}if(standalone&&Array.isArray(tasks))tasks=tasks.filter(task=>task.kind==='long-inventory');
  if(!Array.isArray(tasks)){panel.append(node('p','업무 자료를 확인하고 있습니다.','snote-home-priorities-pending'));return panel;}
  const grid=node('div',null,standalone?'snote-home-long-grid':'snote-home-priority-grid'),primary=tasks.find(task=>task.state==='ready'&&task.count>0)?.kind;
  for(const task of tasks){
   const card=node('article',null,'snote-home-priority-card');card.dataset.workKind=task.kind;card.dataset.workState=task.state;card.classList.toggle('is-primary',task.kind===primary);
   const open=node('button',null,'snote-home-priority-open');open.type='button';open.dataset.homeTask=task.kind;open.disabled=typeof bridge()?.openTask!=='function';
   const title=node('span',task.label,'snote-home-priority-title'),amount=node('span',null,'snote-home-priority-amount');amount.append(node('strong',task.count===null?'—':number(task.count)));if(task.count!==null)amount.append(node('small','대'));
   const statusText=task.state==='loading'?'자료 확인 중':task.state!=='ready'?'확인 필요':task.count===0?'현재 항목 없음':'목록 보기';
   const footer=node('span',null,'snote-home-priority-footer');footer.append(node('span',statusText),icon('arrow'));
   open.append(title,amount,node('span',task.description,'snote-home-priority-description'),footer);open.setAttribute('aria-label',task.label+' · '+(task.count===null?statusText:number(task.count)+'대')+' · 확인하기');open.onclick=()=>taskAction(task.kind,key);card.append(open);
   if(task.items.length){const list=node('ul',null,'snote-home-priority-items');for(const row of task.items.slice(0,2)){
    const item=node('li'),button=node('button',null,'snote-home-priority-item');button.type='button';button.dataset.homeTaskId=row.id;button.dataset.homeTaskOwner=row.ownerId;button.disabled=open.disabled;
    const copy=node('span',null,'snote-home-priority-item-copy');copy.append(node('strong',root.SnoteVehicleListName?.car(row)||row.model||'차량 정보'),node('small',row.plate||'차량번호 확인'));
    const detail=Number.isSafeInteger(row.days)?row.days+'일':row.missingGroups?row.missingGroups.length+'종 미비':'';button.append(copy,node('span',detail,'snote-home-priority-item-note'));button.onclick=()=>taskAction(task.kind,key,{id:row.id,ownerId:row.ownerId});item.append(button);list.append(item);
   }card.append(list);}grid.append(card);
  }panel.append(grid);return panel;
 }
 function updateWeatherInfo(){
  if(!weatherHost)return;const button=weatherHost.querySelector('#snote-weather'),region=weatherHost.querySelector('.snote-home-weather-region'),summary=weatherHost.querySelector('.snote-home-weather-summary');if(!button||!region||!summary)return;
  region.textContent=button.dataset.region||'기상청';summary.textContent=['loading','refreshing'].includes(button.dataset.state)?'날씨 확인 중':button.dataset.state==='unavailable'?'눌러서 다시 확인':button.dataset.summary||'현재 날씨';
 }
 function stopWeatherCard(){
  weatherCardObserver?.disconnect();weatherCardObserver=null;if(weatherCardVisible&&weatherCardKey)auxiliaryEvent(false,weatherCardKey);weatherCardKey=null;weatherCardVisible=false;if(weatherHost)delete weatherHost.dataset.weatherPresentation;
 }
 function observeWeatherCard(key){
  const target=weather();if(!target||target.dataset.weatherPresentation!=='card'||!target.isConnected||!current(key))return;
  if(weatherCardKey===key&&weatherCardObserver)return;
  if(weatherCardKey!==key){stopWeatherCard();target.dataset.weatherPresentation='card';weatherCardKey=key;}
  const notify=visible=>{if(weatherCardKey!==key||!current(key)||!target.isConnected||target.hidden||target.dataset.weatherPresentation!=='card'||!host.contains(target))return;if(visible===weatherCardVisible)return;weatherCardVisible=visible;auxiliaryEvent(visible,key);};
  if(typeof root.IntersectionObserver==='function'){const observer=new root.IntersectionObserver(entries=>{if(weatherCardObserver!==observer)return;for(const entry of entries)if(entry.target===target)notify(entry.isIntersecting===true);},{threshold:.01});weatherCardObserver=observer;observer.observe(target);}else notify(true);
 }
 function weatherCard(){const value=weather();if(value){value.hidden=false;value.dataset.weatherPresentation='card';updateWeatherInfo();}return value;}
 function dealerSummary(tasks,key){
  const row=node('div',null,'snote-home-dealer-summary');row.append(priorityPanel(tasks,key,{standalone:true}));const value=weatherCard();if(value)row.append(value);return row;
 }
 function auxiliary(key,{accountant=false}={}){
  const role=accountant?'accountant':'owner';if(auxiliaryKey!==key||auxiliaryRole!==role){resetAuxiliary();auxiliaryKey=key;auxiliaryRole=role;}
  const section=node('details',null,'snote-home-auxiliary');section.id='snote-home-auxiliary';section.open=auxiliaryOpen;section.dataset.auxiliaryRole=role;
  const weatherNode=weather(),content=node('div',null,'snote-home-auxiliary-content'),summary=node('summary',null,'snote-home-auxiliary-summary');summary.append(node('span','참고 정보'),node('small','날씨'));summary.setAttribute('aria-controls',weatherNode?.id||'');
  if(weatherNode){delete weatherNode.dataset.weatherPresentation;weatherNode.hidden=!auxiliaryOpen;content.append(weatherNode);}content.hidden=!auxiliaryOpen;section.append(summary,content);let previousOpen=section.open;
  section.addEventListener('toggle',()=>{if(!section.isConnected||!host.contains(section)||previousOpen===section.open)return;previousOpen=section.open;if(!current(key)){if(section.open)section.open=false;return;}auxiliaryOpen=section.open;content.hidden=!section.open;if(weatherNode)weatherNode.hidden=!section.open;auxiliaryEvent(section.open,key);});return section;
 }
 function state(text,{loading=false,locked=false,key=null}={}){
  stopWeatherCard();if(!locked)resetAuxiliary();emptyHome();host.dataset.state=locked?'locked':loading?'loading':'unavailable';host.setAttribute('aria-busy',String(loading));signature='';
  const panel=node('section',null,'snote-home-state');panel.append(node('h2','대시보드'),node('p',text));
  if(locked){const button=node('button','잠금 해제','snote-home-unlock');button.type='button';button.prepend(icon('lock'));button.onclick=()=>action('unlock',null,key);panel.append(button);}host.append(panel,scheduler());if(locked){host.append(auxiliary(key));restoreWeatherFocus(key);announced('locked',key);}
 }
 function chart(data,{field,title,color,money=false,masked=false}){
  const card=node('section',null,'snote-home-chart-card');card.dataset.chart=field;card.style.setProperty('--snote-home-chart-color',color);
  const head=node('header',null,'snote-home-card-head'),label=node('div');label.append(node('h2',title));
  if(masked){head.append(label,node('strong','-','snote-home-chart-total'));card.append(head,node('p','수익 숨김','snote-home-chart-masked'));card.dataset.marginHidden='true';return card;}
  const total=data.series.reduce((sum,item)=>sum+item[field],0),summary=node('strong',money?won(total):number(total)+'대','snote-home-chart-total');if(total<0)summary.classList.add('is-negative');head.append(label,summary);card.append(head);
  const plot=node('div',null,'snote-home-chart');plot.setAttribute('role','group');plot.setAttribute('aria-label','최근 3개월 '+title+' 추이');
  const values=data.series.map(item=>item[field]),low=Math.min(0,...values),high=Math.max(0,...values),range=high-low||1;
  const y=value=>82-(value-low)/range*58,zero=y(0),points=data.series.map((item,index)=>({x:300*(index+.5)/data.series.length,y:y(item[field])}));
  const svg=svgNode('svg',{viewBox:'0 0 300 104',preserveAspectRatio:'none',class:'snote-home-chart-line','aria-hidden':'true',focusable:'false'});
  for(const at of [24,53,82])svg.append(svgNode('line',{x1:0,y1:at,x2:300,y2:at,class:'snote-home-grid-line'}));
  svg.append(svgNode('line',{x1:0,y1:zero,x2:300,y2:zero,class:'snote-home-zero-line'}));
  const coordinates=points.map(point=>point.x+','+point.y).join(' ');
  svg.append(svgNode('polygon',{points:points[0].x+','+zero+' '+coordinates+' '+points.at(-1).x+','+zero,class:'snote-home-line-area'}),svgNode('polyline',{points:coordinates,class:'snote-home-line-path'}));plot.append(svg);
  for(const[index,item]of data.series.entries()){
   const point=node('span',null,'snote-home-chart-month');point.dataset.month=item.month;point.dataset.value=String(item[field]);point.style.setProperty('--snote-home-point-y',String(points[index].y));point.tabIndex=0;point.setAttribute('role','img');point.classList.toggle('is-current',item.month===data.month);
   const text=item.month.replace('-','년 ')+'월 · '+title+' '+(money?won(item[field]):number(item[field])+'대');point.setAttribute('aria-label',text);point.dataset.tooltip=text;
   const marker=node('span',null,'snote-home-chart-marker');marker.setAttribute('aria-hidden','true');const dot=node('i',null,'snote-home-chart-dot');marker.append(dot);point.append(marker,node('span',Number(item.month.slice(5))+'월','snote-home-chart-label'));plot.append(point);
  }
  card.append(plot);return card;
 }
 function charts(data,key,hideMargin,{accountant=false}={}){
  const card=node('section',null,'snote-home-chart-group');card.dataset.chartScope=accountant?'accountant':'owner';card.setAttribute('aria-label',accountant?'최근 3개월 매입·매도':'최근 3개월 실적');
  const heading=node('header',null,'snote-home-chart-group-head');heading.append(node('h2','최근 3개월 흐름'));
  const tabs=node('div',null,'snote-home-chart-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','실적 지표 선택');
  const options=[{field:'purchases',title:'매입',label:accountant?'매입':'매입 대수',color:'#3974dc'},{field:'sales',title:accountant?'매도':'판매',label:accountant?'매도':'판매 대수',color:'#25868b'}];
  if(!accountant)options.push({field:'margin',title:'판매수익',label:'판매 수익',color:'#7460b6',money:true});
  const panels=node('div',null,'snote-home-chart-panels'),buttons=[];
  function select(field,focus=false){
   if(accountant)selectedAccountantChart=field;else selectedChart=field;
   for(const[at,option]of options.entries()){
    const chosen=option.field===field,button=buttons[at],panel=panels.children[at];button.setAttribute('aria-selected',String(chosen));button.tabIndex=chosen?0:-1;panel.hidden=!chosen;
    if(chosen&&focus)button.focus();
   }
  }
  for(const[at,option]of options.entries()){
   const button=node('button',option.label,'snote-home-chart-tab');button.type='button';button.id='snote-home-tab-'+option.field;button.setAttribute('role','tab');button.setAttribute('aria-controls','snote-home-panel-'+option.field);
   button.onclick=()=>{if(current(key))select(option.field);};
   button.onkeydown=event=>{if(!current(key))return;let next;if(event.key==='ArrowRight')next=(at+1)%options.length;else if(event.key==='ArrowLeft')next=(at+options.length-1)%options.length;else if(event.key==='Home')next=0;else if(event.key==='End')next=options.length-1;else return;event.preventDefault();select(options[next].field,true);};
   buttons.push(button);tabs.append(button);
   const panel=chart(data,{...option,masked:option.money&&hideMargin});panel.id='snote-home-panel-'+option.field;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',button.id);panels.append(panel);
  }
  heading.append(tabs);card.append(heading,panels);const chosen=accountant?selectedAccountantChart:selectedChart;select(options.some(option=>option.field===chosen)?chosen:options[0].field);return card;
 }
 function render(data,key,hideMargin,tasks,dealer=false){
  if(!dealer)stopWeatherCard();if(dealer&&auxiliaryKey!==null)resetAuxiliary();emptyHome();host.dataset.state='ready';host.setAttribute('aria-busy','false');
  const work=node('div',null,'snote-home-work');if(dealer)work.append(dealerSummary(tasks,key));work.append(charts(data,key,hideMargin));
  if(dealer){host.append(scheduler(work));observeWeatherCard(key);}else host.append(priorityPanel(tasks,key),scheduler(work),auxiliary(key));restoreWeatherFocus(key);announced('owner',key);
 }
 function accountantMetric(label,value,{field,unit='대',note=null}={}){
  const card=node('article',null,'snote-accountant-count');card.dataset.workCount=field;
  const amount=node('div',null,'snote-accountant-count-value');amount.append(node('strong',value===null?'—':number(value)));if(value!==null)amount.append(node('small',unit));
  card.append(node('span',label,'snote-accountant-count-label'),amount);if(note!==null)card.append(node('small',note,'snote-accountant-count-note'));return card;
 }
 function accountantFinance(data){
  const card=node('section',null,'snote-accountant-finance');card.setAttribute('aria-label','재고금융 한도와 현재 사용액');
  const name=data.name===null?'금융사 미지정':data.name;card.dataset.financeLender=data.name??'';card.dataset.financeRegistered=String(data.registered);card.setAttribute('aria-label',name+' 재고금융 한도와 현재 사용액');
  const known=data.limit!==null&&data.used!==null;card.dataset.financeState=known?'ready':data.limit!==null||data.used!==null?'partial':'unavailable';
  const title=node('h2',name,'snote-accountant-finance-title');title.title=name;card.append(title);
  const amounts=node('dl',null,'snote-accountant-finance-amounts');
  for(const [label,value,field] of [['총 한도',data.limit,'limit'],['현재 사용액',data.used,'used']]){const row=node('div');row.dataset.financeAmount=field;row.append(node('dt',label),node('dd',won(value)));amounts.append(row);}
  card.append(amounts);
  const track=node('div',null,'snote-accountant-finance-track'),fill=node('span',null,'snote-accountant-finance-fill');track.append(fill);
  if(known&&data.limit>0){const ratio=data.used/data.limit*100;track.setAttribute('role','progressbar');track.setAttribute('aria-label',name+' 재고금융 사용률');track.setAttribute('aria-valuemin','0');track.setAttribute('aria-valuemax','100');track.setAttribute('aria-valuenow',String(Math.min(100,Math.round(ratio*100)/100)));track.setAttribute('aria-valuetext','한도 '+won(data.limit)+' · 현재 사용 '+won(data.used));fill.style.width=Math.min(100,ratio)+'%';card.classList.toggle('is-over-limit',data.used>data.limit);}
  else{track.setAttribute('role','img');track.setAttribute('aria-label',name+' · '+(known?'재고금융 한도 '+won(data.limit)+' · 현재 사용 '+won(data.used):'한도 미설정 · 현재 사용 '+won(data.used)));track.classList.add('is-unavailable');if(known&&data.used>0){fill.style.width='100%';card.classList.add('is-over-limit');}}
  card.append(track);return card;
 }
 function accountantFinances(data){
  const group=node('section',null,'snote-accountant-finance-list');group.setAttribute('role','region');group.setAttribute('aria-label','금융사별 재고금융');
  if(data.lenders===null||!data.lenders.length){const empty=node('div',null,'snote-accountant-finance-empty');empty.dataset.financeState=data.lenders===null?'unavailable':'empty';empty.append(node('h2','재고금융','snote-accountant-finance-title'),node('p',data.lenders===null?'금융사별 한도와 사용액을 확인하고 있습니다.':'등록된 금융사와 사용 내역이 없습니다.'));group.append(empty);}
  else{group.tabIndex=0;for(const lender of data.lenders)group.append(accountantFinance(lender));}
  return group;
 }
 function renderAccountant(data,key,tasks){
  if(auxiliaryKey!==null)resetAuxiliary();emptyHome();host.dataset.state='ready';host.setAttribute('aria-busy','false');
  const overview=node('div',null,'snote-accountant-overview'),summary=node('section',null,'snote-accountant-summary');summary.setAttribute('role','group');summary.setAttribute('aria-label','상사 매입·판매 및 재고 현황');
  summary.append(accountantMetric('현재 총매입',data.inventoryBuyAmount,{field:'inventoryBuyAmount',unit:'원',note:number(data.inventoryCount)+'대'}),accountantMetric('총 매입대수',data.totalCount,{field:'totalCount'}),accountantMetric('이번달 매입',data.monthPurchaseCount,{field:'monthPurchaseCount'}),accountantMetric('이번달 판매',data.monthSaleCount,{field:'monthSaleCount'}),accountantMetric('총 재고사용',data.financeSummary.used,{field:'stockFinanceUsed',unit:'원'}));
  if([data.inventoryBuyAmount,data.totalCount,data.monthPurchaseCount,data.monthSaleCount,data.financeSummary.used].some(value=>value!==null&&number(value).length>15))overview.classList.add('has-wide-values');
  overview.append(summary,accountantFinances(data.financeSummary));
  const work=node('div',null,'snote-home-work'),weatherNode=weatherCard();if(weatherNode)work.append(weatherNode);
  if(data.series===null){const pending=node('section',null,'snote-home-chart-group');pending.dataset.chartScope='accountant';pending.append(node('h2','최근 3개월 흐름'),node('p','매입·매도 자료를 확인하고 있습니다.','snote-home-chart-masked'));work.append(pending);}
  else work.append(charts(data,key,true,{accountant:true}));
  host.append(overview,scheduler(work));observeWeatherCard(key);restoreWeatherFocus(key);announced('accountant',key);
 }
 function refresh(){
  scheduled=false;if(!active){clear();return;}host.hidden=false;
  let snapshot;try{snapshot=bridge()?.snapshot();}catch{paintedKey=null;state('대시보드를 불러오지 못했습니다.');return;}
  if(!valid(snapshot)){paintedKey=null;state('대시보드를 확인하고 있습니다.',{loading:true});return;}
  if(snapshot.key!==paintedKey){emptyHome();signature='';paintedKey=snapshot.key;}
  host.dataset.mode=snapshot.mode==='accountant'?'accountant':'owner';
  if(snapshot.loading){state('대시보드를 불러오는 중…',{loading:true});return;}
  let tasks=null;try{if(snapshot.workflow&&(snapshot.mode==='accountant')!==(snapshot.workflow.role==='accountant'))throw Error('DASHBOARD_WORKFLOW_ROLE_CHANGED');tasks=model.priorityTasks(snapshot.workflow||{role:snapshot.mode==='accountant'?'accountant':'dealer'});}catch{/* Unknown workflow data cannot turn into a verified zero. */}
  if(snapshot.mode==='accountant'){
   if(snapshot.locked){state('상사 업무 현황을 확인하고 있습니다.',{loading:true});return;}
   let data;try{data=model.accountantDashboard(snapshot.workSummary,snapshot.financeSummary,snapshot.month);}catch{state('상사 업무 현황을 확인할 수 없습니다.');return;}
   const next=JSON.stringify([snapshot.key,'accountant',mobile.matches,data,tasks]);if(signature===next)return;signature=next;renderAccountant(data,snapshot.key,tasks);return;
  }
  if(snapshot.locked){state('금액 요약과 수익 정보를 보려면 잠금을 해제해 주세요.',{locked:true,key:snapshot.key});return;}
  let data;try{data=model.summarize(snapshot.rows,snapshot.month);}catch{state('대시보드 금액을 확인할 수 없습니다.');return;}
  const hideMargin=snapshot.hideMargin!==false,dealer=['dealer','admin'].includes(snapshot.workflow?.role),next=JSON.stringify([snapshot.key,hideMargin,mobile.matches,data,tasks,dealer]);if(signature===next)return;signature=next;render(data,snapshot.key,hideMargin,tasks,dealer);
 }
 function schedule(){if(!scheduled){scheduled=true;queueMicrotask(refresh);}}
 root.addEventListener('snote:route-changed',event=>{active=event.detail?.page==='dashboard';refresh();});
 root.addEventListener('snote:sales-data-changed',schedule);
 root.addEventListener('snote:inventory-finance-ready',schedule);
 root.addEventListener('snote:vehicle-documents-ready',schedule);
 root.addEventListener('snote:home-workflow-changed',schedule);
 document.addEventListener('snote:finance-lock-changed',schedule);
 document.addEventListener('snote:dashboard-display-changed',schedule);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&active)schedule();});
 mobile.addEventListener('change',schedule);
 // Identity, gate and day rollover checks are cheap; amounts are recalculated only when their scope changes.
 setInterval(()=>{if(!active)return;try{if(!paintedKey||bridge()?.current?.(paintedKey)!==true)refresh();}catch{refresh();}},1000);
 try{active=typeof route==='string'&&route==='dashboard';}catch{active=false;}refresh();
})(typeof window==='object'?window:globalThis,function(calendar,priorities){
 'use strict';
 const {isMonth,currentMonth,shiftMonth}=calendar,monthOf=calendar.soldMonth;
 function money(value){if(value==null)return 0;if(typeof value!=='number'||!Number.isSafeInteger(value))throw Error('INVALID_DASHBOARD_AMOUNT');return value;}
 function financing(value){const amount=money(value);if(amount<0)throw Error('INVALID_DASHBOARD_FINANCING');return amount;}
 function sum(rows,pick){let total=0;for(const row of rows){total+=money(pick(row));if(!Number.isSafeInteger(total))throw Error('INVALID_DASHBOARD_AMOUNT');}return total;}
 function dateKey(value){if(!monthOf(value))return '';const match=/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(value.trim());return match[1]+'-'+match[2].padStart(2,'0')+'-'+match[3].padStart(2,'0');}
 function currentDay(now=new Date()){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);return ['year','month','day'].map(type=>parts.find(part=>part.type===type).value).join('-');
 }
 function inventoryTasks(rows,asOf=currentDay()){
  if(!Array.isArray(rows)||!dateKey(asOf))throw Error('INVALID_DASHBOARD_TASK_DATE');
  const today=Date.parse(dateKey(asOf)+'T00:00:00Z'),tasks=[];
  for(const row of rows){
   if(!row||row.status==='판매완료')continue;const purchased=dateKey(row.purchaseAt);if(!purchased)continue;
   const days=Math.floor((today-Date.parse(purchased+'T00:00:00Z'))/86400000);if(days>=90)tasks.push({id:row.id,model:row.model,plate:row.plate,days});
  }
  tasks.sort((a,b)=>b.days-a.days||String(a.id||'').localeCompare(String(b.id||'')));return{asOf:dateKey(asOf),count:tasks.length,rows:tasks};
 }
 function saleProgress(rows){
  if(!Array.isArray(rows))throw Error('INVALID_DASHBOARD_TASK_ROWS');
  const pending=rows.filter(row=>row&&row.status==='계약중').map(row=>({id:row.id,model:row.model,plate:row.plate}));
  return {count:pending.length,rows:pending};
 }
 const recent=(rows,field)=>rows.slice().sort((a,b)=>dateKey(b[field]).localeCompare(dateKey(a[field]))||String(a.id||'').localeCompare(String(b.id||''))).slice(0,4);
 function accountantSummary(value){
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('INVALID_ACCOUNTANT_WORK_SUMMARY');
  const result={};for(const field of ['totalCount','inventoryCount','contractCount','monthPurchaseCount']){
   const count=value[field];if(!Number.isSafeInteger(count)||count<0)throw Error('INVALID_ACCOUNTANT_WORK_SUMMARY');result[field]=count;
  }
  if(result.inventoryCount>result.totalCount||result.contractCount>result.inventoryCount||result.monthPurchaseCount>result.totalCount)throw Error('INVALID_ACCOUNTANT_WORK_SUMMARY');
  return Object.freeze(result);
 }
 function accountantDashboard(work,finance,month){
  if(!isMonth(month))throw Error('INVALID_ACCOUNTANT_DASHBOARD');
  const counts=accountantSummary(work),nullable=(value,{count=false}={})=>{if(value===null)return null;if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0)throw Error('INVALID_ACCOUNTANT_DASHBOARD');if(count&&value>counts.totalCount)throw Error('INVALID_ACCOUNTANT_DASHBOARD');return value;};
  if(!Object.hasOwn(work,'inventoryBuyAmount')||!Object.hasOwn(work,'monthSaleCount')||!Object.hasOwn(work,'series')||!finance||typeof finance!=='object'||Array.isArray(finance)||!Object.hasOwn(finance,'limit')||!Object.hasOwn(finance,'used')||!Object.hasOwn(finance,'lenders'))throw Error('INVALID_ACCOUNTANT_DASHBOARD');
  const inventoryBuyAmount=nullable(work.inventoryBuyAmount),monthSaleCount=nullable(work.monthSaleCount,{count:true}),limit=nullable(finance.limit),used=nullable(finance.used);
  let lenders=null;
  if(finance.lenders!==null){
   if(limit===null||used===null||!Array.isArray(finance.lenders)||finance.lenders.length>5000)throw Error('INVALID_ACCOUNTANT_DASHBOARD');
   const names=new Set();let totalLimit=0,totalUsed=0;
   lenders=Object.freeze(finance.lenders.map(row=>{
    if(!row||typeof row!=='object'||Array.isArray(row)||typeof row.registered!=='boolean'||row.name!==null&&(typeof row.name!=='string'||!row.name.trim()||row.name.length>120||/[\u0000-\u001f\u007f]/.test(row.name))||names.has(row.name))throw Error('INVALID_ACCOUNTANT_DASHBOARD');
    const amount=nullable(row.used),ceiling=nullable(row.limit);if(amount===null||row.registered&&(row.name===null||ceiling===null)||!row.registered&&ceiling!==null)throw Error('INVALID_ACCOUNTANT_DASHBOARD');
    names.add(row.name);if(amount>used-totalUsed||ceiling!==null&&ceiling>limit-totalLimit)throw Error('INVALID_ACCOUNTANT_DASHBOARD');totalUsed+=amount;if(ceiling!==null)totalLimit+=ceiling;
    return Object.freeze({name:row.name,registered:row.registered,limit:ceiling,used:amount});
   }));
   if(totalLimit!==limit||totalUsed!==used)throw Error('INVALID_ACCOUNTANT_DASHBOARD');
  }
  const financeSummary=Object.freeze({limit,used,lenders});
  if(monthSaleCount!==null&&monthSaleCount>counts.totalCount-counts.inventoryCount)throw Error('INVALID_ACCOUNTANT_DASHBOARD');
  let series=null;
  if(work.series!==null){
   const months=Array.from({length:3},(_,i)=>shiftMonth(month,i-2));if(months.some(value=>!value)||!Array.isArray(work.series)||work.series.length!==3)throw Error('INVALID_ACCOUNTANT_DASHBOARD');
   series=Object.freeze(work.series.map((item,index)=>{if(!item||typeof item!=='object'||Array.isArray(item)||item.month!==months[index])throw Error('INVALID_ACCOUNTANT_DASHBOARD');const purchases=nullable(item.purchases,{count:true}),sales=nullable(item.sales,{count:true});if(purchases===null||sales===null)throw Error('INVALID_ACCOUNTANT_DASHBOARD');return Object.freeze({month:item.month,purchases,sales});}));
   for(const [field,maximum] of [['purchases',counts.totalCount],['sales',counts.totalCount-counts.inventoryCount]]){let count=0;for(const item of series){if(item[field]>maximum-count)throw Error('INVALID_ACCOUNTANT_DASHBOARD');count+=item[field];}}
   if(series[2].purchases!==counts.monthPurchaseCount||monthSaleCount!==null&&series[2].sales!==monthSaleCount)throw Error('INVALID_ACCOUNTANT_DASHBOARD');
  }
  return Object.freeze({...counts,month,inventoryBuyAmount,monthSaleCount,financeSummary,series});
 }
 function summarize(rows,month=currentMonth()){
  if(!Array.isArray(rows)||!isMonth(month)||rows.some(row=>!row||typeof row!=='object'||Array.isArray(row)))throw Error('INVALID_DASHBOARD_DATA');
  const inventory=rows.filter(row=>row.status!=='판매완료'),sold=rows.filter(row=>row.status==='판매완료'),inMonth=(row,field,key)=>monthOf(row[field])===key;
  const inventoryCapital=sum(inventory,row=>financing(row.inventoryLoan)),inventoryMargin=sum(inventory,row=>row.margin),monthPurchases=rows.filter(row=>inMonth(row,'purchaseAt',month)),monthSales=sold.filter(row=>inMonth(row,'soldAt',month)),yearSales=sold.filter(row=>{const key=monthOf(row.soldAt);return key&&key.slice(0,4)===month.slice(0,4)&&key<=month;});
  const totalInvestment=sum(inventory,row=>row.inventoryCost),cash=money(totalInvestment-inventoryCapital),series=Array.from({length:3},(_,i)=>shiftMonth(month,i-2)).filter(Boolean).map(key=>{const purchases=rows.filter(row=>inMonth(row,'purchaseAt',key)),sales=sold.filter(row=>inMonth(row,'soldAt',key));return{month:key,purchases:purchases.length,sales:sales.length,margin:sum(sales,row=>row.margin)};});
  return{month,inventoryCapital,cash,totalInvestment,monthPurchaseCount:monthPurchases.length,monthSaleCount:monthSales.length,monthMargin:sum(monthSales,row=>row.margin),yearMargin:sum(yearSales,row=>row.margin),inventoryMargin,inventoryCount:inventory.length,soldCount:sold.length,series,inventoryRecent:recent(inventory,'purchaseAt'),soldRecent:recent(sold,'soldAt')};
 }
 function settlementRows(data,{hideMargin=false}={}){
  if(!data||typeof data!=='object'||Array.isArray(data)||typeof hideMargin!=='boolean')throw Error('INVALID_DASHBOARD_DATA');
  const fields=[['capital','총투자금','totalInvestment','원'],['inventory','재고대출금','inventoryCapital','원'],['cash','현금투자금','cash','원'],['purchase','이번 달 매입','monthPurchaseCount','대'],['sale','이번 달 판매','monthSaleCount','대'],['profit','이번 달 수익','monthMargin','원',true],['year','올해 수익','yearMargin','원',true],['forecast','재고 예상수익','inventoryMargin','원']];
  return Object.freeze(fields.map(([kind,label,field,unit,margin])=>{if(!Object.hasOwn(data,field))throw Error('INVALID_DASHBOARD_DATA');const value=money(data[field]);if((kind==='purchase'||kind==='sale')&&value<0)throw Error('INVALID_DASHBOARD_AMOUNT');const masked=margin===true&&hideMargin;return Object.freeze({kind,label,value:masked?null:value,unit,masked});}));
 }
 function priorityTasks(workflow,options){if(typeof priorities?.project!=='function')throw Error('DASHBOARD_PRIORITIES_UNAVAILABLE');return priorities.project(workflow,options);}
 return Object.freeze({isMonth,currentMonth,monthOf,dateKey,currentDay,inventoryTasks,saleProgress,accountantSummary,accountantDashboard,summarize,settlementRows,priorityTasks});
});
