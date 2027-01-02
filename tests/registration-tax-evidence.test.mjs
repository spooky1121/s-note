import test from 'node:test';
import assert from 'node:assert/strict';
import { extractRegistrationReport } from '../functions/_shared/registration-extract.mjs';
import { onRequestPost } from '../functions/api/ocr.js';

// Synthetic words and a fake Vision response only. No image or API key is read.
const evidence = text => extractRegistrationReport({ text }, {}, true).taxEvidence;
const certificate = [
  '자동차등록증', '제작사 TESLA', '② 차종 중형 승용 ③ 용도 자가용',
  '④ 차명 Model Y Long Range ⑤ 형식 및 모델연도 3 2025', '제작연월 2024.11',
  '최초등록일 2026-02-10', '⑦ 원동기형식 3D3', '승차정원 5명 최대적재량 0kg', '연료의 종류 전기',
  '⑨ 성명 합성소유자', '⑩ 주민등록번호 000000-0000000', '⑪ 주소 합성시 합성로 123'
].join('\n');
const expected = {
  model:'Model Y Long Range', manufacturer:'TESLA', origin:null, registrationFormat:'3', modelYear:'2025',
  manufactureYear:'2024', manufactureYearMonth:'2024-11', firstRegistrationDate:'2026-02-10',
  vehicleType:'중형 승용', usage:'자가용', fuelType:'전기', engineType:'3D3', seatingCapacity:5, maxPayloadKg:0,
  displacementCc:null, grossWeightKg:null, specManagementNumber:null
};
function page(text) {
  const words = text.split('\n').flatMap((line, i) => line.split(' ').map((value, j) => {
    const x = 100 * j, y = 100 * i;
    return { symbols:[...value].map(text => ({text})), boundingBox:{vertices:[{x,y},{x:x+85,y},{x:x+85,y:y+20},{x,y:y+20}]} };
  }));
  return { blocks:[{paragraphs:[{words}]}] };
}

test('a joined usage or type label requires a closed value and a cell boundary', () => {
  const e=evidence('②차종중형승용 ③용도자가용');
  assert.equal(e.vehicleType,'중형 승용');
  assert.equal(e.usage,'자가용');
  assert.equal(evidence('[용도 비사업용').usage,'비사업용');
  assert.equal(evidence('② 차종 소형승용 [').vehicleType,'소형 승용');
  assert.equal(evidence('② 차종 소형승용 [부가설명]').vehicleType,null);
  for(const invalid of ['자가용','임시용도자가용','용도자가용지','용도자가용 임시','소유자 용도자가용','용도자가용\n용도사업용'])
    assert.equal(evidence(invalid).usage,null);
});

test('recognize flattened and partial field numbers only on their printed specification labels', () => {
  const spec='B97-8-54321-8765-9001';
  for (const [number,weight,displacement,seats,payload,fuel] of [
    ['12','16','17','19','20','22'], ['11','15','18','16','17','21'],
    ['1②','①6','①7','1','②0','2'], ['①','5','1','6','2','1']
  ]) {
    const text=[
      '7원동기형식 ZX9', number+'제원관리번호 '+spec,
      '높이 1752 mm '+weight+'총중량 2432 kg', displacement+'배기량 1567 cc',
      seats+'승차정원 7명 '+payload+'최대적재량 100 kg', fuel+'연료의종류 경유'
    ].join('\n');
    for (const annotation of [{text},{pages:[page(text)]}]) {
      const r=extractRegistrationReport(annotation,{},true).taxEvidence;
      assert.equal(r.engineType,'ZX9');
      assert.equal(r.specManagementNumber,spec);
      assert.equal(r.grossWeightKg,2432);
      assert.equal(r.displacementCc,1567);
      assert.equal(r.seatingCapacity,7);
      assert.equal(r.maxPayloadKg,100);
      assert.equal(r.fuelType,'경유');
    }
  }
  assert.equal(evidence('높이 1752 mm 15 총종량 2432 kg').grossWeightKg,2432);
  for (const line of ['15 총종량 2432 kg','높이 1752 mm 15 총종량 2432 cc',
    '높이 1752 mm 29총중량 2432 kg','참조16총중량 2432 kg','소유자 16총중량 2432 kg']) {
    assert.equal(evidence(line).grossWeightKg,null,line);
  }
  assert.equal(evidence('12제원관리번호 123456-1234567').specManagementNumber,null);
  assert.equal(evidence('1배기량 1567 c').displacementCc,null);
  assert.equal(evidence('18배기량 367 Ah').displacementCc,null);
  assert.equal(evidence('16총중량 2100 kg\n15총중량 2180 kg').grossWeightKg,null);
});

