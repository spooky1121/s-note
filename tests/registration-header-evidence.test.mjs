import test from 'node:test';
import assert from 'node:assert/strict';
import {extractRegistrationReport} from '../functions/_shared/registration-extract.mjs';

// Synthetic word boxes, deliberately supplied in reverse reading order.
function read(...rows) {
  const blocks = rows.map(([y,...cells])=>({paragraphs:[{words:cells.map(([s,x,end,confidence=.99])=>({
    confidence, symbols:[...s].map(text=>({text})),
    boundingBox:{vertices:[{x,y},{x:end,y},{x:end,y:y+20},{x,y:y+20}]}
  })).reverse()}]})).reverse();
  return extractRegistrationReport({pages:[{blocks}]},{},true);
}
const evidence = (...rows)=>read(...rows).taxEvidence;
const textOnly = text=>extractRegistrationReport({text},{},true).taxEvidence;

test('an overprinted short date and a repeated month unit cannot assert a full date',()=>{
  const date = (month,day,gap=20,width=33)=>[0,['최초등록일:',0,80],['2024년',120,175],
    [month,175+gap,175+gap+width],[day,175+2*gap+width,175+2*gap+2*width]];
  const suspect = read(date('1월','2일'));
  assert.equal(suspect.extra.firstRegistrationDate,null);
  assert.equal(suspect.taxEvidence.firstRegistrationDate,null);
  assert.equal(read([0,['최초등록일:',0,80],['2024년 1월 2월',100,255]]).extra.firstRegistrationDate,null);
  assert.equal(extractRegistrationReport({text:'최초등록일 2024년 1월 2월'}).extra.firstRegistrationDate,null);
  assert.equal(evidence(date('1월','2일',4)).firstRegistrationDate,'2024-01-02');
  assert.equal(evidence(date('1월','2일',20,20)).firstRegistrationDate,'2024-01-02');
  assert.equal(evidence(date('01월','02일')).firstRegistrationDate,'2024-01-02');
  assert.equal(textOnly('최초등록일 2024년 1월 2일').firstRegistrationDate,'2024-01-02');
});

test('a displaced ⑤ is removed only when the separate model, code and month are present',()=>{
  const row = [0,['④차명',0,55],['테스트 S',80,160],['S형식 및 제작연월 QA1-AB',200,440],['2024-04',480,560]];
  const r = evidence(row);
  assert.equal(r.model,'테스트 S');
  assert.equal(r.registrationFormat,'QA1-AB');
  assert.equal(r.manufactureYearMonth,'2024-04');
  assert.equal(evidence([...row.slice(0,-1),['2024-13',480,560]]).manufactureYearMonth,null);
  assert.equal(evidence([...row.slice(0,-1),['2024-04',480,560,.6]]).registrationFormat,null);
  assert.equal(evidence([...row,['소유자',570,660]]).model,null);
  const glued = evidence([0,['④차',0,40],['명테스트(TEST)',80,210],['5형식 및 모델연도 QA-BC',260,480],['2020',540,590]]);
  assert.equal(glued.model,'테스트(TEST)');
  assert.equal(glued.registrationFormat,'QA-BC');
  assert.equal(glued.modelYear,'2020');
});

test('a rule overlapping a type code is distinct from a separate leading 1',()=>{
  const lx = (end,model='펄리세이드(PALISADE)')=>[0,['④차',0,40],['명 '+model,80,260],
    ['5형식 및 모델연도 1',290,end],['LX3DE-Q',440,535],['2024',570,620]];
  const r = evidence(lx(451));
  assert.equal(r.registrationFormat,'LX3DE-Q');
  assert.equal(r.model,'팰리세이드(PALISADE)');
  assert.equal(evidence(lx(435)).registrationFormat,'1 LX3DE-Q');
  assert.equal(evidence(lx(451,'테스트')).registrationFormat,'1 LX3DE-Q');
  assert.equal(evidence([0,['④차명',0,90],['테스트',120,210],['⑤형식 및 모델연도',260,450],
    ['QA1–T -O',470,570,.9],['2020',590,650]]).registrationFormat,'QA1-T-O');
});

