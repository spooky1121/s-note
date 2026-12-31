'use strict';
const assert = require('node:assert/strict');
const {test, before} = require('node:test');
const {createHash} = require('node:crypto');
const {createReadStream, readFileSync} = require('node:fs');
const {createGunzip} = require('node:zlib');
const {createInterface} = require('node:readline');
const {join} = require('node:path');
const vm = require('node:vm');
const lookup = require('../assets/vehicle-price-lookup.js');
const base = join(__dirname, '../data/vehicle-prices-2027');
const manifest = JSON.parse(readFileSync(join(base, 'manifest.json'), 'utf8'));
const bmw = [], samples = [], mods = [], counts = {}, classes = {};
const tesla = {year:2027, category:'passenger', origin:'imported', make:'TESLA',
  format:'3', name:'Model Y Long Range', fuel:'전기'};

before(async () => {
  // Stream both archives. Keep only a few official price examples in memory.
  for (const [filename, sha] of Object.entries(manifest.files)) {
    const path = join(base, filename);
    assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'), sha);
    const lines = createInterface({input:createReadStream(path).pipe(createGunzip()), crlfDelay:Infinity});
    const headers = new Map(manifest.sheets.map(s => [s.sheet, s]));
    for await (const line of lines) {
      const row = JSON.parse(line), sheet = headers.get(row.sheet);
      assert.equal(row.kind, sheet.kind);
      assert.equal(row.serial, counts[row.sheet] = (counts[row.sheet] || 0) + 1);
      assert.equal(row.row, row.serial + sheet.headerRow);
      assert(Number.isSafeInteger(row.priceWon) && row.priceWon > 0 && row.priceWon % 1000 === 0);
      if (filename === 'modifications.jsonl.gz') {
        assert.equal(row.kind, 'modification');
        assert.deepEqual(Object.keys(row.fields), sheet.headers.slice(1, -1));
        mods.push(row);
        continue;
      }
      assert(['format','model'].includes(row.kind));
      assert.equal(row.eco, sheet.eco);
      assert.equal(row.origin, sheet.origin);
      classes[row.category] = (classes[row.category] || 0) + 1;
      for (const field of ['make','format','name','model','fuel']) {
        assert.equal(row[field + 'Key'], row[field].normalize('NFKC').toUpperCase().replace(/\s+/gu,''));
      }
      if(row.make==='BMW'&&row.kind==='format'&&row.format)bmw.push(row);
      if (row.nameKey==='레이EV'||row.make === 'TESLA' && row.format === '3' || row.format === '4K31' ||
          ['SV1AA-G7DF-G7A','017757','HRE8BZ-G5A','HF71','5X51','5V51','51BG','7M91','41DU','XJ31','9YA','SV1AA-G7DO-G7A','AXAH54L','TQ5JBN','BK-G20GA-0801','TFE4CBG-S','253953','KA4L7HBG-E-9DO-G5A'].includes(row.format) ||
          row.serial === 1 || row.name === 'RYKER' || row.name === 'CA100RS' ||
          row.kind === 'format' && (!row.formatKey || !row.rawCategory && !row.eco)) samples.push(row);
    }
  }
});

const reply = rows => ({candidates:rows, total:rows.length});
async function read(q) {
  return reply(samples.filter(r => r.category === q.category && (!q.origin || q.origin === r.origin)
    && (!q.makeKey || r.makeKey === q.makeKey)
    && (q.formatKey ? r.formatKey === q.formatKey
      : [q.nameKey,q.modelKey].some(k => k && (r.nameKey.startsWith(k) || r.modelKey.startsWith(k))))));
}
const search = patch => lookup.search({...tesla,...patch}, read);

test('all 43 source sheets, exact KRW and separate modification fields are preserved', () => {
  assert.deepEqual(manifest.source, lookup.source);
  assert.equal(manifest.source.sha256, '84b90a8484cb69bf7a7505a91884432e545c4133ff2e421583c5e33a543413e3');
  assert.equal(manifest.sheets.length, 43);
  assert.equal(manifest.sheets.filter(s => s.kind === 'modification').length, 15);
  for (const sheet of manifest.sheets) {
    assert.equal(counts[sheet.sheet], sheet.rows);
    assert.deepEqual(sheet.preamble.at(-1), ['(단위 : 천원)']);
  }
  assert.equal(mods.length, 540);
  assert.deepEqual(classes, {passenger:35978,van:13948,truck:48372,special:4282,motorcycle:5006});
  assert.equal(samples.find(r => r.format === 'HRE8BZ-G5A').category,'van');
  assert.equal(samples.find(r => r.name === 'RYKER').format,'2');
  assert.equal(samples.find(r => r.name === 'CA100RS').priceWon,2_590_000);
  assert.equal(samples.find(r => r.kind === 'format' && !r.formatKey).priceWon,4_276_360_000);
});