test('a format touching its combined caption needs a separately printed date', () => {
  const old=evidence('④차명 Test 5 ⑤형식및모델연도ZZ-72T 2024');
  assert.equal(old.model,'Test 5');
  assert.equal(old.registrationFormat,'ZZ-72T');
  assert.equal(old.modelYear,'2024');
  assert.equal(old.manufactureYearMonth,null);
  const current=evidence('⑤형식 및 제작연월0008 2024-03');
  assert.equal(current.registrationFormat,'0008');
  assert.equal(current.manufactureYearMonth,'2024-03');
  assert.equal(current.modelYear,null);
  assert.equal(evidence('⑤형식및모델연도778 405 2024').registrationFormat,'778 405');
  for(const text of ['⑤형식및모델연도782024','⑤형식및모델연도ZX-42024','⑤형식및제작연월AB1 2024-13',
    '원동기형식및모델연도ZX-4 2024','⑤형식및모델연도1234567890123 2024','⑤형식및모델연도ABCDEFGHIJKLM1234 2024']) {
    assert.equal(evidence(text).registrationFormat,null,text);
  }
});

test('labelled cells keep numeric format, original name and all three years independent', () => {
  assert.deepEqual(evidence(certificate), expected);
  const other = certificate.replace('Long Range', 'RWD');
  assert.deepEqual(evidence(other), {...expected, model:'Model Y RWD'});
  const annotation = {text:'제작사 WRONG', pages:[page('제작사 OTHER'), page(certificate)]};
  assert.deepEqual(extractRegistrationReport(annotation, {}, true).taxEvidence, expected);
});

test('origin requires an explicit unambiguous domestic or imported label', () => {
  assert.equal(evidence('국산 / 외산 구분: 외산').origin, '외산');
  assert.equal(evidence('원산지 국산').origin, '국산');
  assert.equal(evidence('제작사 TESLA\n원산지 미국').origin, null);
  assert.equal(evidence('원산지 국산\n국산·외산 외산').origin, null);
  assert.equal(evidence('소유자 합성상사 원산지 국산').origin, null);
});

test('16 labelled attributes and derived manufacture year survive split labels, units and an adjacent inspection table', () => {
  const text = [
    '자동차등록증', '국산 / 외산 구분 외산 제작사 FICTION ② 차종 중형 승용 ③ 용도 자가용',
    '차 명 Test Car ⑤ 형 식 및 모델 연도 0003 2025', '제작 연월 2024년 11월',
    '최초 등록일 2026.02.10', '원동기 형식 GH3', '연료의 종류 휘발유',
    '제원 관리 번호 A08 - 1 - 00115 - 0237 - 1321 2026-02-10 2030-02-09',
    '⑮ 높 이 1750 mm ⑯ 총 중 량 2 , 335 ㎏', '⑰ 배 기 량 1,998 ㏄ ⑱ 정격출력 245/5600',
    '⑲ 승 차 정 원 5 명 ⑳ 최대 적재량 0 kg'
  ].join('\n');
  const full = {
    ...expected, origin:'외산', manufacturer:'FICTION', model:'Test Car', registrationFormat:'0003',
    engineType:'GH3', fuelType:'휘발유', grossWeightKg:2335, displacementCc:1998,
    specManagementNumber:'A08-1-00115-0237-1321'
  };
  assert.deepEqual(evidence(text), full);
  assert.deepEqual(extractRegistrationReport({pages:[page(text)]},{},true).taxEvidence, full);
});

