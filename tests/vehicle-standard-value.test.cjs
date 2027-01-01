'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const vm = require('node:vm');
const api = require('../assets/vehicle-standard-value.js');
const tax = require('../assets/inventory-acquisition-tax.js');
const sample = Object.freeze({
  acquiredOn:'2027-01-01', manufactureYear:2024, priceWon:68_000_000,
  category:'passenger', origin:'imported', use:'private', history:'unchanged'
});
const estimate = changes => api.calculate(Object.freeze({...sample, ...changes}));

test('browser and Node use the same immutable, serializable rule and source', () => {
  const browser = {};
  vm.runInNewContext(readFileSync(require.resolve('../assets/vehicle-standard-value.js'),'utf8'), browser);
  const result = estimate();
  assert.ok(Object.isFrozen(api.rules) && Object.isFrozen(result));
  assert.equal(result.sourceSha256,'ce4a6990692e1383530a891a4b0493b7c29756d49b47e008ef5a564ac9a0bfc4');
  assert.equal(result.ruleId,'kr-vehicle-2027-477-v2');
  assert.deepEqual(JSON.parse(JSON.stringify(browser.SnoteVehicleStandardValue.calculate(sample))),result);
});

test('Tesla type 3 uses the selected price, then the shared tax calculator applies the floor', () => {
  // 외산 1-3.승용(친환경)_형식, rows 495 and 497 in the 2027 workbook.
  const longRange = estimate(), rwd = estimate({priceWon:53_030_000});
  assert.equal(longRange.age,3);
  assert.equal(longRange.rate,0.5);
  assert.equal(longRange.rateText,'0.500');
  assert.equal(longRange.standardWon,34_000_000);
  assert.equal(longRange.warning,'');
  assert.equal(rwd.rawWon,26_515_000);
  assert.equal(rwd.standardWon,26_515_000);
  assert.equal(rwd.warning,'');
  const calculateTax = standardWon => tax.calculate({
    acquiredOn:sample.acquiredOn, category:sample.category, use:sample.use,
    stock:true, priceWon:27_000_000, standardWon
  });
  assert.equal(calculateTax(longRange.standardWon).amountWon,357_000);
  assert.equal(calculateTax(rwd.standardWon).amountWon,0);
});

test('all 259 applicable rate cells match the independently extracted HWPX tables', () => {
  const series = [];
  for (const [category,origin,use,last] of [
    ['passenger','domestic','private',20],['passenger','imported','private',20],
    ['van','domestic','private',20],['truck','domestic','private',20],
    ['passenger','domestic','business',4],['van','domestic','business',7],
    ['truck','domestic','business',7],['motorcycle','domestic','private',6]
  ]) {
    series.push(Array.from({length:last+1}, (_,age) => {
      const result = estimate({category,origin,use,priceWon:10_000_000,manufactureYear:2027-age});
      assert.equal(result.table,15);
      assert.equal(result.standardWon,result.rawWon);
      return result.rawWon/10000;
    }));
  }
  // Two alternating lifetimes expose every column and age of 별표 16.
  for (const [category,origin,target] of [
    ['passenger','domestic','private'],['passenger','imported','private'],['passenger','domestic','business'],
    ['van','domestic','private'],['van','domestic','business'],['truck','domestic','private'],['truck','domestic','business']
  ]) {
    const paths = ['private','business'].map(use => {
      const other = use === 'private' ? 'business' : 'private';
      const annualUses = Array.from({length:21},(_,i) => i%2 ? other : use);
      const result = estimate({category,origin,use,manufactureYear:2007,history:'changed',annualUses});
      assert.equal(result.table,16);
      return result;
    });
    series.push(Array.from({length:21},(_,i) => paths.find(p => p.annualUses[i] === target).annualPermille[i]));
  }
  assert.equal(series.flat().length,259);
  // See docs/vehicle-standard-value.md for the ordering and source extraction.
  assert.equal(createHash('sha256').update(JSON.stringify(series)).digest('hex'),
    'de023edc10c7d31110f9733d04abc018efa8932c972d6213da1514e5e5ab1485');
});

test('Korean calendar dates and original year only, including a model year out of step', () => {
  assert.equal(estimate({manufactureYear:'2027'}).rate,0.842);
  assert.equal(estimate({acquiredOn:'2027-12-31',modelYear:2028,firstRegisteredOn:'2025-01-01'}).age,3);
  for (const acquiredOn of ['2026-12-31','2028-01-01','2027-02-29','2027-13-01','2027-01-01T00:00:00Z','',null]) {
    assert.throws(()=>estimate({acquiredOn}),/취득/);
  }
  for (const manufactureYear of [2028,2026.5,' 2024','2024년',true]) {
    assert.throws(()=>estimate({manufactureYear,modelYear:2024,firstRegisteredOn:'2024-03-10'}),/제작연도/);
  }
});

test('2027 calculation examples use KRW 1,000 rounding without rounding the rate', () => {
  for (const [priceWon,origin,use,age,rawWon,standardWon] of [
    [35_400_000,'imported','private',4,14_584_800,14_584_000],
    [27_800_000,'domestic','private',6,8_645_800,8_645_000],
    [15_930_000,'domestic','business',3,3_122_280,3_122_000]
  ]) {
    const result = estimate({priceWon,origin,use,manufactureYear:2027-age});
    assert.equal(result.rawWon,rawWon);
    assert.equal(result.standardWon,standardWon);
    assert.equal(result.unitWon,1_000);
    assert.equal(result.warning,'');
  }
  // A positive value below the provisional unit must not become a confirmed zero.
  assert.throws(()=>estimate({priceWon:1_000}),/관할/);
  for (const priceWon of [null,0,NaN,-1000,68000.1,'68000000',68000001,Number.MAX_SAFE_INTEGER+1])
    assert.throws(()=>estimate({priceWon}),/기준가격/);
});