test('a Korean hybrid designation can corroborate a clipped second name',()=>{
  const caption='차명 그랜저 하이브리드(GRANDEURHYBRII)';
  assert.equal(textOnly(caption+'\n형식 IG3ABC').model,'그랜저 하이브리드(GRANDEUR HYBRID)');
  for (const other of ['','형식 QA-BC','형식 IG3ABC\n제조사 테스트','형식 IG3ABC\n연료 경유']) {
    assert.equal(textOnly(caption+'\n'+other).model,caption.slice(3));
  }
});

test('a damaged or stacked ③ must align with adjacent captions and a complete use',()=>{
  const type = [0,['② 차',5,60],['종',90,110],['소형송용',150,245,.9]];
  const name = [85,['④ 차명',5,70],['테스트',120,185]];
  const damaged = [40,['③\\도',5,70,.4],['영업용',95,160]];
  const stacked = [35,['③',20,45],['비사업용',90,170]];
  const bottom = [50,['용도',5,60]];
  assert.equal(evidence(type).vehicleType,'소형 승용');
  assert.equal(evidence([0,...type.slice(1,-1),['소형송용',150,245,.4]]).vehicleType,null);
  assert.equal(evidence(type,damaged,name).usage,'영업용');
  assert.equal(evidence(type,stacked,bottom,name).usage,'비사업용');
  assert.equal(evidence(type,stacked,name).usage,null);
  assert.equal(evidence(damaged,name).usage,null);
  assert.equal(evidence(type,damaged,[85,['④ 차명',220,300]]).usage,null);
  assert.equal(evidence(type,damaged,name,[130,['용도',0,50],['자가용',100,165]]).usage,null);
  assert.equal(evidence([0,['3용도',0,65,.82],['관용',85,135]]).usage,'관용');
  assert.equal(textOnly('3용도 영업용').usage,null);
});

test('engine caption noise and a clipped closing parenthesis never supply a missing motor',()=>{
  const single = (score=.99)=>[0,['1원 동 기 형 식',5,115],['K',150,180,score]];
  const dual = value=>[0,['⑦원동기형식',5,115],[value,150,390]];
  assert.equal(evidence(single()).engineType,'K');
  assert.equal(evidence(single(.7)).engineType,null);
  assert.equal(evidence([...single(),['전화',220,290]]).engineType,null);
  assert.equal(evidence(dual('7M2(전축) 7M5(후축')).engineType,'7M2(전축) 7M5(후축)');
  for (const incomplete of ['7M2(전축) (후축','7M2(전축) 7M5(전축','712(전축) 729(후축','7M2(전축) 7M5(후']) {
    assert.equal(evidence(dual(incomplete)).engineType,null);
  }
  assert.equal(textOnly('⑦원동기형식 7M2(전축) 7M5(후축').engineType,null);
});

// All coordinates and codes below are synthetic. The use and engine
// captions bracket row ④ and protect against reading a free-text row.
const scanTitle = (cells,opts={}) => {
  const line=(cells,y)=>({paragraphs:[{words:cells.map(([s,x,end,confidence=.99,offset=0])=>({
    confidence,symbols:[...s].map(text=>({text})),
    boundingBox:{vertices:[{x,y:y+offset},{x:end,y:y+offset},{x:end,y:y+20+offset},{x,y:y+20+offset}]}
  })).reverse()}]});
  const blocks=[line([[opts.above||'③용도 자가용',15,145]],10),line(cells,50),
    line([[opts.below||'⑦원동기형식 QA',15,170]],90)];
  return extractRegistrationReport({pages:[{blocks}]},{},true).taxEvidence;
};