test('specification numbers need the precise labelled format and cannot carry personal identifiers', () => {
  const code = 'A08-1-00115-0237-1321';
  for (const line of [code, '제원관리번호 000000-0000000', '제원관리번호 010-0000-0000',
    '제원관리번호 ' + code + ' 이름', '소유자 제원관리번호 ' + code, '제원관리번호\n' + code,
    '제원관리번호 ' + code + '\n제원관리번호 A08-1-00115-0237-1322\n제원관리번호 ' + code]) {
    assert.equal(evidence(line).specManagementNumber, null, line);
  }
  assert.equal(evidence('형식 제원관리번호 001-0-00022-0123-0045').specManagementNumber, '001-0-00022-0123-0045');
});

test('Vision may join a printed label directly to a date, fuel, specification code or measurement', () => {
  const text = [
    '최초등록일자2024년02월29일', '⑫제원관리번호A08-1-00115-0237-1321',
    '⑯차량총중량2,335㎏', '⑰배기량 또는 구동축전지 용량1,998cc, (Ah), [Ah]',
    '⑲승차정원5명⑳최대적재량0kg', '㉒연료의종류휘발유(무연)'
  ].join('\n');
  for (const annotation of [{text}, {pages:[page(text)]}]) {
    const r = extractRegistrationReport(annotation, {}, true).taxEvidence;
    assert.equal(r.firstRegistrationDate,'2024-02-29');
    assert.equal(r.specManagementNumber,'A08-1-00115-0237-1321');
    assert.equal(r.grossWeightKg,2335);
    assert.equal(r.displacementCc,1998);
    assert.equal(r.seatingCapacity,5);
    assert.equal(r.maxPayloadKg,0);
    assert.equal(r.fuelType,'휘발유(무연)');
    assert.equal(r.manufactureYear,null);
    assert.equal(r.modelYear,null);
  }
  assert.equal(evidence('최초등록일2023-02-29').firstRegistrationDate,null);
  assert.equal(evidence('최초등록일2024-01-01\n최초등록일2024-02-01').firstRegistrationDate,null);
  assert.equal(evidence('배기량499cc\n연료의종류전기').displacementCc,null);
  assert.equal(evidence('배기량 또는 구동축전지 용량450Ah').displacementCc,null);
  assert.equal(evidence('소유자 제원관리번호A08-1-00115-0237-1321').specManagementNumber,null);
  assert.equal(evidence('최대적재량O㎏').maxPayloadKg,null);
  const adjacent=evidence('승차정원5명최대적재량0kg');
  assert.equal(adjacent.seatingCapacity,5);
  assert.equal(adjacent.maxPayloadKg,0);
});

