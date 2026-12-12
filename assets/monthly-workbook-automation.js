import {mergeDealerActivity,dealerMemberId,normalizeDealerActivity} from './monthly-workbook-dealers.js?v=2.344';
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

/** Child-side derived data only. All persistence still uses the existing workbook CAS. */
export function createDealerAutomation(api){
 let activity=null,rates=null,requests=null,sourceError='',rateError='',timer=null,applying=false,ambiguous=false;
 const current=()=>api.scope();
 const active=()=>!!current()&&current().mode==='cloud';
 const matching=()=>active()&&activity?.companyId===current().companyId&&activity?.month===api.month();
 const notice=text=>api.notice(text||'');
 function reset(){clearTimeout(timer);timer=null;activity=null;rates=null;requests=null;sourceError='';rateError='';ambiguous=false;notice('');}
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
    try{const next=rateSnapshot(data.snapshot,current(),api.month());if(!rates||next.version>=rates.version)rates=next;rateError='';}catch{rateError='단가 응답을 확인하지 못했습니다. 기존 입금액은 유지했습니다.';}
   }else rateError=String(data.message||'단가를 확인하지 못했습니다. 기존 입금액은 유지했습니다.');
   apply();return true;
  }return false;
 }
 function saved(snapshot){if(!active())return;const next=rateSnapshot(snapshot,current(),api.month());if(rates&&next.version<rates.version)throw Error('단가가 변경되었습니다. 다시 확인해 주세요.');rates=next;rateError='';apply();}
 function apply(){
  if(applying)return;const scope=current(),entry=api.entry();
  if(!active()||!entry)return;
  if(!matching()||!activity.ready){notice(sourceError||'등록 딜러와 차량 대수를 확인하고 있습니다.');api.controls();return;}
  if(!api.canApply()){notice(sourceError||rateError);api.controls();return;}
  applying=true;
  try{
   const merged=mergeDealerActivity(entry.book,activity,{companyId:scope.companyId});
   if(!merged.applied){notice(merged.status==='limit'?'딜러 행 수를 확인해 주세요. 기존 입력은 유지했습니다.':'딜러 정보를 확인하지 못했습니다. 기존 입력은 유지했습니다.');return;}
   ambiguous=!!merged.ambiguousNames?.length;
   const next=merged.book,byMember=new Map(activity.dealers.map(row=>[row.memberId,row]));let changed=merged.changed;
   if(rates&&!merged.ambiguousNames?.length){for(const row of next.dealers){const member=dealerMemberId(row.id),counts=byMember.get(member),unit=rates.rates[member];if(!counts||!unit)continue;
    for(const [field,rate,count]of [['buyFee','buyRate','buyCount'],['sellFee','sellRate','sellCount'],['yardFee','yardRate','sellCount']]){
     if(unit[rate]===null||counts[count]===null)continue;
     const amount=unit[rate]*counts[count];if(!Number.isSafeInteger(amount)||amount<0||amount>MAX)throw Error('단가와 대수의 계산 금액을 확인해 주세요. 기존 입력은 유지했습니다.');
     if(row[field]!==amount){row[field]=amount;changed=true;}
    }
   }}
   const validation=validateBook(next);if(!validation.ok)throw Error(validation.errors[0]?.message||'딜러별 입금 입력을 확인해 주세요.');calculate(validation.book,api.books());
   if(changed)api.commit(normalizeBook(validation.book));
   const warnings=[merged.unconfirmed?.length?'일부 차량의 날짜가 없어 대수를 확정하지 못했습니다. 기존 값은 유지했습니다.':'',merged.ambiguousNames?.length?'동명이인 딜러의 기존 입금 행을 확인해 주세요.':'',rateError].filter(Boolean);
   notice(warnings.join(' '));
  }catch(error){notice(error.message||'자동 집계 내용을 확인해 주세요. 기존 입력은 유지했습니다.');}
  finally{applying=false;api.controls();}
 }
 function linked(row){return matching()&&activity.ready&&activity.dealers.some(member=>member.memberId===dealerMemberId(row.id));}
 function locked(row,field){
  if(!linked(row))return false;if(['name','buyCount','sellCount'].includes(field))return true;
  const unit=rates?.rates[dealerMemberId(row.id)],counts=activity.dealers.find(member=>member.memberId===dealerMemberId(row.id));
  const map={buyFee:['buyRate','buyCount'],sellFee:['sellRate','sellCount'],yardFee:['yardRate','sellCount']},pair=map[field];
  return !ambiguous&&!!pair&&!!unit&&unit[pair[0]]!==null&&counts[pair[1]]!==null&&row[pair[1]]===counts[pair[1]]&&row[field]===unit[pair[0]]*counts[pair[1]];
 }
 function exportRates(){const out={};for(const row of api.entry()?.book.dealers||[]){const unit=rates?.rates[dealerMemberId(row.id)];if(!unit)continue;const entry={buyRate:locked(row,'buyFee')?unit.buyRate:null,sellRate:locked(row,'sellFee')?unit.sellRate:null,yardRate:locked(row,'yardFee')?unit.yardRate:null};if(Object.values(entry).some(value=>value!==null))out[row.id]=entry;}return out;}
 return Object.freeze({request,receive,apply,reset,saved,linked,locked,exportRates,ready:()=>matching()&&activity.ready,dealers:()=>matching()&&activity.ready?activity.dealers.map(({memberId,name})=>({memberId,name})):[],snapshot:()=>rates});
}
