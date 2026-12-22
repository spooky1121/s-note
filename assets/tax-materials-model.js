/* v2.389 accountant tax materials: pure rules for the three filing worksheets.
   Inputs are the host's company projection plus edits the user keeps in memory only.
   Nothing here stores, logs or sends values; the screen owns their lifetime. */
(function(root,factory){
 'use strict';const model=factory();
 if(typeof module==='object'&&module.exports)module.exports=model;
 if(root&&!root.SnoteTaxMaterialsModel)root.SnoteTaxMaterialsModel=model;
})(typeof window==='undefined'?globalThis:window,function(){
 'use strict';
 const freeze=Object.freeze,MAX_MONEY=999999999999999,MAX_VEHICLES=20000;
 const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 const text=(v,max=200)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,max):'';
 const money=v=>Number.isSafeInteger(v)&&v>=0&&v<=MAX_MONEY?v:null;
 const signed=v=>Number.isSafeInteger(v)&&Math.abs(v)<=MAX_MONEY?v:null;
 const digits=v=>typeof v==='string'?v.replace(/\D/g,''):'';
 function validDate(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const [y,m,d]=value.split('-').map(Number),date=new Date(Date.UTC(y,m-1,d));
  return y>=2000&&y<=2100&&date.getUTCFullYear()===y&&date.getUTCMonth()===m-1&&date.getUTCDate()===d;
 }
 const day=v=>validDate(v)?v:'';
 const compact=v=>String(v||'').replace(/\s+/g,'').toUpperCase();

 // ---------- Labels shared with the screen and the workbook ----------
 const PURCHASE_DOCS=freeze(['영수증','계산서']);
 const PROOF=freeze({
  received:freeze(['세금계산서','계산서','카드전표','현금영수증']),
  missing:freeze(['이체내역만','간이영수증','증빙 없음']),
  review:freeze(['별도 검토'])
 });
 const PROOF_OPTIONS=freeze([...PROOF.received,...PROOF.missing,...PROOF.review]);
 const PURCHASE_STATES=freeze({all:'전체',missing:'누락',review:'검토 대기',ready:'준비 완료',excluded:'공제 제외'});
 const EXPENSE_STATES=freeze({all:'전체',missing:'미수취',unknown:'미확인',received:'수취',review:'별도 검토'});
 const LIMITS=freeze({name:30,model:30,plate:12,vin:30,code:5});
 // Taxes and inventory interest are costs of the vehicle, not purchases with a supplier proof.
 const REVIEW_KEYS=freeze(new Set(['acquisitionTax','incomeTax','inventoryInterest']));

 // ---------- Projection ----------
 function normalize(raw){
  if(!object(raw)||raw.complete!==true||!Array.isArray(raw.vehicles)||raw.vehicles.length>MAX_VEHICLES)throw Error('TAX_PROJECTION_INVALID');
  const seen=new Set(),vehicles=[];
  for(const v of raw.vehicles){
   if(!object(v)||typeof v.id!=='string'||!v.id||v.id.length>200||seen.has(v.id))throw Error('TAX_PROJECTION_INVALID');seen.add(v.id);
   const costs=Array.isArray(v.costs)?v.costs.slice(0,300).filter(c=>object(c)&&money(c.amount)&&typeof c.key==='string').map(c=>freeze({key:text(c.key,80),label:text(c.label,60)||'기타 비용',amount:c.amount,review:REVIEW_KEYS.has(c.key)})):[];
   let income=null;
   if(object(v.income)){
    const i=v.income;
    income=i.complete===true?freeze({complete:true,dealerAmount:signed(i.dealerAmount),brokerName:text(i.brokerName,100),brokerAmount:signed(i.brokerAmount),brokerIdentityStored:i.brokerIdentityStored===true}):freeze({complete:false});
   }
   vehicles.push(freeze({id:v.id,plate:text(v.plate,32),model:text(v.model,200),vin:compact(text(v.vin,40)),year:text(String(v.year??''),8),status:text(v.status,20),
    purchaseAt:day(v.purchaseAt),soldAt:day(v.soldAt),buy:money(v.buy),dealerName:text(v.dealerName,100)||'담당 미지정',dealerKey:text(v.dealerKey,80),costs:freeze(costs),income}));
  }
  return freeze({complete:true,vehicles:freeze(vehicles)});
 }

 // ---------- Period and filters ----------
 function period(kind,year,part){
  const y=Number(year);if(!Number.isInteger(y)||y<2000||y>2100)throw Error('PERIOD_INVALID');
  if(kind==='half'){if(part!==1&&part!==2)throw Error('PERIOD_INVALID');return freeze({kind,year:y,part,start:`${y}-${part===1?'01-01':'07-01'}`,end:`${y}-${part===1?'06-30':'12-31'}`,label:`${y}년 ${part}기 (${part===1?'1~6월':'7~12월'})`});}
  if(kind==='month'){const m=Number(part);if(!Number.isInteger(m)||m<1||m>12)throw Error('PERIOD_INVALID');const last=new Date(Date.UTC(y,m,0)).getUTCDate(),mm=String(m).padStart(2,'0');return freeze({kind,year:y,part:m,start:`${y}-${mm}-01`,end:`${y}-${mm}-${String(last).padStart(2,'0')}`,label:`${y}년 ${m}월`,month:`${y}-${mm}`});}
  throw Error('PERIOD_INVALID');
 }
 const inPeriod=(date,p)=>!!date&&date>=p.start&&date<=p.end;
 const months=p=>{const list=[];const [sy,sm]=p.start.split('-').map(Number),[ey,em]=p.end.split('-').map(Number);for(let y=sy,m=sm;y<ey||(y===ey&&m<=em);m===12?(y++,m=1):m++)list.push(`${y}-${String(m).padStart(2,'0')}`);return list;};
 function matches(query,...values){const q=compact(query).toLowerCase();if(!q)return true;return values.some(v=>compact(v).toLowerCase().includes(q));}

 // ---------- (1) Used-car purchase input tax credit ----------
 const PURCHASE_FIELDS=freeze({doc:'거래구분',no:'사업자·주민번호',name:'공급자명',model:'품명(차종)',plate:'차량번호',vin:'차대번호',date:'취득일자',price:'취득금액',code:'거래처코드'});
 function purchaseIssues(r){
  const issues=[];const need=(field,message)=>issues.push(freeze({field,message:message||PURCHASE_FIELDS[field]+' 필요'}));
  if(!PURCHASE_DOCS.includes(r.doc))need('doc','거래구분 선택 필요');
  const no=digits(r.no);if(!no)need('no');else if(no.length!==10&&no.length!==13)need('no','번호는 숫자 10자리(사업자) 또는 13자리(주민)');
  for(const field of ['name','model','plate','vin']){const value=text(r[field],400);if(!value)need(field);else if(value.length>LIMITS[field])need(field,`${PURCHASE_FIELDS[field]} ${LIMITS[field]}자 이하`);}
  if(!validDate(r.date))need('date');
  if(!(Number.isSafeInteger(r.price)&&r.price>0&&r.price<=MAX_MONEY))need('price','취득금액은 15자리 이하 양수');
  if(r.code&&!/^\d{1,5}$/.test(r.code))need('code','거래처코드는 숫자 5자리 이하');
  return freeze(issues);
 }
 // The same deal recorded twice (dealer list and company purchase) is kept once.
 const dealKey=v=>v.purchaseAt&&v.buy&&compact(v.plate)?[compact(v.plate),v.purchaseAt,v.buy].join('|'):null;
 function purchaseRows(data,p,edits=new Map()){
  const rows=[],first=new Map();
  for(const v of data.vehicles){
   if(!inPeriod(v.purchaseAt,p))continue;
   const key=dealKey(v),duplicateOf=key&&first.has(key)?first.get(key):null;if(key&&!duplicateOf)first.set(key,v.id);
   const e=edits.get(v.id)||{};
   const row={id:v.id,vehicle:v,dealerName:v.dealerName,dealerKey:v.dealerKey,
    doc:e.doc??'',code:e.code??'',no:e.no??'',name:e.name??'',model:e.model??v.model,plate:e.plate??v.plate,vin:e.vin??v.vin,date:e.date??v.purchaseAt,price:e.price??v.buy,
    review:e.review===true,excluded:!!duplicateOf||e.excluded===true,excludeReason:duplicateOf?'동일 거래 중복':e.excluded===true?(e.excludeReason||'공제 제외'):'',duplicate:!!duplicateOf,edited:Object.keys(e).some(k=>!['review'].includes(k))};
   row.issues=purchaseIssues(row);
   row.state=row.excluded?'excluded':row.issues.length?'missing':row.review?'ready':'review';
   rows.push(freeze(row));
  }
  rows.sort((a,b)=>a.date.localeCompare(b.date)||a.plate.localeCompare(b.plate,'ko'));
  return freeze(rows);
 }
 function purchaseExport(rows){
  return rows.filter(r=>r.state==='ready').map(r=>({doc:r.doc,code:r.code||'',no:digits(r.no),name:text(r.name,LIMITS.name),count:1,model:text(r.model,LIMITS.model),qty:1,plate:text(r.plate,LIMITS.plate),vin:text(r.vin,LIMITS.vin),price:r.price,date:r.date,review:true}));
 }

 // ---------- (2) Per-vehicle purchase, upkeep and repair spending ----------
 function proofState(proof){if(PROOF.received.includes(proof))return 'received';if(PROOF.missing.includes(proof))return 'missing';if(PROOF.review.includes(proof))return 'review';return 'unknown';}
 function expenseGroups(data,p,edits=new Map()){
  const groups=[];
  for(const v of data.vehicles){
   // Spending is dated by its own date; undated spending of vehicles bought by period end stays visible as 미확인.
   if(v.purchaseAt&&v.purchaseAt>p.end)continue;
   const items=[];
   v.costs.forEach((c,index)=>{
    const id=v.id+'#'+c.key+'#'+index,e=edits.get(id)||{};
    const item={id,vehicleId:v.id,key:c.key,item:e.item??c.label,vendor:e.vendor??'',date:e.date??'',amount:e.amount??c.amount,proof:e.proof??(c.review?'별도 검토':''),edited:Object.keys(e).length>0,defaultReview:c.review};
    if(item.date&&!inPeriod(item.date,p))return;
    item.state=proofState(item.proof);item.dateKnown=validDate(item.date);
    items.push(freeze(item));
   });
   if(!items.length)continue;
   items.sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999'));
   groups.push(freeze({vehicle:v,items:freeze(items),total:items.reduce((s,i)=>s+i.amount,0)}));
  }
  groups.sort((a,b)=>(a.vehicle.purchaseAt||'').localeCompare(b.vehicle.purchaseAt||'')||a.vehicle.plate.localeCompare(b.vehicle.plate,'ko'));
  return freeze(groups);
 }
 function expenseExport(groups){
  const rows=[];
  for(const g of groups)for(const i of g.items)rows.push({plate:g.vehicle.plate,model:g.vehicle.model,dealer:g.vehicle.dealerName,date:i.dateKnown?i.date:'',item:i.item,vendor:i.vendor,amount:i.amount,proof:i.proof||'미확인'});
  return rows;
 }

 // ---------- (3) Monthly freelance (3.3%) labour cost by person ----------
 // Entries come from saved dealer settlements, by sale month as a reference only.
 // People are merged only by the same 13-digit number, never by a name.
 function payrollEntries(data,p,edits=new Map(),manual=[]){
  const entries=[],pending=[];
  for(const v of data.vehicles){
   if(!v.income||!inPeriod(v.soldAt,p))continue;
   const month=v.soldAt.slice(0,7);
   if(!v.income.complete){pending.push(freeze({vehicle:v,month}));continue;}
   const sources=[{role:'담당',name:v.dealerName,amount:v.income.dealerAmount,person:v.dealerKey?'member:'+v.dealerKey:null,stored:false},
    {role:'알선',name:v.income.brokerName,amount:v.income.brokerAmount,person:null,stored:v.income.brokerIdentityStored}];
   for(const s of sources){
    if(!s.amount||s.amount<=0)continue;
    const id=v.id+'#'+s.role,e=edits.get(id)||{};
    entries.push(freeze({id,source:'settlement',vehicle:v,month:e.month??month,role:s.role,name:e.name??s.name,amount:e.amount??s.amount,person:s.person,identityStored:s.stored,excluded:e.excluded===true,edited:Object.keys(e).length>0}));
   }
  }
  for(const m of manual)if(m&&(!m.month||months(p).includes(m.month)))entries.push(freeze({id:m.id,source:'manual',vehicle:null,month:m.month,role:'수기',name:text(m.name,100),amount:signed(m.amount)??0,person:null,identityStored:false,excluded:m.excluded===true,edited:true}));
  entries.sort((a,b)=>a.month.localeCompare(b.month)||a.name.localeCompare(b.name,'ko'));
  return freeze({entries:freeze(entries),pending:freeze(pending)});
 }
 // numbers: entry id or person key → 13 digits, held by the screen in memory.
 function numberFor(entry,numbers){const own=numbers.get(entry.id);if(own)return own;return entry.person?numbers.get(entry.person)||'':'';}
 function payrollPeople(entries,numbers=new Map()){
  const groups=new Map(),people=[];
  for(const e of entries){
   if(e.excluded)continue;
   const no=numberFor(e,numbers),valid=/^\d{13}$/.test(no),key=valid?e.month+'|'+no:e.month+'|entry|'+e.id;
   let g=groups.get(key);if(!g){g={key,month:e.month,no:valid?no:'',names:new Set(),entries:[],amount:0};groups.set(key,g);people.push(g);}
   g.names.add(e.name);g.entries.push(e);g.amount+=e.amount;
  }
  return freeze(people.map(g=>{
   const names=[...g.names].filter(Boolean),issues=[];
   if(!g.no)issues.push('주민번호 필요');
   if(names.length!==1)issues.push(names.length?'같은 번호에 이름이 다릅니다':'성명 필요');
   if(!(g.amount>0))issues.push('세전 지급액 확인');
   return freeze({key:g.key,month:g.month,no:g.no,name:names[0]||'',names:freeze(names),entries:freeze(g.entries),amount:g.amount,issues:freeze(issues),ready:issues.length===0});
  }).sort((a,b)=>a.month.localeCompare(b.month)||a.name.localeCompare(b.name,'ko')));
 }
 function payrollExport(people){return people.filter(p=>p.ready).map(p=>({month:p.month,name:p.name,no:p.no,amount:p.amount}));}

 // ---------- Display ----------
 function mask(value){
  const d=digits(value);
  if(d.length===13)return d.slice(0,6)+'-'+d[6]+'******';
  if(d.length===10)return d.slice(0,3)+'-'+d.slice(3,5)+'-*****';
  return d?'*'.repeat(Math.min(d.length,13)):'';
 }
 function format(value){const d=digits(value);if(d.length===13)return d.slice(0,6)+'-'+d.slice(6);if(d.length===10)return d.slice(0,3)+'-'+d.slice(3,5)+'-'+d.slice(5);return d;}
 const won=v=>Number.isSafeInteger(v)?v.toLocaleString('ko-KR')+'원':'-';

 return freeze({PURCHASE_DOCS,PROOF,PROOF_OPTIONS,PURCHASE_STATES,EXPENSE_STATES,PURCHASE_FIELDS,LIMITS,
  normalize,period,months,inPeriod,matches,validDate,digits,
  purchaseIssues,purchaseRows,purchaseExport,proofState,expenseGroups,expenseExport,
  payrollEntries,payrollPeople,payrollExport,numberFor,mask,format,won});
});