test('loading the browser script, unsupported years and missing search terms make no requests', async () => {
  const scope = vm.createContext({fetch:assert.fail});
  vm.runInContext(readFileSync(require.resolve('../assets/vehicle-price-lookup.js'),'utf8'), scope);
  for (const patch of [{year:2026},{year:2028},{category:'modification'},{format:'',name:''},{format:'',name:'Y'},{origin:'other'}]) {
    const result = await scope.SnoteVehiclePriceLookup.search({...tesla,...patch}, assert.fail);
    assert.equal(result.total, 0);
    assert.equal(result.match, null);
  }
  await lookup.search({...tesla, engine:'TEST', address:'private fixture', seats:4}, async query => {
    assert.deepEqual(query,{year:2027,category:'passenger',origin:'imported',makeKey:'TESLA',
      formatKey:'3',nameKey:'MODELYLONGRANGE',modelKey:'',fuelKey:'전기'});
    return read(query);
  });
});

test('TESLA format 3 has thirteen candidates including distinct Long Range and RWD prices', async () => {
  const lr = await search({format:3}), rwd = await search({name:'Model Y RWD'});
  assert.equal(lr.total,13);
  assert.equal(lr.candidates[0],lr.match);
  assert.equal(lr.match.row,495);
  assert.equal(lr.match.priceWon,68_000_000);
  assert.equal(rwd.match.row,497);
  assert.equal(rwd.match.priceWon,53_030_000);
  for (const patch of [{name:''},{name:'Model Y'},{origin:''},{make:''},{make:'테슬라'},
    {fuel:''},{fuel:'경유'},{model:'Model Y RWD'},{format:'３'},{format:'3I'}]) {
    const result = await search(patch);
    assert(result.candidates.length > 0);
    assert.equal(result.match,null,JSON.stringify(patch));
  }
});

test('preserve leading zeroes, category and punctuation. OCR confusions provide hints only', async () => {
  const row = samples.find(r => r.format === '017757');
  const van = {...row,year:2027, category:'lightVan'};
  assert.equal((await lookup.search(van, read)).match, row);
  assert.equal((await lookup.search({...van,format:'17757'},read)).match,null);
  const ev3 = samples.find(r => r.format === 'SV1AA-G7DF-G7A');
  assert.equal((await lookup.search({...ev3,year:2027},read)).match,ev3);
  for (const format of ['SVIAA-G7DF-G7A','SV1AA-G7DFG7A']) {
    const result = await lookup.search({...ev3,year:2027,format}, read);
    assert(result.candidates.includes(ev3));
    assert.equal(result.match,null);
  }
  for (const entry of samples.filter(r => r.kind === 'model' || (!r.eco && !r.rawCategory) || !r.format)) {
    const r = await lookup.search({...entry,year:2027},read);
    assert.equal(r.match,null);
    assert(r.candidates.includes(entry));
  }
});

test('same official evidence at two prices, incomplete responses, invalid and modification rows block automation', async () => {
  const bmw = await search({make:'BMW',format:'4K31',name:'420d Gran Coupe Luxury WLTP',fuel:'경유'});
  assert.equal(bmw.match,null);
  assert.deepEqual(bmw.candidates.filter(r => r.name === '420d Gran Coupe Luxury WLTP').map(r => r.priceWon),
    [45_090_000,45_000_000]);
  const row = (await search({})).match;
  for (const response of [{candidates:[row],total:2},reply([row,mods[0]]),
    reply([row,{...row,priceWon:-1}]),reply([{...row,nameKey:'WRONG'}]),reply([row,row])]) {
    const data = await lookup.search(tesla,async()=>response);
    assert.equal(data.match,null);
    assert(!data.candidates.includes(mods[0]));
  }
  await assert.rejects(lookup.search(tesla,async()=>({candidates:[row],total:0})),/조회/);
  await assert.rejects(lookup.search(tesla,async()=>({...reply([row]),source:{year:2027,sha256:'other'}})),/출처/);
  await assert.rejects(lookup.search(tesla,async()=>{ throw Error('offline'); }),/offline/);
});