test('the measured title survives a split caption without borrowing a name from another row',()=>{
  const right=[['⑤형식 및 제작연월 QA-1',320,494],['2024-05',580,668]];
  for (const [left,name] of [
    [[['①차',15,52],['명테스트(TEST)',103,220]],'테스트(TEST)'],
    [[['④',15,26],['차',30,52],['명예시EV',103,220]],'예시EV'],
    [[['①차',15,52],['명예시EV',103,220]],'예시EV'],
    [[['|④ 차',15,52],['테스트(Example)',103,220]],'테스트(Example)']
  ]) {
    const result=scanTitle([...left,...right]);
    assert.equal(result.model,name);
    assert.equal(result.registrationFormat,'QA-1');
    assert.equal(result.manufactureYearMonth,'2024-05');
  }
  const damaged=[['①차',15,52],['명테스트(TEST)',103,220],...right];
  for (const opts of [{above:'차종'}, {above:'소유자'}, {below:'⑦연락처'}, {below:'⑦원동기형식 주소'}])
    assert.equal(scanTitle(damaged,opts).model,null);
  for (const value of ['명소유자(TEST)','명테스트(HIDDEN)전화','명임의','명테스트(TEST) 42'])
    assert.equal(scanTitle([damaged[0],[value,103,220],...right]).model,null);
  assert.equal(scanTitle([damaged[0],['명테스트(TEST)',103,220,.8],...right]).model,null);
  assert.equal(scanTitle([damaged[0],['명테스트(TEST)',103,315],...right]).model,null);
});

test('a clipped Roman numeral cannot overwrite the separately printed Korean badge',()=>{
  const truck=(name,code='HAA1AB-Q1Z')=>scanTitle([['④차',15,52],['명',82,99],
    [name,120,260],['⑤형식 및 제작연월',320,460],[code,480,566],['2022-05',580,668]]);
  for (const suffix of ['I','ⅡI']) assert.equal(truck('포터Ⅱ (PORTER'+suffix+')').model,'포터II');
  assert.equal(truck('포터Ⅱ (PORTERI)','BAD-1').model,null);
  assert.equal(truck('포터Ⅱ (OTHER)').model,null);
  const ev=(title,code)=>scanTitle([['④자',15,52],['명',82,99],[title,120,260],
    ['⑤형식 및 제작연월 '+code,320,530],['2022-05',580,668]]);
  assert.equal(ev('아이오닉5(IONIQ5)','NE1TEST').model,'아이오닉5(IONIQ5)');
  assert.equal(ev('아이오닉5(IONIQ6)','NE1TEST').model,null);
  assert.equal(ev('아이오닉5(IONIQ5)','BAD-1').model,null);
});

test('an unreadable fourth heading cannot qualify an unrelated Korean name or type',()=>{
  const scan=(title,code)=>scanTitle([['|①차영',15,52],[title,103,220],
    ['③형식 및 제작연월 '+code,320,510],['2022-05',580,668]]);
  for (const code of ['1AB','9YA']) assert.equal(scan('카이엔',code).model,'카이엔');
  assert.equal(scan('카이엔','9YB').model,null);
  assert.equal(scan('예시차','1AB').model,null);
});

test('a numbered English badge and two measured headings preserve the final digit',()=>{
  const stacked=title=>scanTitle([['④차',15,52],[title,100,238],['5',315,327],
    ['형식 및 연식',338,442,.96,-8],['(모델연도)',345,435,.99,8],
    ['X2Y4',450,521],['2023',580,630]]);
  for (const title of ['BMW ActiveHybrid 3','Audi Silver Star 5']) {
    const result=stacked(title);
    assert.equal(result.model,title);
    assert.equal(result.registrationFormat,'X2Y4');
    assert.equal(result.modelYear,'2023');
    assert.equal(result.manufactureYearMonth,null);
  }
  assert.equal(stacked('UNLISTED Silver Star 5').model,null);
  const fused=(name,suffix)=>scanTitle([['④차명',15,65],
    [name+'('+suffix+')⑤형식 및 제작연월 QA12',137,492],['2024-07',580,660]]);
  for (const title of ['MINICooper Clubman','Audi Silver Star']) {
    const result=fused(title,'000000');
    assert.equal(result.model,title);
    assert.equal(result.registrationFormat,'QA12');
    assert.ok(!JSON.stringify(result).includes('000000'));
  }
  assert.equal(fused('MINICooper Clubman','000000-1000000').model,null);
  assert.equal(fused('MINICooper Clubman','000000 연락처').model,null);
});

