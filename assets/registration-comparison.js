// Pure comparison of independently entered references with a single reviewed
// crop. Missing answers are never matches. The price query uses OCR evidence
// only, never the answer key. No reads or writes of vehicle records here.
(function(root,factory){
  if(typeof module==='object' && module.exports)module.exports=factory();
  else root.SnoteRegistrationComparison=factory();
})(globalThis,function(){
  'use strict';
  const labels=Object.freeze({
    vehicleType:'차종',origin:'국산/외산',manufacturer:'제작사',model:'차명',registrationFormat:'형식',fuelType:'연료원',
    usage:'용도',modelYear:'모델연도',manufactureYearMonth:'제작연월',firstRegistrationDate:'최초등록일',
    engineType:'원동기 형식',seatingCapacity:'정원 (명)',maxPayloadKg:'적재량 (kg)',displacementCc:'배기량 (cc)',
    grossWeightKg:'총중량 (kg)',specManagementNumber:'제원관리번호'
  });
  const keys=Object.freeze(Object.keys(labels));
  function clean(x){
    if(Number.isSafeInteger(x) && x>=0)return String(x);
    return typeof x==='string' && x.length<=200 ? x.normalize('NFC').trim().replace(/\s+/gu,' ') : '';
  }
  // A stored registration value is a comparison reference only. Never
  // supply it to the recognizer or use a catalogue grade as the full name.
  function reference(car){
    const saved=car?.registrationEvidence||{};
    const valuation=car?.inventoryAcquisitionTax?.valuation;
    const facts=valuation?.identity||{};
    return {
      buyWon:car?.moneyUnit==='KRW'&&Number.isSafeInteger(car.buy)?car.buy:null,
      format:car?.registrationFormat||saved.format||'',
      manufactureYearMonth:car?.manufactureYearMonth||saved.manufactureYearMonth||'',
      make:car?.make||saved.make||'',name:saved.name||car?.group||car?.model||'',purchaseAt:car?.purchaseAt||'',
      modelYear:car?.registrationDates?.modelYear||saved.modelYear||facts.modelYear,
      firstRegistrationDate:car?.registrationDates?.firstRegistrationDate||saved.firstRegistrationDate||facts.firstRegistrationDate,
      engineType:saved.engineType||facts.engineType,seatingCapacity:saved.seatingCapacity??facts.seatingCapacity,
      maxPayloadKg:saved.maxPayloadKg??facts.maxPayloadKg,displacementCc:saved.displacementCc??facts.displacementCc,
      grossWeightKg:saved.grossWeightKg??facts.grossWeightKg,specManagementNumber:saved.specManagementNumber||facts.specManagementNumber,
      fuelType:saved.fuel||valuation?.query?.fuel,origin:({domestic:'국산',imported:'외산'})[saved.origin||valuation?.query?.origin]
    };
  }
  function visionValue(key,raw){
    // The unstructured fallback can include a neighbouring VIN split by OCR.
    if((key==='model'||key==='registrationFormat')&&/(?:^|[^A-Z0-9])(?:[A-Z0-9]\s*){13}(?:\d\s*){3}\d(?![A-Z0-9])/iu.test(clean(raw).normalize('NFKC')))return '';
    const value=zc77Sanitize(key,raw);
    return zc77Valid(key,value)?value:'';
  }
  // Both entry points read the same labelled cells first. Older responses
  // may include the adjoining model year in the unstructured format field.
  function reviewFields(fields){
    const data={...fields.taxEvidence};
    for(const key of ['model','registrationFormat','manufactureYearMonth']){
      data[key]=visionValue(key,data[key]||fields[key]);
    }
    for(const key of data.conflicts||[])delete data[key];
    if(data.conflicts?.includes('manufactureYear'))delete data.manufactureYearMonth;
    return data;
  }
  function expected(row) {
    const facts={...row,manufacturer:row.make,model:row.name,registrationFormat:row.format};
    return keys.map(key=>clean(facts[key]));
  }
  function compare(item, data) {
    const evidence=data.taxEvidence||{}, previous=item.actual||[];
    const actual=keys.map((key,i)=>{
      // Keep correct fields when only a smaller crop is retried.
      if(item.results?.[i]==='일치'||item.results?.[i]==='대조값 없음')return previous[i];
      if(evidence.conflicts?.includes(key)||(key==='manufactureYearMonth'&&evidence.conflicts?.includes('manufactureYear')))return '';
      // Vision's labelled evidence always has these keys, even when null.
      // Only the three validated fields from the same scan may fill a gap.
      const fallback=['model','registrationFormat','manufactureYearMonth'].includes(key)?data.fields?.[key]:null;
      const value=evidence[key]??fallback;
      return clean(value) || previous[i] || '';
    });
    const results=actual.map((v,i)=>!v?'누락':!item.expected[i]?'대조값 없음':
      v===item.expected[i]?'일치':'불일치');
    return {actual,results};
  }
  const retryable=item=>!!item.skipped || item.results?.some((result,i)=>
    result==='불일치'||(result==='누락'&&!!item.expected[i]));
  const won=value=>value.toLocaleString('ko-KR')+'원';
  async function assess(item, lookup, values, bridge) {
    const f=Object.fromEntries(keys.map((key,i)=>[key,item.actual[i]]));
    if(item.conflicts?.length)return '상충하는 등록증 정보 확인 필요 · 자동 대조 보류';
    const kind=/^(?:(?:경형|소형|중형|대형)\s*)?(승용|승합|화물|이륜)(?:자동차|차)?$/.exec(f.vehicleType);
    const category=kind&&({승용:'passenger',승합:'van',화물:'truck',이륜:'motorcycle'})[kind[1]];
    const origin=f.origin==='국산'?'domestic':f.origin==='외산'?'imported':'';
    const use=['자가용','비사업용','비영업용'].includes(f.usage)?'private':['영업용','사업용'].includes(f.usage)?'business':'';
    const input={year:2027,category,origin,make:f.manufacturer,format:f.registrationFormat,name:f.model,fuel:f.fuelType};
    if(!category||!origin||!input.make||!input.name||!input.format)
      return '2027년 기준가격 · 차종, 국산/외산, 제작사, 차명, 형식 확인 필요';
    if(item.results.slice(0,6).includes('불일치'))return '등록증 대조값 불일치 · 기준가격 선택 보류';
    const {match,total}=await lookup.verifiedSearch(input,bridge,values.rules,{use,modelYear:f.modelYear});
    if(!match)return '2027년 기준가격 후보 '+total+'건 · 정확한 형식과 차명, 연료원 확인 필요';
    const prefix='2027년 '+match.sheet+' '+match.row+'행 · 고시표 '+(match.eco?6:5)+'개 항목 일치 · 기준가격 '+won(match.priceWon)+' · ';
    if(!/^2027-/.test(item.acquiredOn))return prefix+'취득일이 2027년으로 확인되지 않아 시가표준액 적용 보류';
    if(!item.unchanged||!use||(!f.manufactureYearMonth&&!item.manufactureYear&&!f.modelYear))
      return prefix+'제작연도 또는 모델연도와 용도 이력 확인 필요';
    if(item.results.some((r,i)=>r==='불일치'&&([6,8,9].includes(i)||i===7&&!f.manufactureYearMonth&&!item.manufactureYear)) || f.manufactureYearMonth>item.acquiredOn.slice(0,7)
        ||f.firstRegistrationDate && (f.firstRegistrationDate>item.acquiredOn||f.firstRegistrationDate.slice(0,7)<f.manufactureYearMonth))
      return prefix+'제작연월, 최초등록일, 용도와 취득일 대조 필요';
    const amount=values.calculate({...input,priceWon:match.priceWon,manufactureYear:item.manufactureYear,manufactureYearMonth:f.manufactureYearMonth,modelYear:f.modelYear,
      acquiredOn:item.acquiredOn,use,history:'unchanged'});
    if(match.standards?.[use]?.[Math.min(20,amount.age)]!==amount.standardWon)
      return prefix+'저장액과 잔가율 계산 결과 불일치 · 적용 보류';
    return prefix+(amount.yearSource==='modelYear'?'모델연도 ':'제작연도 ')+amount.basisYear+'년 · '+(amount.age?'경과 '+amount.age+'년':'1년 미만')+' · 잔가율 '+amount.rateText+' · 시가표준액 '+won(amount.standardWon)+' (DB 계산 대조 완료)'+
      (amount.warning?' · 잠정 · '+amount.warning:'');
  }
  return Object.freeze({keys,labels,clean,reference,visionValue,reviewFields,expected,compare,retryable,assess});
});
