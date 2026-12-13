import {mergeDealerActivity,dealerMemberId,normalizeDealerActivity} from './monthly-workbook-dealers.js?v=2.361';
import {normalizeBook,validateBook,calculate} from './monthly-workbook-model.js?v=2.337';

const fields=['buyRate','sellRate','yardRate'],MAX=999999999999;
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
function rateSnapshot(value,scope,month){
 if(!object(value)||value.companyId!==scope.companyId||value.userId!==scope.userId||value.month!==month||!Number.isSafeInteger(value.version)||value.version<0||!object(value.rates)||Object.keys(value.rates).length>2000)throw Error('단가 응답을 확인하지 못했습니다.');
 const rates={};for(const [key,row]of Object.entries(value.rates)){
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(key)||!object(row)||Object.keys(row).length!==3||fields.some(f=>!Object.hasOwn(row,f)||row[f]!==null&&(!Number.isSafeInteger(row[f])||row[f]<0||row[f]>MAX)))throw Error('단가 응답을 확인하지 못했습니다.');
  rates[key]=Object.fromEntries(fields.map(f=>[f,row[f]]));
 }return {...value,rates};
}

const FEES=[['buyFee','buyRate','buyCount'],['sellFee','sellRate','sellCount'],['yardFee','yardRate','sellCount']];
function kstMonth(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit'}).format(new Date());}

/** Pure v2.361 plan. Silent changes are limited to the open (current or later) month
 * and to values that were empty or already derived from the same rate and previous
 * count. Past months, a different typed amount, and clearing a duplicated automatic
 * amount always wait for an explicit user confirmation. */
export function planDealerUpdate({book,activity,rates,priorRates=null,companyId,past}){
 const merged=mergeDealerActivity(book,activity,{companyId});
 if(!merged.applied)return {merged,applied:false,changed:false,changes:[],needsConfirm:false,book};
 const next=merged.book,conflicted=new Set(merged.ambiguousMembers||[]),byMember=new Map(activity.dealers.map(row=>[row.memberId,row]));
 const previous=new Map(book.dealers.map(row=>[row.id,row])),changes=[];
 for(const row of next.dealers){
  const member=dealerMemberId(row.id);if(!member)continue;
  const originId=Object.hasOwn(merged.origins||{},row.id)?merged.origins[row.id]:row.id,prev=originId===null?null:previous.get(originId)||null,wasLinked=!!prev&&prev.id===row.id;
  const conflict=conflicted.has(member);
  if(conflict&&!wasLinked){row.buyCount=null;row.sellCount=null;} // A typed same-name row may already hold these counts.
  else if(conflict)for(const field of ['buyCount','sellCount'])if(prev[field]!==row[field])changes.push({row:row.id,field,kind:'conflict-count',name:row.name,from:prev[field],to:row[field]});
  if(!prev||prev.id!==row.id||prev.name!==row.name||prev.buyCount!==row.buyCount||prev.sellCount!==row.sellCount)changes.push({row:row.id,kind:'link'});
  const counts=byMember.get(member),unit=rates?.rates[member],priorUnit=priorRates?.rates[member];if(!counts||!unit)continue;
  const derived=(field,rate,count)=>wasLinked&&prev[field]!==null&&prev[count]!==null&&[unit,priorUnit].some(value=>value&&value[rate]!==null&&prev[field]===value[rate]*prev[count]);
  for(const [field,rate,count]of FEES){
   const old=prev?prev[field]:null,auto=old===null||derived(field,rate,count);
   if(conflicted.has(member)){
    // A same-name manual row remains: only an amount this automation produced may be
    // removed, and only after confirmation. Typed amounts are never touched.
    if(derived(field,rate,count)){row[field]=null;changes.push({row:row.id,field,kind:'clear',name:row.name,from:old,to:null});}
    continue;
   }
   if(unit[rate]===null||counts[count]===null)continue;
   const amount=unit[rate]*counts[count];if(!Number.isSafeInteger(amount)||amount<0||amount>MAX)throw Error('단가와 대수의 계산 금액을 확인해 주세요. 기존 입력은 유지했습니다.');
   if(row[field]!==amount){row[field]=amount;changes.push({row:row.id,field,kind:auto?'auto':'manual',name:row.name,from:old,to:amount});}
  }
 }
 const changed=merged.changed||changes.some(change=>change.field);
 return {merged,applied:true,changed,changes,book:next,needsConfirm:changed&&(past||changes.some(change=>['manual','clear','conflict-count'].includes(change.kind)))};
}

/** Child-side derived data only. All persistence still uses the existing workbook CAS. */
export function createDealerAutomation(api){
 let activity=null,rates=null,priorRates=null,requests=null,sourceError='',rateError='',timer=null,applying=false,conflicted=new Set(),ambiguousNames=[],proposal=null,applyError='',staleConfirm=false;
 const current=()=>api.scope();
 const active=()=>!!current()&&current().mode==='cloud';
 const matching=()=>active()&&activity?.companyId===current().companyId&&activity?.month===api.month();
 const notice=text=>api.notice(text||'');
 const past=()=>{const now=typeof api.currentMonth==='function'?api.currentMonth():kstMonth();return typeof now==='string'&&api.month()<now;};
 function reset(){clearTimeout(timer);timer=null;activity=null;rates=null;requests=null;priorRates=null;sourceError='';rateError='';conflicted=new Set();ambiguousNames=[];proposal=null;applyError='';staleConfirm=false;notice('');}
 function request(){
  reset();const scope=current();if(!active())return;
  const month=api.month();requests={scope,month,activity:api.id('dealer-activity'),rates:api.id('dealer-rates')};
  api.post({type:'SNOTE_MONTHLY_WORKBOOK_DEALERS_REQUEST',contextKey:scope.key,requestId:requests.activity,month});
  api.post({type:'SNOTE_MONTHLY_RATE_LOAD',contextKey:scope.key,requestId:requests.rates,month});
  timer=setTimeout(()=>{if(!requests||requests.scope!==current()||requests.month!==api.month())return;if(!activity)sourceError='딜러 정보를 확인하지 못했습니다. 기존 입력은 유지했습니다.';if(!rates)rateError='단가를 확인하지 못했습니다. 기존 입금액은 유지했습니다.';apply();},15000);
 }
 function receive(data){
  const month=data.type==='SNOTE_MONTHLY_WORKBOOK_DEALERS'?data.dealerActivity?.month:data.month;
  if(!requests||requests.scope!==current()||requests.month!==api.month()||data.contextKey!==current()?.key||month!==requests.month)return false;
  if(data.type==='SNOTE_MONTHLY_WORKBOOK_DEALERS'&&data.requestId===requests.activity){
   try{activity=normalizeDealerActivity(data.dealerActivity,{companyId:current().companyId,month:api.month()});if(!activity)throw Error('INVALID_ACTIVITY');sourceError=activity.ready?'':String(data.dealerActivity?.message||'딜러 정보를 확인하지 못했습니다. 기존 입력은 유지했습니다.');}
   catch{activity=null;sourceError='딜러 정보를 확인하지 못했습니다. 기존 입력은 유지했습니다.';}
   apply();return true;
  }
  if(data.type==='SNOTE_MONTHLY_RATE_RESULT'&&data.requestId===requests.rates){
   if(data.state==='loaded'){
    try{const next=rateSnapshot(data.snapshot,current(),api.month());if(!rates||next.version>=rates.version){if(rates&&next!==rates)priorRates=rates;rates=next;}rateError='';}catch{rateError='단가 응답을 확인하지 못했습니다. 기존 입금액은 유지했습니다.';}
   }else rateError=String(data.message||'단가를 확인하지 못했습니다. 기존 입금액은 유지했습니다.');
   apply();return true;
  }return false;
 }
 function saved(snapshot){if(!active())return;const next=rateSnapshot(snapshot,current(),api.month());if(rates&&next.version<rates.version)throw Error('단가가 변경되었습니다. 다시 확인해 주세요.');if(rates)priorRates=rates;rates=next;rateError='';apply();}
 function missingDates(){return matching()&&activity.ready?activity.dealers.reduce((sum,row)=>sum+row.missingPurchaseDates+row.missingSoldDates,0):0;}
 function messages(){
  const result=[];
  if(ambiguousNames.length)result.push('동명이인 확인 필요: '+ambiguousNames.map(name=>'“'+name+'”').join(', ')+' 직접 입력 행이 자동 연결 행과 함께 있습니다. 같은 거래면 직접 입력 행을 삭제하고, 다른 거래면 성명을 구분해 주세요. 정리 전까지 해당 딜러의 자동 금액 반영을 멈추고 합계는 미확정으로 표시합니다.');
  const missing=missingDates();
  if(missing)result.push('일부 차량의 날짜가 없어 대수를 확정하지 못했습니다(매입일·판매일 미입력 '+missing+'건). 기존 값은 지우지 않고 유지했습니다. 차량 정보에 날짜를 입력하면 다시 집계하며, 그 전까지 합계와 출력은 미확정입니다.');
  if(staleConfirm)result.push('확인하는 동안 단가·차량 대수 또는 입력이 바뀌어 반영하지 않았습니다. 바뀐 내용을 다시 확인해 주세요.');
  if(proposal?.counts)result.push('동명이인 자동 연결 행의 대수 '+proposal.counts+'개가 바뀌었지만 직접 입력 행의 대수와 합산될 수 있어 반영하지 않았습니다. ');
  if(proposal)result.push((proposal.past?'지난 달 자료는 열람·인쇄·내보내기로 바뀌지 않습니다. ':'')+(proposal.manual?'직접 입력한 금액 '+proposal.manual+'개가 자동 계산 금액과 달라 바꾸지 않았습니다. ':'')+(proposal.clear?'중복된 자동 계산 금액 '+proposal.clear+'개를 비우지 않았습니다. ':'')+'자동 집계 결과를 반영하려면 ‘자동 집계 반영’을 눌러 확인해 주세요.');
  if(rateError)result.push(rateError);
  return result;
 }
 function apply({confirmed=false,token}={}){
  if(applying)return false;const scope=current(),entry=api.entry();
  if(!active()||!entry)return false;
  if(!matching()||!activity.ready){notice(sourceError||'등록 딜러와 차량 대수를 확인하고 있습니다.');api.controls();return false;}
  if(!api.canApply()){notice(sourceError||rateError);api.controls();return false;}
  applying=true;let committed=false;
  try{
   const plan=planDealerUpdate({book:entry.book,activity,rates,priorRates,companyId:scope.companyId,past:past()});
   if(!plan.applied){proposal=null;notice(plan.merged.status==='limit'?'딜러 행 수를 확인해 주세요. 기존 입력은 유지했습니다.':'딜러 정보를 확인하지 못했습니다. 기존 입력은 유지했습니다.');return false;}
   conflicted=new Set(plan.merged.ambiguousMembers||[]);ambiguousNames=plan.merged.ambiguousNames||[];
   const validation=validateBook(plan.book);if(!validation.ok)throw Error(validation.errors[0]?.message||'딜러별 입금 입력을 확인해 주세요.');calculate(validation.book,api.books());
   const target=JSON.stringify(validation.book);applyError='';
   // A confirmation approves only the exact plan that was shown; any later rate, count or book change needs a new confirmation.
   if(confirmed&&token!==undefined&&token!==target){confirmed=false;staleConfirm=true;}else if(confirmed)staleConfirm=false;
   if(plan.changed&&plan.needsConfirm&&!confirmed){
    const details=plan.changes.filter(change=>change.field).map(({name,field,from,to,kind})=>({name,field,from,to,kind}));
    proposal={past:past(),manual:plan.changes.filter(change=>change.kind==='manual').length,clear:plan.changes.filter(change=>change.kind==='clear').length,counts:plan.changes.filter(change=>change.kind==='conflict-count').length,count:plan.changes.length,details,token:target};
   }else{
    proposal=null;
    if(plan.changed){api.commit(normalizeBook(validation.book));committed=true;}
   }
   notice(messages().join(' '));
  }catch(error){applyError=error.message||'자동 집계 내용을 확인해 주세요. 기존 입력은 유지했습니다.';notice(applyError);}
  finally{applying=false;api.controls();}
  return committed;
 }
 function linked(row){const member=dealerMemberId(row.id);return matching()&&activity.ready&&!conflicted.has(member)&&activity.dealers.some(value=>value.memberId===member);}
 function locked(row,field){
  if(!linked(row))return false;if(['name','buyCount','sellCount'].includes(field))return true;
  const unit=rates?.rates[dealerMemberId(row.id)],counts=activity.dealers.find(member=>member.memberId===dealerMemberId(row.id));
  const map={buyFee:['buyRate','buyCount'],sellFee:['sellRate','sellCount'],yardFee:['yardRate','sellCount']},pair=map[field];
  return !!pair&&!!unit&&unit[pair[0]]!==null&&counts[pair[1]]!==null&&row[pair[1]]===counts[pair[1]]&&row[field]===unit[pair[0]]*counts[pair[1]];
 }
 function exportRates(){const out={};for(const row of api.entry()?.book.dealers||[]){const unit=rates?.rates[dealerMemberId(row.id)];if(!unit)continue;const entry={buyRate:locked(row,'buyFee')?unit.buyRate:null,sellRate:locked(row,'sellFee')?unit.sellRate:null,yardRate:locked(row,'yardFee')?unit.yardRate:null};if(Object.values(entry).some(value=>value!==null))out[row.id]=entry;}return out;}
 /** Short labels for outputs. Any entry means the totals must not be presented as final. */
 function unresolved(){
  if(!active())return [];const result=[];
  if(ambiguousNames.length)result.push('동명이인 정리 필요('+ambiguousNames.join(', ')+')');
  const missing=missingDates();if(missing)result.push('날짜 미확정 차량 '+missing+'건');
  if(proposal)result.push('자동 집계 미반영 '+proposal.count+'개 항목');
  if(sourceError)result.push('딜러 자료 확인 실패');
  if(matching()&&activity.ready&&!rates&&!rateError)result.push('단가 확인 중');
  if(rateError)result.push('단가 확인 실패');
  if(applyError)result.push('자동 집계 오류');
  return result;
 }
 return Object.freeze({request,receive,apply,reset,saved,linked,locked,exportRates,unresolved,confirm:token=>apply({confirmed:true,token}),pendingConfirmation:()=>proposal?structuredClone(proposal):null,ready:()=>matching()&&activity.ready,dealers:()=>matching()&&activity.ready?activity.dealers.map(({memberId,name})=>({memberId,name})):[],snapshot:()=>rates});
}