test('off-baseline value cells require an unambiguous adjacent label and explicit measurement unit', () => {
  const read = (pairs, offset=13) => {
    const words = [];
    for (const [i,[label,value]] of pairs.entries()) {
      for (const [text,x,y,w] of [[label,0,i*100,120],...[].concat(value).map((t,j)=>[t,160+j*80,i*100+offset,70])]) {
        words.push({symbols:[...text].map(text=>({text})), boundingBox:{vertices:[{x,y},{x:x+w,y},{x:x+w,y:y+20},{x,y:y+20}]}});
      }
    }
    return extractRegistrationReport({pages:[{blocks:[{paragraphs:[{words}]}]}]}, {}, true).taxEvidence;
  };
  const pairs = [['최초등록일:','2025-01-11'],['제원관리번호','A08-1-00115-0237-1321'],
    ['총중량',['2,335','kg']],['승차정원','5명'],['연료의 종류','경유'],['배기량','1,998㏄']];
  for (const delta of [-13,13]) {
    const r=read(pairs,delta);
    assert.equal(r.firstRegistrationDate,'2025-01-11');
    assert.equal(r.specManagementNumber,'A08-1-00115-0237-1321');
    assert.equal(r.grossWeightKg,2335);
    assert.equal(r.seatingCapacity,5);
    assert.equal(r.fuelType,'경유');
    assert.equal(r.displacementCc,1998);
  }
  assert.equal(read([['승차정원','5']]).seatingCapacity,null);
  const angled=read([['형식및모델연도',['AB7-T','2023']]]);
  assert.equal(angled.registrationFormat,'AB7-T');
  assert.equal(angled.modelYear,'2023');
  assert.equal(read([['⑤형식및모델연도',['AB7-T','2023']]]).registrationFormat,'AB7-T');
  assert.equal(read([['⑯총중량','2,335kg']]).grossWeightKg,2335);
  assert.equal(read([['형식 및 제작연월',['AB7-T','2023-09']]]).manufactureYearMonth,'2023-09');
  assert.equal(read([['형식및모델연도',['AB7-T','2023']]],40).registrationFormat,null);
  assert.equal(read([['원동기형식',['AB7-T','2023']]]).registrationFormat,null);
  assert.equal(read([['제원관리번호 (형식승인번호)','012-1-54321-8765-9001']]).specManagementNumber,'012-1-54321-8765-9001');
  assert.equal(read([['배기량 또는 구동축전지 용량','1,256 cc, (Ah), [Ah]']]).displacementCc,1256);
  assert.equal(read([['총중량','2,335kg']],40).grossWeightKg,null);
  assert.equal(read([['배기량','450Ah']]).displacementCc,null);
  assert.equal(read([['최초등록일:','생년월일 2020-01-01']]).firstRegistrationDate,null);
  assert.equal(read([['총중량','2,335kg'],['총중량','2400kg']]).grossWeightKg,null);
  assert.equal(read([['소유자 승차정원','5명']]).seatingCapacity,null);
});

test('printed fuel legends distinguish a hybrid displacement from a shared electric battery cell', () => {
  for (const [volume,line,fuel,cc] of [
    [1584,'㉑ 연료의종류및에너지소비효율 하이브리드(휘발유+전기) 13.3 km/L,(km/kWh),[km/kg]','하이브리드(휘발유+전기)',1584],
    [241,'㉑ 연료의 종류 및 에너지 소비 효율 전기 5.8 km/L, (km/kWh), [km/kg]','전기',null],
    [1497,'연료의 종류 휘발유(무연) (연비: 14.3 km/L)','휘발유(무연)',1497],
    [1817,'연료의 종류 휘발유 ( 무연 ) ( 연비 : 12.4 km / L )','휘발유(무연)',1817]
  ]) {
    const text = '⑱ 배기량 또는 구동축전지 용량   '+volume+' cc, (Ah), [Ah]\n'+line;
    for (const annotation of [{text},{pages:[page(text)]}]) {
      const {taxEvidence:r}=extractRegistrationReport(annotation, {}, true);
      assert.equal(r.fuelType,fuel);
      assert.equal(r.displacementCc,cc);
    }
  }
  assert.equal(evidence('연료의종류및에너지소비효율 경유 이외 11.9 km/L').fuelType,null);
  assert.equal(evidence('연료의 종류 하이브리드(휘발유+전기').fuelType,'하이브리드(휘발유+전기)');
  assert.equal(evidence('연료의 종류 하이브리드(휘발유+기타').fuelType,null);
  assert.equal(evidence('연료의 종류 하이브리드(휘발유+전기 추가문구').fuelType,null);
});

