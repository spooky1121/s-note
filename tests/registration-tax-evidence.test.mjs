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
  const {taxEvidence, ...existing} = await invoke('1');
  assert.deepEqual(existing, ordinary);
  assert.deepEqual(taxEvidence, expected);
  assert.equal(calls.length, 9);
  assert.equal(calls.filter(p => p.endsWith('images:annotate')).length, 3);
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
