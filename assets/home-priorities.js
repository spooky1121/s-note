/* Pure projections of already authorized dashboard sources. No reads or writes. */
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else if(!root.SnoteHomePriorities)root.SnoteHomePriorities=api;})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const MAX_ROWS=10000,DAY=86400000,GROUPS=new Set(['registration','inspection1','inspection2']);
 const plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
 const text=(v,max,optional=false)=>typeof v==='string'&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v)&&(optional||v.trim())?v:null;
 const key=row=>JSON.stringify([row.ownerId,row.id]);
 function date(value){
  if(typeof value!=='string')return null;const m=/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(value.trim());if(!m)return null;
  const y=Number(m[1]),mo=Number(m[2]),d=Number(m[3]),time=new Date(0);time.setUTCHours(0,0,0,0);time.setUTCFullYear(y,mo-1,d);
  return y>=1&&time.getUTCFullYear()===y&&time.getUTCMonth()===mo-1&&time.getUTCDate()===d?time.getTime():null;
 }
 function vehicle(raw){
  if(!plain(raw))return null;const id=text(raw.id,200),ownerId=text(raw.ownerId,200),model=raw.model==null?'':text(raw.model,200,true),plate=raw.plate==null?'':text(raw.plate,40,true);
  return id&&ownerId&&model!==null&&plate!==null?{id,ownerId,model,plate}:null;
 }
 function source(value,normalize,{unique=true}={}){
  if(!plain(value)||value.state!=='ready')return {state:value?.state==='loading'?'loading':'unavailable',rows:null};
  if(!Array.isArray(value.rows)||value.rows.length>MAX_ROWS)return {state:'unavailable',rows:null};
  const seen=new Set(),rows=[];for(const raw of value.rows){const row=normalize(raw);if(!row||unique&&seen.has(key(row)))return {state:'unavailable',rows:null};seen.add(key(row));rows.push(row);}
  return {state:'ready',rows};
 }
 const frozenItems=items=>Object.freeze(items.map(row=>Object.freeze({...row,...(row.missingGroups?{missingGroups:Object.freeze(row.missingGroups.slice())}:{})})));
 function task(kind,label,description,value,items=[]){
  const state=value?.state==='ready'?'ready':value?.state==='loading'?'loading':'unavailable';
  return Object.freeze({kind,label,description,state,count:state==='ready'?items.length:null,items:frozenItems(state==='ready'?items:[])});
 }
 const unavailable=Object.freeze({state:'unavailable'});
 function project(workflow,{now=Date.now()}={}){
  if(!plain(workflow)||!['dealer','admin','accountant'].includes(workflow.role))throw Error('INVALID_DASHBOARD_ROLE');
  const vehicles=source(workflow.vehicles,raw=>{const row=vehicle(raw);return row&&typeof raw.status==='string'?{...row,status:raw.status,purchaseAt:raw.purchaseAt}:null;});
  if(workflow.role==='accountant'){
   const documents=source(workflow.documents,raw=>{const row=vehicle(raw);if(!row||!Array.isArray(raw.missingGroups)||raw.missingGroups.length>3||new Set(raw.missingGroups).size!==raw.missingGroups.length||raw.missingGroups.some(group=>!GROUPS.has(group)))return null;return {...row,missingGroups:raw.missingGroups.slice()};});
   const settlements=source(workflow.settlement,raw=>{const row=vehicle(raw);return row&&typeof raw.needsReview==='boolean'?{...row,needsReview:raw.needsReview}:null;});
   return Object.freeze([
    // No existing source proves a vehicle's legal transfer/registration completion.
    task('transfer-registration','이전등록 확인','차량서류에서 진행 내용을 확인하세요.',unavailable),
    task('missing-documents','미비 서류','등록증과 성능기록부를 확인하세요.',documents,documents.rows?.filter(row=>row.missingGroups.length).map(({missingGroups,...row})=>({...row,missingGroups}))||[]),
    task('settlement-review','정산서 미작성·확인','판매 차량의 저장된 정산서를 확인하세요.',settlements,settlements.rows?.filter(row=>row.needsReview).map(({needsReview,...row})=>row)||[])
   ]);
  }
  const input=source(workflow.customerInput,raw=>{
   const row=vehicle({...raw,id:raw?.carId});if(!row||!['pending','submitted','expired','revoked'].includes(raw.status))return null;
   for(const field of['submittedAt','expiresAt','revokedAt'])if(raw[field]!=null&&(typeof raw[field]!=='string'||!Number.isFinite(Date.parse(raw[field]))))return null;
   return {...row,status:raw.status,submittedAt:raw.submittedAt||null,expiresAt:raw.expiresAt||null,revokedAt:raw.revokedAt||null};
  },{unique:false});
  let customerSource=input,pending=[];
  if(input.state==='ready'){
   if(vehicles.state!=='ready'||!Number.isFinite(now))customerSource=unavailable;
   else{const known=new Map(vehicles.rows.map(row=>[key(row),row])),seen=new Set();for(const row of input.rows){const car=known.get(key(row));if(!car||car.status==='판매완료'||row.status!=='pending'||row.submittedAt||row.revokedAt||row.expiresAt&&Date.parse(row.expiresAt)<=now||seen.has(key(row)))continue;seen.add(key(row));pending.push(vehicle(car));}}
  }
  const contracts=vehicles.rows?.filter(row=>row.status==='계약중').map(row=>vehicle(row))||[];
  const asOf=date(workflow.asOf),long=[];if(vehicles.rows&&asOf!==null){for(const row of vehicles.rows){if(row.status==='판매완료')continue;const bought=date(row.purchaseAt);if(bought===null)continue;const days=Math.floor((asOf-bought)/DAY);if(days>=90)long.push({...vehicle(row),days});}long.sort((a,b)=>b.days-a.days||key(a).localeCompare(key(b)));}
  return Object.freeze([
   task('customer-input','고객 입력 대기','고객이 입력할 정보를 확인하세요.',customerSource,pending),
   task('contract-progress','계약 진행','진행 중인 차량 계약을 이어서 확인하세요.',vehicles,contracts),
   task('long-inventory','장기 재고','매입 후 90일 이상 지난 차량입니다.',asOf===null?unavailable:vehicles,long)
  ]);
 }
 return Object.freeze({project,date,MAX_ROWS});
});