test('compact numeric engine blocks need a matching vehicle context and separate, reliable grid cells',()=>{
  const header='차명 Mercedes-Benz C200\n형식 및 모델연도 205042 2019\n';
  const read=(suffix,{prefix=header,confidence=.98,overlap}={})=>{
    const doc=page(prefix+suffix);
    const words=doc.blocks[0].paragraphs[0].words;
    for(const w of words)w.confidence=confidence;
    if(overlap!=null)for(const corner of words.at(-1).boundingBox.vertices)corner.x-=15+overlap;
    return extractRegistrationReport({pages:[doc]}, {}, true).taxEvidence;
  };
  const code='원동기형식 264915';
  assert.equal(read(code).engineType,'264 915');
  assert.equal(read(code,{overlap:.3}).engineType,'264 915');
  assert.equal(read(code,{overlap:1}).engineType,null);
  assert.equal(read(code+' |').engineType,'264 915');
  assert.equal(read(code+' | 123').engineType,null);
  assert.equal(read('⑦ 원동기형식 654920').engineType,'654 920');
  assert.equal(read(code,{confidence:.4}).engineType,null);
  assert.equal(read(code,{prefix:''}).engineType,null);
  assert.equal(read(code,{prefix:header.replace('Mercedes-Benz','Other')}).engineType,null);
  assert.equal(read(code,{prefix:header.replace('205042','AB-42')}).engineType,null);
  assert.equal(evidence(header+code).engineType,null);
  for(const value of ['850312','264915 추가','264915-1','264915 1234567','264915 주소','264915\n생년월일 264915']){
    assert.equal(read('원동기형식 '+value).engineType,null);
  }
  const conflict=read(code+'\n원동기형식 654920');
  assert.equal(conflict.engineType,null);
  assert.ok(conflict.conflicts.includes('engineType'));
});

test('paired axles, short engine codes and legacy approval captions stay in their own cells', () => {
  for (const [input,expected] of [
    ['303 812','303 812'],['7','7'],['K','K'],['7M2(전축) 7M5(후축)','7M2(전축) 7M5(후축)'],
    ['7M2 ( 전축 ) 7M5 ( 후축 )','7M2(전축) 7M5(후축)'],['7M2(전축) 7M5(전축)',null],
    ['712(전축) 729(후축)',null],['303812',null],['123456-1234567',null]
  ]) assert.equal(evidence('⑦ 원동기형식 '+input).engineType,expected);
  for (const [code,field] of [
    ['012-1-54321-8765-9001','⑤ 형식 및 모델연도 321 057    2020'],
    ['A12-1-54321-8765-9002','⑤ 형식 및 제작연월 003 2020-04']
  ]) {
    const text = ['최초등록일 : 2021 년 04 월 18 일',field,'제원관리번호 ( 형식 승인 번호 ) '+code,'최대적재량 0 kg'].join('\n');
    const r=extractRegistrationReport({pages:[page(text)]},{},true).taxEvidence;
    const old=field.includes('모델연도');
    assert.equal(r.firstRegistrationDate,'2021-04-18');
    assert.equal(r.registrationFormat,old?'321 057':'003');
    assert.equal(r.modelYear,old?'2020':null);
    assert.equal(r.manufactureYear,old?null:'2020');
    assert.equal(r.manufactureYearMonth,old?null:'2020-04');
    assert.equal(r.specManagementNumber,code);
    assert.equal(r.maxPayloadKg,0);
  }
  assert.equal(evidence('제원관리번호 (형식승인번호) 123456-1234567').specManagementNumber,null);
  assert.equal(evidence('최대적재량 kg').maxPayloadKg,null);
});

