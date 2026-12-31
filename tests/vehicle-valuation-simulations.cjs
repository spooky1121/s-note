// Offline, deterministic simulation. Independent payment oracle uses integer
// products in safe range, separate from the BigInt production calculator.
'use strict';
const assert=require('node:assert/strict');
const {database,read,tesla}=require('./vehicle-prices-2027.sql.cjs');
const engine=require('../assets/inventory-acquisition-tax.js');
const lookup=require('../assets/vehicle-price-lookup.js');
const values=require('../assets/vehicle-standard-value.js');
const {extractRegistrationReport}=require('../functions/_shared/registration-extract.mjs');
async function main(db) {
  const checks={payments:0,storedValues:0,matched:0,conflictsRejected:0,syntheticFields:0};
  const rates={passenger:7,van:5,truck:5,special:5,lightPassenger:4,lightVan:4,lightTruck:4};
  let n=4809301;
  for(const [category,nonBusiness] of Object.entries(rates)) for(const use of ['private','business']){
    const rate=use==='business'?4:nonBusiness;
    for(let i=0;i<400;i++){
      n=(n*16807)%2147483647;
      const priceWon=i<81?Math.floor(200000000/rate)+i-40:n%110000000+1;
      const standardWon=i<81?null:n%60000000+1;
      const stock=i<81||i%3!==0,base=Math.max(priceWon,standardWon||0);
      const gross100=base*rate;
      const expected=base<=500000||stock&&gross100<=200000000?0:10*Math.floor(gross100*(stock?15:100)/100000);
      const result=engine.calculate({category,use,priceWon,standardWon,acquiredOn:'2027-01-01',stock});
      assert.equal(result.amountWon,expected);
      assert.equal(result.baseWon,base);
      checks.payments++;
    }
  }
  // Validate amounts written to a real PostgreSQL array with SQL integer
  // division, independently of the importer's JS calculations.
  const stats=await db.query(`select count(*)::int n, count(*) filter(where private_won[4] is distinct from
    nullif(price_won*(case when category='passenger' and origin='imported' then 500 when category='passenger' then 518
    when category='motorcycle' then 316 else 510 end)/10000000*10000,0))::int errors
    from snote_valuation_private.standards`);
  assert.equal(stats.rows[0].errors,0);checks.storedValues=stats.rows[0].n;
  // Independent 600 distinct, unambiguous official records covering all
  // ordinary residual tables. Only public reference rows are used.
  const sample=await db.query(`with x as (
    select item,count(*) over(partition by item->>'category',item->>'origin',item->>'formatKey') n
    from snote_valuation_private.prices where item->>'kind'='format' and yr=2027
    and item->>'category'<>'special' and item->>'formatKey'<>''
  ) select item from x where n=1 and (item->>'rawCategory'<>'' or item->>'eco'='true')
    order by md5(item->>'sheet'||'.'||(item->>'row')) limit 600`);
  assert.equal(sample.rows.length,600);
  await db.exec("set role authenticated;set fixture.session='active';set fixture.actor='dealer'");
  const cache=new Map(),request=async q=>{
    const k=JSON.stringify(q);
    if(!cache.has(k))cache.set(k,await read(db)(q));
    return cache.get(k);
  };
  checks.distinctMatches=0;
  for(const {item} of sample.rows){
    const params={...item,year:2027};
    const {match}=await lookup.search(params,request);
    assert.equal(match?.sheet,item.sheet);assert.equal(match?.row,item.row);
    assert.equal(match?.priceWon,item.priceWon);
    const age=checks.distinctMatches%21,use=checks.distinctMatches%2?'private':'business';
    const result=values.calculate({...params,manufactureYear:2027-age,history:'unchanged',use,acquiredOn:'2027-01-01'});
    assert.equal(result.standardWon,match.standards[use][age]);
    checks.distinctMatches++;
  }
  for(let i=0;i<600;i++){
    const long=i%2===0, name=long?'Model Y Long Range':'Model Y RWD',age=i%21;
    const text=['자동차등록증','차종 중형 승용','제작사 TESLA','국산/외산 외산','차명 '+name,'형식 및 모델연도 3 '+(2027-age),'연료의 종류 전기','제작연월 '+(2027-age)+'.'+String(i%12+1).padStart(2,'0')].join('\n');
    const e=extractRegistrationReport({text},{},true).taxEvidence;
    assert.deepEqual([e.vehicleType,e.origin,e.manufacturer,e.model,e.registrationFormat,e.fuelType],['중형 승용','외산','TESLA',name,'3','전기']);
    checks.syntheticFields+=6;
    const input={...tesla,name:e.model,format:e.registrationFormat,make:e.manufacturer,fuel:e.fuelType};
    const {match}=await lookup.search(input,request);
    assert.equal(match.priceWon,long?68000000:53030000);
    const price=values.calculate({...input,priceWon:match.priceWon,manufactureYear:2027-age,history:'unchanged',use:'private',acquiredOn:'2027-01-01'});
    assert.equal(match.standards.private[age],price.standardWon);checks.matched++;
    if(long&&age===3){
      assert.equal(price.standardWon,34000000);
      assert.equal(engine.calculate({...input,priceWon:27000000,stock:true,acquiredOn:price.acquiredOn,use:'private',standardWon:price.standardWon}).amountWon,357000);
    }
    const conflict=[{fuel:'휘발유'},{make:'테슬라'},{origin:''},{format:'O3'},{name:'Model Y'},{model:'다른 기종'}][i%6];
    assert.equal((await lookup.search({...input,...conflict},request)).match,null);checks.conflictsRejected++;
  }
  console.log(JSON.stringify(checks));
}
database().then(async db=>{try{await main(db);}finally{await db.close();}}).catch(err=>{console.error(err.message,err.stack?.slice(0,340));process.exitCode=1;});