test('purchase-only decisions narrow verified rows by edition, trim and MINI model year',async()=>{
  const check=async (make,name,format,detail={},patch={})=>{
    const input={...tesla,make,name,format,fuel:'휘발유',...patch};
    const result=await lookup.search(input,async q=>reply(samples.filter(r=>r.category===q.category&&(!q.origin||r.origin===q.origin)&&r.formatKey===q.formatKey)));
    return lookup.purchaseDecision(input,result,detail);
  };
  const domestic={origin:'domestic'};
  for(const [args,expected] of [
    [['포르쉐','카이엔','9YA',{generation:'카이엔 (PO536)',grade:'3.0'}],'Cayenne'],
    [['BMW','Z4','HF71',{generation:'Z4 (G29)',grade:'sDrive20i M 스포츠'}],'Z4 sDrive20i M Sport Package'],
    [['현대','스타렉스','TQ5JBN',{generation:'그랜드 스타렉스'},{...domestic,category:'truck',fuel:'디젤'}],'그랜드스타렉스'],
    [['현대','제네시스','BK-G20GA-0801',{generation:'제네시스 쿠페'},domestic],'제네시스쿠페'],
    [['기아','EV3','SV1AA - G7DO - G7A',{},{...domestic,fuel:'전기'}],'EV3'],
    [['기아','K5','TFE4CBG-S',{generation:'K5 하이브리드'},{...domestic,fuel:'하이브리드'}],'K5하이브리드'],
    [['기아','카니발','KA4L7HBG - E - 9DO - G5A',{grade:'HEV 7인승 하이리무진'},{...domestic,fuel:'하이브리드'}],'카니발하이리무진'],
    [['BMW','iX3','41DU',{grade:'M 스포츠'},{fuel:'전기'}],'iX3 M Sport'],
    [['벤츠','GLC-클래스','253953',{grade:'GLC300e 4MATIC'},{fuel:'하이브리드'}],'GLC300 e 4MATIC']
  ]){
    const choice=await check(...args);
    assert.equal(choice.row?.name,expected,expected);assert.ok(choice.reason);
  }
  for(const alias of ['M 스포츠','M Sport','M Sport Package','m sport package','MSP','msp','M-Sport','M스포츠 패키지']){
    for(const [name,format,grade,expected] of [
      ['Z4','HF71','sDrive20i','Z4 sDrive20i M Sport Package'],
      ['3시리즈','5X51','320i','320i M Sport Package'],
      ['3시리즈','5V51','320d','320d M Sport Package'],
      ['X3','51BG','xDrive20i','X3 xDrive20i M Sport Package'],
      ['iX3','41DU','','iX3 M Sport']
    ]){
      const choice=await check('BMW',name,format,{grade:grade+' '+alias},{fuel:name==='iX3'?'전기':''});
      assert.equal(choice.row?.name,expected,name+' '+alias);
      assert.match(choice.reason,/M 스포츠/);
    }
    assert.equal((await check('BMW','BMW 118d '+alias,'7M91')).row?.priceWon,33740000);
    assert.equal((await check('BMW','Z4','HF71',{grade:'sDrive20i',subgrade:alias})).row?.priceWon,61000000);
  }
  for(const grade of ['320i Sport','320i M Sport Pro','320i M 스포츠 퍼스트 에디션','320d MSP','320i MSPlus']){
    assert.equal((await check('BMW','3시리즈','5X51',{grade})).row,null);
  }
  assert.equal((await check('BMW','5시리즈','5X51',{grade:'320i MSP'})).row,null);
  assert.equal((await check('벤츠','3시리즈','5X51',{grade:'320i MSP'})).row,null);
  const inferred=await check('미니','클럽맨','XJ31',{modelYear:'2019'},{origin:''});
  assert.equal(inferred.inferredOrigin,'imported');assert.equal(inferred.row.priceWon,32540000);
  for(const [modelYear,price] of [['2016',29630000],['2017',32540000],['2018',32540000],['2019',32540000],['2020',undefined],['',undefined]]){
    const d=await check('미니','클럽맨','XJ31',{generation:'쿠퍼 클럽맨',modelYear,manufactureYear:'2019'});
    assert.equal(d.row?.priceWon,price);
  }
  for(const args of [
    ['미니','클럽맨','XJ31',{generation:'쿠퍼 S 클럽맨',modelYear:'2019'}],
    ['BMW','Z4','HF71',{grade:'sDrive20i 스포츠'}],['포르쉐','카이엔','9YA',{grade:'3.0 쿠페'}],
    ['포르쉐','카이엔','9YA',{}],['TOYOTA','RAV4 Hybrid AWD','AXAH54L',{},{fuel:'하이브리드'}],
    ['TESLA','Model Y Long Range','003',{},{fuel:'전기'}],['TESLA','Model Y Long Range','1003',{},{fuel:'전기'}],
    ['기아','레이 EV','TAM52CW - B - 4 - G7A',{},{...domestic,fuel:'전기'}]
  ])assert.equal((await check(...args)).row,null);
});
test('BMW workbook rows retain their exact price and edition for each M Sport synonym',()=>{
  const target=bmw.filter(r=>/ M Sport(?: Package)?$/i.test(r.name));
  assert.equal(target.length,54);
  for(const row of target){
    const family=bmw.filter(r=>r.formatKey===row.formatKey&&r.category===row.category&&r.origin===row.origin);
    for(const alias of ['M 스포츠','M Sport Package','MSP']){
      const input={year:2027,category:row.category,origin:row.origin,make:row.make,format:row.format,
        name:row.name.replace(/M Sport(?: Package)?$/i,alias),fuel:row.fuel};
      assert.equal(lookup.purchaseDecision(input,reply(family)).row,row,input.name);
    }
    const other={...row,name:row.name.replace(/M Sport(?: Package)?$/i,'MSP'),priceWon:row.priceWon+1000};
    assert.equal(lookup.purchaseDecision({...row,year:2027},reply([...family,other])).row,null);
  }
});

