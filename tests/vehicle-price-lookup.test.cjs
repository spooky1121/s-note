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
const samples = [], mods = [], counts = {}, classes = {};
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
      if (row.make === 'TESLA' && row.format === '3' || row.format === '4K31' ||
          ['SV1AA-G7DF-G7A','017757','HRE8BZ-G5A'].includes(row.format) ||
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
