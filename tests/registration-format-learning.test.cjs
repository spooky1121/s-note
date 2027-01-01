const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const catalog=require('../assets/registration-catalog.js');
const records=require('../assets/vehicle-catalog.json').records.filter(r=>['087/004','012/003'].includes(r.manufacturer_code+'/'+r.model_group_code));
const rows=records.map(r=>({...r,make:r.manufacturer_value,group:r.model_group_value,model:r.model_value,grade:r.badge_value||''}));
const original=global.SnoteVehicleCatalog,previous=global.snoteVehicleTaxonomyBridge;
const ctx={company_id:'tenant',key:'session',canWrite:true};
const car={model:'Model Y Long Range',registrationFormat:' ０ 0 3 ',vin:'KMHTEST12RA123456',plate:'872가 0348'};
const winner={sampleCount:5,topCount:3,familyCode:'087/004',confirmedCount:1};
const calls=[];
function bridge(format=async()=>winner,context=()=>ctx){
  global.snoteVehicleTaxonomyBridge={context,format:async(c,args)=>{calls.push(args);return format(c,args);}};
}
test.beforeEach(()=>{global.SnoteVehicleCatalog={version:()=>1,rows:()=>rows};calls.length=0;bridge();});
test.afterEach(()=>{global.SnoteVehicleCatalog=original;global.snoteVehicleTaxonomyBridge=previous;});
test('format requests preserve zeroes, contain no raw vehicle or document identifiers and never vote for a prior answer',async()=>{
  const copy={...car};
  const match=await catalog.compareFormat(car);
  assert.deepEqual(match.family,{make:'테슬라',group:'모델 Y',familyCode:'087/004'});
  assert.equal(match.learned,false);
  const digest=s=>createHash('sha256').update('snote-format-v1|tenant|'+s).digest('hex');
  assert.deepEqual(calls,[{p_format:'003',p_vin_key:digest(car.vin),p_plate_key:digest('872가0348'),p_family_code:'087/004'}]);
  assert.deepEqual(copy,car);
  const fallback=await catalog.compareFormat({...car,model:''});
  // 003 is shared across Tesla lines. Even five confirmed vehicles are
  // insufficient to infer the family from an ambiguous code by itself.
  assert.equal(fallback.family,null);
  assert.equal(fallback.blocked,true);
  assert.equal(fallback.learned,false);
  assert.equal(calls[1].p_family_code,null);
  await catalog.compareFormat({registrationFormat:' lx7 - g3a ',model:car.model});
  assert.equal(calls[2].p_format,'LX7-G3A');
  assert.equal(calls[2].p_plate_key,null);
  assert.equal(calls[2].p_vin_key,null);
});
test('four observations, tied or plural votes, old catalog codes and contradictory evidence cannot auto-select',async()=>{
  for(const change of [{sampleCount:4,topCount:4},{sampleCount:6,topCount:3},{topCount:2},{topCount:7},{familyCode:'000/999'}]){
    bridge(async()=>({...winner,...change}));
    assert.equal((await catalog.compareFormat(car)).family,null);
  }
  bridge();
  for(const fields of [{model:'BMW 530i'},{model:'',manufacturer:'BMW'}]){
    const hit=await catalog.compareFormat({...car,...fields});
    assert.equal(hit.blocked,true);
    assert.equal(hit.family,null);
  }
  assert.equal((await catalog.compareFormat(car,{official:{make:'BMW',group:'5시리즈'}})).blocked,true);
});
test('ineligible scans and stale responses do not populate a family',async()=>{
  for(const registrationFormat of ['','A','성명','12가1234','010-1234-5678','1234567',car.vin,'KMHTEST12-RA123456']){
    assert.equal((await catalog.compareFormat({...car,registrationFormat})).family,null);
  }
  await catalog.compareFormat({...car,conflicts:['model']});
  await catalog.compareFormat(car,{valid:()=>false});
  bridge(null,()=>({...ctx,canWrite:false}));
  await catalog.compareFormat(car);
  assert.equal(calls.length,0);
  let key='session';
  bridge(async()=>{key='switched';return winner;},()=>({...ctx,key}));
  assert.equal((await catalog.compareFormat(car)).family,null);
  bridge(async()=>{throw Error('offline');});
  assert.equal((await catalog.compareFormat(car)).family,null);
});
test('only identified saved catalog pairs can confirm or correct an observation',async()=>{
  bridge(async()=>({...winner,recorded:true}));
  const saved={...car,registrationEvidence:{reviewed:true},id:'synthetic',make:'BMW',group:'5시리즈'};
  assert.equal(await catalog.confirmFormat({...saved,vin:null,plate:''},ctx),false);
  assert.equal(await catalog.confirmFormat({...saved,make:'테슬라'},ctx),false);
  assert.equal(await catalog.confirmFormat({...saved,id:null},ctx),false);
  assert.equal(calls.length,0);
  for(const registrationEvidence of [undefined,{}, {reviewed:'true'}, {reviewed:1}]){
    assert.equal(await catalog.confirmFormat({...saved,registrationEvidence},ctx),false);
  }
  assert.equal(await catalog.confirmFormat(saved,ctx),true);
  assert.equal(calls[0].p_family_code,'012/003');
  assert.equal(calls[0].p_car_id,'synthetic');
});
test('a short code cannot identify a Tesla variant and tentative votes cannot elect a family',async()=>{
  bridge(async()=>({...winner,confirmedCount:5,topCount:5}));
  for(const format of ['003',' ０ ０ ３ ']){
    const result=await catalog.compareFormat({model:'',registrationFormat:format});
    assert.equal(result.blocked,true);
    assert.equal(result.family,null);
  }
  const query={model:'',registrationFormat:'SYN-101'};
  assert.equal((await catalog.compareFormat(query)).learned,true);
  for(const confirmedCount of [4,null,undefined,7,-1]){
    bridge(async()=>({...winner,confirmedCount}));
    assert.equal((await catalog.compareFormat(query)).family,null);
  }
  bridge(async()=>({...winner,sampleCount:7,topCount:4,confirmedCount:5}));
  assert.equal((await catalog.compareFormat(query)).family,null);
});
test('inferred and explicitly unreviewed observations are not votes',async()=>{
  for (const extra of [{reviewed:false},{assisted:true},{recheckSeat:true},{restoredVin:true}]){
    await catalog.compareFormat({...car,...extra});
    assert.equal(await catalog.confirmFormat({...car,make:'BMW',group:'5시리즈',id:'synthetic',registrationEvidence:extra},ctx),false);
  }
  assert.equal(calls.length,0);
});
