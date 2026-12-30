// Customer quotation only. Sale-price 7% estimate, not dealer inventory tax
// or a determination of the actual taxable base/acquisition date.
export const EV_QUOTE_CAP_WON = 1400000;
export const EV_QUOTE_CONFIRMED_THROUGH = '2026-12-31';
export const EV_QUOTE_PROVISIONAL_THROUGH = '2027-12-31';
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const norm=x=>typeof x==='string'?x.normalize('NFKC').trim().replace(/\s+/gu,' ').toUpperCase():'';
const makes=new Map([
 ['테슬라','테슬라'],['TESLA','테슬라'],['현대','현대자동차'],['현대자동차','현대자동차'],['HYUNDAI','현대자동차'],['제네시스','현대자동차'],['GENESIS','현대자동차'],['기아','기아'],['KIA','기아'],
 ['BMW','BMW'],['벤츠','메르세데스벤츠'],['메르세데스벤츠','메르세데스벤츠'],['메르세데스-벤츠','메르세데스벤츠'],['MERCEDES-BENZ','메르세데스벤츠'],['아우디','AUDI'],['AUDI','AUDI'],['폭스바겐','폭스바겐'],['VOLKSWAGEN','폭스바겐'],['폴스타','폴스타'],['POLESTAR','폴스타'],['볼보','볼보'],['VOLVO','볼보'],['포르쉐','포르쉐코리아'],['PORSCHE','포르쉐코리아'],['BYD','BYD'],['비야디','BYD'],['쉐보레','한국GM'],['CHEVROLET','한국GM']
]);
// Deliberately limited to recognizable battery-only ordinary passenger models.
// The government workbook also contains trucks, vans, microcars and names
// shared with combustion models. Neither model names nor 7% prove eligibility.
function ordinary(make,model){
 switch(make){
  case '테슬라':return /^MODEL [3YSX](?: |$)/.test(model);
  case '현대자동차':return /^(?:더 뉴 )?아이오닉\s*[569](?:N| |$)|^(?:디 올 뉴 )?코나 일렉트릭(?: |$)|^GV60(?: |$)|^GV70 ELECTRIFIED(?: |$)/.test(model);
  case '기아':return /^(?:더 뉴 )?EV[34569](?: |$)|^니로 EV(?: |$)/.test(model);
  case 'BMW':return /^I(?:3|4|5|7|X|X1|X2|X3)(?: |$)/.test(model);
  case '메르세데스벤츠':return /^(?:MERCEDES-BENZ )?EQ[ABES](?:\d| |$)|^MERCEDES-MAYBACH EQS(?: |$)/.test(model);
  case 'AUDI':return /\bE-TRON\b/.test(model);
  case '폭스바겐':return /^ID\.[45](?: |$)/.test(model);
  case '폴스타':return /^POLESTAR [234](?: |$)/.test(model);
  case '볼보':return /^(?:볼보 )?(?:EX\s?(?:30|40|90)|EX30CC|ES90)(?: |$)|^(?:C40|XC40) RECHARGE TWIN(?: |$)/.test(model);
  case '포르쉐코리아':return /^타이칸(?: |$)|^카이엔(?: S)?(?: COUPE)? 일렉트릭(?: |$)/.test(model);
  case 'BYD':return /^BYD (?:ATTO3|DOLPHIN|SEAL)(?: |$)|^SEALION 7(?: |$)/.test(model);
  case '한국GM':return /^CHEVROLET BOLT (?:EV|EUV)(?: |$)|^쉐보레 이쿼녹스 EV(?: |$)/.test(model);
  default:return false;
 }
}
function modelNorm(make,x){
 let s=norm(x);
 if(make==='테슬라')s=s.replace(/^모델\s*([3YSX])(?= |$)/,'MODEL $1').replace(/롱\s*레인지/g,'LONG RANGE').replace(/퍼포먼스/g,'PERFORMANCE').replace(/스탠다드\s*레인지\s*플러스/g,'STANDARD RANGE PLUS').replace(/스탠다드\s*레인지/g,'STANDARD RANGE');
 return s;
}
export function quoteEvTax({baseWon,quoteOn,identity,catalog,manualDeduction=false}){
 const fail=status=>({status,discountWon:0,netWon:null});
 if(!Number.isSafeInteger(baseWon)||baseWon<0||baseWon>1e12||!validDate(quoteOn))return fail('invalid');
 if(manualDeduction)return fail('manual');
 if(quoteOn<'2026-12-18'||quoteOn>EV_QUOTE_PROVISIONAL_THROUGH)return fail('law-review');
 if(catalog?.reviewed!==true||catalog.notice!=='2026-160'||catalog.powertrain!=='BEV'||catalog.effectiveFrom!=='2026-12-18'||catalog.verifiedThrough!==EV_QUOTE_CONFIRMED_THROUGH||!Array.isArray(catalog.rows))return fail('catalog-review');
 const make=makes.get(norm(identity?.make));
 if(!make)return fail('identity-review');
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
 // The quote date is only an estimate of timing. The approved snapshot is
 // frozen for 2027; never mark an unpromulgated amount as actual tax.
 const asOf=quoteOn>EV_QUOTE_CONFIRMED_THROUGH?EV_QUOTE_CONFIRMED_THROUGH:quoteOn;
 const matched=catalog.rows.filter(r=>norm(r.make)===make&&candidates.has(norm(r.model))&&ordinary(make,norm(r.model)));
 if(matched.length===0)return fail('not-listed');
 const names=new Set(matched.map(r=>norm(r.model)));
 if(names.size!==1||matched.some(r=>!validDate(r.from)||r.from>asOf||r.until!==null&&(!validDate(r.until)||r.until<=asOf)))return fail('identity-review');
 const gross100=BigInt(baseWon)*7n,cap100=BigInt(EV_QUOTE_CAP_WON)*100n;
 const net100=gross100>cap100?gross100-cap100:0n;
 const grossWon=Number(gross100/1000n*10n),netWon=Number(net100/1000n*10n);
 return {status:'estimate',provisional:quoteOn>EV_QUOTE_CONFIRMED_THROUGH,grossWon,discountWon:grossWon-netWon,netWon,notice:catalog.notice,model:matched[0].model};
}
export async function loadQuoteEvCatalog(){
 const r=await fetch(new URL('./quote-ev-catalog.json?v=2026-160',import.meta.url),{cache:'no-cache'});
 if(!r.ok)throw Error('EV catalog unavailable');
 return r.json();
}
