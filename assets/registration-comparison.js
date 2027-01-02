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
    // With an empty format cell the neighbouring year can slide into its place.
    if(/^(?:19|20)\d{2}(?:-\d{2})?$/.test(data.registrationFormat)&&
       [data.modelYear,data.manufactureYear,data.manufactureYearMonth].some(v=>v&&String(v)===data.registrationFormat))delete data.registrationFormat;
    for(const key of data.conflicts||[])delete data[key];
    if(data.conflicts?.includes('manufactureYear'))delete data.manufactureYearMonth;
    return data;
  }
  // Values from one photo that cannot all be right, or rarely are. Nothing is
  // corrected or removed here. The caller asks a person to compare the original
  // and keeps the reading out of tax, learning and storage until then.
  const vinYears='ABCDEFGHJKLMNPRSTVWXY123456789';
  const engineFuel=engine=>/^D[346][A-Z]{2}$/.test(engine)?'경유':/^G[346][A-Z]{2}$/.test(engine)?'휘발유':/^L[46][A-Z]{2}$/.test(engine)?'엘피지':'';
  // A hybrid shares its engine code with a petrol car, so the code alone
  // settles nothing once the name or the fuel mentions electricity.
  function impliedFuel(data){
    if(/하이브리드|HYBRID|PHEV|전기|일렉트릭|EV/iu.test(String(data?.model||'')+String(data?.fuelType||''))||data?.fuelReview)return '';
    return engineFuel(String(data?.engineType||'').toUpperCase());
  }
  function bracketed(text){
    const open=[];
    for(const c of String(text||'').normalize('NFKC')){
      if(c==='('||c==='[')open.push(c);
      else if(c===')'||c===']'){if(open.pop()!==(c===')'?'(':'['))return false;}
    }
    return !open.length;
  }
  function doubts(data,ids={}){
    const found=[],kind=/^(경형|경|소형|중형|대형)?(승용|승합|화물|특수)/.exec(String(data?.vehicleType||'').replace(/\s/g,''));
    const {seatingCapacity:seats,maxPayloadKg:payload,grossWeightKg:gross,displacementCc:cc}=data||{};
    const light=!!kind?.[1]?.startsWith('경');
    if(kind?.[2]==='승용'&&seats>10)found.push('차종은 승용인데 승차정원이 '+seats+'명입니다');
    // Older or specially equipped vans may seat fewer, so this only asks.
    if(kind?.[2]==='승합'&&!light&&seats>0&&seats<11)found.push('차종은 승합인데 승차정원이 '+seats+'명입니다');
    if(Number.isInteger(payload)&&Number.isInteger(gross)&&gross>0&&payload>=gross)found.push('최대적재량이 총중량보다 작지 않습니다');
    if(light&&cc>=1000)found.push('차종은 경형인데 배기량이 '+cc+'cc입니다');
    // Domestic engine codes name the fuel, and a passenger car has no payload.
    const engine=String(data?.engineType||'').toUpperCase(),fuel=String(data?.fuelType||'').replace(/\s/g,''),implied=engineFuel(engine);
    if(implied&&fuel&&!fuel.includes(implied)&&!(implied==='엘피지'&&/LPG/i.test(fuel))&&!(implied==='휘발유'&&/엘피지|LPG|CNG/i.test(fuel)))
      found.push('원동기형식은 '+engine+'인데 연료가 '+fuel+'입니다');
    if(/하이브리드|HYBRID/i.test(String(data?.model||''))&&fuel&&!fuel.includes('하이브리드'))found.push('차명은 하이브리드인데 연료가 '+fuel+'입니다');
    if(kind?.[2]==='승용'&&payload>0&&!(Number.isInteger(gross)&&payload>=gross))found.push('차종은 승용인데 최대적재량이 '+payload+'kg입니다');
    if(kind?.[2]&&kind[2]!=='승용'&&payload>0&&gross==null)found.push('총중량을 읽지 못해 최대적재량 '+payload+'kg과 비교하지 못했습니다');
    if(kind?.[2]==='승용'&&seats===1)found.push('차종은 승용인데 승차정원이 1명입니다');
    if(kind?.[2]==='승용'&&gross>5000)found.push('차종은 승용인데 총중량이 '+gross+'kg입니다');
    if(/^(?:전기|순수전기|전기\(배터리\))$/.test(String(data?.fuelType||'').replace(/\s/g,''))&&cc>0)found.push('연료는 전기인데 배기량이 '+cc+'cc입니다');
    for(const [key,label] of [['model','차명'],['registrationFormat','형식'],['fuelType','연료']])
      if(!bracketed(data?.[key]))found.push(label+'의 괄호 짝이 맞지 않습니다');
    const made=String(data?.manufactureYearMonth||''),first=String(data?.firstRegistrationDate||'');
    if(/^\d{4}-\d{2}$/.test(made)&&/^\d{4}-\d{2}-\d{2}$/.test(first)&&first.slice(0,7)<made)found.push('최초등록일이 제작연월보다 빠릅니다');
    // A model year may lead the registration by one year, never by more.
    const model=Number(data?.modelYear);
    // Long stock is possible but rare, and a misread year looks the same even
    // when two readings agree on it. Neither date is changed.
    if(/^\d{4}-\d{2}-\d{2}$/.test(first)){
      const year=Number(first.slice(0,4)),months=/^\d{4}-\d{2}$/.test(made)?(year-Number(made.slice(0,4)))*12+Number(first.slice(5,7))-Number(made.slice(5)):0;
      if(months>=18)found.push('제작연월 '+made+'과 최초등록일 '+first+'의 간격이 깁니다');
      else if(model>=1985&&year-model>=2)found.push('모델연도 '+model+'년과 최초등록일 '+first+'의 간격이 깁니다');
    }
    if(model>=1985&&/^\d{4}-\d{2}-\d{2}$/.test(first)&&model>Number(first.slice(0,4))+1)
      found.push('모델연도 '+model+'년이 최초등록일 '+first.slice(0,4)+'년보다 늦습니다');
    // Korean makers put the model year in the tenth VIN character. Importers
    // often do not, so only K-prefixed numbers are compared.
    const vin=String(ids?.vin||''),year=Number(data?.modelYear||made.slice(0,4)),code=vinYears.indexOf(vin[9]);
    if(/^K[LMNP][A-HJ-NPR-Z0-9]{15}$/.test(vin)&&code>=0&&year>=1985&&year<=2099){
      const gap=((1980+code-year)%30+30)%30;
      if(Math.min(gap,30-gap)>1)found.push('차대번호의 연식 문자와 '+(data.modelYear?'모델연도':'제작연도')+' '+year+'년이 다릅니다');
    }
    return found;
  }
  // A restored letter O needs a second printed fact before it may pass without
  // a look at the original. Returns what still has to be compared.
  function unsupported(data,{vin='',codeSeen=false,formatSeen=false,formatInVin=false,known={},again={}}={}){
    // The device reading the restored digits by itself is such a second fact.
    // A fuel that changes the tax and a mixed letter O are never settled so.
    const settled=k=>again?.[k]==='agree'&&(k!=='fuelType'||/^(?:휘발유|경유|엘피지|LPG)/iu.test(String(data.fuelType||'')));
    const restored=new Set((data?.restored||[]).filter(k=>!settled(k))),found=[];
    const code=vinYears.indexOf(String(vin)[9]),at=y=>{
      if(!/^K[LMNP][A-HJ-NPR-Z0-9]{15}$/.test(vin)||code<0)return false;
      const gap=((1980+code-Number(y))%30+30)%30;return gap===0||gap===1;
    };
    const year=String(data?.modelYear||data?.manufactureYearMonth||'').slice(0,4);
    const yearRestored=restored.has('modelYear')||restored.has('manufactureYearMonth');
    if(yearRestored&&!at(year))found.push('연식 숫자를 보정해 읽었습니다');
    // A year needs a second fact: the VIN of a Korean maker, a reading on the
    // device, or a first registration in the same year. The tenth character
    // of an imported VIN is no such fact, in either direction.
    // A restored first registration that differs is asked about just below.
    else if(!(restored.has('firstRegistrationDate')&&String(data.firstRegistrationDate).slice(0,4)!==year)&&['modelYear','manufactureYearMonth'].some(k=>{
      const y=String(data?.[k]||'').slice(0,4);
      return y&&!at(y)&&again?.[k]!=='agree'&&y!==String(data.firstRegistrationDate||'').slice(0,4);
    }))found.push('연식을 뒷받침할 다른 근거가 없습니다');
    if(restored.has('firstRegistrationDate')&&(String(data.firstRegistrationDate).slice(0,4)!==year||yearRestored&&!at(year)))
      found.push('최초등록일 숫자를 보정해 읽었습니다');
    if(restored.has('specManagementNumber')&&!codeSeen)found.push('제원관리번호 숫자를 보정해 읽었습니다');
    if(restored.has('fuelType')&&!known.fuelType)found.push('연료 글자를 보정해 읽었습니다');
    if(restored.has('model')&&!known.model)found.push('차명의 일부 글자를 보정해 읽었습니다');
    if(data?.fuelReview)found.push('연료와 배기량 칸의 단위가 맞지 않습니다');
    if(data?.formatReview&&!formatSeen&&!formatInVin&&!known.registrationFormat)found.push('형식의 숫자 0과 문자 O를 구분하지 못했습니다');
    return found;
  }
  // Which values rest on one reading alone? A second reading on the device or
  // three confirmed vehicles of the same type can support a value. Nothing here
  // changes a value. An answer without second-read support keeps its old rules.
  const proofKeys=Object.freeze(['model','registrationFormat','specManagementNumber','seatingCapacity','grossWeightKg','maxPayloadKg','displacementCc','fuelType']);
  function unproven(data,second,type={},{vin='',skip=[]}={}){
    const result={differ:[],open:[]};
    if(!second||!data)return result;
    const again=second.again||{},known=type.known||{};
    const passenger=/승용/.test(String(data.vehicleType||''));
    for(const key of proofKeys){
      const value=data[key];
      if(value==null||value===''||skip.includes(key))continue;
      // A clear contradiction on the picture itself outranks any history.
      if(again[key]==='differ'){result.differ.push(key);continue;}
      if(known[key])continue;
      if(key==='specManagementNumber'&&type.codeSeen||key==='registrationFormat'&&type.formatSeen)continue;
      if(again[key]==='agree')continue;
      // Another printed cell or the VIN supports these two without history.
      if(key==='model'&&type.nameSeen||key==='registrationFormat'&&type.formatInVin)continue;
      if(key==='fuelType'&&impliedFuel(data)===(/^(휘발유|경유|엘피지)/u.exec(String(value))||[])[1])continue;
      // A passenger car carries no payload rating, so zero is its only value.
      if(key==='maxPayloadKg'&&Number(value)===0&&passenger)continue;
      result.open.push(key);
    }
    const code=vinYears.indexOf(String(vin)[9]),year=String(data.modelYear||data.manufactureYearMonth||'').slice(0,4);
    const gap=code<0||!/^K[LMNP]/.test(vin)?99:((1980+code-Number(year))%30+30)%30;
    for(const key of ['modelYear','manufactureYearMonth','firstRegistrationDate'])
      if(data[key]&&again[key]==='differ'&&!(key==='modelYear'&&gap===0))result.differ.push(key);
    return result;
  }
  // Name the cells to fill by hand. A table that is not in the picture can
  // only be photographed again; a table that is there needs the original.
  // Each missing identity or title cell, with where to look on the paper. A
  // number is never guessed: it is photographed again or typed.
  function missingTop(data){
    const has=k=>data?.[k]!=null&&data[k]!=='';
    const list=[['plate','차량번호(왼쪽 위 칸)'],['vin','차대번호(차명 아래 칸)'],['model','차명'],['registrationFormat','형식'],
      ['year','모델연도 또는 제작연월(형식 옆)'],['firstRegistrationDate','최초등록일(표 오른쪽 위)']]
      .filter(([k])=>k==='year'?!has('modelYear')&&!has('manufactureYearMonth'):!has(k)).map(([,label])=>label);
    return list.length?'읽지 못한 항목: '+list.join(', ')+'. 그 칸이 선명하게 나오게 다시 찍거나 원본을 보고 직접 입력하세요.':'';
  }
  function missingNote(data,hasSpecs,{skip=[]}={}){
    const electric=/전기/.test(String(data?.fuelType||''))&&!/하이브리드|휘발유|경유/.test(String(data?.fuelType||''));
    const list=[['specManagementNumber','제원관리번호'],['seatingCapacity','승차정원'],['grossWeightKg','총중량'],
      ['maxPayloadKg','최대적재량'],...(electric?[]:[['displacementCc','배기량']]),['fuelType','연료']]
      .filter(([key])=>!skip.includes(key)&&(data?.[key]==null||data[key]==='')).map(([,label])=>label);
    if(!list.length)return '';
    return hasSpecs?'확실히 읽지 못해 비워 둔 칸: '+list.join(', ')+'. 원본을 보고 직접 입력하세요.':
      '사진에서 하단 제원표를 찾지 못했습니다. 표의 네 모서리가 모두 보이게 다시 찍거나 원본을 보고 직접 입력하세요: '+list.join(', ')+'.';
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
  return Object.freeze({keys,labels,clean,reference,visionValue,reviewFields,doubts,unsupported,unproven,missingTop,missingNote,expected,compare,retryable,assess});
});