test('light classes, business and two-wheel lifetimes use the applicable category column', () => {
  assert.equal(estimate({category:'lightPassenger',origin:'domestic'}).rate,0.518);
  assert.equal(estimate({category:'lightVan',use:'business'}).rate,0.367);
  assert.equal(estimate({category:'lightTruck',use:'business'}).rate,0.377);
  for (const use of ['business','private']) {
    assert.equal(estimate({category:'motorcycle',use}).rate,0.316);
    assert.equal(estimate({category:'motorcycle',manufactureYear:2017,use}).rate,0.100);
  }
  for (const category of ['passenger','van','truck'])
    assert.equal(estimate({category,use:'business',manufactureYear:2007}).rate,0.100);
  assert.throws(()=>estimate({manufactureYear:2006}),/20년 초과/);
});

test('dealer sale takes the use before the seller acquired it, independent of buyer relief', () => {
  const priorBusiness = estimate({history:'dealer',priorUse:'business',stock:false});
  assert.equal(priorBusiness.table,15);
  assert.equal(priorBusiness.appliedUse,'business');
  assert.equal(priorBusiness.use,'private');
  assert.equal(priorBusiness.rate,0.196);
  assert.equal(estimate({history:'dealer',priorUse:'private',use:'business'}).rate,0.500);
  assert.throws(()=>estimate({history:'dealer'}),/취득하기 전/);
});

test('changed purpose compounds by elapsed year with no intermediate rounding', () => {
  const history = {history:'changed',annualUses:Object.freeze(['business','business','private','private'])};
  const mixed = estimate(history);
  assert.deepEqual(mixed.annualPermille,[-221,-207,-170,-174]);
  assert.equal(mixed.rateText,'0.42351498826');
  assert.equal(mixed.rawWon,28_799_019);
  assert.equal(mixed.standardWon,28_799_000);
  assert.match(mixed.warning,/연수/);
  assert.equal(mixed.unitWon,1000);
  assert.equal(estimate({...history,category:'van'}).rawWon,30_738_299);
  assert.equal(estimate({...history,category:'truck'}).rawWon,28_989_497);
  for (const annualUses of [null,[],Array(4),['business','private'],['business','unknown','private','private'],
    ['private','private','private','private'],['private','business','business','business']])
    assert.throws(()=>estimate({history:'changed',annualUses}),/용도/);
  assert.throws(()=>estimate({...history,category:'motorcycle'}),/별표 16/);
  assert.throws(()=>estimate({...history,manufactureYear:2006}),/별표 16/);
});

test('unverified classifications and histories never silently choose ordinary private use', () => {
  assert.throws(()=>estimate({history:'unknown'}),{code:'HISTORY_REQUIRED'});
  for (const reason of [{history:'revived'},{history:'modified'},{history:'unknown',origin:''},{history:'unknown',manufactureYear:2031}])
    assert.throws(()=>estimate(reason),err=>err.code!=='HISTORY_REQUIRED');
  for (const history of [undefined,null,'','unknown','new','revived','modified'])
    assert.throws(()=>estimate({history}),/용도|신조차|말소부활|구조변경/);
  for (const category of ['special','__proto__','other',undefined])
    assert.throws(()=>estimate({category}),/차종/);
  assert.throws(()=>estimate({origin:'unknown'}),/외산/);
  assert.throws(()=>estimate({use:''}),/용도/);
});

test('manufacture year has priority, elapsed years never depend on month, day or first registration year',()=>{
  for(const [made,registered,age] of [['2025-12','2026-01-01',2],['2026-12','2027-01-01',1],['2025-01','2027-01-01',2]]){
    const result=estimate({manufactureYear:null,manufactureYearMonth:made,firstRegistrationDate:registered,modelYear:'2027'});
    assert.equal(result.age,age);
    assert.equal(result.yearSource,'manufactureYear');
    assert.equal(result.basisYear,Number(made.slice(0,4)));
    assert.equal(result.standardWon,estimate({manufactureYear:2027-age,acquiredOn:'2027-12-31'}).standardWon);
  }
  for(const manufactureYear of [null,undefined,'']){
    const result=estimate({manufactureYear,modelYear:'2025',firstRegistrationDate:'2026-01-01'});
    assert.equal(result.age,2);
    assert.equal(result.yearSource,'modelYear');
    assert.equal(result.manufactureYear,null);
    assert.match(result.warning,/모델연도/);
    assert.throws(()=>estimate({manufactureYear,firstRegistrationDate:'2026-01-01'}),/제작연도/);
  }
  assert.throws(()=>estimate({manufactureYearMonth:'2025-12',modelYear:2025}),/다릅니다/);
  assert.throws(()=>estimate({manufactureYear:'',modelYear:2028}),/모델연도/);
  assert.throws(()=>estimate({manufactureYear:'',manufactureYearMonth:'2024-13',modelYear:2025}),/제작연월/);
});
