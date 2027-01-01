'use strict';
// Only synthetic saved cars and a local PGlite session. No production writes.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {setup}=require('./vehicle-format-learning.sql.cjs');
const sql=fs.readFileSync(path.join(__dirname,'../supabase/migrations/20270102021000_registration_region_history.sql'),'utf8');
const table='snote_catalog_private.registration_region_history';
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
const doc=digest('synthetic-document');
const all=status=>({vin:status,year:status,seats:status,spec:status});
const direct=all('direct');
const zero={direct:0,retry:0,missing:0,corrected:0};
const counts=n=>({...zero,direct:n});
const reviewed={registrationEvidence:{reviewed:true}};
const car={...reviewed,id:'synthetic-id',vin:'ZZZABCDEFTR987654',plate:'012가1234'};
const plateOnly={...reviewed,id:'plate-only',plate:'123다4321'};
const clone={...car,id:'other-id',vin:'zzzabc-deftr987654',plate:'987다1000'};
const assisted={id:'inferred',vin:'ZZZABCDEFTR999555',registrationEvidence:{reviewed:true,assisted:true}};
const cars=[car,plateOnly,clone,assisted];
async function main(){
  const {db,constants,putCars,as,scalar}=await setup();
  const {COMPANY,DEALER,ADMIN,ACCOUNTANT,VIEWER,OTHER,FOREIGN,INACTIVE,UNASSIGNED}=constants;
  const count=()=>scalar('select count(*)::int from '+table);
  const stats=(actor=DEALER,company=COMPANY,role='authenticated')=>as(actor,()=>scalar(
    'select public.snote_registration_region_stats($1)',[company]),role);
  function write({actor=DEALER,role='authenticated',company=COMPANY,key=doc,layout='modern',regions=direct,id=car.id}={}){
    return as(actor,()=>scalar('select public.snote_registration_region_observe($1,$2,$3,$4,$5)',
      [company,key,layout,JSON.stringify(regions),id]),role);
  }
  const reject=(p,code='22023')=>assert.rejects(p,e=>e.code===code);
  const snapshot=()=>scalar("select jsonb_agg(d.payload order by company_id,owner_id) from public.zc_datasets d where dataset='cars'");
  try{
    await db.exec(sql);
    await putCars(cars);
    await putCars([car],OTHER,FOREIGN);
    assert.equal(await scalar('select relrowsecurity from pg_class where oid=$1::regclass',[table]),true);
    for(const role of ['anon','service_role','authenticated']){
      for(const op of ['SELECT','INSERT','UPDATE','DELETE','TRUNCATE'])
        assert.equal(await scalar('select has_table_privilege($1,$2,$3)',[role,table,op]),false);
      await reject(as(DEALER,count,role),'42501');
      for(const type of ['observe(uuid,text,text,jsonb,text)','stats(uuid)']){
        for(const name of ['snote_catalog_private.registration_region_','public.snote_registration_region_']){
          const fn=name+type;
          assert.equal(await scalar("select has_function_privilege($1,$2,'EXECUTE')",[role,fn]),role==='authenticated');
          const meta=(await db.query('select prosecdef,proconfig from pg_proc where oid=$1::regprocedure',[fn])).rows[0];
          assert.equal(meta.prosecdef,name.startsWith('snote_catalog_private.'));
          assert(meta.proconfig.includes('search_path=""'));
        }
      }
      if(role!=='authenticated'){
        await reject(write({role}),'42501');await reject(stats(DEALER,COMPANY,role),'42501');
      }
    }
    for(const actor of [null,ACCOUNTANT,VIEWER,INACTIVE,UNASSIGNED,OTHER]){
      await reject(write({actor}),'42501');await reject(stats(actor),'42501');
    }
    for(const company of [null,FOREIGN]){
      await reject(write({company}),'42501');await reject(stats(DEALER,company),'42501');
    }
    await db.query("insert into public.zc_members values($1,$2,'dealer',true)",[DEALER,FOREIGN]);
    await reject(stats(),'42501');await reject(write(),'42501');
    await db.query('delete from public.zc_members where user_id=$1 and company_id=$2',[DEALER,FOREIGN]);
    await reject(write({actor:ADMIN}));
    assert.deepEqual(await stats(),{legacy:all(zero),modern:all(zero),unknown:all(zero)});
    console.log('PASS private invoker boundary, active membership, expected company and actor-owned saved vehicle');

    for(const regions of [null,[],{},'unreadable',1,{...direct,vin:car.vin},{...direct,seats:0},
      {...direct,extra:'x'},{...direct,vin:{value:'direct'}},{...direct,year:null},{...direct,spec:['direct']},
      {vin:'direct',year:'direct',seats:'direct'}])await reject(write({regions}));
    for(const key of [null,'',car.vin,car.plate,doc.toUpperCase(),doc+'a',doc.slice(1)])await reject(write({key}));
    for(const layout of [null,'',car.vin,'Modern'])await reject(write({layout}));
    for(const id of [null,'','x'.repeat(201),'absent'])await reject(write({id}));
    await putCars([car,car]);await reject(write());
    await putCars([{...reviewed,id:car.id}]);await reject(write());
    for(const registrationEvidence of [null,undefined,{}, {reviewed:'true'}, {reviewed:false}]){
      await putCars([{...car,registrationEvidence}]);await reject(write());
    }
    assert.equal(await count(),0);
    console.log('PASS reject arbitrary OCR values, extra keys, bad identities, missing or duplicate cars');

    await putCars(cars);
    const initial=await snapshot();
    const first={vin:'missing',year:'direct',seats:'retry',spec:'unreadable'};
    assert.deepEqual(await write({regions:first}),{recorded:true,revision:1});
    assert.deepEqual((await stats()).modern,{
      vin:{...zero,missing:1},year:counts(1),seats:{...zero,retry:1},spec:zero
    });
    const updated={...first,vin:'corrected',spec:'assisted'};
    const retries=await Promise.all(Array.from({length:5},()=>write({regions:updated})));
    assert.equal(retries.filter(r=>r.recorded).length,1);
    assert(retries.every(r=>r.revision===2));
    assert.deepEqual((await stats()).modern.vin,{...zero,corrected:1});
    assert.deepEqual((await stats()).modern.spec,zero);
    assert.equal(await count(),2);
    assert.deepEqual((await db.query('select regions from '+table+' order by revision')).rows.map(r=>r.regions),[first,updated]);
    await db.exec(sql);
    assert.equal(await count(),2);
    assert.deepEqual(await write({layout:'legacy'}),{recorded:true,revision:3});
    assert.deepEqual(await stats(),{legacy:all(counts(1)),modern:all(zero),unknown:all(zero)});
    console.log('PASS preserve initial observation and revisions, ignore retries and retire prior statuses');

    await reject(write({id:plateOnly.id}));
    await write({key:digest('same-car-new-document')});
    await write({key:digest('same-vin-new-row'),id:clone.id});
    await write({key:digest('id-by-plate'),id:plateOnly.id,layout:'unknown'});
    await write({key:digest('assisted'),id:assisted.id});
    assert.deepEqual(await stats(),{legacy:all(zero),modern:all(counts(1)),unknown:all(counts(1))});
    assert.deepEqual(await snapshot(),initial);
    assert.equal(await scalar('select count(*)::int from snote_catalog_private.vehicle_format_samples'),0);
    console.log('PASS a vehicle counts once across reuploads and new IDs, assisted data cannot cast any vote');

    await putCars([car],ADMIN);
    assert.deepEqual(await write({actor:ADMIN}),{recorded:true,revision:1});
    assert.deepEqual(await write({actor:OTHER,company:FOREIGN}),{recorded:true,revision:1});
    assert.deepEqual((await stats(ADMIN)).unknown,all(zero));
    assert.deepEqual((await stats(OTHER,FOREIGN)).modern,all(counts(1)));
    assert.deepEqual((await stats()).modern,all(counts(1)));
    assert.equal(await scalar('select count(distinct document_key)::int from '+table+' where revision=1 and regions->>\'vin\' in (\'direct\',\'missing\') and layout=\'modern\''),5);
    const stored=await scalar('select jsonb_agg(to_jsonb(h))::text from '+table+' h');
    for(const value of [car.id,car.vin,car.plate,DEALER,ADMIN,OTHER,doc])assert(!stored.includes(value));
    console.log('PASS actor and company separation, scoped digests only, no raw VIN, plate, answer, document or account ID');

    const reidentified={...plateOnly,id:'plate-and-vin',vin:'ZZZABCDEFTR777777'};
    await putCars([reidentified]);
    const key=digest('plate-and-vin');
    await write({key,id:reidentified.id,layout:'legacy'});
    assert.deepEqual(await stats(),{legacy:all(counts(1)),modern:all(counts(1)),unknown:all(zero)});
    for(const flag of [{conflicts:['spec']},{restoredVin:true},{recheckSeat:true},{assisted:true}]){
      await putCars([{...reidentified,registrationEvidence:{reviewed:true,...flag}}]);
      await write({key,id:reidentified.id,layout:'legacy'});
      assert.deepEqual(await stats(),{legacy:all(zero),modern:all(counts(1)),unknown:all(zero)});
    }
    console.log('PASS saved review required, masked flags cannot vote, VIN re-identification retires plate-only vote');
  }finally{await db.close();}
}
main().catch(e=>{console.error(e.code||e.name,e.message,e.where||e.stack?.split('\n')[1]);process.exitCode=1;});
