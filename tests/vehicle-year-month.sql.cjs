'use strict';
// Runs real PostgreSQL functions/RLS on isolated synthetic accounts and vehicles.
// NODE_PATH=/workspace/work/deps/node_modules node tests/vehicle-year-month.sql.cjs
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createPermissionFixture,COMPANY,OWNER,RECIPIENT,UPLOADER,ADMIN}=require('./vehicle-share-permissions-db.cjs');
const ROOT=path.resolve(__dirname,'..');
const SQL=fs.readFileSync(path.join(ROOT,'supabase/migrations/20261208125351_shared_vehicle_year_month.sql'),'utf8');
const PUBLICATION=fs.readFileSync(path.join(ROOT,'supabase/migrations/20261208125344_vehicle_realtime_publication.sql'),'utf8');
const COMPAT=fs.readFileSync(path.join(ROOT,'supabase/migrations/20261121023339_shared_vehicle_detail_compat.sql'),'utf8');
const binding=value=>({invitationId:value.invitationId,version:value.version});
async function run(){
 const f=await createPermissionFixture(),{db,actor,call,state,reply}=f;
 const q=async(sql,args=[])=>{await db.exec('reset role');return db.query(sql,args);};
 const metadata=async()=>(await q("select n.nspname,p.proname,p.prosecdef,p.proconfig,p.proacl::text acl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.proname in ('vehicle_share_v2','snote_vehicle_share_v2') order by n.nspname,p.proname")).rows;
 const security=async()=>(await q("select jsonb_build_object('tables',(select jsonb_agg(jsonb_build_object('name',c.relname,'rls',c.relrowsecurity,'identity',c.relreplident,'acl',c.relacl::text) order by c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('zc_datasets','zc_media')),'policies',(select jsonb_agg(to_jsonb(p) order by p.tablename,p.policyname) from pg_policies p where p.schemaname='public' and p.tablename in ('zc_datasets','zc_media'))) value")).rows[0].value;
 const seed=async(changes)=>q("update public.zc_datasets set payload=$3::jsonb,revision=revision+1 where company_id=$1 and owner_id=$2 and dataset='cars'",[COMPANY,OWNER,JSON.stringify([{...structuredClone(f.car),...changes},structuredClone(f.sibling)])]);
 const read=async()=>{await actor(RECIPIENT);return call('read');};
 const edit=async(patch,loaded)=>{loaded??=await read();await actor(RECIPIENT);return call('update',{expected:loaded.revision,patch,access:binding(loaded)});};
 const deny=(fn,codes=['22023'])=>assert.rejects(fn,e=>codes.includes(e.code));
 let passed=0;
 const test=async(name,fn)=>{await fn();passed++;console.log('PASS '+name);};
 try{
  await db.exec(COMPAT);
  await test('migration changes no data, ACLs, RLS or function execution settings',async()=>{
   const before=await state(),meta=await metadata(),sec=await security();await db.exec(SQL);
   assert.deepEqual(await state(),before);assert.deepEqual(await metadata(),meta);assert.deepEqual(await security(),sec);
   await actor(OWNER);const grant=await call('grant',{email:RECIPIENT+'@example.invalid',permission:'edit'});await actor(RECIPIENT);await reply(grant.invitationId,grant.version);
  });
  await test('numeric or text owner years expose only valid corresponding month without rewriting source',async()=>{
   for(const year of [2024,'2024']){await seed({year,yearMonth:'2024-05'});const before=await state(),loaded=await read();assert.equal(loaded.car.yearMonth,'2024-05');assert.equal(loaded.car.year,year);assert.deepEqual(await state(),before);assert(!JSON.stringify(loaded).includes('DO_NOT_EXPOSE_CUSTOMER'));}
  });
  await test('month edit preserves sibling, financial/private fields and uses one CAS revision',async()=>{
   await seed({year:2024,yearMonth:'2024-05',unknownFutureField:{keep:true}});const before=await state(),loaded=await read(),saved=await edit({year:'2025',yearMonth:'2025-02'},loaded),after=await state();assert.equal(saved.car.yearMonth,'2025-02');assert.equal(saved.car.year,'2025');assert.equal(saved.revision,before.revision+1);assert.deepEqual(after.payload,[{...before.payload[0],year:'2025',yearMonth:'2025-02'},before.payload[1]]);
  });
  await test('month-only edit uses existing year and supports January and December at allowed bounds',async()=>{
   for(const month of ['1970-01','2035-12']){await seed({year:Number(month.slice(0,4))});const saved=await edit({yearMonth:month});assert.equal(saved.car.yearMonth,month);}
  });
  await test('empty string and null clear month without changing year or unrelated metadata',async()=>{
   for(const clear of ['',null]){await seed({year:2024,yearMonth:'2024-05'});const saved=await edit({yearMonth:clear}),after=await state();assert(!Object.hasOwn(saved.car,'yearMonth'));assert.equal(after.payload[0].yearMonth,null);assert.equal(after.payload[0].year,2024);assert.deepEqual(after.payload[1],f.sibling);}
  });
  await test('year-only legacy edit clears mismatched month, preserves same-year month and accepts prior year shape',async()=>{
   await seed({year:2024,yearMonth:'2024-05'});await edit({year:'2025'});assert.equal((await state()).payload[0].yearMonth,null);
   await seed({year:2024,yearMonth:'2024-05'});assert.equal((await edit({year:'2024'})).car.yearMonth,'2024-05');
   await seed({year:2024,yearMonth:'2024-05'});await edit({year:''});assert.equal((await state()).payload[0].yearMonth,null);
  });
  await test('invalid format/range/type and mixed invalid month patches fail atomically',async()=>{
   await seed({year:2024,yearMonth:'2024-05'});
   for(const yearMonth of ['2024-00','2024-13','1969-12','2036-01','2024-1','2024-01-01',' 2024-01','2024-01 ',202401,{},[],true,'x'.repeat(1000)]){const before=await state();await deny(()=>edit({vehicleMemo:'must not persist',yearMonth}));assert.deepEqual(await state(),before);}
  });
  await test('month must agree with final year regardless of patch key order and neither field saves on mismatch',async()=>{
   await seed({year:2024,yearMonth:'2024-05'});
   for(const patch of [{yearMonth:'2025-01'},{year:'2024',yearMonth:'2025-01'},{yearMonth:'2025-01',year:'2024'},{year:'',yearMonth:'2025-01'}]){const before=await state();await deny(()=>edit(patch));assert.deepEqual(await state(),before);}
  });
  await test('malformed owner month metadata is redacted and an unrelated allowed edit preserves it in owner JSON',async()=>{
   for(const yearMonth of [{secret:'PRIVATE_MONTH'},['2024-01'],202401,'2024-13','2025-01','x'.repeat(1000),null]){await seed({year:2024,yearMonth});const before=await state(),loaded=await read();assert(!Object.hasOwn(loaded.car,'yearMonth'));assert(!JSON.stringify(loaded).includes('PRIVATE_MONTH'));await edit({vehicleMemo:'safe edit'},loaded);assert.deepEqual((await state()).payload,[{...before.payload[0],vehicleMemo:'safe edit'},before.payload[1]]);}
  });
  await test('price/memo validation and private-field allowlist remain in force alongside month',async()=>{
   await seed({year:2024,yearMonth:'2024-05'});
   for(const patch of [{yearMonth:'2024-06',ownerId:RECIPIENT},{yearMonth:'2024-06',km:1},{yearMonth:'2024-06',buy:1.5},{yearMonth:'2024-06',vehicleMemo:3}]){const before=await state();await deny(()=>edit(patch),['22023','42501']);assert.deepEqual(await state(),before);}
   const before=await state();await edit({yearMonth:'2024-06',buy:12000001,sell:15000001});assert.deepEqual((await state()).payload,[{...before.payload[0],yearMonth:'2024-06',buy:12000001,sell:15000001},before.payload[1]]);
  });
  await test('dataset CAS and invitation version prevent stale month edits',async()=>{
   let loaded=await read();await actor(OWNER);await call('update',{expected:loaded.revision,patch:{vehicleMemo:'concurrent owner'}});let before=await state();await deny(()=>edit({year:'2025',yearMonth:'2025-01'},loaded),['40001']);assert.deepEqual(await state(),before);
   loaded=await read();await actor(OWNER);const outgoing=(await call('outgoing')).find(x=>x.id===RECIPIENT);await call('permissions',{target:RECIPIENT,permission:'all',access:binding(outgoing)});before=await state();await deny(()=>edit({yearMonth:'2024-01'},loaded),['40001']);assert.deepEqual(await state(),before);
  });
  await test('read-only, uninvited, anonymous and revoked users cannot edit the new month field',async()=>{
   await actor(OWNER);let outgoing=(await call('outgoing')).find(x=>x.id===RECIPIENT);await call('permissions',{target:RECIPIENT,permission:'read',access:binding(outgoing)});let loaded=await read(),before=await state();await deny(()=>edit({yearMonth:'2024-01'},loaded),['42501']);assert.deepEqual(await state(),before);
   for(const who of [UPLOADER,null]){await actor(who,who?'authenticated':'anon');await deny(()=>call('update',{expected:before.revision,patch:{yearMonth:'2024-01'}}),['42501']);}
   await actor(OWNER);await call('revoke',{target:RECIPIENT});await actor(RECIPIENT);await deny(()=>call('read'),['42501']);await deny(()=>edit({yearMonth:'2024-01'},loaded),['42501']);assert.deepEqual(await state(),before);
  });
  await test('native owner/admin use same validation and migration reapplication preserves records and ACLs',async()=>{
   await seed({year:2024});for(const who of [OWNER,ADMIN]){await actor(who);const loaded=await call('read'),saved=await call('update',{expected:loaded.revision,patch:{year:'2024',yearMonth:who===OWNER?'2024-03':'2024-04'}});assert.equal(saved.car.yearMonth,who===OWNER?'2024-03':'2024-04');}
   const before=await state(),meta=await metadata(),sec=await security();await db.exec(SQL);assert.deepEqual(await state(),before);assert.deepEqual(await metadata(),meta);assert.deepEqual(await security(),sec);
  });
  await test('publication adds only intended tables, keeps flags/RLS/grants/data and is repeatable',async()=>{
   await q('create publication supabase_realtime');const before=await state(),sec=await security(),flags=(await q("select puballtables,pubinsert,pubupdate,pubdelete,pubtruncate from pg_publication where pubname='supabase_realtime'")).rows;
   await db.exec(PUBLICATION);await db.exec(PUBLICATION);
   assert.deepEqual((await q("select schemaname,tablename from pg_publication_tables where pubname='supabase_realtime' order by tablename")).rows,[{schemaname:'public',tablename:'zc_datasets'},{schemaname:'public',tablename:'zc_media'}]);
   assert.deepEqual((await q("select puballtables,pubinsert,pubupdate,pubdelete,pubtruncate from pg_publication where pubname='supabase_realtime'")).rows,flags);assert.deepEqual(await state(),before);assert.deepEqual(await security(),sec);
  });
  console.log(JSON.stringify({passed,failed:0}));
 }finally{await db.close();}
}
if(require.main===module)run().catch(e=>{console.error(e.stack);process.exitCode=1;});
module.exports={SQL,PUBLICATION};