const rules=require('../assets/vehicle-standard-value.js').rules;
function verifiedFixture(edit=rows=>rows){
  const queries=[];
  return {queries,context:()=>({canWrite:true}),prices:async(_,q)=>{
    queries.push(q);
    const rows=samples.filter(r=>r.category===q.category&&(!q.origin||r.origin===q.origin)&&
      (q.formatKey?r.formatKey===q.formatKey:(q.nameKey&&r.nameKey.startsWith(q.nameKey))||(q.modelKey&&r.modelKey.startsWith(q.modelKey))));
    return {...reply(edit(rows)),source:lookup.source,rules};
  }};
}
test('2027 Tesla approved format maps in lookup only and only with a unique supported edition and use',async()=>{
  for(const [name,grade,line] of [['Model Y Long Range','롱 레인지 AWD',495],['모델 Y','RWD',497],
    ['Model 3 Performance','퍼포먼스 AWD',473],['Model Y Premium RWD','프리미엄 RWD',500],['Model Y L','L',494],
    ['Model 3 Long Range','롱레인지 AWD',472],['Model Y L AWD','L AWD',498]]){
    for(const format of ['003','3']){
      const input=Object.freeze({...tesla,name,format}),bridge=verifiedFixture();
      const r=await lookup.purchaseLookup(input,bridge,rules,{use:'private',grade});
      assert.equal(r.decision.row?.row,line,name);
      assert.equal(r.decision.rawFormat,format);assert.equal(input.format,format);
      assert.equal(r.decision.searchFormat,'3');assert.equal(bridge.queries[0].formatKey,'3');
      assert.equal(r.decision.method,format==='003'?'tesla-003-2027':'exact');
    }
  }
  for(const [patch,detail] of [[{name:'Model Y'},{}],[{name:'Model 3'},{}],[{}, {grade:'RWD'}],
    [{name:'Model Y L'},{grade:'L AWD'}],[{}, {grade:'Premium Long Range AWD'}],[{fuel:''},{}],
    [{fuel:'경유'},{}],[{origin:'domestic'},{}],[{category:'truck'},{}],[{make:'BMW'},{}],
    [{},{use:''}],[{},{generation:'모델 3'}],[{name:'Model Y Premium'},{}]]){
    const d=await lookup.purchaseLookup({...tesla,format:'003',...patch},verifiedFixture(),rules,{use:'private',...detail});
    assert.equal(d.decision.row,null,JSON.stringify([patch,detail]));
  }
  const duplicate=verifiedFixture(rows=>rows.concat(rows.filter(row=>row.row===495)));
  assert.equal((await lookup.purchaseLookup({...tesla,format:'003'},duplicate,rules,{use:'business'})).decision.row,null);
});
test('unlisted formats preserve all digits and letters, old cars do not default to zero, workbook years stay separate',async()=>{
  for(const patch of [{format:'1003'},{format:'0003'},{format:'TAM52CW-B-4-G7A',make:'기아',name:'레이',origin:'domestic'},{format:'TAM52CW-B-4-G7A',make:'기아',name:'레이 EV',origin:'domestic'},
    {format:'003',year:2026},{format:'003',year:2028}]){
    const bridge=verifiedFixture(),r=await lookup.purchaseLookup({...tesla,...patch},bridge,rules,{use:'private',modelYear:'1999'});
    assert.equal(r.decision.row,null);assert.equal(r.decision.oldMiss,undefined);
    assert.ok(bridge.queries.every(q=>!q.formatKey||q.formatKey===patch.format));
    if(patch.year)assert.equal(bridge.queries.length,0);
    else {assert.equal(r.decision.fallback,true);assert.ok(bridge.queries.some(q=>q.modelKey.length>0));}
    if(patch.make==='기아'){
      assert.deepEqual(r.decision.comparisons.map(v=>[v.format,v.priceWon]),[
        ['TAM52CV-B-4-G7A',26040000],['TAM52CU-B-4-G7A',27120000],['TAM52CS-B-4-G7A',27740000]]);
      assert.ok(r.result.candidates.every(v=>v.kind==='model'));
    }
  }
});
