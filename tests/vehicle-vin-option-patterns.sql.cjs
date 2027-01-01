'use strict';
// Synthetic source records in in-memory PostgreSQL. No hosted credentials.
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path');
const {setup,hashKey}=require('./vehicle-format-learning.sql.cjs');
const sql=fs.readFileSync(path.join(__dirname,'../supabase/migrations/20270102015000_vehicle_vin_option_patterns.sql'),'utf8');
const samples='snote_catalog_private.vehicle_vin_option_samples';
const patterns='snote_catalog_private.vehicle_vin_option_patterns';
const records=['basic','plus','sports'].map((id,i)=>({
  id,researchId:id, manufacturer_code:'013',model_group_code:'034',model_code:'002',
  manufacturer_value:'합성 제조사',model_group_value:'합성 그룹',model_value:'합성 2세대',
  badge_value:i===2?'스포츠':'일반',badge_detail_value:i===1?'플러스':null
}));
async function main(){
  const {db,constants,putCars,compare,as,scalar,version,activate}=await setup({records});
  const {COMPANY,FOREIGN,DEALER,OTHER}=constants;
  function vehicle(i,trim=0,descriptor='A1B2C',yearPlant='TP'){
    const e=records[trim];
    return {
      id:'synthetic-car-'+i,make:e.manufacturer_value,group:e.model_group_value,generation:e.model_value,
      grade:e.badge_value,subgrade:e.badge_detail_value||'',registrationFormat:'zk-03',
      taxonomyCatalogRef:{datasetVersion:version,researchId:e.id},
      registrationEvidence:{reviewed:true,format:'ZK-03',name:'합성 그룹'},
      vin:'ZZZ'+descriptor+(i%10)+yearPlant+String(823400+i)
    };
  }
  async function confirm(car,company=COMPANY,actor=DEALER){
    return compare({p_expected_company_id:company,p_format:car.registrationFormat,p_car_id:car.id,
      p_family_code:'013/034',p_vin_key:hashKey(company,car.vin)},actor);
  }
  const counts=()=>scalar('select count(*)::int from '+samples+' where company_id=$1',[COMPANY]);
  const summary=async()=> (await db.query('select research_id,vehicles::int,prefix_pattern,variable_positions,option_positions from '+
    patterns+' where company_id=$1 order by research_id',[COMPANY])).rows;
  const readCars=()=>scalar("select jsonb_agg(d.payload order by company_id,owner_id) from public.zc_datasets d where dataset='cars'");
  try{
    const basic=Array.from({length:5},(_,i)=>vehicle(i));
    const plus=basic.map((_,i)=>vehicle(i+5,1,'A1D2C'));
    const both=basic.concat(plus);
    await putCars(both);
    const before=await readCars();
    await confirm(basic[0]);
    await db.exec(sql);
    await db.exec(sql);
    assert.deepEqual(await readCars(),before);
    assert.equal(await counts(),1);
    for(const rel of [samples,patterns]){
      assert((await scalar('select reloptions from pg_class where oid=$1::regclass',[rel])).includes('security_invoker=true'));
      for(const role of ['anon','authenticated','service_role']){
        assert.equal(await scalar("select has_table_privilege($1,$2,'SELECT')",[role,rel]),false);
        await assert.rejects(as(DEALER,()=>scalar('select count(*) from '+rel),role),e=>e.code==='42501');
      }
    }
    console.log('PASS migration replay reads an existing confirmed sample, preserves cars, and denies application roles');

    for(const car of basic.slice(0,4))await confirm(car);
    const unsaved=vehicle(97);
    await compare({p_format:'ZK-03',p_family_code:'013/034',p_vin_key:hashKey(COMPANY,unsaved.vin)});
    await putCars([basic[4]],OTHER,FOREIGN);
    await confirm(basic[4],FOREIGN,OTHER);
    assert.equal(await counts(),4);
    assert.deepEqual(await summary(),[]);
    await confirm(basic[4]);
    const a={research_id:'basic',vehicles:5,prefix_pattern:'ZZZA1B2C?TP',variable_positions:[9],option_positions:[]};
    assert.deepEqual(await summary(),[a]);
    assert((await db.query('select * from '+samples)).rows.every(r=>r.vin_prefix.length===11&&
      !JSON.stringify(r).includes('8234')&&!JSON.stringify(r).includes('synthetic-car')));
    console.log('PASS each vehicle contributes once and other companies, scans and suffixes are excluded');

    for(const car of plus.slice(0,4))await confirm(car);
    const year=vehicle(15,1,'A1D2C','SP'),plant=vehicle(16,1,'A1D2C','TW');
    await putCars([...both,year,plant]);
    await confirm(year);await confirm(plant);
    assert.deepEqual(await summary(),[a]);
    await confirm(plus[4]);
    const b={...a,research_id:'plus',prefix_pattern:'ZZZA1D2C?TP'};
    assert.deepEqual(await summary(),[{...a,option_positions:[6]},{...b,option_positions:[6]}]);
    const ambiguous=vehicle(20,1,'A1F2C');
    await putCars([...both,ambiguous]);
    await confirm(ambiguous);
    assert.deepEqual(await summary(),[a,{...b,vehicles:6,prefix_pattern:'ZZZA1?2C?TP',variable_positions:[6,9]}]);
    console.log('PASS detect a descriptor difference only between two unanimous trims at the same year and plant');

    for(const patch of [
      {grade:'다른 등급'},{generation:'다른 세대'},{subgrade:'잘못된 옵션'},
      {registrationEvidence:{reviewed:true,format:'다른 형식'}},
      {registrationEvidence:{format:'ZK-03'}},
      {registrationEvidence:{format:'ZK-03',reviewed:'true'}},
      {registrationEvidence:{format:'ZK-03',reviewed:false}},
      {registrationEvidence:{reviewed:true,format:'ZK-03',assisted:true}},
      {registrationEvidence:{reviewed:true,format:'ZK-03',assisted:'true'}}
    ]){
      await putCars([...both.slice(0,-1),{...both.at(-1),...patch}]);
      assert.deepEqual(await summary(),[a]);
    }
    await putCars([...both,both.at(-1)]);
    assert.deepEqual(await summary(),[a]);
    await putCars([...both.slice(0,-1),{...both.at(-1),taxonomyCatalogRef:{datasetVersion:version,researchId:'basic'}}]);
    await putCars(both);
    assert.equal(await counts(),9);
    assert.deepEqual(await summary(),[a]);
    await confirm(both.at(-1));
    assert.equal(await counts(),10);
    await putCars(basic);
    assert.deepEqual(await summary(),[a]);
    await activate(records,'synthetic-pattern-v2');
    assert.equal(await counts(),0);
    assert.deepEqual(await summary(),[]);
    console.log('PASS exclude edited, assisted, duplicate, deleted, revoked or superseded evidence');
  }finally{await db.close();}
}
main().catch(e=>{console.error(e.code||e.name,e.message,e.where||e.stack?.split('\n')[1]);process.exitCode=1;});