test('reject wrong units, conflicting masses, implausible values and EV battery capacities', () => {
  for (const text of ['차량총중량 299kg', '자동차 총중량 60,001kg', '총중량 2335cc', '총중량 2300kg\n총중량 2340kg',
    '배기량 1,999 kg', '배기량 20001cc', '배기량 1,995cc\n배기량 1,996cc',
    '배기량 또는 구동축전지 용량 460', '배기량 400 Ah', '배기량 450kWh']) {
    const {conflicts,...fields}=evidence(text);
    assert.ok(Object.values(fields).every(v=>v===null),text);
    if(text.includes('\n'))assert.deepEqual(conflicts,[text.startsWith('배기량')?'displacementCc':'grossWeightKg']);
  }
  assert.equal(evidence('배기량 또는 구동축전지 용량 1,998 cc').displacementCc, 1998);
  for (const fuel of ['전기','수소','경유\n연료 전기']) {
    assert.equal(evidence('배기량 450\n연료 ' + fuel).displacementCc, null);
  }
  for (const ambiguous of ['okg','Okg','O kg','O ㎏']) {
    assert.equal(evidence('최대적재량 ' + ambiguous).maxPayloadKg, null);
  }
});

test('recover measured hyphen boundaries and a locally aligned model year on tilted two-column tables', () => {
  function extract(cells) {
    const words = cells.map(([value,x,x1,cy,h]) => {
      const y = cy - h/2;
      return { symbols:[...value].map(text => ({text})),
        boundingBox:{vertices:[{x,y},{x:x1,y},{x:x1,y:y+h},{x,y:y+h}]} };
    });
    const pages = [{blocks:[{paragraphs:[{words}]}]}];
    return extractRegistrationReport({pages},{},true).taxEvidence;
  }
  const heading = [
    ['모델',32,75,342,24], ['연도',78,121,341,24], ['2025',267,321,340,19],
    ['용도',672,718,331,22], ['자가용',906,977,327,23]
  ];
  const format = [
    ['형식',673,717,398,23], ['DL31AE',909,995,393,22], ['-',997,1004,393,19],
    ['C28',1008,1049,392,21], ['-',1049,1058,392,19], ['G5',1060,1089,391,22]
  ];
  const result = extract([...heading, ...format]);
  assert.equal(result.modelYear, '2025');
  assert.equal(result.registrationFormat, 'DL31AE-C28-G5');
  assert.equal(result.usage, '자가용');
  heading[1][0] = '등록일';
  assert.equal(extract(heading).modelYear, null);
  assert.equal(evidence('형식 DL31AE - C28 - G5').registrationFormat, 'DL31AE - C28 - G5');
  assert.equal(extract([...format.slice(0,2),['-',1011,1020,393,19],['G5',1031,1060,393,22]]).registrationFormat, 'DL31AE - G5');
});

test('no inferred brand, year or use and no substitutions of O/0, I/1 or punctuation', () => {
  for (const code of ['0003', '2024', 'O0-I1+R/2(A)', 'E-STAR 11']) {
    const row = evidence('차명 TESLA Model Y\n형식 ' + code + '\n최초등록일 2024-01-03');
    assert.equal(row.registrationFormat, code);
    for (const key of ['manufacturer','modelYear','manufactureYear','usage','vehicleType','fuelType']) assert.equal(row[key], null);
  }
  const row = evidence('형식 및 제작연월 DN8N-J35 / 2024.03\n연식 2023\n용도 비영업용\n최대적재량 1,500 kg');
  assert.equal(row.registrationFormat, 'DN8N-J35');
  assert.equal(row.modelYear, '2023');
  assert.equal(row.manufactureYearMonth, '2024-03');
  assert.equal(row.usage, '비영업용');
  assert.equal(row.maxPayloadKg, 1500);
  assert.equal(evidence('원동기 형식 G4KJ').registrationFormat, null);
  const modelYearOnly = evidence('형식 및 제작연월 G05 2025년형');
  assert.equal(modelYearOnly.modelYear, '2025');
  assert.equal(modelYearOnly.manufactureYear, null);
  assert.equal(evidence('최초제작연도 2023').manufactureYear, '2023');
});

test('three-digit model names require a dedicated model label', () => {
  assert.equal(evidence('차명 718 형식 및 모델연도 003 2025').model,'718');
  assert.equal(evidence('자동차명 911').model,'911');
  for (const line of ['718','차명 003','차명 2025','차명 7181234','형식 718']) assert.equal(evidence(line).model,null);
  assert.equal(evidence('제조사 718').manufacturer,null);
});