test('a complete displaced format heading on a wide form cannot consume a real trailing S',()=>{
  const wide=(date='2024-04',score=.98)=>scanTitle([['①차명',15,72],
    ['테스트 S',105,248],['S형식 및 제작연월 Q3Z4',355,501,score],[date,755,830]]);
  const result=wide();
  assert.equal(result.model,'테스트 S');
  assert.equal(result.registrationFormat,'Q3Z4');
  assert.equal(result.manufactureYearMonth,'2024-04');
  assert.equal(wide('2024-13').registrationFormat,null);
  assert.equal(wide('2024-04',.8).registrationFormat,null);
});

test('the legacy model-year layout cannot populate a manufacture month',()=>{
  const legacy=scanTitle([['①차',15,52],['명 Model Y AWD',105,220],['모델연도]',318,416],
    ['024',440,475],['2023',580,635]]);
  assert.equal(legacy.model,'Model Y AWD');
  assert.equal(legacy.registrationFormat,'024');
  assert.equal(legacy.modelYear,'2023');
  const dated=(end,score=.99)=>scanTitle([['④차',15,52],['명 Example Test',105,220],
    ['⑤형식 및 모델연도 A9B1',318,492],[end,580,665,score]]);
  const result=dated('2020–06');
  assert.equal(result.model,'Example Test');
  assert.equal(result.registrationFormat,'A9B1');
  assert.equal(result.modelYear,'2020');
  for (const entry of [result,legacy]) {
    assert.equal(entry.manufactureYear,null);
    assert.equal(entry.manufactureYearMonth,null);
  }
  assert.equal(dated('2020–13').modelYear,null);
  assert.equal(dated('2020–06',.8).modelYear,null);
});

test('two measured baselines can corroborate a type but cannot invent a maker',()=>{
  const legacy=(brand='BMW',date='2021',extra=[])=>scanTitle([
    ['④차',15,54],['명',99,118],['⑤',302,316],['형',322,334,.98,-7],['식',336,348,.98,-7],
    ['및',350,364,.98,-7],['연식',366,398,.98,-7],
    [brand+' i5 eDrive40',122,256,.98,12],['(모델연도)',326,396,.98,12],
    ['72XY',413,460,.98,12],[date,564,610,.98,12],...extra]);
  assert.equal(legacy().registrationFormat,'72XY');
  assert.equal(legacy().model,'BMW i5 eDrive40');
  const unverified=legacy('ABC');
  assert.equal(unverified.model,null);
  assert.equal(unverified.registrationFormat,'72XY');
  assert.equal(legacy('BMW','2021',[['소유자',620,660,.98,12]]).registrationFormat,null);
  assert.equal(legacy('BMW','2021-03').registrationFormat,null);
});

test('a complete upper and lower year legend bounds the adjoining measured model and type',()=>{
  const split=(legend='모델연도',code='AB12-T',score=.99)=>scanTitle([
    ['④차',15,54],['명',99,118],['예시EV',124,205],['⑤',302,316],
    ['행식 및 연식',320,402,.99,-8],[legend,326,395,.97,8],
    [code,420,496,score],['2022',570,620]]);
  const out=split();
  assert.equal(out.model,'예시EV');
  assert.equal(out.registrationFormat,'AB12-T');
  assert.equal(out.manufactureYearMonth,null);
  assert.equal(split('기타').registrationFormat,null);
  assert.equal(split('모델연도','AB12-T',.8).registrationFormat,null);
  const typo=scanTitle([['④차',15,54],['명',99,118],['예시 자동차',124,252],
    ['⑤행식및모델연도',302,405],['AB12-T',420,496],['2022',570,620]]);
  assert.equal(typo.model,'예시 자동차');
  assert.equal(typo.registrationFormat,'AB12-T');
});

