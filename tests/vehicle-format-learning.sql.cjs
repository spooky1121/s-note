'use strict';
// In-memory Postgres only. No hosted account, network or vehicle document.
// NODE_PATH=/workspace/work/deps/node_modules node tests/vehicle-format-learning.sql.cjs
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const {createCatalogManifestFixture}=require('./catalog-manifest.sql.cjs');
const FILE='20270101112000_vehicle_format_learning.sql';
const SQL=fs.readFileSync(path.join(__dirname,'../supabase/migrations',FILE),'utf8');
const sha=s=>crypto.createHash('sha256').update(s,'utf8').digest('hex');
const hashKey=(company,raw)=>sha('snote-format-v1|'+company.toLowerCase()+'|'+raw.normalize('NFKC').toUpperCase().replace(/[\s-]/gu,''));
const familyA='013/034', familyB='014/034', familyC='014/035';
function catalogRecord(id,family,make,group){
  const [manufacturer_code,model_group_code]=family.split('/');
  return {id,researchId:id,manufacturer_code,model_group_code,manufacturer_value:make,model_group_value:group};
}
const synthetic=[
  catalogRecord('trim1',familyA,'제작사 A','그룹 A'),
  catalogRecord('trim2',familyA,'제작사 A','그룹 A'),
  catalogRecord('trim3',familyB,'제작사 B','그룹 B'),
  catalogRecord('trim4',familyC,'제작사 B','그룹 C')
];
async function setup({records=synthetic,version='synthetic-format-v1'}={}){
  const {db,constants}=await createCatalogManifestFixture();
  const {COMPANY,DEALER}=constants;
  const scalar=async(sql,args=[])=>(Object.values((await db.query(sql,args)).rows[0]))[0];
  async function activate(rows,tag){
    const raw=JSON.stringify({catalogVersion:tag,schemaVersion:1,counts:{records:rows.length},records:rows});
    await db.query('insert into snote_catalog_private.datasets(dataset_version,manifest_sha256,expected_count,raw_document) values($1,$2,$3,$4)',[tag,sha(raw),rows.length,raw]);
    await db.query(`insert into snote_catalog_private.catalog_entries(dataset_version,research_id,ordinal,payload)
      select $1,c.payload->>'id',c.n::integer,c.payload
      from jsonb_array_elements($2::jsonb->'records') with ordinality c(payload,n)`,[tag,raw]);
    await scalar('select snote_catalog_private.activate_dataset($1,$2)',[tag,sha(raw)]);
  }
  const putCars=(cars,owner=DEALER,company=COMPANY)=>db.query(`insert into public.zc_datasets(company_id,owner_id,dataset,payload)
    values($1,$2,'cars',$3::jsonb) on conflict(company_id,owner_id,dataset) do update set payload=excluded.payload`,[company,owner,JSON.stringify(cars)]);
  // A single test session must switch roles atomically across overlapping UI calls.
  let tail=Promise.resolve();
  function as(actor,fn,role='authenticated'){
    const next=tail.then(async()=>{
      assert(['authenticated','anon','service_role'].includes(role));
      await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor||'']);
      await db.exec('set role '+role);
      try{return await fn();}finally{await db.exec('reset role');}
    });
    tail=next.catch(()=>{});
    return next;
  }
  function compare(args,actor=DEALER,role='authenticated'){
    const {p_expected_company_id=COMPANY,p_format,p_vin_key=null,p_plate_key=null,p_family_code=null,p_car_id=null}=args;
    return as(actor,()=>scalar('select public.snote_vehicle_format_compare($1,$2,$3,$4,$5,$6)',
      [p_expected_company_id,p_format,p_vin_key,p_plate_key,p_family_code,p_car_id]),role);
  }
  try{
    await activate(records,version);
    await db.exec(SQL);
    return {db,constants,compare,putCars,as,scalar,activate,version};
  }catch(error){await db.close();throw error;}
}
module.exports={setup,SQL,FILE,hashKey};