test('box ⑤ screens the identifier independently of a printed date', () => {
  for (const code of ['DL31AE-A27-G5','TAM52CW-B-4-G7A','003','1003']) {
    const row=evidence('형식 및 제작연월 '+code+' 2024.12');
    assert.equal(row.registrationFormat,code);
    assert.equal(row.manufactureYearMonth,'2024-12');
  }
  for (const code of ['1234567890','010-0000-0000','123456-1234567','KNAABCD01AA123456']) {
    assert.equal(evidence('형식 및 제작연월 '+code+' 2024.12').registrationFormat,null);
  }
});

test('unresolved duplicate or invalid cells never promote a value to evidence', () => {
  const row = evidence(certificate + '\n차명 Model Y RWD\n형식 4\n형식 3\n제작연도 2022\n연료 경유\n최초등록일 2026-03-20');
  for (const key of ['registrationFormat','model','manufactureYear','manufactureYearMonth','fuelType','firstRegistrationDate']) assert.equal(row[key], null, key);
  const malformed = evidence('제작연월 2024-13\n최초등록일 2024-02-31\n최대적재량 80,000kg\n승차정원 99명');
  assert.ok(Object.values(malformed).every(v => v === null));
});

test('owner rows, addresses, contacts, identifiers and unlabelled lines cannot become evidence', () => {
  for (const line of [
    '제작사\n소유자 가상소유자', '차명 가상소유자 주소 가상로', '형식 000000-0000000',
    '제작사 010-0000-0000', '차명 123가4567', '형식 KNAABCD01AA123456',
    '차명 <script>TEST</script>', '주민 번호 000000 0000000 연식 2024',
    '제작사 합성시 합성로 12', '제작사 합성인 연락처 010 0000 0000'
  ]) assert.ok(Object.values(evidence(line)).every(v => v === null), line);
});

test('the opt-in response uses the same authorized Vision call and never changes the existing contract', async t => {
  const env = {SUPABASE_URL:'https://fixture.supabase.co', SUPABASE_PUBLISHABLE_KEY:'synthetic', GOOGLE_VISION_API_KEY:'synthetic'};
  const id = '11111111-1111-4111-8111-111111111111';
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input);
    calls.push(url.pathname);
    if (url.pathname === '/auth/v1/user') return Response.json({id});
    if (url.pathname === '/rest/v1/zc_members') return Response.json([{user_id:id}]);
    assert.equal(url.origin, 'https://vision.googleapis.com');
    assert.equal(JSON.parse(options.body).requests.length, 1);
    return Response.json({responses:[{fullTextAnnotation:{text:certificate}}]});
  });
  async function invoke(optIn) {
    const origin = 'https://ocr.example';
    const headers = {Origin:origin, Authorization:'Bearer ' + 'x'.repeat(55), 'Content-Type':'image/png'};
    if (optIn) headers['X-Snote-Tax-Evidence'] = optIn;
    const request = new Request(origin + '/api/ocr', {method:'POST', headers, body:new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0])});
    const response = await onRequestPost({request, env});
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control'), /no-store/);
    return response.json();
  }
  const ordinary = await invoke();
  assert.equal(Object.hasOwn(ordinary, 'taxEvidence'), false);
  assert.deepEqual(await invoke('0'), ordinary);
  const {taxEvidence, cellCheck, ...existing} = await invoke('1');
  // A text-only answer has no positions. The device is told so explicitly.
  assert.deepEqual(cellCheck, {cells:{}, blanks:{}});
  assert.equal(Object.hasOwn(ordinary, 'cellCheck'), false);
  assert.deepEqual(existing, ordinary);
  assert.deepEqual(taxEvidence, expected);
  assert.equal(calls.length, 9);
  assert.equal(calls.filter(p => p.endsWith('images:annotate')).length, 3);
});