test('clipped production captions preserve adjacent names and types, with no date inference',()=>{
  const month=(title='테스트 (SAMPLE)',code='QA1-B',score=.99)=>scanTitle([
    ['④차명',15,72],[title,105,248],['⑤형식 및 제작연원 '+code,312,481,score],['2024-04',580,660]]);
  const out=month();
  assert.equal(out.model,'테스트 (SAMPLE)');
  assert.equal(out.registrationFormat,'QA1-B');
  assert.equal(out.modelYear,null);
  assert.equal(month('테스트 (SAMPLE)','QA1-B',.8).registrationFormat,null);
  assert.equal(month('테스트 (SAMPLE)','A'.repeat(13)+'1234').registrationFormat,null);
  const trim=(title='Volvo XC90 AWD')=>scanTitle([['|④차영',15,66],
    [title+'③형식 및 제작연월 000012',130,510],['2024-04',580,660]]);
  assert.equal(trim().model,'Volvo XC90 AWD');
  assert.equal(trim('OTHER XC90 AWD').model,null);
  const badge=()=>[['.차명',15,70],['Model X AWD',120,288],
    ['①형식 및 제작연월123',324,471],['2024-04',580,656]];
  assert.equal(scanTitle(badge(),{below:'⑦ 원동기형식 Q1A(전축)'}).model,'Model X AWD');
  assert.notEqual(scanTitle(badge()).model,'Model X AWD');
});

test('separate Vision unit boxes can obscure a digit in a widely spaced first date',()=>{
  const header=[0,['최초등록일',0,80],[':',82,85],['2024',100,141],['년',144,160]];
  const short=[['1',190,200],['월',201,219],['2',250,260],['일',260,279]];
  const overlap=[['11',190,214,.79],['월',207,225,.70],['12',250,274],['일',275,290]];
  for (const suspect of [short,overlap]){
    const result=read([...header,...suspect]);
    assert.equal(result.extra.firstRegistrationDate,null);
    assert.equal(result.taxEvidence.firstRegistrationDate,null);
  }
  const date=parts=>evidence([...header,...parts]).firstRegistrationDate;
  assert.equal(date([['01',190,208],['월',209,225],['02',250,268],['일',269,285]]),'2024-01-02');
  assert.equal(date([['1',165,175],['월',176,194],['2',205,215],['일',216,235]]),'2024-01-02');
  assert.equal(date([['11',190,214,.79],['월',215,230,.70],...overlap.slice(2)]),'2024-11-12');
  assert.equal(date([['11',190,214],['월',207,225],...overlap.slice(2)]),'2024-11-12');
});

test('a year in a manufacture-month cell requires an independent domestic VIN and never supplies a month',async()=>{
  const {default:catalog}=await import('../assets/registration-catalog.js');
  const header=(confidence=.99,x=570)=>[0,['④차명',0,55],['테스트',80,160],['⑤형식 및 제작연월',180,380],['QA1-AB',400,500],['2025',x,620,confidence]];
  const displaced=(...args)=>{
    const row=header(...args),year=row.pop();
    return evidence(row,[14,year]);
  };
  assert.equal(evidence(header()).manufactureYear,'2025');
  const fields=displaced();
  assert.equal(fields.printedYearCandidate,'2025');
  assert.ok(!fields.modelYear&&!fields.manufactureYearMonth);
  assert.equal(catalog.printedModelYear(fields,'KMHTEST12SA123456'),'2025');
  for(const vin of ['KMHTEST12RA123456','WDDTEST12SA123456','KMHTEST12SA12345',''])
    assert.equal(catalog.printedModelYear(fields,vin),'');
  for(const patch of [{modelYear:'2024'},{manufactureYearMonth:'2025-04'},{conflicts:['model']}])
    assert.equal(catalog.printedModelYear({...fields,...patch},'KMHTEST12SA123456'),'');
  assert.ok(!displaced(.78).printedYearCandidate);
  assert.ok(!displaced(.99,503).printedYearCandidate);
});