async function main(){
  const {db,constants,compare,as,scalar,activate,putCars,version}=await setup();
  const {COMPANY,DEALER,ADMIN,ACCOUNTANT,OTHER,FOREIGN,INACTIVE,UNASSIGNED,VIEWER}=constants;
  const table='snote_catalog_private.vehicle_format_samples';
  const rpc='public.snote_vehicle_format_compare(uuid,text,text,text,text,text)';
  const key=raw=>hashKey(COMPANY,raw);
  const request=(p_format,fields={})=>({p_format,...fields});
  const lookup=(format,fields)=>compare(request(format,fields));
  const vote=(format,id,family=familyA)=>lookup(format,{p_vin_key:key(id),p_family_code:family});
  const expected=(sampleCount=0,topCount=0,familyCode=null,recorded=false,confirmedCount=0)=>
    ({sampleCount,topCount,familyCode,recorded,confirmedCount});
  const rejects=(promise,code='22023')=>assert.rejects(promise,e=>e.code===code);
  const total=()=>scalar('select count(*)::int from '+table);
  let checks=0;
  async function test(name,fn){await fn();checks++;console.log('PASS',name);}
  try{
    await test('replay the migration without altering source rows, table grants or vehicle policies',async()=>{
      const digest=()=>scalar("select md5(jsonb_agg(to_jsonb(d) order by company_id,owner_id)::text) from public.zc_datasets d");
      const before=await digest();
      await db.exec(SQL);
      assert.equal(before,await digest());
      assert.equal(await total(),0);
      assert.equal(await scalar("select count(*)::int from pg_trigger where tgname='snote_revoke_vehicle_formats'"),1);
      assert(await scalar('select relrowsecurity from pg_class where oid=$1::regclass',[table]));
      assert.equal(await scalar('select count(*)::int from pg_policy where polrelid=$1::regclass',[table]),0);
      for(const role of ['anon','authenticated','service_role']){
        for(const grant of ['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']){
          assert.equal(await scalar('select has_table_privilege($1,$2,$3)',[role,table,grant]),false);
        }
        assert.equal(await scalar("select has_function_privilege($1,$2,'EXECUTE')",[role,rpc]),role==='authenticated');
      }
      for(const name of ['format_lock(uuid)','format_key(uuid,text)','format_source(uuid,uuid,jsonb)','revoke_vehicle_formats()'])
        assert.equal(await scalar("select has_function_privilege('authenticated',$1,'EXECUTE')",['snote_catalog_private.'+name]),false);
      const definer=rpc.replace('public.snote_','snote_catalog_private.');
      for(const fn of [rpc,definer]){
        const meta=(await db.query('select prosecdef,proconfig from pg_proc where oid=$1::regprocedure',[fn])).rows[0];
        assert.equal(meta.prosecdef,fn===definer);
        assert(meta.proconfig.includes('search_path=""'));
      }
      await rejects(as(DEALER,()=>total()),'42501');
    });
    await test('only a single active dealer or admin in the expected company can read or record',async()=>{
      const q=request('XYZ');
      for(const actor of [ACCOUNTANT,INACTIVE,UNASSIGNED,VIEWER,OTHER,null])
        await rejects(compare(q,actor),'42501');
      for(const role of ['anon','service_role'])await rejects(compare(q,DEALER,role),'42501');
      for(const company of [FOREIGN,null])await rejects(compare({...q,p_expected_company_id:company}),'42501');
      await db.query("insert into public.zc_members values($1,$2,'dealer',true)",[DEALER,FOREIGN]);
      await rejects(compare(q),'42501');
      await db.query('delete from public.zc_members where user_id=$1 and company_id=$2',[DEALER,FOREIGN]);
      assert.deepEqual(await compare(q,ADMIN),expected());
      assert.deepEqual(await as(DEALER,()=>scalar('select public.snote_vehicle_format_compare($1,$2)',[COMPANY,'XYZ'])),expected());
    });
    await test('format and family allowlists, NFKC, leading zeroes, hyphens and scoped key protection',async()=>{
      for(const bad of ['',null,'A','A'.repeat(31),'AB@','/AA','12가3456','1234567','INVOICE1234567','000000-0000000','TEST1234567890123','ABCDEFXYZABCD1234','ＡＢＣＤＥＦＸＹＺＡＢＣＤ１２３４'])
        await rejects(lookup(bad));
      for(const bad of [{p_vin_key:'x'}, {p_plate_key:'A'.repeat(64)}, {p_family_code:'013/035'},
                        {p_family_code:'13/34'}, {p_family_code:'999/999'}, {p_plate_key:key('dup'),p_vin_key:key('dup')}])
        await rejects(lookup('XYZ',bad));
      for(const valid of ['01','012345','BU','AB/01+2.3','Z'.repeat(30)])assert.deepEqual(await lookup(valid),expected());
      assert.deepEqual(await vote(' ０ｘ　－ 01 ','fold'),expected(1,1,null,true));
      assert.deepEqual(await lookup('0X-01'),expected(1,1));
      for(const other of ['0X01','X-01','0X-O1'])assert.deepEqual(await lookup(other),expected());
      assert.deepEqual(await compare(request('0X-01',{p_expected_company_id:FOREIGN}),OTHER),expected());
      await rejects(lookup('0X-01',{p_plate_key:key('fold')}));
    });
    await test('unclassified observations do not vote, no identifiers means read only, later independent classification fills the gap',async()=>{
      const before=await total();
      assert.deepEqual(await lookup('EMPTY',{p_family_code:familyA,p_car_id:'unused'}),expected());
      assert.equal(await total(),before);
      assert.deepEqual(await vote('EMPTY','pending',null),expected(0,0,null,true));
      assert.deepEqual(await vote('EMPTY','pending',null),expected());
      assert.equal(await total(),before+1);
      assert.deepEqual(await vote('EMPTY','pending'),expected(1,1,null,true));
      assert.deepEqual(await vote('EMPTY','pending',familyB),expected(1,1));
      assert.deepEqual(await vote('EMPTY','pending',null),expected(1,1));
      assert.deepEqual(await vote('WRONG','pending',familyB),expected());
      assert.equal(await total(),before+1);
    });
    await test('strict majority at five independent samples, ties, continued voting and concurrent client retries',async()=>{
      for(let i=0;i<4;i++)assert.deepEqual(await vote('QUORUM','q'+i),expected(i+1,i+1,null,true));
      assert.deepEqual(await vote('QUORUM','q4',familyB),expected(5,4,familyA,true));
      const repeat=await Promise.all(Array.from({length:8},()=>vote('QUORUM','q5',familyB)));
      assert.equal(repeat.filter(r=>r.recorded).length,1);
      assert.deepEqual(await lookup('QUORUM'),expected(6,4,familyA));
      await vote('QUORUM','q6',familyB);
      assert.deepEqual(await vote('QUORUM','q7',familyB),expected(8,4,null,true));
      assert.deepEqual(await vote('QUORUM','q8',familyB),expected(9,5,familyB,true));
      for(const [i,f] of [familyA,familyB,familyB,familyA,familyC].entries())await vote('SPLIT','s'+i,f);
      assert.deepEqual(await lookup('SPLIT'),expected(5,2));
      assert.deepEqual(await vote('SPLIT','s5',familyA),expected(6,3,null,true));
      assert.deepEqual(await vote('SPLIT','s6',familyA),expected(7,4,familyA,true));
    });
    await test('plate, VIN and linked partial observations deduplicate while a reissued plate cannot merge two VINs',async()=>{
      const scan=(vin,plate)=>lookup('LINK',{p_vin_key:vin&&key(vin),p_plate_key:plate&&key(plate),p_family_code:familyA});
      assert.deepEqual(await scan(null,'p1'),expected(1,1,null,true));
      assert.deepEqual(await scan('v1','p1'),expected(1,1,null,true));
      assert.deepEqual(await scan('v1',null),expected(1,1));
      assert.deepEqual(await scan('v2','p1'),expected(2,2,null,true));
      assert.deepEqual(await scan('v2','p1'),expected(2,2));
      assert.deepEqual(await scan(null,'p1'),expected(2,2));
      await scan('v3',null);
      await scan(null,'p3');
      assert.deepEqual(await lookup('UNRELATED',{p_vin_key:key('v3'),p_plate_key:key('p3')}),expected());
      assert.deepEqual(await lookup('LINK'),expected(4,4));
      assert.deepEqual(await scan('v3','p3'),expected(3,3,null,true));
      assert.deepEqual(await scan('v3','p3'),expected(3,3));
    });
    const car={id:'synthetic-vehicle-id',make:'제작사 A',group:'그룹 A',registrationFormat:'za-07',
      vin:'test 12abc-34567890',plate:'１２ 가-０００１'};
    const proof={p_vin_key:key(car.vin),p_plate_key:key(car.plate),p_car_id:car.id,p_family_code:familyA};
    await test('a confirmed family requires one matching saved car, validated keys, family, type and optional trim',async()=>{
      await putCars([car]);
      assert.deepEqual(await lookup('ZA-07',{...proof,p_family_code:null}),expected(0,0,null,true));
      for(const fields of [{p_vin_key:key('other')},{p_plate_key:key('other')},{p_family_code:familyB},{p_car_id:'missing'}])
        await rejects(lookup('ZA-07',{...proof,...fields}));
      await rejects(lookup('OTHER',proof));
      await rejects(compare(request('ZA-07',proof),ADMIN));
      await putCars([car,car]);await rejects(lookup('ZA-07',proof));
      for(const ref of [{datasetVersion:'old',researchId:'trim2'},{datasetVersion:version,researchId:'trim3'},{}]){
        await putCars([{...car,taxonomyCatalogRef:ref}]);
        await rejects(lookup('ZA-07',proof));
      }
      await putCars([{...car,group:'직접 입력'}]);await rejects(lookup('ZA-07',proof));
      await putCars([{...car,taxonomyCatalogRef:{datasetVersion:version,researchId:'trim1'}}]);
      assert.deepEqual(await vote('ZA-07',car.vin,familyC),expected(1,1,null,true));
      assert.deepEqual(await lookup('ZA-07',proof),expected(1,1,null,true,1));
      assert.deepEqual(await lookup('ZA-07',proof),expected(1,1,null,false,1));
      assert.deepEqual(await vote('ZA-07',car.vin,familyB),expected(1,1,null,false,1));
      assert.deepEqual(await vote('DIFFERENT',car.vin,familyB),expected());
      const stored=JSON.stringify((await db.query('select * from '+table)).rows);
      for(const secret of [car.id,car.vin,car.plate,car.make,car.group])assert(!stored.includes(secret));
    });
    await test('unrelated edits retain evidence, corrections replace the vote, deletion revokes without restoring stale evidence',async()=>{
      const saved={...car,taxonomyCatalogRef:{datasetVersion:version,researchId:'trim1'}};
      await putCars([{...saved,price:99}]);
      assert.deepEqual(await lookup('ZA-07'),expected(1,1,null,false,1));
      const corrected={...car,make:'제작사 B',group:'그룹 B'};
      await putCars([corrected]);
      assert.deepEqual(await lookup('ZA-07'),expected());
      await rejects(lookup('ZA-07',proof));
      assert.deepEqual(await lookup('ZA-07',{...proof,p_family_code:familyB}),expected(1,1,null,true,1));
      await putCars([{...corrected,registrationFormat:'NEW-01'}]);
      assert.deepEqual(await lookup('ZA-07'),expected());
      assert.deepEqual(await lookup('NEW-01',{...proof,p_family_code:familyB,p_plate_key:null}),expected(1,1,null,true,1));
      await putCars([]);
      assert.deepEqual(await lookup('NEW-01'),expected());
      await putCars([car]);
      assert.deepEqual(await lookup('ZA-07'),expected());
      assert.deepEqual(await lookup('ZA-07',{...proof,p_vin_key:null}),expected(1,1,null,true,1));
      await db.query("delete from public.zc_datasets where dataset='cars' and owner_id=$1",[DEALER]);
      assert.deepEqual(await lookup('ZA-07'),expected());
    });
    await test('a partially saved identity preserves the other alias for deduplication',async()=>{
      const both={...proof,p_car_id:null};
      for(const missing of ['vin','plate']){
        await putCars([{...car,[missing]:''}]);
        assert.deepEqual(await lookup('ZA-07',both),expected(1,1,null,true));
        assert.deepEqual(await lookup('ZA-07',{...proof,['p_'+missing+'_key']:null}),expected(1,1,null,true,1));
        const only={p_family_code:familyB,['p_'+missing+'_key']:proof['p_'+missing+'_key']};
        assert.deepEqual(await lookup('ZA-07',only),expected(1,1,null,false,1));
        await putCars([]);
        assert.deepEqual(await lookup('ZA-07'),expected());
      }
    });
    await test('saved type or family mismatch cannot mint an independent vote, even when a valid vehicle is linked',async()=>{
      const malformed={...car,vin:'TEST12ABC3456789X'};
      await putCars([malformed]);
      await rejects(lookup('ZA-07',{...proof,p_vin_key:key(malformed.vin)}));
      await putCars([car]);
      assert.deepEqual(await lookup('ZA-07',proof),expected(1,1,null,true,1));
      await putCars([{...car,make:'제작사 B',group:'그룹 B'}],ADMIN);
      assert.deepEqual(await compare(request('ZA-07',{...proof,p_family_code:familyB}),ADMIN),expected(1,1,null,false,1));
      await putCars([],ADMIN);
      assert.deepEqual(await lookup('ZA-07'),expected(1,1,null,false,1));
      await activate(synthetic,'synthetic-compatible-version');
      assert.deepEqual(await lookup('ZA-07'),expected());
      assert.deepEqual(await vote('ZA-07',car.vin,familyC),expected());
      assert.deepEqual(await lookup('ZA-07',proof),expected(1,1,null,true,1));
      await putCars([]);
    });
    await test('active catalogue switches exclude stale votes and disallow unknown codes and ambiguous labels',async()=>{
      await vote('REPLAY','reapply');
      await db.exec(SQL);
      assert.deepEqual(await lookup('REPLAY'),expected(1,1));
      await activate([synthetic[0],catalogRecord('collision',familyC,car.make,car.group)],'synthetic-format-v2');
      assert.deepEqual(await lookup('REPLAY'),expected());
      await rejects(vote('ROUTE','new',familyB));
      await putCars([car]);
      await rejects(lookup('ZA-07',proof));
      await db.exec('delete from snote_catalog_private.active_dataset');
      await rejects(lookup('ZA-07'),'55000');
    });
    console.log(JSON.stringify({isolatedPostgreSQL:true,checks}));
  }finally{await db.close();}
}
if(require.main===module)main().catch(error=>{
  console.error(error.code||error.name,error.message,error.where||error.stack?.split('\n')[1]);
  process.exitCode=1;
});