test('only fully corroborated bilingual vehicle names are normalized, while VINs stay excluded',()=>{
  const model='Mercedes-Benz GLC300 e 4MATIC';
  assert.equal(evidence('차명 '+model).model,model);
  for (const raw of ['Mercedes-Benz KNAABCD01AA123456','Mercedes-Benz KNAABCD01 AA123456',model+' KNAABCD01AA123456']) {
    assert.equal(evidence('차명 '+raw).model,null);
  }
  const name='팔리세이드(PALISADE)';
  assert.equal(evidence('차명 '+name+'\n형식 LX7EDC-52').model,'팰리세이드(PALISADE)');
  assert.equal(evidence('차명 '+name+'\n형식 ABC').model,name);
  assert.equal(evidence('차명 팔리세이드\n형식 LX7EDC-52').model,'팔리세이드');
  assert.equal(evidence('제작사 기타\n차명 '+name+'\n형식 LX7EDC-52').model,name);
  const combined=evidence('차명 A6 45 TFSI 형스 및 제작연월 F2 2018-06');
  assert.equal(combined.model,'A6 45 TFSI');
  assert.equal(combined.registrationFormat,'F2');
  assert.equal(combined.manufactureYearMonth,'2018-06');
  assert.equal(evidence('형스 및 제작연월 F2').registrationFormat,null);
});

test('the flattened circled heading number is not a model suffix',()=>{
  for (const name of ['K5','아이오닉 5']) {
    for (const header of ['5형식','⑤형식','형식']) {
      const e=evidence('차명 '+name+' '+header+' 및 모델연도 DL3 2022');
      assert.equal(e.model,name);
      assert.equal(e.registrationFormat,'DL3');
      assert.equal(e.modelYear,'2022');
    }
  }
});

test('a combined heading and measured character gap can separate a numeric format from its model year',()=>{
  function extract(heading, gap) {
    const doc=page(heading+' 32025');
    const word=doc.blocks[0].paragraphs[0].words.at(-1);
    for(const [i,symbol] of word.symbols.entries()){
      const x=word.boundingBox.vertices[0].x+i*20+(i?gap:0);
      symbol.boundingBox={vertices:[{x,y:0},{x:x+19,y:0},{x:x+19,y:27},{x,y:27}]};
    }
    return extractRegistrationReport({pages:[doc]}, {}, true).taxEvidence;
  }
  assert.equal(extract('형식 및 모델연도',7).registrationFormat,'3');
  assert.equal(extract('형식 및 모델연도',7).modelYear,'2025');
  assert.equal(extract('형식 및 모델연도',0).registrationFormat,null);
  assert.deepEqual(extract('형식 및 모델연도',0).conflicts,['registrationFormat']);
  assert.equal(extract('형식',7).registrationFormat,'32025');
  assert.equal(evidence('형식 및 모델연도 32025').registrationFormat,null);
});

test('⑤ on the legacy and new forms never merges actual production and model year',()=>{
  for(const suffix of ['2026','2026년식']){
    const old=evidence('⑤ 형식 및 연식 K5-X '+suffix+'\n최초등록일 2026-01-01');
    assert.equal(old.modelYear,'2026'); assert.equal(old.manufactureYear,null);
    assert.equal(old.manufactureYearMonth,null);assert.equal(old.registrationFormat,'K5-X');
  }
  const recent=evidence('⑤ 형식 및 제작연월 K5-X 2025년 12월\n모델연도 2026\n최초등록일 2026-01-12');
  assert.equal(recent.manufactureYearMonth,'2025-12');assert.equal(recent.manufactureYear,'2025');
  assert.equal(recent.modelYear,'2026');assert.equal(recent.firstRegistrationDate,'2026-01-12');
  assert.equal(recent.conflicts,undefined);
  const clash=evidence('⑤ 형식 및 제작연월 K5-X 2025.12\n제작연도 2024\n모델연도 2026');
  assert.ok(clash.conflicts.includes('manufactureYear'));assert.equal(clash.manufactureYear,null);
});
