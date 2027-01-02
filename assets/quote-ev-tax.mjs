// Customer quotation only. Sale-price 7% estimate, not dealer inventory tax
// or a determination of the actual taxable base/acquisition date.
// 지방세특례제한법 제66조제4항, 법률 제22178호 부칙 제1조·제4조.
// https://www.law.go.kr/LSW/lsRvsDocListP.do?chrClsCd=010102&lsId=011178
// Statutory amounts and the vehicle list have separate timelines.
// The listed notice stays in force until another one replaces it (owner
// decision, 2027-01-02). When a new notice is issued, put its effective day in
// supersededFrom first, then add the new reviewed list. verifiedThrough only
// records the last day the official page was compared. It is not an expiry.
import {evFamily,evMaker} from './quote-ev-names.mjs?v=2.425';
export const EV_QUOTE_LIST = Object.freeze({
 notice:'2026-160', effectiveFrom:'2026-12-18', verifiedThrough:'2027-01-01', supersededFrom:null,
 officialSha256:'c43593a5ba28eb787181686a9bdbbcda2f80277a5df463d77ac0fdad9ef7e58d',
 source:'https://www.law.go.kr/LSW/admRulInfoR.do?admRulSeq=2100000289946',
 ecoVersion:'ec215e99a11564f4a2b9ef12d80d1548a623fa2bbdb44dc804aba9975b53065b'
});
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
export function evQuoteCapWon(acquiredOn){
 if(!validDate(acquiredOn)||acquiredOn<'2026-01-01')return 0;
 if(acquiredOn<='2026-12-31')return 1_400_000;
 if(acquiredOn<='2027-12-31')return 900_000;
 if(acquiredOn<='2029-12-31')return 700_000;
 return 0;
}
// This is a new review of the *same* notice and workbook. A changed
// publication needs a new reviewed dataset, not just a new timestamp.
// Only accept the atomic receipt loaded from this release's own origin.
const checkedReceipts=new WeakSet();
const seoulDay=ms=>new Date(ms+9*3600000).toISOString().slice(0,10);
export async function loadQuoteRenewal(signal){
 const controller=new AbortController(),abort=()=>controller.abort();
 if(signal?.aborted)return null;
 signal?.addEventListener('abort',abort,{once:true});
 const timer=setTimeout(abort,3500);
 try{
  const response=await fetch(new URL('./quote-rules/ev-renewal.json',import.meta.url),
   {cache:'no-store',mode:'same-origin',redirect:'error',signal:controller.signal});
  if(!response.ok||response.redirected)return null;
  const r=await response.json();
  if(controller.signal.aborted||r?.schema!==1||r.reviewed!==true||
     !['notice','source','officialSha256','ecoVersion','effectiveFrom'].every(k=>r[k]===EV_QUOTE_LIST[k])||
     !validDate(r.verifiedThrough)||r.verifiedThrough<=EV_QUOTE_LIST.verifiedThrough||
     typeof r.checkedAt!=='string')return null;
  const at=Date.parse(r.checkedAt),served=Date.parse(response.headers.get('Date'));
  if(!Number.isFinite(at)||!Number.isFinite(served)||new Date(at).toISOString()!==r.checkedAt||
     seoulDay(at)!==r.verifiedThrough||at>served+999||at>Date.now()+999)return null;
  const receipt=Object.freeze({checkedAt:r.checkedAt,verifiedThrough:r.verifiedThrough});
  checkedReceipts.add(receipt);
  return receipt;
 }catch{return null;}
 finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
export function reviewedQuoteDay(ecoVersion,receipt){
 if(ecoVersion!==EV_QUOTE_LIST.ecoVersion)return null;
 return checkedReceipts.has(receipt)?receipt.verifiedThrough:EV_QUOTE_LIST.verifiedThrough;
}
export function evQuoteListCovers(date,ecoVersion,{effectiveFrom,supersededFrom}=EV_QUOTE_LIST){
 return ecoVersion===EV_QUOTE_LIST.ecoVersion&&validDate(date)&&date>=effectiveFrom&&
  (supersededFrom===null||date<supersededFrom);
}
export function evQuoteDateConflict(acquiredOn,transferDate){
 return validDate(acquiredOn)&&validDate(transferDate)&&transferDate<acquiredOn;
}
// A registry lookup must use all certified specifications on the acquisition
// day. Do not carry a list entry forward to a date outside its validity.
export function activeQuoteBev(eco,date){
 return eco?.status==='가능'&&eco.technology==='BEV'&&!!eco.source&&
  validDate(eco.effectiveFrom)&&eco.effectiveFrom<=date&&
  (eco.excludedFrom===null||validDate(eco.excludedFrom)&&date<eco.excludedFrom);
}
const norm=x=>typeof x==='string'?x.normalize('NFKC').trim().replace(/\s+/gu,' ').toUpperCase():'';
// The certified BEV row is necessary even when the optional fuel field
// is blank. A supplied fuel must unambiguously describe battery power.
const batteryFuels = new Set(['전기','전기차','전기자동차','전기(배터리)','순수전기','EV','BEV','ELECTRIC','BATTERYELECTRIC']);
export function conflictingEvFuel(fuel){
 if(fuel==null)return false;
 if(typeof fuel!=='string')return true;
 const value=norm(fuel).replace(/\s/g,'');
 return !!value&&!batteryFuels.has(value);
}
export function conflictingBevEvidence(vehicle,acquiredOn){
 const {fuel,cc,manufactureYear:year,manufactureYearMonth:month}=vehicle;
 if(conflictingEvFuel(fuel))return true;
 if(cc!=null&&cc!==0&&!(typeof cc==='string'&&/^0*$/.test(cc.trim())))return true;
 // A model year may lead the actual build. Only compare the build fields.
 if(year!=null&&year!==''&&(!/^[12]\d{3}$/.test(String(year))||String(year)>acquiredOn.slice(0,4)))return true;
 if(month!=null&&month!==''&&(!/^[12]\d{3}-(?:0[1-9]|1[0-2])$/.test(month)||
    month>acquiredOn.slice(0,7)||year!=null&&year!==''&&String(year)!==month.slice(0,4)))return true;
 return false;
}
// Sheet 2 includes light vehicles and trucks. A passenger selection
// alone must not make them eligible for this 7% quote.
export function ordinaryQuoteBev(make,model){
 return !!evFamily(make,model);
}
function modelNorm(make,x){
 let s=norm(x);
 if(make==='테슬라')s=s.replace(/^모델\s*([3YSX])(?= |$)/,'MODEL $1').replace(/롱\s*레인지/g,'LONG RANGE').replace(/퍼포먼스/g,'PERFORMANCE').replace(/스탠다드\s*레인지\s*플러스/g,'STANDARD RANGE PLUS').replace(/스탠다드\s*레인지/g,'STANDARD RANGE');
 return s;
}
export function quoteEvTax({baseWon,quoteOn,acquiredOn=quoteOn,identity,transferDate=identity?.transferDate,catalog,manualDeduction=false}){
 const fail=status=>({status,discountWon:0,netWon:null});
 if(!Number.isSafeInteger(baseWon)||baseWon<0||baseWon>1e12||!validDate(acquiredOn))return fail('invalid');
 if(manualDeduction)return fail('manual');
 if(evQuoteDateConflict(acquiredOn,transferDate))return fail('date-review');
 const capWon=evQuoteCapWon(acquiredOn);
 if(!capWon)return fail('law-review');
 if(!evQuoteListCovers(acquiredOn,catalog?.registry?.versions?.eco)||catalog.reviewed!==true||
    catalog.notice!==EV_QUOTE_LIST.notice||catalog.sha256!==EV_QUOTE_LIST.officialSha256||catalog.powertrain!=='BEV'||catalog.effectiveFrom!==EV_QUOTE_LIST.effectiveFrom||
    catalog.verifiedThrough!==EV_QUOTE_LIST.verifiedThrough||!Array.isArray(catalog.rows)||
    typeof catalog.registry.matchEco!=='function')return fail('catalog-review');
 const make=evMaker(identity?.make);
 if(!make)return fail('identity-review');
 if(identity.technology&&identity.technology!=='BEV'||identity.category&&identity.category!=='passenger'||
    identity.use&&identity.use!=='private'||identity.legalException||conflictingBevEvidence(identity,acquiredOn))return fail('scope-review');
 if(identity.vehicleType&&!['승용','승용차','비영업용 승용','비영업용 승용차'].includes(identity.vehicleType))return fail('scope-review');
 const grade=modelNorm(make,identity.grade),subgrade=modelNorm(make,identity.subgrade);
 const bases=[identity.model,identity.group,identity.generation].map(x=>modelNorm(make,x)).filter(Boolean);
 const candidates=new Set();
 for(let base of bases){
  for(const prefix of [norm(identity.make),make])if(base.startsWith(prefix+' '))base=base.slice(prefix.length+1);
  if(grade){
   if(base.endsWith(' '+grade+(subgrade?' '+subgrade:'')))candidates.add(base);
   candidates.add([base,grade,subgrade].filter(Boolean).join(' '));
  }else if(!subgrade)candidates.add(base);
 }
 const matched=catalog.rows.filter(r=>norm(r.make)===make&&candidates.has(norm(r.model))&&evFamily(make,r.model));
 if(matched.length===0)return fail('not-listed');
 const names=new Set(matched.map(r=>norm(r.model)));
 if(names.size!==1||matched.some(r=>!validDate(r.from)||r.from>acquiredOn||r.until!==null&&(!validDate(r.until)||r.until<=acquiredOn)))return fail('identity-review');
 // Name-only legacy rows cannot establish the specifications of this car.
 const eco=catalog.registry.matchEco({...identity,make,model:matched[0].model,technology:'BEV',transferDate:acquiredOn});
 if(!activeQuoteBev(eco,acquiredOn))return fail('identity-review');
 const gross100=BigInt(baseWon)*7n,cap100=BigInt(capWon)*100n;
 const net100=gross100>cap100?gross100-cap100:0n;
 const grossWon=Number(gross100/1000n*10n),netWon=Number(net100/1000n*10n);
 return {status:'estimate',provisional:false,grossWon,discountWon:grossWon-netWon,netWon,notice:catalog.notice,model:matched[0].model};
}
export async function loadQuoteEvCatalog(){
 const r=await fetch(new URL('./quote-ev-catalog.json?v=20270101',import.meta.url),{cache:'no-cache'});
 if(!r.ok)throw Error('EV catalog unavailable');
 const {loadQuoteRegistry}=await import('./quote-registry.mjs?v=2.425');
 const [catalog,registry,renewal]=await Promise.all([r.json(),loadQuoteRegistry(),loadQuoteRenewal()]);
 return {...catalog,registry,renewal};
}
