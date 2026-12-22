/* v2.389 세무자료 관리 (accountant only).
   Reads the host's verified company projection through snoteAccountantBusinessBridge.
   Supplements, resident numbers and revealed broker numbers live only in this session's
   memory: never in storage, URLs, attributes or logs, and they are dropped when the
   company, account or page changes, or when the screen closes. */
(()=>{'use strict';
 if(window.SnoteTaxMaterials)return;
 // Optional modules load in parallel. The model is ready when the group mounts.
 const doc=document;
 let M;
 const PAGE='acctTax',TABS=[['purchase','매입세액공제'],['expense','차량별 지출'],['payroll','인건비 (3.3%)']];
 let session=null,serial=0;

 // ---------- small DOM helpers ----------
 function el(tag,props={},...children){
  const e=doc.createElement(tag);
  for(const[k,v]of Object.entries(props||{})){
   if(v===undefined||v===null||v===false)continue;
   if(k==='class')e.className=v;else if(k==='text')e.textContent=v;else if(k==='dataset')Object.assign(e.dataset,v);
   else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(k in e&&typeof v!=='string')e[k]=v;else e.setAttribute(k,v===true?'':v);
  }
  for(const c of children.flat())if(c!==null&&c!==undefined&&c!==false)e.append(c instanceof Node?c:doc.createTextNode(String(c)));
  return e;
 }
 const button=(label,props={},...children)=>el('button',{type:'button',class:'tax-button',...props},label,...children);
 const ICONS={search:'m16 16 5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0',reload:'M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6',download:'M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 19h14',edit:'M4 20h4L19 9l-4-4L4 16v4Zm9-13 4 4',eye:'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',plus:'M12 5v14M5 12h14',lock:'M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z'};
 function icon(name){const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg'),p=doc.createElementNS(svg.namespaceURI,'path');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.8');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');p.setAttribute('d',ICONS[name]);svg.append(p);return svg;}
 const won=(...args)=>M.won(...args),today=()=>{const d=new Date();return {y:d.getFullYear(),m:d.getMonth()+1};};

 // ---------- session lifetime ----------
 function current(s){
  if(!s||session!==s||!s.live||!s.host.isConnected||!s.host.contains(s.root))return false;
  try{const now=s.bridge.context(PAGE);return !!now?.ready&&now.key===s.context.key&&s.bridge.current(s.context)===true;}catch{return false;}
 }
 function wipe(s){
  // Drop every supplement and number this screen held. Strings cannot be zeroed in JS;
  // releasing all references (and the DOM that showed them) is what we can do.
  s.numbers.clear();s.revealed.clear();s.revealing.clear();s.edits.purchase.clear();s.edits.expense.clear();s.edits.payroll.clear();s.manual.length=0;s.data=null;
  if(s.dialog?.open)try{s.dialog.close();}catch{}
 }
 function reset(){const s=session;session=null;if(!s)return;s.live=false;clearInterval(s.timer);wipe(s);s.root.replaceChildren();s.root.remove();}
 const hasTemporary=s=>!!s&&(s.numbers.size>0||s.edits.purchase.size>0||s.edits.expense.size>0||s.edits.payroll.size>0||s.manual.length>0);
 function beforeLeave(){
  const s=session;if(!s||!current(s)||!hasTemporary(s))return true;
  if(s.busy){status(s,'엑셀을 만드는 중입니다. 끝난 뒤 이동해 주세요.','warn');return false;}
  // Another leave guard can still cancel. Clear the DOM and data together on commit.
  return Promise.resolve(s.confirm('이 화면에서 임시로 입력한 보완 내용과 주민번호는 저장되지 않습니다. 이동하면 모두 지워집니다.',{title:'세무자료 화면을 나갈까요?',confirmText:'지우고 이동',cancelText:'계속 작업',isCurrent:()=>current(s)})).then(ok=>ok===true&&current(s),()=>false);
 }
 function status(s,message,tone=''){if(session!==s)return;s.status.textContent=message;s.status.dataset.tone=tone;}

 // ---------- mount ----------
 function mount(host,{bridge=window.snoteAccountantBusinessBridge,confirm}={}){
  M=window.SnoteTaxMaterialsModel;
  if(!(host instanceof Element)||!M||!bridge||typeof bridge.context!=='function'||typeof bridge.current!=='function'||typeof bridge.load!=='function')return false;
  let context;try{context=bridge.context(PAGE);}catch{return false;}
  if(!context?.ready||bridge.current(context)!==true){reset();return false;}
  if(session&&session.host===host&&session.bridge===bridge&&current(session)&&session.context.key===context.key)return true;
  reset();
  const t=today(),s={host,bridge,context,live:true,id:++serial,busy:false,loading:false,data:null,confirm:typeof confirm==='function'?confirm:(message=>Promise.resolve(window.confirm(message))),
   filter:{mode:'half',year:t.y,part:t.m<=6?1:2,dealer:'all',query:''},tab:'purchase',state:{purchase:'all',expense:'all',payroll:'all'},
   edits:{purchase:new Map(),expense:new Map(),payroll:new Map()},manual:[],numbers:new Map(),revealed:new Set(),revealing:new Map(),open:new Set(),manualSeq:0,version:0};
  build(s);session=s;host.replaceChildren(s.root);
  s.timer=setInterval(()=>{if(session===s&&!current(s))reset();},250);
  void load(s);return true;
 }

 function build(s){
  const root=el('section',{id:'snote-tax-materials',class:'tax-materials','data-accountant-page':PAGE,'aria-labelledby':'tax-title'});
  const head=el('header',{class:'tax-head'},
   el('div',{class:'tax-titles'},el('h2',{id:'tax-title',text:'세무자료 관리'}),el('p',{class:'tax-lead',text:'신고에 쓸 매입·지출·인건비 자료를 기간별로 모아 확인하고 엑셀로 내려받습니다.'})),
   el('p',{class:'tax-privacy'},icon('lock'),el('span',{text:'보완 입력과 주민번호는 이 화면에만 잠시 남고 저장되지 않습니다. 회사·계정을 바꾸거나 화면을 닫으면 지워집니다.'})));
  // Filters: period, dealer, search
  const mode=el('div',{class:'tax-segment',role:'group','aria-label':'기간 단위'});
  for(const[value,label]of[['half','반기'],['month','월']])mode.append(button(label,{class:'tax-seg','aria-pressed':String(s.filter.mode===value),dataset:{mode:value},onclick:()=>{if(s.filter.mode===value)return;s.filter.mode=value;const t=today();s.filter.part=value==='half'?(t.m<=6?1:2):t.m;syncFilters(s);render(s);}}));
  const year=el('select',{class:'tax-select','aria-label':'연도',onchange:()=>{s.filter.year=Number(year.value);render(s);}});
  for(let y=today().y+1;y>=2000;y--)year.append(el('option',{value:String(y),text:y+'년'}));
  const part=el('select',{class:'tax-select','aria-label':'기간',onchange:()=>{s.filter.part=Number(part.value);render(s);}});
  const dealer=el('select',{class:'tax-select tax-dealer','aria-label':'딜러',onchange:()=>{s.filter.dealer=dealer.value;render(s);}});
  const query=el('input',{type:'search',class:'tax-query',maxLength:80,placeholder:'차량번호·차명·딜러 검색','aria-label':'차량번호·차명·딜러 검색',autocomplete:'off',spellcheck:false,oninput:()=>{s.filter.query=query.value;render(s);},onkeydown:e=>{if(e.key==='Escape'&&query.value){query.value='';s.filter.query='';render(s);}}});
  const reload=button('',{class:'tax-icon-button','aria-label':'다시 불러오기',title:'다시 불러오기',onclick:()=>void reloadData(s)});reload.append(icon('reload'));
  const filters=el('div',{class:'tax-filters'},mode,year,part,dealer,el('label',{class:'tax-search search'},icon('search'),query),reload);
  const stats=el('div',{class:'tax-stats',role:'list','aria-label':'조회 요약'});
  const tabs=el('div',{class:'tax-tabs',role:'tablist','aria-label':'세무자료 종류'});
  for(const[key,label]of TABS){const tab=el('button',{type:'button',role:'tab',class:'tax-tab',id:'tax-tab-'+key,'aria-controls':'tax-panel','aria-selected':String(s.tab===key),tabIndex:s.tab===key?0:-1,dataset:{tab:key},text:label,
   onclick:()=>{s.tab=key;syncFilters(s);render(s);},onkeydown:e=>{const i=TABS.findIndex(x=>x[0]===key),n=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;if(!n)return;e.preventDefault();const next=TABS[(i+n+TABS.length)%TABS.length][0];s.tab=next;syncFilters(s);render(s);tabs.querySelector('[data-tab="'+next+'"]').focus();}});tabs.append(tab);}
  const panel=el('div',{id:'tax-panel',class:'tax-panel',role:'tabpanel'});
  const statusLine=el('p',{class:'tax-status',role:'status','aria-live':'polite'});
  const dialog=el('dialog',{class:'tax-dialog','aria-labelledby':'tax-dialog-title'});
  dialog.addEventListener('close',()=>{dialog.replaceChildren();});
  root.append(head,filters,stats,tabs,statusLine,panel,dialog);
  Object.assign(s,{root,status:statusLine,panel,stats,tabs,dialog,controls:{mode,year,part,dealer,query}});
  syncFilters(s);
 }
 function syncFilters(s){
  const c=s.controls;c.year.value=String(s.filter.year);
  for(const b of c.mode.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.mode===s.filter.mode));
  c.part.replaceChildren(...(s.filter.mode==='half'?[[1,'1기 (1~6월)'],[2,'2기 (7~12월)']]:Array.from({length:12},(_,i)=>[i+1,(i+1)+'월'])).map(([v,l])=>el('option',{value:String(v),text:l})));
  c.part.value=String(s.filter.part);
  for(const tab of s.tabs.querySelectorAll('[role=tab]')){const on=tab.dataset.tab===s.tab;tab.setAttribute('aria-selected',String(on));tab.tabIndex=on?0:-1;}
  s.panel.setAttribute('aria-labelledby','tax-tab-'+s.tab);
 }
 function dealerOptions(s){
  const c=s.controls.dealer,seen=new Map();for(const v of s.data?.vehicles||[])if(!seen.has(v.dealerKey||v.dealerName))seen.set(v.dealerKey||v.dealerName,v.dealerName);
  const keep=s.filter.dealer;c.replaceChildren(el('option',{value:'all',text:'전체 딜러'}),...[...seen].sort((a,b)=>a[1].localeCompare(b[1],'ko')).map(([k,n])=>el('option',{value:k,text:n})));
  c.value=seen.has(keep)?keep:'all';s.filter.dealer=c.value;
 }

 // ---------- data ----------
 async function load(s){
  if(!current(s)||s.loading)return;
  s.loading=true;s.root.setAttribute('aria-busy','true');status(s,'자료를 불러오고 있습니다.');
  try{
   const raw=await s.bridge.load(s.context,PAGE);if(!current(s))return;
   s.data=M.normalize(raw);s.version++;dealerOptions(s);status(s,'');render(s);
  }catch(error){if(!current(s))return;s.data=null;render(s);status(s,error?.code==='CONTEXT_CHANGED'?'로그인 또는 상사 연결이 바뀌었습니다.':'자료를 불러오지 못했습니다. 다시 불러오기를 눌러 주세요.','error');}
  finally{if(session===s){s.loading=false;s.root.setAttribute('aria-busy','false');}}
 }
 // Edits are keyed to the loaded rows. Reloading could attach them to changed source rows,
 // so a reload with temporary inputs asks first and starts clean.
 async function reloadData(s){
  if(!current(s)||s.loading||s.busy)return;
  if(hasTemporary(s)){
   const ok=await Promise.resolve(s.confirm('다시 불러오면 이 화면에서 임시로 입력한 보완 내용과 주민번호가 모두 지워집니다.',{title:'자료를 다시 불러올까요?',confirmText:'지우고 다시 불러오기',cancelText:'취소',isCurrent:()=>current(s)})).catch(()=>false);
   if(ok!==true||!current(s))return;
  }
  wipe(s);s.open.clear();s.panel.replaceChildren();s.stats.replaceChildren();
  await load(s);
 }
 function period(s){return M.period(s.filter.mode,s.filter.year,s.filter.part);}
 function visible(s,v){const f=s.filter;return (f.dealer==='all'||(v.dealerKey||v.dealerName)===f.dealer)&&M.matches(f.query,v.plate,v.model,v.dealerName);}
 // Rules (duplicates, periods by supplemented dates, per-number totals) run on the whole
 // company list first; the dealer and search filters only narrow what is shown.
 function views(s){
  if(!s.data)return null;const p=period(s),show=v=>visible(s,v),copies=M.duplicates(s.data);
  const purchase=M.purchaseRows(s.data,p,s.edits.purchase,copies).filter(r=>show(r.vehicle));
  const expense=M.expenseGroups(s.data,p,s.edits.expense,copies).filter(g=>show(g.vehicle));
  const all=M.payrollEntries(s.data,p,s.edits.payroll,s.manual);
  // Hand-added people are not tied to a vehicle, so a dealer filter hides them.
  const entries=all.entries.filter(e=>e.vehicle?show(e.vehicle):s.filter.dealer==='all'&&M.matches(s.filter.query,e.name));
  const payroll={entries,pending:all.pending.filter(x=>show(x.vehicle))};
  const people=M.payrollPeople(entries.filter(e=>!e.excluded),s.numbers);
  return {p,purchase,expense,payroll,people};
 }

 // ---------- rendering ----------
 function render(s){
  if(!current(s))return;
  const v=views(s);renderStats(s,v);
  if(!v){fill(s.panel,el('div',{class:'tax-empty'},el('strong',{text:s.loading?'자료를 불러오고 있습니다.':'자료가 없습니다.'})));return;}
  ({purchase:renderPurchase,expense:renderExpense,payroll:renderPayroll})[s.tab](s,v);
 }
 function card(s,label,value,note,tone,tab,state){
  const go=()=>{s.tab=tab;s.state[tab]=state;syncFilters(s);render(s);s.tabs.querySelector('[data-tab="'+tab+'"]')?.focus();};
  return el('div',{role:'listitem'},el('button',{type:'button',class:'tax-card',dataset:{tone:tone||''},'aria-label':label+' '+value+', '+note+' 보기',onclick:go},el('span',{class:'tax-card-label',text:label}),el('strong',{class:'tax-card-value',text:value}),el('span',{class:'tax-card-note',text:note})));
 }
 function renderStats(s,v){
  if(!v){s.stats.replaceChildren();return;}
  const live=v.purchase.filter(r=>r.state!=='excluded'),missing=v.purchase.filter(r=>r.state==='missing'),ready=v.purchase.filter(r=>r.state==='ready');
  const unpaid=v.expense.flatMap(g=>g.items).filter(i=>i.state==='missing'&&i.dateKnown);
  s.stats.replaceChildren(
   card(s,'조회 매입',live.length+'건',won(live.reduce((t,r)=>t+(Number.isSafeInteger(r.price)?r.price:0),0)),'','purchase','all'),
   card(s,'누락',missing.length+'건','필수 항목 보완 필요',missing.length?'warn':'','purchase','missing'),
   card(s,'준비 완료',ready.length+'건','검토 확인 · 내보내기 대상',ready.length?'ok':'','purchase','ready'),
   card(s,'미수취 합계',won(unpaid.reduce((t,i)=>t+i.amount,0)),unpaid.length+'건 증빙 미수취',unpaid.length?'warn':'','expense','missing'));
 }
 function chips(s,kind,labels,counts){
  const wrap=el('div',{class:'tax-chips',role:'group','aria-label':'상태 필터'});
  for(const[key,label]of Object.entries(labels))wrap.append(button('',{class:'tax-chip','aria-pressed':String(s.state[kind]===key),dataset:{state:key},onclick:()=>{s.state[kind]=key;render(s);}},label,el('span',{class:'tax-chip-count',text:String(counts[key]||0)})));
  return wrap;
 }
 // replaceChildren would print null/false as text; skip optional parts instead.
 const fill=(target,...parts)=>target.replaceChildren(...parts.filter(Boolean));
 const pill=(text,tone)=>el('span',{class:'tax-pill',dataset:{tone},text});
 function empty(title,hint){return el('div',{class:'tax-empty'},el('strong',{text:title}),hint?el('span',{text:hint}):null);}
 function vehicleCell(v,plate=v.plate,model=v.model){return el('div',{class:'tax-vehicle'},el('strong',{text:plate||'번호 없음'}),el('span',{text:model||'차명 없음'}));}

 // (1) purchase
 const PURCHASE_TONE={missing:'warn',review:'info',ready:'ok',excluded:'muted'};
 function renderPurchase(s,v){
  const counts={all:v.purchase.length};for(const r of v.purchase)counts[r.state]=(counts[r.state]||0)+1;
  const rows=v.purchase.filter(r=>s.state.purchase==='all'||r.state===s.state.purchase),ready=rows.filter(r=>r.state==='ready');
  const exportButton=button('',{class:'tax-button tax-primary',disabled:!ready.length||s.busy,onclick:()=>void exportKind(s,'purchase')},icon('download'),' 보이는 준비 완료 '+ready.length+'건 엑셀 (.xls)');
  const table=el('div',{class:'tax-table tax-purchase',role:'table','aria-label':'중고차 매입 목록'},
   el('div',{class:'tax-row tax-row-head',role:'row'},...['취득일','차량','공급자','거래구분','취득금액','상태','검토',''].map(h=>el('span',{role:'columnheader',text:h}))));
  for(const r of rows){
   const reviewBox=el('input',{type:'checkbox',class:'tax-check',checked:r.review&&r.state!=='missing',disabled:r.excluded||r.issues.length>0,'aria-label':(r.plate||'차량')+' 담당자 검토 확인',
    onchange:()=>{const e={...(s.edits.purchase.get(r.id)||{}),review:reviewBox.checked};s.edits.purchase.set(r.id,e);render(s);}});
   const issues=r.excluded?r.excludeReason:r.issues.map(i=>i.message).join(' · ');
   table.append(el('div',{class:'tax-row',role:'row',dataset:{state:r.state}},
    el('span',{role:'cell',class:'tax-date'},r.date||pill('취득일 미입력','warn')),
    el('span',{role:'cell'},vehicleCell(r.vehicle,r.plate,r.model)),
    el('span',{role:'cell',class:'tax-supplier'},el('strong',{text:r.name||'공급자 미입력'}),el('span',{class:'tax-masked',text:r.no?M.mask(r.no):'번호 미입력'})),
    el('span',{role:'cell',class:'tax-doc',text:r.doc||'-'}),
    el('span',{role:'cell',class:'tax-money',text:won(r.price)}),
    el('span',{role:'cell',class:'tax-state'},pill(M.PURCHASE_STATES[r.state],PURCHASE_TONE[r.state]),issues?el('small',{text:issues}):null),
    el('label',{role:'cell',class:'tax-review'},reviewBox,el('span',{class:'tax-review-label',text:'검토 확인'})),
    el('span',{role:'cell',class:'tax-actions'},button(r.state==='missing'?'보완':'상세',{class:'tax-button tax-small','aria-label':(r.plate||'차량')+' '+(r.state==='missing'?'보완':'상세'),onclick:()=>purchaseDialog(s,r.id)}))));
  }
  fill(s.panel,
   el('div',{class:'tax-panel-tools'},chips(s,'purchase',M.PURCHASE_STATES,counts),exportButton),
   el('p',{class:'tax-note',text:'취득일 기준입니다(보완한 날짜가 우선). 취득일이 없는 매입은 모든 기간에 보이니 날짜를 채워 주세요. 같은 차량·취득일·금액의 중복은 전체 목록에서 한 건만 남깁니다. 거래구분을 세금계산서로 고르면 공제 제외됩니다. 필수 항목을 채우고 검토를 체크해야 준비 완료가 되며, 보이는 준비 완료 건만 내려받습니다.'}),
   rows.length?table:empty(v.purchase.length?'이 상태의 매입이 없습니다.':'이 기간에 취득한 차량이 없습니다.','기간·딜러·검색 조건을 확인해 주세요.'));
 }
 function field(label,input,hint){return el('label',{class:'tax-field'},el('span',{class:'tax-field-label',text:label}),input,hint?el('small',{text:hint}):null);}
 function openDialog(s,title,body,onSave){
  const d=s.dialog;if(d.open)d.close();
  const form=el('form',{method:'dialog',class:'tax-form'});
  const error=el('p',{class:'tax-form-error',role:'alert'});
  const actions=el('div',{class:'tax-form-actions'},button('취소',{onclick:()=>d.close()}),el('button',{type:'submit',class:'tax-button tax-primary',text:'적용'}));
  form.append(el('h3',{id:'tax-dialog-title',text:title}),...body,error,actions);
  form.addEventListener('submit',e=>{e.preventDefault();if(!current(s)){d.close();return;}const message=onSave();if(message){error.textContent=message;return;}d.close();render(s);});
  d.replaceChildren(form);d.showModal();form.querySelector('input,select')?.focus();
 }
 const input=(value,props={})=>el('input',{type:'text',autocomplete:'off',spellcheck:false,value:value??'',...props});
 function select(value,options,props={}){const e=el('select',props,...options.map(o=>el('option',{value:o,text:o||'선택'})));e.value=value||'';return e;}
 function readMoney(text){const d=String(text).replace(/[,\s원]/g,'');if(!/^\d{1,15}$/.test(d))return null;const n=Number(d);return Number.isSafeInteger(n)?n:null;}
 function purchaseDialog(s,id){
  const r=views(s)?.purchase.find(x=>x.id===id);if(!r)return;
  const f={doc:select(r.doc,['',...M.PURCHASE_DOC_OPTIONS]),name:input(r.name,{maxLength:40}),no:input(r.no?M.format(r.no):'',{inputMode:'numeric',maxLength:16,'aria-describedby':'tax-no-hint'}),code:input(r.code,{inputMode:'numeric',maxLength:5}),
   model:input(r.model,{maxLength:40}),plate:input(r.plate,{maxLength:16}),vin:input(r.vin,{maxLength:40}),date:input(r.date,{type:'date'}),price:input(Number.isSafeInteger(r.price)?r.price.toLocaleString('ko-KR'):'',{inputMode:'numeric',maxLength:20}),
   excluded:el('input',{type:'checkbox',checked:r.excluded&&!r.duplicate&&!r.invoice,disabled:r.duplicate}),reason:input(r.excluded&&!r.duplicate&&!r.invoice?r.excludeReason:'',{maxLength:40,placeholder:'제외 사유'})};
  const issues=r.issues.length?el('ul',{class:'tax-issues'},...r.issues.map(i=>el('li',{text:i.message}))):null;
  openDialog(s,(r.plate||'차량')+' 매입 보완',[
   el('p',{class:'tax-dialog-lead',text:'수정하면 검토 확인이 풀립니다. 입력값은 이 화면에만 남고 저장되지 않습니다.'}),issues,
   el('div',{class:'tax-grid'},field('거래구분',f.doc,'세금계산서를 고르면 공제 제외'),field('공급자명',f.name,'30자 이하'),field('사업자·주민번호',f.no,'숫자 10자리 또는 13자리'),field('거래처코드 (선택)',f.code,'숫자 5자리 이하'),
    field('품명(차종)',f.model,'30자 이하'),field('차량번호',f.plate,'12자 이하'),field('차대번호',f.vin,'30자 이하'),field('취득일자',f.date),field('취득금액',f.price,'원 단위')),
   r.duplicate?el('p',{class:'tax-note',text:'같은 거래가 이미 목록에 있어 자동으로 제외된 건입니다.'}):el('label',{class:'tax-inline'},f.excluded,' 공제 제외 (세금계산서 외 사유)',f.reason)
  ],()=>{
   const no=M.digits(f.no.value),price=f.price.value.trim()?readMoney(f.price.value):null;
   if(f.price.value.trim()&&price===null)return '취득금액은 숫자로 입력해 주세요.';
   if(no&&no.length!==10&&no.length!==13)return '번호는 숫자 10자리 또는 13자리로 입력해 주세요.';
   const e={doc:f.doc.value,name:f.name.value.trim(),no,code:M.digits(f.code.value),model:f.model.value.trim(),plate:f.plate.value.trim(),vin:f.vin.value.trim().toUpperCase(),date:f.date.value,price,review:false,excluded:f.excluded.checked,excludeReason:f.reason.value.trim()};
   s.edits.purchase.set(r.id,e);return '';
  });
 }

 // (2) expenses
 const EXPENSE_TONE={missing:'warn',unknown:'info',received:'ok',review:'muted'};
 function renderExpense(s,v){
  const all=v.expense.flatMap(g=>g.items),counts={all:all.length};for(const i of all)counts[i.state]=(counts[i.state]||0)+1;
  const groups=v.expense.map(g=>({...g,shown:g.items.filter(i=>s.state.expense==='all'||i.state===s.state.expense)})).filter(g=>g.shown.length);
  const shown=groups.flatMap(g=>g.shown),dated=shown.filter(i=>i.dateKnown),undated=shown.filter(i=>!i.dateKnown),sum=list=>list.reduce((t,i)=>t+i.amount,0);
  const exportButton=button('',{class:'tax-button tax-primary',disabled:!dated.length||s.busy,onclick:()=>void exportKind(s,'expense')},icon('download'),' 기간 내 확인 '+dated.length+'건 엑셀 (.xlsx)');
  const list=el('div',{class:'tax-groups'});
  for(const g of groups){
   const known=g.shown.filter(i=>i.dateKnown),unknown=g.shown.filter(i=>!i.dateKnown);
   const body=el('div',{class:'tax-table tax-expense',role:'table','aria-label':g.vehicle.plate+' 지출'},
    el('div',{class:'tax-row tax-row-head',role:'row'},...['일자','항목','지급처','금액','증빙',''].map(h=>el('span',{role:'columnheader',text:h}))));
   for(const i of g.shown)body.append(el('div',{class:'tax-row'+(i.purchase?' tax-purchase-line':''),role:'row',dataset:{state:i.state,dated:String(i.dateKnown)}},
    el('span',{role:'cell',class:'tax-date'},i.dateKnown?i.date:pill('날짜 미확인','info')),
    el('span',{role:'cell',class:i.purchase?'tax-strong':'',text:i.item}),el('span',{role:'cell',class:i.vendor?'':'tax-faint',text:i.vendor||'지급처 미입력'}),
    el('span',{role:'cell',class:'tax-money',text:won(i.amount)}),
    el('span',{role:'cell'},pill(i.proof||'미확인',EXPENSE_TONE[i.state])),
    el('span',{role:'cell',class:'tax-actions'},button('수정',{class:'tax-button tax-small','aria-label':g.vehicle.plate+' '+i.item+' 수정',onclick:()=>expenseDialog(s,i.id)}))));
   list.append(el('article',{class:'tax-group'},
    el('header',{class:'tax-group-head'},vehicleCell(g.vehicle),el('span',{class:'tax-group-meta',text:[g.vehicle.dealerName,g.vehicle.purchaseAt?'매입 '+g.vehicle.purchaseAt:'매입일 없음'].join(' · ')}),
     el('span',{class:'tax-group-sums'},el('strong',{class:'tax-money',text:'기간 내 '+won(sum(known))}),unknown.length?el('small',{text:'날짜 미확인 '+unknown.length+'건 '+won(sum(unknown))}):null)),body));
  }
  fill(s.panel,
   el('div',{class:'tax-panel-tools'},chips(s,'expense',M.EXPENSE_STATES,counts),exportButton),
   el('p',{class:'tax-note',text:'지출일 기준입니다. 차량 매입가는 매입일에 한 줄로 들어갑니다. 지난 기간에 매입한 차량의 날짜 없는 지출도 보이지만, 매입일로 추정하지 않고 날짜 미확인으로 따로 셉니다. 날짜 미확인 건은 기간 합계와 엑셀에서 빠지니, 날짜를 채우면 해당 기간에 들어갑니다.'}),
   groups.length?el('div',{class:'tax-total'},el('span',{},el('strong',{text:'기간 내 확인 '+dated.length+'건 · '+won(sum(dated))})),undated.length?el('span',{class:'tax-total-aside',text:'날짜 미확인 '+undated.length+'건 · '+won(sum(undated))+' (합계·엑셀 제외)'}):null):null,
   groups.length?list:empty(all.length?'이 증빙 상태의 지출이 없습니다.':'이 기간에 해당하는 지출이 없습니다.','기간·딜러·검색 조건을 확인해 주세요.'));
 }
 function expenseDialog(s,id){
  const i=views(s)?.expense.flatMap(g=>g.items).find(x=>x.id===id);if(!i)return;
  const f={date:input(i.dateKnown?i.date:'',{type:'date'}),item:input(i.item,{maxLength:60}),vendor:input(i.vendor,{maxLength:60}),amount:input(i.amount.toLocaleString('ko-KR'),{inputMode:'numeric',maxLength:20}),proof:select(i.proof,['',...M.PROOF_OPTIONS])};
  openDialog(s,'지출 보완',[el('p',{class:'tax-dialog-lead',text:'날짜를 모르면 비워 두세요. 입력값은 이 화면에만 남고 저장되지 않습니다.'}),
   el('div',{class:'tax-grid'},field('지출일',f.date),field('항목',f.item),field('지급처',f.vendor),field('금액',f.amount,'원 단위'),field('증빙',f.proof,'비워 두면 미확인'))],()=>{
   const amount=readMoney(f.amount.value);if(amount===null||amount<=0)return '금액은 0보다 큰 숫자로 입력해 주세요.';
   if(f.date.value&&!M.validDate(f.date.value))return '지출일을 확인해 주세요.';
   if(!f.item.value.trim())return '항목을 입력해 주세요.';
   s.edits.expense.set(id,{date:f.date.value,item:f.item.value.trim(),vendor:f.vendor.value.trim(),amount,proof:f.proof.value});return '';
  });
 }

 // (3) payroll
 function renderPayroll(s,v){
  const people=v.people,state=s.state.payroll,shown=people.filter(p=>state==='all'||(state==='ready'?p.ready:!p.ready));
  const ready=shown.filter(p=>p.ready),readyAll=people.filter(p=>p.ready);
  const filters=el('div',{class:'tax-chips',role:'group','aria-label':'상태 필터'},...[['all','전체',people.length],['ready','준비 완료',readyAll.length],['missing','보완 필요',people.length-readyAll.length]].map(([k,l,n])=>button('',{class:'tax-chip','aria-pressed':String(state===k),dataset:{state:k},onclick:()=>{s.state.payroll=k;render(s);}},l,el('span',{class:'tax-chip-count',text:String(n)}))));
  const tools=el('div',{class:'tax-panel-tools'},filters,el('div',{class:'tax-tool-group'},
   button('',{class:'tax-button',onclick:()=>manualDialog(s,null)},icon('plus'),' 수기 추가'),
   button('',{class:'tax-button tax-primary',disabled:!ready.length||s.busy,onclick:()=>void exportKind(s,'payroll')},icon('download'),' 보이는 준비 완료 '+ready.length+'명 엑셀 (.xlsx)')));
  const list=el('div',{class:'tax-table tax-payroll',role:'table','aria-label':'인별 인건비'},
   el('div',{class:'tax-row tax-row-head',role:'row'},...['월','성명','주민등록번호','세전 지급액','반영','상태',''].map(h=>el('span',{role:'columnheader',text:h}))));
  for(const p of shown){
   const open=s.open.has(p.key),first=p.entries[0],shownNo=p.no?(s.revealed.has(p.key)?M.format(p.no):M.mask(p.no)):'';
   const numberCell=el('span',{role:'cell',class:'tax-number'});
   if(p.no){numberCell.append(el('span',{class:'tax-masked',text:shownNo}),button('',{class:'tax-icon-button tax-tiny','aria-label':(s.revealed.has(p.key)?'번호 숨기기':'번호 보기')+' '+p.name,'aria-pressed':String(s.revealed.has(p.key)),onclick:()=>{s.revealed.has(p.key)?s.revealed.delete(p.key):s.revealed.add(p.key);render(s);}},icon('eye')),
    button('수정',{class:'tax-button tax-small tax-ghost','aria-label':p.name+' 번호 수정',onclick:()=>numberDialog(s,p.entries)}));}
   else if(p.entries.length===1&&first.identityStored)numberCell.append(button(s.revealing.has(first.id)?'불러오는 중':'저장 번호 불러오기',{class:'tax-button tax-small',disabled:s.revealing.has(first.id),onclick:()=>void reveal(s,first)}),button('입력',{class:'tax-button tax-small tax-ghost','aria-label':first.name+' 번호 입력',onclick:()=>numberDialog(s,[first])}));
   else numberCell.append(button('번호 입력',{class:'tax-button tax-small',onclick:()=>numberDialog(s,[first])}));
   const toggle=button(p.entries.length+'건 보기',{class:'tax-link','aria-expanded':String(open),onclick:()=>{open?s.open.delete(p.key):s.open.add(p.key);render(s);}});
   list.append(el('div',{class:'tax-row',role:'row',dataset:{state:p.ready?'ready':'missing'}},
    el('span',{role:'cell',class:'tax-date',text:p.month}),
    el('span',{role:'cell',class:'tax-person'},el('strong',{text:p.name||'성명 없음'}),p.names.length>1?el('small',{text:p.names.join(', ')}):null),
    numberCell,el('span',{role:'cell',class:'tax-money',text:won(p.amount)}),el('span',{role:'cell'},toggle),
    el('span',{role:'cell',class:'tax-state'},pill(p.ready?'준비 완료':'보완 필요',p.ready?'ok':'warn'),p.issues.length?el('small',{text:p.issues.join(' · ')}):null),
    el('span',{role:'cell'})));
   if(open)for(const e of p.entries)list.append(el('div',{class:'tax-row tax-sub',role:'row'},
    el('span',{role:'cell'}),
    el('span',{role:'cell',class:'tax-person'},el('span',{text:e.name}),el('small',{text:e.role==='수기'?'수기 입력':e.role+' 딜러 · '+e.vehicle.plate})),
    el('span',{role:'cell',class:'tax-faint',text:e.source==='settlement'?'매도 '+e.vehicle.soldAt:''}),
    el('span',{role:'cell',class:'tax-money',text:won(e.amount)}),el('span',{role:'cell'}),el('span',{role:'cell'}),
    el('span',{role:'cell',class:'tax-actions'},e.source==='settlement'?button('번호',{class:'tax-button tax-small tax-ghost','aria-label':e.name+' '+(e.vehicle?.plate||'')+' 이 지급의 번호 변경',onclick:()=>numberDialog(s,[e],true)}):null,
     button('수정',{class:'tax-button tax-small','aria-label':e.name+' 지급 수정',onclick:()=>e.source==='manual'?manualDialog(s,e.id):entryDialog(s,e)}),
     button('제외',{class:'tax-button tax-small tax-ghost','aria-label':e.name+' 지급 제외',onclick:()=>excludeEntry(s,e)}))));
  }
  const excluded=v.payroll.entries.filter(e=>e.excluded);
  fill(s.panel,tools,
   el('p',{class:'tax-note',text:'저장된 딜러 정산서의 담당·알선 세전 금액을 매도월로 나눴습니다. 매도월은 지급월의 참고 기준이니 실제 지급월과 다르면 수정해 주세요. 같은 주민번호끼리만 합산하고, 이름이 같아도 번호가 없으면 합치지 않습니다.'}),
   v.payroll.pending.length?el('p',{class:'tax-note tax-warn',text:'정산서가 완료되지 않은 판매 차량 '+v.payroll.pending.length+'대는 반영되지 않았습니다.'}):null,
   excluded.length?el('p',{class:'tax-note'},'제외한 지급 '+excluded.length+'건 ',button('되돌리기',{class:'tax-link',onclick:()=>{for(const e of excluded){if(e.source==='manual'){const m=s.manual.find(x=>x.id===e.id);if(m)m.excluded=false;}else{const x={...(s.edits.payroll.get(e.id)||{})};delete x.excluded;s.edits.payroll.set(e.id,x);}}render(s);}})):null,
   shown.length?list:empty(people.length?'이 상태의 인원이 없습니다.':'이 기간에 반영할 인건비가 없습니다.','판매완료 차량의 정산서가 저장되어 있는지 확인해 주세요.'));
 }
 function excludeEntry(s,e){if(e.source==='manual'){const m=s.manual.find(x=>x.id===e.id);if(m)m.excluded=true;}else s.edits.payroll.set(e.id,{...(s.edits.payroll.get(e.id)||{}),excluded:true});render(s);}
 // entries: every payment the new number should apply to. A dealer's own number is kept per
 // account; onlyThis keeps the change on one payment (e.g. a broker paid under another number).
 function numberDialog(s,entries,onlyThis=false){
  const first=entries[0],targets=[...new Set(entries.map(e=>onlyThis||!e.person?e.id:e.person))];
  const had=entries.some(e=>M.numberFor(e,s.numbers)),no=input('',{inputMode:'numeric',maxLength:14,placeholder:'숫자 13자리'});
  const lead=onlyThis?'이 지급 한 건에만 적용됩니다.':first.person?'같은 딜러 계정의 다른 지급에도 함께 적용됩니다.':entries.length>1?'이 사람으로 묶인 '+entries.length+'건에 함께 적용됩니다.':'이 지급 건에만 적용됩니다.';
  openDialog(s,first.name+' 주민등록번호 '+(had?'수정':'입력'),[el('p',{class:'tax-dialog-lead',text:lead+' 이 화면에만 잠시 남고 저장되지 않습니다.'}),field('주민등록번호',no,'하이픈 없이 숫자만 입력해도 됩니다.')],()=>{
   const d=M.digits(no.value);if(!/^\d{13}$/.test(d))return '주민등록번호는 숫자 13자리로 입력해 주세요.';
   for(const t of targets){s.numbers.set(t,d);s.revealing.delete(t);}
   if(!onlyThis)for(const e of entries)if(e.person)s.numbers.delete(e.id);
   s.revealed.clear();
   no.value='';return '';
  });
 }
 async function reveal(s,e){
  if(!current(s)||typeof s.bridge.revealBrokerIdentity!=='function'||s.revealing.has(e.id))return;
  // A number typed while the request is in flight wins over the late response.
  const token={},before=s.numbers.get(e.id);s.revealing.set(e.id,token);render(s);
  status(s,'저장된 알선딜러 번호를 불러오고 있습니다.');
  try{const value=await s.bridge.revealBrokerIdentity(s.context,e.vehicle.id,()=>current(s));if(!current(s))return;
   if(s.revealing.get(e.id)!==token||s.numbers.get(e.id)!==before){status(s,'직접 입력한 번호를 유지했습니다.','warn');return;}
   if(!/^\d{13}$/.test(value||''))throw Error('invalid');s.numbers.set(e.id,value);status(s,e.name+' 번호를 불러왔습니다. 기본으로 가려서 표시합니다.','ok');}
  catch(error){if(current(s)&&s.revealing.get(e.id)===token)status(s,error?.code==='CONTEXT_CHANGED'?'로그인 또는 상사 연결이 바뀌었습니다.':'저장된 번호를 불러오지 못했습니다. 직접 입력해 주세요.','error');}
  finally{if(session===s&&s.revealing.get(e.id)===token){s.revealing.delete(e.id);render(s);}}
 }
 function entryDialog(s,e){
  const month=input(e.month,{type:'month'}),name=input(e.name,{maxLength:40}),amount=input(String(e.amount.toLocaleString('ko-KR')),{inputMode:'numeric',maxLength:20});
  openDialog(s,'지급 수정',[el('p',{class:'tax-dialog-lead',text:'정산서 원본은 바뀌지 않고 이 화면의 신고 자료에만 반영됩니다.'}),el('div',{class:'tax-grid'},field('귀속월',month),field('성명',name),field('세전 지급액',amount,'원 단위'))],()=>{
   const n=readMoney(amount.value);if(n===null||n<=0)return '세전 지급액을 확인해 주세요.';if(!/^\d{4}-\d{2}$/.test(month.value))return '귀속월을 선택해 주세요.';if(!name.value.trim())return '성명을 입력해 주세요.';
   s.edits.payroll.set(e.id,{...(s.edits.payroll.get(e.id)||{}),month:month.value,name:name.value.trim(),amount:n});return '';
  });
 }
 function manualDialog(s,id){
  const existing=id?s.manual.find(m=>m.id===id):null,p=period(s),months=M.months(p);
  const month=input(existing?.month||months[months.length-1],{type:'month'}),name=input(existing?.name||'',{maxLength:40}),no=input('',{inputMode:'numeric',maxLength:14,placeholder:existing&&s.numbers.get(existing.id)?'입력된 번호 유지':'숫자 13자리'}),amount=input(existing?existing.amount.toLocaleString('ko-KR'):'',{inputMode:'numeric',maxLength:20});
  openDialog(s,existing?'수기 지급 수정':'수기 지급 추가',[el('p',{class:'tax-dialog-lead',text:'정산서에 없는 지급을 이 화면에만 임시로 추가합니다. 저장되지 않습니다.'}),el('div',{class:'tax-grid'},field('귀속월',month),field('성명',name),field('주민등록번호',no),field('세전 지급액',amount,'원 단위'))],()=>{
   const n=readMoney(amount.value),d=M.digits(no.value);
   if(!/^\d{4}-\d{2}$/.test(month.value))return '귀속월을 선택해 주세요.';if(!months.includes(month.value))return '선택한 조회 기간 안의 월을 골라 주세요.';
   if(!name.value.trim())return '성명을 입력해 주세요.';if(n===null||n<=0)return '세전 지급액을 확인해 주세요.';
   if(d&&!/^\d{13}$/.test(d))return '주민등록번호는 숫자 13자리로 입력해 주세요.';if(!d&&!(existing&&s.numbers.get(existing.id)))return '주민등록번호를 입력해 주세요.';
   const entry=existing||{id:'manual-'+(++s.manualSeq),excluded:false};Object.assign(entry,{month:month.value,name:name.value.trim(),amount:n});
   if(!existing)s.manual.push(entry);if(d)s.numbers.set(entry.id,d);no.value='';return '';
  });
 }

 // ---------- export ----------
 const FILES={purchase:['중고차 매입세액공제','xls'],expense:['차량별 지출','xlsx'],payroll:['사업소득 인건비','xlsx']};
 function exportRows(s,kind){
  const v=views(s);if(!v)return null;
  if(kind==='purchase')return M.purchaseExport(v.purchase.filter(r=>s.state.purchase==='all'||r.state===s.state.purchase));
  if(kind==='expense')return M.expenseExport(v.expense.map(g=>({...g,items:g.items.filter(i=>s.state.expense==='all'||i.state===s.state.expense)})).filter(g=>g.items.length));
  return M.payrollExport(v.people.filter(p=>s.state.payroll!=='missing'));
 }
 const signature=(s,kind,rows)=>JSON.stringify([s.context.key,s.version,s.filter,s.state[kind],rows]);
 async function exportKind(s,kind){
  if(!current(s)||s.busy)return;
  const rows=exportRows(s,kind);if(!rows?.length){status(s,'내보낼 자료가 없습니다.','warn');return;}
  const sensitive=kind!=='expense',before=signature(s,kind,rows);
  if(sensitive){
   const ok=await Promise.resolve(s.confirm((kind==='purchase'?'공급자 사업자·주민번호':'주민등록번호')+'가 그대로 들어 있는 파일입니다. 내려받은 파일은 신고에만 쓰고, 메일·메신저로 보내지 말고, 사용 후 지워 주세요.',{title:rows.length+(kind==='payroll'?'명':'건')+' 엑셀을 내려받을까요?',confirmText:'확인하고 내려받기',cancelText:'취소',danger:true,isCurrent:()=>current(s)})).catch(()=>false);
   if(ok!==true||!current(s))return;
  }
  s.busy=true;render(s);status(s,'엑셀을 만들고 있습니다.');
  let url=null;
  try{
   const {prepareTaxExcel}=await import('./tax-materials-excel.js?v=2.389');
   const create=await prepareTaxExcel();
   // Re-check the account, company, filters and data after every await before building.
   if(!current(s))return;
   const fresh=exportRows(s,kind);
   if(!fresh?.length||signature(s,kind,fresh)!==before){status(s,'조회 조건이나 자료가 바뀌었습니다. 확인한 뒤 다시 내려받아 주세요.','warn');return;}
   const blob=create(kind,fresh);if(!(blob instanceof Blob))throw Error('EXCEL_INVALID');
   const p=period(s),[title,ext]=FILES[kind],name=`${title}_${p.kind==='half'?p.year+'년 '+p.part+'기':p.month}.${ext}`;
   url=URL.createObjectURL(blob);const link=el('a',{href:url,download:name,rel:'noopener',hidden:true});s.root.append(link);link.click();link.remove();
   status(s,name+' 파일을 내려받았습니다.','ok');
  }catch(error){if(current(s))status(s,'엑셀을 만들지 못했습니다. 잠시 뒤 다시 시도해 주세요.','error');}
  finally{if(url){const used=url;setTimeout(()=>URL.revokeObjectURL(used),1500);}if(session===s){s.busy=false;render(s);}}
 }

 for(const name of['snote:auth-reset','pagehide'])window.addEventListener(name,reset);
 window.addEventListener('snote:route-changed',event=>{if(session&&event.detail?.page!==PAGE)reset();});
 window.SnoteTaxMaterials=Object.freeze({mount,reset,beforeLeave});
})();
